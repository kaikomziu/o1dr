// 時刻から空の色を決める。サイト全体と動画の両方で使う、このサイトの見た目の芯
const KEYS = [
  [0, '#0b1030', '#141b45', '#27305f'],
  [270, '#1a2255', '#3b3a78', '#7a5a8a'],
  [350, '#4a6fb5', '#f2a38a', '#ffd79a'],
  [480, '#4fa3e8', '#9fd4f5', '#e6f5fb'],
  [720, '#2f8fe6', '#7cc4f5', '#d8f0fb'],
  [950, '#4a97d8', '#a9d3ea', '#fbe6bd'],
  [1060, '#5a5fa8', '#f0835f', '#ffc66e'],
  [1140, '#2b2f6b', '#7a4a86', '#d9777a'],
  [1230, '#121a47', '#232d66', '#3d4480'],
  [1440, '#0b1030', '#141b45', '#27305f'],
].map(([m, ...c]) => [m, c.map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)))]);

const mod = m => ((m % 1440) + 1440) % 1440;

export function sky(min) {
  const m = mod(min);
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1][0] <= m) i++;
  const [a, ca] = KEYS[i], [b, cb] = KEYS[i + 1];
  const k = (m - a) / (b - a);
  return ca.map((c, n) => `rgb(${c.map((v, j) => Math.round(v + (cb[n][j] - v) * k)).join(',')})`);
}

// 0＝昼、1＝夜
export function nightness(min) {
  const m = mod(min);
  if (m < 270 || m > 1200) return 1;
  if (m < 370) return 1 - (m - 270) / 100;
  if (m > 1080) return (m - 1080) / 120;
  return 0;
}

// 太陽（昼）か月（夜）の位置。x・y は 0〜1、y は地平線が 0
export function orb(min) {
  const m = mod(min);
  const day = m >= 330 && m < 1110;
  const k = day ? (m - 330) / 780 : mod(m - 1110) / 660;
  return { day, x: k, y: Math.sin(Math.PI * k) };
}

export const toMin = s => { const [h, m] = String(s).split(':').map(Number); return (h || 0) * 60 + (m || 0); };
export const toTime = m => `${Math.floor(mod(m) / 60)}:${String(Math.floor(mod(m) % 60)).padStart(2, '0')}`;
export const toInput = m => toTime(m).padStart(5, '0');

// 「1日のはじまり」より前の時刻は、夜ふかし（翌日）としてうしろに並べる
export const dayOrder = (min, startHour) => mod(min - startHour * 60);
export const sortSteps = p => [...p.steps].sort((a, b) => dayOrder(a.min, p.dayStart) - dayOrder(b.min, p.dayStart));
