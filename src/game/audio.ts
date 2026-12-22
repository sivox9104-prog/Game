import { sliderToGain } from './rules';

/**
 * Procedural Web Audio engine following the saved audio-design skill:
 * - Bus graph: Master <- SFX, Master <- Ambience
 * - Quadratic slider-to-gain mapping (mute at 0)
 * - Small pitch variation (±8%) to prevent machine-gun repetition
 * - Clean AudioContext unlock, pause silencing, and zero duplicate loops
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private droneOsc: OscillatorNode | null = null;
  private droneSubOsc: OscillatorNode | null = null;
  private muted = false;
  private sfxSlider = 0.75;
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
      this.ambienceGain = this.ctx.createGain();

      // Safety compressor/limiter on Master to prevent clipping on busy waves
      const limiter = this.ctx.createDynamicsCompressor();
      limiter.threshold.value = -6;
      limiter.knee.value = 12;
      limiter.ratio.value = 8;
      limiter.attack.value = 0.004;
      limiter.release.value = 0.12;

      this.sfxGain.connect(this.masterGain);
      this.ambienceGain.connect(this.masterGain);
      this.masterGain.connect(limiter);
      limiter.connect(this.ctx.destination);

      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
      this.applyVolumes();
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyVolumes();
  }

  public setSfxVolume(slider01: number): void {
    this.sfxSlider = slider01;
    this.applyVolumes();
  }

  public setGameplayActive(active: boolean): void {
    this.active = active;
    if (!this.ctx || !this.ambienceGain) return;
    if (active) {
      this.startAmbience();
    }
    const now = this.ctx.currentTime;
    const target = active && !this.muted ? sliderToGain(this.sfxSlider) * 0.065 : 0;
    this.ambienceGain.gain.cancelScheduledValues(now);
    this.ambienceGain.gain.setTargetAtTime(target, now, 0.12);
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.masterGain || !this.sfxGain || !this.ambienceGain) return;
    const now = this.ctx.currentTime;
    const gain = this.muted ? 0 : sliderToGain(this.sfxSlider);
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.85, now, 0.03);
    this.sfxGain.gain.cancelScheduledValues(now);
    this.sfxGain.gain.setTargetAtTime(gain, now, 0.02);
    this.ambienceGain.gain.cancelScheduledValues(now);
    this.ambienceGain.gain.setTargetAtTime(
      this.active && !this.muted ? gain * 0.065 : 0,
      now,
      0.1,
    );
  }

  private startAmbience(): void {
    if (!this.ctx || !this.ambienceGain || this.droneOsc) return;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 260;

    this.droneOsc = this.ctx.createOscillator();
    this.droneOsc.type = 'triangle';
    this.droneOsc.frequency.value = 110; // A2 warm sandstone resonance

    this.droneSubOsc = this.ctx.createOscillator();
    this.droneSubOsc.type = 'sine';
    this.droneSubOsc.frequency.value = 164.81; // E3 fifth

    const subGain = this.ctx.createGain();
    subGain.gain.value = 0.45;

    this.droneOsc.connect(filter);
    this.droneSubOsc.connect(subGain);
    subGain.connect(filter);
    filter.connect(this.ambienceGain);

    this.droneOsc.start();
    this.droneSubOsc.start();
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.6);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private randPitch(range = 0.08): number {
    return 1 + (Math.random() * 2 - 1) * range;
  }

  private canPlay(): boolean {
    return !!this.ctx && !!this.sfxGain && !this.muted && this.ctx.state === 'running';
  }

  public playSlash(): void {
    if (!this.canPlay() || !this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const p = this.randPitch(0.09);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400 * p, now);
    filter.frequency.exponentialRampToValueAtTime(420 * p, now + 0.12);
    filter.Q.value = 2.2;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.15);

    // Subtle brass blade ring
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520 * p, now);
    osc.frequency.exponentialRampToValueAtTime(240 * p, now + 0.09);
    const oGain = this.ctx.createGain();
    oGain.gain.setValueAtTime(0.08, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(oGain);
    oGain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  public playDash(): void {
    if (!this.canPlay() || !this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const p = this.randPitch(0.08);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(650 * p, now);
    filter.frequency.exponentialRampToValueAtTime(240 * p, now + 0.16);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.2, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.18);
  }

  public playHit(heavy = false): void {
    if (!this.canPlay() || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const p = this.randPitch(0.08);

    const osc = this.ctx.createOscillator();
    osc.type = heavy ? 'sawtooth' : 'square';
    osc.frequency.setValueAtTime((heavy ? 185 : 230) * p, now);
    osc.frequency.exponentialRampToValueAtTime(52 * p, now + (heavy ? 0.14 : 0.09));

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = heavy ? 680 : 900;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(heavy ? 0.34 : 0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.16 : 0.1));

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + (heavy ? 0.17 : 0.11));
  }

  public playDeflect(): void {
    if (!this.canPlay() || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const p = this.randPitch(0.05);
    const freqs = [880 * p, 1318.5 * p, 1760 * p];
    for (let i = 0; i < freqs.length; i++) {
      const osc = this.ctx.createOscillator();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freqs[i], now + i * 0.012);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.18 / (i + 1), now + i * 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now + i * 0.012);
      osc.stop(now + 0.38);
    }
  }

  public playShatter(): void {
    if (!this.canPlay() || !this.ctx || !this.sfxGain) return;
    this.playHit(true);
    const now = this.ctx.currentTime;
    const notes = [587.3, 880, 1174.6];
    for (let i = 0; i < notes.length; i++) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(notes[i], now + i * 0.025);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.15, now + i * 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28 + i * 0.03);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now + i * 0.025);
      osc.stop(now + 0.34);
    }
  }

  public playTelegraph(kind: 'archer' | 'charger' | 'bomber'): void {
    if (!this.canPlay() || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    if (kind === 'archer') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(840, now + 0.28);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.32);
    } else if (kind === 'charger') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(110, now);
      osc.frequency.exponentialRampToValueAtTime(75, now + 0.26);
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 320;
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.3);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(300, now);
      osc.frequency.exponentialRampToValueAtTime(190, now + 0.2);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.24);
    }
  }

  public playPickup(combo: number): void {
    if (!this.canPlay() || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66];
    const f = pentatonic[Math.min(combo, pentatonic.length - 1)];
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f, now);
    osc.frequency.exponentialRampToValueAtTime(f * 1.25, now + 0.08);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public playPlayerHurt(): void {
    if (!this.canPlay() || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.22);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 460;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.36, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  public playWaveClear(): void {
    if (!this.canPlay() || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const chord = [440, 554.37, 659.25, 880];
    chord.forEach((f, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.075);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now + idx * 0.075);
      gain.gain.linearRampToValueAtTime(0.14, now + idx * 0.075 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.075 + 0.5);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now + idx * 0.075);
      osc.stop(now + idx * 0.075 + 0.52);
    });
  }

  public playDefeat(): void {
    if (!this.canPlay() || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const notes = [329.63, 293.66, 220, 164.81];
    notes.forEach((f, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.11);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.16, now + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.11 + 0.36);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.38);
    });
  }

  public playUiClick(): void {
    if (!this.canPlay() || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.04);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  public dispose(): void {
    if (this.droneOsc) {
      try {
        this.droneOsc.stop();
      } catch {
        // already stopped
      }
      this.droneOsc = null;
    }
    if (this.droneSubOsc) {
      try {
        this.droneSubOsc.stop();
      } catch {
        // already stopped
      }
      this.droneSubOsc = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
