import { CaptionSegment, CaptionStyle } from '../types/captions';

export interface SavedProjectMeta {
  id: string;
  name: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  duration: number;
  width: number;
  height: number;
  thumbnailDataUrl?: string;
  segments: CaptionSegment[];
  style: CaptionStyle;
  wordsPerCaption: number;
  createdAt: number;
  updatedAt: number;
}

interface SavedProjectMedia {
  id: string;
  blob: Blob;
}

const DB_NAME = 'captioncraft_browser_db_v1';
const DB_VERSION = 1;
const STORE_META = 'project_meta';
const STORE_MEDIA = 'project_media';

function openProjectsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_META)) {
        const metaStore = db.createObjectStore(STORE_META, { keyPath: 'id' });
        metaStore.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_MEDIA)) {
        db.createObjectStore(STORE_MEDIA, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error || new Error('Failed to open browser IndexedDB storage.'));
  });
}

/**
 * Requests persistent browser storage so mobile/desktop browsers don't auto-clear saved projects.
 */
export async function requestPersistentBrowserStorage(): Promise<void> {
  try {
    if (navigator.storage && navigator.storage.persist) {
      await navigator.storage.persist();
    }
  } catch {
    // Ignore if unsupported
  }
}

/**
 * Saves a brand-new video project (both binary video Blob and metadata) in the device browser's IndexedDB.
 */
export async function createBrowserProject(
  meta: SavedProjectMeta,
  videoFile: File
): Promise<void> {
  await requestPersistentBrowserStorage();
  const db = await openProjectsDb();

  // Zero-copy slice into a clean Blob for maximum cross-browser compatibility (including iOS Safari)
  const safeBlob = videoFile.slice(0, videoFile.size, videoFile.type || 'video/mp4');

  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_META, STORE_MEDIA], 'readwrite');
    tx.objectStore(STORE_META).put(meta);
    tx.objectStore(STORE_MEDIA).put({ id: meta.id, blob: safeBlob } satisfies SavedProjectMedia);

    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to save project in browser storage.'));
    };
  });
}

/**
 * Fast auto-save of project metadata (captions, edits, styling, thumbnail, dimensions)
 * without re-writing the large video binary Blob on every edit!
 */
export async function updateBrowserProjectMeta(meta: SavedProjectMeta): Promise<void> {
  const db = await openProjectsDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readwrite');
    tx.objectStore(STORE_META).put({
      ...meta,
      updatedAt: Date.now(),
    });
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to update project metadata.'));
    };
  });
}

/**
 * Lists all saved projects on this device/browser, sorted newest-edited first.
 */
export async function listBrowserProjects(): Promise<SavedProjectMeta[]> {
  const db = await openProjectsDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readonly');
    const req = tx.objectStore(STORE_META).getAll();
    req.onsuccess = () => {
      db.close();
      const items = (req.result as SavedProjectMeta[]) || [];
      items.sort((a, b) => b.updatedAt - a.updatedAt);
      resolve(items);
    };
    req.onerror = () => {
      db.close();
      reject(req.error || new Error('Failed to read saved projects.'));
    };
  });
}

/**
 * Loads a complete saved project (metadata + reconstructed File) from IndexedDB.
 */
export async function loadBrowserProject(
  projectId: string
): Promise<{ meta: SavedProjectMeta; file: File } | null> {
  const db = await openProjectsDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_META, STORE_MEDIA], 'readonly');
    const metaReq = tx.objectStore(STORE_META).get(projectId);
    const mediaReq = tx.objectStore(STORE_MEDIA).get(projectId);

    tx.oncomplete = () => {
      db.close();
      const meta = metaReq.result as SavedProjectMeta | undefined;
      const media = mediaReq.result as SavedProjectMedia | undefined;
      if (!meta || !media?.blob) {
        resolve(null);
        return;
      }
      const reconstructedFile = new File([media.blob], meta.fileName, {
        type: meta.mimeType || media.blob.type || 'video/mp4',
        lastModified: meta.updatedAt,
      });
      resolve({ meta, file: reconstructedFile });
    };

    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to load project from browser.'));
    };
  });
}

/**
 * Permanently deletes a saved project and frees its video storage from this browser.
 */
export async function deleteBrowserProject(projectId: string): Promise<void> {
  const db = await openProjectsDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_META, STORE_MEDIA], 'readwrite');
    tx.objectStore(STORE_META).delete(projectId);
    tx.objectStore(STORE_MEDIA).delete(projectId);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to delete project.'));
    };
  });
}

/**
 * Captures a lightweight JPEG thumbnail data URL from a loaded video element.
 */
export function captureVideoThumbnail(videoFile: File): Promise<string | undefined> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(videoFile);
    const vid = document.createElement('video');
    vid.src = url;
    vid.muted = true;
    vid.playsInline = true;
    vid.preload = 'metadata';

    const cleanup = () => {
      URL.revokeObjectURL(url);
    };

    const timeout = window.setTimeout(() => {
      cleanup();
      resolve(undefined);
    }, 4000);

    vid.onloadedmetadata = () => {
      vid.currentTime = Math.min(0.5, Math.max(0, (vid.duration || 1) * 0.1));
    };

    vid.onseeked = () => {
      window.clearTimeout(timeout);
      try {
        const rawW = vid.videoWidth || 320;
        const rawH = vid.videoHeight || 180;
        const scale = 240 / Math.max(rawW, rawH);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(48, Math.round(rawW * scale));
        canvas.height = Math.max(48, Math.round(rawH * scale));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.68);
          cleanup();
          resolve(dataUrl);
          return;
        }
      } catch {
        // Ignore thumbnail error
      }
      cleanup();
      resolve(undefined);
    };

    vid.onerror = () => {
      window.clearTimeout(timeout);
      cleanup();
      resolve(undefined);
    };
  });
}

