import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
} from "firebase/firestore";
import { auth, db } from "../firebase";

const DB_NAME = "ultrawrite_imported_assets_v1";
const DB_VERSION = 1;
const STORE_NAME = "assets";
const MAX_CLOUD_DATA_URL_LEN = 780_000;
const ALLOWED_MIME_TYPES = new Set(["image/webp", "image/jpeg", "image/png"]);
const ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

/** Transparent 1×1 SVG used while loading or when an asset is unavailable, preventing broken-image icons. */
export const EMPTY_ASSET_PLACEHOLDER =
  "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1' height='1'/%3E";

export interface ImportedAssetRecord {
  id: string;
  pdfId: string;
  blob: Blob;
  mimeType: string;
  width: number;
  height: number;
  cloudSynced?: boolean;
}

const dataUrlCache = new Map<string, string>();
const inFlightDownloads = new Map<string, Promise<string | null>>();
const inFlightUploads = new Map<string, Promise<boolean>>();

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const dbInstance = req.result;
      if (!dbInstance.objectStoreNames.contains(STORE_NAME)) {
        const store = dbInstance.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("pdfId", "pdfId", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Could not open image asset storage."));
  });
}

function normalizeMimeType(raw?: string): "image/webp" | "image/jpeg" | "image/png" {
  const clean = (raw || "").toLowerCase().trim();
  if (clean === "image/webp" || clean === "image/jpeg" || clean === "image/png") {
    return clean;
  }
  if (clean === "image/jpg") return "image/jpeg";
  return "image/webp";
}

function clampDim(n: number | undefined, fallback = 100): number {
  const v = Math.round(Number(n) || fallback);
  return Math.max(1, Math.min(4096, v));
}

function isRealImageDataUrl(src: string): boolean {
  return (
    src.startsWith("data:image/webp;base64,") ||
    src.startsWith("data:image/jpeg;base64,") ||
    src.startsWith("data:image/png;base64,")
  );
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || "").replace(/\s+/g, ""));
    reader.onerror = () => reject(reader.error || new Error("Could not read image blob."));
    reader.readAsDataURL(blob);
  });
}

function dataUrlToBlob(dataUrl: string, fallbackMime: string): Blob | null {
  try {
    const commaIdx = dataUrl.indexOf(",");
    if (commaIdx < 0) return null;
    const header = dataUrl.slice(0, commaIdx);
    const base64 = dataUrl.slice(commaIdx + 1);
    const mimeMatch = header.match(/^data:([^;]+);base64$/i);
    const mime = normalizeMimeType(mimeMatch?.[1] || fallbackMime);
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

async function compressBlobForCloud(
  blob: Blob,
  width: number,
  height: number,
): Promise<{ dataUrl: string; mimeType: "image/webp" | "image/jpeg" | "image/png"; width: number; height: number } | null> {
  const baseMime = normalizeMimeType(blob.type);
  const rawDataUrl = await blobToDataUrl(blob);
  if (
    ALLOWED_MIME_TYPES.has(baseMime) &&
    rawDataUrl.startsWith(`data:${baseMime};base64,`) &&
    rawDataUrl.length <= MAX_CLOUD_DATA_URL_LEN
  ) {
    return {
      dataUrl: rawDataUrl,
      mimeType: baseMime,
      width: clampDim(width),
      height: clampDim(height),
    };
  }

  // Re-encode onto an offscreen canvas until safely under Firestore's 1 MiB document cap
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode image for cloud sync."));
      el.src = objectUrl;
    });

    const natW = clampDim(img.naturalWidth || width);
    const natH = clampDim(img.naturalHeight || height);
    const attempts = [
      { maxDim: 1100, quality: 0.82 },
      { maxDim: 900, quality: 0.72 },
      { maxDim: 720, quality: 0.62 },
      { maxDim: 560, quality: 0.54 },
    ];

    for (const attempt of attempts) {
      const scale = Math.min(1, attempt.maxDim / Math.max(natW, natH));
      const tw = clampDim(natW * scale);
      const th = clampDim(natH * scale);
      const canvas = document.createElement("canvas");
      canvas.width = tw;
      canvas.height = th;
      const ctx = canvas.getContext("2d", { alpha: false });
      if (!ctx) return null;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, tw, th);
      ctx.drawImage(img, 0, 0, tw, th);

      let outUrl = canvas.toDataURL("image/webp", attempt.quality);
      let outMime: "image/webp" | "image/jpeg" = "image/webp";
      if (!outUrl.startsWith("data:image/webp;base64,")) {
        outUrl = canvas.toDataURL("image/jpeg", attempt.quality);
        outMime = "image/jpeg";
      }
      canvas.width = 0;
      canvas.height = 0;

      if (outUrl.length <= MAX_CLOUD_DATA_URL_LEN) {
        return { dataUrl: outUrl, mimeType: outMime, width: tw, height: th };
      }
    }
    return null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function putLocalRecord(record: ImportedAssetRecord): Promise<void> {
  const dbInstance = await openDb();
  return new Promise((resolve, reject) => {
    const tx = dbInstance.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    store.put(record);
    tx.oncomplete = () => {
      dbInstance.close();
      resolve();
    };
    tx.onerror = () => {
      dbInstance.close();
      reject(tx.error || new Error("Could not save imported image."));
    };
  });
}

async function getLocalRecord(id: string): Promise<ImportedAssetRecord | null> {
  const dbInstance = await openDb();
  return new Promise((resolve) => {
    const tx = dbInstance.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(id);
    req.onsuccess = () => resolve((req.result as ImportedAssetRecord | undefined) || null);
    req.onerror = () => resolve(null);
    tx.oncomplete = () => dbInstance.close();
  });
}

async function uploadAssetRecordToCloud(
  record: ImportedAssetRecord,
  ownerId: string,
): Promise<boolean> {
  if (!ownerId || !ID_PATTERN.test(record.id) || !ID_PATTERN.test(record.pdfId)) {
    return false;
  }
  const cacheKey = `${record.pdfId}::${record.id}`;
  const existingTask = inFlightUploads.get(cacheKey);
  if (existingTask) return existingTask;

  const task = (async () => {
    try {
      const assetRef = doc(db, "pdfs", record.pdfId, "assets", record.id);
      // Avoid overwriting an existing asset doc (createdAt is immutable under Firestore rules)
      const existingSnap = await getDoc(assetRef);
      if (existingSnap.exists()) {
        await putLocalRecord({ ...record, cloudSynced: true }).catch(() => {});
        return true;
      }

      const prepared = await compressBlobForCloud(record.blob, record.width, record.height);
      if (!prepared) {
        console.warn("[assets] Could not compress image under Firestore limit:", record.id);
        return false;
      }
      await setDoc(assetRef, {
        id: record.id,
        pdfId: record.pdfId,
        ownerId,
        mimeType: prepared.mimeType,
        dataUrl: prepared.dataUrl,
        width: prepared.width,
        height: prepared.height,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      dataUrlCache.set(record.id, prepared.dataUrl);
      await putLocalRecord({ ...record, cloudSynced: true }).catch(() => {});
      return true;
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (code === "already-exists") {
        await putLocalRecord({ ...record, cloudSynced: true }).catch(() => {});
        return true;
      }
      console.warn("[assets] Cloud upload failed:", record.id, err);
      return false;
    } finally {
      inFlightUploads.delete(cacheKey);
    }
  })();

  inFlightUploads.set(cacheKey, task);
  return task;
}

async function fetchAssetDataUrlFromCloud(id: string, pdfId: string): Promise<string | null> {
  if (!pdfId || !ID_PATTERN.test(id) || !ID_PATTERN.test(pdfId)) {
    return null;
  }
  if (!auth.currentUser) return null;

  const cacheKey = `${pdfId}::${id}`;
  const existingTask = inFlightDownloads.get(cacheKey);
  if (existingTask) return existingTask;

  const task = (async () => {
    try {
      const snap = await getDoc(doc(db, "pdfs", pdfId, "assets", id));
      if (!snap.exists()) return null;
      const data = snap.data() as {
        dataUrl?: string;
        mimeType?: string;
        width?: number;
        height?: number;
      };
      if (typeof data.dataUrl !== "string" || !isRealImageDataUrl(data.dataUrl)) {
        console.warn("[assets] Invalid cloud image dataUrl:", id);
        return null;
      }
      dataUrlCache.set(id, data.dataUrl);

      const blob = dataUrlToBlob(data.dataUrl, data.mimeType || "image/webp");
      if (blob) {
        await putLocalRecord({
          id,
          pdfId,
          blob,
          mimeType: blob.type || normalizeMimeType(data.mimeType),
          width: clampDim(data.width),
          height: clampDim(data.height),
          cloudSynced: true,
        }).catch(() => {});
      }

      return data.dataUrl;
    } catch (err) {
      console.warn("[assets] Cloud download failed:", id, err);
      return null;
    } finally {
      inFlightDownloads.delete(cacheKey);
    }
  })();

  inFlightDownloads.set(cacheKey, task);
  return task;
}

export async function saveImportedAssets(
  records: ImportedAssetRecord[],
  options?: { ownerId?: string },
): Promise<void> {
  if (records.length === 0) return;

  // 1. Save locally to IndexedDB immediately for instant rendering
  const dbInstance = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = dbInstance.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    for (const rec of records) {
      store.put({ ...rec, cloudSynced: false });
    }
    tx.oncomplete = () => {
      dbInstance.close();
      resolve();
    };
    tx.onerror = () => {
      dbInstance.close();
      reject(tx.error || new Error("Could not save imported images."));
    };
  });

  // 2. Upload to Firestore subcollection so images work in the published browser & all devices
  const ownerId = options?.ownerId || auth.currentUser?.uid || "";
  if (!ownerId) return;

  const CONCURRENCY = 4;
  for (let i = 0; i < records.length; i += CONCURRENCY) {
    const slice = records.slice(i, i + CONCURRENCY);
    await Promise.allSettled(slice.map((rec) => uploadAssetRecordToCloud(rec, ownerId)));
  }
}

export async function getImportedAssetBlob(id: string, pdfId?: string): Promise<Blob | null> {
  const local = await getLocalRecord(id);
  if (local?.blob) return local.blob;
  if (pdfId) {
    const dataUrl = await fetchAssetDataUrlFromCloud(id, pdfId);
    if (dataUrl) return dataUrlToBlob(dataUrl, "image/webp");
  }
  return null;
}

export async function getImportedAssetUrl(
  id: string,
  pdfId?: string,
  options?: { bypassCache?: boolean },
): Promise<string | null> {
  if (!options?.bypassCache) {
    const cached = dataUrlCache.get(id);
    if (cached && isRealImageDataUrl(cached)) return cached;

    const local = await getLocalRecord(id);
    if (local?.blob) {
      try {
        const dataUrl = await blobToDataUrl(local.blob);
        if (isRealImageDataUrl(dataUrl)) {
          dataUrlCache.set(id, dataUrl);
          return dataUrl;
        }
      } catch (err) {
        console.warn("[assets] Local blob decode failed:", id, err);
      }
    }
  } else {
    dataUrlCache.delete(id);
  }

  if (pdfId) {
    return fetchAssetDataUrlFromCloud(id, pdfId);
  }
  return null;
}

export async function deleteImportedAssetsByPdf(pdfId: string): Promise<void> {
  try {
    const dbInstance = await openDb();
    await new Promise<void>((resolve) => {
      const tx = dbInstance.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const index = store.index("pdfId");
      const req = index.getAllKeys(IDBKeyRange.only(pdfId));
      req.onsuccess = () => {
        const keys = req.result || [];
        for (const k of keys) {
          store.delete(k);
          dataUrlCache.delete(String(k));
        }
      };
      tx.oncomplete = () => {
        dbInstance.close();
        resolve();
      };
      tx.onerror = () => {
        dbInstance.close();
        resolve();
      };
    });
  } catch {
    // ignore local cleanup failures
  }

  // Also clean up synced Firestore assets for this PDF
  if (auth.currentUser && ID_PATTERN.test(pdfId)) {
    try {
      const snap = await getDocs(query(collection(db, "pdfs", pdfId, "assets"), limit(500)));
      if (!snap.empty) {
        const batch = writeBatch(db);
        snap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    } catch (err) {
      console.warn("[assets] Cloud cleanup failed:", pdfId, err);
    }
  }
}

/**
 * Hydrates all <img data-uw-asset="..."> elements inside a root node with cached data URLs.
 * Uses a transparent placeholder while loading/missing so browsers never show broken-image icons.
 * Automatically falls back to Firestore (/pdfs/{pdfId}/assets/{assetId}) when missing locally
 * (e.g., on the published domain or another device), and opportunistically syncs legacy
 * IndexedDB-only assets to Firestore when the signed-in owner opens the document.
 */
export async function hydrateAssetImages(
  rootEl: HTMLElement,
  pdfId?: string,
  options?: { syncLocalToCloud?: boolean },
): Promise<number> {
  const imgs = Array.from(rootEl.querySelectorAll("img[data-uw-asset]")) as HTMLImageElement[];
  if (imgs.length === 0) return 0;

  const ownerId = options?.syncLocalToCloud ? auth.currentUser?.uid || "" : "";
  const toUpload: ImportedAssetRecord[] = [];
  const seenUploadIds = new Set<string>();
  let hydrated = 0;

  await Promise.all(
    imgs.map(async (img) => {
      const assetId = img.getAttribute("data-uw-asset");
      if (!assetId) return;

      const curSrc = img.getAttribute("src") || "";
      const hasValidData =
        isRealImageDataUrl(curSrc) &&
        (!img.complete || img.naturalWidth > 0);

      // Immediately replace empty src with a transparent placeholder to avoid broken-image flicker
      if (!hasValidData && (!curSrc || curSrc === EMPTY_ASSET_PLACEHOLDER || curSrc.startsWith("blob:"))) {
        img.setAttribute("src", EMPTY_ASSET_PLACEHOLDER);
        img.setAttribute("data-uw-asset-state", "loading");
      }

      // Even if already hydrated locally, queue legacy unsynced assets for background cloud upload
      if (ownerId && pdfId && !seenUploadIds.has(assetId)) {
        const localRec = await getLocalRecord(assetId);
        if (localRec?.blob && !localRec.cloudSynced) {
          seenUploadIds.add(assetId);
          toUpload.push({ ...localRec, pdfId });
        }
      }

      if (hasValidData) {
        img.removeAttribute("data-uw-asset-state");
        return;
      }

      let url = await getImportedAssetUrl(assetId, pdfId);
      if (!url) {
        img.setAttribute("src", EMPTY_ASSET_PLACEHOLDER);
        img.setAttribute("data-uw-asset-state", "missing");
        return;
      }

      const loaded = await new Promise<boolean>((resolve) => {
        const onLoad = () => {
          cleanup();
          resolve(true);
        };
        const onError = () => {
          cleanup();
          resolve(false);
        };
        const cleanup = () => {
          img.removeEventListener("load", onLoad);
          img.removeEventListener("error", onError);
        };
        img.addEventListener("load", onLoad);
        img.addEventListener("error", onError);
        img.src = url!;
        if (img.complete && img.naturalWidth > 0) {
          cleanup();
          resolve(true);
        }
      });

      if (!loaded && pdfId && !img.getAttribute("data-uw-retried")) {
        img.setAttribute("data-uw-retried", "1");
        url = await getImportedAssetUrl(assetId, pdfId, { bypassCache: true });
        if (url) {
          img.src = url;
          img.removeAttribute("data-uw-asset-state");
          hydrated += 1;
          return;
        }
      }

      if (loaded) {
        img.removeAttribute("data-uw-asset-state");
        img.removeAttribute("data-uw-retried");
        hydrated += 1;
      } else {
        img.setAttribute("src", EMPTY_ASSET_PLACEHOLDER);
        img.setAttribute("data-uw-asset-state", "missing");
      }
    }),
  );

  // Opportunistically migrate pre-existing local assets to Firestore in the background
  if (ownerId && toUpload.length > 0) {
    void (async () => {
      const CONCURRENCY = 3;
      for (let i = 0; i < toUpload.length; i += CONCURRENCY) {
        const slice = toUpload.slice(i, i + CONCURRENCY);
        await Promise.allSettled(slice.map((rec) => uploadAssetRecordToCloud(rec, ownerId)));
      }
    })();
  }

  return hydrated;
}

/**
 * Opportunistically uploads all unsynced local IndexedDB images belonging to a PDF
 * into Firestore so previously imported PDFs appear on the published site across all tabs.
 */
export async function syncPdfLocalAssetsToCloud(pdfId: string): Promise<void> {
  const ownerId = auth.currentUser?.uid || "";
  if (!ownerId || !ID_PATTERN.test(pdfId)) return;
  try {
    const dbInstance = await openDb();
    const unsynced = await new Promise<ImportedAssetRecord[]>((resolve) => {
      const tx = dbInstance.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const index = store.index("pdfId");
      const req = index.getAll(IDBKeyRange.only(pdfId));
      req.onsuccess = () => {
        const rows = (req.result as ImportedAssetRecord[] | undefined) || [];
        resolve(rows.filter((r) => r?.blob && !r.cloudSynced));
      };
      req.onerror = () => resolve([]);
      tx.oncomplete = () => dbInstance.close();
    });
    if (unsynced.length === 0) return;
    const CONCURRENCY = 3;
    for (let i = 0; i < unsynced.length; i += CONCURRENCY) {
      const slice = unsynced.slice(i, i + CONCURRENCY);
      await Promise.allSettled(slice.map((rec) => uploadAssetRecordToCloud({ ...rec, pdfId }, ownerId)));
    }
  } catch (err) {
    console.warn("[assets] Background sync failed:", pdfId, err);
  }
}

/** Strips temporary blob:/data: src values and UI state flags on <img data-uw-asset="..."> before persisting HTML to Firestore */
export function dehydrateAssetImages(html: string): string {
  if (!html.includes("data-uw-asset")) return html;
  try {
    const template = document.createElement("template");
    template.innerHTML = html;
    const imgs = template.content.querySelectorAll("img[data-uw-asset]");
    imgs.forEach((img) => {
      img.removeAttribute("data-uw-asset-state");
      img.removeAttribute("data-uw-retried");
      const src = img.getAttribute("src") || "";
      if (src.startsWith("blob:") || src.startsWith("data:")) {
        img.setAttribute("src", "");
      }
    });
    return template.innerHTML;
  } catch {
    return html;
  }
}
