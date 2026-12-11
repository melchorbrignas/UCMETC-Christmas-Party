class StadiumAudioEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;

  // Continuous race ambience & rhythmic scheduler state
  private ambienceGain: GainNode | null = null;
  private ambienceFilter: BiquadFilterNode | null = null;
  private ambienceSource: AudioBufferSourceNode | null = null;
  private raceLoopTimer: number | null = null;

  private isRaceAudioRunning = false;
  private raceIntensity = 0.25; // 0..1 based on lead runner progress
  private slowMoActive = false;
  private runnerCount = 12;

  private nextFootstepTime = 0;
  private nextChantStepTime = 0;
  private chantStepIndex = 0;

  public setEnabled(value: boolean) {
    this.enabled = value;
    if (!value) {
      this.stopRaceAmbience();
    }
  }

  private getContext(): AudioContext | null {
    if (!this.enabled) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private createPinkNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const bufferSize = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0,
      b1 = 0,
      b2 = 0,
      b3 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      data[i] = (b0 + b1 + b2 + b3 + white * 0.5362) * 0.11;
    }
    return buffer;
  }

  /**
   * Starts continuous stadium crowd murmur, rhythmic crowd chanting/clapping,
   * and runner tartan-track footsteps.
   */
  public startRaceAmbience(runnerCount: number) {
    const ctx = this.getContext();
    if (!ctx) return;

    this.stopRaceAmbience();
    this.isRaceAudioRunning = true;
    this.runnerCount = Math.max(1, runnerCount);
    this.raceIntensity = 0.15;
    this.slowMoActive = false;

    const now = ctx.currentTime;
    this.nextFootstepTime = now + 0.05;
    this.nextChantStepTime = now + 0.18;
    this.chantStepIndex = 0;

    // 1. Looping stadium crowd roar/murmur bed
    const noiseBuffer = this.createPinkNoiseBuffer(ctx, 3.0);
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer;
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(680, now);
    filter.Q.setValueAtTime(0.6, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.08, now + 0.35);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start(now);

    this.ambienceSource = source;
    this.ambienceFilter = filter;
    this.ambienceGain = gain;

    // 2. Lookahead scheduler for footsteps & crowd chanting
    this.raceLoopTimer = window.setInterval(() => {
      this.scheduleRaceSounds();
    }, 65);
  }

  public updateRaceTelemetry(
    progress: number,
    isSlowMo: boolean,
    runnerCount: number
  ) {
    if (!this.isRaceAudioRunning) return;
    this.raceIntensity = Math.max(0, Math.min(1, progress));
    this.slowMoActive = isSlowMo;
    this.runnerCount = Math.max(1, runnerCount);

    const ctx = this.ctx;
    if (ctx && this.ambienceGain && this.ambienceFilter && this.enabled) {
      const now = ctx.currentTime;
      const targetVol = isSlowMo
        ? 0.06
        : 0.075 + this.raceIntensity * 0.12;
      const targetFreq = isSlowMo
        ? 460
        : 640 + this.raceIntensity * 520;
      this.ambienceGain.gain.setTargetAtTime(targetVol, now, 0.12);
      this.ambienceFilter.frequency.setTargetAtTime(targetFreq, now, 0.12);
    }
  }

  public stopRaceAmbience() {
    this.isRaceAudioRunning = false;
    if (this.raceLoopTimer !== null) {
      window.clearInterval(this.raceLoopTimer);
      this.raceLoopTimer = null;
    }

    if (this.ambienceGain && this.ctx) {
      try {
        const now = this.ctx.currentTime;
        this.ambienceGain.gain.cancelScheduledValues(now);
        this.ambienceGain.gain.setTargetAtTime(0.0001, now, 0.06);
      } catch {
        // Ignore cleanup errors
      }
    }

    const src = this.ambienceSource;
    if (src) {
      window.setTimeout(() => {
        try {
          src.stop();
          src.disconnect();
        } catch {
          // Already stopped
        }
      }, 180);
    }

    this.ambienceSource = null;
    this.ambienceFilter = null;
    this.ambienceGain = null;
  }

  private scheduleRaceSounds() {
    if (!this.isRaceAudioRunning || !this.enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    const lookahead = ctx.currentTime + 0.16;

    // A. Schedule tartan-track runner footsteps
    // Pack density scales interval from ~140ms (small field) to ~68ms (large pack)
    const packFactor = Math.min(1, Math.log2(this.runnerCount + 1) / 5);
    const baseStepInterval = 0.135 - packFactor * 0.062;
    const effectiveStepInterval = this.slowMoActive
      ? baseStepInterval * 2.8
      : baseStepInterval;

    while (this.nextFootstepTime < lookahead) {
      this.triggerFootstep(ctx, this.nextFootstepTime, this.slowMoActive);
      const jitter = (Math.random() - 0.5) * 0.018;
      this.nextFootstepTime += Math.max(0.045, effectiveStepInterval + jitter);
    }

    // B. Schedule stadium crowd chant & clap cadence ("GO! - GO! - GO-GO-GO!")
    if (!this.slowMoActive) {
      const beatSec = 0.34 - this.raceIntensity * 0.05; // speeds slightly with excitement
      while (this.nextChantStepTime < lookahead) {
        const step = this.chantStepIndex % 8;
        // Chant pattern on beats 0, 2, 4, 5, 6 ("GO! .. GO! .. GO-GO-GO!")
        if (step === 0 || step === 2 || step === 4 || step === 5 || step === 6) {
          this.triggerCrowdChantSyllable(
            ctx,
            this.nextChantStepTime,
            step >= 4 ? 0.14 : 0.22,
            0.75 + this.raceIntensity * 0.5
          );
          this.triggerCrowdClap(
            ctx,
            this.nextChantStepTime,
            0.55 + this.raceIntensity * 0.45
          );
        } else if (step === 1 || step === 3) {
          // Subtle off-beat stadium clap
          this.triggerCrowdClap(
            ctx,
            this.nextChantStepTime,
            0.3 + this.raceIntensity * 0.25
          );
        }

        this.chantStepIndex++;
        this.nextChantStepTime += beatSec;
      }
    } else {
      // Keep chant timer synced past slow-mo
      if (this.nextChantStepTime < ctx.currentTime) {
        this.nextChantStepTime = ctx.currentTime + 0.25;
      }
    }
  }

  private triggerFootstep(
    ctx: AudioContext,
    time: number,
    isSlowMo: boolean
  ) {
    // 1. Track impact thud
    const osc = ctx.createOscillator();
    const thudGain = ctx.createGain();
    osc.type = 'sine';
    const startPitch = isSlowMo ? 105 : 155 + (Math.random() - 0.5) * 32;
    const endPitch = isSlowMo ? 42 : 58;
    const dur = isSlowMo ? 0.11 : 0.055;

    osc.frequency.setValueAtTime(startPitch, time);
    osc.frequency.exponentialRampToValueAtTime(endPitch, time + dur);

    const vol = (isSlowMo ? 0.13 : 0.09) * (0.75 + Math.random() * 0.45);
    thudGain.gain.setValueAtTime(0.001, time);
    thudGain.gain.linearRampToValueAtTime(vol, time + 0.006);
    thudGain.gain.exponentialRampToValueAtTime(0.0008, time + dur);

    osc.connect(thudGain);
    thudGain.connect(ctx.destination);
    osc.start(time);
    osc.stop(time + dur + 0.01);

    // 2. Rubberized tartan track scuff
    const scuffDur = isSlowMo ? 0.08 : 0.035;
    const bufLen = Math.max(128, Math.floor(ctx.sampleRate * scuffDur));
    const scuffBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const ch = scuffBuf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      ch[i] = (Math.random() * 2 - 1) * (1 - i / bufLen);
    }

    const scuff = ctx.createBufferSource();
    scuff.buffer = scuffBuf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(
      isSlowMo ? 950 : 1850 + (Math.random() - 0.5) * 400,
      time
    );
    filter.Q.setValueAtTime(1.2, time);

    const scuffGain = ctx.createGain();
    scuffGain.gain.setValueAtTime(vol * 0.55, time);
    scuffGain.gain.exponentialRampToValueAtTime(0.0008, time + scuffDur);

    scuff.connect(filter);
    filter.connect(scuffGain);
    scuffGain.connect(ctx.destination);
    scuff.start(time);
  }

  /**
   * Formant-filtered multi-voice stadium chant syllable ("OH!" / "GO!")
   */
  private triggerCrowdChantSyllable(
    ctx: AudioContext,
    time: number,
    duration: number,
    intensity: number
  ) {
    // Choral stadium fifth + octave voicing (C3, G3, C4) with slight detune
    const baseFreqs = [130.81, 196.0, 261.63, 263.1];

    const formant1 = ctx.createBiquadFilter();
    formant1.type = 'bandpass';
    formant1.frequency.setValueAtTime(620, time);
    formant1.frequency.linearRampToValueAtTime(780, time + duration * 0.6);
    formant1.Q.setValueAtTime(2.6, time);

    const masterGain = ctx.createGain();
    const peak = Math.min(0.11, 0.045 * intensity);
    masterGain.gain.setValueAtTime(0.0008, time);
    masterGain.gain.linearRampToValueAtTime(peak, time + 0.03);
    masterGain.gain.exponentialRampToValueAtTime(0.0008, time + duration);

    formant1.connect(masterGain);
    masterGain.connect(ctx.destination);

    for (let i = 0; i < baseFreqs.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'sawtooth' : 'triangle';
      const detune = (Math.random() - 0.5) * 18;
      osc.frequency.setValueAtTime(baseFreqs[i], time);
      osc.detune.setValueAtTime(detune, time);
      osc.connect(formant1);
      osc.start(time);
      osc.stop(time + duration + 0.02);
    }
  }

  private triggerCrowdClap(ctx: AudioContext, time: number, intensity: number) {
    const dur = 0.065;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.018));
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1250, time);
    filter.Q.setValueAtTime(0.9, time);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.045 * intensity, time);
    gain.gain.exponentialRampToValueAtTime(0.0008, time + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(time);
  }

  public playUiTick() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playCountdownBeep(count: 3 | 2 | 1) {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    const freq = count === 1 ? 587.33 : 440; // D5 on 1, A4 on 3 & 2
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.34);
  }

  public playStartPistol() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Crisp noise crack (starting pistol)
    const bufferSize = ctx.sampleRate * 0.25;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const output = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      output[i] =
        (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.035));
    }

    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1200, now);
    filter.Q.setValueAtTime(0.8, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.45, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    noise.start(now);

    // 2. High "GO!" chime
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(1174.66, now + 0.14);
    oscGain.gain.setValueAtTime(0.2, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.46);
  }

  public playSlowMoPulse() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.45);

    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.52);
  }

  public playVictoryFanfare() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Stadium brass/synth arpeggio: C5 - E5 - G5 - C6
    const notes = [
      { freq: 523.25, time: 0, dur: 0.16 },
      { freq: 659.25, time: 0.13, dur: 0.16 },
      { freq: 783.99, time: 0.26, dur: 0.18 },
      { freq: 1046.5, time: 0.42, dur: 0.85 },
    ];

    notes.forEach(({ freq, time, dur }) => {
      const osc = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc2.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now + time);
      osc2.frequency.setValueAtTime(freq * 1.003, now + time);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2400, now + time);

      gain.gain.setValueAtTime(0.001, now + time);
      gain.gain.linearRampToValueAtTime(0.18, now + time + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + time + dur);

      osc.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + time);
      osc2.start(now + time);
      osc.stop(now + time + dur + 0.02);
      osc2.stop(now + time + dur + 0.02);
    });

    // Stadium crowd cheer swell + celebratory chanting
    const dur = 2.0;
    const cheerBuffer = this.createPinkNoiseBuffer(ctx, dur);
    const cheer = ctx.createBufferSource();
    cheer.buffer = cheerBuffer;

    const cheerFilter = ctx.createBiquadFilter();
    cheerFilter.type = 'bandpass';
    cheerFilter.frequency.setValueAtTime(980, now);
    cheerFilter.Q.setValueAtTime(0.65, now);

    const cheerGain = ctx.createGain();
    cheerGain.gain.setValueAtTime(0.001, now);
    cheerGain.gain.linearRampToValueAtTime(0.24, now + 0.22);
    cheerGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    cheer.connect(cheerFilter);
    cheerFilter.connect(cheerGain);
    cheerGain.connect(ctx.destination);
    cheer.start(now);

    // Celebratory crowd chant burst
    this.triggerCrowdChantSyllable(ctx, now + 0.1, 0.35, 1.4);
    this.triggerCrowdChantSyllable(ctx, now + 0.55, 0.45, 1.5);
    this.triggerCrowdChantSyllable(ctx, now + 1.1, 0.55, 1.3);
  }
}

export const stadiumAudio = new StadiumAudioEngine();
