// 1コマを描く。プレビュー・再生ページ・mp4 書き出しはすべてこの drawFrame を使うので、見た目は必ず同じになる
import { sky, nightness, orb, toTime, sortSteps, dayOrder } from './sky.js';

export const SIZES = {
  tall: { w: 1080, h: 1920, name: '縦 9:16' },
  square: { w: 1080, h: 1080, name: '正方形' },
  wide: { w: 1920, h: 1080, name: '横 16:9' },
};
export const STYLES = {
  sky: 'そら',
  album: 'アルバム',
  film: 'フィルム',
};
const INTRO = 2.6, OUTRO = 2.6, FADE = 0.55, OUT = 0.3; // OUT：次のコマと文字が重ならないよう、先に文字を消す秒数
const TEXT = '"Zen Kaku Gothic New","Hiragino Sans","Yu Gothic UI",sans-serif';
const NUM = `"Gabarito",${TEXT}`;

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = k => 1 - Math.pow(1 - clamp(k), 3);

// 文章の長さから、読み終われる秒数を決める
export const autoSec = s => clamp(Math.round((2.6 + (s.title.length + s.memo.length) * 0.075) * 2) / 2, 3, 9);
export const stepSec = s => s.sec || autoSec(s);

export function timeline(p) {
  const steps = sortSteps(p);
  let t = INTRO;
  const scenes = steps.map(s => { const a = t; t += stepSec(s); return { s, a, b: t }; });
  return { scenes, end: t, total: t + OUTRO };
}

// 動画で使う字のフォントを先に読み込む（canvas は待ってくれないため）
export async function loadFonts(p) {
  const all = p.title + p.author + p.steps.map(s => s.title + s.memo).join('') + '1日のルーティンおしまい件の';
  await Promise.all([
    document.fonts.load(`900 40px "Zen Kaku Gothic New"`, all),
    document.fonts.load(`500 40px "Zen Kaku Gothic New"`, all),
    document.fonts.load(`700 40px "Gabarito"`, '0123456789:/ O1DR'),
  ]).catch(() => {});
}

// ---- 文字の折り返し ----
const seg = globalThis.Intl?.Segmenter ? new Intl.Segmenter('ja', { granularity: 'word' }) : null;
const NO_HEAD = /^[、。，．！？!?）」』】…ー・ぁぃぅぇぉっゃゅょァィゥェォッャュョ,.)\]]/;
function wrap(ctx, text, maxW, maxLines) {
  const out = [];
  for (const para of text.split('\n')) {
    const words = seg ? [...seg.segment(para)].map(x => x.segment) : [...para];
    const units = [];
    for (const w of words) {
      if (units.length && NO_HEAD.test(w)) units[units.length - 1] += w;
      else if (ctx.measureText(w).width > maxW) units.push(...w);
      else units.push(w);
    }
    let line = '';
    for (const u of units) {
      if (line && ctx.measureText(line + u).width > maxW) { out.push(line); line = u.trimStart(); }
      else line += u;
    }
    out.push(line);
  }
  if (out.length > maxLines) {
    out.length = maxLines;
    let last = out[maxLines - 1];
    while (last && ctx.measureText(last + '…').width > maxW) last = last.slice(0, -1);
    out[maxLines - 1] = last + '…';
  }
  return out;
}

// ---- 絵の部品 ----
function skyBox(ctx, x, y, w, h, min) {
  const [a, b, c] = sky(min);
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, a); g.addColorStop(0.62, b); g.addColorStop(1, c);
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
}

const STARS = Array.from({ length: 70 }, (_, i) => {
  const r = n => { const v = Math.sin((i + 1) * n) * 43758.5453; return v - Math.floor(v); };
  return [r(12.9898), r(78.233) * 0.6, 0.6 + r(37.719) * 1.6, r(4.1414) * 6];
});

// 写真のないコマに出す空の風景。太陽と月は、その時刻の高さに出る
export function landscape(ctx, x, y, w, h, min, t = 0) {
  const u = Math.min(w, h) / 1080, n = nightness(min), o = orb(min);
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  skyBox(ctx, x, y, w, h * 0.72, min);
  if (n > 0) for (const [sx, sy, r, ph] of STARS) {
    ctx.globalAlpha = n * (0.55 + 0.35 * Math.sin(t * 1.6 + ph));
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(x + sx * w, y + sy * h, r * 1.6 * u, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  const ox = x + w * (0.14 + 0.72 * o.x), oy = y + h * (0.68 - 0.5 * o.y), R = 92 * u;
  const glow = ctx.createRadialGradient(ox, oy, R * 0.6, ox, oy, R * 4.2);
  glow.addColorStop(0, o.day ? 'rgba(255,240,190,.75)' : 'rgba(200,215,255,.28)');
  glow.addColorStop(1, 'rgba(255,240,190,0)');
  ctx.fillStyle = glow; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = o.day ? '#fff3c4' : '#eef1ff';
  ctx.beginPath(); ctx.arc(ox, oy, R, 0, 7); ctx.fill();
  if (!o.day) {
    ctx.fillStyle = 'rgba(150,165,215,.35)';
    for (const [dx, dy, r] of [[-.3, -.2, .22], [.3, .25, .28], [.1, -.45, .13]]) { ctx.beginPath(); ctx.arc(ox + dx * R, oy + dy * R, r * R, 0, 7); ctx.fill(); }
  }
  // 丘を奥から3枚。夜ほど暗い
  const far = [[116, 160, 178], [74, 128, 134], [38, 88, 92]], dark = [[52, 58, 112], [34, 40, 86], [18, 23, 56]];
  far.forEach((c, i) => {
    ctx.fillStyle = `rgb(${c.map((v, j) => Math.round(v + (dark[i][j] - v) * Math.max(n, 0.12)))})`;
    ctx.beginPath(); ctx.moveTo(x, y + h);
    for (let k = 0; k <= 24; k++) {
      const q = k / 24;
      ctx.lineTo(x + q * w, y + h * (0.665 + i * 0.055 - 0.032 * Math.sin(q * (5 - i) + i * 2.1 + 0.4) - 0.012 * Math.sin(q * 13 + i)));
    }
    ctx.lineTo(x + w, y + h); ctx.fill();
  });
  ctx.restore();
}

function cover(ctx, img, x, y, w, h, zoom = 1, focus = 0.5) {
  const k = Math.max(w / img.width, h / img.height) * zoom;
  const sw = w / k, sh = h / k;
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) * focus, sw, sh, x, y, w, h);
}

function picture(ctx, sc, imgs, x, y, w, h, local, t) {
  const img = imgs.get(sc.s.id);
  if (img) cover(ctx, img, x, y, w, h, 1.02 + 0.06 * clamp(local / (sc.b - sc.a)), (sc.s.focus ?? 50) / 100);
  else landscape(ctx, x, y, w, h, sc.s.min, t);
}

function lines(ctx, arr, x, y, lh) { arr.forEach((l, i) => ctx.fillText(l, x, y + i * lh)); }

// 上の進み具合。1日を空の色で塗った帯の上を、太陽が進んでいく
function dayBar(ctx, W, p, tl, min, u, alpha) {
  const first = tl.scenes[0], last = tl.scenes.at(-1);
  if (!first) return;
  const a = dayOrder(first.s.min, p.dayStart), b = dayOrder(last.s.min, p.dayStart), base = p.dayStart * 60;
  const x = 72 * u, w = W - 144 * u, y = 92 * u, h = 14 * u;
  ctx.save(); ctx.globalAlpha = alpha;
  const g = ctx.createLinearGradient(x, 0, x + w, 0);
  for (let i = 0; i <= 16; i++) g.addColorStop(i / 16, sky(base + a + (b - a) * i / 16)[1]);
  ctx.fillStyle = 'rgba(255,255,255,.9)';
  ctx.beginPath(); ctx.roundRect(x - 4 * u, y - 4 * u, w + 8 * u, h + 8 * u, h); ctx.fill();
  ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2); ctx.fill();
  const k = b > a ? clamp((min - a) / (b - a)) : 0.5;
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x + w * k, y + h / 2, 23 * u, 0, 7); ctx.fill();
  ctx.fillStyle = nightness(base + min) > 0.5 ? '#6d7bc4' : '#ffc21a';
  ctx.beginPath(); ctx.arc(x + w * k, y + h / 2, 16 * u, 0, 7); ctx.fill();
  ctx.restore();
}

// ---- コマの型（STYLES に足したら、ここにも同じ名前で足す） ----
const LAYOUT = {
  sky(ctx, W, H, sc, imgs, c) {
    const { u, local, t, clock, out } = c;
    picture(ctx, sc, imgs, 0, 0, W, H, local, t);
    const g = ctx.createLinearGradient(0, H * 0.36, 0, H);
    g.addColorStop(0, 'rgba(12,20,48,0)'); g.addColorStop(1, 'rgba(12,20,48,.82)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const top = ctx.createLinearGradient(0, 0, 0, 260 * u);
    top.addColorStop(0, 'rgba(12,20,48,.38)'); top.addColorStop(1, 'rgba(12,20,48,0)');
    ctx.fillStyle = top; ctx.fillRect(0, 0, W, 260 * u);
    const x = 72 * u, mw = Math.min(W - 144 * u, 1240 * u);
    ctx.font = `500 ${46 * u}px ${TEXT}`; const memo = sc.s.memo ? wrap(ctx, sc.s.memo, mw, 4) : [];
    ctx.font = `900 ${80 * u}px ${TEXT}`; const ti = sc.s.title ? wrap(ctx, sc.s.title, mw, 2) : [];
    const bottom = H - (H > W ? 250 : 100) * u;
    const yMemo = bottom - (memo.length - 1) * 68 * u, yTi = (memo.length ? yMemo - 92 * u : bottom) - (ti.length - 1) * 98 * u;
    const yNum = (ti.length ? yTi - 116 * u : memo.length ? yMemo - 90 * u : bottom);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.globalAlpha *= out;
    ctx.font = `700 ${208 * u}px ${NUM}`; ctx.fillText(clock, x - 8 * u, yNum);
    const k1 = ease((local - 0.25) / 0.5), k2 = ease((local - 0.55) / 0.5);
    ctx.globalAlpha *= k1; ctx.font = `900 ${80 * u}px ${TEXT}`; lines(ctx, ti, x, yTi + (1 - k1) * 30 * u, 98 * u);
    ctx.globalAlpha *= k2; ctx.font = `500 ${46 * u}px ${TEXT}`; lines(ctx, memo, x, yMemo + (1 - k2) * 24 * u, 68 * u);
  },
  album(ctx, W, H, sc, imgs, c) {
    const { u, local, t, clock, skyMin, out } = c;
    skyBox(ctx, 0, 0, W, H, skyMin);
    const wide = W > H, sq = W === H, pad = 72 * u;
    const pw = wide ? H * 0.98 : sq ? W * 0.66 : W - pad * 2, ph = wide ? H - 270 * u : sq ? H * 0.45 : H * 0.55;
    const px = pad, py = 178 * u, b = 22 * u;
    const night = nightness(skyMin) > 0.4 || (skyMin % 1440) > 1040;
    ctx.save();
    ctx.shadowColor = 'rgba(12,20,48,.28)'; ctx.shadowBlur = 50 * u; ctx.shadowOffsetY = 18 * u;
    ctx.fillStyle = '#fff'; ctx.fillRect(px, py, pw, ph); ctx.restore();
    picture(ctx, sc, imgs, px + b, py + b, pw - b * 2, ph - b * 2, local, t);
    ctx.globalAlpha *= out; ctx.textAlign = 'left'; ctx.fillStyle = night ? '#fff' : '#14213d';
    const x = wide ? px + pw + 72 * u : pad, mw = W - x - pad;
    const y0 = wide ? 340 * u : py + ph + 172 * u;
    ctx.font = `700 ${(sq ? 130 : 180) * u}px ${NUM}`; ctx.fillText(clock, x - 6 * u, sq ? y0 - 36 * u : y0);
    const k1 = ease((local - 0.25) / 0.5), k2 = ease((local - 0.55) / 0.5);
    const T = sq ? 60 : 72;
    ctx.font = `900 ${T * u}px ${TEXT}`; const ti = sc.s.title ? wrap(ctx, sc.s.title, mw, wide ? 3 : sq ? 1 : 2) : [];
    const y1 = sq ? y0 + 46 * u : y0 + 112 * u;
    ctx.globalAlpha *= k1; lines(ctx, ti, x, y1 + (1 - k1) * 24 * u, T * 1.24 * u);
    ctx.font = `500 ${(sq ? 38 : 44) * u}px ${TEXT}`; const memo = sc.s.memo ? wrap(ctx, sc.s.memo, mw, wide ? 6 : sq ? 2 : 4) : [];
    ctx.globalAlpha *= k2; lines(ctx, memo, x, y1 + (ti.length * T * 1.24 - 8 + (1 - k2) * 20) * u, (sq ? 54 : 66) * u);
  },
  film(ctx, W, H, sc, imgs, c) {
    const { u, local, t, clock, out } = c;
    ctx.fillStyle = '#0a0c14'; ctx.fillRect(0, 0, W, H);
    const wide = W > H, ph = wide ? H * 0.76 : Math.min(H * 0.62, W * 1.1), py = wide ? H * 0.06 : (H - ph) * 0.42;
    picture(ctx, sc, imgs, 0, py, W, ph, local, t);
    ctx.globalAlpha *= out; ctx.textAlign = 'right'; ctx.fillStyle = '#fff';
    ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 16 * u;
    ctx.font = `700 ${96 * u}px ${NUM}`; ctx.fillText(clock, W - 64 * u, py + ph - 48 * u);
    ctx.shadowBlur = 0; ctx.textAlign = 'center';
    const k1 = ease((local - 0.25) / 0.5), k2 = ease((local - 0.55) / 0.5), mw = W - 200 * u;
    const sq = W === H, T = wide || sq ? 50 : 62, y = py + ph + (wide || sq ? 76 : 116) * u;
    ctx.font = `900 ${T * u}px ${TEXT}`; const ti = sc.s.title ? wrap(ctx, sc.s.title, mw, wide || sq ? 1 : 2) : [];
    ctx.globalAlpha *= k1; lines(ctx, ti, W / 2, y, T * 1.3 * u);
    const m = wide || sq ? 34 : 42;
    ctx.font = `500 ${m * u}px ${TEXT}`; const memo = sc.s.memo ? wrap(ctx, sc.s.memo, mw, wide || sq ? 2 : 4) : [];
    ctx.fillStyle = '#d5d9e6'; ctx.globalAlpha *= k2; lines(ctx, memo, W / 2, y + (ti.length * T * 1.3 + 4) * u, m * 1.5 * u);
  },
};

function titleCard(ctx, W, H, p, tl, t) {
  const u = Math.min(W, H) / 1080, first = tl.scenes[0]?.s.min ?? 420;
  landscape(ctx, 0, 0, W, H, first - 25 * (1 - ease(t / 2.4)), t);
  const k = ease(t / 0.8), mw = W - 180 * u;
  ctx.fillStyle = `rgba(12,20,48,${0.3 * k})`; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.globalAlpha *= k * clamp((INTRO - t) / OUT); ctx.textAlign = 'center'; ctx.fillStyle = '#fff';
  ctx.font = `900 ${112 * u}px ${TEXT}`;
  const ti = wrap(ctx, p.title || '1日のルーティン', mw, 3), y = H * 0.42 - (ti.length - 1) * 68 * u + (1 - k) * 40 * u;
  lines(ctx, ti, W / 2, y, 136 * u);
  const sub = [p.date && p.date.replace(/^(\d+)-0?(\d+)-0?(\d+)$/, '$1/$2/$3'), p.author].filter(Boolean).join('　');
  ctx.font = `500 ${46 * u}px ${TEXT}`; ctx.fillText(sub, W / 2, y + ti.length * 136 * u - 24 * u);
  ctx.restore();
}

function endCard(ctx, W, H, p, tl, t, local) {
  const u = Math.min(W, H) / 1080, last = tl.scenes.at(-1)?.s.min ?? 1380;
  landscape(ctx, 0, 0, W, H, last, t);
  ctx.fillStyle = 'rgba(12,20,48,.34)'; ctx.fillRect(0, 0, W, H);
  const k = ease((local - 0.2) / 0.7);
  ctx.save(); ctx.globalAlpha *= k; ctx.textAlign = 'center'; ctx.fillStyle = '#fff';
  ctx.font = `900 ${104 * u}px ${TEXT}`; ctx.fillText('おしまい', W / 2, H * 0.43);
  const a = tl.scenes[0], b = tl.scenes.at(-1);
  if (a) { ctx.font = `700 ${58 * u}px ${NUM}`; ctx.fillText(`${toTime(a.s.min)} – ${toTime(b.s.min)}`, W / 2, H * 0.43 + 104 * u); }
  ctx.globalAlpha *= 0.85; ctx.font = `700 ${40 * u}px ${NUM}`; ctx.fillText('O1DR', W / 2, H - 100 * u);
  ctx.restore();
}

// t 秒目のコマを描く。imgs は「できごとの id → 画像」の Map
export function drawFrame(ctx, W, H, p, imgs, t, tl = timeline(p)) {
  ctx.save();
  ctx.globalAlpha = 1; ctx.textBaseline = 'alphabetic';
  const u = Math.min(W, H) / 1080, { scenes, end, total } = tl;
  t = clamp(t, 0, total);

  const scene = (i, time) => {
    if (i < 0) return titleCard(ctx, W, H, p, tl, time);
    if (i >= scenes.length) return endCard(ctx, W, H, p, tl, time, time - end);
    const sc = scenes[i], local = time - sc.a;
    // 時計は、前のできごとの時刻からカタカタ進んで止まる
    const to = dayOrder(sc.s.min, p.dayStart), from = i ? dayOrder(scenes[i - 1].s.min, p.dayStart) : to - 20;
    const now = from + (to - from) * ease(local / 0.95);
    const abs = now + p.dayStart * 60;
    ctx.save();
    (LAYOUT[p.style] || LAYOUT.sky)(ctx, W, H, sc, imgs, { u, local, t: time, clock: toTime(Math.round(abs)), skyMin: abs, out: clamp((sc.b - time) / OUT) });
    ctx.restore();
    dayBar(ctx, W, p, tl, now, u, 1);
  };

  let i = scenes.findIndex(s => t < s.b);
  if (t < INTRO) i = -1; else if (i < 0) i = scenes.length;
  const start = i < 0 ? 0 : i >= scenes.length ? end : scenes[i].a;
  const k = i < 0 ? 1 : clamp((t - start) / FADE);
  if (k < 1) { scene(i - 1, t); ctx.globalAlpha = k; }
  // 重ねるときは一度べつの面に描く（半透明の部品どうしが透けないように）
  if (k < 1) {
    const [c2, x2] = layer(W, H);
    x2.clearRect(0, 0, W, H);
    const main = ctx; ctx = x2; ctx.save(); ctx.globalAlpha = 1; ctx.textBaseline = 'alphabetic'; scene(i, t); ctx.restore(); ctx = main;
    ctx.drawImage(c2, 0, 0, W, H);
  } else scene(i, t);
  ctx.globalAlpha = 1;
  if (t > total - 0.5) { ctx.fillStyle = `rgba(8,10,24,${(t - total + 0.5) / 0.5})`; ctx.fillRect(0, 0, W, H); }
  ctx.restore();
}

let lay;
function layer(W, H) {
  if (!lay) { const c = document.createElement('canvas'); lay = [c, c.getContext('2d')]; }
  if (lay[0].width !== W || lay[0].height !== H) { lay[0].width = W; lay[0].height = H; }
  return lay;
}
