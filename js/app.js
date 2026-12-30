// LunarPeak — Main UI Controller & Reactive State Layer

import { PuffcoBleDriver } from './ble.js';
import { PuffcoSimulator } from './simulator.js';
import { soundEngine } from './audio.js';
import {
  LED_ANIM_LABELS,
  PUFFCO_OUI_PREFIXES,
  VAPOR_MODES,
  cToF,
  fToC,
  hexToRgb,
  intensityToMode,
  rgbToHex,
} from './protocol.js';
import {
  CONCENTRATE_TEMPLATES,
  addToVault,
  buildSteppedPack,
  exportVaultJson,
  importVaultJson,
  loadVault,
  removeFromVault,
  templateToHardwareProfile,
} from './library.js';

const PREFS_KEY = 'lunarpeak.prefs.v1';
const DIAL_ARC_LEN = 433.54;

const THEMES = [
  { id: 'lunar',    name: 'Lunar',    sub: 'Moonlit Obsidian', bg: '#0b0d12', accent: '#e2c799' },
  { id: 'onyx',     name: 'Onyx',     sub: 'Matte Graphite',   bg: '#0c0d0f', accent: '#f59e0b' },
  { id: 'pearl',    name: 'Pearl',    sub: 'Ceramic Light',    bg: '#f3f1ec', accent: '#b47b38' },
  { id: 'flourish', name: 'Flourish', sub: 'Anodized Forest',  bg: '#0c1410', accent: '#d98a4e' },
  { id: 'desert',   name: 'Desert',   sub: 'Copper Sand',      bg: '#14110e', accent: '#e07a5f' },
  { id: 'guardian', name: 'Guardian', sub: 'Titanium Steel',   bg: '#0f1216', accent: '#38bdf8' },
  { id: 'daybreak', name: 'Daybreak', sub: 'Solar Dusk',       bg: '#101216', accent: '#f97316' },
];

const MOOD_SWATCHES = [
  '#e2c799', '#f59e0b', '#f97316', '#ef4444',
  '#f43f5e', '#10b981', '#14b8a6', '#38bdf8',
  '#3b82f6', '#eab308', '#84cc16', '#f8fafc',
];

const $ = (id) => document.getElementById(id);

const prefs = loadPrefs();
let activeDriver = null;
let deviceState = null;
let lastOpState = 'Idle';
let tempHistory = []; // { t: ms, tempF: number, targetF: number }
let pendingLoadProfile = null;
let moodSelectedColor = '#e2c799';
let moodSelectedAnim = 5;
let editorIntensity = 0.5;
let toastTimer = null;

const bleDriver = new PuffcoBleDriver({
  onState: (st) => handleDeviceState(st),
  onLog: (entry) => appendLog(entry),
  onDisconnect: () => handleDisconnected(),
});

const simDriver = new PuffcoSimulator({
  onState: (st) => handleDeviceState(st),
  onLog: (entry) => appendLog(entry),
  onDisconnect: () => handleDisconnected(),
});

// Initialize with idle disconnected state
deviceState = bleDriver.state;

const KNOWN_DEVICES_KEY = 'lunarpeak.knownDevices.v1';

function loadPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return {
      unit: 'F',
      theme: 'lunar',
      chime: true,
      autoReconnect: true,
      customName: '',
      ...(raw ? JSON.parse(raw) : {}),
    };
  } catch {
    return { unit: 'F', theme: 'lunar', chime: true, autoReconnect: true, customName: '' };
  }
}

function savePrefs() {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {}
}

function loadKnownDevices() {
  try {
    const raw = localStorage.getItem(KNOWN_DEVICES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function rememberPuffcoDevice({ id = '', bleName = '', hwName = '' }) {
  const cleanId = String(id || '').trim();
  const cleanBle = String(bleName || '').trim();
  const cleanHw = String(hwName || '').trim();
  if (!cleanId && !cleanBle && !cleanHw) return;

  const list = loadKnownDevices().filter((d) => {
    if (cleanId && d.id === cleanId) return false;
    if (!cleanId && cleanHw && d.hwName?.toLowerCase() === cleanHw.toLowerCase()) return false;
    return true;
  });

  list.unshift({
    id: cleanId,
    bleName: cleanBle,
    hwName: cleanHw,
    lastConnected: Date.now(),
  });

  try {
    localStorage.setItem(KNOWN_DEVICES_KEY, JSON.stringify(list.slice(0, 10)));
  } catch {}
}

function formatTemp(tempC, withUnit = true) {
  if (tempC == null || Number.isNaN(tempC)) return '—';
  const v = prefs.unit === 'C' ? Math.round(tempC) : Math.round(cToF(tempC));
  return withUnit ? `${v}°${prefs.unit}` : `${v}`;
}

function formatDeltaTemp(deltaC) {
  if (prefs.unit === 'C') return `+${Math.round(deltaC)}°C`;
  return `+${Math.round((deltaC * 9) / 5)}°F`;
}

function formatDuration(sec) {
  const s = Math.max(0, Math.round(sec || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

function appendLog({ time, level, msg }) {
  const box = $('ble-log-box');
  if (!box) return;
  const ts = (time || new Date()).toTimeString().slice(0, 8);
  const line = document.createElement('div');
  line.className = 'log-line';
  line.innerHTML = `<span class="log-ts">${ts}</span><span class="log-${level || 'info'}">${escapeHtml(msg)}</span>`;
  box.appendChild(line);
  while (box.children.length > 100) box.removeChild(box.firstChild);
  box.scrollTop = box.scrollHeight;
}

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function applyTheme(themeId) {
  const found = THEMES.find((t) => t.id === themeId) || THEMES[0];
  prefs.theme = found.id;
  document.documentElement.setAttribute('data-theme', found.id);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', found.bg);
  savePrefs();
  renderThemes();
  drawTempChart();
}

function openModal(id) {
  $(id)?.classList.add('open');
}

function closeModal(id) {
  $(id)?.classList.remove('open');
}

// ---------- Connection Handlers ----------

async function connectReal({ scanAll = null } = {}) {
  soundEngine.unlock();
  if (!PuffcoBleDriver.isSupported()) {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(location.href).catch(() => {});
    }
    showToast('Open this link in Path Browser or Bluefy (URL copied)');
    openModal('modal-connect');
    return;
  }
  if (activeDriver === simDriver && simDriver.connected) {
    await simDriver.disconnect();
  }
  activeDriver = bleDriver;
  bleDriver.autoReconnect = prefs.autoReconnect;

  const customInput = $('input-custom-ble-name');
  const customName = (customInput ? customInput.value : prefs.customName || '').trim();
  if (customName !== (prefs.customName || '')) {
    prefs.customName = customName;
    savePrefs();
  }

  $('header-status-dot').className = 'status-dot connecting';
  $('header-connect-label').textContent = 'Pairing…';

  try {
    await bleDriver.connect({ scanAll, customName });
    rememberPuffcoDevice({
      id: bleDriver.device?.id || '',
      bleName: bleDriver.device?.name || '',
      hwName: bleDriver.state.deviceName || '',
    });
    closeModal('modal-connect');
    showToast(`Connected to ${bleDriver.state.deviceName}`);
  } catch (err) {
    if (err?.name !== 'NotFoundError') {
      showToast(err.message);
    }
    handleDisconnected();
  }
}

async function connectSimulator(model = 'peakpro') {
  soundEngine.unlock();
  if (activeDriver === bleDriver && bleDriver.connected) {
    await bleDriver.disconnect();
  }
  activeDriver = simDriver;
  tempHistory = [];
  await simDriver.connect({ model });
  closeModal('modal-connect');
  showToast(model === 'proxy' ? 'New Proxy Simulator active' : 'Peak Pro 3DXL Simulator active');
}

async function disconnectCurrent() {
  if (activeDriver && activeDriver.connected) {
    await activeDriver.disconnect();
  }
  closeModal('modal-connect');
  showToast('Disconnected');
}

function handleDisconnected() {
  deviceState = { ...deviceState, connected: false };
  renderAll();
}

function handleDeviceState(st) {
  const prevState = lastOpState;
  deviceState = st;
  lastOpState = st.operatingState;

  // Trigger audio ready cue when transitioning from Preheat -> Active
  if (prevState === 'HeatCyclePreheat' && st.operatingState === 'HeatCycleActive') {
    soundEngine.playReady();
    showToast('Chamber Ready — Enjoy your session');
  }

  // Record temperature history sample
  const now = Date.now();
  const lastSample = tempHistory[tempHistory.length - 1];
  if (!lastSample || now - lastSample.t >= 450) {
    tempHistory.push({
      t: now,
      tempF: cToF(st.heaterTempC),
      targetF: cToF(st.targetTempC),
    });
    if (tempHistory.length > 160) tempHistory.shift();
  }

  renderAll();
}

// ---------- Rendering ----------

function renderAll() {
  const st = deviceState;
  const connected = Boolean(st?.connected);
  const heating = st.operatingState === 'HeatCyclePreheat' || st.operatingState === 'HeatCycleActive';

  // Header
  $('header-device-name').textContent = connected ? st.deviceName : 'LunarPeak';
  $('header-protocol').textContent = connected ? st.protocolLabel : 'Ready to pair • No cloud login';

  const dot = $('header-status-dot');
  dot.className = 'status-dot' + (connected ? (st.simulated ? ' simulated' : ' connected') : '');
  $('header-connect-label').textContent = connected ? (st.simulated ? 'Demo' : 'Live') : 'Connect';

  const battPill = $('header-battery');
  battPill.hidden = !connected;
  if (connected) {
    const pct = Math.round(st.battSoc || 0);
    $('header-battery-val').textContent = `${pct}%`;
    battPill.classList.toggle('charging', st.battChargeState === 'Charging' || st.battChargeState === 'Top-Up');
    battPill.classList.toggle('low', pct <= 20);
  }

  // Banner & Disconnect button
  $('connect-banner').style.display = connected ? 'none' : 'flex';
  $('btn-modal-disconnect').hidden = !connected;

  // Dial & Session Controls
  renderDial(st, connected, heating);
  renderSessionSlots(st, connected, heating);
  drawTempChart();

  // Quick toggles
  $('btn-quick-stealth').disabled = !connected;
  $('btn-quick-stealth').classList.toggle('on', connected && st.stealthMode);
  $('btn-quick-lantern').disabled = !connected;
  $('btn-quick-lantern').classList.toggle('on', connected && st.lanternOn);
  $('btn-quick-chime').classList.toggle('on', prefs.chime);
  $('quick-chime-label').textContent = prefs.chime ? 'Chime On' : 'Chime Off';

  // Profiles tab
  renderDeviceProfilesList(st, connected, heating);
  $('btn-apply-pack').disabled = !connected || heating;

  // Lights tab
  renderLightsState(st, connected);

  // Device & Telemetry tab
  renderDeviceTelemetry(st, connected);
}

function renderDial(st, connected, heating) {
  const activeProf = st.profiles[st.selectedProfile] || st.profiles[0];
  const profHex = activeProf?.color ? rgbToHex(activeProf.color) : 'var(--accent)';
  const currentF = cToF(st.heaterTempC);
  const targetC = heating ? st.targetTempC : (activeProf?.tempC || st.targetTempC);
  const targetF = cToF(targetC);

  $('dial-chamber-chip').textContent = connected ? `Chamber: ${st.chamberType}` : 'Chamber: —';
  const stateChip = $('dial-state-chip');
  if (!connected) {
    stateChip.textContent = 'Offline';
    stateChip.className = 'state-chip';
  } else if (st.operatingState === 'HeatCyclePreheat') {
    stateChip.textContent = 'Preheating';
    stateChip.className = 'state-chip preheat';
  } else if (st.operatingState === 'HeatCycleActive') {
    stateChip.textContent = 'Ready • Active';
    stateChip.className = 'state-chip active';
  } else if (st.heaterTempC > 55) {
    stateChip.textContent = 'Cooling';
    stateChip.className = 'state-chip';
  } else {
    stateChip.textContent = 'Standby';
    stateChip.className = 'state-chip';
  }

  $('dial-temp-val').textContent = formatTemp(st.heaterTempC, false);
  $('dial-temp-unit').textContent = `°${prefs.unit}`;
  $('dial-target-val').textContent = formatTemp(targetC, true);

  const vaporMode = intensityToMode(activeProf?.intensity);
  $('dial-vapor-badge').textContent = vaporMode.label;

  // Timer readout
  const timerEl = $('dial-timer-val');
  if (st.operatingState === 'HeatCycleActive') {
    const remaining = Math.max(0, (st.stateTotalSec || activeProf.timeSec) - st.stateElapsedSec);
    timerEl.textContent = formatDuration(remaining);
  } else if (st.operatingState === 'HeatCyclePreheat') {
    timerEl.textContent = `Heating • ${Math.round(st.stateElapsedSec)}s`;
  } else {
    timerEl.textContent = connected ? `${Math.round(activeProf.timeSec)}s cycle` : '';
  }

  // Arc math: map 70°F..650°F across 0..1
  const norm = (f) => Math.max(0, Math.min(1, (f - 70) / (650 - 70)));
  const targetFrac = norm(targetF);
  const liveFrac = norm(currentF);

  $('dial-target-arc').style.strokeDashoffset = (DIAL_ARC_LEN * (1 - targetFrac)).toFixed(1);
  const liveArc = $('dial-live-arc');
  liveArc.style.strokeDashoffset = (DIAL_ARC_LEN * (1 - liveFrac)).toFixed(1);
  liveArc.style.stroke = heating ? profHex : 'var(--accent)';

  // Primary CTA button
  const btnHeat = $('btn-heat-toggle');
  btnHeat.disabled = !connected;
  if (heating) {
    btnHeat.className = 'btn btn-danger btn-heat-main';
    btnHeat.textContent = 'Stop Heat Cycle';
  } else {
    btnHeat.className = 'btn btn-primary btn-heat-main';
    btnHeat.textContent = connected ? `Heat "${activeProf.name}"` : 'Connect to Heat';
  }

  // Boost buttons
  const canBoost = connected && heating;
  $('btn-boost-temp').disabled = !canBoost;
  $('btn-boost-time').disabled = !canBoost;
  $('btn-boost-both').disabled = !canBoost;
  $('boost-temp-label').textContent = formatDeltaTemp(activeProf.boostTempC || 5.56);
  $('boost-time-label').textContent = `+${Math.round(activeProf.boostTimeSec || 15)}s`;

  $('chart-power-meta').textContent = `${(st.heaterPowerW || 0).toFixed(1)} W`;
}

function renderSessionSlots(st, connected, heating) {
  const grid = $('session-slots-grid');
  grid.innerHTML = st.profiles
    .map((p, idx) => {
      const hex = rgbToHex(p.color || { r: 245, g: 158, b: 11 });
      const selected = idx === st.selectedProfile;
      const vapor = intensityToMode(p.intensity).label;
      return `
        <button type="button" class="slot-tile ${selected ? 'selected' : ''}" data-select-slot="${idx}" ${!connected || heating ? 'disabled' : ''}>
          <div class="slot-top">
            <span class="slot-swatch" style="background:${hex};"></span>
            <span class="slot-name">${escapeHtml(p.name)}</span>
            <span class="slot-vapor-tag">${vapor}</span>
          </div>
          <div class="slot-metrics">
            <span class="slot-temp">${formatTemp(p.tempC, true)}</span>
            <span class="slot-time">${Math.round(p.timeSec)}s</span>
          </div>
        </button>
      `;
    })
    .join('');

  $('slots-meta').textContent = heating ? 'Locked while heating' : 'Tap to switch slot';
}

function renderDeviceProfilesList(st, connected, heating) {
  const container = $('device-profiles-list');
  container.innerHTML = st.profiles
    .map((p, idx) => {
      const hex = rgbToHex(p.color || { r: 245, g: 158, b: 11 });
      const vapor = intensityToMode(p.intensity).label;
      return `
        <div class="profile-row">
          <div class="profile-row-left">
            <span class="profile-dot-lg" style="background:${hex};"></span>
            <div class="profile-info">
              <div class="profile-info-name">Slot ${idx + 1} · ${escapeHtml(p.name)}</div>
              <div class="profile-info-meta">${formatTemp(p.tempC)} · ${Math.round(p.timeSec)}s · ${vapor} · Boost ${formatDeltaTemp(p.boostTempC)}/+${Math.round(p.boostTimeSec)}s</div>
            </div>
          </div>
          <div class="profile-row-actions">
            <button type="button" class="btn btn-secondary btn-sm" data-edit-slot="${idx}" ${!connected || heating ? 'disabled' : ''}>Edit</button>
          </div>
        </div>
      `;
    })
    .join('');
}

function renderTemplatesList() {
  const container = $('lib-panel-templates');
  container.innerHTML = CONCENTRATE_TEMPLATES.map((tpl) => {
    const hex = rgbToHex(tpl.color);
    const vapor = intensityToMode(tpl.intensity).label;
    const tempDisplay = prefs.unit === 'C' ? `${Math.round(fToC(tpl.tempF))}°C` : `${tpl.tempF}°F`;
    return `
      <div class="profile-row">
        <div class="profile-row-left">
          <span class="profile-dot-lg" style="background:${hex};"></span>
          <div class="profile-info">
            <div class="profile-info-name">${escapeHtml(tpl.name)}</div>
            <div class="profile-info-meta">${tempDisplay} · ${tpl.timeSec}s · ${vapor}</div>
            <div class="profile-info-note">${escapeHtml(tpl.note)}</div>
          </div>
        </div>
        <div class="profile-row-actions">
          <button type="button" class="btn btn-primary btn-sm" data-load-template="${tpl.id}">Load</button>
        </div>
      </div>
    `;
  }).join('');
}

function renderVaultList() {
  const vault = loadVault();
  const container = $('vault-list');
  if (vault.length === 0) {
    container.innerHTML = `
      <p class="banner-desc" style="padding:12px 0;">
        Your local profile vault is empty. Edit any hardware slot and tap <strong>Copy to Vault</strong>, or load a template to automatically archive your replaced slot here.
      </p>`;
    return;
  }

  container.innerHTML = vault
    .map((v) => {
      const hex = rgbToHex(v.color || { r: 245, g: 158, b: 11 });
      const vapor = intensityToMode(v.intensity).label;
      const tempDisplay = prefs.unit === 'C' ? `${Math.round(fToC(v.tempF))}°C` : `${v.tempF}°F`;
      return `
        <div class="profile-row">
          <div class="profile-row-left">
            <span class="profile-dot-lg" style="background:${hex};"></span>
            <div class="profile-info">
              <div class="profile-info-name">${escapeHtml(v.name)}</div>
              <div class="profile-info-meta">${tempDisplay} · ${v.timeSec}s · ${vapor}</div>
              <div class="profile-info-note">${escapeHtml(v.note || 'Saved profile')}</div>
            </div>
          </div>
          <div class="profile-row-actions">
            <button type="button" class="btn btn-primary btn-sm" data-load-vault="${v.id}">Load</button>
            <button type="button" class="btn btn-ghost btn-sm" data-del-vault="${v.id}" aria-label="Delete">✕</button>
          </div>
        </div>
      `;
    })
    .join('');
}

function renderPackPreview() {
  const minF = Number($('pack-min-range').value);
  const maxF = Math.max(minF + 15, Number($('pack-max-range').value));
  const timeSec = Number($('pack-time-range').value);
  $('pack-min-val').textContent = prefs.unit === 'C' ? `${Math.round(fToC(minF))}°C` : `${minF}°F`;
  $('pack-max-val').textContent = prefs.unit === 'C' ? `${Math.round(fToC(maxF))}°C` : `${maxF}°F`;
  $('pack-time-val').textContent = `${timeSec}s`;

  const pack = buildSteppedPack(minF, maxF, timeSec, deviceState?.chamberType === '3DXL');
  $('pack-preview').innerHTML = pack
    .map((p, i) => `
      <div class="slot-tile" style="cursor:default;">
        <div class="slot-top">
          <span class="slot-swatch" style="background:${rgbToHex(p.color)};"></span>
          <span class="slot-name">${i + 1}. ${p.name}</span>
          <span class="slot-vapor-tag">${intensityToMode(p.intensity).label}</span>
        </div>
        <div class="slot-metrics">
          <span class="slot-temp">${formatTemp(p.tempC)}</span>
          <span class="slot-time">${p.timeSec}s</span>
        </div>
      </div>
    `)
    .join('');
}

function renderLightsState(st, connected) {
  $('lantern-status-meta').textContent = connected && st.lanternOn
    ? `Active · ${formatDuration(st.lanternRemainingSec)}`
    : 'Off';

  const btnLantern = $('btn-lantern-toggle');
  btnLantern.disabled = !connected;
  btnLantern.textContent = st.lanternOn ? 'Turn Lantern Off' : 'Turn Lantern On';
  btnLantern.className = st.lanternOn ? 'btn btn-danger' : 'btn btn-primary';

  $('btn-apply-active-color').disabled = !connected;

  const stealthToggle = $('toggle-stealth');
  stealthToggle.disabled = !connected;
  stealthToggle.checked = Boolean(st.stealthMode);

  const bMaster = $('bright-master');
  bMaster.disabled = !connected;
  const zones = st.ledBrightness || [255, 255, 255, 255];
  const avgPct = Math.round(((zones[0] + zones[1] + zones[2] + zones[3]) / 4 / 255) * 100);
  if (document.activeElement !== bMaster) {
    bMaster.value = Math.max(15, avgPct);
    $('bright-master-val').textContent = `${Math.max(15, avgPct)}%`;
  }

  document.querySelectorAll('.bright-zone').forEach((input) => {
    const z = Number(input.dataset.zone);
    input.disabled = !connected;
    const pct = Math.max(15, Math.round(((zones[z] ?? 255) / 255) * 100));
    if (document.activeElement !== input) {
      input.value = pct;
      $(`bright-${z}-val`).textContent = `${pct}%`;
    }
  });
}

function renderDeviceTelemetry(st, connected) {
  $('tele-protocol-badge').textContent = connected ? st.protocolLabel : 'Offline';
  $('stat-total-dabs').textContent = connected ? st.totalHeatCycles.toLocaleString() : '—';
  $('stat-dabs-day').textContent = connected ? `${(st.dabsPerDay || 0).toFixed(1)} / day` : '— / day';
  $('stat-dabs-rem').textContent = connected ? `~${st.approxDabsRemaining}` : '—';
  $('stat-batt-volts').textContent = connected && st.battVolts ? `${st.battVolts.toFixed(2)} V` : '— V';
  $('stat-chamber').textContent = connected ? st.chamberType : '—';
  $('stat-power').textContent = connected ? `${(st.heaterPowerW || 0).toFixed(1)} W` : '0.0 W';
  $('stat-trip-dabs').textContent = connected ? st.tripHeatCycles.toLocaleString() : '—';
  $('btn-reset-trip').disabled = !connected;

  $('toggle-batt-preserve').disabled = !connected || st.family === 'legacy';
  $('toggle-batt-preserve').checked = st.maxBattSoc <= 85;

  const readySel = $('select-ready-mode');
  readySel.disabled = !connected;
  readySel.value = String(st.readyModeCycle ?? -1);

  const nameInput = $('input-device-name');
  nameInput.disabled = !connected;
  $('btn-save-name').disabled = !connected;
  if (document.activeElement !== nameInput) {
    nameInput.value = connected ? st.deviceName : '';
  }

  $('info-serial').textContent = connected ? st.serialNumber : '—';
  $('info-fw').textContent = connected ? st.gitHash : '—';
  $('info-charge').textContent = connected ? `${st.battChargeState} (${st.battChargeSource})` : '—';
  $('info-btemp').textContent = connected && st.battTempC ? formatTemp(st.battTempC) : '—';

  $('btn-sleep-device').disabled = !connected;
  $('btn-poweroff-device').disabled = !connected;

  $('unit-f').classList.toggle('active', prefs.unit === 'F');
  $('unit-c').classList.toggle('active', prefs.unit === 'C');
  $('toggle-autoreconnect').checked = prefs.autoReconnect;
}

function renderMoodControls() {
  $('mood-swatch-grid').innerHTML = MOOD_SWATCHES.map(
    (hex) => `
      <button type="button" class="color-swatch ${hex.toLowerCase() === moodSelectedColor.toLowerCase() ? 'selected' : ''}"
              data-mood-hex="${hex}" style="background:${hex};" aria-label="Color ${hex}"></button>`
  ).join('');

  $('mood-anim-pills').innerHTML = LED_ANIM_LABELS.map(
    (m) => `
      <button type="button" class="choice-pill ${m.id === moodSelectedAnim ? 'active' : ''}" data-mood-anim="${m.id}">
        ${m.name}
      </button>`
  ).join('');
}

function renderThemes() {
  $('themes-grid').innerHTML = THEMES.map(
    (t) => `
      <button type="button" class="theme-btn ${prefs.theme === t.id ? 'active' : ''}" data-set-theme="${t.id}">
        <span class="theme-preview" style="background:${t.bg};">
          <span class="theme-preview-dot" style="background:${t.accent};"></span>
        </span>
        <span>
          <div class="theme-name">${t.name}</div>
          <div class="theme-sub">${t.sub}</div>
        </span>
      </button>`
  ).join('');
}

// ---------- Live Temperature Graph (High-DPI Canvas) ----------

function drawTempChart() {
  const canvas = $('temp-chart');
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;

  const dpr = window.devicePixelRatio || 1;
  const w = Math.round(rect.width * dpr);
  const h = Math.round(rect.height * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }

  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  const styles = getComputedStyle(document.documentElement);
  const accent = styles.getPropertyValue('--accent').trim() || '#f59e0b';
  const muted = styles.getPropertyValue('--text-muted').trim() || '#71717a';
  const border = styles.getPropertyValue('--border-subtle').trim() || 'rgba(255,255,255,0.08)';

  const padL = 42 * dpr;
  const padR = 12 * dpr;
  const padT = 14 * dpr;
  const padB = 18 * dpr;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const minF = 60;
  const maxF = 620;
  const yFor = (f) => padT + plotH * (1 - Math.max(0, Math.min(1, (f - minF) / (maxF - minF))));

  // Horizontal reference lines
  ctx.font = `${10 * dpr}px "JetBrains Mono", monospace`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  [100, 300, 500, 600].forEach((refF) => {
    const y = yFor(refF);
    ctx.strokeStyle = border;
    ctx.lineWidth = 1 * dpr;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(w - padR, y);
    ctx.stroke();

    ctx.fillStyle = muted;
    const lbl = prefs.unit === 'C' ? `${Math.round(fToC(refF))}°` : `${refF}°`;
    ctx.fillText(lbl, padL - 6 * dpr, y);
  });

  // Target setpoint dashed line
  const activeProf = deviceState.profiles[deviceState.selectedProfile] || deviceState.profiles[0];
  const targetF = cToF(
    deviceState.operatingState === 'HeatCyclePreheat' || deviceState.operatingState === 'HeatCycleActive'
      ? deviceState.targetTempC
      : activeProf.tempC
  );
  const ty = yFor(targetF);
  ctx.save();
  ctx.setLineDash([4 * dpr, 4 * dpr]);
  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 1.5 * dpr;
  ctx.beginPath();
  ctx.moveTo(padL, ty);
  ctx.lineTo(w - padR, ty);
  ctx.stroke();
  ctx.restore();

  if (tempHistory.length < 2) {
    ctx.fillStyle = muted;
    ctx.textAlign = 'center';
    ctx.font = `${11 * dpr}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText('Live chamber telemetry streams here during sessions', padL + plotW / 2, padT + plotH / 2);
    return;
  }

  // Live thermal trace
  const stepX = plotW / Math.max(1, tempHistory.length - 1);
  ctx.beginPath();
  tempHistory.forEach((pt, i) => {
    const x = padL + i * stepX;
    const y = yFor(pt.tempF);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.4 * dpr;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Subtle gradient fill under curve
  ctx.lineTo(padL + (tempHistory.length - 1) * stepX, padT + plotH);
  ctx.lineTo(padL, padT + plotH);
  ctx.closePath();
  const grad = ctx.createLinearGradient(0, padT, 0, padT + plotH);
  grad.addColorStop(0, accent + '38');
  grad.addColorStop(1, accent + '00');
  ctx.fillStyle = grad;
  ctx.fill();
}

// ---------- Profile Editor Modal ----------

function openProfileEditor(slotIndex) {
  const p = deviceState.profiles[slotIndex];
  if (!p) return;

  $('modal-editor-title').textContent = `Edit Slot ${slotIndex + 1}`;
  $('edit-slot-index').value = String(slotIndex);
  $('edit-name').value = p.name;

  const tempF = Math.max(400, Math.min(644, Math.round(cToF(p.tempC))));
  $('edit-temp').value = String(tempF);
  $('edit-temp-val').textContent = prefs.unit === 'C' ? `${Math.round(fToC(tempF))}°C` : `${tempF}°F`;

  const timeSec = Math.max(15, Math.min(120, Math.round(p.timeSec)));
  $('edit-time').value = String(timeSec);
  $('edit-time-val').textContent = `${timeSec}s`;

  const bTempF = Math.max(0, Math.min(36, Math.round((p.boostTempC * 9) / 5)));
  $('edit-btemp').value = String(bTempF);
  $('edit-btemp-val').textContent = prefs.unit === 'C' ? `+${Math.round((bTempF * 5) / 9)}°C` : `+${bTempF}°F`;

  const bTime = Math.max(0, Math.min(60, Math.round(p.boostTimeSec)));
  $('edit-btime').value = String(bTime);
  $('edit-btime-val').textContent = `+${bTime}s`;

  editorIntensity = p.intensity ?? 0.5;
  renderEditorVaporPills();

  const animSel = $('edit-color-anim');
  animSel.innerHTML = LED_ANIM_LABELS.map((m) => `<option value="${m.id}">${m.name}</option>`).join('');
  animSel.value = String(p.color?.anim || 1);
  $('edit-color').value = rgbToHex(p.color || { r: 245, g: 158, b: 11 });

  openModal('modal-profile-editor');
}

function renderEditorVaporPills() {
  const currentMode = intensityToMode(editorIntensity);
  $('edit-vapor-pills').innerHTML = VAPOR_MODES.map(
    (m) => `
      <button type="button" class="choice-pill ${m.id === currentMode.id ? 'active' : ''}" data-edit-vapor="${m.value}">
        ${m.label}${m.xlOnly ? ' (3DXL)' : ''}
      </button>`
  ).join('');
}

function openSlotPicker(profileToLoad) {
  if (!activeDriver?.connected) {
    showToast('Connect a Puffco (or Demo Simulator) to load profiles');
    openModal('modal-connect');
    return;
  }
  pendingLoadProfile = profileToLoad;
  $('modal-picker-title').textContent = `Load "${profileToLoad.name}"`;
  $('picker-slots-grid').innerHTML = deviceState.profiles
    .map((p, idx) => `
      <button type="button" class="slot-tile" data-confirm-load-slot="${idx}">
        <div class="slot-top">
          <span class="slot-swatch" style="background:${rgbToHex(p.color)};"></span>
          <span class="slot-name">Slot ${idx + 1}: ${escapeHtml(p.name)}</span>
        </div>
        <div class="slot-metrics">
          <span class="slot-temp">${formatTemp(p.tempC)}</span>
          <span class="slot-time">${Math.round(p.timeSec)}s</span>
        </div>
      </button>
    `)
    .join('');
  openModal('modal-slot-picker');
}

// ---------- Event Wiring ----------

function bindEvents() {
  // Bottom Tab Navigation
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
      document.querySelectorAll('.view-panel').forEach((p) => p.classList.toggle('active', p.id === `view-${target}`));
      if (target === 'session') setTimeout(drawTempChart, 20);
      if (target === 'profiles') {
        renderTemplatesList();
        renderVaultList();
        renderPackPreview();
      }
    });
  });

  // Modal open/close
  $('btn-open-connect').addEventListener('click', () => openModal('modal-connect'));
  $('btn-banner-guide').addEventListener('click', () => openModal('modal-connect'));
  $('btn-banner-connect').addEventListener('click', () => connectReal());
  $('btn-banner-demo').addEventListener('click', () => connectSimulator('peakpro'));

  $('btn-modal-connect').addEventListener('click', () => connectReal({ scanAll: null }));
  $('btn-modal-scan-all').addEventListener('click', () => connectReal({ scanAll: true }));
  $('btn-modal-scan-filtered').addEventListener('click', () => connectReal({ scanAll: false }));
  $('btn-modal-sim-peak').addEventListener('click', () => connectSimulator('peakpro'));
  $('btn-modal-sim-proxy').addEventListener('click', () => connectSimulator('proxy'));
  $('btn-modal-disconnect').addEventListener('click', () => disconnectCurrent());

  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.close));
  });
  document.querySelectorAll('.modal-backdrop').forEach((bg) => {
    bg.addEventListener('click', (e) => {
      if (e.target === bg) closeModal(bg.id);
    });
  });

  // Heat Start/Stop
  $('btn-heat-toggle').addEventListener('click', async () => {
    if (!activeDriver?.connected) return;
    soundEngine.unlock();
    const heating =
      deviceState.operatingState === 'HeatCyclePreheat' ||
      deviceState.operatingState === 'HeatCycleActive';
    try {
      if (heating) {
        soundEngine.playStop();
        await activeDriver.stopHeatCycle();
      } else {
        tempHistory = [];
        soundEngine.playStart();
        await activeDriver.startHeatCycle(deviceState.selectedProfile);
      }
    } catch (err) {
      showToast(err.message);
    }
  });

  // Boost buttons
  $('btn-boost-temp').addEventListener('click', async () => {
    const p = deviceState.profiles[deviceState.selectedProfile];
    try {
      soundEngine.playBoost();
      await activeDriver.boostTemp(p?.boostTempC || 5.56);
      showToast(`Temp boosted ${formatDeltaTemp(p?.boostTempC || 5.56)}`);
    } catch (e) { showToast(e.message); }
  });

  $('btn-boost-time').addEventListener('click', async () => {
    const p = deviceState.profiles[deviceState.selectedProfile];
    try {
      soundEngine.playBoost();
      await activeDriver.boostTime(p?.boostTimeSec || 15);
      showToast(`Added +${Math.round(p?.boostTimeSec || 15)}s`);
    } catch (e) { showToast(e.message); }
  });

  $('btn-boost-both').addEventListener('click', async () => {
    const p = deviceState.profiles[deviceState.selectedProfile];
    try {
      soundEngine.playBoost();
      await activeDriver.boostTemp(p?.boostTempC || 5.56);
      await activeDriver.boostTime(p?.boostTimeSec || 15);
      showToast('Boosted Temp + Time');
    } catch (e) { showToast(e.message); }
  });

  // Quick toggles on Session screen
  $('btn-quick-stealth').addEventListener('click', async () => {
    try {
      soundEngine.playTap();
      await activeDriver.setStealthMode(!deviceState.stealthMode);
    } catch (e) { showToast(e.message); }
  });

  $('btn-quick-lantern').addEventListener('click', async () => {
    try {
      soundEngine.playTap();
      const rgb = hexToRgb(moodSelectedColor);
      await activeDriver.setLantern(!deviceState.lanternOn, { ...rgb, anim: moodSelectedAnim });
    } catch (e) { showToast(e.message); }
  });

  $('btn-quick-chime').addEventListener('click', () => {
    prefs.chime = !prefs.chime;
    soundEngine.setEnabled(prefs.chime);
    if (prefs.chime) soundEngine.playTap();
    savePrefs();
    renderAll();
  });

  // Delegated clicks for Slots, Profile Edit, Templates, Vault, Themes, Mood Swatches
  document.addEventListener('click', async (e) => {
    const slotBtn = e.target.closest('[data-select-slot]');
    if (slotBtn && !slotBtn.disabled && activeDriver?.connected) {
      soundEngine.playTap();
      try {
        await activeDriver.selectProfile(Number(slotBtn.dataset.selectSlot));
      } catch (err) { showToast(err.message); }
      return;
    }

    const editBtn = e.target.closest('[data-edit-slot]');
    if (editBtn && !editBtn.disabled) {
      openProfileEditor(Number(editBtn.dataset.editSlot));
      return;
    }

    const vaporBtn = e.target.closest('[data-edit-vapor]');
    if (vaporBtn) {
      editorIntensity = Number(vaporBtn.dataset.editVapor);
      renderEditorVaporPills();
      return;
    }

    const tplBtn = e.target.closest('[data-load-template]');
    if (tplBtn) {
      const tpl = CONCENTRATE_TEMPLATES.find((t) => t.id === tplBtn.dataset.loadTemplate);
      if (tpl) openSlotPicker(templateToHardwareProfile(tpl));
      return;
    }

    const vaultLoadBtn = e.target.closest('[data-load-vault]');
    if (vaultLoadBtn) {
      const item = loadVault().find((v) => v.id === vaultLoadBtn.dataset.loadVault);
      if (item) openSlotPicker(templateToHardwareProfile(item));
      return;
    }

    const vaultDelBtn = e.target.closest('[data-del-vault]');
    if (vaultDelBtn) {
      removeFromVault(vaultDelBtn.dataset.delVault);
      renderVaultList();
      showToast('Removed from Vault');
      return;
    }

    const confirmSlotBtn = e.target.closest('[data-confirm-load-slot]');
    if (confirmSlotBtn && pendingLoadProfile && activeDriver?.connected) {
      const slotIdx = Number(confirmSlotBtn.dataset.confirmLoadSlot);
      const oldProfile = deviceState.profiles[slotIdx];
      if (oldProfile) addToVault(oldProfile, `Backed up from Slot ${slotIdx + 1}`);
      try {
        await activeDriver.saveProfile(slotIdx, pendingLoadProfile);
        closeModal('modal-slot-picker');
        renderVaultList();
        showToast(`Loaded into Slot ${slotIdx + 1}`);
      } catch (err) { showToast(err.message); }
      return;
    }

    const moodSwatch = e.target.closest('[data-mood-hex]');
    if (moodSwatch) {
      moodSelectedColor = moodSwatch.dataset.moodHex;
      $('mood-color-picker').value = moodSelectedColor;
      renderMoodControls();
      if (activeDriver?.connected && deviceState.lanternOn) {
        const rgb = hexToRgb(moodSelectedColor);
        activeDriver.setLantern(true, { ...rgb, anim: moodSelectedAnim }).catch(() => {});
      }
      return;
    }

    const moodAnimBtn = e.target.closest('[data-mood-anim]');
    if (moodAnimBtn) {
      moodSelectedAnim = Number(moodAnimBtn.dataset.moodAnim);
      renderMoodControls();
      if (activeDriver?.connected && deviceState.lanternOn) {
        const rgb = hexToRgb(moodSelectedColor);
        activeDriver.setLantern(true, { ...rgb, anim: moodSelectedAnim }).catch(() => {});
      }
      return;
    }

    const themeBtn = e.target.closest('[data-set-theme]');
    if (themeBtn) {
      applyTheme(themeBtn.dataset.setTheme);
      showToast(`Theme: ${themeBtn.querySelector('.theme-name').textContent}`);
    }
  });

  // Library subtabs
  document.querySelectorAll('[data-lib]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.lib;
      document.querySelectorAll('[data-lib]').forEach((b) => b.classList.toggle('active', b === btn));
      $('lib-panel-templates').hidden = mode !== 'templates';
      $('lib-panel-vault').hidden = mode !== 'vault';
      $('lib-panel-pack').hidden = mode !== 'pack';
      if (mode === 'vault') renderVaultList();
      if (mode === 'pack') renderPackPreview();
    });
  });

  // Pack builder sliders & apply
  ['pack-min-range', 'pack-max-range', 'pack-time-range'].forEach((id) => {
    $(id).addEventListener('input', renderPackPreview);
  });

  $('btn-apply-pack').addEventListener('click', async () => {
    if (!activeDriver?.connected) return;
    const minF = Number($('pack-min-range').value);
    const maxF = Math.max(minF + 15, Number($('pack-max-range').value));
    const timeSec = Number($('pack-time-range').value);
    const pack = buildSteppedPack(minF, maxF, timeSec, deviceState.chamberType === '3DXL');
    try {
      for (let i = 0; i < 4; i++) {
        addToVault(deviceState.profiles[i], `Backup before 4-Pack (Slot ${i + 1})`);
        await activeDriver.saveProfile(i, pack[i]);
      }
      renderVaultList();
      showToast('All 4 slots written to device');
    } catch (err) {
      showToast(err.message);
    }
  });

  // Vault JSON export/import
  $('btn-export-vault').addEventListener('click', () => {
    const json = exportVaultJson(deviceState.profiles);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lunarpeak-profiles-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported profiles JSON');
  });

  $('btn-import-vault').addEventListener('click', () => $('input-import-vault').click());
  $('input-import-vault').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const { added } = importVaultJson(text);
      renderVaultList();
      showToast(`Imported ${added} profile${added === 1 ? '' : 's'} to Vault`);
    } catch (err) {
      showToast(`Import failed: ${err.message}`);
    }
    e.target.value = '';
  });

  // Profile editor sliders & submit
  $('edit-temp').addEventListener('input', (e) => {
    const f = Number(e.target.value);
    $('edit-temp-val').textContent = prefs.unit === 'C' ? `${Math.round(fToC(f))}°C` : `${f}°F`;
  });
  $('edit-time').addEventListener('input', (e) => {
    $('edit-time-val').textContent = `${e.target.value}s`;
  });
  $('edit-btemp').addEventListener('input', (e) => {
    const f = Number(e.target.value);
    $('edit-btemp-val').textContent = prefs.unit === 'C' ? `+${Math.round((f * 5) / 9)}°C` : `+${f}°F`;
  });
  $('edit-btime').addEventListener('input', (e) => {
    $('edit-btime-val').textContent = `+${e.target.value}s`;
  });

  $('btn-editor-save-vault').addEventListener('click', () => {
    const prof = readEditorForm();
    addToVault(prof, 'Saved from editor');
    renderVaultList();
    showToast(`Saved "${prof.name}" to Vault`);
  });

  $('form-profile-editor').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!activeDriver?.connected) return;
    const slotIdx = Number($('edit-slot-index').value);
    const prof = readEditorForm();
    try {
      await activeDriver.saveProfile(slotIdx, prof);
      closeModal('modal-profile-editor');
      showToast(`Saved Slot ${slotIdx + 1}: ${prof.name}`);
    } catch (err) {
      showToast(err.message);
    }
  });

  // Lights tab controls
  $('mood-color-picker').addEventListener('input', (e) => {
    moodSelectedColor = e.target.value;
    renderMoodControls();
  });

  $('btn-lantern-toggle').addEventListener('click', async () => {
    if (!activeDriver?.connected) return;
    try {
      const rgb = hexToRgb(moodSelectedColor);
      await activeDriver.setLantern(!deviceState.lanternOn, { ...rgb, anim: moodSelectedAnim });
    } catch (err) { showToast(err.message); }
  });

  $('btn-apply-active-color').addEventListener('click', async () => {
    if (!activeDriver?.connected) return;
    const idx = deviceState.selectedProfile;
    const prof = deviceState.profiles[idx];
    const rgb = hexToRgb(moodSelectedColor);
    try {
      await activeDriver.saveProfile(idx, { ...prof, color: { ...rgb, anim: moodSelectedAnim } });
      showToast(`Updated Slot ${idx + 1} LED color`);
    } catch (err) { showToast(err.message); }
  });

  $('toggle-stealth').addEventListener('change', async (e) => {
    if (!activeDriver?.connected) return;
    try {
      await activeDriver.setStealthMode(e.target.checked);
    } catch (err) { showToast(err.message); }
  });

  $('bright-master').addEventListener('input', (e) => {
    $('bright-master-val').textContent = `${e.target.value}%`;
  });
  $('bright-master').addEventListener('change', async (e) => {
    if (!activeDriver?.connected) return;
    const raw = Math.round((Number(e.target.value) / 100) * 255);
    try {
      await activeDriver.setLedBrightness([raw, raw, raw, raw]);
    } catch (err) { showToast(err.message); }
  });

  document.querySelectorAll('.bright-zone').forEach((input) => {
    const z = Number(input.dataset.zone);
    input.addEventListener('input', () => {
      $(`bright-${z}-val`).textContent = `${input.value}%`;
    });
    input.addEventListener('change', async () => {
      if (!activeDriver?.connected) return;
      const next = [...(deviceState.ledBrightness || [255, 255, 255, 255])];
      next[z] = Math.round((Number(input.value) / 100) * 255);
      try {
        await activeDriver.setLedBrightness(next);
      } catch (err) { showToast(err.message); }
    });
  });

  // Device settings
  $('unit-f').addEventListener('click', () => {
    prefs.unit = 'F';
    savePrefs();
    renderAll();
    renderTemplatesList();
    renderVaultList();
    renderPackPreview();
  });

  $('unit-c').addEventListener('click', () => {
    prefs.unit = 'C';
    savePrefs();
    renderAll();
    renderTemplatesList();
    renderVaultList();
    renderPackPreview();
  });

  $('toggle-batt-preserve').addEventListener('change', async (e) => {
    if (!activeDriver?.connected) return;
    try {
      await activeDriver.setBatteryPreservation(e.target.checked);
      showToast(e.target.checked ? '80% charge limit enabled' : '100% full charge enabled');
    } catch (err) {
      e.target.checked = !e.target.checked;
      showToast(err.message);
    }
  });

  $('select-ready-mode').addEventListener('change', async (e) => {
    if (!activeDriver?.connected) return;
    try {
      await activeDriver.setReadyMode(Number(e.target.value));
      showToast('Ready Mode updated');
    } catch (err) { showToast(err.message); }
  });

  $('toggle-autoreconnect').addEventListener('change', (e) => {
    prefs.autoReconnect = e.target.checked;
    bleDriver.autoReconnect = prefs.autoReconnect;
    savePrefs();
  });

  $('btn-save-name').addEventListener('click', async () => {
    if (!activeDriver?.connected) return;
    const val = $('input-device-name').value.trim();
    if (!val) return;
    try {
      await activeDriver.setDeviceName(val);
      prefs.customName = val;
      savePrefs();
      const customBleInput = $('input-custom-ble-name');
      if (customBleInput) customBleInput.value = val;
      if (activeDriver === bleDriver) {
        rememberPuffcoDevice({
          id: bleDriver.device?.id || '',
          bleName: bleDriver.device?.name || '',
          hwName: val,
        });
      }
      showToast(`Renamed to "${val}"`);
    } catch (err) { showToast(err.message); }
  });

  $('input-custom-ble-name')?.addEventListener('input', (e) => {
    prefs.customName = e.target.value.trim();
    savePrefs();
  });

  $('btn-reset-trip').addEventListener('click', async () => {
    if (!activeDriver?.connected) return;
    try {
      await activeDriver.resetTripCounter();
      showToast('Trip odometer reset');
    } catch (err) { showToast(err.message); }
  });

  $('btn-sleep-device').addEventListener('click', async () => {
    if (!activeDriver?.connected) return;
    try {
      await activeDriver.sleepDevice();
      showToast('Device put to sleep');
    } catch (err) { showToast(err.message); }
  });

  $('btn-poweroff-device').addEventListener('click', async () => {
    if (!activeDriver?.connected) return;
    if (!confirm('Power off your Puffco device completely?')) return;
    try {
      await activeDriver.powerOffDevice();
      showToast('Device powering off');
    } catch (err) { showToast(err.message); }
  });

  $('btn-clear-log').addEventListener('click', () => {
    $('ble-log-box').innerHTML = '';
  });

  window.addEventListener('resize', drawTempChart);
}

function readEditorForm() {
  const rgb = hexToRgb($('edit-color').value);
  return {
    name: $('edit-name').value.trim().slice(0, 31) || 'Custom',
    tempC: fToC(Number($('edit-temp').value)),
    timeSec: Number($('edit-time').value),
    boostTempC: (Number($('edit-btemp').value) * 5) / 9,
    boostTimeSec: Number($('edit-btime').value),
    intensity: editorIntensity,
    color: { ...rgb, anim: Number($('edit-color-anim').value) || 1 },
  };
}

// ---------- macOS Desktop (Electron) CoreBluetooth Scanner & Menu IPC ----------

function isUnnamedBleDevice(name) {
  const n = String(name || '').trim();
  return !n || /^unknown or unsupported device/i.test(n) || /^unnamed/i.test(n);
}

function isLikelyPuffcoDevice(name) {
  const n = String(name || '').trim();
  if (!n) return false;
  if (/peak|puffco|proxy/i.test(n)) return true;
  const upper = n.replace(/[:-]/g, '').toUpperCase();
  if (/^[0-9A-F]{12}$/.test(upper)) {
    return PUFFCO_OUI_PREFIXES.some((prefix) => upper.startsWith(prefix));
  }
  return false;
}

function classifyMacBleDevice(device, customQuery, knownDevices) {
  const name = String(device.deviceName || '').trim();
  const id = String(device.deviceId || '').trim();
  const nameLower = name.toLowerCase();

  const isSaved = knownDevices.some((k) => {
    if (k.id && id && k.id === id) return true;
    if (k.bleName && nameLower && k.bleName.toLowerCase() === nameLower) return true;
    if (k.hwName && nameLower && k.hwName.toLowerCase() === nameLower) return true;
    return false;
  });
  if (isSaved) return { rank: 4, badge: 'Saved Puffco', highlight: true };

  const customLower = String(customQuery || '').trim().toLowerCase();
  if (customLower && nameLower && nameLower.includes(customLower)) {
    return { rank: 3, badge: 'Your Puffco', highlight: true };
  }

  if (isLikelyPuffcoDevice(name)) {
    return { rank: 2, badge: 'Puffco', highlight: true };
  }

  if (!isUnnamedBleDevice(name)) {
    return { rank: 1, badge: '', highlight: false };
  }

  return { rank: 0, badge: '', highlight: false };
}

function setupDesktopIntegration() {
  const desk = window.lunarDesktop;
  if (!desk?.isElectron) return;

  if (desk.platform === 'darwin') {
    document.body.classList.add('platform-mac');
    const guideBtn = $('btn-banner-guide');
    if (guideBtn) guideBtn.textContent = 'Pairing Help';
    const modalTitle = $('modal-connect-title');
    if (modalTitle) modalTitle.textContent = 'Connect Puffco (macOS)';
    const modalPrimary = $('btn-modal-connect');
    if (modalPrimary) modalPrimary.textContent = 'Scan & Connect Puffco (Any Name)';
  }

  let latestDevices = [];

  const renderMacScannerList = () => {
    const listEl = $('mac-device-list');
    if (!listEl) return;

    const searchRaw = ($('mac-scan-search')?.value || '').trim();
    const searchLower = searchRaw.toLowerCase();
    const hideUnnamed = Boolean($('toggle-hide-unnamed')?.checked);
    const knownDevices = loadKnownDevices();
    const customPref = (prefs.customName || '').trim();

    // Deduplicate by deviceId while keeping the latest advertised name
    const byId = new Map();
    for (const d of latestDevices) {
      if (!d?.deviceId) continue;
      byId.set(d.deviceId, d);
    }

    const enriched = [...byId.values()].map((d) => ({
      device: d,
      meta: classifyMacBleDevice(d, customPref, knownDevices),
    }));

    const filtered = enriched.filter(({ device, meta }) => {
      const name = String(device.deviceName || '').trim();
      const id = String(device.deviceId || '').trim();
      if (searchLower) {
        return name.toLowerCase().includes(searchLower) || id.toLowerCase().includes(searchLower);
      }
      if (hideUnnamed && meta.rank === 0) return false;
      return true;
    });

    filtered.sort((a, b) => {
      if (a.meta.rank !== b.meta.rank) return b.meta.rank - a.meta.rank;
      return String(a.device.deviceName || '').localeCompare(String(b.device.deviceName || ''));
    });

    const totalCount = enriched.length;
    const hiddenCount = totalCount - filtered.length;
    const prevScrollTop = listEl.scrollTop;

    if (!filtered.length) {
      $('mac-scan-status').textContent = totalCount
        ? `Found ${totalCount} device${totalCount === 1 ? '' : 's'} (${hiddenCount} hidden by filter)`
        : 'Scanning nearby Bluetooth devices… Hold Peak button ~6s until BLUE.';
      listEl.innerHTML = `<p class="banner-desc" style="padding:10px 0;">${
        searchLower
          ? `No nearby Bluetooth device matches "${escapeHtml(searchRaw)}". Clear search or uncheck "Hide unnamed".`
          : 'Searching for named Bluetooth devices… Uncheck "Hide unnamed" to show unnamed BLE IDs too.'
      }</p>`;
      return;
    }

    $('mac-scan-status').textContent =
      `Showing ${filtered.length} of ${totalCount} device${totalCount === 1 ? '' : 's'} — click your Puffco (any custom name works)`;

    listEl.innerHTML = filtered
      .map(({ device: d, meta }) => {
        const name = d.deviceName || 'Unnamed BLE Device';
        const shortId = String(d.deviceId || '').slice(0, 18);
        return `
          <button type="button" class="mac-device-row ${meta.highlight ? 'is-puffco' : ''}" data-mac-ble-id="${escapeHtml(d.deviceId)}">
            <div>
              <div class="mac-device-name">${escapeHtml(name)}</div>
              <div class="mac-device-id mono">${escapeHtml(shortId)}</div>
            </div>
            ${meta.badge ? `<span class="mac-puffco-badge">${escapeHtml(meta.badge)}</span>` : '<span class="card-meta">Connect →</span>'}
          </button>
        `;
      })
      .join('');

    listEl.scrollTop = prevScrollTop;
  };

  const cancelDesktopScan = () => {
    latestDevices = [];
    closeModal('modal-mac-scanner');
    desk.cancelScan();
  };

  $('btn-mac-scan-close')?.addEventListener('click', cancelDesktopScan);
  $('btn-mac-scan-cancel')?.addEventListener('click', cancelDesktopScan);
  $('modal-mac-scanner')?.addEventListener('click', (e) => {
    if (e.target.id === 'modal-mac-scanner') cancelDesktopScan();
  });
  $('mac-scan-search')?.addEventListener('input', renderMacScannerList);
  $('toggle-hide-unnamed')?.addEventListener('change', renderMacScannerList);

  $('mac-device-list')?.addEventListener('click', (e) => {
    const row = e.target.closest('[data-mac-ble-id]');
    if (!row) return;
    const id = row.dataset.macBleId;
    closeModal('modal-mac-scanner');
    desk.selectDevice(id);
  });

  desk.onDeviceList((devices) => {
    const scannerModal = $('modal-mac-scanner');
    const wasOpen = scannerModal?.classList.contains('open');
    closeModal('modal-connect');
    openModal('modal-mac-scanner');
    if (!wasOpen) {
      const searchEl = $('mac-scan-search');
      if (searchEl) searchEl.value = '';
    }
    latestDevices = Array.isArray(devices) ? devices : [];
    renderMacScannerList();
  });

  desk.onMenuAction((action) => {
    if (action === 'open-connect') openModal('modal-connect');
    else if (action === 'toggle-heat') $('btn-heat-toggle')?.click();
    else if (action === 'demo-peak') connectSimulator('peakpro');
    else if (action === 'disconnect') disconnectCurrent();
  });
}

// ---------- Boot ----------

function init() {
  soundEngine.setEnabled(prefs.chime);
  applyTheme(prefs.theme);
  const customBleInput = $('input-custom-ble-name');
  if (customBleInput && prefs.customName) {
    customBleInput.value = prefs.customName;
  }
  renderMoodControls();
  renderTemplatesList();
  renderVaultList();
  renderPackPreview();
  bindEvents();
  setupDesktopIntegration();
  renderAll();

  if (!PuffcoBleDriver.isSupported()) {
    $('banner-desc-text').innerHTML =
      '<strong>Bluetooth unavailable in this browser.</strong> On iPhone/iPad, open <code>iitzlunarttv.github.io/lunarpeak/</code> inside <strong>Path Browser</strong> or <strong>Bluefy</strong> (Safari blocks Web Bluetooth).';
  }

  appendLog({
    time: new Date(),
    level: 'info',
    msg: window.lunarDesktop?.isElectron
      ? 'LunarPeak macOS Desktop ready (CoreBluetooth bridge active).'
      : PuffcoBleDriver.isSupported()
        ? 'Web Bluetooth API ready. Tap Connect or Try Live Simulator.'
        : 'Web Bluetooth unavailable in this browser — open on iPhone in Path Browser or Bluefy, or use Live Simulator.',
  });

  // Register offline Service Worker only in browser mode (not inside Electron app bundle)
  if (!window.lunarDesktop?.isElectron && 'serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  // Optional ?demo query param for instant testing
  const params = new URLSearchParams(location.search);
  if (params.has('demo')) {
    connectSimulator(params.get('demo') === 'proxy' ? 'proxy' : 'peakpro');
  }
}

init();
