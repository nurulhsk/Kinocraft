// One resumable job per browser origin. No credentials or source media are stored.
const SLOT = 'kinocraft:pulsecut:checkpoint:v1';
let memory = null;
export async function checkpointKey(input) {
  const bytes = new TextEncoder().encode(JSON.stringify(input));
  const hash = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,'0')).join('');
}
export function readCheckpoint(key) {
  let value = memory;
  if (value && value.key !== key) return null;
  if (!value) {
    try { value = JSON.parse(globalThis.localStorage.getItem(SLOT) || 'null'); } catch { value = null; }
  }
  if (!value || value.key !== key || value.version !== 1 || !value.story || !Array.isArray(value.batches)) return null;
  return value;
}
export function saveCheckpoint(key, story, batches) {
  const value = {version:1,key,story,batches:[...batches]};
  memory = value;
  try { globalThis.localStorage.setItem(SLOT,JSON.stringify(value)); return true; } catch { try { globalThis.localStorage.removeItem(SLOT); } catch {} return false; }
}
export function clearCheckpoint(key) {
  if (memory?.key === key) memory = null;
  try { const saved = JSON.parse(globalThis.localStorage.getItem(SLOT) || 'null'); if (saved?.key === key) globalThis.localStorage.removeItem(SLOT); } catch {}
}
export function orderedBatchScenes(payload, count) {
  if (!Array.isArray(payload?.scenes) || payload.scenes.length !== count) throw Error('Director returned an incomplete scene batch. Retry generation.');
  const result = Array.from({length:count}, (_,i) => {
    const matches = payload.scenes.filter(s => s && s.sceneIndex === i);
    if (matches.length !== 1 || !matches[0].composition) throw Error(`Invalid or missing directed scene ${i+1}. Retry generation.`);
    return matches[0];
  });
  return result;
}
