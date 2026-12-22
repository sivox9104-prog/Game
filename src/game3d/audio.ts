import { sliderToGain } from '../game/rules';
import { WeaponId } from './types';

/**
 * Procedural Web Audio Engine for Bayside City 3D:
 * - Bus graph: Master <- SFX, Engine, Siren, Ambience
 * - Continuous RPM-scaled engine purr
 * - Distance-attenuated two-tone police siren
 * - Per-weapon gunfire synthesis + reload clack + horn + collisions + city breeze
 */
export class CityAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private sirenGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private engineOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private sirenOsc: OscillatorNode | null = null;
  private ambienceSrc: AudioBufferSourceNode | null = null;
  private trafficSrc: AudioBufferSourceNode | null = null;
  private rainSrc: AudioBufferSourceNode | null = null;
  private rainGain: GainNode | null = null;
  private screechSrc: AudioBufferSourceNode | null = null;
  private screechGain: GainNode | null = null;

  private muted = false;
  private sfxSlider = 0.75;
  private sirenPhase = 0;
  private active = false;

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.engineGain = this.ctx.createGain();
      this.sirenGain = this.ctx.createGain();
      this.ambienceGain = this.ctx.createGain();
      this.rainGain = this.ctx.createGain();
      this.screechGain = this.ctx.createGain();

      const limiter = this.ctx.createDynamicsCompressor();
      limiter.threshold.value = -5;
      limiter.ratio.value = 8;

      this.sfxGain.connect(this.masterGain);
      this.engineGain.connect(this.masterGain);
      this.sirenGain.connect(this.masterGain);
      this.ambienceGain.connect(this.masterGain);
      this.rainGain.connect(this.masterGain);
      this.screechGain.connect(this.masterGain);
      this.masterGain.connect(limiter);
      limiter.connect(this.ctx.destination);

      this.engineGain.gain.value = 0;
      this.sirenGain.gain.value = 0;
      this.ambienceGain.gain.value = 0;
      this.rainGain.gain.value = 0;
      this.screechGain.gain.value = 0;

      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
      this.startLoops();
      this.applyVolumes();
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * 2.0);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  private startLoops(): void {
    if (
      !this.ctx ||
      !this.engineGain ||
      !this.sirenGain ||
      !this.ambienceGain ||
      !this.rainGain ||
      !this.screechGain ||
      !this.noiseBuffer
    )
      return;

    // Dual-harmonic vehicle engine oscillator (smooth rumble + sport harmonic)
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 200;
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 54;
    this.engineSubOsc = this.ctx.createOscillator();
    this.engineSubOsc.type = 'triangle';
    this.engineSubOsc.frequency.value = 27;
    this.engineOsc.connect(this.engineFilter);
    this.engineSubOsc.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineOsc.start();
    this.engineSubOsc.start();

    // Continuous police siren oscillator (modulated in updateLoops)
    const sirenFilter = this.ctx.createBiquadFilter();
    sirenFilter.type = 'bandpass';
    sirenFilter.frequency.value = 820;
    sirenFilter.Q.value = 2.0;
    this.sirenOsc = this.ctx.createOscillator();
    this.sirenOsc.type = 'triangle';
    this.sirenOsc.frequency.value = 640;
    this.sirenOsc.connect(sirenFilter);
    sirenFilter.connect(this.sirenGain);
    this.sirenOsc.start();

    // Coastal wind / breeze bed
    this.ambienceSrc = this.ctx.createBufferSource();
    this.ambienceSrc.buffer = this.noiseBuffer;
    this.ambienceSrc.loop = true;
    const ambFilter = this.ctx.createBiquadFilter();
    ambFilter.type = 'bandpass';
    ambFilter.frequency.value = 290;
    ambFilter.Q.value = 0.65;
    this.ambienceSrc.connect(ambFilter);
    ambFilter.connect(this.ambienceGain);
    this.ambienceSrc.start();

    // Distant urban traffic rumble hum
    this.trafficSrc = this.ctx.createBufferSource();
    this.trafficSrc.buffer = this.noiseBuffer;
    this.trafficSrc.loop = true;
    const trafficFilter = this.ctx.createBiquadFilter();
    trafficFilter.type = 'lowpass';
    trafficFilter.frequency.value = 115;
    this.trafficSrc.connect(trafficFilter);
    trafficFilter.connect(this.ambienceGain);
    this.trafficSrc.start();

    // Rain patter filtered noise bed (ramped smoothly during rain weather)
    this.rainSrc = this.ctx.createBufferSource();
    this.rainSrc.buffer = this.noiseBuffer;
    this.rainSrc.loop = true;
    const rainFilter = this.ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 1850;
    rainFilter.Q.value = 0.45;
    this.rainSrc.connect(rainFilter);
    rainFilter.connect(this.rainGain);
    this.rainSrc.start();

    // Tire screech / braking squeal
    this.screechSrc = this.ctx.createBufferSource();
    this.screechSrc.buffer = this.noiseBuffer;
    this.screechSrc.loop = true;
    const screechFilter = this.ctx.createBiquadFilter();
    screechFilter.type = 'bandpass';
    screechFilter.frequency.value = 1420;
    screechFilter.Q.value = 5.5;
    this.screechSrc.connect(screechFilter);
    screechFilter.connect(this.screechGain);
    this.screechSrc.start();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyVolumes();
  }

  public setVolume(slider01: number): void {
    this.sfxSlider = slider01;
    this.applyVolumes();
  }

  public setActive(active: boolean): void {
    this.active = active;
    this.applyVolumes();
  }

  public suspend(): void {
    if (this.ctx && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {});
    }
  }

  public resume(): void {
    if (this.ctx && this.ctx.state === 'suspended' && this.active && !this.muted) {
      this.ctx.resume().catch(() => {});
    }
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.masterGain || !this.sfxGain || !this.ambienceGain) return;
    const now = this.ctx.currentTime;
    const g = this.muted ? 0 : sliderToGain(this.sfxSlider);
    this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.85, now, 0.03);
    this.sfxGain.gain.setTargetAtTime(g, now, 0.02);
    this.ambienceGain.gain.setTargetAtTime(this.active ? g * 0.055 : 0, now, 0.14);
    if (!this.active || this.muted) {
      this.engineGain?.gain.setTargetAtTime(0, now, 0.06);
      this.sirenGain?.gain.setTargetAtTime(0, now, 0.06);
      this.rainGain?.gain.setTargetAtTime(0, now, 0.08);
      this.screechGain?.gain.setTargetAtTime(0, now, 0.05);
    }
  }

  public updateLoops(
    dt: number,
    driving: boolean,
    speedRatio: number,
    sirenProximity: number,
    rainAmount = 0,
    tireSlip = 0,
    highRev = false,
  ): void {
    if (!this.ctx || !this.active || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const base = sliderToGain(this.sfxSlider);

    if (this.engineOsc && this.engineSubOsc && this.engineGain && this.engineFilter) {
      // Simulate subtle 4-gear automatic RPM rise/drop curves
      const gearSpeed = (speedRatio * 3.8) % 1;
      const rpm = driving ? 0.35 + speedRatio * 0.45 + gearSpeed * 0.35 : 0;
      const baseHz = highRev ? 68 : 44;
      const spanHz = highRev ? 148 : 96;
      const targetVol = driving ? base * (0.075 + speedRatio * 0.145) : 0;
      const targetFreq = baseHz + rpm * spanHz;
      this.engineGain.gain.setTargetAtTime(targetVol, now, 0.07);
      this.engineOsc.frequency.setTargetAtTime(targetFreq, now, 0.06);
      this.engineSubOsc.frequency.setTargetAtTime(targetFreq * 0.5, now, 0.06);
      this.engineFilter.frequency.setTargetAtTime(160 + rpm * (highRev ? 460 : 320), now, 0.08);
    }

    if (this.sirenOsc && this.sirenGain) {
      if (sirenProximity > 0.02) {
        this.sirenPhase += dt * 1.45;
        const hiLo = Math.sin(this.sirenPhase * Math.PI * 2) > 0;
        const targetSirenFreq = hiLo ? 780 : 590;
        this.sirenOsc.frequency.setTargetAtTime(targetSirenFreq, now, 0.04);
        this.sirenGain.gain.setTargetAtTime(base * 0.13 * sirenProximity, now, 0.08);
      } else {
        this.sirenGain.gain.setTargetAtTime(0, now, 0.12);
      }
    }

    if (this.rainGain) {
      this.rainGain.gain.setTargetAtTime(base * 0.14 * Math.max(0, Math.min(1, rainAmount)), now, 0.25);
    }

    if (this.screechGain) {
      this.screechGain.gain.setTargetAtTime(
        driving ? base * 0.095 * Math.max(0, Math.min(1, tireSlip)) : 0,
        now,
        0.04,
      );
    }
  }

  private canPlay(): boolean {
    return !!this.ctx && !!this.sfxGain && !this.muted && this.ctx.state === 'running';
  }

  public playGunshot(weaponId: WeaponId): void {
    if (!this.canPlay() || !this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const pitchVar = 0.94 + Math.random() * 0.12;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';

    const gain = this.ctx.createGain();
    let dur = 0.16;
    let vol = 0.35;
    let freq = 1000;

    if (weaponId === 'revolver') {
      freq = 680;
      dur = 0.28;
      vol = 0.5;
    } else if (weaponId === 'shotgun') {
      freq = 460;
      dur = 0.36;
      vol = 0.62;
    } else if (weaponId === 'smg') {
      freq = 1400;
      dur = 0.095;
      vol = 0.26;
    } else if (weaponId === 'rifle') {
      freq = 920;
      dur = 0.18;
      vol = 0.38;
    } else if (weaponId === 'sniper') {
      freq = 540;
      dur = 0.48;
      vol = 0.72;
    } else if (weaponId === 'knife') {
      freq = 2200;
      dur = 0.09;
      vol = 0.2;
    }

    filter.frequency.setValueAtTime(freq * pitchVar, now);
    filter.frequency.exponentialRampToValueAtTime(140, now + dur);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + dur + 0.02);

    // Low punch oscillator
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime((weaponId === 'shotgun' ? 140 : 210) * pitchVar, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + dur * 0.7);
    const oGain = this.ctx.createGain();
    oGain.gain.setValueAtTime(vol * 0.55, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.75);
    osc.connect(oGain);
    oGain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + dur * 0.8);
  }

  public playReload(): void {
    if (!this.canPlay() || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    [0, 0.22].forEach((offset, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(i === 0 ? 520 : 780, now + offset);
      osc.frequency.exponentialRampToValueAtTime(220, now + offset + 0.05);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.11, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.06);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.07);
    });
  }

  public playHorn(): void {
    if (!this.canPlay() || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    [349.23, 440].forEach((f) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = f;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1100;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.14, now + 0.02);
      gain.gain.setValueAtTime(0.14, now + 0.3);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.4);
    });
  }

  public playCrash(intensity = 0.7): void {
    if (!this.canPlay() || !this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(620, now);
    filter.frequency.exponentialRampToValueAtTime(90, now + 0.25);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(Math.min(0.45, intensity * 0.4), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.3);
  }

  public playStep(): void {
    if (!this.canPlay() || !this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340 + Math.random() * 90;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.06);
  }

  public playDoorClick(): void {
    if (!this.canPlay() || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(90, now + 0.09);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playHitConfirm(): void {
    if (!this.canPlay() || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.06);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playPickup(): void {
    if (!this.canPlay() || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.06);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.11, now + i * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.14);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now + i * 0.06);
      osc.stop(now + i * 0.06 + 0.16);
    });
  }

  public playExplosion(): void {
    if (!this.canPlay() || !this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(65, now + 0.85);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.75, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.95);

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.55);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.55, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    osc.connect(og);
    og.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.65);
  }

  public playJump(): void {
    if (!this.canPlay() || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(210, now + 0.085);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  public playLand(intensity = 0.6): void {
    if (!this.canPlay() || !this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 240;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.11 * Math.min(1, intensity), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.12);
  }

  public dispose(): void {
    try {
      this.engineOsc?.stop();
      this.engineSubOsc?.stop();
      this.sirenOsc?.stop();
      this.ambienceSrc?.stop();
      this.trafficSrc?.stop();
      this.rainSrc?.stop();
      this.screechSrc?.stop();
    } catch {
      // ignore
    }
    this.ctx?.close().catch(() => {});
    this.ctx = null;
  }
}
