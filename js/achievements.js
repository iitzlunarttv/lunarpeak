// LunarPeak Achievements, Unlockable Colors & Special FX, Role Perks, Session History, and Maintenance Engine
// All state persists offline in localStorage and syncs automatically with real hardware telemetry.

const ACH_STORAGE_KEY = 'lunarpeak.achievements.v1';
const SESSIONS_KEY = 'lunarpeak.sessions.v1';
const MAINT_KEY = 'lunarpeak.maintenance.v1';
const CUSTOM_MOODS_KEY = 'lunarpeak.customMoods.v1';

export const RANKS = [
  { minXp: 0,    name: 'New Moon',          icon: '🌑' },
  { minXp: 150,  name: 'Waxing Crescent',   icon: '🌒' },
  { minXp: 350,  name: 'First Quarter',     icon: '🌓' },
  { minXp: 650,  name: 'Full Moon',         icon: '🌕' },
  { minXp: 1000, name: 'Blood Moon',        icon: '🔴' },
  { minXp: 1450, name: 'Supermoon',         icon: '✨' },
  { minXp: 1950, name: 'Celestial',         icon: '🌌' },
  { minXp: 2550, name: 'Cosmic Sovereign',  icon: '☄️' },
  { minXp: 3250, name: 'Lunar Legend',      icon: '👑' },
  { minXp: 4000, name: 'Mythic Architect',  icon: '💠' },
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
    id: 'marathon_session',
    title: 'Marathon Clouds',
    desc: 'Trigger 3 or more boosts in a single heat cycle',
    xp: 140,
    rewardColor: { name: 'Electric Magenta', hex: '#e879f9' },
    rewardTheme: null,
    target: 3,
    metric: 'maxSessionBoosts',
  },
  {
    id: 'boost_addict',
    title: 'Overclocked',
    desc: 'Trigger 15 total active-session boosts',
    xp: 160,
    rewardColor: { name: 'Overdrive Orange', hex: '#ff7b00' },
    rewardTheme: null,
    target: 15,
    metric: 'boosts',
  },
  {
    id: 'early_bird',
    title: 'Dawn Patrol',
    desc: 'Complete an early morning session (5 AM – 10 AM)',
    xp: 120,
    rewardColor: { name: 'Sunrise Peach', hex: '#fda4af' },
    rewardTheme: null,
    target: 1,
    metric: 'morningSessions',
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
    id: 'mood_alchemist',
    title: 'Mood Alchemist',
    desc: 'Save 3 custom RGB moods in Mood Lantern Studio',
    xp: 125,
    rewardColor: { name: 'Bioluminescent Aqua', hex: '#06b6d4' },
    rewardTheme: null,
    target: 3,
    metric: 'savedMoodsCount',
  },
  {
    id: 'temp_tuner',
    title: 'Precision Tuner',
    desc: 'Fine-tune your active slot with Quick Temp (-5°/+5°) 5 times',
    xp: 110,
    rewardColor: { name: 'Cobalt Spark', hex: '#60a5fa' },
    rewardTheme: null,
    target: 5,
    metric: 'tempNudges',
  },
  {
    id: 'chime_collector',
    title: 'Sound Designer',
    desc: 'Customize and test your Ready Chime sound pack',
    xp: 90,
    rewardColor: { name: 'Harmonic Gold', hex: '#facc15' },
    rewardTheme: null,
    target: 1,
    metric: 'chimeTests',
  },
  {
    id: 'sparkling_clean',
    title: 'ISO Purist',
    desc: 'Log a fresh chamber clean in the ISO Maintenance Tracker',
    xp: 100,
    rewardColor: { name: 'Glacier Crystal', hex: '#bae6fd' },
    rewardTheme: null,
    target: 1,
    metric: 'cleanLogs',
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
    id: 'session_streak_10',
    title: 'Deca Dabber',
    desc: 'Complete 10 heat cycles inside LunarPeak',
    xp: 150,
    rewardColor: { name: 'Neon Coral', hex: '#ff6b6b' },
    rewardTheme: 'vaporwave',
    target: 10,
    metric: 'sessions',
  },
  {
    id: 'session_streak_25',
    title: 'Cloud Veteran',
    desc: 'Complete 25 heat cycles inside LunarPeak',
    xp: 200,
    rewardColor: { name: 'Ultraviolet Pulse', hex: '#8b5cf6' },
    rewardTheme: null,
    target: 25,
    metric: 'sessions',
  },
  {
    id: 'flex_sharer',
    title: 'Flex Icon',
    desc: 'Download a Creator Flex Card or export a Creator Pack',
    xp: 140,
    rewardColor: { name: 'Holo Platinum', hex: '#e0f2fe' },
    rewardTheme: 'sakura',
    target: 1,
    metric: 'flexShares',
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
    id: 'two_five_k',
    title: 'Lunar Immortal',
    desc: 'Reach 2,500 lifetime dabs on your Puffco',
    xp: 380,
    rewardColor: { name: 'Supernova White', hex: '#f8fafc' },
    rewardTheme: 'voidgold',
    target: 2500,
    metric: 'lifetimeDabs',
  },
  {
    id: 'five_k_god',
    title: 'Apex Sovereign',
    desc: 'Reach 5,000 lifetime dabs on your Puffco',
    xp: 500,
    rewardColor: { name: 'Celestial Prism', hex: '#d946ef' },
    rewardTheme: 'prismatic',
    target: 5000,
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

/**
 * Special animated / gradient / role-exclusive colors.
 * Tiers: 'mythic' (unlockable via XP / Creator Key / Admin / Dev), 'admin' (Admin or Dev), 'dev' (Developer only).
 */
export const SPECIAL_COLORS = [
  // Mythic / Prismatic Special Colors
  {
    id: 'sp_eclipse',
    name: 'Solar Eclipse',
    sub: 'Dual Crimson-Amber FX',
    tier: 'mythic',
    minXp: 300,
    hex: '#ef4444',
    hex2: '#f59e0b',
    gradient: 'linear-gradient(135deg, #ef4444, #f59e0b)',
    palette: ['#ef4444', '#f97316', '#f59e0b'],
    anim: 4, // Pulse
    fx: 'fx-eclipse',
  },
  {
    id: 'sp_aurora',
    name: 'Aurora Borealis',
    sub: 'Teal-Indigo Shimmer',
    tier: 'mythic',
    minXp: 500,
    hex: '#2dd4bf',
    hex2: '#818cf8',
    gradient: 'linear-gradient(135deg, #2dd4bf, #38bdf8, #818cf8)',
    palette: ['#2dd4bf', '#38bdf8', '#818cf8'],
    anim: 3, // Rainbow
    fx: 'fx-aurora',
  },
  {
    id: 'sp_prism',
    name: 'Cyber Prism',
    sub: 'Animated Spectrum',
    tier: 'mythic',
    minXp: 900,
    hex: '#f43f5e',
    hex2: '#22d3ee',
    gradient: 'linear-gradient(135deg, #f43f5e, #facc15, #22d3ee, #a855f7)',
    palette: ['#f43f5e', '#facc15', '#22d3ee', '#a855f7'],
    anim: 5, // Disco
    fx: 'fx-prism',
  },
  {
    id: 'sp_plasma',
    name: 'Plasma Rose',
    sub: 'Velvet Neon Pulse',
    tier: 'mythic',
    minXp: 250,
    hex: '#ec4899',
    hex2: '#fb7185',
    gradient: 'linear-gradient(135deg, #ec4899, #fb7185, #f472b6)',
    palette: ['#ec4899', '#fb7185', '#c084fc'],
    anim: 2, // Breathe
    fx: 'fx-plasma',
  },
  {
    id: 'sp_holo',
    name: 'Hologram Ice',
    sub: 'Liquid Chrome Cyan',
    tier: 'mythic',
    minXp: 400,
    hex: '#38bdf8',
    hex2: '#e0f2fe',
    gradient: 'linear-gradient(135deg, #0284c7, #38bdf8, #e0f2fe)',
    palette: ['#38bdf8', '#7dd3fc', '#e0f2fe'],
    anim: 2,
    fx: 'fx-holo',
  },
  {
    id: 'sp_toxic',
    name: 'Nuclear Jade',
    sub: 'Acid Lime Surge',
    tier: 'mythic',
    minXp: 650,
    hex: '#10b981',
    hex2: '#a3e635',
    gradient: 'linear-gradient(135deg, #10b981, #84cc16, #bef264)',
    palette: ['#10b981', '#84cc16', '#bef264'],
    anim: 4,
    fx: 'fx-toxic',
  },

  // Admin-Exclusive Special Colors
  {
    id: 'sp_admin_crimson',
    name: 'Admin Crimson Crown',
    sub: 'Admin Exclusive FX',
    tier: 'admin',
    hex: '#ff2e63',
    hex2: '#ff9a00',
    gradient: 'linear-gradient(135deg, #ff2e63, #ff6b35, #ffd166)',
    palette: ['#ff2e63', '#ff6b35', '#ffd166'],
    anim: 4,
    fx: 'fx-admin-crimson',
  },
  {
    id: 'sp_admin_violet',
    name: 'Sovereign Amethyst',
    sub: 'Admin Exclusive FX',
    tier: 'admin',
    hex: '#9333ea',
    hex2: '#ec4899',
    gradient: 'linear-gradient(135deg, #7e22ce, #a855f7, #ec4899)',
    palette: ['#9333ea', '#c084fc', '#ec4899'],
    anim: 2,
    fx: 'fx-admin-violet',
  },
  {
    id: 'sp_admin_gold',
    name: 'Obsidian Bullion',
    sub: 'Admin Exclusive FX',
    tier: 'admin',
    hex: '#fbbf24',
    hex2: '#fef08a',
    gradient: 'linear-gradient(135deg, #b45309, #fbbf24, #fef08a)',
    palette: ['#d97706', '#fbbf24', '#fef08a'],
    anim: 2,
    fx: 'fx-admin-gold',
  },
  {
    id: 'sp_admin_sapphire',
    name: 'Royal Cobalt',
    sub: 'Admin Exclusive FX',
    tier: 'admin',
    hex: '#0ea5e9',
    hex2: '#6366f1',
    gradient: 'linear-gradient(135deg, #0ea5e9, #3b82f6, #6366f1)',
    palette: ['#0ea5e9', '#3b82f6', '#6366f1'],
    anim: 4,
    fx: 'fx-admin-sapphire',
  },

  // Developer-Exclusive Special Colors
  {
    id: 'sp_dev_matrix',
    name: 'Matrix Phosphor',
    sub: 'Developer Exclusive',
    tier: 'dev',
    hex: '#00ff88',
    hex2: '#00c853',
    gradient: 'linear-gradient(135deg, #00ff88, #00e676, #00b0ff)',
    palette: ['#00ff88', '#00e676', '#10b981'],
    anim: 4,
    fx: 'fx-dev-matrix',
  },
  {
    id: 'sp_dev_cyan',
    name: 'Hyperlink Cyan',
    sub: 'Developer Exclusive',
    tier: 'dev',
    hex: '#00f5ff',
    hex2: '#3b82f6',
    gradient: 'linear-gradient(135deg, #00f5ff, #06b6d4, #3b82f6)',
    palette: ['#00f5ff', '#38bdf8', '#3b82f6'],
    anim: 2,
    fx: 'fx-dev-cyan',
  },
  {
    id: 'sp_dev_magenta',
    name: 'Kernel Glitch',
    sub: 'Developer Exclusive',
    tier: 'dev',
    hex: '#ff00cc',
    hex2: '#7c3aed',
    gradient: 'linear-gradient(135deg, #ff00cc, #a855f7, #00f5ff)',
    palette: ['#ff00cc', '#a855f7', '#00f5ff'],
    anim: 5,
    fx: 'fx-dev-magenta',
  },
  {
    id: 'sp_dev_chroma',
    name: 'Dev Hyper Chroma',
    sub: 'Animated RGB Shift',
    tier: 'dev',
    hex: '#00ff88',
    hex2: '#ff00cc',
    gradient: 'linear-gradient(135deg, #00ff88, #00f5ff, #ff00cc, #ffd166)',
    palette: ['#00ff88', '#00f5ff', '#ff00cc', '#ffd166'],
    anim: 5,
    fx: 'fx-dev-chroma',
  },
];

function createEmptyProgress() {
  return {
    unlocked: {}, // { [achievementId]: timestamp }
    bonusXp: 0,
    metrics: {
      connects: 0,
      sessions: 0,
      lowTempSessions: 0,
      xlSessions: 0,
      boosts: 0,
      maxSessionBoosts: 0,
      morningSessions: 0,
      nightSessions: 0,
      stealthUses: 0,
      lanternUses: 0,
      savedMoodsCount: 0,
      tempNudges: 0,
      chimeTests: 0,
      cleanLogs: 0,
      vaultCount: 0,
      packsApplied: 0,
      battPreserveUses: 0,
      customIdentities: 0,
      has3dxl: 0,
      customThemeSaves: 0,
      flexShares: 0,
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
      bonusXp: Number(parsed.bonusXp || 0),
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
 * Admin / Developer Helpers for Achievement Management
 */
export function adminGrantAllAchievements() {
  const data = loadAchievementData();
  const now = Date.now();
  for (const ach of ACHIEVEMENTS) {
    if (!data.unlocked[ach.id]) {
      data.unlocked[ach.id] = now;
    }
    data.metrics[ach.metric] = Math.max(Number(data.metrics[ach.metric] || 0), ach.target);
  }
  saveAchievementData(data);
  return data;
}

export function adminToggleAchievement(achId) {
  const data = loadAchievementData();
  const ach = ACHIEVEMENTS.find((a) => a.id === achId);
  if (!ach) return { granted: false, data };
  let granted = false;
  if (data.unlocked[achId]) {
    delete data.unlocked[achId];
    granted = false;
  } else {
    data.unlocked[achId] = Date.now();
    data.metrics[ach.metric] = Math.max(Number(data.metrics[ach.metric] || 0), ach.target);
    granted = true;
  }
  saveAchievementData(data);
  return { granted, ach, data };
}

export function adminUnlockNextAchievement() {
  const data = loadAchievementData();
  const next = ACHIEVEMENTS.find((a) => !data.unlocked[a.id]);
  if (!next) return null;
  data.unlocked[next.id] = Date.now();
  data.metrics[next.metric] = Math.max(Number(data.metrics[next.metric] || 0), next.target);
  saveAchievementData(data);
  return next;
}

export function adminAddBonusXp(amount = 250) {
  const data = loadAchievementData();
  data.bonusXp = Math.max(0, Number(data.bonusXp || 0) + Number(amount || 0));
  saveAchievementData(data);
  return data;
}

export function adminResetAchievements() {
  const fresh = createEmptyProgress();
  saveAchievementData(fresh);
  return fresh;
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

export function getAchievementSummary(unlockOpts = false) {
  // Backward-compatible signature: accepts boolean OR { unlockAll, isAdmin, isDev }
  const opts =
    typeof unlockOpts === 'object' && unlockOpts !== null
      ? unlockOpts
      : { unlockAll: Boolean(unlockOpts), isAdmin: false, isDev: false };

  const unlockAll = Boolean(opts.unlockAll || opts.isAdmin || opts.isDev);
  const unlockMythicFx = Boolean(unlockAll || opts.unlockMythicFx);
  const isAdmin = Boolean(opts.isAdmin || opts.isDev);
  const isDev = Boolean(opts.isDev);

  const data = loadAchievementData();
  let xp = Number(data.bonusXp || 0);
  let unlockedCount = 0;
  const unlockedColors = [];
  const unlockedThemes = new Set();

  if (isAdmin) unlockedThemes.add('admin');
  if (isDev) {
    unlockedThemes.add('developer');
    unlockedThemes.add('devcyber');
  }

  if (opts.unlockCreatorTheme) unlockedThemes.add('creator');

  const items = ACHIEVEMENTS.map((ach) => {
    const current = Math.min(ach.target, Number(data.metrics[ach.metric] || 0));
    const earned = Boolean(data.unlocked[ach.id]);
    const available = earned || unlockAll;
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

  const specialColors = SPECIAL_COLORS.map((sp) => {
    let available = false;
    let lockReason = '';
    if (sp.tier === 'dev') {
      available = isDev;
      lockReason = 'Developer Key';
    } else if (sp.tier === 'admin') {
      available = isAdmin;
      lockReason = 'Admin Mode';
    } else {
      available = unlockMythicFx || xp >= (sp.minXp || 0);
      lockReason = `${sp.minXp || 0} XP or Pro Pass`;
    }
    return { ...sp, available, lockReason };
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
    bonusXp: Number(data.bonusXp || 0),
    unlockedCount,
    totalCount: ACHIEVEMENTS.length,
    rank,
    nextRank,
    rankProgressPct,
    unlockedColors,
    unlockedThemes,
    specialColors,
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
