// BGM。素材を使わず、その場で音を合成する（著作権の心配がない）
export const MUSIC = {
  none: 'なし',
  morning: 'あさの散歩',
  day: 'ひるの陽だまり',
  night: 'よるの帰り道',
  file: '自分の曲',
};
const hz = n => 440 * Math.pow(2, (n - 69) / 12);

// 曲の設計図：コード進行（MIDI番号）・速さ・音色
const SONGS = {
  morning: { bpm: 104, chords: [[60, 64, 67, 71], [57, 60, 64, 67], [65, 69, 72, 76], [55, 59, 62, 65]], up: 12, wave: 'sine', beat: 0.5, tail: 0.9 },
  day: { bpm: 116, chords: [[62, 66, 69, 73], [59, 62, 66, 69], [55, 59, 62, 66], [57, 61, 64, 67]], up: 0, wave: 'triangle', beat: 1, tail: 0.35 },
  night: { bpm: 76, chords: [[57, 60, 64, 67], [53, 57, 60, 64], [60, 64, 67, 71], [55, 59, 62, 64]], up: 0, wave: 'sine', beat: 0.7, tail: 1.4 },
};
const PATTERN = [0, 2, 1, 3, 2, 1, 3, 2];

function note(ac, out, f, at, len, vol, type) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.value = f;
  g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0008, at + len);
  o.connect(g).connect(out); o.start(at); o.stop(at + len + 0.02);
}

function compose(ac, out, song, total) {
  const beat = 60 / song.bpm, bar = beat * 4;
  const noise = ac.createBuffer(1, 4800, 48000), d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.sin(i * 91.7) * 43758.5453 % 1) * Math.pow(1 - i / d.length, 5);
  for (let b = 0; b * bar < total; b++) {
    const t0 = b * bar, ch = song.chords[b % 4];
    ch.forEach(n => { // やわらかい和音
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'triangle'; o.frequency.value = hz(n - 12);
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.035, t0 + bar * 0.3); g.gain.linearRampToValueAtTime(0, t0 + bar * 1.08);
      o.connect(g).connect(out); o.start(t0); o.stop(t0 + bar * 1.1);
    });
    note(ac, out, hz(ch[0] - 24), t0, beat * 1.8, 0.2, 'sine');
    note(ac, out, hz(ch[0] - 24), t0 + beat * 2.5, beat * 1.2, 0.14, 'sine');
    PATTERN.forEach((k, i) => {
      if (b % 4 === 3 && i > 5) return;
      const n = ch[(k + (b % 8 > 3 ? 1 : 0)) % 4] + song.up + (i === 6 ? 12 : 0);
      note(ac, out, hz(n), t0 + i * beat / 2, song.tail, 0.085, song.wave);
      note(ac, out, hz(n + 12), t0 + i * beat / 2, song.tail * 0.5, 0.02, 'sine');
    });
    if (b > 1) for (let i = 0; i < 4; i++) {
      const s = ac.createBufferSource(), g = ac.createGain(), f = ac.createBiquadFilter();
      s.buffer = noise; f.type = 'highpass'; f.frequency.value = i % 2 ? 2200 : 6500; g.gain.value = (i % 2 ? 0.075 : 0.035) * song.beat;
      s.connect(f).connect(g).connect(out); s.start(t0 + i * beat);
    }
  }
}

// total 秒ぴったりの音を作る（はじめと終わりは音量をなめらかに）
export async function renderMusic(kind, file, total) {
  if (kind === 'none' || (kind === 'file' && !file)) return null;
  const rate = 48000, ac = new OfflineAudioContext(2, Math.ceil(total * rate), rate);
  const master = ac.createGain();
  master.gain.setValueAtTime(0, 0); master.gain.linearRampToValueAtTime(1, 0.4);
  master.gain.setValueAtTime(1, Math.max(0.5, total - 2)); master.gain.linearRampToValueAtTime(0, total);
  master.connect(ac.destination);
  if (kind === 'file') {
    const src = ac.createBufferSource();
    src.buffer = await ac.decodeAudioData(await file.arrayBuffer());
    src.loop = true; src.connect(master); src.start(0);
  } else {
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = kind === 'night' ? 1800 : 5200;
    const up = ac.createGain(); up.gain.value = 1.6;
    lp.connect(up).connect(master); compose(ac, lp, SONGS[kind] || SONGS.morning, total);
  }
  return ac.startRendering();
}
