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
      case 'discard_land':
        this._tone(410, 0.055, { endFreq: 250, type: 'triangle', volume: 0.055 });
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
      case 'select':
        this._tone(620, 0.035, { endFreq: 760, type: 'sine', volume: 0.045 });
        break;
      case 'bid':
        this._tone(440, 0.08, { type: 'triangle', volume: 0.075 });
        this._tone(587, 0.12, { delay: 0.07, type: 'triangle', volume: 0.085 });
        break;
      case 'pass':
        this._tone(260, 0.06, { endFreq: 190, type: 'sine', volume: 0.055 });
        break;
      case 'combo':
        this._tone(440, 0.075, { delay: 0, type: 'triangle', volume: 0.08 });
        this._tone(554, 0.075, { delay: 0.055, type: 'triangle', volume: 0.085 });
        this._tone(659, 0.13, { delay: 0.11, type: 'triangle', volume: 0.095 });
        break;
      case 'bomb':
        this._tone(150, 0.22, { endFreq: 62, type: 'sawtooth', volume: 0.11 });
        this._tone(330, 0.12, { delay: 0.04, type: 'triangle', volume: 0.085 });
        this._tone(440, 0.16, { delay: 0.1, type: 'triangle', volume: 0.09 });
        break;
      case 'rocket':
        this._tone(320, 0.18, { endFreq: 1180, type: 'triangle', volume: 0.09 });
        this._tone(130, 0.28, { delay: 0.14, endFreq: 55, type: 'sawtooth', volume: 0.12 });
        this._tone(880, 0.22, { delay: 0.18, type: 'triangle', volume: 0.095 });
        break;
      case 'alarm':
        this._tone(740, 0.09, { delay: 0, type: 'triangle', volume: 0.095 });
        this._tone(988, 0.15, { delay: 0.09, type: 'triangle', volume: 0.105 });
        break;
      case 'dice':
        this._tone(320, 0.035, { delay: 0, endFreq: 250, type: 'triangle', volume: 0.065 });
        this._tone(440, 0.035, { delay: 0.055, endFreq: 360, type: 'sine', volume: 0.06 });
        this._tone(540, 0.04, { delay: 0.11, endFreq: 480, type: 'triangle', volume: 0.075 });
        break;
      case 'gavel':
        this._tone(190, 0.09, { delay: 0, endFreq: 110, type: 'triangle', volume: 0.11 });
        this._tone(620, 0.045, { delay: 0, type: 'sine', volume: 0.045 });
        this._tone(185, 0.12, { delay: 0.11, endFreq: 105, type: 'triangle', volume: 0.12 });
        break;
      case 'cash':
        this._tone(880, 0.09, { delay: 0, type: 'sine', volume: 0.08 });
        this._tone(1318, 0.2, { delay: 0.075, type: 'triangle', volume: 0.095 });
        break;
      case 'boss_slam':
        this._tone(140, 0.24, { delay: 0, endFreq: 58, type: 'sawtooth', volume: 0.11 });
        this._tone(440, 0.14, { delay: 0.03, type: 'triangle', volume: 0.085 });
        this._tone(554, 0.15, { delay: 0.07, type: 'triangle', volume: 0.085 });
        this._tone(659, 0.22, { delay: 0.11, type: 'triangle', volume: 0.095 });
        break;
      case 'stop_slam':
        this._tone(587, 0.08, { delay: 0, type: 'square', volume: 0.055 });
        this._tone(293, 0.18, { delay: 0.075, endFreq: 220, type: 'triangle', volume: 0.095 });
        break;
      case 'recruit':
        this._tone(392, 0.08, { delay: 0, type: 'triangle', volume: 0.08 });
        this._tone(494, 0.08, { delay: 0.07, type: 'triangle', volume: 0.085 });
        this._tone(659, 0.18, { delay: 0.14, type: 'triangle', volume: 0.095 });
        break;
      case 'travel':
        this._tone(740, 0.19, { delay: 0, endFreq: 370, type: 'sine', volume: 0.075 });
        break;
      default:
        break;
    }
  }
}

export const sfx = new SoundFX();
