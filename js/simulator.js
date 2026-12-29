// Realistic Offline Hardware Simulator (Peak Pro 3DXL & New Proxy)
// Mirrors the exact PuffcoBleDriver API so users can test every feature without hardware nearby.

import { fToC } from './protocol.js';

export class PuffcoSimulator {
  constructor({ onState, onLog, onDisconnect }) {
    this.onState = onState || (() => {});
    this.onLog = onLog || (() => {});
    this.onDisconnect = onDisconnect || (() => {});
    this.connected = false;
    this._timer = null;
    this._lastTick = Date.now();
    this.state = this._buildInitialState('peakpro');
  }

  _buildInitialState(model) {
    const isProxy = model === 'proxy';
    return {
      connected: true,
      simulated: true,
      protocolLabel: isProxy ? 'SIM • LORAX New Proxy' : 'SIM • LORAX Peak Pro',
      family: isProxy ? 'toad' : 'pikachoid',
      deviceName: isProxy ? 'My New Proxy' : 'Peak Pro 3DXL',
      serialNumber: isProxy ? 'PRX2-88410294-SIM' : 'PP2X-04921853-SIM',
      gitHash: '5652c02',
      chamberType: isProxy ? 'Proxy' : '3DXL',
      chamberTypeId: isProxy ? 4 : 2,
      operatingStateId: 5,
      operatingState: 'Idle',
      heaterTempC: 24.4,
      targetTempC: fToC(505),
      rawHeaterTempC: 24.4,
      heaterPowerW: 0,
      stateElapsedSec: 0,
      stateTotalSec: 0,
      battSoc: 84,
      battVolts: 4.02,
      battTempC: 26.8,
      battChargeState: 'Battery',
      battChargeSource: 'None',
      battEstTimeToFullSec: 0,
      maxBattSoc: 100,
      approxDabsRemaining: 26,
      dabsPerDay: 4.6,
      totalHeatCycles: 418,
      totalHeatCycleTimeSec: 21420,
      tripHeatCycles: 12,
      uptimeSec: 18420,
      selectedProfile: 1,
      stealthMode: false,
      readyModeCycle: -1,
      ledBrightness: [255, 230, 255, 200],
      lanternOn: false,
      lanternRemainingSec: 0,
      lanternColor: { r: 245, g: 158, b: 11, anim: 5 },
      profiles: [
        { index: 0, name: 'Hash Rosin', tempC: fToC(475), timeSec: 50, boostTempC: 5.56, boostTimeSec: 15, intensity: 0.5, color: { r: 56,  g: 189, b: 248, anim: 5 } },
        { index: 1, name: 'Live Resin', tempC: fToC(505), timeSec: 45, boostTempC: 5.56, boostTimeSec: 15, intensity: 1.0, color: { r: 16,  g: 185, b: 129, anim: 1 } },
        { index: 2, name: '3DXL Cloud', tempC: fToC(525), timeSec: 55, boostTempC: 5.56, boostTimeSec: 15, intensity: isProxy ? 1.0 : 1.5, color: { r: 245, g: 158, b: 11,  anim: 6 } },
        { index: 3, name: 'Diamonds',   tempC: fToC(545), timeSec: 45, boostTempC: 8.33, boostTimeSec: 15, intensity: isProxy ? 1.0 : 1.5, color: { r: 244, g: 63,  b: 94,  anim: 7 } },
      ],
    };
  }

  _log(level, msg) {
    this.onLog({ time: new Date(), level, msg });
  }

  _emit() {
    this.onState({
      ...this.state,
      profiles: this.state.profiles.map((p) => ({ ...p, color: { ...p.color } })),
    });
  }

  async connect({ model = 'peakpro' } = {}) {
    this.state = this._buildInitialState(model);
    this.connected = true;
    this.state.connected = true;
    this._lastTick = Date.now();
    this._log('ok', `Demo Simulator connected (${this.state.deviceName} • ${this.state.chamberType}).`);
    this._emit();
    this._startLoop();
  }

  _startLoop() {
    if (this._timer) clearInterval(this._timer);
    this._timer = setInterval(() => this._step(), 250);
  }

  _step() {
    const now = Date.now();
    const dt = Math.min(1.0, (now - this._lastTick) / 1000);
    this._lastTick = now;

    this.state.uptimeSec += dt;

    if (this.state.lanternOn && this.state.lanternRemainingSec > 0) {
      this.state.lanternRemainingSec = Math.max(0, this.state.lanternRemainingSec - dt);
      if (this.state.lanternRemainingSec === 0) this.state.lanternOn = false;
    }

    const st = this.state.operatingState;
    if (st === 'HeatCyclePreheat') {
      const diff = this.state.targetTempC - this.state.heaterTempC;
      // Fast realistic 3DXL ceramic preheat (~28-35°C/s)
      const rate = Math.max(12, Math.min(34, diff * 0.42));
      this.state.heaterTempC += rate * dt;
      this.state.heaterPowerW = Math.min(48, Math.max(14, diff * 0.35));
      this.state.stateElapsedSec += dt;
      this.state.battSoc = Math.max(1, this.state.battSoc - 0.035 * dt);

      if (this.state.heaterTempC >= this.state.targetTempC - 1.2) {
        this.state.heaterTempC = this.state.targetTempC;
        this.state.operatingState = 'HeatCycleActive';
        this.state.operatingStateId = 8;
        this.state.stateElapsedSec = 0;
        const prof = this.state.profiles[this.state.selectedProfile];
        this.state.stateTotalSec = prof ? prof.timeSec : 45;
        this._log('ok', 'Chamber reached target temperature — READY!');
      }
    } else if (st === 'HeatCycleActive') {
      this.state.stateElapsedSec += dt;
      const err = this.state.targetTempC - this.state.heaterTempC;
      // Gentle PID hold with tiny draw-cooling ripple
      const ripple = Math.sin(now / 700) * 0.55;
      this.state.heaterTempC += err * 0.85 * dt + ripple * dt;
      this.state.heaterPowerW = Math.max(4, Math.min(38, 12 + err * 1.4));
      this.state.battSoc = Math.max(1, this.state.battSoc - 0.02 * dt);

      if (this.state.stateElapsedSec >= this.state.stateTotalSec) {
        this.state.operatingState = 'Idle';
        this.state.operatingStateId = 5;
        this.state.heaterPowerW = 0;
        this.state.totalHeatCycles += 1;
        this.state.tripHeatCycles += 1;
        this.state.totalHeatCycleTimeSec += Math.round(this.state.stateTotalSec);
        this.state.approxDabsRemaining = Math.max(0, Math.round((this.state.battSoc / 100) * 32));
        this._log('info', 'Heat cycle completed.');
      }
    } else {
      // Passive cooling back to room ambient (~24°C)
      if (this.state.heaterTempC > 24.5) {
        const cool = (this.state.heaterTempC - 24.4) * 0.09;
        this.state.heaterTempC = Math.max(24.4, this.state.heaterTempC - Math.max(0.8, cool) * dt);
      }
      this.state.heaterPowerW = 0;
    }

    this.state.rawHeaterTempC = this.state.heaterTempC;
    this.state.battVolts = +(3.45 + (this.state.battSoc / 100) * 0.72).toFixed(2);
    this._emit();
  }

  async selectProfile(index) {
    const idx = Math.max(0, Math.min(3, Math.round(index)));
    this.state.selectedProfile = idx;
    this.state.targetTempC = this.state.profiles[idx].tempC;
    this._log('ok', `Selected slot ${idx + 1} (${this.state.profiles[idx].name}).`);
    this._emit();
  }

  async startHeatCycle(profileIndex = this.state.selectedProfile) {
    const idx = Math.max(0, Math.min(3, Math.round(profileIndex)));
    this.state.selectedProfile = idx;
    const prof = this.state.profiles[idx];
    this.state.targetTempC = prof.tempC;
    this.state.stateTotalSec = prof.timeSec;
    this.state.stateElapsedSec = 0;
    this.state.operatingState = 'HeatCyclePreheat';
    this.state.operatingStateId = 7;
    this._log('ok', `Preheating Slot ${idx + 1} (${prof.name})...`);
    this._emit();
  }

  async stopHeatCycle() {
    this.state.operatingState = 'Idle';
    this.state.operatingStateId = 5;
    this.state.stateElapsedSec = 0;
    this.state.heaterPowerW = 0;
    this._log('info', 'Heat cycle aborted.');
    this._emit();
  }

  async boostTemp(deltaC) {
    this.state.targetTempC = Math.min(340, this.state.targetTempC + deltaC);
    this._log('ok', `Boosted target temp +${deltaC.toFixed(1)}°C.`);
    this._emit();
  }

  async boostTime(deltaSec) {
    this.state.stateTotalSec = Math.min(240, this.state.stateTotalSec + deltaSec);
    this._log('ok', `Extended cycle +${Math.round(deltaSec)}s.`);
    this._emit();
  }

  async saveProfile(index, profile) {
    const idx = Math.max(0, Math.min(3, Math.round(index)));
    this.state.profiles[idx] = { ...this.state.profiles[idx], ...profile, index: idx };
    if (this.state.selectedProfile === idx && this.state.operatingState === 'Idle') {
      this.state.targetTempC = this.state.profiles[idx].tempC;
    }
    this._log('ok', `Updated Slot ${idx + 1}: "${profile.name}".`);
    this._emit();
  }

  async setStealthMode(enabled) {
    this.state.stealthMode = Boolean(enabled);
    this._log('ok', `Stealth mode ${enabled ? 'ON' : 'OFF'}.`);
    this._emit();
  }

  async setLantern(on, color = this.state.lanternColor, durationSec = 7200) {
    this.state.lanternOn = Boolean(on);
    if (on) {
      this.state.lanternColor = { ...color };
      this.state.lanternRemainingSec = durationSec;
      this._log('ok', `Mood Lantern ON (${Math.round(durationSec / 60)}m).`);
    } else {
      this.state.lanternRemainingSec = 0;
      this._log('ok', 'Mood Lantern OFF.');
    }
    this._emit();
  }

  async setLedBrightness(segments) {
    this.state.ledBrightness = segments.slice(0, 4).map((v) => Math.max(38, Math.min(255, Math.round(v))));
    this._log('ok', `LED brightness updated [${this.state.ledBrightness.join(', ')}].`);
    this._emit();
  }

  async setReadyMode(cycleIndex) {
    this.state.readyModeCycle = Math.max(-1, Math.min(3, Math.round(cycleIndex)));
    this._log('ok', this.state.readyModeCycle < 0 ? 'Ready Mode disabled.' : `Ready Mode set to Slot ${this.state.readyModeCycle + 1}.`);
    this._emit();
  }

  async setBatteryPreservation(enabled) {
    this.state.maxBattSoc = enabled ? 80 : 100;
    this._log('ok', `Battery preservation ${enabled ? 'ON (80% cap)' : 'OFF (100%)'}.`);
    this._emit();
  }

  async setDeviceName(newName) {
    const clean = String(newName || '').trim().slice(0, 29);
    if (!clean) return;
    this.state.deviceName = clean;
    this._log('ok', `Renamed device to "${clean}".`);
    this._emit();
  }

  async resetTripCounter() {
    this.state.tripHeatCycles = 0;
    this._log('ok', 'Trip counter reset.');
    this._emit();
  }

  async sleepDevice() {
    this.state.operatingState = 'Sleep';
    this.state.operatingStateId = 4;
    this._log('info', 'Device entered Sleep mode.');
    this._emit();
  }

  async powerOffDevice() {
    this.state.operatingState = 'MasterOff';
    this.state.operatingStateId = 3;
    this.state.lanternOn = false;
    this._log('info', 'Simulated device powered off.');
    this._emit();
    await this.disconnect();
  }

  async disconnect() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
    this.connected = false;
    this.state.connected = false;
    this._emit();
    this.onDisconnect();
  }
}
