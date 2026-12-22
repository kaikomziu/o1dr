// 入口。URL の # で画面を切りかえる：#/ トップ、#/new 新しく作る、#/edit/ID 編集、#/r/ID 公開ページ
import { h, icon, ask, toast, copyText } from './util.js';
import { sky, sortSteps, toTime, nightness } from './sky.js';
import { landscape } from './render.js';
import { Player } from './player.js';
import { images } from './photo.js';
import { VERSION } from './version.js';
import { openExport } from './finish.js';
import * as store from './store.js';
import * as cloud from './cloud.js';
import { editor } from './editor.js';
import { installBand, keepData } from './pwa.js';

const root = document.getElementById('app');
document.getElementById('ver').textContent = `v${VERSION}`;

// トップで流す見本
const SAMPLE = {
  title: 'なんでもない土曜日', author: 'O1DR', date: '', dayStart: 4, style: 'sky', size: 'tall', music: 'morning',
  steps: [[430, '早起きできた', '窓をあけたら空気がつめたい'], [500, 'パンを焼く', 'バターは多めがきまり'], [735, '川まで散歩', '知らない犬に好かれた'], [1050, '夕焼けを見る', '帰るのがもったいなかった'], [1270, '日記を書く', 'きょうも、まあまあいい日']]
    .map(([min, title, memo], i) => ({ id: `s${i}`, min, title, memo, sec: 3.6, focus: 50, photo: null })),
};

// 1日の時刻を空の色の帯にしたもの。カードの目印に使う
const strip = mins => h('span', { class: 'strip', style: { background: mins.length > 1 ? `linear-gradient(90deg,${mins.map(m => sky(m)[1]).join(',')})` : sky(mins[0] ?? 420)[1] } });
function thumb(min, src) {
  if (src) return h('img', { class: 'thumb', src, alt: '', loading: 'lazy' });
  const c = h('canvas', { class: 'thumb', width: 360, height: 450 }); landscape(c.getContext('2d'), 0, 0, 360, 450, min ?? 420); return c;
}
const card = ({ href, title, author, mins, cover, extra }) => h('li', { class: 'tile' },
  h('a', { href }, thumb(mins[0], cover), strip(mins), h('b', {}, title || '無題の1日'), h('small', {}, [author, mins.length ? `${toTime(mins[0])}–${toTime(mins.at(-1))}` : 'まだ空っぽ'].filter(Boolean).join('・'))), extra);

async function create(from) {
  const p = from ? store.duplicate(from) : store.newRoutine();
  keepData();
  try { await store.put(p); location.hash = `#/edit/${p.id}`; } catch { toast('保存できませんでした。端末の空き容量をたしかめてください'); }
}

async function home() {
  const hero = h('section', { class: 'hero' });
  const tint = (t, tl) => {
    const sc = tl.scenes.find(s => t < s.b) || tl.scenes.at(-1), i = tl.scenes.indexOf(sc), prev = tl.scenes[i - 1] || sc;
    const k = Math.min(1, Math.max(0, (t - sc.a) / 0.95)), m = prev.s.min + (sc.s.min - prev.s.min) * k, c = sky(m);
    hero.style.background = `linear-gradient(${c[0]},${c[1]})`; hero.classList.toggle('night', nightness(m) > 0.25 || m > 1010);
  };
  const demo = new Player({ scale: 0.4, controls: false, loop: true, ontick: tint });
  hero.append(h('div', { class: 'hero-in' }, h('div', { class: 'lead' },
    h('h1', {}, 'きょう1日を、', h('br'), '1本の動画に。'),
    h('p', {}, '時刻に合わせて写真と文章をならべるだけ。朝から夜までのルーティン動画ができて、そのまま公開できます。'),
    h('div', { class: 'row' }, h('button', { class: 'btn main large', type: 'button', onclick: () => create() }, '1日をつくる'), h('a', { class: 'btn large', href: '#/', onclick: e => { e.preventDefault(); pub.scrollIntoView({ behavior: 'smooth' }); } }, 'みんなの1日を見る'))), demo.el));
  const mine = h('section', { class: 'shelf' }), pub = h('section', { class: 'shelf' });
  root.append(h('main', {}, hero, installBand(), mine, pub));
  demo.t = 3.9; await demo.set(SAMPLE, new Map());
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) demo.play({ silent: true });

  const drawMine = async () => {
    const rs = await store.all(); mine.hidden = !rs.length;
    mine.replaceChildren(h('h2', {}, '自分の1日'), h('ul', { class: 'tiles' }, rs.map(p => {
      const steps = sortSteps(p), c = steps.find(s => s.photo);
      return card({ href: `#/edit/${p.id}`, title: p.title, author: p.pub ? '公開中' : p.date.replaceAll('-', '/'), mins: steps.map(s => s.min), cover: c && URL.createObjectURL(c.photo),
        extra: h('div', { class: 'tile-tools' },
          h('button', { class: 'btn text', type: 'button', onclick: () => create(p) }, icon('copy'), '今日の分に写す'),
          h('button', { class: 'ib', type: 'button', 'aria-label': `「${p.title || '無題の1日'}」を消す`, onclick: async () => {
            if (!await ask('ルーティンを消す', p.pub ? '手元のデータを消します。公開ページは残り、あとから消せなくなります。先に公開をやめることをおすすめします。' : 'この1日を、写真ごと消します。元には戻せません。', '消す')) return;
            await store.del(p.id); drawMine();
          } }, icon('trash'))) });
    })));
  };
  drawMine();

  pub.append(h('h2', {}, 'みんなの1日'));
  const ul = h('ul', { class: 'tiles' }), note = h('p', { class: 'empty' }, '読み込んでいます…');
  const more = h('button', { class: 'btn', type: 'button', hidden: true, onclick: () => load(more.at) }, 'もっと見る');
  pub.append(ul, note, more);
  const load = async at => {
    more.hidden = true;
    try {
      const rs = await cloud.list(at);
      ul.append(...rs.map(r => card({ ...r, href: `#/r/${r.id}` })));
      note.textContent = ul.children.length ? '' : cloud.mode === 'off' ? '公開機能は準備中です。' : 'まだだれも公開していません。最初の1本をつくってみませんか。';
      if (rs.length === 24) { more.at = rs.at(-1).at; more.hidden = false; }
    } catch (e) { note.textContent = e.message; more.at = at; more.textContent = 'もう一度読み込む'; more.hidden = false; }
  };
  load(null);
  return () => demo.destroy();
}

async function watch(id) {
  const box = h('main', { class: 'watch' }, h('p', { class: 'empty' }, '読み込んでいます…')); root.append(box);
  let p;
  try { p = await cloud.fetchOne(id); } catch (e) {
    box.replaceChildren(h('p', { class: 'empty' }, e.message), h('a', { class: 'btn', href: '#/' }, 'トップへもどる')); return () => {};
  }
  document.title = `${p.title || '無題の1日'} | O1DR`;
  const player = new Player({ scale: 0.6 });
  const steps = sortSteps(p), items = steps.map((s, i) => h('li', {}, h('button', { type: 'button', style: { '--a': sky(s.min)[1] }, onclick: () => { const go = player.playing; player.pause(); player.at(player.tl.scenes[i].a + 1.2); if (go) player.play(); } }, h('time', {}, toTime(s.min)), h('span', {}, h('b', {}, s.title || '（無題）'), s.memo && h('small', {}, s.memo)))));
  player.ontick = (t, tl) => tl.scenes.forEach((s, i) => items[i].classList.toggle('on', t >= s.a && t < s.b));
  box.replaceChildren(player.el, h('div', { class: 'about' }, h('h1', {}, p.title || '無題の1日'), h('p', { class: 'by' }, [p.author, p.date?.replaceAll('-', '/')].filter(Boolean).join('・')), h('ol', { class: 'log' }, items),
    h('div', { class: 'row' }, h('button', { class: 'btn main', type: 'button', onclick: () => create() }, '自分の1日もつくる'), h('button', { class: 'btn', type: 'button', onclick: () => copyText(cloud.shareUrl(id)) }, icon('link'), 'リンクをコピー'), h('button', { class: 'btn', type: 'button', onclick: () => { player.pause(); openExport(p); } }, '動画で保存')),
    h('button', { class: 'btn text', type: 'button', onclick: async e => {
      if (!await ask('通報する', '個人情報や、見る人が困る内容がのっているときに使ってください。', '通報する')) return;
      try { await cloud.report(id); e.target.disabled = true; toast('通報しました。ありがとうございます'); } catch (x) { toast(x.message); }
    } }, 'この1日を通報する')));
  await player.set(p, await images(p)); player.at(1.8);
  return () => player.destroy();
}

let leave = () => {}, turn = 0;
async function route() {
  const me = ++turn; leave(); leave = () => {};
  document.querySelectorAll('dialog').forEach(d => d.close());
  root.replaceChildren(); document.title = 'O1DR - Original 1 Day Routine'; scrollTo(0, 0);
  const [, a, id] = location.hash.split('/');
  if (a === 'new') { const p = store.newRoutine(); keepData(); try { await store.put(p); } catch { /* 下のトップ画面へ */ } return location.replace(`#/edit/${p.id}`); }
  try {
    const off = a === 'edit' && id ? await editor(root, id) : a === 'r' && id ? await watch(id) : await home();
    if (me === turn) leave = off; else off();
  } catch (e) { console.error(e); root.append(h('p', { class: 'empty' }, 'ページを開けませんでした。ブラウザのプライベートモードでは保存機能が使えないことがあります。')); }
}
addEventListener('hashchange', route);
document.getElementById('new').addEventListener('click', () => create());
route();
