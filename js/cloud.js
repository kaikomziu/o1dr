// 公開のしくみ。Supabase につなぐ「cloud」と、localhost で試すための「local」の2つ。
// 公開するのは文章と縮めた写真だけ。見る人のブラウザが同じ drawFrame で動画にするので、動画ファイルは置かない
import { SUPABASE_URL as URL_, SUPABASE_ANON_KEY as KEY, SITE_URL } from './config.js';
import * as store from './store.js';
import { shrink } from './photo.js';
import { sortSteps } from './sky.js';
import { uid } from './util.js';

const BUCKET = 'o1dr';
const LOCAL = !URL_ && ['localhost', '127.0.0.1'].includes(location.hostname);
export const mode = URL_ ? 'cloud' : LOCAL ? 'local' : 'off';
export const shareUrl = id => `${SITE_URL || location.href.split('#')[0]}#/r/${id}`;

// 通知文で見せる言葉（SQL 側の raise exception と対応）
const ERR = {
  rate: '公開の回数が多すぎます。1時間ほど待ってからもう一度ためしてください',
  full: 'いまは写真の置き場がいっぱいです。日をあらためてためしてください',
  key: 'このルーティンを変更する鍵が合いません。作ったときのブラウザで開いてください',
  bad: '内容が長すぎるか、公開できない形になっています',
  gone: 'このルーティンは見つかりませんでした。削除されたか、リンクが違うようです',
};
async function api(path, init = {}) {
  let r;
  try { r = await fetch(URL_ + path, { ...init, headers: { apikey: KEY, ...(KEY.startsWith('eyJ') && { Authorization: `Bearer ${KEY}` }), ...init.headers } }); }
  catch { throw new Error('つながりませんでした。通信の状態をたしかめてください'); }
  if (!r.ok) {
    const e = await r.json().catch(() => ({})), code = /o1dr:(\w+)/.exec(e.message || '')?.[1];
    throw new Error(ERR[code] || `サーバーでエラーが起きました（${r.status}）。少し待ってからもう一度ためしてください`);
  }
  return r.status === 204 ? null : r.json().catch(() => null);
}
const rpc = (fn, body) => api(`/rest/v1/rpc/${fn}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const photoUrl = (id, name) => `${URL_}/storage/v1/object/public/${BUCKET}/${id}/${name}`;

// 公開してよいものだけを選んで詰める
const pack = (p, names) => ({
  title: p.title, author: p.author, date: p.date, dayStart: p.dayStart, style: p.style, size: p.size,
  music: p.music === 'file' ? 'none' : p.music,
  steps: sortSteps(p).map(s => ({ min: s.min, title: s.title, memo: s.memo, sec: s.sec, focus: s.focus, photo: names.get(s.id) || null })),
});

export async function publish(p, visibility, onProgress = () => {}) {
  const names = new Map(), shots = p.steps.filter(s => s.photo);
  shots.forEach(s => names.set(s.id, `${uid()}.jpg`));
  const data = pack(p, names), key = p.pub?.key || uid() + uid();
  if (mode === 'local') {
    const id = p.pub?.id || uid();
    await store.put({ id, visibility, data, photos: Object.fromEntries(shots.map(s => [names.get(s.id), s.photo])) }, 'local');
    return { id, key, visibility, names: [...names.values()] };
  }
  const id = await rpc('o1dr_begin', { p_key: key, p_id: p.pub?.id || null });
  let n = 0;
  for (const s of shots) {
    let body = await shrink(s.photo, 1280, 0.8);
    if (body.size > 600000) body = await shrink(s.photo, 1080, 0.6); // 置き場の上限（1枚600KB）におさめる
    await api(`/storage/v1/object/${BUCKET}/${id}/${names.get(s.id)}`, { method: 'POST', headers: { 'Content-Type': 'image/jpeg', 'cache-control': '31536000' }, body });
    onProgress(++n / shots.length);
  }
  await rpc('o1dr_publish', { p_id: id, p_key: key, p_data: data, p_visibility: visibility });
  if (p.pub?.names?.length) await purge(id, p.pub.names); // 前の写真を片づける
  return { id, key, visibility, names: [...names.values()] };
}
const purge = (id, names) => api(`/storage/v1/object/${BUCKET}`, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: names.map(n => `${id}/${n}`) }) })
  .catch(e => console.warn('古い写真を消せませんでした', e));

export async function unpublish(pub) {
  if (mode === 'local') return store.del(pub.id, 'local');
  await rpc('o1dr_delete', { p_id: pub.id, p_key: pub.key });
  if (pub.names?.length) await purge(pub.id, pub.names);
}

export async function fetchOne(id) {
  let data, load;
  if (mode === 'local') {
    const r = await store.get(id, 'local'); if (!r) throw new Error(ERR.gone);
    data = r.data; load = async n => r.photos[n];
  } else {
    if (mode === 'off') throw new Error(ERR.gone);
    data = await rpc('o1dr_get', { p_id: id }); if (!data) throw new Error(ERR.gone);
    load = async n => { const r = await fetch(photoUrl(id, n)); return r.ok ? r.blob() : null; };
  }
  const steps = await Promise.all(data.steps.map(async s => ({ ...s, id: uid(), photo: s.photo ? await load(s.photo).catch(() => null) : null })));
  return { ...data, id, steps };
}

// 一覧。cover は最初の写真の URL
export async function list(before = null) {
  if (mode === 'off') return [];
  if (mode === 'local') return (await store.all('local')).filter(r => r.visibility === 'public').map(r => {
    const c = r.data.steps.find(s => s.photo)?.photo;
    return { id: r.id, title: r.data.title, author: r.data.author, mins: r.data.steps.map(s => s.min), cover: c ? URL.createObjectURL(r.photos[c]) : null, at: r.updated };
  });
  return (await rpc('o1dr_list', { p_before: before })).map(r => ({ ...r, cover: r.cover ? photoUrl(r.id, r.cover) : null }));
}
export const report = id => mode === 'cloud' ? rpc('o1dr_report', { p_id: id }) : Promise.resolve();
