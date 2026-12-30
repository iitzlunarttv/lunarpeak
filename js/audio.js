// Synthesized Web Audio feedback cues (no external audio files needed)
// Supports 5 customizable Ready Chime sound packs + achievement fanfare!

export const CHIME_PACKS = [
  { id: 'lunar',   label: 'Lunar Bell' },
  { id: 'crystal', label: 'Soft Crystal' },
  { id: 'sub',     label: 'Sub Bass Pulse' },
  { id: 'arcade',  label: 'Arcade Coin' },
  { id: 'zen',     label: 'Zen Bowl' },
];

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.pack = 'lunar';
  }

  unlock() {
    if (!this.ctx && (window.AudioContext || window.webkitAudioContext)) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new Ctx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
  }

  setPack(packId) {
    this.pack = CHIME_PACKS.some((p) => p.id === packId) ? packId : 'lunar';
  }

  _tone(freq, startOffset, duration, volume = 0.08, type = 'sine') {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime + startOffset;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playTap() {
    this._tone(520, 0, 0.045, 0.03, 'triangle');
  }

  playStart() {
    this._tone(440, 0, 0.12, 0.06, 'sine');
    this._tone(659.25, 0.1, 0.18, 0.07, 'sine');
  }

  _vibrate(pattern) {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    try { navigator.vibrate(pattern); } catch {}
  }

  playReady(overridePack = null) {
    const pack = overridePack || this.pack;
    if (pack === 'crystal') {
      this._tone(1046.5, 0, 0.22, 0.07, 'sine');
      this._tone(1318.5, 0.09, 0.26, 0.07, 'sine');
      this._tone(1567.98, 0.18, 0.45, 0.08, 'triangle');
    } else if (pack === 'sub') {
      this._tone(146.83, 0, 0.22, 0.14, 'sine');
      this._tone(220.0, 0.16, 0.34, 0.13, 'triangle');
      this._tone(293.66, 0.28, 0.4, 0.1, 'sine');
    } else if (pack === 'arcade') {
      this._tone(987.77, 0, 0.08, 0.08, 'square');
      this._tone(1318.51, 0.08, 0.26, 0.08, 'square');
    } else if (pack === 'zen') {
      this._tone(396, 0, 0.75, 0.09, 'sine');
      this._tone(594, 0.04, 0.65, 0.05, 'sine');
      this._tone(792, 0.1, 0.5, 0.03, 'triangle');
    } else {
      // Default Lunar Bell
      this._tone(587.33, 0, 0.22, 0.09, 'sine');
      this._tone(739.99, 0.12, 0.24, 0.09, 'sine');
      this._tone(880.0, 0.24, 0.42, 0.11, 'sine');
    }
    this._vibrate([90, 60, 140]);
  }

  playUnlock() {
    // Golden rising fanfare when an achievement unlocks a color or theme
    this._tone(523.25, 0, 0.14, 0.08, 'triangle');
    this._tone(659.25, 0.1, 0.14, 0.08, 'triangle');
    this._tone(783.99, 0.2, 0.16, 0.09, 'triangle');
    this._tone(1046.5, 0.31, 0.42, 0.1, 'sine');
    this._vibrate([60, 40, 60, 40, 120]);
  }

  playBoost() {
    this._tone(698.46, 0, 0.09, 0.06, 'triangle');
    this._tone(880.0, 0.08, 0.14, 0.07, 'triangle');
  }

  playStop() {
    this._tone(493.88, 0, 0.12, 0.05, 'sine');
    this._tone(329.63, 0.1, 0.2, 0.05, 'sine');
  }
}

export const soundEngine = new SoundEngine();
