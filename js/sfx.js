const STORAGE_KEY = 'uno_sound_muted';

class SoundFX {
  constructor() {
    this.ctx = null;
    this.muted = false;
    try {
      this.muted = localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      this.muted = false;
    }
  }

  isMuted() {
    return this.muted;
  }

  toggleMute() {
    this.muted = !this.muted;
    try {
      localStorage.setItem(STORAGE_KEY, this.muted ? '1' : '0');
    } catch {
      // ignore storage errors
    }
    if (!this.muted) this.play('tap');
    return this.muted;
  }

  _ensureContext() {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  _tone(freq, duration, options = {}) {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + (options.delay || 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = options.type || 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    if (options.endFreq) {
      osc.frequency.exponentialRampToValueAtTime(options.endFreq, now + duration);
    }
    const peak = options.volume || 0.08;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  play(kind) {
    if (this.muted) return;
    switch (kind) {
      case 'tap':
        this._tone(520, 0.05, { endFreq: 680, volume: 0.05 });
        break;
      case 'play':
        this._tone(340, 0.08, { endFreq: 560, type: 'triangle', volume: 0.09 });
        break;
      case 'draw':
        this._tone(280, 0.08, { endFreq: 470, type: 'triangle', volume: 0.08 });
        this._tone(210, 0.05, { delay: 0.03, type: 'sine', volume: 0.045 });
        break;
      case 'card_land':
        this._tone(520, 0.055, { endFreq: 660, type: 'sine', volume: 0.05 });
        break;
      case 'skip':
        this._tone(520, 0.08, { type: 'square', volume: 0.04 });
        this._tone(340, 0.12, { type: 'square', delay: 0.08, volume: 0.04 });
        break;
      case 'reverse':
        this._tone(392, 0.08, { delay: 0, volume: 0.07 });
        this._tone(523, 0.08, { delay: 0.06, volume: 0.07 });
        this._tone(392, 0.09, { delay: 0.12, volume: 0.06 });
        break;
      case 'reverse_zoom':
        this._tone(330, 0.16, { endFreq: 523, type: 'triangle', volume: 0.065 });
        break;
      case 'reverse_flip':
        this._tone(659, 0.08, { endFreq: 440, type: 'triangle', volume: 0.08 });
        this._tone(523, 0.16, { delay: 0.07, endFreq: 880, type: 'triangle', volume: 0.09 });
        break;
      case 'draw2':
      case 'draw4':
        this._tone(290, 0.1, { type: 'sawtooth', volume: 0.045 });
        this._tone(220, 0.14, { type: 'sawtooth', delay: 0.09, volume: 0.05 });
        break;
      case 'wild':
      case 'wild4':
        this._tone(440, 0.08, { delay: 0, volume: 0.07 });
        this._tone(554, 0.08, { delay: 0.06, volume: 0.07 });
        this._tone(659, 0.13, { delay: 0.12, volume: 0.08 });
        break;
      case 'uno':
        this._tone(587, 0.1, { type: 'triangle', volume: 0.11 });
        this._tone(880, 0.22, { type: 'triangle', delay: 0.09, volume: 0.12 });
        break;
      case 'uno_alert':
        this._tone(659, 0.09, { type: 'triangle', delay: 0, volume: 0.11 });
        this._tone(880, 0.1, { type: 'triangle', delay: 0.08, volume: 0.12 });
        this._tone(1046, 0.24, { type: 'triangle', delay: 0.17, volume: 0.13 });
        break;
      case 'catch':
      case 'challenge_fail':
        this._tone(220, 0.14, { type: 'sawtooth', volume: 0.06 });
        this._tone(165, 0.22, { type: 'sawtooth', delay: 0.12, volume: 0.06 });
        break;
      case 'challenge_win':
        this._tone(523, 0.09, { delay: 0, volume: 0.09 });
        this._tone(659, 0.09, { delay: 0.08, volume: 0.09 });
        this._tone(784, 0.18, { delay: 0.16, volume: 0.1 });
        break;
      case 'round_start':
        this._tone(392, 0.07, { delay: 0, volume: 0.06 });
        this._tone(494, 0.07, { delay: 0.06, volume: 0.06 });
        this._tone(587, 0.12, { delay: 0.12, volume: 0.07 });
        break;
      case 'your_turn':
        this._tone(587, 0.07, { type: 'sine', volume: 0.055 });
        this._tone(784, 0.11, { type: 'sine', delay: 0.07, volume: 0.055 });
        break;
      case 'turn_step':
        this._tone(440, 0.045, { endFreq: 554, type: 'sine', volume: 0.04 });
        break;
      case 'win':
        this._tone(523, 0.12, { delay: 0, volume: 0.09 });
        this._tone(659, 0.12, { delay: 0.1, volume: 0.09 });
        this._tone(784, 0.12, { delay: 0.2, volume: 0.1 });
        this._tone(1046, 0.34, { delay: 0.3, volume: 0.11 });
        break;
      default:
        break;
    }
  }
}

export const sfx = new SoundFX();
