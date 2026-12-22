// canvas の再生機。編集画面のプレビューと、公開ページの両方で使う
import { drawFrame, timeline, SIZES, loadFonts } from './render.js';
import { renderMusic } from './music.js';
import { h, icon } from './util.js';
import { toTime } from './sky.js';

export class Player {
  constructor({ scale = 0.5, controls = true, loop = false, ontick } = {}) {
    Object.assign(this, { scale, loop, ontick, t: 0, playing: false, muted: false, p: null, imgs: new Map() });
    this.canvas = h('canvas', { class: 'screen', role: 'img', 'aria-label': '動画のプレビュー' });
    this.ctx = this.canvas.getContext('2d', { alpha: false });
    this.btn = h('button', { class: 'ib play', type: 'button', onclick: () => this.toggle() });
    this.seek = h('input', { type: 'range', min: 0, max: 1000, value: 0, 'aria-label': '再生位置', oninput: () => { const go = this.playing; this.pause(); this.at(this.seek.value / 1000 * this.tl.total); if (go) this.resume = true; }, onchange: () => { if (this.resume) { this.resume = false; this.play(); } } });
    this.time = h('span', { class: 'sec' });
    this.vol = h('button', { class: 'ib', type: 'button', onclick: () => { this.muted = !this.muted; if (this.gain) this.gain.gain.value = this.muted ? 0 : 1; this.paint(); } });
    this.el = h('div', { class: 'player' }, this.canvas, controls && h('div', { class: 'ctrl' }, this.btn, this.seek, this.time, this.vol));
    if (controls) this.canvas.addEventListener('click', () => this.toggle());
    this.paint();
  }
  async set(p, imgs) {
    this.p = p; this.imgs = imgs; this.tl = timeline(p);
    const { w, h: hh } = SIZES[p.size] || SIZES.tall;
    if (this.canvas.width !== w * this.scale || this.canvas.height !== hh * this.scale) { this.canvas.width = w * this.scale; this.canvas.height = hh * this.scale; }
    this.el.style.setProperty('--ar', w / hh);
    this.t = Math.min(this.t, this.tl.total); this.draw();
    const n = this.fontJob = (this.fontJob || 0) + 1;
    await loadFonts(p); if (n === this.fontJob) this.draw();
  }
  draw() {
    if (!this.p) return;
    drawFrame(this.ctx, this.canvas.width, this.canvas.height, this.p, this.imgs, this.t, this.tl);
    this.seek.value = this.t / this.tl.total * 1000;
    this.time.textContent = `${toTime(Math.floor(this.t))} / ${toTime(Math.round(this.tl.total))}`; // 分:秒として読む
    this.ontick?.(this.t, this.tl);
  }
  at(t) { this.t = t; this.draw(); }
  paint() {
    this.btn.replaceChildren(icon(this.playing ? 'pause' : 'play')); this.btn.setAttribute('aria-label', this.playing ? '止める' : '再生する');
    this.vol.replaceChildren(icon(this.muted ? 'mute' : 'sound')); this.vol.setAttribute('aria-label', this.muted ? '音を出す' : '音を消す');
  }
  toggle() { this.playing ? this.pause() : this.play(); }
  async play({ silent = false } = {}) {
    if (this.playing || !this.p) return;
    this.playing = true; this.paint();
    if (this.t >= this.tl.total - 0.05) this.t = 0;
    if (!silent) await this.sound();
    if (!this.playing) return this.stopSound();
    let last = performance.now();
    const step = now => {
      if (!this.playing) return;
      this.t += Math.min(0.25, Math.max(0, now - last) / 1000); last = now;
      if (this.t >= this.tl.total) { if (this.loop) this.t = 0; else { this.t = this.tl.total - 0.55; this.pause(); this.t = this.tl.total; return; } }
      this.draw(); this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }
  async sound() {
    this.stopSound();
    const key = `${this.p.music}/${this.p.musicFile?.name}/${this.p.musicFile?.size}/${this.tl.total}`;
    this.ac ||= new AudioContext(); this.ac.resume();
    try { if (this.key !== key) { this.buf = await renderMusic(this.p.music, this.p.musicFile, this.tl.total); this.key = key; } }
    catch { this.buf = null; }
    if (!this.buf || !this.playing) return;
    this.gain = this.ac.createGain(); this.gain.gain.value = this.muted ? 0 : 1;
    this.src = this.ac.createBufferSource(); this.src.buffer = this.buf;
    this.src.connect(this.gain).connect(this.ac.destination); this.src.start(0, this.t);
  }
  stopSound() { try { this.src?.stop(); } catch { /* もう止まっている */ } this.src = null; }
  pause() { this.playing = false; cancelAnimationFrame(this.raf); this.stopSound(); this.paint(); this.draw(); }
  destroy() { this.playing = false; cancelAnimationFrame(this.raf); this.stopSound(); this.ac?.close(); this.ac = null; }
}
