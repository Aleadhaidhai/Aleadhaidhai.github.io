import { weeks } from './world.js';

let database;
let revision = 0;
let offline = false;
const memory = new Map();
export function localOnly() {
  return offline;
}

function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('grey-harbor', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('games');
    request.onsuccess = () => resolve(request.result);
    request.onerror = request.onblocked = () => reject(request.error);
  });
}
export async function initialize() {
  try {
    database = await openDB();
  } catch {
    offline = true;
  }
  const initial = await read(0);
  revision = initial?.revision || 0;
  if (initial?.damaged) throw Error('自动档损坏');
  return initial;
}
export async function read(slot) {
  if (offline) return memory.get(slot);
  const entry = await new Promise((resolve, reject) => {
    const req = database.transaction('games').objectStore('games').get(slot);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

  if (entry && !valid(entry.game)) return { damaged: true, revision: entry.revision };
  return entry;
}
export function valid(s) {
  return (
    s?.version === 1 &&
    Number.isInteger(s.week) &&
    s.week >= 1 &&
    s.week <= weeks &&
    Array.isArray(s.lots) &&
    s.lots.length === 32 &&
    Array.isArray(s.crew) &&
    Array.isArray(s.history) &&
    Array.isArray(s.decisions) &&
    Number.isFinite(s.cash) &&
    Array.isArray(s.options) &&
    Array.isArray(s.gangs) &&
    Array.isArray(s.pacts) &&
    Array.isArray(s.assets) &&
    Array.isArray(s.echoes) &&
    Array.isArray(s.log) &&
    Array.isArray(s.news) &&
    Array.isArray(s.used) &&
    Array.isArray(s.seen) &&
    Array.isArray(s.votes) &&
    Array.isArray(s.friends) &&
    s.lots.every((l) => l && Number.isInteger(l.owner) && l.owner >= -1 && l.owner <= 5) &&
    s.ap >= 0 &&
    s.ap <= 3
  );
}
export function write(slot, game) {
  const entry = { game: structuredClone(game), time: Date.now() };
  if (offline) {
    memory.set(slot, entry);
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    // 在同一读写事务中比较自动档版本，防止旧标签页冲掉另一局进度。
    const tx = database.transaction('games', 'readwrite');
    const store = tx.objectStore('games');
    const req = store.get(slot);
    req.onsuccess = () => {
      const last = req.result?.revision || 0;
      if (!slot && last !== revision) {
        reject(Error('另一标签页已更新自动档。请另存到手动档，或刷新读取最新进度。'));
        tx.abort();
        return;
      }
      entry.revision = last + 1;
      store.put(entry, slot);
    };
    tx.oncomplete = () => {
      if (!slot) revision = entry.revision;
      resolve();
    };
    tx.onabort = () => reject(Error('无法写入存档，请检查浏览器存储空间'));
  });
}
