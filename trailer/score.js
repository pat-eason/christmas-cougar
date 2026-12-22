/**
 * The soundtrack, mixed offline: the generated score and announcer, with the
 * game's own sound effects laid on the footage. Without a generated score, an
 * arrangement of Leontovych's "Shchedryk" (the Carol of the Bells tune, public
 * domain) is synthesised for a small pretend orchestra instead.
 */
import { Audio } from '/src/audio/audio.ts';
import { Samples } from '/src/audio/samples.ts';
import { BAR, EDIT, FPS, LENGTH } from './edit.js';

const RATE = 48000;
const BEAT = 25 / FPS;
const bar = (n, beat = 0) => (n * BAR) / FPS + beat * BEAT;

const NOTES = { C: 0, 'C#': 1, D: 2, Eb: 3, E: 4, F: 5, 'F#': 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
/** 'Bb4' -> Hz */
const hz = (name) => {
  const [, letter, octave] = name.match(/^([A-G][b#]?)(-?\d)$/);
  return 440 * 2 ** ((NOTES[letter] + (Number(octave) - 4) * 12 - 9) / 12);
};

/** The four-note bell figure, one bar long: [beat, beats, note]. */
const figure = (a, b, c) => [[0, 1, a], [1, 0.5, b], [1.5, 0.5, a], [2, 1, c]];
const CALL = figure('Bb4', 'A4', 'G4');
const HIGH = figure('D5', 'C5', 'Bb4');
/** "Merry, merry, merry" - the answering phrase, two bars at a time. */
const MERRY = [
  [[0, 1, 'D5'], [1, 0.5, 'D5'], [1.5, 0.5, 'D5'], [2, 0.5, 'C5'], [2.5, 0.5, 'Bb4']],
  [[0, 1, 'Bb4'], [1, 0.5, 'Bb4'], [1.5, 0.5, 'Bb4'], [2, 0.5, 'C5'], [2.5, 0.5, 'D5']],
];
const RUN = ['G4', 'A4', 'Bb4', 'C5', 'D5', 'E5', 'F#5', 'G5'];

/** When each announcer line starts, in seconds, matched to the title cards. */
const LINES = [
  ['santa', 7.5], ['others', 13.8], ['kid', 21.5], ['hide', 23.85], ['sneak', 33.85],
  ['cougar', 37.6], ['title', 54.75], ['soon', 56.75],
];

const up = (note, octaves) => note.replace(/-?\d$/, (o) => String(Number(o) + octaves));

export async function score() {
  const ctx = new OfflineAudioContext(2, (LENGTH / FPS) * RATE, RATE);

  // -- desk ------------------------------------------------------------------
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -14;
  limiter.knee.value = 10;
  limiter.ratio.value = 4;
  limiter.attack.value = 0.004;
  limiter.release.value = 0.18;
  limiter.connect(ctx.destination);

  const hall = ctx.createConvolver();
  hall.buffer = impulse(ctx, 2.6);
  const wet = ctx.createGain();
  wet.gain.value = 0.55;
  hall.connect(wet).connect(limiter);

  const music = ctx.createGain();
  music.gain.value = 0.62;
  music.connect(limiter);
  const send = ctx.createGain();
  send.gain.value = 0.5;
  music.connect(send).connect(hall);

  const noise = ctx.createBuffer(1, RATE * 2, RATE);
  let seed = 1234;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = random() * 2 - 1;

  // -- instruments -----------------------------------------------------------
  /** A gain with an attack / hold / release shape, panned into the music bus. */
  function voice(t, { gain, attack = 0.005, hold = 0, release = 0.3, pan = 0 }) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.setValueAtTime(gain, t + attack + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    g.connect(p).connect(music);
    return { node: g, end: t + attack + hold + release + 0.05 };
  }
  function osc(type, freq, t, end, to, detune = 0) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    o.detune.value = detune;
    o.connect(to);
    o.start(t);
    o.stop(end);
    return o;
  }
  function filter(type, freq, q, to) {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    f.connect(to);
    return f;
  }
  function vibrato(o, t, end, rate, depth) {
    const lfo = ctx.createOscillator();
    const amount = ctx.createGain();
    lfo.frequency.value = rate;
    amount.gain.value = depth;
    lfo.connect(amount).connect(o.detune);
    lfo.start(t);
    lfo.stop(end);
  }
  function hiss(t, end, to) {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    src.connect(to);
    src.start(t, random());
    src.stop(end);
  }

  function musicBox(t, note, gain = 0.2, pan = 0) {
    for (const [ratio, level, release] of [[1, 1, 1.6], [2.01, 0.28, 0.9], [5.4, 0.12, 0.25]]) {
      const v = voice(t, { gain: gain * level, attack: 0.002, release, pan });
      osc('sine', hz(note) * ratio, t, v.end, v.node);
    }
  }
  function tubular(t, note, gain = 0.16, pan = 0) {
    for (const [ratio, level] of [[0.5, 0.5], [1, 1], [1.19, 0.5], [1.56, 0.35], [2, 0.6], [2.66, 0.25], [3.76, 0.12]]) {
      const v = voice(t, { gain: gain * level, attack: 0.003, release: 3.4 / (0.6 + ratio * 0.4), pan });
      osc('sine', hz(note) * ratio, t, v.end, v.node);
    }
  }
  function strings(t, note, dur, gain = 0.07, { pan = 0, attack = 0.08, bright = 2600, release = 0.22 } = {}) {
    const v = voice(t, { gain, attack, hold: Math.max(0, dur - attack), release, pan });
    const f = filter('lowpass', bright, 0.5, v.node);
    for (const detune of [-11, 0, 10]) vibrato(osc('sawtooth', hz(note), t, v.end, f, detune), t, v.end, 5.2, 7);
  }
  function pizz(t, note, gain = 0.16, pan = 0) {
    const v = voice(t, { gain, attack: 0.003, release: 0.28, pan });
    const f = filter('lowpass', 2400, 1, v.node);
    f.frequency.setValueAtTime(3200, t);
    f.frequency.exponentialRampToValueAtTime(400, t + 0.22);
    osc('triangle', hz(note), t, v.end, f);
    osc('sawtooth', hz(note), t, v.end, f, 4);
  }
  function brass(t, note, dur, gain = 0.09, pan = 0) {
    const v = voice(t, { gain, attack: 0.045, hold: Math.max(0, dur - 0.06), release: 0.2, pan });
    const f = filter('lowpass', 400, 1.2, v.node);
    f.frequency.setValueAtTime(350, t);
    f.frequency.linearRampToValueAtTime(3000, t + 0.09);
    f.frequency.exponentialRampToValueAtTime(1500, t + Math.max(0.12, dur));
    for (const detune of [-6, 6]) vibrato(osc('sawtooth', hz(note), t, v.end, f, detune), t + 0.2, v.end, 5.6, 9);
  }
  function choir(t, note, dur, gain = 0.1, pan = 0) {
    const v = voice(t, { gain, attack: 0.3, hold: Math.max(0, dur - 0.3), release: 0.7, pan });
    const formants = [[720, 6, 1], [1180, 8, 0.55], [2900, 9, 0.25]].map(([freq, q, level]) => {
      const g = ctx.createGain();
      g.gain.value = level * 3.2;
      g.connect(v.node);
      return filter('bandpass', freq, q, g);
    });
    for (const detune of [-14, -4, 5, 13]) {
      const mix = ctx.createGain();
      formants.forEach((f) => mix.connect(f));
      vibrato(osc('sawtooth', hz(note), t, v.end, mix, detune), t, v.end, 4.6 + detune * 0.02, 18);
    }
  }
  function timpani(t, note = 'G2', gain = 0.55) {
    const v = voice(t, { gain, attack: 0.004, release: 0.9 });
    const o = osc('sine', hz(note) * 1.5, t, v.end, v.node);
    o.frequency.setValueAtTime(hz(note) * 1.5, t);
    o.frequency.exponentialRampToValueAtTime(hz(note), t + 0.07);
    const n = voice(t, { gain: gain * 0.5, release: 0.18 });
    hiss(t, n.end, filter('lowpass', 380, 0.7, n.node));
  }
  function crash(t, gain = 0.2, release = 2.2) {
    const v = voice(t, { gain, attack: 0.004, release });
    hiss(t, v.end, filter('highpass', 4200, 0.3, v.node));
  }
  function boom(t, gain = 0.8) {
    const v = voice(t, { gain, attack: 0.008, release: 2.0 });
    const o = osc('sine', 90, t, v.end, v.node);
    o.frequency.exponentialRampToValueAtTime(30, t + 1.1);
    const n = voice(t, { gain: gain * 0.6, release: 0.5 });
    hiss(t, n.end, filter('lowpass', 900, 0.6, n.node));
  }
  function sleigh(t, gain = 0.09, pan = 0) {
    for (let i = 0; i < 5; i++) {
      const at = t + random() * 0.035;
      const v = voice(at, { gain: gain * (0.5 + random() * 0.5), attack: 0.002, release: 0.07 + random() * 0.08, pan: pan + random() * 0.5 - 0.25 });
      osc('sine', 3600 + random() * 4200, at, v.end, v.node);
      const n = voice(at, { gain: gain * 0.6, release: 0.05, pan });
      hiss(at, n.end, filter('bandpass', 7600 + random() * 1800, 3, n.node));
    }
  }
  function snare(t, gain = 0.2) {
    const v = voice(t, { gain, attack: 0.002, release: 0.11 });
    hiss(t, v.end, filter('bandpass', 2400, 0.8, v.node));
    const body = voice(t, { gain: gain * 0.5, release: 0.07 });
    osc('triangle', 190, t, body.end, body.node);
  }
  function riser(t, dur, gain = 0.2) {
    const v = voice(t, { gain, attack: dur - 0.02, release: 0.03 });
    const f = filter('bandpass', 200, 2.5, v.node);
    f.frequency.setValueAtTime(200, t);
    f.frequency.exponentialRampToValueAtTime(8000, t + dur);
    hiss(t, v.end, f);
    for (const [note, detune] of [['G3', 0], ['Ab3', 8], ['D4', -7]]) {
      const s = voice(t, { gain: gain * 0.22, attack: dur - 0.02, release: 0.03 });
      const o = osc('sawtooth', hz(note), t, s.end, filter('lowpass', 2200, 1, s.node), detune);
      o.frequency.setValueAtTime(hz(note), t);
      o.frequency.exponentialRampToValueAtTime(hz(note) * 2, t + dur);
    }
  }
  function heart(t, gain = 0.5) {
    for (const [delay, level] of [[0, 1], [0.19, 0.7]]) {
      const v = voice(t + delay, { gain: gain * level, attack: 0.008, release: 0.18 });
      const o = osc('sine', 75, t + delay, v.end, v.node);
      o.frequency.exponentialRampToValueAtTime(38, t + delay + 0.14);
    }
  }
  const each = (phrase, at, play) => phrase.forEach(([beat, beats, note]) => play(at + beat * BEAT, note, beats * BEAT));
  const chord = (t, notes, dur, instrument, gain, spread = 0.6) =>
    notes.forEach((note, i) => instrument(t, note, dur, gain, instrument === strings ? { pan: (i / (notes.length - 1) - 0.5) * spread } : (i / (notes.length - 1) - 0.5) * spread));

  // -- the generated score and announcer -------------------------------------
  const load = (url) =>
    fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .then((data) => data && ctx.decodeAudioData(data))
      .catch(() => null);
  const lines = [];
  for (const [name, at] of LINES) {
    const buffer = await load(`/trailer/cache/mix/${name}.wav`);
    if (buffer) lines.push({ buffer, at });
  }
  const recorded = await load('/trailer/cache/mix/music.wav');
  if (recorded) {
    const source = ctx.createBufferSource();
    source.buffer = recorded;
    const fader = ctx.createGain();
    // The score makes room whenever somebody is talking.
    fader.gain.setValueAtTime(0.9, 0);
    for (const { buffer, at } of lines) {
      fader.gain.setTargetAtTime(0.4, at - 0.15, 0.06);
      fader.gain.setTargetAtTime(0.9, at + buffer.duration, 0.15);
    }
    source.connect(fader).connect(limiter);
    source.start(0);
    // Our own impacts, so the picture's two big moments land to the frame.
    boom(bar(14), 0.6);
    crash(bar(14), 0.12, 2.4);
    boom(bar(30), 0.45);
    crash(bar(30), 0.1, 1.8);
    boom(bar(42) + 0.36, 0.55);
    crash(bar(42) + 0.36, 0.14, 2.8);
  } else {
    arrange();
  }
  for (const { buffer, at } of lines) {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(limiter);
    source.start(at);
  }

  // -- the arrangement -------------------------------------------------------
  function arrange() {
    // Slate: a shake of bells over a low breath of strings.
    sleigh(0.25, 0.1, -0.3);
    sleigh(0.66, 0.07, 0.3);
    sleigh(1.55, 0.11);
    tubular(1.45, 'G4', 0.1);
    strings(0.6, 'G2', 1.9, 0.05, { attack: 1.4, bright: 700 });

    // Moonrise: the music box states the tune.
    for (let n = 2; n < 6; n++) {
      each(CALL, bar(n), (t, note) => musicBox(t, up(note, 1), 0.17, -0.1));
      if (n >= 4) each(CALL, bar(n), (t, note) => musicBox(t, note, 0.07, 0.25));
    }
    ['G3', 'F3', 'Eb3', 'D3'].forEach((note, i) => strings(bar(2 + i), note, BAR / FPS, 0.028 + i * 0.008, { attack: 0.5, bright: 900 }));
    sleigh(bar(4), 0.05, 0.5);

    // "Santa rewards the good children": warm and sweet.
    [['G3', 'Bb3', 'D4'], ['Eb3', 'G3', 'Bb3']].forEach((notes, i) => chord(bar(6 + i), notes, BAR / FPS, strings, 0.05));
    for (let n = 6; n < 8; n++) each(CALL, bar(n), (t, note) => musicBox(t, up(note, 1), 0.14));

    // The ridge: the figure drops to the basses, and something is breathing.
    ['G2', 'F2', 'Eb2'].forEach((bass, i) => {
      each(CALL, bar(8 + i), (t, note, dur) => strings(t, up(note, -2), dur * 0.8, 0.085, { bright: 1100, attack: 0.03 }));
      strings(bar(8 + i), bass, BAR / FPS, 0.06, { attack: 0.3, bright: 600, pan: -0.2 });
      heart(bar(8 + i), 0.35 + i * 0.07);
    });
    tubular(bar(8), 'G3', 0.12);

    // "For the others...": nothing but a toll.
    tubular(bar(11), 'D3', 0.22);

    // Eyes: the floor tilts up.
    strings(bar(12), 'G1', 2.4, 0.09, { attack: 1.2, bright: 400 });
    riser(bar(12), bar(2) - 0.06, 0.2);
    [0, 1.5, 2.75, 3.75, 4.5, 5.1].forEach((beat, i) => heart(bar(12, beat), 0.3 + i * 0.08));
    musicBox(bar(12) + 1.45, 'F#6', 0.09, 0.4);

    // The scream.
    const hit = bar(14);
    boom(hit, 0.95);
    crash(hit, 0.24, 2.8);
    timpani(hit, 'G2', 0.7);
    chord(hit, ['G2', 'D3', 'G3', 'Bb3', 'D4'], 1.0, brass, 0.085);
    chord(bar(15), ['Eb3', 'G3', 'Bb3', 'Eb4'], 1.15, brass, 0.06);
    chord(bar(16), ['D3', 'F#3', 'A3', 'D4'], 1.15, brass, 0.07);
    for (const [n, notes] of [[14, ['G4', 'D5']], [15, ['G4', 'Eb5']], [16, ['F#4', 'D5']]]) chord(bar(n), notes, 1.1, choir, 0.07);
    [2, 2.25, 2.5, 2.75].forEach((beat, i) => timpani(bar(16, beat), 'D2', 0.2 + i * 0.08));

    // The kids wake: the ostinato starts running.
    for (let n = 17; n < 19; n++) {
      each(CALL, bar(n), (t, note, dur) => strings(t, note, dur * 0.55, 0.06, { attack: 0.01, release: 0.1, pan: -0.25 }));
      for (let beat = 0; beat < 3; beat++) sleigh(bar(n, beat), 0.035, 0.35);
      pizz(bar(n), 'G2', 0.2);
    }

    const stab = (n, root = 'G2') => {
      boom(bar(n), 0.45);
      timpani(bar(n), root, 0.6);
      chord(bar(n), [root.replace('2', '3'), 'D4', 'G4'], 0.14, brass, 0.075);
      sleigh(bar(n), 0.1);
    };
    stab(19); // "Hide."

    // Creeping about: pizzicato and a soft shaker.
    const walk = ['G2', 'F2', 'E2', 'Eb2'];
    for (let n = 20; n < 24; n++) {
      each(CALL, bar(n), (t, note) => pizz(t, note, 0.1, 0.2));
      pizz(bar(n), walk[n - 20], 0.24, -0.15);
      pizz(bar(n, 2), 'D3', 0.1, -0.15);
      for (let beat = 0; beat < 3; beat++) sleigh(bar(n, beat + 0.5), 0.016, -0.4);
      if (n >= 22) strings(bar(n), 'D5', BAR / FPS, 0.012, { attack: 0.5, bright: 3000 });
    }

    // Under the bed: hold your breath.
    for (let n = 24; n < 27; n++) {
      strings(bar(n), ['G1', 'Ab1', 'G1'][n - 24], BAR / FPS, 0.1, { attack: 0.4, bright: 350 });
      heart(bar(n), 0.4 + (n - 24) * 0.12);
      heart(bar(n, 1.5), 0.3 + (n - 24) * 0.12);
      strings(bar(n), ['D5', 'Eb5', 'E5'][n - 24], BAR / FPS, 0.014, { attack: 0.8, bright: 4000, pan: 0.4 });
    }
    musicBox(bar(25, 1), 'Bb5', 0.06, -0.5);
    musicBox(bar(26, 2), 'G5', 0.06, 0.5);
    stab(27, 'F2'); // "Sneak."

    // Traps: cheeky.
    for (let n = 28; n < 30; n++) {
      each(n === 28 ? CALL : HIGH, bar(n), (t, note) => pizz(t, note, 0.15, -0.2));
      each(n === 28 ? CALL : HIGH, bar(n), (t, note) => musicBox(t, up(note, 1), 0.06, 0.3));
      for (let beat = 0; beat < 3; beat++) pizz(bar(n, beat), beat ? 'D3' : 'G2', 0.18, 0);
      sleigh(bar(n), 0.04);
    }

    // "...or be the Cougar": the brass take the tune.
    timpani(bar(30), 'G2', 0.7);
    boom(bar(30), 0.6);
    crash(bar(30), 0.14);
    for (let n = 30; n < 32; n++) each(n === 30 ? CALL : HIGH, bar(n), (t, note, dur) => {
      brass(t, up(note, -1), dur * 0.85, 0.13, -0.15);
      brass(t, up(note, -2), dur * 0.85, 0.1, 0.15);
    });
    for (let i = 0; i < 12; i++) timpani(bar(31, i / 4), 'D2', 0.08 + i * 0.035);

    // The hunt: everybody.
    const harmony = [
      ['G2', ['G3', 'Bb3', 'D4']], ['F2', ['F3', 'Bb3', 'D4']], ['E2', ['G3', 'Bb3', 'E4']], ['Eb2', ['G3', 'Bb3', 'Eb4']],
      ['G2', ['G3', 'Bb3', 'D4']], ['Bb1', ['F3', 'Bb3', 'D4']], ['C2', ['G3', 'C4', 'Eb4']], ['D2', ['F#3', 'A3', 'D4']],
      ['G2', ['G3', 'Bb3', 'D4']], ['D2', ['F#3', 'A3', 'D4']],
    ];
    for (let n = 32; n < 42; n++) {
      const [bass, notes] = harmony[n - 32];
      const i = n - 32;
      each(i % 4 < 2 ? CALL : HIGH, bar(n), (t, note, dur) => {
        strings(t, note, dur * 0.6, 0.05, { attack: 0.01, release: 0.08, pan: -0.35 });
        strings(t, up(note, 1), dur * 0.6, 0.028, { attack: 0.01, release: 0.08, pan: 0.35 });
      });
      strings(bar(n), bass, BAR / FPS, 0.09, { attack: 0.03, bright: 900 });
      chord(bar(n), notes, 1.15, strings, 0.026, 0.9);
      timpani(bar(n), bass.replace('1', '2'), 0.5);
      if (i % 2) timpani(bar(n, 2), 'D2', 0.28);
      for (let beat = 0; beat < 6; beat++) sleigh(bar(n, beat / 2), beat % 2 ? 0.022 : 0.04, 0.3);
      if (n >= 34) {
        each(MERRY[i % 2], bar(n), (t, note, dur) => brass(t, note, dur * 0.85, 0.075, 0.2));
        chord(bar(n), [notes[1].replace(/\d/, '4'), notes[2].replace(/\d/, '5')], 1.1, choir, 0.05);
        snare(bar(n, 1), 0.09);
        snare(bar(n, 2), 0.11);
      }
    }
    crash(bar(32), 0.16);
    crash(bar(35, 2), 0.14, 1.2); // the pounce
    crash(bar(39), 0.16, 1.4); // the fast cuts
    // Xylophone tumble through the scuffle.
    [37, 38].forEach((n) => RUN.forEach((note, i) => musicBox(bar(n, i * 0.375), up(note, n === 38 ? 1 : 0), 0.09, i / 8 - 0.4)));
    // Climb to the title, then cut everything for a beat.
    RUN.forEach((note, i) => {
      brass(bar(41, i * 0.25), note, 0.1, 0.07);
      brass(bar(41, i * 0.25), up(note, -1), 0.1, 0.07);
    });
    for (let i = 0; i < 16; i++) snare(bar(40, 1.5 + i * 0.25), 0.05 + i * 0.012);

    // Title.
    const title = bar(42);
    for (const [t, gain] of [[title + 0.3, 0.8], [title + 1.75, 1]]) {
      boom(t, gain);
      timpani(t, 'G2', 0.6 * gain);
    }
    crash(title + 1.75, 0.3, 3.2);
    sleigh(title + 1.75, 0.14);
    [1.12, 1.15, 1.18].forEach((at) => crash(title + at, 0.1, 0.25));
    chord(title + 1.75, ['G2', 'D3', 'G3', 'Bb3', 'D4', 'G4'], 2.6, brass, 0.06, 0.9);
    chord(title + 1.75, ['G4', 'Bb4', 'D5', 'G5'], 2.7, choir, 0.075, 0.9);
    chord(title + 1.75, ['G3', 'D4', 'Bb4', 'D5'], 2.8, strings, 0.035);
    tubular(title + 1.75, 'G4', 0.2);

    // Coming soon: the bells ring it out.
    each(CALL, bar(45), (t, note) => { tubular(t, note, 0.12, -0.2); musicBox(t, up(note, 1), 0.1, 0.2); });
    strings(bar(45), 'G2', 1.6, 0.06, { attack: 0.2, bright: 800 });
    // The wink, and a last pluck.
    musicBox(bar(46, 1), 'D6', 0.1, -0.2);
    musicBox(bar(46, 1.5), 'G6', 0.1, 0.2);
    pizz(59.35, 'G2', 0.34);
    timpani(59.35, 'G2', 0.35);
    sleigh(59.35, 0.08);
  }

  const samples = new Samples();
  await samples.load(ctx, '/audio/');
  effects(ctx, limiter, noise, await gameSounds(), samples);
  return wav(await ctx.startRendering());
}

async function gameSounds() {
  const shots = {};
  for (const clip of EDIT) {
    if (clip.type !== 'game' || shots[clip.id]) continue;
    shots[clip.id] = await (await fetch(`/trailer/cache/game/${clip.id}/sounds.json`)).json();
  }
  return shots;
}

/** Plays the game's own synthesiser at times of our choosing. */
function effects(ctx, out, noise, shots, samples) {
  let now = 0;
  const clock = {
    get currentTime() { return now; },
    createGain: () => ctx.createGain(),
    createOscillator: () => ctx.createOscillator(),
    createBufferSource: () => ctx.createBufferSource(),
    createBiquadFilter: () => ctx.createBiquadFilter(),
    createStereoPanner: () => ctx.createStereoPanner(),
  };
  /** A separate fader for each clip, so a long effect stops at its cut. */
  const player = (level, start, end) => {
    const fader = ctx.createGain();
    fader.gain.setValueAtTime(level, Math.max(0, start));
    fader.gain.setValueAtTime(level, end);
    fader.gain.linearRampToValueAtTime(0, end + 0.12);
    fader.connect(out);
    const audio = new Audio();
    Object.assign(audio, { ctx: clock, master: fader, noise, samples });
    return (at, play) => { now = at; play(audio); };
  };

  for (const clip of EDIT) {
    if (clip.type !== 'game') continue;
    const start = clip.at / FPS;
    const play = player(0.75, start, (clip.at + clip.len) / FPS);
    for (const event of shots[clip.id]) {
      const at = (event.frame - clip.from) / FPS;
      if (at < 0 || at >= clip.len / FPS) continue;
      play(start + at, (audio) => (event.kind === 'maul' ? audio.maul() : audio.noiseEvent(event.kind, event.volume, 0)));
    }
  }
  // Wind on the roof.
  for (const [start, end] of [[0, 7.5], [10, 13.75], [17.5, 21.25], [58.75, 60]]) {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.setValueAtTime(260, start);
    low.frequency.linearRampToValueAtTime(520, (start + end) / 2);
    low.frequency.linearRampToValueAtTime(240, end);
    const fader = ctx.createGain();
    fader.gain.setValueAtTime(0, start);
    fader.gain.linearRampToValueAtTime(0.09, start + 0.6);
    fader.gain.setValueAtTime(0.09, end - 0.4);
    fader.gain.linearRampToValueAtTime(0, end);
    src.connect(low).connect(fader).connect(out);
    src.start(start);
    src.stop(end);
  }
  const scene = player(1, 0, 60);
  scene(17.8, (a) => a.scream(1.25, 0));
  // Down the flue, the covers off, and feet on the floor.
  scene(21.27, (a) => a.noiseEvent('pounce', 0.8, 0.1));
  scene(21.61, (a) => a.noiseEvent('cougarStep', 1, 0));
  scene(21.7, (a) => a.noiseEvent('scratch', 0.8, 0));
  scene(22.4, (a) => a.noiseEvent('gasp', 0.8, -0.3));
  scene(22.48, (a) => a.noiseEvent('search', 0.8, 0));
  scene(22.6, (a) => a.noiseEvent('gasp', 0.6, 0.3));
  scene(23.63, (a) => a.noiseEvent('cougarStep', 0.9, 0));
  scene(51.95, (a) => a.jingle());
  // Claws across the title, then the cougar comes through the O.
  for (const at of [53.62, 53.66, 53.7]) scene(at, (a) => a.noiseEvent('scratch', 1, 0.3));
  // Three claws through a very large letter: a swish in, then a falling rip for each.
  const rip = (at, length, from, to, level, pan) => {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 1.4;
    band.frequency.setValueAtTime(from, at);
    band.frequency.exponentialRampToValueAtTime(to, at + length);
    const fader = ctx.createGain();
    fader.gain.setValueAtTime(0.0001, at);
    fader.gain.exponentialRampToValueAtTime(level, at + length * 0.18);
    fader.gain.exponentialRampToValueAtTime(0.0001, at + length);
    const side = ctx.createStereoPanner();
    side.pan.value = pan;
    src.connect(band).connect(fader).connect(side).connect(out);
    src.start(at);
    src.stop(at + length);
  };
  rip(53.5, 0.16, 700, 4200, 0.7, 0.5);
  [0, 0.045, 0.09].forEach((d, i) => rip(53.62 + d, 0.26, 5200 - i * 700, 620, 1.7, 0.35 - i * 0.2));
  scene(54.25, (a) => a.noiseEvent('pounce', 1, -0.2));
  scene(54.27, (a) => a.scream(0.9, -0.2));
  // Feature cards land with a thump and leave with a scratch.
  for (const clip of EDIT.filter((c) => ['first', 'hunt', 'maps', 'play'].includes(c.id))) {
    scene(clip.at / FPS + 0.02, (a) => a.noiseEvent('pounce', 0.9, -0.3));
    scene((clip.at + clip.len - 9) / FPS, (a) => a.noiseEvent('scratch', 0.7, 0.3));
  }
  scene(58.45, (a) => a.noiseEvent('yowl', 0.8, 0));
  scene(58.9, (a) => a.noiseEvent('jingle', 0.5, 0.2));
}

/** A dark, wide room for the orchestra. */
function impulse(ctx, seconds) {
  const length = Math.round(seconds * RATE);
  const buffer = ctx.createBuffer(2, length, RATE);
  let seed = 99;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    let last = 0;
    for (let i = 0; i < length; i++) {
      last += (random() - last) * 0.45;
      data[i] = last * (1 - i / length) ** 3.2 * Math.min(1, i / (RATE * 0.012)) * 0.6;
    }
  }
  return buffer;
}

function wav(buffer) {
  const frames = buffer.length;
  const out = new DataView(new ArrayBuffer(44 + frames * 4));
  const text = (at, value) => [...value].forEach((c, i) => out.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  out.setUint32(4, 36 + frames * 4, true);
  text(8, 'WAVEfmt ');
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, 2, true);
  out.setUint32(24, RATE, true);
  out.setUint32(28, RATE * 4, true);
  out.setUint16(32, 4, true);
  out.setUint16(34, 16, true);
  text(36, 'data');
  out.setUint32(40, frames * 4, true);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  for (let i = 0; i < frames; i++) {
    out.setInt16(44 + i * 4, Math.max(-1, Math.min(1, left[i])) * 32767, true);
    out.setInt16(46 + i * 4, Math.max(-1, Math.min(1, right[i])) * 32767, true);
  }
  return out.buffer;
}
