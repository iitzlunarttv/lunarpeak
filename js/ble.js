// Unified Puffco Web Bluetooth Driver
// Auto-detects LORAX (Peak Pro AB+ / 3DXL / New Proxy) and Legacy GATT (pre-AB Peak Pro).
// Built specifically for iOS Path Browser, Bluefy, and desktop Chrome/Edge.

import {
  AUTH_KEYS_B64,
  BLE_UUID,
  CHAMBER_TYPES,
  CHARGE_SOURCES,
  CHARGE_STATES,
  LORAX_FIELDS,
  LORAX_OP,
  LORAX_OPEN_FLAGS,
  LEGACY_OFFSETS,
  MODE_CMD,
  OP_STATE_PIKACHOID,
  OP_STATE_TOAD,
  PUFFCO_COMPANY_ID,
  PUFFCO_OUI_PREFIXES,
  computeHandshakeToken,
  decodeValue,
  encodeValue,
  legacyUuid,
  profileFieldSpec,
} from './protocol.js';

const textEnc = new TextEncoder();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function isIOSBrowser() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iPad|iPhone|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export class PuffcoBleDriver {
  constructor({ onState, onLog, onDisconnect }) {
    this.onState = onState || (() => {});
    this.onLog = onLog || (() => {});
    this.onDisconnect = onDisconnect || (() => {});

    this.device = null;
    this.server = null;
    this.protocol = null; // 'lorax' | 'legacy'
    this.family = 'pikachoid'; // 'pikachoid' | 'toad' | 'legacy'
    this.connected = false;
    this.connecting = false;
    this.autoReconnect = true;
    this._manualDisconnect = false;
    this._preferWriteWithResponse = false;

    // LORAX transport state
    this._cmdChar = null;
    this._replyChar = null;
    this._eventChar = null;
    this._seq = 1;
    this._pending = new Map();
    this._queue = Promise.resolve();
    this._maxPayload = 241;

    // Legacy transport state
    this._legacyService = null;
    this._legacyChars = new Map();

    // Polling timer
    this._pollTimer = null;
    this._pollInFlight = false;
    this._staticLoaded = false;

    this.state = this._createEmptyState();
    this._boundOnReply = (ev) => this._handleLoraxReply(ev);
    this._boundOnEvent = (ev) => this._handleLoraxEvent(ev);
    this._boundOnDisconnect = () => this._handleGattDisconnected();
  }

  _createEmptyState() {
    return {
      connected: false,
      simulated: false,
      protocolLabel: 'Disconnected',
      family: 'pikachoid',
      deviceName: 'Puffco Device',
      serialNumber: '—',
      gitHash: '—',
      chamberType: 'Unknown',
      chamberTypeId: 0,
      operatingStateId: 5,
      operatingState: 'Idle',
      heaterTempC: 24,
      targetTempC: 265.6,
      rawHeaterTempC: 24,
      heaterPowerW: 0,
      stateElapsedSec: 0,
      stateTotalSec: 0,
      battSoc: 0,
      battVolts: 0,
      battTempC: 0,
      battChargeState: 'Battery',
      battChargeSource: 'None',
      battEstTimeToFullSec: 0,
      maxBattSoc: 100,
      approxDabsRemaining: 0,
      dabsPerDay: 0,
      totalHeatCycles: 0,
      totalHeatCycleTimeSec: 0,
      tripHeatCycles: 0,
      uptimeSec: 0,
      selectedProfile: 0,
      stealthMode: false,
      readyModeCycle: -1,
      ledBrightness: [255, 255, 255, 255],
      lanternOn: false,
      lanternRemainingSec: 0,
      lanternColor: { r: 245, g: 158, b: 11, anim: 1 },
      profiles: [
        { index: 0, name: 'Low',    tempC: 254.4, timeSec: 45, boostTempC: 5.56, boostTimeSec: 15, intensity: 0.0, color: { r: 56,  g: 189, b: 248, anim: 1 } },
        { index: 1, name: 'Medium', tempC: 265.6, timeSec: 45, boostTempC: 5.56, boostTimeSec: 15, intensity: 0.5, color: { r: 52,  g: 211, b: 153, anim: 1 } },
        { index: 2, name: 'High',   tempC: 276.7, timeSec: 45, boostTempC: 5.56, boostTimeSec: 15, intensity: 1.0, color: { r: 245, g: 158, b: 11,  anim: 1 } },
        { index: 3, name: 'Peak',   tempC: 285.0, timeSec: 50, boostTempC: 5.56, boostTimeSec: 15, intensity: 1.5, color: { r: 244, g: 63,  b: 94,  anim: 1 } },
      ],
    };
  }

  _log(level, msg) {
    this.onLog({ time: new Date(), level, msg });
  }

  _emit() {
    this.onState({ ...this.state, profiles: this.state.profiles.map((p) => ({ ...p, color: { ...p.color } })) });
  }

  static hasNativeCoreBluetooth() {
    return typeof window !== 'undefined' && Boolean(window.lunarNativeBle);
  }

  static isSupported() {
    return (
      PuffcoBleDriver.hasNativeCoreBluetooth() ||
      (typeof navigator !== 'undefined' && Boolean(navigator.bluetooth && navigator.bluetooth.requestDevice))
    );
  }

  _createNativeDeviceAdapter(nativeBridge, deviceId, deviceName) {
    const disconnectListeners = new Set();
    const notifyHandlers = new Map(); // `${svcLower}|${charLower}` -> Set<fn>
    let unsubEvents = null;

    const toB64 = (buf) => {
      const bytes = buf instanceof Uint8Array
        ? buf
        : ArrayBuffer.isView(buf)
          ? new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)
          : new Uint8Array(buf);
      let bin = '';
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      return btoa(bin);
    };

    const fromB64 = (b64) => {
      const bin = atob(b64 || '');
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new DataView(bytes.buffer);
    };

    const gatt = {
      connected: false,
      _services: [],
      async connect() {
        const res = await nativeBridge.connect(deviceId);
        gatt.connected = true;
        gatt._services = Array.isArray(res?.services) ? res.services : [];
        if (res?.name && !deviceObj.name) deviceObj.name = res.name;

        if (unsubEvents) {
          try { unsubEvents(); } catch {}
        }
        unsubEvents = nativeBridge.onEvent((ev) => {
          if (!ev || (ev.deviceId && ev.deviceId !== deviceId)) return;
          if (ev.type === 'notify') {
            const key = `${String(ev.serviceUuid || '').toLowerCase()}|${String(ev.charUuid || '').toLowerCase()}`;
            const set = notifyHandlers.get(key);
            if (set) {
              const dv = fromB64(ev.valueBase64 || '');
              for (const fn of set) {
                try { fn({ target: { value: dv } }); } catch {}
              }
            }
          } else if (ev.type === 'disconnected') {
            gatt.connected = false;
            for (const fn of disconnectListeners) {
              try { fn(); } catch {}
            }
          }
        });
        return gatt;
      },
      disconnect() {
        gatt.connected = false;
        if (unsubEvents) {
          try { unsubEvents(); } catch {}
          unsubEvents = null;
        }
        nativeBridge.disconnect(deviceId).catch(() => {});
      },
      _wrapService(svcMeta) {
        const svcUuid = String(svcMeta.uuid).toLowerCase();
        const chars = Array.isArray(svcMeta.characteristics) ? svcMeta.characteristics : [];
        return {
          uuid: svcUuid,
          async getCharacteristic(targetCharUuid) {
            const wanted = String(targetCharUuid).toLowerCase();
            const found = chars.find((c) => String(c.uuid).toLowerCase() === wanted);
            if (!found) {
              throw new Error(`Characteristic ${wanted} not found in service ${svcUuid}`);
            }
            const cUuid = String(found.uuid).toLowerCase();
            const props = Array.isArray(found.properties) ? found.properties : [];
            const key = `${svcUuid}|${cUuid}`;
            const chObj = {
              uuid: cUuid,
              properties: {
                read: props.includes('read'),
                write: props.includes('write'),
                writeWithoutResponse: props.includes('writeWithoutResponse'),
                notify: props.includes('notify') || props.includes('indicate'),
              },
              async readValue() {
                const b64 = await nativeBridge.read(deviceId, svcUuid, cUuid);
                return fromB64(b64);
              },
              async writeValue(val) {
                const useNoResp = !chObj.properties.write && chObj.properties.writeWithoutResponse;
                await nativeBridge.write(deviceId, svcUuid, cUuid, toB64(val), useNoResp);
              },
              async writeValueWithoutResponse(val) {
                const useNoResp = chObj.properties.writeWithoutResponse || !chObj.properties.write;
                await nativeBridge.write(deviceId, svcUuid, cUuid, toB64(val), useNoResp);
              },
              async writeValueWithResponse(val) {
                await nativeBridge.write(deviceId, svcUuid, cUuid, toB64(val), false);
              },
              async startNotifications() {
                await nativeBridge.subscribe(deviceId, svcUuid, cUuid);
                return chObj;
              },
              addEventListener(type, fn) {
                if (type !== 'characteristicvaluechanged') return;
                if (!notifyHandlers.has(key)) notifyHandlers.set(key, new Set());
                notifyHandlers.get(key).add(fn);
              },
              removeEventListener(type, fn) {
                if (type !== 'characteristicvaluechanged') return;
                notifyHandlers.get(key)?.delete(fn);
              },
            };
            return chObj;
          },
        };
      },
      async getPrimaryService(targetSvcUuid) {
        const wanted = String(targetSvcUuid).toLowerCase();
        const found = gatt._services.find((s) => String(s.uuid).toLowerCase() === wanted);
        if (!found) throw new Error(`Service ${wanted} not found`);
        return gatt._wrapService(found);
      },
      async getPrimaryServices() {
        return gatt._services.map((s) => gatt._wrapService(s));
      },
    };

    const deviceObj = {
      id: deviceId,
      name: deviceName || '',
      gatt,
      addEventListener(type, fn) {
        if (type === 'gattserverdisconnected') disconnectListeners.add(fn);
      },
      removeEventListener(type, fn) {
        if (type === 'gattserverdisconnected') disconnectListeners.delete(fn);
      },
    };

    return deviceObj;
  }

  _buildFilteredOptions(optionalServices, customName = '') {
    const filters = [
      { services: [BLE_UUID.loraxService] },
      { services: [BLE_UUID.legacyService] },
      { services: [BLE_UUID.pupService] },
      { manufacturerData: [{ companyIdentifier: PUFFCO_COMPANY_ID }] },
      { namePrefix: 'Peak' },
      { namePrefix: 'PEAK' },
      { namePrefix: 'Puffco' },
      { namePrefix: 'PUFFCO' },
      { namePrefix: 'Proxy' },
      { namePrefix: 'PROXY' },
      ...PUFFCO_OUI_PREFIXES.map((p) => ({ namePrefix: p })),
    ];

    const cleaned = String(customName || '').trim();
    if (cleaned) {
      const variants = new Set([
        cleaned,
        cleaned.toLowerCase(),
        cleaned.toUpperCase(),
        cleaned[0].toUpperCase() + cleaned.slice(1),
      ]);
      for (const v of variants) {
        filters.unshift({ namePrefix: v });
      }
    }

    return {
      filters,
      optionalServices,
      optionalManufacturerData: [PUFFCO_COMPANY_ID],
    };
  }

  async connect({ scanAll = null, reuseDevice = null, customName = '', nativeDeviceId = null, nativeDeviceName = '' } = {}) {
    if (!PuffcoBleDriver.isSupported()) {
      throw new Error(
        'Bluetooth is unavailable in this browser. Install LunarPeak (.ipa on iPhone or .dmg on Mac), or open this link inside Path Browser / Bluefy.'
      );
    }
    if (this.connecting) return;
    this.connecting = true;
    this._manualDisconnect = false;
    this._preferWriteWithResponse = false;

    try {
      const optionalServices = [
        BLE_UUID.loraxService,
        BLE_UUID.legacyService,
        BLE_UUID.pupService,
        BLE_UUID.otaService,
        BLE_UUID.genericAccess,
        BLE_UUID.deviceInfo,
      ];

      // Default to broad BLE scan everywhere (macOS app, iOS, Chrome/Edge) so Puffco
      // devices with ANY custom name or MAC-only name always appear and connect reliably.
      const useBroadScan = scanAll !== null ? scanAll : true;

      if (reuseDevice) {
        this.device = reuseDevice;
      } else if (nativeDeviceId && PuffcoBleDriver.hasNativeCoreBluetooth()) {
        this._log('info', `Connecting via Native CoreBluetooth to "${nativeDeviceName || nativeDeviceId}"...`);
        this.device = this._createNativeDeviceAdapter(window.lunarNativeBle, nativeDeviceId, nativeDeviceName);
      } else if (useBroadScan) {
        this._log('info', 'Scanning all nearby BLE devices (supports any custom Puffco name)...');
        this.device = await navigator.bluetooth.requestDevice({
          acceptAllDevices: true,
          optionalServices,
        });
      } else {
        this._log('info', `Scanning for Puffco devices${customName ? ` (including "${customName}")` : ''}...`);
        try {
          this.device = await navigator.bluetooth.requestDevice(
            this._buildFilteredOptions(optionalServices, customName)
          );
        } catch (err) {
          if (err?.name === 'NotFoundError') throw err;
          this._log('warn', `Filtered scan unsupported (${err.message}); falling back to broad BLE scan...`);
          this.device = await navigator.bluetooth.requestDevice({
            acceptAllDevices: true,
            optionalServices,
          });
        }
      }

      this.device.removeEventListener('gattserverdisconnected', this._boundOnDisconnect);
      this.device.addEventListener('gattserverdisconnected', this._boundOnDisconnect);

      this._log('info', `Connecting GATT to "${this.device.name || 'Puffco'}"...`);
      this.server = await this.device.gatt.connect();

      // Step 1: Trigger OS bonding / encryption (critical for iOS/macOS & LORAX!)
      await this._triggerBonding();

      // Step 2: Detect LORAX vs Legacy GATT (case-insensitive for iOS WebBLE bridges)
      const loraxSvc = await this._findPrimaryService(BLE_UUID.loraxService);

      if (loraxSvc) {
        await this._initLorax(loraxSvc);
      } else {
        const legacySvc = await this._findPrimaryService(BLE_UUID.legacyService);
        if (!legacySvc) {
          let foundList = '';
          try {
            const all = await this.server.getPrimaryServices();
            foundList = all.map((s) => s.uuid).join(', ');
            this._log('warn', `Services on selected device: ${foundList || 'none'}`);
          } catch {}
          throw new Error(
            'Selected BLE device does not expose Puffco LORAX or Legacy services. Pick your Peak (often listed as its custom name or 12-char MAC address).'
          );
        }
        await this._initLegacy(legacySvc);
      }

      this.connected = true;
      this.state.connected = true;
      this.state.simulated = false;
      if (this.device.name && (!this.state.deviceName || this.state.deviceName === 'Puffco Device')) {
        this.state.deviceName = this.device.name;
      }
      this._emit();

      // Load full device metadata, profiles, and initial live snapshot
      await this.refreshAll();
      this._startPolling();
      this._log('ok', `Ready — ${this.state.deviceName} (${this.state.protocolLabel})`);
    } catch (err) {
      this._log('error', `Connect failed: ${err.message}`);
      this._cleanupInternal();
      throw err;
    } finally {
      this.connecting = false;
    }
  }

  async _findPrimaryService(uuid) {
    const lower = String(uuid).toLowerCase();
    try {
      return await this.server.getPrimaryService(lower);
    } catch {}
    try {
      return await this.server.getPrimaryService(lower.toUpperCase());
    } catch {}
    try {
      const all = await this.server.getPrimaryServices();
      const match = all.find((s) => String(s.uuid).toLowerCase() === lower);
      if (match) return match;
    } catch {}
    return null;
  }

  async _triggerBonding() {
    // Reading an encrypted characteristic prompts iOS / macOS Bluetooth to bond & encrypt.
    // Without an encrypted link, LORAX silently ignores command frames.
    const probes = [
      [BLE_UUID.otaService, BLE_UUID.otaAppVersion, 'OTA App Version'],
      [BLE_UUID.pupService, BLE_UUID.pupAppVersion, 'PUP App Version'],
    ];

    for (const [svcUuid, charUuid, label] of probes) {
      try {
        const svc = await this._findPrimaryService(svcUuid);
        if (!svc) continue;
        const ch = await svc.getCharacteristic(charUuid);
        this._log('info', `Verifying encrypted BLE link via ${label}...`);
        const deadline = Date.now() + 14000;
        while (Date.now() < deadline) {
          try {
            await ch.readValue();
            this._log('ok', `Encrypted BLE link confirmed (${label}).`);
            return;
          } catch (readErr) {
            if (!this.server?.connected) throw readErr;
            await sleep(600);
          }
        }
      } catch {
        // Try next probe service
      }
    }
    this._log('warn', 'Could not probe bonding characteristic; proceeding directly to handshake.');
  }

  async _initLorax(service) {
    this.protocol = 'lorax';
    this._log('info', 'Detected LORAX protocol service.');

    try {
      const verChar = await service.getCharacteristic(BLE_UUID.loraxVersion);
      const verVal = await verChar.readValue();
      const verNum = verVal.byteLength >= 2 ? verVal.getUint16(0, true) : verVal.getUint8(0);
      this._log('info', `LORAX transport version: v${verNum}`);
    } catch {
      // Optional on some firmware
    }

    this._cmdChar = await service.getCharacteristic(BLE_UUID.loraxCommand);
    this._replyChar = await service.getCharacteristic(BLE_UUID.loraxReply);
    try {
      this._eventChar = await service.getCharacteristic(BLE_UUID.loraxEvent);
    } catch {
      this._eventChar = null;
    }

    await this._replyChar.startNotifications();
    this._replyChar.addEventListener('characteristicvaluechanged', this._boundOnReply);

    if (this._eventChar) {
      try {
        await this._eventChar.startNotifications();
        this._eventChar.addEventListener('characteristicvaluechanged', this._boundOnEvent);
      } catch {
        // Non-fatal
      }
    }

    // 1. Auth handshake FIRST: GetAccessSeed -> SHA-256(secret || seed)[:16] -> UnlockAccess
    this._log('info', 'Running LORAX SHA-256 handshake...');
    let seed;
    try {
      seed = await this._loraxRequest(LORAX_OP.GetAccessSeed, new Uint8Array(0), 5000);
    } catch (firstErr) {
      if (!this.server?.connected) throw firstErr;
      // Retry using writeWithResponse in case this OS/firmware requires confirmed writes
      this._preferWriteWithResponse = true;
      this._log('warn', `Retrying LORAX handshake with confirmed writes (${firstErr.message})...`);
      try {
        seed = await this._loraxRequest(LORAX_OP.GetAccessSeed, new Uint8Array(0), 6000);
      } catch (retryErr) {
        throw new Error(
          'Peak did not answer LORAX handshake. Make sure you accepted the Bluetooth Pair popup, closed the official Puffco app, and put your Peak in blue pairing mode (hold button ~6s).'
        );
      }
    }
    if (seed.length < 16) {
      throw new Error('Device returned an invalid LORAX access seed. Make sure your Puffco is paired in Bluetooth settings.');
    }
    const token = await computeHandshakeToken(AUTH_KEYS_B64.lorax, seed);
    await this._loraxRequest(LORAX_OP.UnlockAccess, token, 6000);
    this._log('ok', 'LORAX handshake unlocked.');

    // 2. GetLimits (post-auth)
    try {
      const limitsData = await this._loraxRequest(LORAX_OP.GetLimits, new Uint8Array(0), 4000);
      if (limitsData.length >= 6) {
        const dv = new DataView(limitsData.buffer, limitsData.byteOffset, limitsData.byteLength);
        this._maxPayload = dv.getUint16(0, true) || 241;
        this._log('info', `LORAX limits: maxPayload=${this._maxPayload}`);
      }
    } catch (e) {
      this._log('warn', `GetLimits skipped (${e.message}); continuing...`);
    }

    // 3. Detect device family: apiSeries 0 = Peak Pro (pikachoid), apiSeries 1 = New Proxy (toad)
    let apiVal = null;
    try {
      apiVal = await this._loraxReadPath('/p/sys/fw/api', { type: 'uint32' });
    } catch {
      apiVal = null;
    }
    const apiSeries = apiVal != null ? (apiVal >>> 16) : 0;
    this.family = apiSeries === 1 ? 'toad' : 'pikachoid';
    this.state.family = this.family;
    this.state.protocolLabel = this.family === 'toad' ? 'LORAX • New Proxy' : 'LORAX • Peak Pro';
    this._log('info', `Identified family: ${this.state.protocolLabel} (apiSeries=${apiSeries})`);
  }

  async _initLegacy(service) {
    this.protocol = 'legacy';
    this.family = 'legacy';
    this._legacyService = service;
    this._legacyChars.clear();
    this.state.family = 'legacy';
    this.state.protocolLabel = 'Legacy GATT • Peak Pro';
    this._log('info', 'Detected Legacy Peak Pro GATT service (pre-AB firmware).');

    // Attempt Firmware X E0 authentication if present
    try {
      const authChar = await this._getLegacyChar(LEGACY_OFFSETS.accessSeedKey);
      const seedDv = await authChar.readValue();
      const seedBytes = new Uint8Array(seedDv.buffer, seedDv.byteOffset, seedDv.byteLength);
      if (seedBytes.length >= 16) {
        this._log('info', 'Running Legacy Firmware X (0xE0) handshake...');
        const token = await computeHandshakeToken(AUTH_KEYS_B64.flatX, seedBytes);
        await authChar.writeValue(token);
        this._log('ok', 'Legacy Firmware X unlocked.');
      }
    } catch (e) {
      this._log('info', `Legacy auth skipped (${e.message}) — assuming pre-X open firmware.`);
    }
  }

  async _getLegacyChar(offsetHex) {
    if (this._legacyChars.has(offsetHex)) return this._legacyChars.get(offsetHex);
    const ch = await this._legacyService.getCharacteristic(legacyUuid(offsetHex));
    this._legacyChars.set(offsetHex, ch);
    return ch;
  }

  // ---------- LORAX Framing & Queue ----------

  _loraxRequest(opcode, payload, timeoutMs = 4500) {
    const task = this._queue.then(
      () =>
        new Promise(async (resolve, reject) => {
          if (!this.server?.connected || !this._cmdChar) {
            return reject(new Error('Device not connected'));
          }
          const seqId = this._seq;
          this._seq = (this._seq + 1) & 0xffff;
          if (this._seq === 0) this._seq = 1;

          const frame = new Uint8Array(3 + payload.length);
          frame[0] = seqId & 0xff;
          frame[1] = (seqId >> 8) & 0xff;
          frame[2] = opcode & 0xff;
          frame.set(payload, 3);

          const timer = setTimeout(() => {
            this._pending.delete(seqId);
            reject(new Error(`LORAX timeout (op=0x${opcode.toString(16)}, seq=${seqId})`));
          }, timeoutMs);

          this._pending.set(seqId, { resolve, reject, timer, opcode });

          try {
            if (!this._preferWriteWithResponse && typeof this._cmdChar.writeValueWithoutResponse === 'function') {
              try {
                await this._cmdChar.writeValueWithoutResponse(frame);
              } catch (wnrErr) {
                if (!this.server?.connected) throw wnrErr;
                this._preferWriteWithResponse = true;
                this._log('info', 'Switched to writeValue() for iOS BLE compatibility.');
                await this._cmdChar.writeValue(frame);
              }
            } else {
              await this._cmdChar.writeValue(frame);
            }
          } catch (err) {
            clearTimeout(timer);
            this._pending.delete(seqId);
            reject(err);
          }
        })
    );
    this._queue = task.catch(() => {});
    return task;
  }

  _handleLoraxReply(event) {
    const raw = event.target?.value;
    if (!raw) return;
    let bytes;
    if (raw instanceof DataView) {
      bytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
    } else if (raw instanceof ArrayBuffer) {
      bytes = new Uint8Array(raw);
    } else if (ArrayBuffer.isView(raw)) {
      bytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
    } else {
      return;
    }
    if (bytes.length < 3) return;
    const seqId = bytes[0] | (bytes[1] << 8);
    const status = bytes[2];
    const data = bytes.slice(3);

    const pending = this._pending.get(seqId);
    if (!pending) return;
    clearTimeout(pending.timer);
    this._pending.delete(seqId);

    if (status !== 0) {
      pending.reject(new Error(`LORAX status ${status} (op=0x${pending.opcode.toString(16)})`));
    } else {
      pending.resolve(data);
    }
  }

  _handleLoraxEvent() {
    // Async event notifications arrive here; polling handles state sync reliably across all firmware versions.
  }

  async _loraxReadPath(path, spec, maxLen = 64) {
    const pathBytes = textEnc.encode(path);
    const payload = new Uint8Array(4 + pathBytes.length);
    // offset = 0 (u16 LE), maxLen (u16 LE)
    payload[0] = 0;
    payload[1] = 0;
    payload[2] = maxLen & 0xff;
    payload[3] = (maxLen >> 8) & 0xff;
    payload.set(pathBytes, 4);
    const data = await this._loraxRequest(LORAX_OP.ReadShort, payload);
    return decodeValue(spec, data);
  }

  async _loraxWritePath(path, spec, value) {
    const pathBytes = textEnc.encode(path);
    const valBytes = encodeValue(spec, value);
    // offset u16 LE (0) | flags u8 (truncate = 0x04) | path | 0x00 | data
    const payload = new Uint8Array(2 + 1 + pathBytes.length + 1 + valBytes.length);
    payload[0] = 0;
    payload[1] = 0;
    payload[2] = LORAX_OPEN_FLAGS.truncate;
    payload.set(pathBytes, 3);
    payload[3 + pathBytes.length] = 0x00;
    payload.set(valBytes, 4 + pathBytes.length);
    await this._loraxRequest(LORAX_OP.WriteShort, payload);
  }

  async _readField(key) {
    const table = LORAX_FIELDS[this.family === 'toad' ? 'toad' : 'pikachoid'];
    const spec = table[key];
    if (!spec) return null;
    try {
      return await this._loraxReadPath(spec.path, spec, spec.type === 'string' ? 48 : 32);
    } catch {
      return null;
    }
  }

  async _writeField(key, value) {
    const table = LORAX_FIELDS[this.family === 'toad' ? 'toad' : 'pikachoid'];
    const spec = table[key];
    if (!spec) throw new Error(`Field ${key} not supported on ${this.family}`);
    await this._loraxWritePath(spec.path, spec, value);
  }

  // ---------- High-Level Sync & Polling ----------

  async refreshAll() {
    if (!this.connected) return;
    if (this.protocol === 'lorax') {
      await this._readStaticLorax();
      await this._readProfilesLorax();
      await this._pollLiveLorax();
    } else {
      await this._readStaticLegacy();
      await this._readProfilesLegacy();
      await this._pollLiveLegacy();
    }
    this._staticLoaded = true;
    this._emit();
  }

  async _readStaticLorax() {
    const [name, serial, gitHash, chmt, stealth, ready, lbrt, maxSoc, ltrnColor] = await Promise.all([
      this._readField('deviceName'),
      this._readField('serialNumber'),
      this._readField('gitHash'),
      this._readField('heaterType'),
      this._readField('stealthMode'),
      this._readField('readyModeCycle'),
      this._readField('ledBrightness'),
      this._readField('maxBattSoc'),
      this._readField('lanternColor'),
    ]);

    if (name) this.state.deviceName = name;
    if (serial) this.state.serialNumber = serial;
    if (gitHash) this.state.gitHash = gitHash;
    if (chmt != null) {
      this.state.chamberTypeId = chmt;
      this.state.chamberType = CHAMBER_TYPES[chmt] || `Type ${chmt}`;
    }
    if (stealth != null) this.state.stealthMode = Boolean(stealth);
    if (ready != null) this.state.readyModeCycle = Math.round(ready);
    if (Array.isArray(lbrt) && lbrt.length >= 4) this.state.ledBrightness = lbrt.slice(0, 4);
    if (maxSoc != null && maxSoc > 0) this.state.maxBattSoc = Math.round(maxSoc);
    if (ltrnColor) this.state.lanternColor = ltrnColor;
  }

  async _readProfilesLorax() {
    const profiles = [];
    for (let i = 0; i < 4; i++) {
      const f = this.family;
      const [name, tempC, timeSec, color, boostTempC, boostTimeSec, intensity] = await Promise.all([
        this._loraxReadPath(profileFieldSpec(f, i, 'name').path, profileFieldSpec(f, i, 'name'), 32).catch(() => null),
        this._loraxReadPath(profileFieldSpec(f, i, 'temp').path, profileFieldSpec(f, i, 'temp'), 8).catch(() => null),
        this._loraxReadPath(profileFieldSpec(f, i, 'time').path, profileFieldSpec(f, i, 'time'), 8).catch(() => null),
        this._loraxReadPath(profileFieldSpec(f, i, 'color').path, profileFieldSpec(f, i, 'color'), 16).catch(() => null),
        this._loraxReadPath(profileFieldSpec(f, i, 'boostTemp').path, profileFieldSpec(f, i, 'boostTemp'), 8).catch(() => null),
        this._loraxReadPath(profileFieldSpec(f, i, 'boostTime').path, profileFieldSpec(f, i, 'boostTime'), 8).catch(() => null),
        this._loraxReadPath(profileFieldSpec(f, i, 'intensity').path, profileFieldSpec(f, i, 'intensity'), 8).catch(() => null),
      ]);

      const prev = this.state.profiles[i];
      profiles.push({
        index: i,
        name: name || prev.name,
        tempC: tempC != null && tempC > 100 ? tempC : prev.tempC,
        timeSec: timeSec != null && timeSec >= 5 ? Math.round(timeSec) : prev.timeSec,
        boostTempC: boostTempC != null ? boostTempC : prev.boostTempC,
        boostTimeSec: boostTimeSec != null ? Math.round(boostTimeSec) : prev.boostTimeSec,
        intensity: intensity != null ? intensity : prev.intensity,
        color: color || prev.color,
      });
    }
    this.state.profiles = profiles;
  }

  async _pollLiveLorax() {
    const opMap = this.family === 'toad' ? OP_STATE_TOAD : OP_STATE_PIKACHOID;
    const [opState, tempC, targetC, elap, tott, hcs, soc, chgState] = await Promise.all([
      this._readField('operatingState'),
      this._readField('userHeaterTemp'),
      this._readField('userHeaterTempCommand'),
      this._readField('stateElapsedTime'),
      this._readField('stateTotalTime'),
      this._readField('selectedHeatCycle'),
      this._readField('battSoc'),
      this._readField('battChargeState'),
    ]);

    if (opState != null) {
      this.state.operatingStateId = opState;
      this.state.operatingState = opMap[opState] || `State ${opState}`;
    }
    if (tempC != null) this.state.heaterTempC = tempC;
    if (targetC != null && targetC > 50) this.state.targetTempC = targetC;
    if (elap != null) this.state.stateElapsedSec = Math.max(0, elap);
    if (tott != null) this.state.stateTotalSec = Math.max(0, tott);
    if (hcs != null && hcs >= 0 && hcs <= 3) this.state.selectedProfile = hcs;
    if (soc != null) this.state.battSoc = Math.max(0, Math.min(100, soc));
    if (chgState != null) this.state.battChargeState = CHARGE_STATES[chgState] || 'Battery';

    // Secondary telemetry read (lighter cadence when heating)
    const isHeating = this.state.operatingState === 'HeatCyclePreheat' || this.state.operatingState === 'HeatCycleActive';
    if (!isHeating || !this._staticLoaded) {
      const [pwr, volts, bTemp, src, etf, drem, dpd, totalNc, totalTm, tripNc, uptm, ltrnRem, chmt] = await Promise.all([
        this._readField('heaterPower'),
        this._readField('battVolts'),
        this._readField('battTemp'),
        this._readField('battChargeSource'),
        this._readField('battChargeEstTimeToFull'),
        this._readField('approxDabsRemaining'),
        this._readField('dabsPerDay'),
        this._readField('totalHeatCycles'),
        this._readField('totalHeatCycleTime'),
        this._readField('tripHeatCycles'),
        this._readField('uptime'),
        this._readField('lanternRemainingTime'),
        this._readField('heaterType'),
      ]);

      if (pwr != null) this.state.heaterPowerW = pwr;
      if (volts != null) this.state.battVolts = volts;
      if (bTemp != null) this.state.battTempC = bTemp;
      if (src != null) this.state.battChargeSource = CHARGE_SOURCES[src] || 'None';
      if (etf != null) this.state.battEstTimeToFullSec = Math.max(0, etf);
      if (drem != null) this.state.approxDabsRemaining = Math.max(0, Math.round(drem));
      if (dpd != null) this.state.dabsPerDay = Math.max(0, dpd);
      if (totalNc != null) this.state.totalHeatCycles = Math.round(totalNc);
      if (totalTm != null) this.state.totalHeatCycleTimeSec = Math.round(totalTm);
      if (tripNc != null) this.state.tripHeatCycles = Math.round(tripNc);
      if (uptm != null) this.state.uptimeSec = Math.round(uptm);
      if (ltrnRem != null) {
        this.state.lanternRemainingSec = Math.max(0, ltrnRem);
        this.state.lanternOn = ltrnRem > 0;
      }
      if (chmt != null) {
        this.state.chamberTypeId = chmt;
        this.state.chamberType = CHAMBER_TYPES[chmt] || `Type ${chmt}`;
      }
    }
  }

  // ---------- Legacy GATT Read/Write ----------

  async _legacyRead(offsetHex, type) {
    try {
      const ch = await this._getLegacyChar(offsetHex);
      const dv = await ch.readValue();
      const bytes = new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength);
      return decodeValue({ type }, bytes);
    } catch {
      return null;
    }
  }

  async _legacyWrite(offsetHex, type, val) {
    const ch = await this._getLegacyChar(offsetHex);
    const bytes = encodeValue({ type }, val);
    await ch.writeValue(bytes);
  }

  async _readStaticLegacy() {
    const name = await this._legacyRead(LEGACY_OFFSETS.deviceName, 'string');
    const git = await this._legacyRead(LEGACY_OFFSETS.gitHash, 'string');
    const chmt = await this._legacyRead(LEGACY_OFFSETS.chamberType, 'uint8');
    const stealth = await this._legacyRead(LEGACY_OFFSETS.stealthMode, 'uint8');
    const lbrt = await this._legacyRead(LEGACY_OFFSETS.ledBrightness, 'bytes');
    const ready = await this._legacyRead(LEGACY_OFFSETS.readyModeCycle, 'float32');
    const ltrnCol = await this._legacyRead(LEGACY_OFFSETS.lanternColor, 'rgbtApi2');

    if (name) this.state.deviceName = name;
    if (git) this.state.gitHash = git;
    if (chmt != null) {
      this.state.chamberTypeId = chmt;
      this.state.chamberType = CHAMBER_TYPES[chmt] || 'Classic';
    }
    if (stealth != null) this.state.stealthMode = Boolean(stealth);
    if (Array.isArray(lbrt) && lbrt.length >= 4) this.state.ledBrightness = lbrt.slice(0, 4);
    if (ready != null) this.state.readyModeCycle = Math.round(ready);
    if (ltrnCol) this.state.lanternColor = ltrnCol;
  }

  async _readProfilesLegacy() {
    const profiles = [];
    for (let i = 0; i < 4; i++) {
      await this._legacyWrite(LEGACY_OFFSETS.heatCyclePointer, 'uint32', i).catch(() => {});
      const name = await this._legacyRead(LEGACY_OFFSETS.heatCycleName, 'string');
      const tempC = await this._legacyRead(LEGACY_OFFSETS.heatCycleTemp, 'float32');
      const timeSec = await this._legacyRead(LEGACY_OFFSETS.heatCycleTime, 'float32');
      const color = await this._legacyRead(LEGACY_OFFSETS.heatCycleColor, 'rgbtApi2');
      const boostTempC = await this._legacyRead(LEGACY_OFFSETS.heatCycleBoostTemp, 'float32');
      const boostTimeSec = await this._legacyRead(LEGACY_OFFSETS.heatCycleBoostTime, 'float32');
      const prev = this.state.profiles[i];
      profiles.push({
        index: i,
        name: name || prev.name,
        tempC: tempC != null && tempC > 100 ? tempC : prev.tempC,
        timeSec: timeSec != null && timeSec >= 5 ? Math.round(timeSec) : prev.timeSec,
        boostTempC: boostTempC != null ? boostTempC : prev.boostTempC,
        boostTimeSec: boostTimeSec != null ? Math.round(boostTimeSec) : prev.boostTimeSec,
        intensity: 0.0,
        color: color || prev.color,
      });
    }
    this.state.profiles = profiles;
  }

  async _pollLiveLegacy() {
    const opState = await this._legacyRead(LEGACY_OFFSETS.operatingState, 'float32');
    const tempC = await this._legacyRead(LEGACY_OFFSETS.heaterTemp, 'float32');
    const targetC = await this._legacyRead(LEGACY_OFFSETS.heaterTempCommand, 'float32');
    const elap = await this._legacyRead(LEGACY_OFFSETS.stateElapsedTime, 'float32');
    const tott = await this._legacyRead(LEGACY_OFFSETS.stateTotalTime, 'float32');
    const hcs = await this._legacyRead(LEGACY_OFFSETS.heatCycleSelect, 'float32');
    const soc = await this._legacyRead(LEGACY_OFFSETS.batterySOC, 'float32');
    const totalNc = await this._legacyRead(LEGACY_OFFSETS.totalHeatCycles, 'float32');
    const drem = await this._legacyRead(LEGACY_OFFSETS.approxDabsRemaining, 'float32');
    const dpd = await this._legacyRead(LEGACY_OFFSETS.dabsPerDay, 'float32');

    if (opState != null) {
      const id = Math.round(opState);
      this.state.operatingStateId = id;
      this.state.operatingState = OP_STATE_PIKACHOID[id] || `State ${id}`;
    }
    if (tempC != null) this.state.heaterTempC = tempC;
    if (targetC != null && targetC > 50) this.state.targetTempC = targetC;
    if (elap != null) this.state.stateElapsedSec = Math.max(0, elap);
    if (tott != null) this.state.stateTotalSec = Math.max(0, tott);
    if (hcs != null) this.state.selectedProfile = Math.max(0, Math.min(3, Math.round(hcs)));
    if (soc != null) this.state.battSoc = Math.max(0, Math.min(100, soc));
    if (totalNc != null) this.state.totalHeatCycles = Math.round(totalNc);
    if (drem != null) this.state.approxDabsRemaining = Math.max(0, Math.round(drem));
    if (dpd != null) this.state.dabsPerDay = Math.max(0, dpd);
  }

  _startPolling() {
    this._stopPolling();
    const tick = async () => {
      if (!this.connected) return;
      if (!this._pollInFlight) {
        this._pollInFlight = true;
        try {
          if (this.protocol === 'lorax') {
            await this._pollLiveLorax();
          } else {
            await this._pollLiveLegacy();
          }
          this._emit();
        } catch (err) {
          this._log('warn', `Poll hiccup: ${err.message}`);
        } finally {
          this._pollInFlight = false;
        }
      }
      const active =
        this.state.operatingState === 'HeatCyclePreheat' ||
        this.state.operatingState === 'HeatCycleActive';
      this._pollTimer = setTimeout(tick, active ? 500 : 2400);
    };
    this._pollTimer = setTimeout(tick, 600);
  }

  _stopPolling() {
    if (this._pollTimer) {
      clearTimeout(this._pollTimer);
      this._pollTimer = null;
    }
  }

  // ---------- Device Control Commands ----------

  async selectProfile(index) {
    const idx = Math.max(0, Math.min(3, Math.round(index)));
    if (this.protocol === 'lorax') {
      await this._writeField('selectedHeatCycle', idx);
    } else {
      await this._legacyWrite(LEGACY_OFFSETS.heatCycleSelect, 'float32', idx);
    }
    this.state.selectedProfile = idx;
    this.state.targetTempC = this.state.profiles[idx]?.tempC || this.state.targetTempC;
    this._log('ok', `Selected slot ${idx + 1} (${this.state.profiles[idx]?.name || ''})`);
    this._emit();
  }

  async startHeatCycle(profileIndex = this.state.selectedProfile) {
    const idx = Math.max(0, Math.min(3, Math.round(profileIndex)));
    if (this.protocol === 'lorax') {
      await this._writeField('selectedHeatCycle', idx);
      await this._writeField('modeCmd', MODE_CMD.HeatCycleStart);
    } else {
      await this._legacyWrite(LEGACY_OFFSETS.heatCycleSelect, 'float32', idx);
      await this._legacyWrite(LEGACY_OFFSETS.modeCommand, 'float32', MODE_CMD.HeatCycleStart);
    }
    this.state.selectedProfile = idx;
    this._log('ok', `Started heat cycle on Slot ${idx + 1}.`);
    this._emit();
  }

  async stopHeatCycle() {
    if (this.protocol === 'lorax') {
      await this._writeField('modeCmd', MODE_CMD.HeatCycleAbort);
      await this._writeField('modeCmd', MODE_CMD.Idle);
    } else {
      await this._legacyWrite(LEGACY_OFFSETS.modeCommand, 'float32', MODE_CMD.HeatCycleAbort);
      await this._legacyWrite(LEGACY_OFFSETS.modeCommand, 'float32', MODE_CMD.Idle);
    }
    this._log('ok', 'Heat cycle stopped.');
    this._emit();
  }

  async boostTemp(deltaC) {
    if (this.protocol === 'lorax') {
      await this._writeField('tempOverride', deltaC);
    } else {
      await this._legacyWrite(LEGACY_OFFSETS.temperatureOverride, 'float32', deltaC);
    }
    this._log('ok', `Boosted temp by +${deltaC.toFixed(1)}°C.`);
  }

  async boostTime(deltaSec) {
    if (this.protocol === 'lorax') {
      await this._writeField('timeOverride', deltaSec);
    } else {
      await this._legacyWrite(LEGACY_OFFSETS.timeOverride, 'float32', deltaSec);
    }
    this._log('ok', `Extended session by +${Math.round(deltaSec)}s.`);
  }

  async saveProfile(index, profile) {
    const idx = Math.max(0, Math.min(3, Math.round(index)));
    if (this.protocol === 'lorax') {
      const f = this.family;
      await this._loraxWritePath(profileFieldSpec(f, idx, 'name').path, profileFieldSpec(f, idx, 'name'), profile.name.slice(0, 31));
      await this._loraxWritePath(profileFieldSpec(f, idx, 'temp').path, profileFieldSpec(f, idx, 'temp'), profile.tempC);
      await this._loraxWritePath(profileFieldSpec(f, idx, 'time').path, profileFieldSpec(f, idx, 'time'), profile.timeSec);
      await this._loraxWritePath(profileFieldSpec(f, idx, 'boostTemp').path, profileFieldSpec(f, idx, 'boostTemp'), profile.boostTempC);
      await this._loraxWritePath(profileFieldSpec(f, idx, 'boostTime').path, profileFieldSpec(f, idx, 'boostTime'), profile.boostTimeSec);
      if (profile.color) {
        await this._loraxWritePath(profileFieldSpec(f, idx, 'color').path, profileFieldSpec(f, idx, 'color'), profile.color).catch(() => {});
      }
      if (profile.intensity != null) {
        await this._loraxWritePath(profileFieldSpec(f, idx, 'intensity').path, profileFieldSpec(f, idx, 'intensity'), profile.intensity).catch(() => {});
      }
    } else {
      await this._legacyWrite(LEGACY_OFFSETS.heatCyclePointer, 'uint32', idx);
      await this._legacyWrite(LEGACY_OFFSETS.heatCycleName, 'string', profile.name.slice(0, 31));
      await this._legacyWrite(LEGACY_OFFSETS.heatCycleTemp, 'float32', profile.tempC);
      await this._legacyWrite(LEGACY_OFFSETS.heatCycleTime, 'float32', profile.timeSec);
      await this._legacyWrite(LEGACY_OFFSETS.heatCycleBoostTemp, 'float32', profile.boostTempC);
      await this._legacyWrite(LEGACY_OFFSETS.heatCycleBoostTime, 'float32', profile.boostTimeSec);
      if (profile.color) {
        await this._legacyWrite(LEGACY_OFFSETS.heatCycleColor, 'rgbtApi2', profile.color);
      }
    }

    this.state.profiles[idx] = { ...this.state.profiles[idx], ...profile, index: idx };
    this._log('ok', `Saved Slot ${idx + 1}: "${profile.name}"`);
    this._emit();
  }

  async setStealthMode(enabled) {
    const val = enabled ? 1 : 0;
    if (this.protocol === 'lorax') {
      await this._writeField('stealthMode', val);
    } else {
      await this._legacyWrite(LEGACY_OFFSETS.stealthMode, 'uint32', val);
    }
    this.state.stealthMode = Boolean(enabled);
    this._log('ok', `Stealth mode ${enabled ? 'ON' : 'OFF'}.`);
    this._emit();
  }

  async setLantern(on, color = this.state.lanternColor, durationSec = 7200) {
    if (on) {
      if (this.protocol === 'lorax') {
        await this._writeField('lanternColor', color).catch(() => {});
        await this._writeField('lanternStart', 1);
        await this._writeField('lanternTime', durationSec);
      } else {
        await this._legacyWrite(LEGACY_OFFSETS.lanternColor, 'rgbtApi2', color);
        await this._legacyWrite(LEGACY_OFFSETS.lanternTime, 'float32', durationSec);
        await this._legacyWrite(LEGACY_OFFSETS.lanternStart, 'uint32', 1);
      }
      this.state.lanternOn = true;
      this.state.lanternColor = { ...color };
      this.state.lanternRemainingSec = durationSec;
      this._log('ok', `Mood Lantern ON (${Math.round(durationSec / 60)}m).`);
    } else {
      if (this.protocol === 'lorax') {
        await this._writeField('lanternStart', 0);
      } else {
        await this._legacyWrite(LEGACY_OFFSETS.lanternStart, 'uint32', 0);
      }
      this.state.lanternOn = false;
      this.state.lanternRemainingSec = 0;
      this._log('ok', 'Mood Lantern OFF.');
    }
    this._emit();
  }

  async setLedBrightness(segments) {
    const clamped = segments.slice(0, 4).map((v) => Math.max(38, Math.min(255, Math.round(v))));
    if (this.protocol === 'lorax') {
      await this._writeField('ledBrightness', new Uint8Array(clamped));
    } else {
      await this._legacyWrite(LEGACY_OFFSETS.ledBrightness, 'bytes', new Uint8Array(clamped));
    }
    this.state.ledBrightness = clamped;
    this._log('ok', `LED brightness updated [${clamped.join(', ')}]`);
    this._emit();
  }

  async setReadyMode(cycleIndex) {
    const val = Math.max(-1, Math.min(3, Math.round(cycleIndex)));
    if (this.protocol === 'lorax') {
      await this._writeField('readyModeCycle', val);
    } else {
      await this._legacyWrite(LEGACY_OFFSETS.readyModeCycle, 'float32', val);
    }
    this.state.readyModeCycle = val;
    this._log('ok', val < 0 ? 'Ready Mode disabled.' : `Ready Mode set to Slot ${val + 1}.`);
    this._emit();
  }

  async setBatteryPreservation(enabled) {
    const targetSoc = enabled ? 80 : 100;
    if (this.protocol === 'lorax') {
      await this._writeField('maxBattSoc', targetSoc);
      this.state.maxBattSoc = targetSoc;
      this._log('ok', `Battery limit set to ${targetSoc}%.`);
      this._emit();
    } else {
      throw new Error('Battery preservation limit requires Firmware Y / LORAX.');
    }
  }

  async setDeviceName(newName) {
    const clean = String(newName || '').trim().slice(0, 29);
    if (!clean) return;
    if (this.protocol === 'lorax') {
      await this._writeField('deviceName', clean);
    } else {
      await this._legacyWrite(LEGACY_OFFSETS.deviceName, 'string', clean);
    }
    this.state.deviceName = clean;
    this._log('ok', `Renamed device to "${clean}".`);
    this._emit();
  }

  async resetTripCounter() {
    if (this.protocol === 'lorax') {
      await this._writeField('tripHeatCycles', 0);
    } else {
      await this._legacyWrite(LEGACY_OFFSETS.tripHeatCycles, 'float32', 0);
    }
    this.state.tripHeatCycles = 0;
    this._log('ok', 'Trip counter reset.');
    this._emit();
  }

  async sleepDevice() {
    if (this.protocol === 'lorax') {
      await this._writeField('modeCmd', MODE_CMD.Sleep);
    } else {
      await this._legacyWrite(LEGACY_OFFSETS.modeCommand, 'float32', MODE_CMD.Sleep);
    }
    this._log('info', 'Sent Sleep command.');
  }

  async powerOffDevice() {
    if (this.protocol === 'lorax') {
      await this._writeField('lanternStart', 0).catch(() => {});
      await this._writeField('modeCmd', MODE_CMD.MasterOff);
    } else {
      await this._legacyWrite(LEGACY_OFFSETS.lanternStart, 'uint32', 0).catch(() => {});
      await this._legacyWrite(LEGACY_OFFSETS.modeCommand, 'float32', MODE_CMD.MasterOff);
    }
    this._log('info', 'Sent Power Off command.');
  }

  async disconnect() {
    this._manualDisconnect = true;
    this._cleanupInternal();
    if (this.device?.gatt?.connected) {
      try { this.device.gatt.disconnect(); } catch {}
    }
    this._log('info', 'Disconnected from device.');
    this.onDisconnect();
  }

  _cleanupInternal() {
    this._stopPolling();
    for (const [, p] of this._pending) {
      clearTimeout(p.timer);
      p.reject(new Error('Disconnected'));
    }
    this._pending.clear();
    if (this._replyChar) {
      try { this._replyChar.removeEventListener('characteristicvaluechanged', this._boundOnReply); } catch {}
    }
    if (this._eventChar) {
      try { this._eventChar.removeEventListener('characteristicvaluechanged', this._boundOnEvent); } catch {}
    }
    this._cmdChar = null;
    this._replyChar = null;
    this._eventChar = null;
    this._legacyService = null;
    this._legacyChars.clear();
    this.connected = false;
    this.state.connected = false;
    this._emit();
  }

  async _handleGattDisconnected() {
    const hadDevice = this.device;
    const shouldRetry = this.autoReconnect && !this._manualDisconnect && Boolean(hadDevice);
    this._cleanupInternal();
    this._log('warn', 'Bluetooth link dropped.');

    if (shouldRetry) {
      this._log('info', 'Attempting auto-reconnect in 2s...');
      await sleep(2000);
      if (!this._manualDisconnect && !this.connected) {
        try {
          await this.connect({ reuseDevice: hadDevice });
          return;
        } catch (err) {
          this._log('warn', `Auto-reconnect failed: ${err.message}`);
        }
      }
    }
    this.onDisconnect();
  }
}
