/**
 * Facet / CubeRush — Signature Studio Sound Pack (Procedural Web Audio)
 *
 * Designed for crisp, rich, punchy clarity on both laptop/phone speakers and
 * headphones — clean gain staging, zero muddy brown-noise rumble, zero harsh
 * clipping, cohesive tactile-meets-cinematic voice design:
 *  - Crisp magnetic speedcube turn (warm woody thock + satin slide + magnet tick)
 *  - Tactile glossy tile snap for piece drop-ins & manual placements
 *  - Clean cinematic Blast (tight sub-punch + crisp burst + bright 3D scatter)
 *  - Sleek magnetic Rebuild swoosh with accelerating lock ticks
 *  - Crisp modern Timer cues, warm Cmaj9 Solved chord & champagne Party Popper
 */

type TimerBeepPitch = 'ready' | 'start' | 'stop';

const SCALE_SEMITONES = [0, 2, 4, 7, 9, 12, 14, 16, 19];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function noteFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

class CubeAudioEngine {
  public enabled = true;

  private ctx: AudioContext | null = null;
  private dryGain: GainNode | null = null;
  private verbNode: ConvolverNode | null = null;
  private blastVerbNode: ConvolverNode | null = null;
  private blastSatCurve: Float32Array<ArrayBuffer> | null = null;
  private masterGain: GainNode | null = null;
  private mediaDest: MediaStreamAudioDestinationNode | null = null;
  private keepAliveOsc: OscillatorNode | null = null;

  private whiteBuf: AudioBuffer | null = null;
  private pinkBuf: AudioBuffer | null = null;
  private roarBuf: AudioBuffer | null = null;

  private lastTurnMs = 0;
  private lastLandMs = 0;
  private lastLiftMs = 0;
  private turnCount = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;

      try {
        const ctx = new AudioCtx();

        // Clean, punchy studio mastering chain (zero clipping, clear on small speakers)
        const dryGain = ctx.createGain();
        dryGain.gain.value = 1.0;

        const verbGain = ctx.createGain();
        verbGain.gain.value = 0.16;

        const verb = ctx.createConvolver();
        verb.buffer = this.createStudioImpulse(ctx, 0.24, 3.2);

        const hpClean = ctx.createBiquadFilter();
        hpClean.type = 'highpass';
        hpClean.frequency.value = 55;
        hpClean.Q.value = 0.7;

        const presence = ctx.createBiquadFilter();
        presence.type = 'peaking';
        presence.frequency.value = 1750;
        presence.Q.value = 0.85;
        presence.gain.value = 2.5;

        const lpSmooth = ctx.createBiquadFilter();
        lpSmooth.type = 'lowpass';
        lpSmooth.frequency.value = 12000;
        lpSmooth.Q.value = 0.5;

        const makeup = ctx.createGain();
        makeup.gain.value = 1.45;

        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -6;
        limiter.knee.value = 12;
        limiter.ratio.value = 8;
        limiter.attack.value = 0.003;
        limiter.release.value = 0.1;

        const masterGain = ctx.createGain();
        masterGain.gain.value = 1.0;

        dryGain.connect(hpClean);
        verb.connect(verbGain);
        verbGain.connect(hpClean);
        hpClean.connect(presence);
        presence.connect(lpSmooth);
        lpSmooth.connect(makeup);
        makeup.connect(limiter);
        limiter.connect(masterGain);
        masterGain.connect(ctx.destination);

        // Recording tap with ultra-quiet keep-alive oscillator so WebM exports keep audio alive
        try {
          const dest = ctx.createMediaStreamDestination();
          masterGain.connect(dest);
          const osc = ctx.createOscillator();
          const silent = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.value = 40;
          silent.gain.value = 0.00001;
          osc.connect(silent);
          silent.connect(dest);
          osc.start();
          this.mediaDest = dest;
          this.keepAliveOsc = osc;
        } catch {
          this.mediaDest = null;
          this.keepAliveOsc = null;
        }

        const blastVerb = ctx.createConvolver();
        blastVerb.buffer = this.createStudioImpulse(ctx, 1.15, 2.3);
        const blastVerbGain = ctx.createGain();
        blastVerbGain.gain.value = 0.42;
        blastVerb.connect(blastVerbGain);
        blastVerbGain.connect(hpClean);

        this.ctx = ctx;
        this.dryGain = dryGain;
        this.verbNode = verb;
        this.blastVerbNode = blastVerb;
        this.blastSatCurve = this.createSoftSatCurve(2.2);
        this.masterGain = masterGain;

        this.whiteBuf = this.createWhiteNoiseBuffer(ctx, 1.0);
        this.pinkBuf = this.createPinkNoiseBuffer(ctx, 1.0);
        this.roarBuf = this.createPinkNoiseBuffer(ctx, 1.8);
      } catch {
        return null;
      }
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    return this.ctx;
  }

  private createSoftSatCurve(drive = 2.0): Float32Array<ArrayBuffer> {
    const samples = 512;
    const buf = new ArrayBuffer(samples * 4);
    const curve = new Float32Array(buf);
    const norm = Math.tanh(drive);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / (samples - 1) - 1;
      curve[i] = Math.tanh(x * drive) / norm;
    }
    return curve;
  }

  private normalizeBuffer(buf: AudioBuffer, peakTarget = 0.9): AudioBuffer {
    const data = buf.getChannelData(0);
    let peak = 0;
    for (let i = 0; i < data.length; i++) {
      const a = Math.abs(data[i]);
      if (a > peak) peak = a;
    }
    if (peak > 1e-6) {
      const s = peakTarget / peak;
      for (let i = 0; i < data.length; i++) data[i] *= s;
    }
    return buf;
  }

  private createStudioImpulse(
    ctx: AudioContext,
    durationSec: number,
    decay: number
  ): AudioBuffer {
    const len = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const env = Math.pow(1 - t, decay);
        const n = Math.random() * 2 - 1;
        lp = lp * 0.56 + n * 0.44;
        data[i] = lp * env * 0.48;
      }
    }
    return buf;
  }

  private createWhiteNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * durationSec);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return this.normalizeBuffer(buf, 0.92);
  }

  private createPinkNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * durationSec);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.153852;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      data[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
      b6 = w * 0.115926;
    }
    return this.normalizeBuffer(buf, 0.92);
  }

  private route(node: AudioNode, reverbAmt = 0.12): void {
    if (!this.ctx || !this.dryGain || !this.verbNode) return;
    node.connect(this.dryGain);
    if (reverbAmt > 0.001) {
      const send = this.ctx.createGain();
      send.gain.value = clamp(reverbAmt, 0, 1);
      node.connect(send);
      send.connect(this.verbNode);
    }
  }

  /**
   * Short crisp tactile pop/click used for pieces, snaps, and scatter debris.
   */
  private triggerCrispPop(
    ctx: AudioContext,
    startTime: number,
    freqHz: number,
    amp: number,
    durSec = 0.048,
    reverbAmt = 0.14
  ): void {
    // Clean woody body
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freqHz * 1.38, startTime);
    osc.frequency.exponentialRampToValueAtTime(freqHz * 0.72, startTime + durSec);

    g.gain.setValueAtTime(0.0001, startTime);
    g.gain.linearRampToValueAtTime(amp, startTime + 0.0025);
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + durSec + 0.01);

    osc.connect(g);
    this.route(g, reverbAmt);
    osc.start(startTime);
    osc.stop(startTime + durSec + 0.02);

    // Crisp transient click tick for speaker presence
    if (this.whiteBuf) {
      const snap = ctx.createBufferSource();
      snap.buffer = this.whiteBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = Math.min(4800, freqHz * 3.1);
      bp.Q.value = 1.6;

      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.0001, startTime);
      sg.gain.linearRampToValueAtTime(amp * 0.42, startTime + 0.0015);
      sg.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.016);

      snap.connect(bp);
      bp.connect(sg);
      this.route(sg, reverbAmt * 0.6);
      snap.start(startTime, Math.random() * 0.4, 0.024);
    }
  }

  public getRecordingStream(): MediaStream | null {
    const ctx = this.ensureContext();
    if (!ctx || !this.mediaDest) return null;
    if (this.keepAliveOsc && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    return this.mediaDest.stream;
  }

  /**
   * Signature magnetic speedcube turn:
   * crisp creamy ABS body tap + silky short slide + bright micro magnet detent.
   */
  public playTurn(intensity = 1): void {
    if (!this.enabled) return;
    const nowMs = performance.now();
    if (nowMs - this.lastTurnMs < 22) return;
    this.lastTurnMs = nowMs;

    const ctx = this.ensureContext();
    if (!ctx || !this.whiteBuf || !this.pinkBuf) return;

    const t = ctx.currentTime;
    const vol = clamp(intensity, 0.35, 1.3);
    const step = (this.turnCount++ % 4) * 16;
    const jitter = (Math.random() - 0.5) * 0.06;

    // 1. Clean tactile ABS body thock (audible & punchy on all speakers)
    const body = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    body.type = 'sine';
    const base = (235 + step) * (1 + jitter);
    body.frequency.setValueAtTime(base, t);
    body.frequency.exponentialRampToValueAtTime(base * 0.48, t + 0.036);

    bodyGain.gain.setValueAtTime(0.0001, t);
    bodyGain.gain.linearRampToValueAtTime(0.46 * vol, t + 0.0025);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.044);

    body.connect(bodyGain);
    this.route(bodyGain, 0.08);
    body.start(t);
    body.stop(t + 0.052);

    // 2. Smooth satin cube slide
    const slide = ctx.createBufferSource();
    slide.buffer = this.pinkBuf;
    const sf = ctx.createBiquadFilter();
    sf.type = 'bandpass';
    sf.frequency.setValueAtTime(1750 * (1 + jitter), t);
    sf.frequency.exponentialRampToValueAtTime(2650 * (1 + jitter), t + 0.026);
    sf.Q.value = 1.4;

    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.0001, t);
    sg.gain.linearRampToValueAtTime(0.28 * vol, t + 0.003);
    sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.034);

    slide.connect(sf);
    sf.connect(sg);
    this.route(sg, 0.06);
    slide.start(t, Math.random() * 0.4, 0.042);

    // 3. Crisp tiny magnetic lock tick
    const snap = ctx.createBufferSource();
    snap.buffer = this.whiteBuf;
    const cf = ctx.createBiquadFilter();
    cf.type = 'bandpass';
    cf.frequency.value = 3900 * (1 + jitter);
    cf.Q.value = 2.0;

    const cg = ctx.createGain();
    const st = t + 0.009;
    cg.gain.setValueAtTime(0.0001, st);
    cg.gain.linearRampToValueAtTime(0.24 * vol, st + 0.0015);
    cg.gain.exponentialRampToValueAtTime(0.0001, st + 0.015);

    snap.connect(cf);
    cf.connect(cg);
    this.route(cg, 0.05);
    snap.start(st, Math.random() * 0.4, 0.022);
  }

  /**
   * Glossy, crisp magnetic tile snap-in rising smoothly along a major pentatonic curve.
   */
  public playPieceLand(progress = 0.5, isLast = false): void {
    if (!this.enabled) return;
    const nowMs = performance.now();
    if (!isLast && nowMs - this.lastLandMs < 20) return;
    this.lastLandMs = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    const p = clamp(progress, 0, 1);
    const idx = Math.min(SCALE_SEMITONES.length - 1, Math.floor(p * SCALE_SEMITONES.length));
    const freq = noteFreq(57 + SCALE_SEMITONES[idx]); // A3 upward cleanly

    this.triggerCrispPop(ctx, t, freq, isLast ? 0.54 : 0.34 + p * 0.08, isLast ? 0.08 : 0.05, isLast ? 0.22 : 0.14);

    // Satisfying final lock-in thump + crisp upper click
    if (isLast) {
      const lock = ctx.createOscillator();
      const lg = ctx.createGain();
      lock.type = 'sine';
      lock.frequency.setValueAtTime(220, t);
      lock.frequency.exponentialRampToValueAtTime(110, t + 0.14);

      lg.gain.setValueAtTime(0.0001, t);
      lg.gain.linearRampToValueAtTime(0.42, t + 0.004);
      lg.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);

      lock.connect(lg);
      this.route(lg, 0.22);
      lock.start(t);
      lock.stop(t + 0.21);

      this.triggerCrispPop(ctx, t + 0.036, noteFreq(76), 0.36, 0.065, 0.25);
    }
  }

  /**
   * Light crisp lift tick when pieces float upward during outro.
   */
  public playPieceLift(progress = 0.5, isFirst = false): void {
    if (!this.enabled) return;
    const nowMs = performance.now();
    if (!isFirst && nowMs - this.lastLiftMs < 22) return;
    this.lastLiftMs = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;

    const p = clamp(progress, 0, 1);
    const freq = 390 + p * 440;
    this.triggerCrispPop(ctx, ctx.currentTime, freq, isFirst ? 0.28 : 0.19, 0.04, 0.18);
  }

  /**
   * Sleek magnetic pullback swoosh + accelerating crystalline lock ticks.
   */
  public playRebuildSweep(): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.pinkBuf) return;

    const t = ctx.currentTime;

    // 1. Smooth rising air pull
    const whoosh = ctx.createBufferSource();
    whoosh.buffer = this.pinkBuf;
    const wf = ctx.createBiquadFilter();
    wf.type = 'bandpass';
    wf.Q.value = 1.6;
    wf.frequency.setValueAtTime(320, t);
    wf.frequency.exponentialRampToValueAtTime(2400, t + 0.32);
    wf.frequency.exponentialRampToValueAtTime(980, t + 0.44);

    const wg = ctx.createGain();
    wg.gain.setValueAtTime(0.0001, t);
    wg.gain.exponentialRampToValueAtTime(0.36, t + 0.26);
    wg.gain.exponentialRampToValueAtTime(0.0001, t + 0.44);

    whoosh.connect(wf);
    wf.connect(wg);
    this.route(wg, 0.28);
    whoosh.start(t, 0, 0.48);

    // 2. Crisp rising magnetic zip ticks
    const tickTimes = [0.05, 0.125, 0.19, 0.24, 0.285, 0.32];
    const tickNotes = [55, 59, 62, 67, 71, 74];
    tickTimes.forEach((dt, i) => {
      this.triggerCrispPop(ctx, t + dt, noteFreq(tickNotes[i]), 0.18 + i * 0.032, 0.045, 0.22);
    });
  }

  /**
   * Realistic cinematic explosion ("KABOOOM!"):
   *  - Sharp supersonic detonation crack
   *  - Soft-saturated concussive low-end shockwave
   *  - Billowing turbulent fireball roar with sweeping low-pass filter
   *  - Heavy noise-based debris crunches + wide outdoor boom tail
   */
  public playBlast(): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.whiteBuf || !this.pinkBuf || !this.roarBuf || !this.dryGain) return;

    const t = ctx.currentTime;

    const sendBlast = (node: AudioNode, wetAmt = 0.55) => {
      node.connect(this.dryGain!);
      if (this.blastVerbNode && wetAmt > 0.001) {
        const send = ctx.createGain();
        send.gain.value = wetAmt;
        node.connect(send);
        send.connect(this.blastVerbNode);
      }
    };

    // 1. Sharp initial detonation crack ("KAH-!")
    const crack = ctx.createBufferSource();
    crack.buffer = this.whiteBuf;
    const crackBp = ctx.createBiquadFilter();
    crackBp.type = 'bandpass';
    crackBp.frequency.setValueAtTime(1900, t);
    crackBp.frequency.exponentialRampToValueAtTime(520, t + 0.085);
    crackBp.Q.value = 0.55;

    const crackSat = ctx.createWaveShaper();
    if (this.blastSatCurve) crackSat.curve = this.blastSatCurve;
    const crackDrive = ctx.createGain();
    crackDrive.gain.value = 1.6;

    const crackGain = ctx.createGain();
    crackGain.gain.setValueAtTime(0.0001, t);
    crackGain.gain.linearRampToValueAtTime(0.95, t + 0.002);
    crackGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);

    crack.connect(crackBp);
    crackBp.connect(crackDrive);
    crackDrive.connect(crackSat);
    crackSat.connect(crackGain);
    sendBlast(crackGain, 0.5);
    crack.start(t, Math.random() * 0.2, 0.14);

    // 2. Massive concussive shockwave punch (dual detuned drops into soft saturation)
    const waveBus = ctx.createGain();
    waveBus.gain.value = 1.15;
    const waveSat = ctx.createWaveShaper();
    if (this.blastSatCurve) waveSat.curve = this.blastSatCurve;
    const waveLp = ctx.createBiquadFilter();
    waveLp.type = 'lowpass';
    waveLp.frequency.setValueAtTime(420, t);
    waveLp.frequency.exponentialRampToValueAtTime(95, t + 0.36);

    const sub = ctx.createOscillator();
    const subG = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(118, t);
    sub.frequency.exponentialRampToValueAtTime(28, t + 0.42);
    subG.gain.setValueAtTime(0.0001, t);
    subG.gain.linearRampToValueAtTime(0.95, t + 0.005);
    subG.gain.exponentialRampToValueAtTime(0.0001, t + 0.52);
    sub.connect(subG);
    subG.connect(waveBus);

    const mid = ctx.createOscillator();
    const midG = ctx.createGain();
    mid.type = 'sawtooth';
    mid.frequency.setValueAtTime(165, t);
    mid.frequency.exponentialRampToValueAtTime(36, t + 0.28);
    midG.gain.setValueAtTime(0.0001, t);
    midG.gain.linearRampToValueAtTime(0.42, t + 0.003);
    midG.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    mid.connect(midG);
    midG.connect(waveBus);

    waveBus.connect(waveSat);
    waveSat.connect(waveLp);
    sendBlast(waveLp, 0.38);
    sub.start(t);
    mid.start(t);
    sub.stop(t + 0.56);
    mid.stop(t + 0.36);

    // 3. Billowing combustion fireball roar (the unmistakable movie BOOM tail)
    const roarA = ctx.createBufferSource();
    roarA.buffer = this.roarBuf;
    const roarAF = ctx.createBiquadFilter();
    roarAF.type = 'lowpass';
    roarAF.frequency.setValueAtTime(3600, t);
    roarAF.frequency.exponentialRampToValueAtTime(680, t + 0.22);
    roarAF.frequency.exponentialRampToValueAtTime(150, t + 1.28);
    roarAF.Q.value = 1.0;

    // Subtle organic turbulence flutter so the roar rolls naturally
    const roarAG = ctx.createGain();
    roarAG.gain.setValueAtTime(0.0001, t);
    roarAG.gain.linearRampToValueAtTime(0.82, t + 0.015);
    roarAG.gain.setValueAtTime(0.68, t + 0.14);
    roarAG.gain.exponentialRampToValueAtTime(0.0001, t + 1.38);

    const flutterLfo = ctx.createOscillator();
    const flutterAmt = ctx.createGain();
    flutterLfo.type = 'sine';
    flutterLfo.frequency.value = 8.5;
    flutterAmt.gain.value = 0.14;
    flutterLfo.connect(flutterAmt);
    flutterAmt.connect(roarAG.gain);

    roarA.connect(roarAF);
    roarAF.connect(roarAG);
    sendBlast(roarAG, 0.65);
    roarA.start(t, 0, 1.45);
    flutterLfo.start(t);
    flutterLfo.stop(t + 1.42);

    // Secondary low rumble cloud for thick cinematic weight
    const roarB = ctx.createBufferSource();
    roarB.buffer = this.roarBuf;
    const roarBF = ctx.createBiquadFilter();
    roarBF.type = 'lowpass';
    roarBF.frequency.setValueAtTime(520, t + 0.03);
    roarBF.frequency.exponentialRampToValueAtTime(115, t + 1.55);
    roarBF.Q.value = 1.3;

    const roarBG = ctx.createGain();
    roarBG.gain.setValueAtTime(0.0001, t + 0.02);
    roarBG.gain.linearRampToValueAtTime(0.66, t + 0.06);
    roarBG.gain.exponentialRampToValueAtTime(0.0001, t + 1.58);

    roarB.connect(roarBF);
    roarBF.connect(roarBG);
    sendBlast(roarBG, 0.72);
    roarB.start(t + 0.02, 0.12, 1.62);

    // 4. Heavy exploding debris / rubble crunches (noise bursts, zero cute pops!)
    const debris = [
      { dt: 0.09, hz: 980, dur: 0.075, g: 0.34 },
      { dt: 0.16, hz: 640, dur: 0.09, g: 0.3 },
      { dt: 0.24, hz: 1280, dur: 0.065, g: 0.24 },
      { dt: 0.34, hz: 760, dur: 0.085, g: 0.2 },
      { dt: 0.46, hz: 1050, dur: 0.07, g: 0.15 },
      { dt: 0.6, hz: 540, dur: 0.095, g: 0.12 },
    ];
    debris.forEach((d) => {
      const ds = ctx.createBufferSource();
      ds.buffer = this.pinkBuf!;
      const df = ctx.createBiquadFilter();
      df.type = 'bandpass';
      df.frequency.value = d.hz;
      df.Q.value = 1.2;

      const dg = ctx.createGain();
      dg.gain.setValueAtTime(0.0001, t + d.dt);
      dg.gain.linearRampToValueAtTime(d.g, t + d.dt + 0.004);
      dg.gain.exponentialRampToValueAtTime(0.0001, t + d.dt + d.dur);

      ds.connect(df);
      df.connect(dg);
      sendBlast(dg, 0.48);
      ds.start(t + d.dt, Math.random() * 0.4, d.dur + 0.02);
    });
  }

  /**
   * Crisp, bright, studio-clean timer cues.
   */
  public playTimerBeep(pitch: TimerBeepPitch): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const t = ctx.currentTime;

    const playChime = (midi: number, dt: number, dur: number, amp: number) => {
      const f = noteFreq(midi);
      const osc = ctx.createOscillator();
      const over = ctx.createOscillator();
      const og = ctx.createGain();
      const env = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.value = f;
      over.type = 'triangle';
      over.frequency.value = f * 2;
      og.gain.value = 0.12;

      env.gain.setValueAtTime(0.0001, t + dt);
      env.gain.linearRampToValueAtTime(amp, t + dt + 0.004);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dt + dur);

      osc.connect(env);
      over.connect(og);
      og.connect(env);
      this.route(env, 0.2);

      osc.start(t + dt);
      over.start(t + dt);
      osc.stop(t + dt + dur + 0.02);
      over.stop(t + dt + dur + 0.02);
    };

    if (pitch === 'ready') {
      playChime(76, 0, 0.12, 0.28); // E5
    } else if (pitch === 'start') {
      playChime(72, 0, 0.12, 0.3); // C5
      playChime(79, 0.048, 0.2, 0.34); // G5
    } else {
      playChime(79, 0, 0.12, 0.28); // G5
      playChime(72, 0.052, 0.26, 0.32); // C5
    }
  }

  /**
   * Warm, uplifting Cmaj9 electric-piano / celesta chord.
   */
  public playSolvedChord(): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    const chord = [60, 67, 71, 74, 76]; // C4, G4, B4, D5, E5

    chord.forEach((midi, i) => {
      const start = t + 0.025 + i * 0.042;
      const dur = 0.72 + i * 0.05;
      const f = noteFreq(midi);

      const fund = ctx.createOscillator();
      const harm = ctx.createOscillator();
      const hg = ctx.createGain();
      const env = ctx.createGain();

      fund.type = 'sine';
      fund.frequency.value = f;

      harm.type = 'triangle';
      harm.frequency.value = f * 2;
      hg.gain.setValueAtTime(0.16, start);
      hg.gain.exponentialRampToValueAtTime(0.001, start + dur * 0.36);

      const peak = i === 0 ? 0.26 : 0.21;
      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(peak, start + 0.007);
      env.gain.exponentialRampToValueAtTime(0.0001, start + dur);

      fund.connect(env);
      harm.connect(hg);
      hg.connect(env);
      this.route(env, 0.34);

      fund.start(start);
      harm.start(start);
      fund.stop(start + dur + 0.03);
      harm.stop(start + dur + 0.03);
    });
  }

  /**
   * Crisp champagne / confetti Party Popper twin burst + bright paper shimmer.
   * Layered cleanly above playSolvedChord() without clutter or clipping.
   */
  public playPartyPopper(): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.whiteBuf || !this.pinkBuf) return;

    const t = ctx.currentTime;

    // 1. Twin crisp cannon pops (left + right timing)
    const offsets = [0, 0.072];
    offsets.forEach((dt, idx) => {
      const pt = t + dt;
      const sc = idx === 0 ? 1.0 : 0.82;

      const cork = ctx.createOscillator();
      const cg = ctx.createGain();
      cork.type = 'sine';
      cork.frequency.setValueAtTime(idx === 0 ? 340 : 390, pt);
      cork.frequency.exponentialRampToValueAtTime(92, pt + 0.055);

      cg.gain.setValueAtTime(0.0001, pt);
      cg.gain.linearRampToValueAtTime(0.42 * sc, pt + 0.0025);
      cg.gain.exponentialRampToValueAtTime(0.0001, pt + 0.072);

      cork.connect(cg);
      this.route(cg, 0.14);
      cork.start(pt);
      cork.stop(pt + 0.082);

      const crack = ctx.createBufferSource();
      crack.buffer = this.whiteBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2200 + idx * 350, pt);
      bp.frequency.exponentialRampToValueAtTime(4800, pt + 0.06);
      bp.Q.value = 1.0;

      const kg = ctx.createGain();
      kg.gain.setValueAtTime(0.0001, pt);
      kg.gain.linearRampToValueAtTime(0.36 * sc, pt + 0.002);
      kg.gain.exponentialRampToValueAtTime(0.0001, pt + 0.068);

      crack.connect(bp);
      bp.connect(kg);
      this.route(kg, 0.22);
      crack.start(pt, Math.random() * 0.25, 0.08);
    });

    // 2. Airy confetti shimmer tail
    const tail = ctx.createBufferSource();
    tail.buffer = this.whiteBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 4300;

    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.0001, t + 0.06);
    tg.gain.linearRampToValueAtTime(0.085, t + 0.16);
    tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.54);

    tail.connect(hp);
    hp.connect(tg);
    this.route(tg, 0.34);
    tail.start(t + 0.06, 0, 0.52);
  }
}

export const cubeAudio = new CubeAudioEngine();
