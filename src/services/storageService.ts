import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { User } from "firebase/auth";
import { db, handleFirestoreError, OperationType } from "../firebase";
import {
  AccountPrivateSettings,
  PageColor,
  PageMargins,
  PageSize,
  PdfDocument,
  PdfTab,
  PdfTabTreeNode,
  TextDirection,
  ThemePreference,
  UserProfile,
  VisibilityMode,
} from "../types";
import { DISPLAY_NAME_MAX_LENGTH, USERNAME_MAX_LENGTH } from "../utils/moderation";

export const TRASH_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export function makeId(prefix = "doc"): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, "_");
}

function sanitizeUsername(raw: string): string {
  const cleaned = raw.toLowerCase().replace(/[^a-z0-9_.]/g, "_").replace(/_{2,}/g, "_");
  const trimmed = cleaned.slice(0, USERNAME_MAX_LENGTH);
  if (trimmed.length >= 3) return trimmed;
  return `${trimmed}writer`.slice(0, 8);
}

export function countWordsFromHtml(html: string): number {
  if (!html) return 0;
  const text = html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return 0;
  return text.split(" ").filter(Boolean).length;
}

export function formatRelativeDate(ms?: number | null): string {
  if (!ms || ms <= 0) return "Just now";
  const diff = Date.now() - ms;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ms).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function getDaysLeftInTrash(purgeAt: number): number {
  if (!purgeAt || purgeAt <= 0) return 30;
  const remaining = purgeAt - Date.now();
  if (remaining <= 0) return 0;
  return Math.max(1, Math.ceil(remaining / (24 * 60 * 60 * 1000)));
}

export function timestampToMs(val: unknown, fallback = 0): number {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (val && typeof val === "object" && "toMillis" in val && typeof (val as { toMillis: () => number }).toMillis === "function") {
    return (val as { toMillis: () => number }).toMillis();
  }
  return fallback;
}

// ---------- Tab Hierarchy Helpers ----------
export function buildTabTree(tabs: PdfTab[]): PdfTabTreeNode[] {
  const sorted = [...tabs].sort((a, b) => a.orderIndex - b.orderIndex || a.id.localeCompare(b.id));
  const map = new Map<string, PdfTabTreeNode>();
  for (const t of sorted) {
    map.set(t.id, { ...t, depth: 0, children: [] });
  }
  const roots: PdfTabTreeNode[] = [];
  for (const node of map.values()) {
    if (node.parentId && map.has(node.parentId) && node.parentId !== node.id) {
      map.get(node.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }
  const assignDepth = (nodes: PdfTabTreeNode[], depth: number) => {
    for (const n of nodes) {
      n.depth = depth;
      n.children.sort((a, b) => a.orderIndex - b.orderIndex || a.id.localeCompare(b.id));
      assignDepth(n.children, depth + 1);
    }
  };
  assignDepth(roots, 0);
  return roots;
}

export function flattenTabTree(nodes: PdfTabTreeNode[]): PdfTabTreeNode[] {
  const out: PdfTabTreeNode[] = [];
  const walk = (list: PdfTabTreeNode[]) => {
    for (const n of list) {
      out.push(n);
      if (n.children.length > 0) walk(n.children);
    }
  };
  walk(nodes);
  return out;
}

export function collectDescendantIds(tabs: PdfTab[], rootId: string): string[] {
  const childrenByParent = new Map<string, string[]>();
  for (const t of tabs) {
    const p = t.parentId || "";
    if (!childrenByParent.has(p)) childrenByParent.set(p, []);
    childrenByParent.get(p)!.push(t.id);
  }
  const result: string[] = [];
  const stack = [rootId];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (result.includes(cur)) continue;
    result.push(cur);
    const kids = childrenByParent.get(cur) || [];
    for (const k of kids) stack.push(k);
  }
  return result;
}

// ---------- Profile & Account ----------
const inFlightEnsureProfile = new Map<
  string,
  Promise<{ profile: UserProfile; account: AccountPrivateSettings; needsOnboarding: boolean }>
>();

export async function ensureUserProfile(
  user: User,
): Promise<{ profile: UserProfile; account: AccountPrivateSettings; needsOnboarding: boolean }> {
  const existing = inFlightEnsureProfile.get(user.uid);
  if (existing) return existing;

  const task = ensureUserProfileInternal(user).finally(() => {
    inFlightEnsureProfile.delete(user.uid);
  });
  inFlightEnsureProfile.set(user.uid, task);
  return task;
}

async function ensureUserProfileInternal(
  user: User,
): Promise<{ profile: UserProfile; account: AccountPrivateSettings; needsOnboarding: boolean }> {
  const uid = user.uid;
  const profileRef = doc(db, "profiles", uid);
  const accountRef = doc(db, "users", uid, "private", "account");

  let profileSnap;
  try {
    profileSnap = await getDoc(profileRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `profiles/${uid}`);
  }

  let profile: UserProfile | null = null;
  let needsOnboarding = false;

  if (profileSnap.exists()) {
    profile = profileSnap.data() as UserProfile;
    needsOnboarding = profile.onboardingCompleted === false;
  } else {
    const emailPrefix = (user.email || "writer").split("@")[0];
    let candidate = sanitizeUsername(emailPrefix);
    let shouldCreateUsername = true;
    try {
      const unameSnap = await getDoc(doc(db, "usernames", candidate));
      if (unameSnap.exists()) {
        if (unameSnap.data()?.uid === uid) {
          shouldCreateUsername = false;
        } else {
          candidate = `${candidate.slice(0, 14)}_${uid.slice(0, 4).toLowerCase()}`;
        }
      }
    } catch {
      // ignore check error
    }
    const cleanDisplay = (user.displayName || emailPrefix || "Writer")
      .trim()
      .slice(0, DISPLAY_NAME_MAX_LENGTH);

    const newProfile: UserProfile = {
      uid,
      username: candidate,
      usernameLower: candidate.toLowerCase(),
      displayName: cleanDisplay || "Writer",
      bio: "",
      avatarUrl: (user.photoURL || "").slice(0, 340000),
      onboardingCompleted: false,
      followersCount: 0,
      followingCount: 0,
      totalLikes: 0,
      totalViews: 0,
      unlockedUltraBadge: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(profileRef, newProfile);
      profile = newProfile;
      needsOnboarding = true;
    } catch (err) {
      // If a concurrent session already created the profile doc, load it instead of failing
      const retrySnap = await getDoc(profileRef).catch(() => null);
      if (retrySnap?.exists()) {
        profile = retrySnap.data() as UserProfile;
        needsOnboarding = profile.onboardingCompleted === false;
        shouldCreateUsername = false;
      } else {
        handleFirestoreError(err, OperationType.WRITE, `profiles/${uid}`);
      }
    }

    if (shouldCreateUsername) {
      try {
        await setDoc(doc(db, "usernames", candidate.toLowerCase()), {
          uid,
          username: candidate,
          createdAt: serverTimestamp(),
        });
      } catch {
        // Non-fatal during initial bootstrap; user confirms final username during onboarding
      }
    }
  }

  let accountSnap;
  try {
    accountSnap = await getDoc(accountRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}/private/account`);
  }

  let account: AccountPrivateSettings;
  if (accountSnap.exists()) {
    account = accountSnap.data() as AccountPrivateSettings;
  } else {
    const savedTheme = (() => {
      try {
        const t = localStorage.getItem("ultrawrite_theme");
        if (t === "light" || t === "dark" || t === "system") return t;
      } catch {
        // ignore
      }
      return "dark" as ThemePreference;
    })();
    const savedLang = (() => {
      try {
        return localStorage.getItem("ultrawrite_lang") || "en";
      } catch {
        return "en";
      }
    })();

    const newAccount: AccountPrivateSettings = {
      uid,
      theme: savedTheme,
      language: savedLang,
      customFonts: [],
      emailVerifiedConfirmed: Boolean(user.emailVerified),
      deletionScheduledAt: 0,
      deletionDueAt: 0,
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(accountRef, newAccount);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/private/account`);
    }
    account = newAccount;
  }

  return { profile, account, needsOnboarding };
}

export async function completeUserOnboarding(
  existingProfile: UserProfile,
  input: { username: string; displayName: string; age: number; birthDate: string },
): Promise<UserProfile> {
  const uid = existingProfile.uid;
  const nextUsername = input.username.trim().replace(/^@/, "");
  const nextLower = nextUsername.toLowerCase();
  const oldLower = existingProfile.usernameLower;

  if (nextLower !== oldLower) {
    const takenSnap = await getDoc(doc(db, "usernames", nextLower));
    if (takenSnap.exists() && takenSnap.data()?.uid !== uid) {
      throw new Error("That username is already taken. Please pick another one.");
    }
    try {
      await setDoc(doc(db, "usernames", nextLower), {
        uid,
        username: nextUsername,
        createdAt: serverTimestamp(),
      });
      if (oldLower) {
        await deleteDoc(doc(db, "usernames", oldLower)).catch(() => {});
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `usernames/${nextLower}`);
    }
  }

  const patch = {
    username: nextUsername,
    usernameLower: nextLower,
    displayName: input.displayName.trim().slice(0, DISPLAY_NAME_MAX_LENGTH),
    age: input.age,
    birthDate: input.birthDate,
    onboardingCompleted: true,
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(doc(db, "profiles", uid), patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `profiles/${uid}`);
  }

  return { ...existingProfile, ...patch };
}

export async function lookupUsername(
  rawUsername: string,
): Promise<{ uid: string; username: string } | null> {
  const lower = rawUsername.trim().replace(/^@/, "").toLowerCase();
  if (lower.length < 3 || lower.length > 32) return null;
  try {
    const snap = await getDoc(doc(db, "usernames", lower));
    if (!snap.exists()) return null;
    const data = snap.data() as { uid?: string; username?: string };
    if (!data?.uid || !data?.username) return null;
    return { uid: data.uid, username: data.username };
  } catch {
    return null;
  }
}

export async function saveAccountPreferences(
  uid: string,
  patch: Partial<Pick<AccountPrivateSettings, "theme" | "language" | "customFonts" | "emailVerifiedConfirmed">>,
): Promise<void> {
  try {
    await updateDoc(doc(db, "users", uid, "private", "account"), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/private/account`);
  }
}

export async function scheduleAccountDeletion(uid: string): Promise<{ scheduledAt: number; dueAt: number }> {
  const now = Date.now();
  const dueAt = now + TRASH_RETENTION_MS;
  try {
    await updateDoc(doc(db, "users", uid, "private", "account"), {
      deletionScheduledAt: now,
      deletionDueAt: dueAt,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/private/account`);
  }
  return { scheduledAt: now, dueAt };
}

export async function restoreDeletedAccount(uid: string): Promise<void> {
  try {
    await updateDoc(doc(db, "users", uid, "private", "account"), {
      deletionScheduledAt: 0,
      deletionDueAt: 0,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/private/account`);
  }
}

// ---------- PDF Document CRUD ----------
export async function fetchMyPdfs(uid: string): Promise<PdfDocument[]> {
  try {
    const q = query(collection(db, "pdfs"), where("ownerId", "==", uid), limit(150));
    const snap = await getDocs(q);
    const docs = snap.docs.map((d) => d.data() as PdfDocument);

    // Auto-purge expired Trash documents older than 30 days
    const now = Date.now();
    const expired = docs.filter((d) => d.isTrashed && d.purgeAt > 0 && d.purgeAt <= now);
    if (expired.length > 0) {
      await Promise.allSettled(expired.map((d) => permanentlyDeletePdf(d.id)));
      return docs.filter((d) => !(d.isTrashed && d.purgeAt > 0 && d.purgeAt <= now));
    }
    return docs;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, "pdfs");
  }
}

export async function fetchPublicPdfs(): Promise<PdfDocument[]> {
  try {
    const q = query(
      collection(db, "pdfs"),
      where("visibility", "==", "public"),
      where("isTrashed", "==", false),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as PdfDocument);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, "pdfs");
  }
}

export async function fetchSelectedPdfsForMe(uid: string): Promise<PdfDocument[]> {
  try {
    const q = query(
      collection(db, "pdfs"),
      where("visibility", "==", "selected"),
      where("isTrashed", "==", false),
      where("allowedUids", "array-contains", uid),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as PdfDocument);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, "pdfs");
  }
}

export async function createPdfDocument(input: {
  profile: UserProfile;
  title: string;
  visibility: VisibilityMode;
  allowedUids: string[];
  allowedUsernames: string[];
  language?: string;
}): Promise<{ pdf: PdfDocument; initialTab: PdfTab }> {
  const pdfId = makeId("pdf");
  const tabId = makeId("tab");
  const now = Date.now();
  const cleanTitle = input.title.trim().slice(0, 140) || "Untitled PDF";
  const lang = (input.language || "en").slice(0, 16);
  const initialDir: TextDirection = lang === "ar" || lang === "ur" || lang === "fa" ? "rtl" : "ltr";

  const pdf: PdfDocument = {
    id: pdfId,
    ownerId: input.profile.uid,
    ownerUsername: input.profile.username,
    ownerName: input.profile.displayName,
    title: cleanTitle,
    visibility: input.visibility,
    allowedUids: input.visibility === "selected" ? input.allowedUids.slice(0, 30) : [],
    allowedUsernames: input.visibility === "selected" ? input.allowedUsernames.slice(0, 30) : [],
    tabCount: 1,
    wordCount: 0,
    pageSize: "a4",
    pageColor: "white",
    margins: "normal",
    language: lang,
    customFonts: [],
    showPageNumbers: true,
    indentParagraphs: false,
    isTrashed: false,
    deletedAt: 0,
    purgeAt: 0,
    lastOpenedAt: now,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const initialTab: PdfTab = {
    id: tabId,
    pdfId,
    ownerId: input.profile.uid,
    parentId: "",
    orderIndex: 0,
    title: initialDir === "rtl" ? "الفصل الأول" : "Chapter 1",
    contentHtml: "",
    dir: initialDir,
    wordCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, "pdfs", pdfId), pdf);
    batch.set(doc(db, "pdfs", pdfId, "tabs", tabId), initialTab);
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `pdfs/${pdfId}`);
  }

  return {
    pdf: { ...pdf, createdAt: now, updatedAt: now },
    initialTab: { ...initialTab, createdAt: now, updatedAt: now },
  };
}

export async function importPdfDocument(input: {
  profile: UserProfile;
  title: string;
  visibility: VisibilityMode;
  language?: string;
  chunks: Array<{
    title: string;
    contentHtml: string;
    dir: TextDirection;
    wordCount: number;
  }>;
}): Promise<PdfDocument> {
  const pdfId = makeId("pdf");
  const now = Date.now();
  const cleanTitle = input.title.trim().slice(0, 140) || "Imported PDF";
  const lang = (input.language || "en").slice(0, 16);
  const safeChunks = input.chunks.slice(0, 100);
  const totalWords = safeChunks.reduce((sum, c) => sum + Math.max(0, Math.floor(c.wordCount)), 0);

  const pdf: PdfDocument = {
    id: pdfId,
    ownerId: input.profile.uid,
    ownerUsername: input.profile.username,
    ownerName: input.profile.displayName,
    title: cleanTitle,
    visibility: input.visibility,
    allowedUids: [],
    allowedUsernames: [],
    tabCount: Math.max(1, safeChunks.length),
    wordCount: Math.min(5_000_000, totalWords),
    pageSize: "a4",
    pageColor: "white",
    margins: "normal",
    language: lang,
    customFonts: [],
    showPageNumbers: true,
    indentParagraphs: false,
    isTrashed: false,
    deletedAt: 0,
    purgeAt: 0,
    lastOpenedAt: now,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, "pdfs", pdfId), pdf);

    safeChunks.forEach((chunk, idx) => {
      const tabId = makeId("tab");
      const tab: PdfTab = {
        id: tabId,
        pdfId,
        ownerId: input.profile.uid,
        parentId: "",
        orderIndex: idx,
        title: chunk.title.trim().slice(0, 140) || `Part ${idx + 1}`,
        contentHtml: chunk.contentHtml.slice(0, 590_000),
        dir: chunk.dir,
        wordCount: Math.max(0, Math.min(5_000_000, Math.floor(chunk.wordCount))),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      batch.set(doc(db, "pdfs", pdfId, "tabs", tabId), tab);
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `pdfs/${pdfId}`);
  }

  return { ...pdf, createdAt: now, updatedAt: now };
}

export async function updatePdfMeta(
  pdfId: string,
  patch: Partial<
    Pick<
      PdfDocument,
      | "title"
      | "visibility"
      | "allowedUids"
      | "allowedUsernames"
      | "tabCount"
      | "wordCount"
      | "pageSize"
      | "pageColor"
      | "margins"
      | "language"
      | "customFonts"
      | "showPageNumbers"
      | "indentParagraphs"
      | "lastOpenedAt"
    >
  >,
): Promise<void> {
  const cleanPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.title !== undefined) cleanPatch.title = patch.title.trim().slice(0, 140) || "Untitled PDF";
  if (patch.visibility !== undefined) cleanPatch.visibility = patch.visibility;
  if (patch.allowedUids !== undefined) cleanPatch.allowedUids = patch.allowedUids.slice(0, 30);
  if (patch.allowedUsernames !== undefined) cleanPatch.allowedUsernames = patch.allowedUsernames.slice(0, 30);
  if (patch.tabCount !== undefined) cleanPatch.tabCount = Math.max(0, Math.min(500, Math.floor(patch.tabCount)));
  if (patch.wordCount !== undefined) cleanPatch.wordCount = Math.max(0, Math.floor(patch.wordCount));
  if (patch.pageSize !== undefined) cleanPatch.pageSize = patch.pageSize as PageSize;
  if (patch.pageColor !== undefined) cleanPatch.pageColor = patch.pageColor as PageColor;
  if (patch.margins !== undefined) cleanPatch.margins = patch.margins as PageMargins;
  if (patch.language !== undefined) cleanPatch.language = patch.language.slice(0, 16);
  if (patch.customFonts !== undefined) cleanPatch.customFonts = patch.customFonts.slice(0, 25);
  if (patch.showPageNumbers !== undefined) cleanPatch.showPageNumbers = patch.showPageNumbers;
  if (patch.indentParagraphs !== undefined) cleanPatch.indentParagraphs = patch.indentParagraphs;
  if (patch.lastOpenedAt !== undefined) cleanPatch.lastOpenedAt = Math.max(0, Math.floor(patch.lastOpenedAt));

  try {
    await updateDoc(doc(db, "pdfs", pdfId), cleanPatch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `pdfs/${pdfId}`);
  }
}

export async function movePdfToTrash(pdfId: string): Promise<{ deletedAt: number; purgeAt: number }> {
  const deletedAt = Date.now();
  const purgeAt = deletedAt + TRASH_RETENTION_MS;
  try {
    await updateDoc(doc(db, "pdfs", pdfId), {
      isTrashed: true,
      deletedAt,
      purgeAt,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `pdfs/${pdfId}`);
  }
  return { deletedAt, purgeAt };
}

export async function restorePdfFromTrash(pdfId: string): Promise<void> {
  try {
    await updateDoc(doc(db, "pdfs", pdfId), {
      isTrashed: false,
      deletedAt: 0,
      purgeAt: 0,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `pdfs/${pdfId}`);
  }
}

export async function permanentlyDeletePdf(pdfId: string): Promise<void> {
  try {
    const tabsSnap = await getDocs(query(collection(db, "pdfs", pdfId, "tabs"), limit(500)));
    const batch = writeBatch(db);
    tabsSnap.docs.forEach((t) => batch.delete(t.ref));
    batch.delete(doc(db, "pdfs", pdfId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `pdfs/${pdfId}`);
  }
}

export async function clearAllTrash(pdfs: PdfDocument[]): Promise<void> {
  const trashed = pdfs.filter((p) => p.isTrashed);
  await Promise.all(trashed.map((p) => permanentlyDeletePdf(p.id)));
}

export async function duplicatePdfDocument(
  source: PdfDocument,
  profile: UserProfile,
): Promise<PdfDocument> {
  const sourceTabs = await fetchPdfTabs(source.id);
  const newPdfId = makeId("pdf");
  const now = Date.now();
  const tabIdMap = new Map<string, string>();
  sourceTabs.forEach((t) => tabIdMap.set(t.id, makeId("tab")));

  const newPdf: PdfDocument = {
    ...source,
    id: newPdfId,
    ownerId: profile.uid,
    ownerUsername: profile.username,
    ownerName: profile.displayName,
    title: `${source.title} (Copy)`.slice(0, 140),
    visibility: "private",
    allowedUids: [],
    allowedUsernames: [],
    isTrashed: false,
    deletedAt: 0,
    purgeAt: 0,
    lastOpenedAt: now,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, "pdfs", newPdfId), newPdf);
    sourceTabs.forEach((t) => {
      const mappedId = tabIdMap.get(t.id)!;
      const mappedParent = t.parentId ? tabIdMap.get(t.parentId) || "" : "";
      batch.set(doc(db, "pdfs", newPdfId, "tabs", mappedId), {
        id: mappedId,
        pdfId: newPdfId,
        ownerId: profile.uid,
        parentId: mappedParent,
        orderIndex: t.orderIndex,
        title: t.title,
        contentHtml: t.contentHtml,
        dir: t.dir,
        wordCount: t.wordCount,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();

    // Copy synced image assets for the duplicated PDF (best-effort)
    try {
      const assetSnap = await getDocs(
        query(collection(db, "pdfs", source.id, "assets"), limit(500)),
      );
      if (!assetSnap.empty) {
        for (let i = 0; i < assetSnap.docs.length; i += 25) {
          const slice = assetSnap.docs.slice(i, i + 25);
          const assetBatch = writeBatch(db);
          slice.forEach((assetDoc) => {
            const data = assetDoc.data() as {
              id?: string;
              mimeType?: string;
              dataUrl?: string;
              width?: number;
              height?: number;
            };
            if (!data.dataUrl || !data.mimeType) return;
            assetBatch.set(doc(db, "pdfs", newPdfId, "assets", assetDoc.id), {
              id: assetDoc.id,
              pdfId: newPdfId,
              ownerId: profile.uid,
              mimeType: data.mimeType,
              dataUrl: data.dataUrl,
              width: data.width || 100,
              height: data.height || 100,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          });
          await assetBatch.commit();
        }
      }
    } catch {
      // Non-fatal if source assets cannot be copied
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `pdfs/${newPdfId}`);
  }

  return { ...newPdf, createdAt: now, updatedAt: now };
}

// ---------- PDF Tabs / Nested Sub-Documents ----------
export async function fetchPdfTabs(pdfId: string): Promise<PdfTab[]> {
  try {
    const q = query(collection(db, "pdfs", pdfId, "tabs"), limit(500));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as PdfTab)
      .sort((a, b) => a.orderIndex - b.orderIndex || a.id.localeCompare(b.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `pdfs/${pdfId}/tabs`);
  }
}

export async function createPdfTab(input: {
  pdfId: string;
  ownerId: string;
  parentId: string;
  orderIndex: number;
  title: string;
  contentHtml?: string;
  dir?: TextDirection;
}): Promise<PdfTab> {
  const tabId = makeId("tab");
  const contentHtml = (input.contentHtml || "").slice(0, 600000);
  const tab: PdfTab = {
    id: tabId,
    pdfId: input.pdfId,
    ownerId: input.ownerId,
    parentId: input.parentId || "",
    orderIndex: input.orderIndex,
    title: input.title.trim().slice(0, 140) || "Untitled Tab",
    contentHtml,
    dir: input.dir || "auto",
    wordCount: countWordsFromHtml(contentHtml),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, "pdfs", input.pdfId, "tabs", tabId), tab);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `pdfs/${input.pdfId}/tabs/${tabId}`);
  }
  return tab;
}

export async function updatePdfTab(
  pdfId: string,
  tabId: string,
  patch: Partial<Pick<PdfTab, "parentId" | "orderIndex" | "title" | "contentHtml" | "dir" | "wordCount">>,
): Promise<void> {
  const cleanPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.parentId !== undefined) cleanPatch.parentId = patch.parentId;
  if (patch.orderIndex !== undefined) cleanPatch.orderIndex = Math.max(0, Math.floor(patch.orderIndex));
  if (patch.title !== undefined) cleanPatch.title = patch.title.trim().slice(0, 140) || "Untitled Tab";
  if (patch.contentHtml !== undefined) cleanPatch.contentHtml = patch.contentHtml.slice(0, 600000);
  if (patch.dir !== undefined) cleanPatch.dir = patch.dir;
  if (patch.wordCount !== undefined) cleanPatch.wordCount = Math.max(0, Math.floor(patch.wordCount));

  try {
    await updateDoc(doc(db, "pdfs", pdfId, "tabs", tabId), cleanPatch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `pdfs/${pdfId}/tabs/${tabId}`);
  }
}

export async function deletePdfTabs(pdfId: string, tabIds: string[]): Promise<void> {
  try {
    const batch = writeBatch(db);
    for (const id of tabIds) {
      batch.delete(doc(db, "pdfs", pdfId, "tabs", id));
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `pdfs/${pdfId}/tabs`);
  }
}
