import JSZip from "jszip";
import { StoryPdfEntry, StoryTimeItem } from "../types";

const DB_NAME = "ultrawrite_story_time_v1";
const DB_VERSION = 1;
const STORE_NAME = "stories";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("ownerId", "ownerId", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Could not open local story storage."));
  });
}

function generateId(prefix = "story"): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unitIdx = 0;
  while (value >= 1024 && unitIdx < units.length - 1) {
    value /= 1024;
    unitIdx += 1;
  }
  return `${value >= 10 || unitIdx === 0 ? Math.round(value) : value.toFixed(1)} ${units[unitIdx]}`;
}

export async function listStories(ownerId: string): Promise<StoryTimeItem[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    const index = store.index("ownerId");
    const req = index.getAll(IDBKeyRange.only(ownerId));
    req.onsuccess = () => {
      const rows = (req.result as StoryTimeItem[]) || [];
      rows.sort((a, b) => (b.lastOpenedAt || 0) - (a.lastOpenedAt || 0));
      resolve(rows);
    };
    req.onerror = () => reject(req.error || new Error("Could not load stories."));
    tx.oncomplete = () => db.close();
  });
}

export async function saveStory(story: StoryTimeItem): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(story);
    req.onerror = () => reject(req.error || new Error("Could not save story."));
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error("Could not save story."));
    };
  });
}

export async function deleteStory(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const req = store.delete(id);
    req.onerror = () => reject(req.error || new Error("Could not delete story."));
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error("Could not delete story."));
    };
  });
}

export async function duplicateStory(story: StoryTimeItem): Promise<StoryTimeItem> {
  const now = Date.now();
  const clonedFiles: StoryPdfEntry[] = story.files.map((f) => ({
    ...f,
    id: generateId("pdf"),
    data: f.data.slice(0),
  }));
  const copy: StoryTimeItem = {
    ...story,
    id: generateId("story"),
    title: `${story.title} (Copy)`,
    files: clonedFiles,
    fileCount: clonedFiles.length,
    totalSize: clonedFiles.reduce((acc, f) => acc + f.size, 0),
    createdAt: now,
    lastOpenedAt: now,
  };
  await saveStory(copy);
  return copy;
}

export async function touchStoryOpened(story: StoryTimeItem): Promise<StoryTimeItem> {
  const updated: StoryTimeItem = { ...story, lastOpenedAt: Date.now() };
  await saveStory(updated);
  return updated;
}

export async function unzipStoryZip(file: File): Promise<StoryPdfEntry[]> {
  const isZipName = file.name.toLowerCase().endsWith(".zip");
  const isZipMime =
    file.type === "application/zip" ||
    file.type === "application/x-zip-compressed" ||
    file.type === "multipart/x-zip";

  if (!isZipName && !isZipMime) {
    throw new Error("Only .zip files are allowed.");
  }

  let zip: JSZip;
  try {
    const buffer = await file.arrayBuffer();
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new Error("Could not read this ZIP archive. Please choose a valid .zip file.");
  }

  const entries: StoryPdfEntry[] = [];
  const tasks: Array<Promise<void>> = [];

  zip.forEach((relativePath, zipEntry) => {
    if (zipEntry.dir) return;
    const normalized = relativePath.replace(/\\/g, "/");
    if (normalized.startsWith("__MACOSX/") || normalized.includes("/__MACOSX/")) return;
    const parts = normalized.split("/").filter(Boolean);
    const baseName = parts[parts.length - 1] || normalized;
    if (baseName.startsWith(".") || baseName.startsWith("._")) return;
    if (!baseName.toLowerCase().endsWith(".pdf")) return;

    tasks.push(
      (async () => {
        const data = await zipEntry.async("arraybuffer");
        entries.push({
          id: generateId("pdf"),
          name: baseName,
          path: normalized,
          size: data.byteLength,
          data,
        });
      })(),
    );
  });

  await Promise.all(tasks);

  entries.sort((a, b) =>
    a.path.localeCompare(b.path, undefined, { numeric: true, sensitivity: "base" }),
  );

  if (entries.length === 0) {
    throw new Error("No PDF files were found inside this ZIP archive.");
  }

  return entries;
}

function isIgnoredEntryPath(path: string): boolean {
  const normalized = path.replace(/\\/g, "/");
  if (normalized.startsWith("__MACOSX/") || normalized.includes("/__MACOSX/")) return true;
  const parts = normalized.split("/").filter(Boolean);
  const baseName = parts[parts.length - 1] || normalized;
  return baseName.startsWith(".") || baseName.startsWith("._");
}

function isPdfFileName(name: string): boolean {
  return name.toLowerCase().endsWith(".pdf");
}

function isZipFileName(name: string): boolean {
  return name.toLowerCase().endsWith(".zip");
}

async function fileToStoryEntry(file: File, relativePath?: string): Promise<StoryPdfEntry> {
  const data = await file.arrayBuffer();
  const cleanPath = (relativePath || file.name).replace(/\\/g, "/").replace(/^\/+/, "");
  return {
    id: generateId("pdf"),
    name: file.name,
    path: cleanPath || file.name,
    size: data.byteLength,
    data,
  };
}

export async function extractPdfsFromFolderFiles(
  fileList: FileList | File[],
): Promise<{ entries: StoryPdfEntry[]; folderName: string }> {
  const arr = Array.from(fileList);
  if (arr.length === 0) {
    throw new Error("This folder is empty and contains no PDF files.");
  }

  const firstRel = (arr[0] as File & { webkitRelativePath?: string }).webkitRelativePath || "";
  const folderName = firstRel ? firstRel.split("/")[0] : "";

  const pdfFiles = arr.filter((file) => {
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    if (isIgnoredEntryPath(rel)) return false;
    return isPdfFileName(file.name);
  });

  if (pdfFiles.length === 0) {
    throw new Error("This folder does not contain any PDF files.");
  }

  const entries = await Promise.all(
    pdfFiles.map((file) => {
      const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
      return fileToStoryEntry(file, rel);
    }),
  );

  entries.sort((a, b) =>
    a.path.localeCompare(b.path, undefined, { numeric: true, sensitivity: "base" }),
  );

  return { entries, folderName };
}

export async function extractPdfsFromSingleFiles(
  fileList: FileList | File[],
): Promise<StoryPdfEntry[]> {
  const arr = Array.from(fileList);
  if (arr.length === 0) {
    throw new Error("Please choose a PDF file.");
  }

  const pdfFiles = arr.filter((file) => isPdfFileName(file.name) && !isIgnoredEntryPath(file.name));
  if (pdfFiles.length === 0) {
    throw new Error("Only PDF files are supported here. No valid PDF file was found.");
  }

  const entries = await Promise.all(pdfFiles.map((file) => fileToStoryEntry(file, file.name)));
  entries.sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }),
  );
  return entries;
}

type WebkitEntryLike = {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  fullPath: string;
  file?: (cb: (f: File) => void, err?: (e: unknown) => void) => void;
  createReader?: () => {
    readEntries: (cb: (entries: WebkitEntryLike[]) => void, err?: (e: unknown) => void) => void;
  };
};

async function readDirectoryEntryRecursively(
  dirEntry: WebkitEntryLike,
): Promise<Array<{ file: File; relPath: string }>> {
  const reader = dirEntry.createReader?.();
  if (!reader) return [];

  const allEntries: WebkitEntryLike[] = [];
  // readEntries may return batches of ~100 entries on Chrome/Edge; loop until empty
  while (true) {
    const batch = await new Promise<WebkitEntryLike[]>((resolve, reject) => {
      reader.readEntries(resolve, reject);
    });
    if (!batch.length) break;
    allEntries.push(...batch);
  }

  const results: Array<{ file: File; relPath: string }> = [];
  for (const child of allEntries) {
    const childPath = child.fullPath.replace(/^\/+/, "");
    if (isIgnoredEntryPath(childPath)) continue;
    if (child.isDirectory) {
      const nested = await readDirectoryEntryRecursively(child);
      results.push(...nested);
    } else if (child.isFile && child.file) {
      const file = await new Promise<File>((resolve, reject) => {
        child.file!(resolve, reject);
      });
      results.push({ file, relPath: childPath || file.name });
    }
  }
  return results;
}

export async function extractPdfsFromDataTransfer(
  dataTransfer: DataTransfer,
): Promise<{ entries: StoryPdfEntry[]; suggestedName: string }> {
  const items = Array.from(dataTransfer.items || []);
  const entries: StoryPdfEntry[] = [];
  let suggestedName = "";

  const webkitEntries = items
    .map((item) => {
      const fn = item.webkitGetAsEntry as (() => WebkitEntryLike | null) | undefined;
      return fn ? fn.call(item) : null;
    })
    .filter((x): x is WebkitEntryLike => x !== null);

  if (webkitEntries.length > 0) {
    const foundNothingErrors: string[] = [];

    for (const entry of webkitEntries) {
      if (entry.isDirectory) {
        if (!suggestedName) suggestedName = entry.name;
        const dirFiles = await readDirectoryEntryRecursively(entry);
        const pdfOnly = dirFiles.filter(
          (item) => !isIgnoredEntryPath(item.relPath) && isPdfFileName(item.file.name),
        );
        if (pdfOnly.length === 0) {
          foundNothingErrors.push(`Folder "${entry.name}" does not contain any PDF files.`);
          continue;
        }
        const extracted = await Promise.all(
          pdfOnly.map((item) => fileToStoryEntry(item.file, item.relPath)),
        );
        entries.push(...extracted);
      } else if (entry.isFile && entry.file) {
        const file = await new Promise<File>((resolve, reject) => {
          entry.file!(resolve, reject);
        });
        if (isZipFileName(file.name)) {
          if (!suggestedName) suggestedName = file.name.replace(/\.zip$/i, "").trim();
          try {
            const zipEntries = await unzipStoryZip(file);
            entries.push(...zipEntries);
          } catch (err) {
            foundNothingErrors.push(
              err instanceof Error ? err.message : `No PDF files found in "${file.name}".`,
            );
          }
        } else if (isPdfFileName(file.name)) {
          if (!suggestedName) suggestedName = file.name.replace(/\.pdf$/i, "").trim();
          entries.push(await fileToStoryEntry(file, file.name));
        } else {
          foundNothingErrors.push(`"${file.name}" is not a PDF, ZIP, or folder.`);
        }
      }
    }

    if (entries.length === 0) {
      throw new Error(
        foundNothingErrors[0] || "No PDF files were found in the dropped item.",
      );
    }

    entries.sort((a, b) =>
      a.path.localeCompare(b.path, undefined, { numeric: true, sensitivity: "base" }),
    );
    return { entries, suggestedName };
  }

  // Fallback for browsers without webkitGetAsEntry
  const rawFiles = Array.from(dataTransfer.files || []);
  if (rawFiles.length === 0) {
    throw new Error("No files detected.");
  }

  const errors: string[] = [];
  for (const file of rawFiles) {
    if (isZipFileName(file.name)) {
      if (!suggestedName) suggestedName = file.name.replace(/\.zip$/i, "").trim();
      try {
        const zipEntries = await unzipStoryZip(file);
        entries.push(...zipEntries);
      } catch (err) {
        errors.push(err instanceof Error ? err.message : `No PDF files found in "${file.name}".`);
      }
    } else if (isPdfFileName(file.name)) {
      if (!suggestedName) suggestedName = file.name.replace(/\.pdf$/i, "").trim();
      entries.push(await fileToStoryEntry(file, file.name));
    } else {
      errors.push(`"${file.name}" is not a PDF or ZIP file.`);
    }
  }

  if (entries.length === 0) {
    throw new Error(errors[0] || "No PDF files were found.");
  }

  entries.sort((a, b) =>
    a.path.localeCompare(b.path, undefined, { numeric: true, sensitivity: "base" }),
  );
  return { entries, suggestedName };
}

export function buildStoryFromEntries(params: {
  ownerId: string;
  title: string;
  files: StoryPdfEntry[];
}): StoryTimeItem {
  const now = Date.now();
  return {
    id: generateId("story"),
    ownerId: params.ownerId,
    title: params.title.trim(),
    files: params.files,
    fileCount: params.files.length,
    totalSize: params.files.reduce((sum, f) => sum + f.size, 0),
    createdAt: now,
    lastOpenedAt: now,
  };
}

export async function downloadStoryAsZip(story: StoryTimeItem): Promise<void> {
  const zip = new JSZip();
  const usedPaths = new Set<string>();

  for (const entry of story.files) {
    let targetPath = entry.path || entry.name;
    if (usedPaths.has(targetPath)) {
      const dotIdx = targetPath.lastIndexOf(".");
      const stem = dotIdx > 0 ? targetPath.slice(0, dotIdx) : targetPath;
      const ext = dotIdx > 0 ? targetPath.slice(dotIdx) : "";
      let counter = 2;
      while (usedPaths.has(`${stem}_${counter}${ext}`)) counter += 1;
      targetPath = `${stem}_${counter}${ext}`;
    }
    usedPaths.add(targetPath);
    zip.file(targetPath, entry.data);
  }

  const blob = await zip.generateAsync({ type: "blob" });
  const url = URL.createObjectURL(blob);
  const safeName =
    story.title
      .trim()
      .replace(/[\\/:*?"<>|]+/g, "_")
      .replace(/\s+/g, " ") || "story";
  const a = document.createElement("a");
  a.href = url;
  a.download = `${safeName}.zip`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

// ---------------------------------------------------------------------------
// Story Time reading progress (synchronous localStorage so sudden tab/window
// close via beforeunload / pagehide / visibilitychange always persists)
// ---------------------------------------------------------------------------

export interface StoryLineBookmark {
  page: number;
  /** Vertical offset inside the page from 0 (top) to 1 (bottom) */
  yRatio: number;
  updatedAt: number;
}

export interface StoryReadingProgress {
  recentPage: number | null;
  recentUpdatedAt: number;
  lineBookmark: StoryLineBookmark | null;
}

const PROGRESS_STORAGE_KEY = "ultrawrite_story_progress_v1";

type ProgressMap = Record<string, StoryReadingProgress>;

function makeProgressKey(storyId: string, fileId: string): string {
  return `${storyId}::${fileId}`;
}

function readProgressMap(): ProgressMap {
  try {
    if (typeof localStorage === "undefined") return {};
    const raw = localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as ProgressMap) : {};
  } catch {
    return {};
  }
}

function writeProgressMap(map: ProgressMap): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function getStoryFileProgress(
  storyId: string,
  fileId: string,
): StoryReadingProgress | null {
  if (!storyId || !fileId) return null;
  const map = readProgressMap();
  return map[makeProgressKey(storyId, fileId)] || null;
}

export function saveStoryRecentPage(
  storyId: string,
  fileId: string,
  page: number,
): void {
  if (!storyId || !fileId) return;
  const safePage = Math.max(1, Math.round(page));
  const map = readProgressMap();
  const key = makeProgressKey(storyId, fileId);
  const existing = map[key];
  map[key] = {
    recentPage: safePage,
    recentUpdatedAt: Date.now(),
    lineBookmark: existing?.lineBookmark ?? null,
  };
  writeProgressMap(map);
}

export function clearStoryRecentPage(storyId: string, fileId: string): void {
  if (!storyId || !fileId) return;
  const map = readProgressMap();
  const key = makeProgressKey(storyId, fileId);
  const existing = map[key];
  if (!existing) return;
  if (!existing.lineBookmark) {
    delete map[key];
  } else {
    map[key] = {
      ...existing,
      recentPage: null,
      recentUpdatedAt: Date.now(),
    };
  }
  writeProgressMap(map);
}

export function saveStoryLineBookmark(
  storyId: string,
  fileId: string,
  page: number,
  yRatio: number,
): StoryLineBookmark {
  const safePage = Math.max(1, Math.round(page));
  const safeRatio = Math.max(0.01, Math.min(0.99, yRatio));
  const bookmark: StoryLineBookmark = {
    page: safePage,
    yRatio: safeRatio,
    updatedAt: Date.now(),
  };
  if (storyId && fileId) {
    const map = readProgressMap();
    const key = makeProgressKey(storyId, fileId);
    const existing = map[key];
    map[key] = {
      recentPage: existing?.recentPage ?? null,
      recentUpdatedAt: existing?.recentUpdatedAt ?? 0,
      lineBookmark: bookmark,
    };
    writeProgressMap(map);
  }
  return bookmark;
}

export function clearStoryLineBookmark(storyId: string, fileId: string): void {
  if (!storyId || !fileId) return;
  const map = readProgressMap();
  const key = makeProgressKey(storyId, fileId);
  const existing = map[key];
  if (!existing) return;
  if (existing.recentPage === null) {
    delete map[key];
  } else {
    map[key] = {
      ...existing,
      lineBookmark: null,
    };
  }
  writeProgressMap(map);
}

export function deleteStoryProgress(storyId: string): void {
  if (!storyId) return;
  const map = readProgressMap();
  const prefix = `${storyId}::`;
  let changed = false;
  for (const key of Object.keys(map)) {
    if (key.startsWith(prefix)) {
      delete map[key];
      changed = true;
    }
  }
  if (changed) writeProgressMap(map);
}

