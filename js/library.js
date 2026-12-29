// Curated Concentrate Templates, Local Profile Vault, Pack Builder & JSON Import/Export

import { fToC, cToF } from './protocol.js';

const VAULT_STORAGE_KEY = 'lunarpeak.profileVault.v1';

export const CONCENTRATE_TEMPLATES = [
  {
    id: 'tpl-terp-sipper',
    category: 'Rosin & Terps',
    name: 'Terp Sipper',
    tempF: 455,
    timeSec: 55,
    boostTempF: 10,
    boostTimeSec: 15,
    intensity: 0.0,
    color: { r: 56, g: 189, b: 248, anim: 5 },
    note: 'Ultra-low temp for delicate live hash rosin & maximum terpene preservation.',
  },
  {
    id: 'tpl-hash-rosin',
    category: 'Rosin & Terps',
    name: 'Hash Rosin',
    tempF: 480,
    timeSec: 50,
    boostTempF: 10,
    boostTimeSec: 15,
    intensity: 0.5,
    color: { r: 45, g: 212, b: 191, anim: 5 },
    note: 'Sweet spot for cold-cure & fresh-press rosin with smooth, clean melt.',
  },
  {
    id: 'tpl-live-resin',
    category: 'Daily Drivers',
    name: 'Live Resin',
    tempF: 505,
    timeSec: 45,
    boostTempF: 10,
    boostTimeSec: 15,
    intensity: 1.0,
    color: { r: 16, g: 185, b: 129, anim: 1 },
    note: 'Balanced flavor and dense vapor for live resin, sauce, and sugar.',
  },
  {
    id: 'tpl-badder-daily',
    category: 'Daily Drivers',
    name: 'Badder Daily',
    tempF: 515,
    timeSec: 50,
    boostTempF: 10,
    boostTimeSec: 15,
    intensity: 1.0,
    color: { r: 234, g: 179, b: 8, anim: 1 },
    note: 'Reliable all-day profile for badder, budder, and crumble.',
  },
  {
    id: 'tpl-3dxl-cloud',
    category: '3DXL Heavy',
    name: '3DXL Cloud',
    tempF: 525,
    timeSec: 55,
    boostTempF: 10,
    boostTimeSec: 20,
    intensity: 1.5,
    color: { r: 245, g: 158, b: 11, anim: 6 },
    note: 'Full XL vapor control built for deep 3DXL chamber draws.',
  },
  {
    id: 'tpl-diamonds',
    category: '3DXL Heavy',
    name: 'Diamonds & THCa',
    tempF: 545,
    timeSec: 45,
    boostTempF: 15,
    boostTimeSec: 15,
    intensity: 1.5,
    color: { r: 244, g: 63, b: 94, anim: 7 },
    note: 'High-heat extraction for crystalline THCa diamonds and heavy finishes.',
  },
  {
    id: 'tpl-quick-reheat',
    category: 'Utility',
    name: 'Quick Cleanup',
    tempF: 530,
    timeSec: 25,
    boostTempF: 10,
    boostTimeSec: 10,
    intensity: 1.0,
    color: { r: 251, g: 146, b: 60, anim: 1 },
    note: 'Short 25-second finish cycle to clear leftover puddles without scorching.',
  },
  {
    id: 'tpl-party-sesh',
    category: 'Utility',
    name: 'Extended Sesh',
    tempF: 500,
    timeSec: 90,
    boostTempF: 10,
    boostTimeSec: 20,
    intensity: 1.0,
    color: { r: 96, g: 165, b: 250, anim: 21 },
    note: 'Long 90-second shared session with steady heat retention.',
  },
];

export function templateToHardwareProfile(tpl) {
  return {
    name: tpl.name.slice(0, 31),
    tempC: fToC(tpl.tempF),
    timeSec: tpl.timeSec,
    boostTempC: (tpl.boostTempF * 5) / 9,
    boostTimeSec: tpl.boostTimeSec,
    intensity: tpl.intensity,
    color: { ...tpl.color },
  };
}

export function loadVault() {
  try {
    const raw = localStorage.getItem(VAULT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveVault(items) {
  try {
    localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Storage quota exceeded
  }
}

export function addToVault(profile, note = 'Saved from device') {
  const vault = loadVault();
  const tempF = Math.round(cToF(profile.tempC));
  const boostTempF = Math.round((profile.boostTempC * 9) / 5);

  // Avoid exact duplicate spam
  const exists = vault.some(
    (v) =>
      v.name === profile.name &&
      Math.abs(v.tempF - tempF) <= 1 &&
      v.timeSec === profile.timeSec &&
      Math.abs((v.intensity ?? 0) - (profile.intensity ?? 0)) < 0.1
  );
  if (exists) return vault;

  const entry = {
    id: `vault-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: profile.name || 'Custom Profile',
    tempF,
    timeSec: Math.round(profile.timeSec || 45),
    boostTempF: Math.max(0, boostTempF),
    boostTimeSec: Math.round(profile.boostTimeSec || 15),
    intensity: profile.intensity ?? 0.5,
    color: { ...(profile.color || { r: 245, g: 158, b: 11, anim: 1 }) },
    note,
    createdAt: new Date().toISOString(),
  };

  const next = [entry, ...vault];
  saveVault(next);
  return next;
}

export function removeFromVault(id) {
  const next = loadVault().filter((v) => v.id !== id);
  saveVault(next);
  return next;
}

export function buildSteppedPack(minF, maxF, timeSec = 50, is3DXL = true) {
  const lo = Math.max(400, Math.min(620, Math.round(minF)));
  const hi = Math.max(lo + 15, Math.min(644, Math.round(maxF)));
  const step = (hi - lo) / 3;
  const labels = ['Low Flavor', 'Mid Daily', 'High Vapor', 'Peak Finish'];
  const colors = [
    { r: 56,  g: 189, b: 248, anim: 5 },
    { r: 16,  g: 185, b: 129, anim: 1 },
    { r: 245, g: 158, b: 11,  anim: 6 },
    { r: 244, g: 63,  b: 94,  anim: 7 },
  ];
  const intensities = is3DXL ? [0.0, 0.5, 1.0, 1.5] : [0.0, 0.5, 1.0, 1.0];

  return [0, 1, 2, 3].map((i) => ({
    name: labels[i],
    tempC: fToC(Math.round(lo + step * i)),
    timeSec,
    boostTempC: (10 * 5) / 9,
    boostTimeSec: 15,
    intensity: intensities[i],
    color: colors[i],
  }));
}

export function exportVaultJson(deviceProfiles = []) {
  const payload = {
    app: 'LunarPeak',
    version: 1,
    exportedAt: new Date().toISOString(),
    deviceSlots: deviceProfiles.map((p) => ({
      name: p.name,
      tempF: Math.round(cToF(p.tempC)),
      timeSec: Math.round(p.timeSec),
      boostTempF: Math.round((p.boostTempC * 9) / 5),
      boostTimeSec: Math.round(p.boostTimeSec),
      intensity: p.intensity ?? 0,
      color: p.color,
    })),
    vault: loadVault(),
  };
  return JSON.stringify(payload, null, 2);
}

export function importVaultJson(jsonText) {
  const parsed = JSON.parse(jsonText);
  const incoming = [];
  if (Array.isArray(parsed.vault)) incoming.push(...parsed.vault);
  if (Array.isArray(parsed.deviceSlots)) incoming.push(...parsed.deviceSlots);
  if (Array.isArray(parsed)) incoming.push(...parsed);

  let vault = loadVault();
  let added = 0;
  for (const item of incoming) {
    if (!item || typeof item.tempF !== 'number') continue;
    const before = vault.length;
    vault = addToVault(
      {
        name: String(item.name || 'Imported').slice(0, 31),
        tempC: fToC(Math.max(400, Math.min(644, item.tempF))),
        timeSec: Math.max(15, Math.min(120, Math.round(item.timeSec || 45))),
        boostTempC: ((item.boostTempF ?? 10) * 5) / 9,
        boostTimeSec: Math.max(0, Math.min(60, Math.round(item.boostTimeSec ?? 15))),
        intensity: Number(item.intensity ?? 0.5),
        color: item.color || { r: 245, g: 158, b: 11, anim: 1 },
      },
      'Imported backup'
    );
    if (vault.length > before) added++;
  }
  return { vault, added };
}
