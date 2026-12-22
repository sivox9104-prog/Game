/**
 * Landscape-aware DeviceOrientation gyroscope controller for mobile aiming & tilt steering.
 * Supports iOS 13+ permission prompts and neutral-angle calibration.
 */
export interface GyroState {
  supported: boolean;
  active: boolean;
  steerDeg: number; // smoothed tilt angle for vehicle steering
  lookDeltaX: number;
  lookDeltaY: number;
}

export class GyroController {
  private supported = false;
  private active = false;
  private calibrated = false;
  private neutralBeta = 0;
  private neutralGamma = 0;
  private lastBeta = 0;
  private lastGamma = 0;
  private smoothedSteerDeg = 0;
  private pendingLookX = 0;
  private pendingLookY = 0;
  private handler: ((e: DeviceOrientationEvent) => void) | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      this.supported = 'DeviceOrientationEvent' in window;
    }
  }

  public isSupported(): boolean {
    return this.supported;
  }

  public isActive(): boolean {
    return this.active;
  }

  public async enable(): Promise<boolean> {
    if (!this.supported) return false;
    try {
      const DOE = DeviceOrientationEvent as unknown as {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
      if (typeof DOE.requestPermission === 'function') {
        const res = await DOE.requestPermission();
        if (res !== 'granted') return false;
      }
    } catch {
      return false;
    }

    if (this.active) return true;
    this.calibrated = false;
    this.handler = (e: DeviceOrientationEvent) => {
      const beta = e.beta ?? 0;
      const gamma = e.gamma ?? 0;
      const angle =
        (screen.orientation && typeof screen.orientation.angle === 'number'
          ? screen.orientation.angle
          : (window as unknown as { orientation?: number }).orientation) ?? 90;

      // Map physical phone tilt to landscape steering & camera look axes
      const steerRaw = angle === 270 || angle === -90 ? -beta : beta;
      const pitchRaw = angle === 270 || angle === -90 ? gamma : -gamma;

      if (!this.calibrated) {
        this.neutralBeta = steerRaw;
        this.neutralGamma = pitchRaw;
        this.lastBeta = steerRaw;
        this.lastGamma = pitchRaw;
        this.calibrated = true;
        return;
      }

      const relSteer = steerRaw - this.neutralBeta;
      this.smoothedSteerDeg += (relSteer - this.smoothedSteerDeg) * 0.25;

      const dYaw = steerRaw - this.lastBeta;
      const dPitch = pitchRaw - this.lastGamma;
      this.lastBeta = steerRaw;
      this.lastGamma = pitchRaw;

      // Ignore tiny sensor jitter & extreme wrap glitches
      if (Math.abs(dYaw) > 0.08 && Math.abs(dYaw) < 18) {
        this.pendingLookX += dYaw;
      }
      if (Math.abs(dPitch) > 0.08 && Math.abs(dPitch) < 18) {
        this.pendingLookY += dPitch;
      }
    };
    window.addEventListener('deviceorientation', this.handler, true);
    this.active = true;
    return true;
  }

  public disable(): void {
    if (this.handler) {
      window.removeEventListener('deviceorientation', this.handler, true);
      this.handler = null;
    }
    this.active = false;
    this.calibrated = false;
    this.smoothedSteerDeg = 0;
    this.pendingLookX = 0;
    this.pendingLookY = 0;
  }

  public calibrate(): void {
    this.calibrated = false;
    this.smoothedSteerDeg = 0;
  }

  public consume(): GyroState {
    const lx = this.pendingLookX;
    const ly = this.pendingLookY;
    this.pendingLookX = 0;
    this.pendingLookY = 0;
    return {
      supported: this.supported,
      active: this.active,
      steerDeg: this.smoothedSteerDeg,
      lookDeltaX: lx,
      lookDeltaY: ly,
    };
  }
}
