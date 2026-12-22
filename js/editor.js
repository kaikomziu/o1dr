// 編集画面
import { h, icon, toast, ask } from './util.js';
import { sky, toMin, toInput, toTime, sortSteps } from './sky.js';
import { STYLES, SIZES, autoSec, timeline } from './render.js';
import { MUSIC } from './music.js';
import { Player } from './player.js';
import { shrink, shotMinute, images } from './photo.js';
import * as store from './store.js';
import { openExport, openPublish } from './finish.js';

const PRESETS = [
  [420, 'おきる'], [445, '朝ごはん'], [490, 'でかける'], [540, '勉強・仕事'], [740, '昼ごはん'], [930, 'おやつ'],
  [1080, '帰り道'], [1140, '夜ごはん'], [1200, 'すきな時間'], [1290, 'おふろ'], [1390, 'ねる'],
];
const MAX_STEPS = 24;

export async function editor(root, id) {
  const p = await store.get(id);
  if (!p) { location.replace('#/'); return () => {}; }
  const player = new Player({ scale: 0.5 });
  let sel = null, saveTimer, dead = false;

  const state = h('span', { class: 'saved', role: 'status' });
  const save = async () => {
    clearTimeout(saveTimer); saveTimer = null;
    try { await store.put(p); state.textContent = '保存しました'; }
    catch (e) { console.error(e); state.textContent = '保存できませんでした。端末の空き容量をたしかめてください'; }
  };
  const refresh = async (focusStep = sel) => {
    const imgs = await images(p); if (dead) return;
    if (focusStep && !player.playing) {
      const sc = timeline(p).scenes.find(x => x.s.id === focusStep);
      if (sc) player.t = sc.a + Math.min(1.7, (sc.b - sc.a) * 0.6);
    }
    player.set(p, imgs); length();
  };
  const changed = (focusStep = sel) => { state.textContent = '保存中…'; clearTimeout(saveTimer); saveTimer = setTimeout(save, 500); refresh(focusStep); };

  // ---- できごとの並び ----
  const list = h('ol', { class: 'day' });
  const drawList = () => {
    const steps = sortSteps(p);
    list.replaceChildren(...steps.map((s, i) => row(s, steps[i + 1])));
    chips.hidden = p.steps.length >= MAX_STEPS;
    empty.hidden = p.steps.length > 0;
    [exportBtn, pubBtn].forEach(b => { b.disabled = !p.steps.length; });
  };
  const empty = h('p', { class: 'empty' }, 'まだ何もありません。写真を何枚か選ぶと、撮った時刻の順に1日ができあがります。');

  function row(s, next) {
    const file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => {
      const f = file.files[0]; if (!f) return;
      try { s.photo = await shrink(f); drawList(); changed(s.id); } catch (e) { toast(e.message); }
    } });
    const pic = h('button', { class: 'pic', type: 'button', 'aria-label': s.photo ? '写真を変える' : '写真を入れる', onclick: () => file.click() });
    if (s.photo) { const u = URL.createObjectURL(s.photo), im = h('img', { alt: '', src: u, onload: () => URL.revokeObjectURL(u) }); im.style.objectPosition = `50% ${s.focus}%`; pic.append(im); }
    else pic.append(icon('photo'), h('span', {}, '写真'));
    const time = h('input', { type: 'time', class: 'time', value: toInput(s.min), 'aria-label': '時刻', required: true, onchange: () => {
      if (!time.value) { time.value = toInput(s.min); return; }
      s.min = toMin(time.value); drawList(); changed(s.id);
      list.querySelector(`[data-id="${s.id}"] .title`)?.focus();
    } });
    const secs = h('select', { 'aria-label': 'うつす長さ', onchange: () => { s.sec = +secs.value; changed(s.id); } },
      h('option', { value: 0 }, `おまかせ（${autoSec(s)}秒）`), ...[2, 3, 4, 5, 6, 8, 10, 15].map(n => h('option', { value: n }, `${n}秒`)));
    secs.value = s.sec;
    const auto = () => { secs.options[0].textContent = `おまかせ（${autoSec(s)}秒）`; };
    const memo = h('textarea', { class: 'memo', rows: 2, maxLength: 140, placeholder: 'ひとこと（なくてもOK）', 'aria-label': '文章', value: s.memo, oninput: () => { s.memo = memo.value; auto(); changed(s.id); } });
    const title = h('input', { class: 'title', maxLength: 30, placeholder: '何をした？', 'aria-label': 'できごと', value: s.title, oninput: () => { s.title = title.value; auto(); changed(s.id); } });
    const del = h('button', { class: 'ib', type: 'button', 'aria-label': `${toTime(s.min)} のできごとを消す`, onclick: async () => {
      if ((s.photo || s.memo) && !await ask('できごとを消す', `${toTime(s.min)}「${s.title || '無題'}」を消します。`, '消す')) return;
      p.steps = p.steps.filter(x => x !== s); if (sel === s.id) sel = null; drawList(); changed();
    } }, icon('trash'));
    const li = h('li', { 'data-id': s.id, class: s.id === sel ? 'on' : '', style: { '--a': sky(s.min)[1], '--b': sky((next || s).min)[1] },
      onfocusin: () => { if (sel === s.id) return; sel = s.id; list.querySelectorAll('.on').forEach(x => x.classList.remove('on')); li.classList.add('on'); player.pause(); refresh(); } },
      time,
      h('div', { class: 'card' }, pic, file, h('div', { class: 'words' }, h('div', { class: 'name' }, title, del), memo,
        h('div', { class: 'tools' }, h('label', {}, '長さ', secs),
          s.photo && h('label', { class: 'focus' }, '位置', h('input', { type: 'range', min: 0, max: 100, value: s.focus, 'aria-label': '写真の見せる位置（上下）', oninput: e => { s.focus = +e.target.value; pic.firstChild.style.objectPosition = `50% ${s.focus}%`; changed(s.id); } })),
          s.photo && h('button', { class: 'btn text', type: 'button', onclick: () => { s.photo = null; drawList(); changed(s.id); } }, '写真を外す')))));
    return li;
  }

  const add = (min, title = '') => {
    const s = store.newStep(min, title); p.steps.push(s); sel = s.id; drawList(); changed(s.id);
    const li = list.querySelector(`[data-id="${s.id}"]`); li.scrollIntoView({ block: 'center', behavior: 'smooth' });
    li.querySelector(title ? '.memo' : '.title').focus({ preventScroll: true });
  };
  const nextMin = () => { const l = sortSteps(p).at(-1); return l ? (l.min + 60) % 1440 : new Date().getHours() * 60; };
  const chips = h('div', { class: 'chips' }, h('button', { class: 'chip', type: 'button', onclick: () => add(nextMin()) }, icon('plus'), '自分で書く'),
    PRESETS.map(([m, t]) => h('button', { class: 'chip', type: 'button', style: { '--c': sky(m)[1] }, onclick: () => add(m, t) }, h('i'), t)));

  // 写真をまとめて選ぶと、撮った時刻のところに並ぶ
  const many = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: async () => {
    const files = [...many.files], room = MAX_STEPS - p.steps.length; many.value = '';
    if (files.length > room) toast(`できごとは${MAX_STEPS}個までなので、はじめの${room}枚だけ入れます`);
    manyBtn.disabled = true; let bad = 0;
    for (const f of files.slice(0, room)) {
      try { const [min, photo] = await Promise.all([shotMinute(f), shrink(f)]); p.steps.push({ ...store.newStep(min), photo }); }
      catch (e) { bad++; if (files.length === 1) toast(e.message); }
    }
    if (bad && files.length > 1) toast(`${bad}枚は開けませんでした。JPEG か PNG の写真を選んでください`);
    manyBtn.disabled = false; drawList(); changed();
  } });
  const manyBtn = h('button', { class: 'btn', type: 'button', onclick: () => many.click() }, icon('photo'), '写真からまとめて作る');

  // ---- 動画の設定 ----
  const pickers = (name, map, key, after) => h('fieldset', { class: 'seg' }, h('legend', {}, name), Object.entries(map).map(([v, n]) => h('label', {}, h('input', { type: 'radio', name: key, value: v, checked: p[key] === v, onchange: () => { p[key] = v; after?.(v); changed(); } }), h('span', {}, n))));
  const songName = h('span', { class: 'song' });
  const song = h('input', { type: 'file', accept: 'audio/*', hidden: true, onchange: () => { if (song.files[0]) { p.musicFile = song.files[0]; showSong(); changed(); } } });
  const showSong = () => { songRow.hidden = p.music !== 'file'; songName.textContent = p.musicFile?.name || 'まだ選んでいません'; };
  const songRow = h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: () => song.click() }, '曲を選ぶ'), songName, song);
  const start = h('select', { onchange: () => { p.dayStart = +start.value; drawList(); changed(); } }, [0, 1, 2, 3, 4, 5, 6].map(n => h('option', { value: n }, `${n}:00`)));
  start.value = p.dayStart;
  const total = h('p', { class: 'total' });
  const length = () => { total.textContent = p.steps.length ? `できごと ${p.steps.length}個・動画 ${Math.round(player.tl.total)}秒` : ''; };

  const exportBtn = h('button', { class: 'btn main', type: 'button', onclick: () => { player.pause(); openExport(p); } }, '動画にする');
  const pubBtn = h('button', { class: 'btn', type: 'button', onclick: () => { player.pause(); openPublish(p, save); } }, '公開する');
  const see = h('button', { class: 'btn see', type: 'button', onclick: () => { stage.classList.add('open'); player.t = 0; player.play(); } }, icon('play'), '見る');

  const stage = h('aside', { class: 'stage', 'aria-label': 'プレビュー' },
    h('button', { class: 'ib shut', type: 'button', 'aria-label': 'プレビューをとじる', onclick: () => { stage.classList.remove('open'); player.pause(); } }, icon('close')), player.el, total);

  const field = (label, el) => h('label', { class: 'field' }, h('span', {}, label), el);
  root.append(h('main', { class: 'edit' },
    h('div', { class: 'write' },
      h('div', { class: 'head' },
        h('input', { class: 'big', maxLength: 30, value: p.title, placeholder: '1日の名前（例：テスト前の日曜）', 'aria-label': 'タイトル', oninput: e => { p.title = e.target.value; sel = null; player.t = 1.6; changed(null); } }),
        h('div', { class: 'row' }, field('日付', h('input', { type: 'date', value: p.date, onchange: e => { p.date = e.target.value; changed(); } })),
          field('なまえ', h('input', { maxLength: 20, value: p.author, placeholder: 'ニックネーム', oninput: e => { p.author = e.target.value; localStorage.setItem('o1dr-author', p.author); changed(); } })), state)),
      h('div', { class: 'row' }, manyBtn, many), empty, list,
      h('h2', {}, 'できごとを足す'), chips,
      h('h2', {}, '動画の見た目と音'),
      h('div', { class: 'looks' }, pickers('見た目', STYLES, 'style'), pickers('形', Object.fromEntries(Object.entries(SIZES).map(([k, v]) => [k, v.name])), 'size'),
        pickers('BGM', MUSIC, 'music', showSong), songRow, field('1日のはじまり（これより前の時刻は夜ふかしとして最後に並びます）', start))),
    stage,
    h('div', { class: 'dock' }, see, pubBtn, exportBtn)));
  showSong(); drawList(); await refresh(); player.at(p.title || !p.steps.length ? 1.6 : player.t);

  return () => { dead = true; if (saveTimer) save(); player.destroy(); };
}
