import type { WeatherType } from '../types/terrarium';

/**
 * 100% procedural Web Audio API soundscape synthesizer (zero external audio files).
 * Generates dynamically mixed rain patter, forest wind breeze, daytime birdsong motifs,
 * nighttime cricket chirps, resonant crystal glass chimes, frog water plops, and camera shutter clicks.
 */
export class TerrariumAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private enabled = false;
  private volume = 0.55;
  private nextAmbientEventTime = 0;
  private nextDropTime = 0;

  private initContext() {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0;
    masterGain.connect(ctx.destination);
    this.masterGain = masterGain;

    // Create 3-second seamless pink noise buffer for lush rain & breeze layers
    const bufferSize = ctx.sampleRate * 3;
    const pinkBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const output = pinkBuffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      output[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
      b6 = white * 0.115926;
    }

    // Layer 1: Soft Rain Patter on Glass
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = pinkBuffer;
    rainSrc.loop = true;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 1400;
    rainFilter.Q.value = 0.65;
    const rainGain = ctx.createGain();
    rainGain.gain.value = 0;
    rainSrc.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(masterGain);
    rainSrc.start();
    this.rainFilter = rainFilter;
    this.rainGain = rainGain;

    // Layer 2: Gentle Woodland Wind Breeze
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = pinkBuffer;
    windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 340;
    windFilter.Q.value = 1.6;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.05;
    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(masterGain);
    windSrc.start();
    this.windFilter = windFilter;
    this.windGain = windGain;
  }

  public setEnabled(enabled: boolean, volume: number) {
    this.enabled = enabled;
    this.volume = volume;
    if (enabled) {
      this.initContext();
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
    }
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(enabled ? volume * 0.72 : 0, now, 0.18);
    }
  }

  public setVolume(volume: number) {
    this.volume = volume;
    if (this.ctx && this.masterGain && this.enabled) {
      this.masterGain.gain.setTargetAtTime(volume * 0.72, this.ctx.currentTime, 0.12);
    }
  }

  /** Called each frame to smoothly modulate soundscape with live simulation state */
  public update(elapsed: number, weather: WeatherType, windStrength: number, nightFactor: number) {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    const rainTarget = weather === 'storm' ? 0.55 : weather === 'rain' ? 0.34 : weather === 'mist' ? 0.05 : 0;
    if (this.rainGain && this.rainFilter) {
      this.rainGain.gain.setTargetAtTime(rainTarget, now, 0.45);
      this.rainFilter.frequency.setTargetAtTime(weather === 'storm' ? 1150 : 1750, now, 0.4);
    }

    if (this.windGain && this.windFilter) {
      const breezeLevel = 0.06 + windStrength * 0.22 + (weather === 'storm' ? 0.18 : 0);
      this.windGain.gain.setTargetAtTime(breezeLevel, now, 0.5);
      const sweepFreq = 240 + windStrength * 260 + Math.sin(elapsed * 0.35) * 85;
      this.windFilter.frequency.setTargetAtTime(sweepFreq, now, 0.35);
    }

    // Stochastic glass droplet pings during rain or mist
    if ((weather === 'rain' || weather === 'storm' || weather === 'mist') && now >= this.nextDropTime) {
      this.triggerDropletPing(weather === 'storm' ? 0.07 : 0.045);
      const interval = weather === 'storm' ? 0.18 + Math.random() * 0.35 : weather === 'rain' ? 0.35 + Math.random() * 0.65 : 1.4 + Math.random() * 2.4;
      this.nextDropTime = now + interval;
    }

    // Diurnal ambient wildlife motifs: birdsong by day, crickets by night
    if (now >= this.nextAmbientEventTime) {
      if (nightFactor > 0.52) {
        this.triggerCricketChirp(nightFactor);
        this.nextAmbientEventTime = now + 1.8 + Math.random() * 2.8;
      } else if (weather !== 'storm') {
        this.triggerBirdsongMotif(1 - nightFactor);
        this.nextAmbientEventTime = now + 3.2 + Math.random() * 5.2;
      } else {
        this.nextAmbientEventTime = now + 2.5;
      }
    }
  }

  private triggerDropletPing(gainLevel: number) {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const baseFreq = 1100 + Math.random() * 1400;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.42, now + 0.045);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gainLevel, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  private triggerCricketChirp(intensity: number) {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const pulses = 3 + Math.floor(Math.random() * 2);
    const pitch = 3950 + Math.random() * 480;

    for (let i = 0; i < pulses; i++) {
      const t = now + i * 0.075;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(pitch, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.022 * intensity, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.06);
    }
  }

  private triggerBirdsongMotif(intensity: number) {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const notes = [1760, 2093, 2349, 2637];
    const startNote = notes[Math.floor(Math.random() * notes.length)];
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.19;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(startNote * (i === 0 ? 1 : 1.18), t);
      osc.frequency.exponentialRampToValueAtTime(startNote * (i === 0 ? 1.24 : 0.94), t + 0.13);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.026 * intensity, t + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.17);
    }
  }

  /** Resonant antique crystal glass tap sound when user clicks on the Wardian case */
  public playGlassTap() {
    if (!this.enabled || !this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const partials = [1480, 2960, 4120];
    partials.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq + (Math.random() - 0.5) * 35, now);
      const amp = idx === 0 ? 0.08 : idx === 1 ? 0.038 : 0.016;
      const decay = idx === 0 ? 0.48 : 0.22;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(amp, now + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, now + decay);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + decay + 0.02);
    });
  }

  /** Delicate water droplet plop when a micro frog leaps near the woodland pool */
  public playFrogPlop() {
    if (!this.enabled || !this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(360, now);
    osc.frequency.exponentialRampToValueAtTime(790, now + 0.07);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.065, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  /** Crisp camera shutter click on PNG snapshot */
  public playShutterClick() {
    if (!this.enabled || !this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1250, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.035);
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  public dispose() {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.masterGain = null;
    }
  }
}
