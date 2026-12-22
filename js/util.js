// 画面づくりの小道具。利用者の文章は必ず h() 経由で入れる（innerHTML に入れない）
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style') for (const [a, b] of Object.entries(v)) a.startsWith('--') ? el.style.setProperty(a, b) : (el.style[a] = b);
    else if (k in el && k !== 'list' && k !== 'form') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter(x => x != null && x !== false));
  return el;
}
export const uid = () => crypto.randomUUID().replaceAll('-', '').slice(0, 12);

const ICONS = {
  play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M8 5v14M16 5v14" stroke-width="3.4"/>',
  photo: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="8.5" cy="10" r="1.6"/><path d="M4 17l5-4 3.5 3 3-2.5 4.5 3.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 12.5h9l1-12.5"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>',
  link: '<path d="M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2M14 10a4 4 0 0 0-6-.4l-3 3A4 4 0 0 0 10.7 18.3l1.2-1.2"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  sound: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>',
  mute: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5"/>',
};
export function icon(name) {
  const s = document.createElement('span');
  s.className = 'i'; s.setAttribute('aria-hidden', 'true');
  s.innerHTML = `<svg viewBox="0 0 24 24">${ICONS[name]}</svg>`; // 中身は上の固定文字列だけ
  return s;
}

let toastTimer;
export function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg; el.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('on'), 3600);
}

// 小窓。build(close) が中身を返す
export function dialog(title, build, { onclose } = {}) {
  const d = h('dialog', { class: 'dlg', 'aria-label': title });
  const close = () => d.close();
  d.append(h('header', {}, h('h2', {}, title), h('button', { class: 'ib', type: 'button', 'aria-label': 'とじる', onclick: close }, icon('close'))), h('div', { class: 'dlg-body' }, build(close)));
  d.addEventListener('close', () => { d.remove(); onclose?.(); });
  document.body.append(d); d.showModal();
  return d;
}
export const ask = (title, text, yes) => new Promise(r => {
  let ok = false;
  dialog(title, close => [h('p', {}, text), h('div', { class: 'row end' },
    h('button', { class: 'btn', type: 'button', onclick: close }, 'やめる'),
    h('button', { class: 'btn danger', type: 'button', onclick: () => { ok = true; close(); } }, yes))], { onclose: () => r(ok) });
});
export async function copyText(t) {
  try { await navigator.clipboard.writeText(t); toast('リンクをコピーしました'); }
  catch { toast('コピーできませんでした。リンクを長押しして選んでください'); }
}
