// アプリとして入れる（PWA）ための案内と、サービスワーカーの登録
import { h, dialog, toast } from './util.js';

let prompt = null;
const boxes = new Set();
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const update = () => boxes.forEach(b => { b.isConnected ? (b.hidden = installed() || !(prompt || ios)) : boxes.delete(b); });

addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; update(); });
addEventListener('appinstalled', () => { prompt = null; update(); toast('アプリとして入れました'); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.warn('オフライン用の準備ができませんでした', e));

async function install() {
  if (prompt) { const p = prompt; prompt = null; p.prompt(); await p.userChoice; update(); return; }
  dialog('ホーム画面に追加する', () => h('ol', { class: 'notes num' },
    h('li', {}, 'Safari でこのページを開く'), h('li', {}, '共有ボタン（四角から矢印が出ているマーク）を押す'), h('li', {}, '「ホーム画面に追加」を選ぶ')));
}
// 入れられるときだけ出る案内
export function installBand() {
  const el = h('section', { class: 'band', hidden: true }, h('p', {}, h('b', {}, 'アプリとしても使えます。'), 'ホーム画面からすぐ開けて、電波がなくても作れます。'), h('button', { class: 'btn', type: 'button', onclick: install }, 'アプリとして入れる'));
  boxes.add(el); queueMicrotask(update);
  return el;
}
// 作りかけの写真が、容量不足のときに自動で消されにくくする
export const keepData = () => navigator.storage?.persist?.().catch(() => {});
