/**
 * Procedural Web Audio tactile speedcube synthesizer — zero external audio files.
 * Models crisp magnetic clack-click turn acoustics plus clean timer feedback tones.
 */
class CubeAudioEngine {
  private ctx: AudioContext | null = null;
  private masterBus: AudioNode | null = null;
  private makeupNode: GainNode | null = null;
  private mediaDest: MediaStreamAudioDestinationNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private snapBuffer: AudioBuffer | null = null;
  private blastBuffer: AudioBuffer | null = null;
  private mediaKeepAliveStarted = false;
  private unlockBound = false;
  public enabled = true;

  constructor() {
    if (typeof window !== 'undefined') {
      this.bindAutoUnlock();
    }
  }

  private bindAutoUnlock() {
    if (this.unlockBound) return;
    this.unlockBound = true;
    const unlock = () => {
      this.ensureContext();
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
    };
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();

      // Master compressor + makeup gain for loud, clean, punchy output on any speaker
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-12, this.ctx.currentTime);
      compressor.knee.setValueAtTime(10, this.ctx.currentTime);
      compressor.ratio.setValueAtTime(6, this.ctx.currentTime);
      compressor.attack.setValueAtTime(0.002, this.ctx.currentTime);
      compressor.release.setValueAtTime(0.075, this.ctx.currentTime);

      const makeup = this.ctx.createGain();
      makeup.gain.setValueAtTime(1.55, this.ctx.currentTime);

      compressor.connect(makeup);
      makeup.connect(this.ctx.destination);
      this.makeupNode = makeup;
      this.masterBus = compressor;
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.noiseBuffer && this.ctx) {
      const sampleRate = this.ctx.sampleRate;
      const length = Math.floor(sampleRate * 0.08);
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleRate * 0.012));
      }
      this.noiseBuffer = buffer;
    }
    if (!this.snapBuffer && this.ctx) {
      const sampleRate = this.ctx.sampleRate;
      const length = Math.floor(sampleRate * 0.028);
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleRate * 0.0038));
      }
      this.snapBuffer = buffer;
    }
    if (!this.blastBuffer && this.ctx) {
      const sampleRate = this.ctx.sampleRate;
      const length = Math.floor(sampleRate * 0.62);
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleRate * 0.16));
      }
      this.blastBuffer = buffer;
    }
    return this.ctx;
  }

  /**
   * Returns a live MediaStream containing synthesized cube audio for MediaRecorder capture.
   * Attaches a continuous ultra-quiet keep-alive signal to mediaDest so video muxers never stall on silence.
   */
  public getRecordingStream(): MediaStream | null {
    const ctx = this.ensureContext();
    if (!ctx || !this.makeupNode || typeof ctx.createMediaStreamDestination !== 'function') {
      return null;
    }
    if (!this.mediaDest) {
      this.mediaDest = ctx.createMediaStreamDestination();
      this.makeupNode.connect(this.mediaDest);
    }
    if (!this.mediaKeepAliveStarted) {
      this.mediaKeepAliveStarted = true;
      const keepOsc = ctx.createOscillator();
      const keepGain = ctx.createGain();
      keepOsc.frequency.setValueAtTime(60, ctx.currentTime);
      keepGain.gain.setValueAtTime(0.00001, ctx.currentTime);
      keepOsc.connect(keepGain);
      keepGain.connect(this.mediaDest);
      keepOsc.start();
    }
    return this.mediaDest.stream;
  }

  /**
   * Loud, crisp ASMR wooden-block / ceramic-tile "DUK!" knock tuned specifically
   * for phone and laptop speakers (260–1800 Hz punch + tight 62ms envelope).
   */
  public playPieceLand(progress = 0.5, isLast = false) {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterBus || !this.snapBuffer) return;

    const now = ctx.currentTime;
    const clamped = Math.max(0, Math.min(1, progress));
    const jitter = (Math.random() - 0.5) * 26;
    const boost = isLast ? 1.25 : 1.0;

    // 1. Tight mid-bass solid block body (cuts loudly through small speakers)
    const bodyStart = (isLast ? 480 : 390 + clamped * 145) + jitter;
    const bodyEnd = isLast ? 115 : 140 + clamped * 45;
    const bodyOsc = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime(bodyStart, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(bodyEnd, now + 0.032);

    bodyGain.gain.setValueAtTime(0.001, now);
    bodyGain.gain.linearRampToValueAtTime(0.85 * boost, now + 0.002);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + (isLast ? 0.095 : 0.062));

    bodyOsc.connect(bodyGain);
    bodyGain.connect(this.masterBus);
    bodyOsc.start(now);
    bodyOsc.stop(now + (isLast ? 0.105 : 0.07));

    // 2. Crisp hollow wood/clay "pop" harmonic (authentic tactile marimba/block ring)
    const popOsc = ctx.createOscillator();
    const popGain = ctx.createGain();
    popOsc.type = 'sine';
    popOsc.frequency.setValueAtTime((isLast ? 980 : 820 + clamped * 280) + jitter * 1.4, now);
    popOsc.frequency.exponentialRampToValueAtTime(isLast ? 390 : 440 + clamped * 95, now + 0.024);

    popGain.gain.setValueAtTime(0.001, now);
    popGain.gain.linearRampToValueAtTime(0.62 * boost, now + 0.0015);
    popGain.gain.exponentialRampToValueAtTime(0.001, now + (isLast ? 0.055 : 0.038));

    popOsc.connect(popGain);
    popGain.connect(this.masterBus);
    popOsc.start(now);
    popOsc.stop(now + (isLast ? 0.062 : 0.044));

    // 3. Sharp physical impact snap transient (solid piece-on-piece crack)
    const snap = ctx.createBufferSource();
    snap.buffer = this.snapBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1450 + clamped * 550 + jitter * 3, now);
    filter.Q.setValueAtTime(2.0, now);

    const snapGain = ctx.createGain();
    snapGain.gain.setValueAtTime(0.75 * boost, now);
    snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.024);

    snap.connect(filter);
    filter.connect(snapGain);
    snapGain.connect(this.masterBus);
    snap.start(now);

    // 4. Subtle deeper thump lock when the very last top cap snaps in
    if (isLast) {
      const lock = ctx.createOscillator();
      const lockGain = ctx.createGain();
      lock.type = 'sine';
      lock.frequency.setValueAtTime(240, now + 0.008);
      lock.frequency.exponentialRampToValueAtTime(75, now + 0.13);
      lockGain.gain.setValueAtTime(0.001, now + 0.008);
      lockGain.gain.linearRampToValueAtTime(0.7, now + 0.014);
      lockGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      lock.connect(lockGain);
      lockGain.connect(this.masterBus);
      lock.start(now + 0.008);
      lock.stop(now + 0.16);
    }
  }

  /**
   * Light upward magnetic release pop for the piece-by-piece lift-out outro.
   */
  public playPieceLift(progress = 0.5, isFirst = false) {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterBus || !this.snapBuffer) return;

    const now = ctx.currentTime;
    const clamped = Math.max(0, Math.min(1, progress));
    const jitter = (Math.random() - 0.5) * 24;
    const boost = isFirst ? 1.15 : 0.92;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(320 + clamped * 210 + jitter, now);
    osc.frequency.exponentialRampToValueAtTime(680 + clamped * 300, now + 0.036);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.46 * boost, now + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.052);

    osc.connect(gain);
    gain.connect(this.masterBus);
    osc.start(now);
    osc.stop(now + 0.058);

    const snap = ctx.createBufferSource();
    snap.buffer = this.snapBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1750 + clamped * 550 + jitter * 2, now);
    filter.Q.setValueAtTime(2.2, now);

    const snapGain = ctx.createGain();
    snapGain.gain.setValueAtTime(0.38 * boost, now);
    snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.022);

    snap.connect(filter);
    filter.connect(snapGain);
    snapGain.connect(this.masterBus);
    snap.start(now);
  }

  /**
   * Smooth magnetic-harmonic sweep when auto-rebuilding blasted pieces back into the cube.
   */
  public playRebuildSweep() {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterBus || !this.noiseBuffer) return;

    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(580, now + 0.22);
    oscGain.gain.setValueAtTime(0.001, now);
    oscGain.gain.linearRampToValueAtTime(0.26, now + 0.03);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(oscGain);
    oscGain.connect(this.masterBus);
    osc.start(now);
    osc.stop(now + 0.3);

    const air = ctx.createBufferSource();
    air.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(600, now);
    filter.frequency.exponentialRampToValueAtTime(1600, now + 0.08);
    filter.Q.setValueAtTime(1.4, now);
    const airGain = ctx.createGain();
    airGain.gain.setValueAtTime(0.16, now);
    airGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    air.connect(filter);
    filter.connect(airGain);
    airGain.connect(this.masterBus);
    air.start(now);
  }

  /**
   * Deep punchy explosion blast SFX when bursting the cube apart onto the floor.
   */
  public playBlast() {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterBus || !this.blastBuffer) return;

    const now = ctx.currentTime;

    // 1. Sub-bass shockwave boom
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(135, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.42);
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.95, now + 0.008);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
    sub.connect(subGain);
    subGain.connect(this.masterBus);
    sub.start(now);
    sub.stop(now + 0.54);

    // 2. Mid-punch detonation thump
    const punch = ctx.createOscillator();
    const punchGain = ctx.createGain();
    punch.type = 'triangle';
    punch.frequency.setValueAtTime(290, now);
    punch.frequency.exponentialRampToValueAtTime(52, now + 0.22);
    punchGain.gain.setValueAtTime(0.001, now);
    punchGain.gain.linearRampToValueAtTime(0.75, now + 0.004);
    punchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    punch.connect(punchGain);
    punchGain.connect(this.masterBus);
    punch.start(now);
    punch.stop(now + 0.28);

    // 3. Sweeping filtered explosion roar
    const noise = ctx.createBufferSource();
    noise.buffer = this.blastBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3200, now);
    lp.frequency.exponentialRampToValueAtTime(170, now + 0.55);
    lp.Q.setValueAtTime(1.1, now);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.88, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    noise.connect(lp);
    lp.connect(nGain);
    nGain.connect(this.masterBus);
    noise.start(now);
  }

  public playTurn(intensity = 1) {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterBus || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    // Crisp plastic friction click
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1450 + Math.random() * 420, now);
    filter.Q.setValueAtTime(2.4, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.24 * Math.min(1.4, intensity), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterBus);
    noise.start(now);

    // Tactile magnetic detent snap
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(560 + Math.random() * 110, now + 0.015);
    osc.frequency.exponentialRampToValueAtTime(190, now + 0.048);
    oscGain.gain.setValueAtTime(0.14 * Math.min(1.3, intensity), now + 0.015);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    osc.connect(oscGain);
    oscGain.connect(this.masterBus);
    osc.start(now + 0.015);
    osc.stop(now + 0.055);
  }

  public playTimerBeep(pitch: 'ready' | 'start' | 'stop') {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterBus) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const freq = pitch === 'ready' ? 660 : pitch === 'start' ? 880 : 520;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain);
    gain.connect(this.masterBus);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playSolvedChord() {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterBus) return;
    const now = ctx.currentTime;
    const freqs = [523.25, 659.25, 783.99, 1046.5];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.065;
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.14, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(gain);
      gain.connect(this.masterBus!);
      osc.start(t);
      osc.stop(t + 0.44);
    });
  }

  public playPartyPopper() {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterBus || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    // Popping cork / confetti burst pop
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.12);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.78, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain);
    gain.connect(this.masterBus);
    osc.start(now);
    osc.stop(now + 0.22);

    // Shimmering confetti flutter noise
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2900, now);
    filter.Q.setValueAtTime(1.6, now);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.7, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.masterBus);
    noise.start(now);
  }
}

export const cubeAudio = new CubeAudioEngine();
