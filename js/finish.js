// 「動画にする」と「公開する」の小窓
import { h, icon, dialog, ask, toast, copyText } from './util.js';
import { exportVideo } from './exporter.js';
import { images } from './photo.js';
import * as cloud from './cloud.js';

const fileName = p => `O1DR_${p.date || ''}_${(p.title || 'ルーティン').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 30)}`;

export async function openExport(p) {
  const abort = new AbortController();
  const bar = h('progress', { max: 1, value: 0 }), msg = h('p', {}, '動画を作っています。このまま開いておいてください。');
  const body = h('div', { class: 'stack' }, msg, bar);
  let url;
  dialog('動画にする', () => body, { onclose: () => { abort.abort(); if (url) setTimeout(() => URL.revokeObjectURL(url), 60000); } });
  try {
    const imgs = await images(p);
    const r = await exportVideo(p, imgs, { musicFile: p.musicFile, signal: abort.signal, onProgress: v => { bar.value = v; } });
    url = URL.createObjectURL(r.blob);
    const name = `${fileName(p)}.${r.ext}`, file = new File([r.blob], name, { type: r.blob.type });
    const canShare = navigator.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches;
    body.replaceChildren(
      h('video', { class: 'result', src: url, controls: true, playsInline: true }),
      h('p', {}, `できました（${(r.blob.size / 1048576).toFixed(1)}MB）`, r.silent ? '。このブラウザは音の書き出しに対応していないため、音はついていません。' : ''),
      h('div', { class: 'row' },
        h('a', { class: 'btn main', href: url, download: name }, '保存する'),
        canShare && h('button', { class: 'btn', type: 'button', onclick: () => navigator.share({ files: [file], title: p.title }).catch(() => {}) }, 'アプリに送る')));
  } catch (e) {
    if (e.name === 'AbortError') return;
    console.error(e);
    body.replaceChildren(h('p', { class: 'err' }, `動画にできませんでした。${e.message}`));
  }
}

export function openPublish(p, save) {
  if (cloud.mode === 'off') return dialog('公開する', () => h('p', {}, '公開機能はまだ準備中です。動画にして保存すれば、SNSなどに投稿できます。'));
  const body = h('div', { class: 'stack' });
  const d = dialog('公開する', () => body);
  const form = () => {
    let vis = p.pub?.visibility || 'public';
    const opt = (v, name, note) => h('label', { class: 'opt' }, h('input', { type: 'radio', name: 'vis', value: v, checked: vis === v, onchange: () => { vis = v; } }), h('span', {}, h('b', {}, name), h('small', {}, note)));
    const msg = h('p', { class: 'err', role: 'alert' });
    const go = h('button', { class: 'btn main', type: 'button', onclick: async () => {
      go.disabled = true; go.textContent = '公開しています…'; msg.textContent = '';
      try { p.pub = await cloud.publish(p, vis, v => { go.textContent = `写真を送っています ${Math.round(v * 100)}%`; }); await save(); done(); }
      catch (e) { console.error(e); msg.textContent = e.message; go.disabled = false; go.textContent = 'もう一度ためす'; }
    } }, p.pub ? '公開中のものを更新する' : '公開する');
    body.replaceChildren(
      cloud.mode === 'local' && h('p', { class: 'note' }, 'おためしモードです。この端末のブラウザの中だけに公開されます。'),
      h('fieldset', {}, h('legend', {}, 'だれが見られるか'), opt('public', 'みんなに公開', 'トップページの「みんなの1日」にのります'), opt('link', 'リンクを知っている人だけ', '一覧にはのりません')),
      h('ul', { class: 'notes' },
        h('li', {}, '自分や友だちの顔、家の場所や学校がわかるものが写っていないか、たしかめてください'),
        h('li', {}, '写真に埋め込まれた位置情報は、自動で消しています'),
        p.music === 'file' && h('li', {}, '自分の曲は公開ページでは流れません')),
      msg, h('div', { class: 'row' }, go, p.pub && h('button', { class: 'btn', type: 'button', onclick: done }, 'リンクを見る')));
  };
  const done = () => {
    const url = cloud.shareUrl(p.pub.id);
    body.replaceChildren(
      h('p', {}, '公開しています。'),
      h('input', { class: 'url', readOnly: true, value: url, 'aria-label': '公開ページのリンク', onfocus: e => e.target.select() }),
      h('div', { class: 'row' },
        h('button', { class: 'btn main', type: 'button', onclick: () => copyText(url) }, icon('link'), 'リンクをコピー'),
        h('a', { class: 'btn', href: `#/r/${p.pub.id}`, onclick: () => d.close() }, '公開ページを見る')),
      h('div', { class: 'row' },
        h('button', { class: 'btn text', type: 'button', onclick: form }, '内容を更新する'),
        h('button', { class: 'btn text danger', type: 'button', onclick: async () => {
          if (!await ask('公開をやめる', '公開ページと、送った写真を削除します。手元のルーティンは残ります。', '公開をやめる')) return;
          try { await cloud.unpublish(p.pub); p.pub = null; await save(); d.close(); toast('公開をやめました'); } catch (e) { toast(e.message); }
        } }, '公開をやめる')));
  };
  p.pub ? done() : form();
}
