/**
 * IndexedDB Voiceover Persistence Store
 *
 * Persists user-uploaded voiceover Blobs across page reloads and modal sessions so
 * "Load Your VO" ALWAYS restores the user's real uploaded audio file (even 100MB+
 * long-form voiceovers) instead of failing on expired session `blob:` URLs.
 */

export interface StoredVoRecord {
  id: string;
  name: string;
  mimeType: string;
  blob: Blob;
  durationSec: number;
  transcript: string;
  uploadedAt: number;
}

const VO_DB_NAME = 'kinocraft_voiceover_vault_v1';
const VO_STORE_NAME = 'voiceovers';
const MAX_STORED_VOS = 8;

function openVoDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(VO_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(VO_STORE_NAME)) {
          db.createObjectStore(VO_STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveVoiceoverToDb(record: StoredVoRecord): Promise<void> {
  const db = await openVoDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(VO_STORE_NAME, 'readwrite');
      const store = tx.objectStore(VO_STORE_NAME);
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    // Trim oldest entries beyond MAX_STORED_VOS to keep storage tidy
    const all = await loadVoiceoversFromDb();
    if (all.length > MAX_STORED_VOS) {
      const toDelete = all.slice(MAX_STORED_VOS);
      await new Promise<void>((resolve) => {
        const tx = db.transaction(VO_STORE_NAME, 'readwrite');
        const store = tx.objectStore(VO_STORE_NAME);
        for (const item of toDelete) {
          store.delete(item.id);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    }
  } catch {
    // Best-effort persistence
  } finally {
    db.close();
  }
}

export async function updateVoiceoverTranscriptInDb(id: string, transcript: string): Promise<void> {
  const db = await openVoDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(VO_STORE_NAME, 'readwrite');
      const store = tx.objectStore(VO_STORE_NAME);
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        const existing = getReq.result as StoredVoRecord | undefined;
        if (existing) {
          store.put({ ...existing, transcript });
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore errors
  } finally {
    db.close();
  }
}

export async function loadVoiceoversFromDb(): Promise<StoredVoRecord[]> {
  const db = await openVoDb();
  if (!db) return [];
  try {
    const records = await new Promise<StoredVoRecord[]>((resolve, reject) => {
      const tx = db.transaction(VO_STORE_NAME, 'readonly');
      const store = tx.objectStore(VO_STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => reject(req.error);
    });
    return records
      .filter((r) => r && r.blob instanceof Blob && r.blob.size > 0)
      .sort((a, b) => (b.uploadedAt || 0) - (a.uploadedAt || 0));
  } catch {
    return [];
  } finally {
    db.close();
  }
}
