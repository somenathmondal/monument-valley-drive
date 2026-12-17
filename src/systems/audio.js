// Procedural Web Audio API Vintage V8 Engine + Desert Gravel Drift SFX (zero external audio files!)
export class EngineAudio {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.master = null;
    this.osc1 = null;
    this.osc2 = null;
    this.engineFilter = null;
    this.gravelGain = null;
    this.gravelFilter = null;
  }

  toggle() {
    if (!this.ctx) {
      this._init();
    }
    this.enabled = !this.enabled;
    if (this.ctx.state === 'suspended' && this.enabled) {
      this.ctx.resume();
    }
    if (this.master) {
      this.master.gain.setTargetAtTime(this.enabled ? 0.22 : 0.0, this.ctx.currentTime, 0.06);
    }
    return this.enabled;
  }

  _init() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx();

    this.master = this.ctx.createGain();
    this.master.gain.value = 0.0;
    this.master.connect(this.ctx.destination);

    // Warm dual-oscillator V8 rumble
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 180;
    this.engineFilter.Q.value = 2.4;

    const engineGain = this.ctx.createGain();
    engineGain.gain.value = 0.55;
    this.engineFilter.connect(engineGain);
    engineGain.connect(this.master);

    this.osc1 = this.ctx.createOscillator();
    this.osc1.type = 'sawtooth';
    this.osc1.frequency.value = 44;
    this.osc1.connect(this.engineFilter);

    this.osc2 = this.ctx.createOscillator();
    this.osc2.type = 'triangle';
    this.osc2.frequency.value = 88.5;
    this.osc2.connect(this.engineFilter);

    this.osc1.start();
    this.osc2.start();

    // Filtered noise for desert gravel tire hiss & drift skid
    const bufLen = this.ctx.sampleRate * 2;
    const noiseBuf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < bufLen; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.06 * white) / 1.06;
      data[i] = last * 3.0;
    }

    const noiseSrc = this.ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    noiseSrc.loop = true;

    this.gravelFilter = this.ctx.createBiquadFilter();
    this.gravelFilter.type = 'bandpass';
    this.gravelFilter.frequency.value = 900;
    this.gravelFilter.Q.value = 1.1;

    this.gravelGain = this.ctx.createGain();
    this.gravelGain.gain.value = 0.0;

    noiseSrc.connect(this.gravelFilter);
    this.gravelFilter.connect(this.gravelGain);
    this.gravelGain.connect(this.master);
    noiseSrc.start();
  }

  update(truck) {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const absSpeed = Math.abs(truck.speed);
    const norm = Math.min(1, absSpeed / 32);

    // Sawtooth V8 pitch & cutoff sweep with gear shifts feel
    const gearMod = (norm * 3.6) % 1.0;
    const baseHz = 40 + norm * 52 + gearMod * 18 + (truck.isBoosting ? 18 : 0);
    this.osc1.frequency.setTargetAtTime(baseHz, now, 0.04);
    this.osc2.frequency.setTargetAtTime(baseHz * 1.98, now, 0.04);
    this.engineFilter.frequency.setTargetAtTime(160 + norm * 420 + (truck.isBoosting ? 240 : 0), now, 0.05);

    // Gravel tire hiss scales with speed + drift slip
    const gravelLevel = Math.min(0.65, absSpeed * 0.011 + truck.slipIntensity * 0.42);
    this.gravelGain.gain.setTargetAtTime(gravelLevel, now, 0.05);
    this.gravelFilter.frequency.setTargetAtTime(750 + truck.slipIntensity * 1100, now, 0.05);
  }
}
