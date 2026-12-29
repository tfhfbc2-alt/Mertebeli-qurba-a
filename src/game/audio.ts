export class GameAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windNode: AudioBufferSourceNode | null = null;
  private _muted = false;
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
    if (!this.windGain || !this.ctx) return;
    this.windGain.gain.setTargetAtTime(paused ? 0 : 0.045, this.ctx.currentTime, 0.12);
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
    gain.gain.value = 0.045;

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

  dispose(): void {
    try {
      this.windNode?.stop();
    } catch {
      // ignore
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
