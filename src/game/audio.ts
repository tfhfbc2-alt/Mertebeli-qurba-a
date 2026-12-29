import type { ZoneId } from './types';

const ALL_ZONES: ZoneId[] = ['hub', 'chapter1', 'chapter2', 'chapter3', 'chapter4'];
const MUSIC_MASTER_VOLUME = 0.22;
const MUSIC_TICK_MS = 420;

// Biome note patterns (Hz, null = rest)
const HUB_MELODY: Array<number | null> = [
  329.63, null, 392.0, 440.0, 523.25, null, 440.0, null,
  392.0, null, 329.63, 293.66, 261.63, null, 392.0, null,
];
const HUB_BASS: Array<number | null> = [
  130.81, null, null, null, 196.0, null, null, null,
  164.81, null, null, null, 146.83, null, null, null,
];

const CH1_MARIMBA: Array<number | null> = [
  392.0, 493.88, 587.33, null, 659.25, 587.33, 493.88, 440.0,
  392.0, 587.33, 783.99, null, 659.25, 587.33, 440.0, null,
];
const CH1_BASS: Array<number | null> = [
  196.0, null, 293.66, null, 196.0, null, 246.94, null,
  196.0, null, 293.66, null, 220.0, null, 196.0, null,
];

const CH2_HARP: Array<number | null> = [
  293.66, 369.99, 440.0, 554.37, 659.25, 554.37, 440.0, null,
  392.0, 493.88, 587.33, 739.99, 880.0, 739.99, 587.33, null,
];

const CH3_CHIMES: Array<number | null> = [
  659.25, null, 987.77, null, 1318.51, null, null, 1174.66,
  783.99, null, null, 987.77, 1479.98, null, 1318.51, null,
];

const CH4_BASS: Array<number | null> = [
  73.42, null, 73.42, 77.78, 73.42, null, 87.31, null,
  73.42, null, 73.42, 110.0, 87.31, null, 77.78, null,
];

export class GameAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windNode: AudioBufferSourceNode | null = null;
  private musicMasterGain: GainNode | null = null;
  private zoneBuses: Record<ZoneId, GainNode> | null = null;
  private musicTimer: number | null = null;
  private currentZone: ZoneId = 'hub';
  private stepIndex = 0;
  private birdChirpCountdown = 7;
  private _muted = false;
  private _paused = false;
  private started = false;

  get muted(): boolean {
    return this._muted;
  }

  unlock(): void {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this._muted ? 0 : 0.42;
      this.masterGain.connect(this.ctx.destination);
      this.startAmbientWind();
      this.initBiomeMusic();
      this.started = true;
    } catch {
      // AudioContext unavailable in restricted environments
    }
  }

  setMuted(muted: boolean): void {
    this._muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, this.ctx.currentTime, 0.05);
    }
  }

  toggleMute(): boolean {
    this.setMuted(!this._muted);
    return this._muted;
  }

  setPaused(paused: boolean): void {
    this._paused = paused;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.windGain) {
      this.windGain.gain.setTargetAtTime(paused ? 0 : 0.045, now, 0.12);
    }
    if (this.musicMasterGain) {
      this.musicMasterGain.gain.setTargetAtTime(paused ? 0 : MUSIC_MASTER_VOLUME, now, 0.18);
    }
  }

  setZone(zone: ZoneId): void {
    this.currentZone = zone;
    if (!this.ctx || !this.zoneBuses) return;
    const now = this.ctx.currentTime;
    for (const z of ALL_ZONES) {
      const target = z === zone ? 1.0 : 0.0001;
      this.zoneBuses[z].gain.setTargetAtTime(target, now, 0.85);
    }
  }

  private initBiomeMusic(): void {
    if (!this.ctx || !this.masterGain) return;
    const musicMaster = this.ctx.createGain();
    musicMaster.gain.value = this._paused ? 0 : MUSIC_MASTER_VOLUME;
    musicMaster.connect(this.masterGain);
    this.musicMasterGain = musicMaster;

    const buses = {} as Record<ZoneId, GainNode>;
    for (const z of ALL_ZONES) {
      const bus = this.ctx.createGain();
      bus.gain.value = z === this.currentZone ? 1.0 : 0.0001;
      bus.connect(musicMaster);
      buses[z] = bus;
    }
    this.zoneBuses = buses;

    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
    }
    this.musicTimer = window.setInterval(() => {
      this.tickBiomeMusic();
    }, MUSIC_TICK_MS);
  }

  private tickBiomeMusic(): void {
    if (!this.ctx || !this.zoneBuses || this._muted || this._paused || this.ctx.state !== 'running') {
      return;
    }
    const bus = this.zoneBuses[this.currentZone];
    if (!bus) return;

    const step = this.stepIndex % 16;
    this.stepIndex = (this.stepIndex + 1) % 1024;
    const t = this.ctx.currentTime + 0.025;

    switch (this.currentZone) {
      case 'hub':
        this.scheduleHubStep(bus, t, step);
        break;
      case 'chapter1':
        this.scheduleChapter1Step(bus, t, step);
        break;
      case 'chapter2':
        this.scheduleChapter2Step(bus, t, step);
        break;
      case 'chapter3':
        this.scheduleChapter3Step(bus, t, step);
        break;
      case 'chapter4':
        this.scheduleChapter4Step(bus, t, step);
        break;
    }
  }

  private scheduleHubStep(bus: GainNode, t: number, step: number): void {
    if (!this.ctx) return;
    const melodyFreq = HUB_MELODY[step];
    if (melodyFreq) {
      const oscSine = this.ctx.createOscillator();
      const oscTri = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      oscSine.type = 'sine';
      oscTri.type = 'triangle';
      oscSine.frequency.setValueAtTime(melodyFreq, t);
      oscTri.frequency.setValueAtTime(melodyFreq * 2, t);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1650, t);

      const triGain = this.ctx.createGain();
      triGain.gain.value = 0.22;

      gain.gain.setValueAtTime(0.0008, t);
      gain.gain.linearRampToValueAtTime(0.18, t + 0.065);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.88);

      oscSine.connect(filter);
      oscTri.connect(triGain).connect(filter);
      filter.connect(gain).connect(bus);

      oscSine.start(t);
      oscTri.start(t);
      oscSine.stop(t + 0.92);
      oscTri.stop(t + 0.92);
    }

    const bassFreq = HUB_BASS[step];
    if (bassFreq) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(bassFreq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.13, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.65);
      osc.connect(gain).connect(bus);
      osc.start(t);
      osc.stop(t + 0.68);
    }

    this.maybeScheduleForestBirdChirp(bus, t);
  }

  private scheduleChapter1Step(bus: GainNode, t: number, step: number): void {
    if (!this.ctx) return;
    const freq = CH1_MARIMBA[step];
    if (freq) {
      const osc = this.ctx.createOscillator();
      const overtone = this.ctx.createOscillator();
      const overtoneGain = this.ctx.createGain();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      overtone.type = 'triangle';
      overtone.frequency.setValueAtTime(freq * 4, t);
      overtoneGain.gain.setValueAtTime(0.09, t);
      overtoneGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.08);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.21, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.28);

      osc.connect(gain);
      overtone.connect(overtoneGain).connect(gain);
      gain.connect(bus);

      osc.start(t);
      overtone.start(t);
      osc.stop(t + 0.31);
      overtone.stop(t + 0.11);
    }

    const bass = CH1_BASS[step];
    if (bass) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(bass, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.24);
      osc.connect(gain).connect(bus);
      osc.start(t);
      osc.stop(t + 0.27);
    }

    this.maybeScheduleForestBirdChirp(bus, t);
  }

  private maybeScheduleForestBirdChirp(bus: GainNode, t: number): void {
    this.birdChirpCountdown -= 1;
    if (this.birdChirpCountdown > 0) return;
    // Gently chirp every 7–10 steps (~3–4.2 seconds)
    this.birdChirpCountdown = 7 + Math.floor(Math.random() * 4);
    this.scheduleForestBirdChirp(bus, t + 0.04 + Math.random() * 0.14);
  }

  private scheduleForestBirdChirp(bus: GainNode, t: number): void {
    if (!this.ctx) return;
    const baseFreq = 2250 + Math.random() * 820;
    const syllables = Math.random() < 0.55 ? 2 : 1;

    for (let i = 0; i < syllables; i++) {
      const start = t + i * 0.095;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';

      const pitchScale = i === 0 ? 1 : 1.08 + Math.random() * 0.08;
      const f0 = baseFreq * pitchScale;
      const fPeak = f0 * (1.18 + Math.random() * 0.12);
      const fEnd = f0 * (i === 0 ? 1.05 : 0.96);

      osc.frequency.setValueAtTime(f0, start);
      osc.frequency.exponentialRampToValueAtTime(fPeak, start + 0.042);
      osc.frequency.exponentialRampToValueAtTime(fEnd, start + 0.088);

      gain.gain.setValueAtTime(0.0005, start);
      gain.gain.linearRampToValueAtTime(0.032, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0005, start + 0.092);

      osc.connect(gain).connect(bus);
      osc.start(start);
      osc.stop(start + 0.098);
    }
  }

  private scheduleChapter2Step(bus: GainNode, t: number, step: number): void {
    if (!this.ctx) return;
    const freq = CH2_HARP[step];
    if (!freq) return;

    const oscTri = this.ctx.createOscillator();
    const oscSine = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    oscTri.type = 'triangle';
    oscSine.type = 'sine';
    oscTri.frequency.setValueAtTime(freq, t);
    oscSine.frequency.setValueAtTime(freq * 1.003, t);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(3200, t);
    filter.frequency.exponentialRampToValueAtTime(1200, t + 0.85);

    gain.gain.setValueAtTime(0.0008, t);
    gain.gain.linearRampToValueAtTime(0.16, t + 0.016);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + 1.05);

    oscTri.connect(filter);
    oscSine.connect(filter);
    filter.connect(gain).connect(bus);

    oscTri.start(t);
    oscSine.start(t);
    oscTri.stop(t + 1.1);
    oscSine.stop(t + 1.1);
  }

  private scheduleChapter3Step(bus: GainNode, t: number, step: number): void {
    if (!this.ctx) return;
    const freq = CH3_CHIMES[step];
    if (!freq) return;

    const fundamental = this.ctx.createOscillator();
    const harmonic = this.ctx.createOscillator();
    const harmonicGain = this.ctx.createGain();
    const gain = this.ctx.createGain();

    fundamental.type = 'sine';
    fundamental.frequency.setValueAtTime(freq, t);
    harmonic.type = 'sine';
    harmonic.frequency.setValueAtTime(freq * 2.004, t);

    harmonicGain.gain.setValueAtTime(0.28, t);
    harmonicGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.72);

    gain.gain.setValueAtTime(0.0008, t);
    gain.gain.linearRampToValueAtTime(0.125, t + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + 1.35);

    fundamental.connect(gain);
    harmonic.connect(harmonicGain).connect(gain);
    gain.connect(bus);

    fundamental.start(t);
    harmonic.start(t);
    fundamental.stop(t + 1.4);
    harmonic.stop(t + 0.76);
  }

  private scheduleChapter4Step(bus: GainNode, t: number, step: number): void {
    if (!this.ctx) return;
    const bassFreq = CH4_BASS[step];
    if (bassFreq) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(bassFreq, t);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(280, t);
      filter.Q.value = 2.4;

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.26, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.52);

      osc.connect(filter).connect(gain).connect(bus);
      osc.start(t);
      osc.stop(t + 0.55);
    }

    // Resonant soft tribal drum beat on strong beats
    if (step % 4 === 0 || step === 10 || step === 14) {
      const isStrong = step % 4 === 0;
      const drum = this.ctx.createOscillator();
      const drumGain = this.ctx.createGain();
      drum.type = 'sine';
      drum.frequency.setValueAtTime(isStrong ? 112 : 148, t);
      drum.frequency.exponentialRampToValueAtTime(isStrong ? 42 : 66, t + 0.16);
      drumGain.gain.setValueAtTime(isStrong ? 0.24 : 0.13, t);
      drumGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.2);
      drum.connect(drumGain).connect(bus);
      drum.start(t);
      drum.stop(t + 0.22);
    }
  }

  private startAmbientWind(): void {
    if (!this.ctx || !this.masterGain) return;
    const sampleRate = this.ctx.sampleRate;
    const len = sampleRate * 3;
    const buffer = this.ctx.createBuffer(1, len, sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.025 * white) / 1.025;
      data[i] = lastOut * 3;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 340;
    filter.Q.value = 1.4;

    const gain = this.ctx.createGain();
    gain.gain.value = this._paused ? 0 : 0.045;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start();
    this.windNode = src;
    this.windGain = gain;
  }

  private pitchJitter(): number {
    return 0.93 + Math.random() * 0.14;
  }

  playJump(): void {
    if (!this.ctx || !this.masterGain || this._muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    const j = this.pitchJitter();
    osc.frequency.setValueAtTime(195 * j, t);
    osc.frequency.exponentialRampToValueAtTime(420 * j, t + 0.14);
    gain.gain.setValueAtTime(0.24, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc.connect(gain).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.19);
  }

  playBounce(): void {
    if (!this.ctx || !this.masterGain || this._muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, t);
    osc.frequency.exponentialRampToValueAtTime(590, t + 0.24);
    gain.gain.setValueAtTime(0.32, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    osc.connect(gain).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.29);
  }

  playLand(heavy = false): void {
    if (!this.ctx || !this.masterGain || this._muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(heavy ? 120 : 145, t);
    osc.frequency.exponentialRampToValueAtTime(48, t + (heavy ? 0.16 : 0.09));
    gain.gain.setValueAtTime(heavy ? 0.34 : 0.16, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + (heavy ? 0.18 : 0.1));
    osc.connect(gain).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.2);
  }

  playSquash(): void {
    if (!this.ctx || !this.masterGain || this._muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, t);
    osc.frequency.exponentialRampToValueAtTime(95, t + 0.11);
    gain.gain.setValueAtTime(0.18, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc.connect(gain).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.13);
  }

  playTongue(): void {
    if (!this.ctx || !this.masterGain || this._muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400, t);
    const j = this.pitchJitter();
    osc.frequency.setValueAtTime(320 * j, t);
    osc.frequency.exponentialRampToValueAtTime(680 * j, t + 0.055);
    osc.frequency.exponentialRampToValueAtTime(240 * j, t + 0.14);
    gain.gain.setValueAtTime(0.16, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    osc.connect(filter).connect(gain).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.16);
  }

  playBugCollect(): void {
    if (!this.ctx || !this.masterGain || this._muted) return;
    const t = this.ctx.currentTime;
    [587.33, 783.99, 1046.5].forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + idx * 0.055);
      gain.gain.setValueAtTime(0.18, t + idx * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.055 + 0.22);
      osc.connect(gain).connect(this.masterGain);
      osc.start(t + idx * 0.055);
      osc.stop(t + idx * 0.055 + 0.24);
    });
  }

  playLanternLit(isFinal = false): void {
    if (!this.ctx || !this.masterGain || this._muted) return;
    const t = this.ctx.currentTime;
    const notes = isFinal
      ? [392, 493.88, 587.33, 783.99, 987.77]
      : [329.63, 440, 554.37, 659.25];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const startAt = t + idx * 0.09;
      osc.frequency.setValueAtTime(freq, startAt);
      gain.gain.setValueAtTime(0.2, startAt);
      gain.gain.exponentialRampToValueAtTime(0.001, startAt + (isFinal ? 0.9 : 0.55));
      osc.connect(gain).connect(this.masterGain);
      osc.start(startAt);
      osc.stop(startAt + (isFinal ? 0.95 : 0.6));
    });
  }

  playEnemyHit(): void {
    if (!this.ctx || !this.masterGain || this._muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(85, t + 0.14);
    gain.gain.setValueAtTime(0.16, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(gain).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.17);
  }

  playHurt(): void {
    if (!this.ctx || !this.masterGain || this._muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(240, t);
    osc.frequency.linearRampToValueAtTime(92, t + 0.28);
    gain.gain.setValueAtTime(0.22, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    osc.connect(gain).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.32);
  }

  playSwitchOrCrystal(): void {
    if (!this.ctx || !this.masterGain || this._muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, t);
    osc.frequency.exponentialRampToValueAtTime(990, t + 0.16);
    gain.gain.setValueAtTime(0.2, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    osc.connect(gain).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.25);
  }

  playSteamBurst(): void {
    if (!this.ctx || !this.masterGain || this._muted) return;
    const t = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * 0.45);
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 900;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.24, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.44);
    src.connect(filter).connect(gain).connect(this.masterGain);
    src.start(t);
  }

  playGolemWarning(): void {
    if (!this.ctx || !this.masterGain || this._muted) return;
    const t = this.ctx.currentTime;

    // Deep low basalt rumble
    const rumbleOsc = this.ctx.createOscillator();
    const rumbleFilter = this.ctx.createBiquadFilter();
    const rumbleGain = this.ctx.createGain();
    rumbleOsc.type = 'triangle';
    rumbleOsc.frequency.setValueAtTime(92, t);
    rumbleOsc.frequency.exponentialRampToValueAtTime(44, t + 0.46);
    rumbleFilter.type = 'lowpass';
    rumbleFilter.frequency.setValueAtTime(160, t);
    rumbleGain.gain.setValueAtTime(0.32, t);
    rumbleGain.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
    rumbleOsc.connect(rumbleFilter).connect(rumbleGain).connect(this.masterGain);
    rumbleOsc.start(t);
    rumbleOsc.stop(t + 0.5);

    const noiseLen = Math.floor(this.ctx.sampleRate * 0.42);
    const noiseBuf = this.ctx.createBuffer(1, noiseLen, this.ctx.sampleRate);
    const noiseData = noiseBuf.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) {
      noiseData[i] = (Math.random() * 2 - 1) * (1 - i / noiseLen);
    }
    const noiseSrc = this.ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    const noiseFilter = this.ctx.createBiquadFilter();
    noiseFilter.type = 'lowpass';
    noiseFilter.frequency.value = 180;
    const noiseGain = this.ctx.createGain();
    noiseGain.gain.setValueAtTime(0.24, t);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
    noiseSrc.connect(noiseFilter).connect(noiseGain).connect(this.masterGain);
    noiseSrc.start(t);

    // Short metallic padlock clink (double clink)
    [0.04, 0.14].forEach((offset, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const start = t + offset;
      const pingA = this.ctx.createOscillator();
      const pingB = this.ctx.createOscillator();
      const pingGain = this.ctx.createGain();
      pingA.type = 'triangle';
      pingB.type = 'sine';
      pingA.frequency.setValueAtTime(idx === 0 ? 1580 : 1420, start);
      pingB.frequency.setValueAtTime(idx === 0 ? 2410 : 2190, start);
      pingGain.gain.setValueAtTime(0.14, start);
      pingGain.gain.exponentialRampToValueAtTime(0.001, start + 0.11);
      pingA.connect(pingGain);
      pingB.connect(pingGain);
      pingGain.connect(this.masterGain);
      pingA.start(start);
      pingB.start(start);
      pingA.stop(start + 0.12);
      pingB.stop(start + 0.12);
    });
  }

  playGolemUnlock(): void {
    if (!this.ctx || !this.masterGain || this._muted) return;
    const t = this.ctx.currentTime;

    // Heavy stone gate slide
    const slideLen = Math.floor(this.ctx.sampleRate * 0.95);
    const slideBuf = this.ctx.createBuffer(1, slideLen, this.ctx.sampleRate);
    const slideData = slideBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < slideLen; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.06 * w) / 1.06;
      const env = Math.sin((i / slideLen) * Math.PI);
      slideData[i] = last * 4.5 * env;
    }
    const slideSrc = this.ctx.createBufferSource();
    slideSrc.buffer = slideBuf;
    const slideFilter = this.ctx.createBiquadFilter();
    slideFilter.type = 'bandpass';
    slideFilter.frequency.setValueAtTime(160, t);
    slideFilter.frequency.linearRampToValueAtTime(340, t + 0.45);
    slideFilter.frequency.linearRampToValueAtTime(130, t + 0.92);
    slideFilter.Q.value = 1.6;
    const slideGain = this.ctx.createGain();
    slideGain.gain.setValueAtTime(0.28, t);
    slideGain.gain.exponentialRampToValueAtTime(0.001, t + 0.95);
    slideSrc.connect(slideFilter).connect(slideGain).connect(this.masterGain);
    slideSrc.start(t);

    const subOsc = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    subOsc.type = 'triangle';
    subOsc.frequency.setValueAtTime(84, t);
    subOsc.frequency.exponentialRampToValueAtTime(52, t + 0.85);
    subGain.gain.setValueAtTime(0.22, t);
    subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
    subOsc.connect(subGain).connect(this.masterGain);
    subOsc.start(t);
    subOsc.stop(t + 0.92);

    // Shimmering golden chime chord
    const chimeNotes = [587.33, 739.99, 880.0, 1174.66, 1318.51];
    chimeNotes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const start = t + 0.08 + idx * 0.075;
      const osc = this.ctx.createOscillator();
      const shimmer = this.ctx.createOscillator();
      const shimmerGain = this.ctx.createGain();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      shimmer.type = 'triangle';
      shimmer.frequency.setValueAtTime(freq * 2, start);
      shimmerGain.gain.value = 0.25;

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.16, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 1.15);

      osc.connect(gain);
      shimmer.connect(shimmerGain).connect(gain);
      gain.connect(this.masterGain);
      osc.start(start);
      shimmer.start(start);
      osc.stop(start + 1.2);
      shimmer.stop(start + 1.2);
    });
  }

  playVistaDiscover(): void {
    if (!this.ctx || !this.masterGain || this._muted) return;
    const t = this.ctx.currentTime;

    // Warm panoramic horn fifth swell
    [261.63, 392.0].forEach((freq) => {
      if (!this.ctx || !this.masterGain) return;
      const horn = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      horn.type = 'sawtooth';
      horn.frequency.setValueAtTime(freq, t);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(520, t);
      filter.frequency.linearRampToValueAtTime(980, t + 0.45);
      filter.frequency.exponentialRampToValueAtTime(420, t + 1.45);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.095, t + 0.24);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 1.5);

      horn.connect(filter).connect(gain).connect(this.masterGain);
      horn.start(t);
      horn.stop(t + 1.55);
    });

    // Uplifting panoramic harp arpeggio
    const arpNotes = [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98];
    arpNotes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const start = t + 0.04 + idx * 0.085;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.16, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.95);
      osc.connect(gain).connect(this.masterGain);
      osc.start(start);
      osc.stop(start + 1.0);
    });
  }

  playAchievementUnlock(): void {
    if (!this.ctx || !this.masterGain || this._muted) return;
    const t = this.ctx.currentTime;
    // Bright celebratory 4-note golden bell arpeggio (G5 -> B5 -> D6 -> G6)
    const notes = [783.99, 987.77, 1174.66, 1567.98];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const isLast = idx === notes.length - 1;
      const start = t + idx * 0.075;
      const decay = isLast ? 0.75 : 0.46;

      const bell = this.ctx.createOscillator();
      const overtone = this.ctx.createOscillator();
      const overtoneGain = this.ctx.createGain();
      const gain = this.ctx.createGain();

      bell.type = 'sine';
      bell.frequency.setValueAtTime(freq, start);
      overtone.type = 'triangle';
      overtone.frequency.setValueAtTime(freq * 2, start);

      overtoneGain.gain.setValueAtTime(0.065, start);
      overtoneGain.gain.exponentialRampToValueAtTime(0.0008, start + 0.22);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(isLast ? 0.2 : 0.165, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, start + decay);

      bell.connect(gain);
      overtone.connect(overtoneGain).connect(gain);
      gain.connect(this.masterGain);

      bell.start(start);
      overtone.start(start);
      bell.stop(start + decay + 0.04);
      overtone.stop(start + 0.25);
    });
  }

  dispose(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    try {
      this.windNode?.stop();
    } catch {
      // ignore
    }
    this.windNode?.disconnect();
    this.windGain?.disconnect();
    if (this.zoneBuses) {
      for (const z of ALL_ZONES) {
        this.zoneBuses[z].disconnect();
      }
      this.zoneBuses = null;
    }
    this.musicMasterGain?.disconnect();
    this.masterGain?.disconnect();
    this.windNode = null;
    this.windGain = null;
    this.musicMasterGain = null;
    this.masterGain = null;
    this.birdChirpCountdown = 7;
    this.started = false;
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
