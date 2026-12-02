'use client';

const DB_NAME = 'synthesia_assets_db';
const STORE_NAME = 'settings_media';
const BG_KEY = 'custom_background_image';
const BUTTON_ICON_KEY = 'custom_button_icon';

function openAssetsDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function saveAssetToDB(key: string, dataUrl: string): Promise<void> {
  if (typeof window === 'undefined' || !window.indexedDB) return;
  const db = await openAssetsDB();
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(dataUrl, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    } catch (e) {
      reject(e);
    }
  });
}

async function loadAssetFromDB(key: string): Promise<string | null> {
  if (typeof window === 'undefined' || !window.indexedDB) return null;
  try {
    const db = await openAssetsDB();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const getReq = tx.objectStore(STORE_NAME).get(key);
      getReq.onsuccess = () => resolve((getReq.result as string) || null);
      getReq.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function removeAssetFromDB(key: string): Promise<void> {
  if (typeof window === 'undefined' || !window.indexedDB) return;
  try {
    const db = await openAssetsDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore cleanup errors
  }
}

/**
 * Safely saves a custom background image data string into IndexedDB
 */
export async function saveCustomBackgroundToDB(dataUrl: string): Promise<void> {
  return saveAssetToDB(BG_KEY, dataUrl);
}

/**
 * Safely loads the custom background image data string from IndexedDB
 */
export async function loadCustomBackgroundFromDB(): Promise<string | null> {
  return loadAssetFromDB(BG_KEY);
}

/**
 * Removes the custom background image from IndexedDB
 */
export async function removeCustomBackgroundFromDB(): Promise<void> {
  return removeAssetFromDB(BG_KEY);
}

/**
 * Safely saves a custom button/note icon data string into IndexedDB
 */
export async function saveButtonIconToDB(dataUrl: string): Promise<void> {
  return saveAssetToDB(BUTTON_ICON_KEY, dataUrl);
}

/**
 * Safely loads the custom button/note icon data string from IndexedDB
 */
export async function loadButtonIconFromDB(): Promise<string | null> {
  return loadAssetFromDB(BUTTON_ICON_KEY);
}

/**
 * Removes the custom button/note icon from IndexedDB
 */
export async function removeButtonIconFromDB(): Promise<void> {
  return removeAssetFromDB(BUTTON_ICON_KEY);
}

/**
 * Compresses/resizes an uploaded image file before storing if oversized
 */
export function compressImageFile(file: File, maxDim = 2560, quality = 0.88): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = e => {
      const result = e.target?.result as string;
      if (!result) return reject(new Error('Failed to read file'));

      // Keep GIF or SVG or small images untouched
      if (file.type === 'image/svg+xml' || file.type === 'image/gif' || file.size < 750 * 1024) {
        return resolve(result);
      }

      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          return resolve(result);
        }
        ctx.drawImage(img, 0, 0, width, height);
        const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        const compressed = canvas.toDataURL(mime, quality);
        resolve(compressed);
      };
      img.onerror = () => resolve(result);
      img.src = result;
    };
    reader.onerror = err => reject(err);
    reader.readAsDataURL(file);
  });
}
