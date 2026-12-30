// LunarPeak Achievements, Unlockable Colors & Themes, Session History, and Chamber Maintenance Engine
// All state persists offline in localStorage and syncs automatically with real hardware telemetry.

const ACH_STORAGE_KEY = 'lunarpeak.achievements.v1';
const SESSIONS_KEY = 'lunarpeak.sessions.v1';
const MAINT_KEY = 'lunarpeak.maintenance.v1';
const CUSTOM_MOODS_KEY = 'lunarpeak.customMoods.v1';

export const RANKS = [
  { minXp: 0,    name: 'New Moon',        icon: '🌑' },
  { minXp: 150,  name: 'Waxing Crescent', icon: '🌒' },
  { minXp: 350,  name: 'First Quarter',   icon: '🌓' },
  { minXp: 650,  name: 'Full Moon',       icon: '🌕' },
  { minXp: 1000, name: 'Blood Moon',      icon: '🔴' },
  { minXp: 1450, name: 'Supermoon',       icon: '✨' },
  { minXp: 1900, name: 'Lunar Legend',    icon: '👑' },
];

export const ACHIEVEMENTS = [
  {
    id: 'first_contact',
    title: 'First Contact',
    desc: 'Connect your Puffco device to LunarPeak',
    xp: 75,
    rewardColor: { name: 'Moonbeam Ice', hex: '#7dd3fc' },
    rewardTheme: null,
    target: 1,
    metric: 'connects',
  },
  {
    id: 'first_ignition',
    title: 'Ignition',
    desc: 'Complete your first heat cycle in LunarPeak',
    xp: 100,
    rewardColor: { name: 'Ember Gold', hex: '#f59e0b' },
    rewardTheme: null,
    target: 1,
    metric: 'sessions',
  },
  {
    id: 'flavor_chaser',
    title: 'Flavor Chaser',
    desc: 'Run a terpene-rich low-temp session (≤ 490°F)',
    xp: 100,
    rewardColor: { name: 'Terp Mint', hex: '#34d399' },
    rewardTheme: null,
    target: 1,
    metric: 'lowTempSessions',
  },
  {
    id: 'cloud_architect',
    title: 'Cloud Architect',
    desc: 'Run an XL Vapor or high-temp session (≥ 535°F)',
    xp: 120,
    rewardColor: { name: 'Supernova Rose', hex: '#f43f5e' },
    rewardTheme: null,
    target: 1,
    metric: 'xlSessions',
  },
  {
    id: 'double_up',
    title: 'Double Up',
    desc: 'Trigger an active-session Temp, Time, or Combo Boost',
    xp: 90,
    rewardColor: { name: 'Hyper Violet', hex: '#a78bfa' },
    rewardTheme: null,
    target: 1,
    metric: 'boosts',
  },
  {
    id: 'night_owl',
    title: 'Night Owl',
    desc: 'Complete a late-night session (10 PM – 4 AM)',
    xp: 140,
    rewardColor: { name: 'Nocturne Indigo', hex: '#6366f1' },
    rewardTheme: 'midnight',
    target: 1,
    metric: 'nightSessions',
  },
  {
    id: 'ghost_protocol',
    title: 'Ghost Protocol',
    desc: 'Enable Stealth Mode blackout lighting',
    xp: 80,
    rewardColor: { name: 'Obsidian Cyan', hex: '#22d3ee' },
    rewardTheme: null,
    target: 1,
    metric: 'stealthUses',
  },
  {
    id: 'beacon_keeper',
    title: 'Beacon Keeper',
    desc: 'Light up Mood Lantern mode on your device',
    xp: 80,
    rewardColor: { name: 'Solar Amber', hex: '#fb923c' },
    rewardTheme: null,
    target: 1,
    metric: 'lanternUses',
  },
  {
    id: 'vault_curator',
    title: 'Vault Curator',
    desc: 'Save 3 custom profiles to your Profile Vault',
    xp: 130,
    rewardColor: { name: 'Emerald Laser', hex: '#10b981' },
    rewardTheme: 'cyberjade',
    target: 3,
    metric: 'vaultCount',
  },
  {
    id: 'pack_master',
    title: 'Pack Master',
    desc: 'Deploy a stepped 4-Slot Pack to hardware',
    xp: 120,
    rewardColor: { name: 'Prism Coral', hex: '#fb7185' },
    rewardTheme: null,
    target: 1,
    metric: 'packsApplied',
  },
  {
    id: 'battery_guardian',
    title: 'Battery Guardian',
    desc: 'Turn on 80% Battery Preservation mode',
    xp: 90,
    rewardColor: { name: 'Volt Lime', hex: '#84cc16' },
    rewardTheme: null,
    target: 1,
    metric: 'battPreserveUses',
  },
  {
    id: 'custom_identity',
    title: 'Custom Identity',
    desc: 'Set a custom Puffco name or custom app title',
    xp: 100,
    rewardColor: { name: 'Champagne Star', hex: '#f3c98b' },
    rewardTheme: null,
    target: 1,
    metric: 'customIdentities',
  },
  {
    id: 'chamber_3dxl',
    title: '3DXL Club',
    desc: 'Connect with a 3DXL Chamber detected',
    xp: 120,
    rewardColor: { name: 'Titanium Orchid', hex: '#c084fc' },
    rewardTheme: null,
    target: 1,
    metric: 'has3dxl',
  },
  {
    id: 'designer_touch',
    title: "Designer's Touch",
    desc: 'Forge your own look in Custom Everything',
    xp: 110,
    rewardColor: { name: 'Iridescent Pearl', hex: '#e2e8f0' },
    rewardTheme: null,
    target: 1,
    metric: 'customThemeSaves',
  },
  {
    id: 'century_club',
    title: 'Century Club',
    desc: 'Reach 100 lifetime dabs on your Puffco',
    xp: 160,
    rewardColor: { name: 'Aurora Teal', hex: '#2dd4bf' },
    rewardTheme: 'nebula',
    target: 100,
    metric: 'lifetimeDabs',
  },
  {
    id: 'five_hundred',
    title: 'Five Hundred Strong',
    desc: 'Reach 500 lifetime dabs on your Puffco',
    xp: 220,
    rewardColor: { name: 'Plasma Vermilion', hex: '#ff5e5b' },
    rewardTheme: 'solarflare',
    target: 500,
    metric: 'lifetimeDabs',
  },
  {
    id: 'millennium_legend',
    title: 'Millennium Legend',
    desc: 'Reach 1,000 lifetime dabs on your Puffco',
    xp: 300,
    rewardColor: { name: 'Blood Moon Crimson', hex: '#ef4444' },
    rewardTheme: 'eclipse',
    target: 1000,
    metric: 'lifetimeDabs',
  },
  {
    id: 'creator_crown',
    title: "Creator's Crown",
    desc: 'Activate LunarPeak Creator Studio mode',
    xp: 200,
    rewardColor: { name: 'Lunar Crown Gold', hex: '#ffd166' },
    rewardTheme: 'creator',
    target: 1,
    metric: 'creatorActivated',
  },
];

function createEmptyProgress() {
  return {
    unlocked: {}, // { [achievementId]: timestamp }
    metrics: {
      connects: 0,
      sessions: 0,
      lowTempSessions: 0,
      xlSessions: 0,
      boosts: 0,
      nightSessions: 0,
      stealthUses: 0,
      lanternUses: 0,
      vaultCount: 0,
      packsApplied: 0,
      battPreserveUses: 0,
      customIdentities: 0,
      has3dxl: 0,
      customThemeSaves: 0,
      lifetimeDabs: 0,
      creatorActivated: 0,
    },
  };
}

export function loadAchievementData() {
  try {
    const raw = localStorage.getItem(ACH_STORAGE_KEY);
    if (!raw) return createEmptyProgress();
    const parsed = JSON.parse(raw);
    const base = createEmptyProgress();
    return {
      unlocked: parsed.unlocked && typeof parsed.unlocked === 'object' ? parsed.unlocked : {},
      metrics: { ...base.metrics, ...(parsed.metrics || {}) },
    };
  } catch {
    return createEmptyProgress();
  }
}

export function saveAchievementData(data) {
  try {
    localStorage.setItem(ACH_STORAGE_KEY, JSON.stringify(data));
  } catch {}
}

/**
 * Updates achievement metrics (incrementing or raising high-water mark) and returns
 * an array of newly unlocked achievement objects.
 */
export function recordAchievementMetrics(updates = {}, { creatorUnlockAll = false } = {}) {
  const data = loadAchievementData();
  for (const [key, spec] of Object.entries(updates)) {
    if (!(key in data.metrics)) continue;
    const prev = Number(data.metrics[key] || 0);
    if (typeof spec === 'object' && spec !== null && 'inc' in spec) {
      data.metrics[key] = prev + Number(spec.inc || 0);
    } else if (typeof spec === 'object' && spec !== null && 'max' in spec) {
      data.metrics[key] = Math.max(prev, Number(spec.max || 0));
    } else {
      data.metrics[key] = Math.max(prev, Number(spec || 0));
    }
  }

  const newlyUnlocked = [];
  const now = Date.now();
  for (const ach of ACHIEVEMENTS) {
    if (data.unlocked[ach.id]) continue;
    const current = Number(data.metrics[ach.id === 'creator_crown' ? 'creatorActivated' : ach.metric] || 0);
    if (current >= ach.target) {
      data.unlocked[ach.id] = now;
      newlyUnlocked.push(ach);
    }
  }

  saveAchievementData(data);
  return { data, newlyUnlocked, creatorUnlockAll };
}

export function getAchievementSummary(creatorUnlockAll = false) {
  const data = loadAchievementData();
  let xp = 0;
  let unlockedCount = 0;
  const unlockedColors = [];
  const unlockedThemes = new Set();

  const items = ACHIEVEMENTS.map((ach) => {
    const current = Math.min(ach.target, Number(data.metrics[ach.metric] || 0));
    const earned = Boolean(data.unlocked[ach.id]);
    const available = earned || creatorUnlockAll;
    if (earned) {
      xp += ach.xp;
      unlockedCount += 1;
    }
    if (available && ach.rewardColor) {
      unlockedColors.push({ ...ach.rewardColor, fromTitle: ach.title, achId: ach.id });
    }
    if (available && ach.rewardTheme) {
      unlockedThemes.add(ach.rewardTheme);
    }
    return {
      ...ach,
      current,
      pct: Math.min(100, Math.round((current / ach.target) * 100)),
      earned,
      available,
      unlockedAt: data.unlocked[ach.id] || null,
    };
  });

  let rank = RANKS[0];
  let nextRank = RANKS[1] || null;
  for (let i = 0; i < RANKS.length; i++) {
    if (xp >= RANKS[i].minXp) {
      rank = RANKS[i];
      nextRank = RANKS[i + 1] || null;
    }
  }

  const rankProgressPct = nextRank
    ? Math.min(100, Math.round(((xp - rank.minXp) / Math.max(1, nextRank.minXp - rank.minXp)) * 100))
    : 100;

  return {
    xp,
    unlockedCount,
    totalCount: ACHIEVEMENTS.length,
    rank,
    nextRank,
    rankProgressPct,
    unlockedColors,
    unlockedThemes,
    items,
  };
}

// ---------- Session History ----------

export function loadSessionHistory() {
  try {
    const raw = localStorage.getItem(SESSIONS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function appendSessionEntry(entry) {
  const list = loadSessionHistory();
  list.unshift({
    id: `sess-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: Date.now(),
    profileName: String(entry.profileName || 'Custom'),
    targetTempF: Math.round(Number(entry.targetTempF || 505)),
    peakTempF: Math.round(Number(entry.peakTempF || entry.targetTempF || 505)),
    durationSec: Math.round(Number(entry.durationSec || 45)),
    boosts: Number(entry.boosts || 0),
    chamber: String(entry.chamber || '3DXL'),
    simulated: Boolean(entry.simulated),
  });
  try {
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(list.slice(0, 120)));
  } catch {}
  return list;
}

export function clearSessionHistory() {
  try {
    localStorage.removeItem(SESSIONS_KEY);
  } catch {}
}

export function getSessionAnalytics() {
  const list = loadSessionHistory();
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const sevenDaysAgo = Date.now() - 7 * 86400 * 1000;

  let todayCount = 0;
  let weekCount = 0;
  let tempSum = 0;
  for (const s of list) {
    if (s.timestamp >= startOfToday) todayCount += 1;
    if (s.timestamp >= sevenDaysAgo) weekCount += 1;
    tempSum += Number(s.targetTempF || 0);
  }

  return {
    totalLogged: list.length,
    todayCount,
    weekCount,
    avgTempF: list.length ? Math.round(tempSum / list.length) : 0,
    recent: list.slice(0, 12),
  };
}

// ---------- Chamber Cleaning & Maintenance Tracker ----------

export function loadMaintenance() {
  try {
    const raw = localStorage.getItem(MAINT_KEY);
    return {
      cleanIntervalDabs: 50,
      lastCleanHardwareDabs: null,
      manualDabsSinceClean: 0,
      lastCleanedAt: null,
      ...(raw ? JSON.parse(raw) : {}),
    };
  } catch {
    return {
      cleanIntervalDabs: 50,
      lastCleanHardwareDabs: null,
      manualDabsSinceClean: 0,
      lastCleanedAt: null,
    };
  }
}

export function saveMaintenance(m) {
  try {
    localStorage.setItem(MAINT_KEY, JSON.stringify(m));
  } catch {}
}

export function markChamberCleaned(currentHardwareDabs = null) {
  const m = loadMaintenance();
  m.lastCleanHardwareDabs = currentHardwareDabs != null && currentHardwareDabs > 0 ? currentHardwareDabs : null;
  m.manualDabsSinceClean = 0;
  m.lastCleanedAt = Date.now();
  saveMaintenance(m);
  return m;
}

export function incrementCleanCounter() {
  const m = loadMaintenance();
  m.manualDabsSinceClean = Number(m.manualDabsSinceClean || 0) + 1;
  saveMaintenance(m);
  return m;
}

// ---------- Custom Saved Moods ----------

export function loadCustomMoods() {
  try {
    const raw = localStorage.getItem(CUSTOM_MOODS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function saveCustomMood({ name, hex, anim }) {
  const list = loadCustomMoods();
  list.unshift({
    id: `mood-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: String(name || 'Custom Mood').trim().slice(0, 24),
    hex: String(hex || '#f59e0b'),
    anim: Number(anim || 1),
  });
  try {
    localStorage.setItem(CUSTOM_MOODS_KEY, JSON.stringify(list.slice(0, 24)));
  } catch {}
  return list;
}

export function deleteCustomMood(id) {
  const next = loadCustomMoods().filter((m) => m.id !== id);
  try {
    localStorage.setItem(CUSTOM_MOODS_KEY, JSON.stringify(next));
  } catch {}
  return next;
}
