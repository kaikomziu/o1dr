// 動画ファイルへの書き出し。
// ふだんは WebCodecs で1コマずつ mp4 にする（再生するより速い）。使えないブラウザでは再生しながら録画する
import { Muxer, ArrayBufferTarget } from '../vendor/mp4-muxer.mjs';
import { drawFrame, timeline, SIZES, loadFonts } from './render.js';
import { renderMusic } from './music.js';

const FPS = 30;

// setTimeout は裏のタブで遅らされるので、遅らされない MessageChannel で一息つく
const chan = new MessageChannel(), queue = [];
chan.port1.onmessage = () => queue.shift()?.();
const breathe = () => new Promise(r => { queue.push(r); chan.port2.postMessage(0); });

async function pick(list, test) {
  for (const c of list) try { if ((await test(c)).supported) return c; } catch { /* 次の候補へ */ }
  return null;
}

const videoCfg = (codec, w, h) => ({ codec, width: w, height: h, bitrate: w * h > 1.5e6 ? 8e6 : 5e6, framerate: FPS });
const audioCfg = codec => ({ codec, sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 });

export async function exportVideo(p, imgs, { musicFile, onProgress = () => {}, signal, forceRecord } = {}) {
  await loadFonts(p);
  const { w, h } = SIZES[p.size] || SIZES.tall, tl = timeline(p);
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const ctx = canvas.getContext('2d', { alpha: false });
  const music = await renderMusic(p.music, musicFile, tl.total);
  const codec = !forceRecord && window.VideoEncoder
    ? await pick(['avc1.640028', 'avc1.4d0028', 'avc1.42e028', 'avc1.640032'], c => VideoEncoder.isConfigSupported(videoCfg(c, w, h))) : null;
  const job = { p, imgs, tl, canvas, ctx, w, h, music, onProgress, signal };
  return codec ? encode(job, codec) : record(job);
}

async function encode({ p, imgs, tl, canvas, ctx, w, h, music, onProgress, signal }, codec) {
  const ac = music && window.AudioEncoder ? await pick(['mp4a.40.2', 'opus'], c => AudioEncoder.isConfigSupported(audioCfg(c))) : null;
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target, fastStart: 'in-memory',
    video: { codec: 'avc', width: w, height: h, frameRate: FPS },
    ...(ac && { audio: { codec: ac === 'opus' ? 'opus' : 'aac', sampleRate: 48000, numberOfChannels: 2 } }),
  });
  let error = null;
  const fail = e => { error ||= e; };
  const ve = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: fail });
  let ae = null;
  try {
    ve.configure(videoCfg(codec, w, h));
    const frames = Math.ceil(tl.total * FPS);
    for (let i = 0; i < frames; i++) {
      if (signal?.aborted) throw new DOMException('中止', 'AbortError');
      if (error) throw error;
      drawFrame(ctx, w, h, p, imgs, i / FPS, tl);
      const f = new VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / FPS), duration: Math.round(1e6 / FPS) });
      ve.encode(f, { keyFrame: i % (FPS * 2) === 0 }); f.close();
      while (ve.encodeQueueSize > 6 && !error) await breathe();
      if (i % 6 === 0) { onProgress(i / frames * 0.95); await breathe(); }
    }
    if (ac) {
      ae = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: fail });
      ae.configure(audioCfg(ac));
      const L = music.getChannelData(0), R = music.getChannelData(1), N = 4800;
      for (let i = 0; i < L.length && !error; i += N) {
        const n = Math.min(N, L.length - i), data = new Float32Array(n * 2);
        data.set(L.subarray(i, i + n)); data.set(R.subarray(i, i + n), n);
        const a = new AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(i / 48000 * 1e6), data });
        ae.encode(a); a.close();
      }
      await ae.flush();
    }
    await ve.flush();
    if (error) throw error;
    muxer.finalize();
  } finally {
    for (const e of [ve, ae]) if (e && e.state !== 'closed') e.close();
  }
  onProgress(1);
  return { blob: new Blob([target.buffer], { type: 'video/mp4' }), ext: 'mp4', silent: !!music && !ac };
}

async function record({ p, imgs, tl, canvas, ctx, w, h, music, onProgress, signal }) {
  if (!window.MediaRecorder || !canvas.captureStream) throw new Error('このブラウザは動画の書き出しに対応していません。Chrome・Edge・Safari の新しい版で開いてください');
  const mime = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m));
  drawFrame(ctx, w, h, p, imgs, 0, tl);
  const stream = canvas.captureStream(FPS);
  const ac = new AudioContext();
  let src = null;
  if (music) {
    const dst = ac.createMediaStreamDestination();
    src = ac.createBufferSource(); src.buffer = music; src.connect(dst);
    dst.stream.getAudioTracks().forEach(t => stream.addTrack(t));
  }
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8e6 }), parts = [];
  rec.ondataavailable = e => e.data.size && parts.push(e.data);
  const done = new Promise((ok, ng) => { rec.onstop = ok; rec.onerror = e => ng(e.error || new Error('録画に失敗しました')); });
  await ac.resume();
  rec.start(1000); src?.start();
  const t0 = performance.now();
  await new Promise(ok => {
    const loop = () => {
      const t = (performance.now() - t0) / 1000;
      if (signal?.aborted || t >= tl.total) return ok();
      drawFrame(ctx, w, h, p, imgs, t, tl); onProgress(t / tl.total); requestAnimationFrame(loop);
    };
    loop();
  });
  rec.stop(); await done; ac.close();
  if (signal?.aborted) throw new DOMException('中止', 'AbortError');
  return { blob: new Blob(parts, { type: mime.split(';')[0] }), ext: mime.includes('mp4') ? 'mp4' : 'webm', silent: false };
}
