export class TankAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;

  private trackSource: AudioBufferSourceNode | null = null;
  private trackGain: GainNode | null = null;
  private trackFilter: BiquadFilterNode | null = null;

  private turretOsc: OscillatorNode | null = null;
  private turretGain: GainNode | null = null;

  private muted = false;
  private active = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.72;
      this.masterGain.connect(this.ctx.destination);

      this.createNoiseBuffer();
      this.setupContinuousLoops();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : 0.72, this.ctx.currentTime, 0.04);
    }
  }

  public setActive(a: boolean): void {
    this.active = a;
    if (!a && this.ctx) {
      const t = this.ctx.currentTime;
      this.engineGain?.gain.setTargetAtTime(0, t, 0.15);
      this.trackGain?.gain.setTargetAtTime(0, t, 0.15);
      this.turretGain?.gain.setTargetAtTime(0, t, 0.1);
    }
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
  }

  private setupContinuousLoops(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;

    // Deep tank engine + turbine harmonic
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 180;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;

    this.engineOsc1 = this.ctx.createOscillator();
    this.engineOsc1.type = 'sawtooth';
    this.engineOsc1.frequency.value = 38;

    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'triangle';
    this.engineOsc2.frequency.value = 76;

    this.engineOsc1.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);

    this.engineOsc1.start();
    this.engineOsc2.start();

    // Metallic track clatter loop
    this.trackSource = this.ctx.createBufferSource();
    this.trackSource.buffer = this.noiseBuffer;
    this.trackSource.loop = true;

    this.trackFilter = this.ctx.createBiquadFilter();
    this.trackFilter.type = 'bandpass';
    this.trackFilter.frequency.value = 420;
    this.trackFilter.Q.value = 1.8;

    this.trackGain = this.ctx.createGain();
    this.trackGain.gain.value = 0;

    this.trackSource.connect(this.trackFilter);
    this.trackFilter.connect(this.trackGain);
    this.trackGain.connect(this.masterGain);
    this.trackSource.start();

    // Hydraulic turret traverse hum
    this.turretOsc = this.ctx.createOscillator();
    this.turretOsc.type = 'sine';
    this.turretOsc.frequency.value = 180;

    this.turretGain = this.ctx.createGain();
    this.turretGain.gain.value = 0;

    this.turretOsc.connect(this.turretGain);
    this.turretGain.connect(this.masterGain);
    this.turretOsc.start();
  }

  public updateContinuous(speedNorm: number, turnNorm: number, turretSpeedNorm: number): void {
    if (!this.ctx || !this.active || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const load = Math.min(1, Math.abs(speedNorm) + Math.abs(turnNorm) * 0.55);

    if (this.engineOsc1 && this.engineOsc2 && this.engineFilter && this.engineGain) {
      this.engineOsc1.frequency.setTargetAtTime(34 + load * 44, t, 0.08);
      this.engineOsc2.frequency.setTargetAtTime(68 + load * 96, t, 0.08);
      this.engineFilter.frequency.setTargetAtTime(140 + load * 320, t, 0.08);
      this.engineGain.gain.setTargetAtTime(0.055 + load * 0.085, t, 0.08);
    }

    if (this.trackGain && this.trackFilter) {
      const move = Math.min(1, Math.abs(speedNorm) + Math.abs(turnNorm) * 0.7);
      this.trackFilter.frequency.setTargetAtTime(320 + move * 480, t, 0.07);
      this.trackGain.gain.setTargetAtTime(move * 0.065, t, 0.07);
    }

    if (this.turretGain && this.turretOsc) {
      const ts = Math.min(1, Math.abs(turretSpeedNorm));
      this.turretOsc.frequency.setTargetAtTime(145 + ts * 155, t, 0.05);
      this.turretGain.gain.setTargetAtTime(ts > 0.04 ? ts * 0.025 : 0, t, 0.05);
    }
  }

  public playCannonFire(isPlayer = true, dist = 0, isHeavy = false): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const atten = isPlayer ? 1.0 : Math.max(0.06, 1 / (1 + dist * 0.012));
    if (atten < 0.07) return;
    const t = this.ctx.currentTime;

    // 1. Sub-bass chest punch
    const sub = this.ctx.createOscillator();
    const subG = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(isHeavy ? 92 : 118, t);
    sub.frequency.exponentialRampToValueAtTime(24, t + (isPlayer ? 0.42 : 0.32));
    subG.gain.setValueAtTime((isPlayer ? 0.68 : 0.38) * atten, t);
    subG.gain.exponentialRampToValueAtTime(0.001, t + (isPlayer ? 0.52 : 0.38));
    sub.connect(subG);
    subG.connect(this.masterGain);
    sub.start(t);
    sub.stop(t + 0.55);

    // 2. Supersonic muzzle crack & propellant roar
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(isPlayer ? 3600 : 1900, t);
    filt.frequency.exponentialRampToValueAtTime(160, t + 0.72);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime((isPlayer ? 0.62 : 0.36) * atten, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.88);
    n.connect(filt);
    filt.connect(ng);
    ng.connect(this.masterGain);
    n.start(t);
    n.stop(t + 0.92);

    // 3. Distant canyon echo & metallic breech clank for player
    if (isPlayer) {
      const echo = this.ctx.createBufferSource();
      echo.buffer = this.noiseBuffer;
      const ef = this.ctx.createBiquadFilter();
      ef.type = 'bandpass';
      ef.frequency.value = 320;
      ef.Q.value = 0.7;
      const eg = this.ctx.createGain();
      eg.gain.setValueAtTime(0.0001, t + 0.16);
      eg.gain.linearRampToValueAtTime(0.14, t + 0.25);
      eg.gain.exponentialRampToValueAtTime(0.001, t + 1.35);
      echo.connect(ef);
      ef.connect(eg);
      eg.connect(this.masterGain);
      echo.start(t + 0.16);
      echo.stop(t + 1.4);

      const clank = this.ctx.createOscillator();
      const cg = this.ctx.createGain();
      clank.type = 'square';
      clank.frequency.setValueAtTime(520, t + 0.08);
      clank.frequency.exponentialRampToValueAtTime(180, t + 0.19);
      cg.gain.setValueAtTime(0.06, t + 0.08);
      cg.gain.exponentialRampToValueAtTime(0.001, t + 0.21);
      clank.connect(cg);
      cg.connect(this.masterGain);
      clank.start(t + 0.08);
      clank.stop(t + 0.22);
    }
  }

  public playReloadReady(): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    // Metallic breech lock clunk
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(310, t);
    osc.frequency.exponentialRampToValueAtTime(95, t + 0.08);
    g.gain.setValueAtTime(0.14, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.1);

    // Subtle crisp loader-ready beep
    const beep = this.ctx.createOscillator();
    const bg = this.ctx.createGain();
    beep.type = 'sine';
    beep.frequency.setValueAtTime(980, t + 0.06);
    bg.gain.setValueAtTime(0.045, t + 0.06);
    bg.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    beep.connect(bg);
    bg.connect(this.masterGain);
    beep.start(t + 0.06);
    beep.stop(t + 0.17);
  }

  public playMgShot(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(1150 + Math.random() * 220, t);
    f.Q.value = 1.1;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.16, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
    n.connect(f);
    f.connect(g);
    g.connect(this.masterGain);
    n.start(t);
    n.stop(t + 0.08);

    const thud = this.ctx.createOscillator();
    const tg = this.ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(190, t);
    thud.frequency.exponentialRampToValueAtTime(58, t + 0.055);
    tg.gain.setValueAtTime(0.14, t);
    tg.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    thud.connect(tg);
    tg.connect(this.masterGain);
    thud.start(t);
    thud.stop(t + 0.065);
  }

  public playExplosion(dist: number, power = 1.0): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const atten = Math.max(0.08, Math.min(1, 1.35 / (1 + dist * 0.011))) * power;
    const t = this.ctx.currentTime;

    const sub = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(78, t);
    sub.frequency.exponentialRampToValueAtTime(18, t + 0.65 * power);
    sg.gain.setValueAtTime(0.55 * atten, t);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.85 * power);
    sub.connect(sg);
    sg.connect(this.masterGain);
    sub.start(t);
    sub.stop(t + 0.9 * power);

    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(1600, t);
    f.frequency.exponentialRampToValueAtTime(110, t + 1.1 * power);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.52 * atten, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 1.3 * power);
    n.connect(f);
    f.connect(ng);
    ng.connect(this.masterGain);
    n.start(t);
    n.stop(t + 1.35 * power);
  }

  public playPenetrationHit(isCrit = false): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(isCrit ? 620 : 420, t);
    osc.frequency.exponentialRampToValueAtTime(110, t + 0.14);
    g.gain.setValueAtTime(isCrit ? 0.24 : 0.17, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.2);
  }

  public playRicochet(): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    // Iconic metallic shell deflection whistle!
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1850 + Math.random() * 450, t);
    osc.frequency.exponentialRampToValueAtTime(520, t + 0.42);
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.48);

    const ping = this.ctx.createOscillator();
    const pg = this.ctx.createGain();
    ping.type = 'triangle';
    ping.frequency.setValueAtTime(3200, t);
    ping.frequency.exponentialRampToValueAtTime(1100, t + 0.14);
    pg.gain.setValueAtTime(0.16, t);
    pg.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    ping.connect(pg);
    pg.connect(this.masterGain);
    ping.start(t);
    ping.stop(t + 0.18);
  }

  public playPlayerHit(heavy = false): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(heavy ? 140 : 190, t);
    osc.frequency.exponentialRampToValueAtTime(36, t + 0.28);
    g.gain.setValueAtTime(heavy ? 0.36 : 0.24, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.35);

    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 620;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.32, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    n.connect(f);
    f.connect(ng);
    ng.connect(this.masterGain);
    n.start(t);
    n.stop(t + 0.28);
  }

  public playSmokeLaunch(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    for (let i = 0; i < 4; i++) {
      const dt = i * 0.06;
      const pop = this.ctx.createOscillator();
      const pg = this.ctx.createGain();
      pop.type = 'sine';
      pop.frequency.setValueAtTime(220, t + dt);
      pop.frequency.exponentialRampToValueAtTime(65, t + dt + 0.08);
      pg.gain.setValueAtTime(0.18, t + dt);
      pg.gain.exponentialRampToValueAtTime(0.001, t + dt + 0.09);
      pop.connect(pg);
      pg.connect(this.masterGain);
      pop.start(t + dt);
      pop.stop(t + dt + 0.1);
    }
    const hiss = this.ctx.createBufferSource();
    hiss.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 1600;
    const hg = this.ctx.createGain();
    hg.gain.setValueAtTime(0.001, t + 0.2);
    hg.gain.linearRampToValueAtTime(0.12, t + 0.45);
    hg.gain.exponentialRampToValueAtTime(0.001, t + 1.8);
    hiss.connect(f);
    f.connect(hg);
    hg.connect(this.masterGain);
    hiss.start(t + 0.2);
    hiss.stop(t + 1.85);
  }

  public playClick(freq = 780): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.06, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
    o.connect(g);
    g.connect(this.masterGain);
    o.start(t);
    o.stop(t + 0.05);
  }

  public playRadioAlert(): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    [660, 880, 660].forEach((freq, idx) => {
      const o = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      o.type = 'sine';
      const s = t + idx * 0.11;
      o.frequency.setValueAtTime(freq, s);
      g.gain.setValueAtTime(0.075, s);
      g.gain.exponentialRampToValueAtTime(0.001, s + 0.09);
      o.connect(g);
      g.connect(this.masterGain!);
      o.start(s);
      o.stop(s + 0.1);
    });
  }

  public playActiveReloadSuccess(): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    // Snappy steel breech bolt double-lock + harmonic overcharge chime
    [
      [420, 0, 0.08, 0.18, 'triangle'],
      [880, 0.04, 0.16, 0.12, 'sine'],
      [1320, 0.08, 0.24, 0.09, 'sine'],
    ].forEach(([freq, delay, dur, vol, type]) => {
      const o = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      o.type = type as OscillatorType;
      o.frequency.setValueAtTime(freq as number, t + (delay as number));
      g.gain.setValueAtTime(vol as number, t + (delay as number));
      g.gain.exponentialRampToValueAtTime(
        0.001,
        t + (delay as number) + (dur as number)
      );
      o.connect(g);
      g.connect(this.masterGain!);
      o.start(t + (delay as number));
      o.stop(t + (delay as number) + (dur as number) + 0.02);
    });
  }

  public playActiveReloadFail(): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(165, t);
    o.frequency.linearRampToValueAtTime(92, t + 0.18);
    g.gain.setValueAtTime(0.14, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    o.connect(g);
    g.connect(this.masterGain);
    o.start(t);
    o.stop(t + 0.22);
  }

  public playKillChime(streak: number): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    // Rising Battlefield/War-Thunder-inspired harmonic kill confirmation
    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
    const base = pentatonic[Math.min(pentatonic.length - 1, Math.max(0, streak - 1))];
    [1, 1.5].forEach((mul, idx) => {
      const o = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      o.type = 'triangle';
      const start = t + idx * 0.055;
      o.frequency.setValueAtTime(base * mul, start);
      g.gain.setValueAtTime(idx === 0 ? 0.14 : 0.1, start);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.34);
      o.connect(g);
      g.connect(this.masterGain!);
      o.start(start);
      o.stop(start + 0.36);
    });
  }

  public playAmmoRack(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    // Violent ammo carousel cook-off roaring jet burst
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(920, t);
    f.frequency.exponentialRampToValueAtTime(240, t + 0.95);
    f.Q.value = 1.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.42, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.0);
    n.connect(f);
    f.connect(g);
    g.connect(this.masterGain);
    n.start(t);
    n.stop(t + 1.05);
  }

  public playMedalUnlock(): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    [440, 554.37, 659.25, 880].forEach((freq, i) => {
      const o = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      o.type = 'triangle';
      const s = t + i * 0.075;
      o.frequency.setValueAtTime(freq, s);
      g.gain.setValueAtTime(0.11, s);
      g.gain.exponentialRampToValueAtTime(0.001, s + 0.55);
      o.connect(g);
      g.connect(this.masterGain!);
      o.start(s);
      o.stop(s + 0.58);
    });
  }

  public playRadioSquelch(isEnemy = false): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = isEnemy ? 1350 : 2100;
    f.Q.value = 3.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.045, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
    n.connect(f);
    f.connect(g);
    g.connect(this.masterGain);
    n.start(t);
    n.stop(t + 0.08);
  }

  public playSalvagePickup(): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    [587.33, 880].forEach((freq, i) => {
      const o = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      o.type = 'sine';
      const s = t + i * 0.06;
      o.frequency.setValueAtTime(freq, s);
      g.gain.setValueAtTime(0.11, s);
      g.gain.exponentialRampToValueAtTime(0.001, s + 0.24);
      o.connect(g);
      g.connect(this.masterGain!);
      o.start(s);
      o.stop(s + 0.26);
    });
  }

  public playTurbineBoost(): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sawtooth';
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 3.5;
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(480, t + 0.65);
    o.frequency.exponentialRampToValueAtTime(220, t + 2.4);
    f.frequency.setValueAtTime(420, t);
    f.frequency.exponentialRampToValueAtTime(1600, t + 0.8);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.095, t + 0.25);
    g.gain.exponentialRampToValueAtTime(0.001, t + 2.5);
    o.connect(f);
    f.connect(g);
    g.connect(this.masterGain);
    o.start(t);
    o.stop(t + 2.55);
  }

  public dispose(): void {
    try {
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
  }
}
