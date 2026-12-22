// つくりかけのルーティンを、このブラウザの中（IndexedDB）に写真ごと保存する
import { uid } from './util.js';
const open = new Promise((ok, ng) => {
  const r = indexedDB.open('o1dr', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('routines', { keyPath: 'id' }); r.result.createObjectStore('local', { keyPath: 'id' }); };
  r.onsuccess = () => ok(r.result); r.onerror = () => ng(r.error);
});
async function run(store, mode, fn) {
  const db = await open;
  return new Promise((ok, ng) => {
    const tx = db.transaction(store, mode), q = fn(tx.objectStore(store));
    tx.oncomplete = () => ok(q.result); tx.onabort = tx.onerror = () => ng(tx.error);
  });
}
export const all = async (s = 'routines') => (await run(s, 'readonly', o => o.getAll())).sort((a, b) => b.updated - a.updated);
export const get = (id, s = 'routines') => run(s, 'readonly', o => o.get(id));
export const put = (v, s = 'routines') => run(s, 'readwrite', o => o.put({ ...v, updated: Date.now() }));
export const del = (id, s = 'routines') => run(s, 'readwrite', o => o.delete(id));

export function today() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
export const newStep = (min, title = '', memo = '') => ({ id: uid(), min, title, memo, sec: 0, focus: 50, photo: null });
export const newRoutine = () => ({
  id: uid(), title: '', author: localStorage.getItem('o1dr-author') || '', date: today(),
  dayStart: 4, style: 'sky', size: 'tall', music: 'morning', musicFile: null, steps: [], pub: null,
});
// きのうの1日を、きょうの分として写す（公開情報は引き継がない）
export const duplicate = p => ({ ...p, id: uid(), date: today(), pub: null, steps: p.steps.map(s => ({ ...s, id: uid() })) });
