// Synthesized Web Audio feedback cues (no external audio files needed)
// Works cleanly on iOS Path Browser / Bluefy once unlocked by a user gesture.

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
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

  playReady() {
    // Crisp three-note warm chord when chamber reaches target temperature
    this._tone(587.33, 0, 0.22, 0.09, 'sine');
    this._tone(739.99, 0.12, 0.24, 0.09, 'sine');
    this._tone(880.0, 0.24, 0.42, 0.11, 'sine');
    if (navigator.vibrate) {
      try { navigator.vibrate([90, 60, 140]); } catch {}
    }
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
