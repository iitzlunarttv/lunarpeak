// Puffco BLE Protocol Definitions & Codecs
// Supports:
//  1. LORAX Peak Pro (Pikachoid, apiSeries 0) — Peak Pro V1 (fw AB+), V2, 3DXL
//  2. LORAX New Proxy (Toad, apiSeries 1) — int32 scaled codecs
//  3. Legacy Peak Pro GATT (pre-AB firmware, flatX/flatA, service 06caf9c0)

export const BLE_UUID = {
  // LORAX Service & Characteristics (Peak Pro AB+ & New Proxy)
  loraxService:  'e276967f-ea8a-478a-a92e-d78f5dd15dd5',
  loraxVersion:  '05434bca-cc7f-4ef6-bbb3-b1c520b9800c',
  loraxCommand:  '60133d5c-5727-4f2c-9697-d842c5292a3c',
  loraxReply:    '8dc5ec05-8f7d-45ad-99db-3fbde65dbd9c',
  loraxEvent:    '43312cd1-7d34-46ce-a7d3-0a98fd9b4cb8',

  // Legacy Peak Pro GATT Service (firmware pre-AB)
  legacyService: '06caf9c0-74d3-454f-9be9-e30cd999c17a',
  legacyCharBase: 'f9a98c15-c651-4f34-b656-d100bf5800',

  // Auxiliary services used to trigger OS pairing/bonding & device discovery
  pupService:    '420b9b40-457d-4abe-a3bf-71609d79581b',
  pupAppVersion: '58b0a7aa-d89f-4bf2-961d-0d892d7439d8',
  otaService:    '1d14d6ee-fd63-4fa1-bfa4-8f47b42119f0',
  otaAppVersion: '0d77cc11-4ac1-49f2-bfa9-cd96ac7a92f8',
  genericAccess: 0x1800,
  deviceInfo:    0x180a,
};

export const PUFFCO_COMPANY_ID = 3075;

// Silicon Labs / Puffco BLE OUI prefixes (Peaks often advertise their MAC address as device name)
export const PUFFCO_OUI_PREFIXES = [
  '000B57','003C84','040D84','048727','04CD15','04E3E5','086BD7','08B95F',
  '08DDEB','0C2A6F','0C4314','0CAE5F','0CEFF6','142D41','14B457','187A3E',
  '1C34F1','1CC089','286847','287681','28DBA7','2C1165','30FB10','3410F4',
  '3425B4','38398F','385B44','385CFB','3C2EF5','403059','44E2F8','4C5BB3',
  '4C97A1','50325F','540F57','583BC2','588E81','5C0272','5CC7C1','60A423',
  '60B647','60EFAB','680AE2','6C5CB1','6CFD22','705464','70AC08','70C59C',
  '7CC6B6','804B50','842712','842E14','847127','84B4DB','84BA20','84FD27',
  '881A14','8C65A3','8C6FB9','8CF681','9035EA','90395E','90AB96','90FD9F',
  '943469','94B216','94DEB8','94EC32','980C33','A46DD4','A49E69','B0C7DE',
  'B43522','B43A31','B4E3F9','BC026E','BC33AC','C4D8C8','CC86EC','CCCCCC',
  'D0CF5E','D44867','D87A3B','DC8E95','E0798D','E406BF','E8E07E','EC1BBD',
  'ECF64C','F082C0','F4B3B1','F84477','FC4D6A','F0AD4E','B89190',
];

export const LORAX_OP = {
  GetAccessSeed:    0x00,
  UnlockAccess:     0x01,
  GetLimits:        0x02,
  AckEvents:        0x03,
  ReadShort:        0x10,
  WriteShort:       0x11,
  StatShort:        0x12,
  Unlink:           0x13,
  FileOpen:         0x20,
  FileRead:         0x21,
  FileWrite:        0x22,
  FileWatch:        0x23,
  FileUnwatch:      0x24,
  FileStat:         0x25,
  FileClose:        0x26,
  PruneFileHandles: 0x27,
};

export const LORAX_OPEN_FLAGS = {
  create:   0x01,
  exclude:  0x02,
  truncate: 0x04,
};

// Handshake keys per protocol generation (SHA-256(key || seed)[:16])
export const AUTH_KEYS_B64 = {
  lorax: 'ZMZFYlbyb1scoSc3pd1x+w==',
  flatX: 'FUrZc0WilhUBteT2JlCc+A==',
};

// Mode command enum (/p/app/mc and legacy offset 0x40)
export const MODE_CMD = {
  MasterOff:       0,
  Sleep:           1,
  Idle:            2,
  TempSelectBegin: 3,
  TempSelectStep:  4,
  ShowBattLevel:   5,
  ShowVersion:     6,
  HeatCycleStart:  7,
  HeatCycleAbort:  8,
  HeatCycleBoost:  9,
  FactoryTest:     10,
  Bonding:         11,
};

// LED animation modes (byte 4 of rgbtApi2)
export const LED_ANIM = {
  PRESERVE:      0,
  STEADY:        1,
  BREATHING:     5,
  RISING:        6,
  CIRCLING:      7,
  CIRCLING_SLOW: 21,
};

export const LED_ANIM_LABELS = [
  { id: 1,  name: 'Steady' },
  { id: 5,  name: 'Breathing' },
  { id: 6,  name: 'Rising' },
  { id: 7,  name: 'Circling' },
  { id: 21, name: 'Slow Orbit' },
];

// Vapor Control / Intensity values (/u/app/hc/{i}/intn)
export const VAPOR_MODES = [
  { id: 'standard', label: 'Standard', value: 0.0, desc: 'Balanced flavor & gentle draw' },
  { id: 'high',     label: 'High',     value: 0.5, desc: 'Denser vapor output' },
  { id: 'max',      label: 'Max',      value: 1.0, desc: 'Maximum standard 3D production' },
  { id: 'xl',       label: 'XL',       value: 1.5, desc: '3DXL exclusive high-airflow vapor', xlOnly: true },
];

export const CHAMBER_TYPES = {
  0: 'None',
  1: 'Classic',
  2: '3DXL',
  3: '3D',
  4: 'Proxy',
};

export const CHARGE_STATES = {
  0: 'Charging',
  1: 'Top-Up',
  2: 'Full',
  3: 'Thermal Pause',
  4: 'Battery',
};

export const CHARGE_SOURCES = {
  0: 'USB-C',
  1: 'Qi Wireless',
  2: 'Power Dock',
  3: 'None',
};

export const OP_STATE_PIKACHOID = {
  0: 'InitMemory',
  1: 'InitVersion',
  2: 'InitBattery',
  3: 'MasterOff',
  4: 'Sleep',
  5: 'Idle',
  6: 'TempSelect',
  7: 'HeatCyclePreheat',
  8: 'HeatCycleActive',
  9: 'HeatCycleFade',
  10: 'Version',
  11: 'BattLevel',
  12: 'FactoryTest',
  13: 'Bonding',
};

export const OP_STATE_TOAD = {
  0: 'InitMemory',
  1: 'InitVersion',
  2: 'InitBattery',
  3: 'MasterOff',
  4: 'Sleep',
  5: 'Idle',
  6: 'TempSelect',
  7: 'HeatCyclePreheat',
  8: 'HeatCycleActive',
  9: 'Version',
  10: 'BattLevel',
  11: 'FactoryTest',
  12: 'Bonding',
};

// Device UI bounds (verified from hardware firmware limits)
export const DEVICE_LIMITS = {
  tempMinF: 400,
  tempMaxF: 644,
  tempMinC: 204,
  tempMaxC: 340,
  durationMin: 15,
  durationMax: 120,
  boostTempMinF: 0,
  boostTempMaxF: 36,
  boostTimeMin: 0,
  boostTimeMax: 60,
  brightnessMin: 38,
  brightnessMax: 255,
  profileNameMaxLen: 31,
  deviceNameMaxLen: 29,
};

// LORAX field maps: pikachoid (Peak Pro) and toad (New Proxy)
export const LORAX_FIELDS = {
  pikachoid: {
    userHeaterTemp:          { path: '/p/app/htr/temp',    type: 'float32' },
    userHeaterTempCommand:   { path: '/p/app/htr/tcmd',    type: 'float32' },
    heaterTemp:              { path: '/p/htr/temp',        type: 'float32' },
    heaterPower:             { path: '/p/htr/pwr',         type: 'float32' },
    operatingState:          { path: '/p/app/stat/id',     type: 'uint8' },
    stateElapsedTime:        { path: '/p/app/stat/elap',   type: 'float32' },
    stateTotalTime:          { path: '/p/app/stat/tott',   type: 'float32' },
    battSoc:                 { path: '/p/bat/soc',         type: 'float32' },
    battChargeState:         { path: '/p/bat/chg/stat',    type: 'uint8' },
    battChargeSource:        { path: '/p/bat/chg/src',     type: 'uint8' },
    battChargeEstTimeToFull: { path: '/p/bat/chg/etf',     type: 'float32' },
    battVolts:               { path: '/p/bat/volt',        type: 'float32' },
    batteryCurrent:          { path: '/p/bat/curr',        type: 'float32' },
    battTemp:                { path: '/p/bat/temp',        type: 'float32' },
    selectedHeatCycle:       { path: '/p/app/hcs',         type: 'int8' },
    modeCmd:                 { path: '/p/app/mc',          type: 'uint8' },
    tempOverride:            { path: '/p/app/tmpo',        type: 'float32' },
    timeOverride:            { path: '/p/app/timo',        type: 'float32' },
    heaterType:              { path: '/p/htr/chmt',        type: 'uint8' },
    approxDabsRemaining:     { path: '/p/app/info/drem',   type: 'float32' },
    dabsPerDay:              { path: '/p/app/info/dpd',    type: 'float32' },
    totalHeatCycles:         { path: '/p/app/odom/0/nc',   type: 'float32' },
    totalHeatCycleTime:      { path: '/p/app/odom/0/tm',   type: 'float32' },
    tripHeatCycles:          { path: '/p/app/odom/1/nc',   type: 'float32' },
    serialNumber:            { path: '/p/sys/hw/ser',      type: 'string' },
    gitHash:                 { path: '/p/sys/fw/gith',     type: 'string' },
    swOtaVersion:            { path: '/p/sys/fw/ver',      type: 'uint32' },
    apiVersion:              { path: '/p/sys/fw/api',      type: 'uint32' },
    deviceName:              { path: '/u/sys/name',        type: 'string' },
    uptime:                  { path: '/p/sys/uptm',        type: 'float32' },
    stealthMode:             { path: '/u/app/ui/stlm',     type: 'uint8' },
    ledBrightness:           { path: '/u/app/ui/lbrt',     type: 'bytes' },
    readyModeCycle:          { path: '/u/app/rdym/hc',     type: 'float32' },
    lanternStart:            { path: '/p/app/ltrn/cmd',    type: 'uint8' },
    lanternTime:             { path: '/p/app/ltrn/time',   type: 'float32' },
    lanternRemainingTime:    { path: '/p/app/ltrn/remt',   type: 'float32' },
    lanternColor:            { path: '/p/app/ltrn/colr',   type: 'rgbtApi2' },
    maxBattSoc:              { path: '/u/bat/msoc',        type: 'float32' },
  },
  toad: {
    userHeaterTemp:          { path: '/p/app/htr/temp',    type: 'int32', div: 10 },
    userHeaterTempCommand:   { path: '/p/app/htr/tcmd',    type: 'int32', div: 10 },
    heaterTemp:              { path: '/p/app/htr/temp',    type: 'int32', div: 10 },
    heaterPower:             { path: '/p/htr/pwr',         type: 'int32', div: 1000 },
    operatingState:          { path: '/p/app/stat/id',     type: 'uint8' },
    stateElapsedTime:        { path: '/p/app/stat/elap',   type: 'int32', div: 200 },
    stateTotalTime:          { path: '/p/app/stat/tott',   type: 'int32', div: 200 },
    battSoc:                 { path: '/p/bat/soc',         type: 'int32', div: 100 },
    battChargeState:         { path: '/p/bat/chg/stat',    type: 'uint8' },
    battChargeSource:        { path: '/p/bat/chg/src',     type: 'uint8' },
    battChargeEstTimeToFull: { path: '/p/bat/chg/etf',     type: 'int32', div: 200 },
    battVolts:               { path: '/p/bat/volt',        type: 'int32', div: 1000 },
    batteryCurrent:          { path: '/p/bat/curr',        type: 'int32', div: 1000 },
    battTemp:                { path: '/p/bat/temp',        type: 'int32', div: 10 },
    selectedHeatCycle:       { path: '/p/app/hcs',         type: 'int8' },
    modeCmd:                 { path: '/p/app/mc',          type: 'uint8' },
    tempOverride:            { path: '/p/app/tmpo',        type: 'int32', div: 10 },
    timeOverride:            { path: '/p/app/timo',        type: 'int32', div: 200 },
    heaterType:              { path: '/p/htr/chmt',        type: 'uint8' },
    approxDabsRemaining:     { path: '/p/app/info/drem',   type: 'int32', div: 256 },
    dabsPerDay:              { path: '/p/app/info/dpd',    type: 'int32', div: 256 },
    totalHeatCycles:         { path: '/p/app/odom/0/nc',   type: 'uint32' },
    totalHeatCycleTime:      { path: '/p/app/odom/0/tm',   type: 'uint32' },
    tripHeatCycles:          { path: '/p/app/odom/1/nc',   type: 'uint32' },
    serialNumber:            { path: '/p/sys/hw/ser',      type: 'string' },
    gitHash:                 { path: '/p/sys/fw/gith',     type: 'string' },
    swOtaVersion:            { path: '/p/sys/fw/ver',      type: 'uint32' },
    apiVersion:              { path: '/p/sys/fw/api',      type: 'uint32' },
    deviceName:              { path: '/u/sys/name',        type: 'string' },
    uptime:                  { path: '/p/sys/uptm',        type: 'uint32' },
    stealthMode:             { path: '/u/app/ui/stlm',     type: 'uint8' },
    ledBrightness:           { path: '/u/app/ui/lbrt',     type: 'bytes' },
    readyModeCycle:          { path: '/u/app/rdym/hc',     type: 'int8' },
    lanternStart:            { path: '/p/app/ltrn/cmd',    type: 'uint8' },
    lanternTime:             { path: '/p/app/ltrn/time',   type: 'int32', div: 200 },
    lanternRemainingTime:    { path: '/p/app/ltrn/remt',   type: 'int32', div: 200 },
    lanternColor:            { path: '/p/app/ltrn/colr',   type: 'rgbtApi2' },
    maxBattSoc:              { path: '/u/bat/msoc',        type: 'int32', div: 100 },
  },
};

export function profileFieldSpec(family, index, key) {
  const isToad = family === 'toad';
  const base = `/u/app/hc/${index}`;
  switch (key) {
    case 'name':      return { path: `${base}/name`, type: 'string' };
    case 'temp':      return isToad ? { path: `${base}/temp`, type: 'int32', div: 10 }  : { path: `${base}/temp`, type: 'float32' };
    case 'time':      return isToad ? { path: `${base}/time`, type: 'int32', div: 200 } : { path: `${base}/time`, type: 'float32' };
    case 'color':     return { path: `${base}/colr`, type: 'rgbtApi2' };
    case 'boostTemp': return isToad ? { path: `${base}/btmp`, type: 'int32', div: 10 }  : { path: `${base}/btmp`, type: 'float32' };
    case 'boostTime': return isToad ? { path: `${base}/btim`, type: 'int32', div: 200 } : { path: `${base}/btim`, type: 'float32' };
    case 'intensity': return isToad ? { path: `${base}/intn`, type: 'int32', div: 256 } : { path: `${base}/intn`, type: 'float32' };
    default: throw new Error(`Unknown profile field: ${key}`);
  }
}

// Legacy GATT characteristic offsets (appended to BLE_UUID.legacyCharBase)
export const LEGACY_OFFSETS = {
  gitHash:              '02',
  batterySOC:           '20',
  batteryVoltage:       '21',
  operatingState:       '22',
  stateElapsedTime:     '23',
  stateTotalTime:       '24',
  heaterTemp:           '25',
  heaterTempCommand:    '26',
  heaterPower:          '28',
  totalHeatCycles:      '2f',
  totalHeatCycleTime:   '30',
  batteryChargeState:   '31',
  batteryChargeETF:     '33',
  batteryTemp:          '34',
  uptime:               '35',
  approxDabsRemaining:  '3a',
  dabsPerDay:           '3b',
  batteryChargeSource:  '3e',
  chamberType:          '3f',
  modeCommand:          '40',
  heatCycleSelect:      '41',
  stealthMode:          '42',
  temperatureOverride:  '45',
  timeOverride:         '46',
  lanternColor:         '48',
  lanternTime:          '49',
  lanternStart:         '4a',
  ledBrightness:        '4b',
  readyModeCycle:       '4c',
  deviceName:           '4d',
  tripHeatCycles:       '51',
  heatCyclePointer:     '61',
  heatCycleName:        '62',
  heatCycleTemp:        '63',
  heatCycleTime:        '64',
  heatCycleColor:       '65',
  heatCycleBoostTemp:   '67',
  heatCycleBoostTime:   '68',
  accessSeedKey:        'e0',
};

export function legacyUuid(offsetHex) {
  return `${BLE_UUID.legacyCharBase}${offsetHex.toLowerCase()}`;
}

// ---------- Binary Codecs ----------

const textEnc = new TextEncoder();
const textDec = new TextDecoder();

export function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(' ');
}

function sha256Fallback(messageBytes) {
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  const msgLen = messageBytes.length;
  const bitLen = msgLen * 8;
  const totalLen = Math.ceil((msgLen + 9) / 64) * 64;
  const padded = new Uint8Array(totalLen);
  padded.set(messageBytes, 0);
  padded[msgLen] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(totalLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(totalLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const W = new Uint32Array(64);

  for (let off = 0; off < totalLen; off += 64) {
    for (let i = 0; i < 16; i++) W[i] = view.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
      const s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const ov = new DataView(out.buffer);
  [h0, h1, h2, h3, h4, h5, h6, h7].forEach((val, i) => ov.setUint32(i * 4, val, false));
  return out;
}

export async function computeHandshakeToken(keyB64, seedBytes) {
  const secret = base64ToBytes(keyB64);
  const combined = new Uint8Array(secret.length + 16);
  combined.set(secret, 0);
  combined.set(seedBytes.slice(0, 16), secret.length);
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.digest === 'function') {
    const digest = await crypto.subtle.digest('SHA-256', combined);
    return new Uint8Array(digest).slice(0, 16);
  }
  return sha256Fallback(combined).slice(0, 16);
}

export function encodeValue(spec, value) {
  switch (spec.type) {
    case 'float32': {
      const buf = new ArrayBuffer(4);
      new DataView(buf).setFloat32(0, Number(value), true);
      return new Uint8Array(buf);
    }
    case 'int32': {
      const buf = new ArrayBuffer(4);
      const scaled = Math.round(Number(value) * (spec.div || 1));
      new DataView(buf).setInt32(0, scaled, true);
      return new Uint8Array(buf);
    }
    case 'uint32': {
      const buf = new ArrayBuffer(4);
      new DataView(buf).setUint32(0, Math.max(0, Math.round(Number(value))), true);
      return new Uint8Array(buf);
    }
    case 'uint8': {
      return new Uint8Array([Number(value) & 0xff]);
    }
    case 'int8': {
      const buf = new ArrayBuffer(1);
      new DataView(buf).setInt8(0, Number(value));
      return new Uint8Array(buf);
    }
    case 'string': {
      return textEnc.encode(String(value));
    }
    case 'bytes': {
      return value instanceof Uint8Array ? value : new Uint8Array(value);
    }
    case 'rgbtApi2': {
      const { r = 255, g = 160, b = 30, anim = 1 } = value || {};
      return new Uint8Array([
        clampByte(r), clampByte(g), clampByte(b),
        0x00, // kind: 0 = plain RGB color
        clampByte(anim),
        0x00, 0x00, 0x00,
      ]);
    }
    default:
      throw new Error(`Unsupported encode type: ${spec.type}`);
  }
}

export function decodeValue(spec, bytes) {
  if (!bytes || bytes.length === 0) {
    return spec.type === 'string' ? '' : null;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  switch (spec.type) {
    case 'float32':
      return bytes.length >= 4 ? view.getFloat32(0, true) : null;
    case 'int32':
      return bytes.length >= 4 ? view.getInt32(0, true) / (spec.div || 1) : null;
    case 'uint32':
      return bytes.length >= 4 ? view.getUint32(0, true) : null;
    case 'uint8':
      return bytes[0];
    case 'int8':
      return view.getInt8(0);
    case 'string':
      return textDec.decode(bytes).replace(/\0+$/, '').trim();
    case 'bytes':
      return Array.from(bytes);
    case 'rgbtApi2': {
      if (bytes.length < 5) return { r: 245, g: 158, b: 11, anim: 1 };
      return {
        r: bytes[0],
        g: bytes[1],
        b: bytes[2],
        kind: bytes[3],
        anim: bytes[4] || 1,
      };
    }
    default:
      return Array.from(bytes);
  }
}

// ---------- Temperature & Color Helpers ----------

export function cToF(c) {
  return (c * 9) / 5 + 32;
}

export function fToC(f) {
  return ((f - 32) * 5) / 9;
}

export function clampByte(v) {
  return Math.max(0, Math.min(255, Math.round(Number(v) || 0)));
}

export function rgbToHex({ r, g, b }) {
  return (
    '#' +
    [r, g, b]
      .map((x) => clampByte(x).toString(16).padStart(2, '0'))
      .join('')
  );
}

export function hexToRgb(hex) {
  const clean = String(hex || '#f59e0b').replace('#', '');
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.padEnd(6, '0');
  const num = parseInt(full.slice(0, 6), 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function intensityToMode(val) {
  if (val == null || Number.isNaN(val)) return VAPOR_MODES[0];
  if (val >= 1.25) return VAPOR_MODES[3]; // XL
  if (val >= 0.75) return VAPOR_MODES[2]; // Max
  if (val >= 0.25) return VAPOR_MODES[1]; // High
  return VAPOR_MODES[0];                  // Standard
}
