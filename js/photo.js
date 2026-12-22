// 写真の読み込み。撮影時刻（EXIF）を読んでから、縮めて保存しなおす。
// 保存しなおすと位置情報などの埋め込みデータは消えるので、公開しても場所は漏れない
const MAX = 1600;

export async function shotMinute(file) {
  try {
    const v = new DataView(await file.slice(0, 262144).arrayBuffer());
    if (v.getUint16(0) === 0xffd8) {
      let o = 2;
      while (o + 4 < v.byteLength && v.getUint8(o) === 0xff) {
        const mark = v.getUint16(o), len = v.getUint16(o + 2);
        if (mark === 0xffe1 && v.getUint32(o + 4) === 0x45786966) { const m = exif(v, o + 10); if (m != null) return m; }
        if (mark === 0xffda) break;
        o += 2 + len;
      }
    }
  } catch { /* 壊れた EXIF は無視して、ファイルの日時を使う */ }
  const d = new Date(file.lastModified);
  return d.getHours() * 60 + d.getMinutes();
}
function exif(v, base) {
  const le = v.getUint16(base) === 0x4949, u16 = o => v.getUint16(base + o, le), u32 = o => v.getUint32(base + o, le);
  const find = (ifd, tag) => { for (let i = 0, n = u16(ifd); i < n; i++) { const e = ifd + 2 + i * 12; if (u16(e) === tag) return e; } return null; };
  const read = e => { // "2026:12:23 07:15:00" の時刻のところ
    const o = u32(e + 8); let s = '';
    for (let i = 0; i < 19; i++) s += String.fromCharCode(v.getUint8(base + o + i));
    const m = s.match(/ (\d\d):(\d\d)/); return m ? +m[1] * 60 + +m[2] : null;
  };
  const ifd0 = u32(4), sub = find(ifd0, 0x8769);
  const shot = sub != null ? find(u32(sub + 8), 0x9003) : null;
  if (shot != null) return read(shot);
  const mod = find(ifd0, 0x0132);
  return mod != null ? read(mod) : null;
}

export async function shrink(file, max = MAX, q = 0.86) {
  let img;
  try { img = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { throw new Error(`「${file.name || '写真'}」を開けませんでした。JPEG か PNG の写真を選んでください`); }
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height); img.close();
  return new Promise((ok, ng) => c.toBlob(b => b ? ok(b) : ng(new Error('写真を保存できませんでした')), 'image/jpeg', q));
}

const cache = new WeakMap(); // Blob → ImageBitmap
export async function bitmap(blob) {
  if (!cache.has(blob)) cache.set(blob, createImageBitmap(blob));
  return cache.get(blob);
}
export async function images(p) {
  const m = new Map();
  await Promise.all(p.steps.map(async s => { if (s.photo) m.set(s.id, await bitmap(s.photo)); }));
  return m;
}
