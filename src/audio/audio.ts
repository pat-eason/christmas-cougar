/**
 * Game audio. Recorded effects, voice and music play when they are there; every
 * effect can also be synthesised on the fly with Web Audio.
 */
import type { NoiseKind } from '../sim/types';
import { Samples } from './samples';

/** How loud each recorded effect sits, where 1 is the file as made. */
const LEVELS: Record<string, number> = {
  step: 0.45, cougarStep: 0.7, breath: 0.35, pant: 0.6, switch: 0.6, search: 0.6, heartbeat: 0.8, wind: 0.12,
  menuSelect: 0.42, menuBack: 0.42, menuStart: 0.75,
};
const MUSIC_LEVELS: Record<string, number> = { menu: 0.45, hunt: 0.22 };

interface Tone {
  type?: OscillatorType;
  from: number;
  to?: number;
  dur: number;
  gain?: number;
  delay?: number;
  vibrato?: number;
}

interface Hiss {
  freq: number;
  to?: number;
  q?: number;
  dur: number;
  gain?: number;
  delay?: number;
  type?: BiquadFilterType;
  attack?: number;
}

export class Audio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private noise!: AudioBuffer;
  private volume = 0.7;
  private samples = new Samples();
  private wanted: string | null = null;
  private playing: { name: string; source: AudioBufferSourceNode; fader: GainNode } | null = null;
  private speaking: AudioBufferSourceNode | null = null;
  private next: string | null = null;

  /** Browsers only allow audio after the player has interacted. */
  unlock(): void {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
      this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      void this.samples.load(this.ctx).then(() => {
        this.ready = true;
        this.wind();
        this.startMusic();
      });
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setVolume(v: number): void {
    this.volume = v;
    if (this.ctx) this.master.gain.value = v;
  }

  private out(gain: number, pan: number, t0: number, dur: number, attack = 0.005): GainNode {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    g.connect(p).connect(this.master);
    return g;
  }

  private tone(t: Tone, vol: number, pan: number): void {
    const ctx = this.ctx!;
    const t0 = ctx.currentTime + (t.delay ?? 0);
    const osc = ctx.createOscillator();
    osc.type = t.type ?? 'sine';
    osc.frequency.setValueAtTime(t.from, t0);
    osc.frequency.exponentialRampToValueAtTime(t.to ?? t.from, t0 + t.dur);
    if (t.vibrato) {
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = 9;
      depth.gain.value = t.vibrato;
      lfo.connect(depth).connect(osc.frequency);
      lfo.start(t0);
      lfo.stop(t0 + t.dur);
    }
    osc.connect(this.out((t.gain ?? 0.3) * vol, pan, t0, t.dur));
    osc.start(t0);
    osc.stop(t0 + t.dur + 0.02);
  }

  private hiss(h: Hiss, vol: number, pan: number): void {
    const ctx = this.ctx!;
    const t0 = ctx.currentTime + (h.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = h.type ?? 'bandpass';
    filter.frequency.setValueAtTime(h.freq, t0);
    filter.frequency.exponentialRampToValueAtTime(h.to ?? h.freq, t0 + h.dur);
    filter.Q.value = h.q ?? 1;
    src.connect(filter).connect(this.out((h.gain ?? 0.3) * vol, pan, t0, h.dur, h.attack));
    src.start(t0, Math.random());
    src.stop(t0 + h.dur + 0.02);
  }

  /** Plays a recorded effect. False when there is none, so the caller can synthesise. */
  private play(name: string, vol: number, pan: number, jitter = 0.05): boolean {
    const buffer = this.samples.effect(name);
    if (!buffer) return false;
    const ctx = this.ctx!;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = 1 + (Math.random() * 2 - 1) * jitter;
    const gain = ctx.createGain();
    gain.gain.value = vol * (LEVELS[name] ?? 1);
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan;
    source.connect(gain).connect(panner).connect(this.master);
    source.start(ctx.currentTime);
    return true;
  }

  /**
   * Says a line. One voice speaks at a time; the latest line to arrive waits its
   * turn and older ones that never started are dropped.
   */
  say(name: string): void {
    const buffer = this.ctx && this.samples.line(name);
    if (!buffer) return;
    if (this.speaking) {
      this.next = name;
      return;
    }
    const source = this.ctx!.createBufferSource();
    source.buffer = buffer;
    source.connect(this.master);
    source.onended = () => {
      this.speaking = null;
      const waiting = this.next;
      this.next = null;
      if (waiting) this.say(waiting);
      else this.duck(1);
    };
    this.speaking = source;
    this.duck(0.4);
    source.start();
  }

  /** Stops whatever is being said, when the scene changes under it. */
  hush(): void {
    this.next = null;
    this.speaking?.stop();
  }

  /** Crossfades to a looping track, or to silence. */
  music(name: string | null): void {
    this.wanted = name;
    this.startMusic();
  }

  private startMusic(): void {
    const ctx = this.ctx;
    if (!ctx || this.playing?.name === this.wanted) return;
    const buffer = this.wanted ? this.samples.track(this.wanted) : undefined;
    if (this.playing) {
      const { source, fader } = this.playing;
      fader.gain.setTargetAtTime(0, ctx.currentTime, 0.3);
      source.stop(ctx.currentTime + 1.5);
      this.playing = null;
    }
    if (!buffer || !this.wanted) return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const fader = ctx.createGain();
    fader.gain.setValueAtTime(0, ctx.currentTime);
    fader.gain.setTargetAtTime(MUSIC_LEVELS[this.wanted] ?? 0.3, ctx.currentTime, 0.5);
    source.connect(fader).connect(this.master);
    source.start();
    this.playing = { name: this.wanted, source, fader };
  }

  private duck(amount: number): void {
    if (!this.ctx || !this.playing) return;
    const level = (MUSIC_LEVELS[this.playing.name] ?? 0.3) * amount;
    this.playing.fader.gain.setTargetAtTime(level, this.ctx.currentTime, 0.12);
  }

  private wind(): void {
    const ctx = this.ctx!;
    const recorded = this.samples.effect('wind');
    if (recorded) {
      const loop = ctx.createBufferSource();
      loop.buffer = recorded;
      loop.loop = true;
      const level = ctx.createGain();
      level.gain.value = LEVELS.wind;
      loop.connect(level).connect(this.master);
      loop.start();
      return;
    }
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 280;
    const lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    lfo.frequency.value = 0.09;
    depth.gain.value = 120;
    lfo.connect(depth).connect(filter.frequency);
    const g = ctx.createGain();
    g.gain.value = 0.045;
    src.connect(filter).connect(g).connect(this.master);
    src.start();
    lfo.start();
  }

  noiseEvent(kind: NoiseKind, vol: number, pan: number): void {
    if (!this.ctx || vol <= 0.01) return;
    if (kind === 'growl') return this.scream(vol, pan);
    if (this.play(kind, vol, pan)) return;
    const T = (t: Tone) => this.tone(t, vol, pan);
    const H = (h: Hiss) => this.hiss(h, vol, pan);
    switch (kind) {
      case 'step': H({ freq: 420, dur: 0.09, gain: 0.5, type: 'lowpass' }); break;
      case 'cougarStep': H({ freq: 190, dur: 0.14, gain: 0.9, type: 'lowpass' }); break;
      case 'door': T({ type: 'sawtooth', from: 180, to: 120, dur: 0.35, gain: 0.08, vibrato: 30 }); H({ freq: 240, dur: 0.12, gain: 0.6, delay: 0.3, type: 'lowpass' }); break;
      case 'switch': H({ freq: 2600, dur: 0.04, gain: 0.4, q: 4 }); break;
      case 'search': H({ freq: 900, to: 400, dur: 0.22, gain: 0.3 }); break;
      case 'breath': H({ freq: 700, dur: 0.6, gain: 0.12, attack: 0.25 }); break;
      case 'pant': H({ freq: 1100, to: 700, dur: 0.32, gain: 0.45, attack: 0.08 }); break;
      case 'gasp': H({ freq: 700, to: 2200, dur: 0.45, gain: 0.8, attack: 0.12 }); break;
      case 'unlock': [0, 0.3, 0.55].forEach((delay) => H({ freq: 1800, dur: 0.07, gain: 0.5, q: 6, delay })); break;
      case 'garage': T({ type: 'sawtooth', from: 58, to: 62, dur: 0.8, gain: 0.25 }); H({ freq: 300, dur: 0.7, gain: 0.5 }); break;
      case 'elevator': T({ from: 988, dur: 0.9, gain: 0.35 }); T({ from: 784, dur: 1.2, gain: 0.35, delay: 0.3 }); break;
      case 'cuckoo': T({ type: 'triangle', from: 740, dur: 0.22, gain: 0.5 }); T({ type: 'triangle', from: 587, dur: 0.4, gain: 0.5, delay: 0.26 }); break;
      case 'jingle': for (let i = 0; i < 9; i++) T({ from: 2000 + Math.random() * 1600, dur: 0.25, gain: 0.14, delay: i * 0.06 }); break;
      case 'yowl': T({ type: 'sawtooth', from: 900, to: 260, dur: 0.9, gain: 0.3, vibrato: 90 }); break;
      case 'slip': T({ from: 300, to: 1500, dur: 0.5, gain: 0.35 }); H({ freq: 2000, dur: 0.5, gain: 0.4, delay: 0.3 }); break;
      case 'decoy': for (let i = 0; i < 4; i++) T({ type: 'square', from: 660 + (i % 2) * 220, dur: 0.1, gain: 0.16, delay: i * 0.13 }); break;
      case 'scratch': H({ freq: 1600, to: 500, dur: 0.3, gain: 0.6, q: 3 }); break;
      case 'pounce': T({ type: 'sawtooth', from: 160, to: 380, dur: 0.35, gain: 0.3, vibrato: 40 }); H({ freq: 500, to: 1500, dur: 0.3, gain: 0.5 }); break;
      case 'vent': [0, 0.14, 0.33].forEach((delay) => { H({ freq: 260, dur: 0.16, gain: 0.8, delay, type: 'lowpass' }); T({ from: 130, to: 90, dur: 0.18, gain: 0.25, delay }); }); break;
    }
  }

  scream(vol = 1, pan = 0): void {
    if (!this.ctx || this.play('roar', vol, pan)) return;
    this.tone({ type: 'sawtooth', from: 700, to: 1340, dur: 0.35, gain: 0.25, vibrato: 60 }, vol, pan);
    this.tone({ type: 'sawtooth', from: 1330, to: 930, dur: 1.2, gain: 0.3, delay: 0.32, vibrato: 110 }, vol, pan);
    this.tone({ type: 'square', from: 2660, to: 1860, dur: 1.2, gain: 0.05, delay: 0.32, vibrato: 30 }, vol, pan);
    this.hiss({ freq: 3200, to: 1900, dur: 1.5, gain: 0.35, attack: 0.2 }, vol, pan);
  }

  /** The scuffle: slide whistles, boings, thumps and jingles. */
  maul(): void {
    if (!this.ctx || this.play('maul', 1, 0, 0)) return;
    for (let i = 0; i < 12; i++) {
      const delay = 0.2 + i * 0.38;
      this.hiss({ freq: 160 + Math.random() * 200, dur: 0.16, gain: 0.8, delay, type: 'lowpass' }, 1, 0);
      if (i % 3 === 0) this.tone({ from: 180, to: 700, dur: 0.3, gain: 0.3, delay, vibrato: 80 }, 1, -0.3);
      if (i % 3 === 1) this.tone({ type: 'sawtooth', from: 700, to: 300, dur: 0.35, gain: 0.18, delay, vibrato: 60 }, 1, 0.3);
      if (i % 3 === 2) this.tone({ from: 1500, to: 500, dur: 0.3, gain: 0.25, delay }, 1, 0);
    }
    for (let i = 0; i < 6; i++) this.tone({ from: 2400 + i * 180, dur: 0.3, gain: 0.12, delay: 4.7 + i * 0.07 }, 1, 0);
  }

  heartbeat(vol: number): void {
    if (!this.ctx || this.play('heartbeat', vol, 0, 0)) return;
    this.tone({ from: 70, to: 40, dur: 0.14, gain: 0.55 }, vol, 0);
    this.tone({ from: 60, to: 36, dur: 0.16, gain: 0.4, delay: 0.19 }, vol, 0);
  }

  jingle(): void {
    if (!this.ctx || this.play('win', 1, 0, 0)) return;
    [523, 659, 784, 1047].forEach((f, i) => this.tone({ type: 'triangle', from: f, dur: 0.45, gain: 0.25, delay: i * 0.13 }, 1, 0));
  }

  /** The menus: moving along, changing a value, going in, coming back, and the title's big one. */
  menu(kind: 'move' | 'change' | 'select' | 'back' | 'start'): void {
    if (!this.ctx || this.play(`menu${kind[0].toUpperCase()}${kind.slice(1)}`, 1, 0, 0)) return;
    const T = (t: Tone) => this.tone(t, 1, 0);
    const H = (h: Hiss) => this.hiss(h, 1, 0);
    // Everything is a wooden toy or a small bell.
    const knock = (freq: number, gain: number, delay = 0) => { T({ type: 'triangle', from: freq, to: freq * 0.72, dur: 0.06, gain, delay }); H({ freq: 2600, dur: 0.02, gain: gain * 0.7, q: 2, delay }); };
    const bell = (freq: number, gain: number, delay = 0) => { T({ from: freq, dur: 0.38, gain, delay }); T({ from: freq * 2.76, dur: 0.16, gain: gain * 0.35, delay }); };
    if (kind === 'move') knock(720, 0.16);
    else if (kind === 'change') { knock(900, 0.12); bell(1568, 0.05, 0.02); }
    else if (kind === 'select') { knock(560, 0.18); bell(1047, 0.14, 0.02); bell(1568, 0.16, 0.09); }
    else if (kind === 'back') { knock(480, 0.18); bell(784, 0.12, 0.02); bell(523, 0.13, 0.1); }
    else {
      [0, 0.05, 0.1].forEach((delay) => H({ freq: 2400, to: 700, dur: 0.2, gain: 0.55, q: 2.5, delay }));
      [523, 659, 784, 1047, 1319].forEach((f, n) => bell(f, 0.16, 0.18 + n * 0.055));
    }
  }

  /** Letters rattling out on a teleprinter. Booked ahead, so a busy computer cannot make it stutter. */
  teletype(bursts: { at: number; letters: number }[], gap: number): void {
    if (!this.ctx) return;
    for (const { at, letters } of bursts) {
      for (let i = 0; i < letters; i += 2) this.hiss({ freq: 2900 + (i % 3) * 260, dur: 0.018, gain: 0.1, q: 5, delay: at + i * gap }, 1, 0);
    }
  }

  /** True once the recordings have arrived. */
  ready = false;

  /** For the storybook. */
  pageTurn(): void {
    if (!this.ctx || this.play('page', 1, 0)) return;
    this.hiss({ freq: 900, to: 3400, dur: 0.42, gain: 0.26, attack: 0.16, q: 0.7 }, 1, -0.2);
    this.hiss({ freq: 420, dur: 0.12, gain: 0.5, delay: 0.42, type: 'lowpass' }, 1, 0.2);
  }

  rip(): void {
    if (!this.ctx || this.play('rip', 1, 0)) return;
    for (let i = 0; i < 9; i++) this.hiss({ freq: 1500 + i * 230, to: 3800, dur: 0.07, gain: 0.6, q: 1.4, delay: i * 0.024 }, 1, 0);
  }

  /** A card standing up off the page. */
  pop(pan = 0): void {
    if (!this.ctx || this.play('pop', 1, pan)) return;
    this.tone({ type: 'triangle', from: 260, to: 620, dur: 0.1, gain: 0.22 }, 1, pan);
    this.hiss({ freq: 1500, dur: 0.05, gain: 0.25 }, 1, pan);
  }
}
