// LunarPeak — Main UI Controller & Reactive State Layer

import { PuffcoBleDriver } from './ble.js';
import { PuffcoSimulator } from './simulator.js';
import { CHIME_PACKS, soundEngine } from './audio.js';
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
import {
  ACHIEVEMENTS,
  SPECIAL_COLORS,
  adminAddBonusXp,
  adminGrantAllAchievements,
  adminResetAchievements,
  adminToggleAchievement,
  adminUnlockNextAchievement,
  appendSessionEntry,
  clearSessionHistory,
  deleteCustomMood,
  getAchievementSummary,
  getSessionAnalytics,
  incrementCleanCounter,
  loadCustomMoods,
  loadMaintenance,
  loadSessionHistory,
  markChamberCleaned,
  recordAchievementMetrics,
  saveCustomMood,
  saveMaintenance,
} from './achievements.js';
import {
  buildOverlayUrl,
  drawFlexCardCanvas,
  exportCreatorPack,
  parseCreatorPack,
} from './creator.js';
import {
  LunarCloudClient,
  enforceLocalhostRedirectGuard,
  getPendingHandoffIdFromUrl,
  getStandaloneSignInUrl,
  isEmbeddedOrNativeWebview,
  isNativeAppShell,
  openExternalOrAuthUrl,
} from './cloud.js';

const PREFS_KEY = 'lunarpeak.prefs.v1';
const DIAL_ARC_LEN = 433.54;

const THEMES = [
  { id: 'lunar',      name: 'Lunar',       sub: 'Moonlit Obsidian',  bg: '#0b0d12', accent: '#e2c799' },
  { id: 'onyx',       name: 'Onyx',        sub: 'Matte Graphite',    bg: '#0c0d0f', accent: '#f59e0b' },
  { id: 'pearl',      name: 'Pearl',       sub: 'Ceramic Light',     bg: '#f3f1ec', accent: '#b47b38' },
  { id: 'flourish',   name: 'Flourish',    sub: 'Anodized Forest',   bg: '#0c1410', accent: '#d98a4e' },
  { id: 'desert',     name: 'Desert',      sub: 'Copper Sand',       bg: '#14110e', accent: '#e07a5f' },
  { id: 'guardian',    name: 'Guardian',    sub: 'Titanium Steel',    bg: '#0f1216', accent: '#38bdf8' },
  { id: 'daybreak',   name: 'Daybreak',    sub: 'Solar Dusk',        bg: '#101216', accent: '#f97316' },
  { id: 'midnight',   name: 'Midnight',    sub: 'Night Owl Unlock',  bg: '#090a16', accent: '#818cf8', requiresUnlock: true, unlockHint: 'Night Owl' },
  { id: 'cyberjade',  name: 'Cyber Jade',  sub: 'Vault Unlock',      bg: '#07120f', accent: '#10b981', requiresUnlock: true, unlockHint: 'Vault Curator' },
  { id: 'vaporwave',  name: 'Vaporwave',   sub: '10 Sessions',       bg: '#0e0717', accent: '#ff6b9d', requiresUnlock: true, unlockHint: 'Deca Dabber' },
  { id: 'sakura',     name: 'Sakura',      sub: 'Flex Share Unlock', bg: '#120b10', accent: '#f472b6', requiresUnlock: true, unlockHint: 'Flex Icon' },
  { id: 'nebula',     name: 'Nebula',      sub: '100 Dabs Unlock',   bg: '#0b0a14', accent: '#2dd4bf', requiresUnlock: true, unlockHint: '100 Dabs' },
  { id: 'solarflare', name: 'Solar',       sub: '500 Dabs Unlock',   bg: '#140c0a', accent: '#ff5e5b', requiresUnlock: true, unlockHint: '500 Dabs' },
  { id: 'eclipse',    name: 'Eclipse',     sub: '1,000 Dabs Unlock', bg: '#0f080a', accent: '#ef4444', requiresUnlock: true, unlockHint: '1,000 Dabs' },
  { id: 'voidgold',   name: 'Void Gold',   sub: '2,500 Dabs Unlock', bg: '#050507', accent: '#facc15', requiresUnlock: true, unlockHint: '2,500 Dabs' },
  { id: 'prismatic',  name: 'Cosmic Prism',sub: '5,000 Dabs Unlock', bg: '#090814', accent: '#d946ef', requiresUnlock: true, unlockHint: '5,000 Dabs' },
  { id: 'creator',    name: 'Creator',     sub: 'Creator Gold',      bg: '#09090b', accent: '#ffd166', requiresUnlock: true, unlockHint: 'Creator Pass' },
  { id: 'admin',      name: 'Sovereign',   sub: 'Admin Exclusive',   bg: '#0b060a', accent: '#ff2e63', requiresUnlock: true, roleTier: 'admin', unlockHint: 'Admin Mode' },
  { id: 'developer',  name: 'Dev Matrix',  sub: 'Dev Exclusive',     bg: '#040b07', accent: '#00ff88', requiresUnlock: true, roleTier: 'dev',   unlockHint: 'Developer Key' },
  { id: 'devcyber',   name: 'Dev Cyber',   sub: 'Dev Exclusive',     bg: '#050914', accent: '#00f5ff', requiresUnlock: true, roleTier: 'dev',   unlockHint: 'Developer Key' },
];

const MOOD_SWATCHES = [
  '#e2c799', '#f59e0b', '#f97316', '#ef4444', '#ff2e63', '#f43f5e',
  '#fb7185', '#ec4899', '#d946ef', '#c084fc', '#a855f7', '#818cf8',
  '#6366f1', '#3b82f6', '#38bdf8', '#00f5ff', '#2dd4bf', '#14b8a6',
  '#10b981', '#00ff88', '#84cc16', '#facc15', '#fde047', '#f8fafc',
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
let currentSessionPeakF = 0;
let currentSessionBoosts = 0;
let lastSessionEndedAt = 0;
let lastOverlayPushMs = 0;
let achFilter = 'all';
let devPacketCount = 0;
let devPacketLines = [];
let devFps = 60;
let devFpsFrames = 0;
let devFpsLastMs = performance.now();
let devHudLoopActive = false;
let specialLedTimer = null;
let activeSpecialMood = null;
let specialLedStep = 0;
let checkoutMethod = 'card';
let pendingOneTimeDevKey = '';
let activeHandoffUrl = '';
let cloudHydratedUid = '';
let cloudState = {
  user: null,
  entitlements: {
    tier: 'free',
    isAdmin: false,
    devKeyIssued: false,
    devKeyHint: '',
    devUnlocked: false,
    purchasedPlans: [],
  },
  cloudProfile: null,
  storePlans: [],
  orders: [],
  stripeConfigured: false,
};
let overlayChannel = null;
try { overlayChannel = new BroadcastChannel('lunarpeak-overlay'); } catch {}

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

const cloudClient = new LunarCloudClient({
  onUpdate: (next) => {
    cloudState = next;
    enforceRoleEntitlements();
    applyCustomEverything();
    renderAchievementsAndUnlocks();
    renderThemes();
    renderFlexCard();
    renderAccountAndStoreModal();
  },
  onOneTimeDevKey: (rawKey) => {
    showOneTimeDevKeyModal(rawKey);
  },
  onAuthFallbackNeeded: (url) => {
    const box = $('auth-browser-fallback');
    const link = $('link-open-browser-signin');
    if (box && link) {
      link.href = url;
      box.hidden = false;
    }
  },
  onHandoffStatus: ({ state, url }) => {
    activeHandoffUrl = state === 'waiting' ? (url || '') : '';
    const pendingBox = $('auth-handoff-pending');
    if (pendingBox) {
      pendingBox.hidden = state !== 'waiting';
    }
    const statusTxt = $('auth-handoff-status-text');
    if (statusTxt && state === 'waiting') {
      statusTxt.textContent = window.lunarNativeBle?.platform === 'ios'
        ? 'Sign-in link copied! Open Safari & paste (or finish in sheet), then return here to sign in automatically.'
        : 'Finish Google Sign-In in the opened browser window to return here automatically…';
    }
    const signInBtn = $('btn-google-signin');
    if (signInBtn) {
      signInBtn.disabled = state === 'waiting';
      signInBtn.textContent = state === 'waiting' ? 'Waiting for Google Sign-In…' : 'Sign in with Google';
    }
  },
  onCloudProfileLoaded: (prof) => {
    applyLoadedCloudProfile(prof);
  },
});

// Initialize with idle disconnected state
deviceState = bleDriver.state;

const KNOWN_DEVICES_KEY = 'lunarpeak.knownDevices.v1';

function loadPrefs() {
  const defaults = {
    unit: 'F',
    theme: 'lunar',
    chime: true,
    chimePack: 'lunar',
    autoReconnect: true,
    customName: '',
    appTitle: '',
    customTheme: null, // { accent, bg, surface }
    specialFxId: '',
    specialLedSync: false,
    dialStyle: 'classic',
    dialGlow: 10,
    radius: 'sleek',
    creatorMode: false,
    creatorUnlockAll: false,
    creatorHandle: '@iitzlunarttv',
    overlayStyle: 'pill',
    overlayDabs: true,
    overlayBatt: true,
    adminMode: false,
    devMode: false,
    deviceDevVerified: false,
    deviceDevHint: '',
    roleBadgeLabel: '',
    adminPin: '',
    adminOverclock: false,
    adminTapGrant: true,
    adminDabOverride: null,
    devHud: false,
    devGrid: false,
  };
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return { ...defaults, ...(raw ? JSON.parse(raw) : {}) };
  } catch {
    return defaults;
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
  toastTimer = setTimeout(() => el.classList.remove('show'), 3000);
}

function isDevAuthorized() {
  return Boolean(cloudState.entitlements?.devUnlocked || prefs.deviceDevVerified);
}

function isAdminAuthorized() {
  return Boolean(cloudState.entitlements?.isAdmin || isDevAuthorized());
}

function enforceRoleEntitlements() {
  let changed = false;
  if (prefs.devMode && !isDevAuthorized()) {
    prefs.devMode = false;
    changed = true;
  }
  if (prefs.adminMode && !isAdminAuthorized()) {
    prefs.adminMode = false;
    changed = true;
  }
  if (changed) savePrefs();
}

function getEffectivePassTier() {
  return String(cloudState.entitlements?.tier || 'free');
}

function getUnlockOpts() {
  const canDev = isDevAuthorized() && Boolean(prefs.devMode);
  const canAdmin = (isAdminAuthorized() && Boolean(prefs.adminMode)) || canDev;
  const tier = getEffectivePassTier();
  const plans = Array.isArray(cloudState.entitlements?.purchasedPlans)
    ? cloudState.entitlements.purchasedPlans
    : [];
  const hasPro = tier === 'pro' || tier === 'creator' || tier === 'founders' || plans.includes('pro');
  const hasCreator = tier === 'creator' || tier === 'founders' || plans.includes('creator');
  const hasFounders = tier === 'founders' || plans.includes('founders');

  return {
    unlockAll: Boolean(prefs.creatorUnlockAll || canAdmin || canDev || hasFounders),
    unlockMythicFx: Boolean(hasPro || hasCreator || hasFounders),
    unlockCreatorTheme: Boolean(hasCreator || hasFounders || prefs.creatorMode),
    isAdmin: canAdmin,
    isDev: canDev,
  };
}

function getActiveRoleBadgeInfo() {
  const customLabel = (prefs.roleBadgeLabel || '').trim();
  const canDev = isDevAuthorized() && Boolean(prefs.devMode);
  const canAdmin = (isAdminAuthorized() && Boolean(prefs.adminMode)) || canDev;
  const tier = getEffectivePassTier();

  if (canDev) {
    return {
      visible: true,
      cls: 'creator-crown-pill role-dev',
      text: customLabel ? `⚡ ${customLabel}` : '⚡ DEV',
      flexText: customLabel ? `⚡ ${customLabel}` : '⚡ DEVELOPER',
    };
  }
  if (canAdmin) {
    return {
      visible: true,
      cls: 'creator-crown-pill role-admin',
      text: customLabel ? `🛡 ${customLabel}` : '🛡 ADMIN',
      flexText: customLabel ? `🛡 ${customLabel}` : '🛡 ADMIN',
    };
  }
  if (prefs.creatorMode || tier === 'creator') {
    return {
      visible: true,
      cls: 'creator-crown-pill',
      text: `★ ${prefs.creatorHandle || 'CREATOR'}`,
      flexText: '',
    };
  }
  if (tier === 'founders') {
    return {
      visible: true,
      cls: 'creator-crown-pill',
      text: '👑 FOUNDER',
      flexText: '👑 FOUNDER',
    };
  }
  if (tier === 'pro') {
    return {
      visible: true,
      cls: 'creator-crown-pill',
      text: '★ PRO',
      flexText: '★ PRO',
    };
  }
  return { visible: false, cls: 'creator-crown-pill', text: '', flexText: '' };
}

function showOneTimeDevKeyModal(rawKey) {
  if (!rawKey) return;
  pendingOneTimeDevKey = rawKey;
  soundEngine.playUnlock();
  if ($('onetime-devkey-value')) $('onetime-devkey-value').textContent = rawKey;
  if ($('chk-saved-onetime-key')) $('chk-saved-onetime-key').checked = false;
  if ($('btn-close-onetime-key')) $('btn-close-onetime-key').disabled = true;
  openModal('modal-onetime-devkey');
}

function formatPriceUsd(cents) {
  const val = Number(cents || 0) / 100;
  return `$${val.toFixed(2)}`;
}

function renderAccountAndStoreModal() {
  const u = cloudState.user;
  const ent = cloudState.entitlements || {};
  const tier = getEffectivePassTier();

  // Topbar Account Pill & Studio Strip
  const pill = $('btn-open-account');
  const avatarSm = $('header-account-avatar');
  const iconSm = $('header-account-icon');
  const labelSm = $('header-account-label');
  if (pill) pill.classList.toggle('signed-in', Boolean(u));
  if (u) {
    if (avatarSm && u.photoURL) {
      avatarSm.src = u.photoURL;
      avatarSm.hidden = false;
      if (iconSm) iconSm.hidden = true;
    } else {
      if (avatarSm) avatarSm.hidden = true;
      if (iconSm) iconSm.hidden = false;
    }
    const shortName = (u.displayName || u.email || 'Account').split(' ')[0].slice(0, 11);
    if (labelSm) labelSm.textContent = shortName;
    if ($('studio-account-title')) {
      $('studio-account-title').textContent = `${u.displayName || u.email} • ${tier.toUpperCase()}`;
    }
    if ($('studio-account-sub')) {
      $('studio-account-sub').textContent = ent.devUnlocked
        ? 'Developer Key active • Profile & Vault cloud sync ready'
        : 'Signed in • Sync your Profile Vault or manage Lunar Passes';
    }
  } else {
    if (avatarSm) avatarSm.hidden = true;
    if (iconSm) iconSm.hidden = false;
    if (labelSm) labelSm.textContent = 'Sign in';
    if ($('studio-account-title')) $('studio-account-title').textContent = 'Account & Lunar Pass Store';
    if ($('studio-account-sub')) {
      $('studio-account-sub').textContent = 'Sign in to sync your Vault, unlock Passes, or claim owner keys';
    }
  }

  // Modal Signed-in vs Signed-out
  if ($('account-signed-out')) $('account-signed-out').hidden = Boolean(u);
  if ($('account-signed-in')) $('account-signed-in').hidden = !u;

  if (!u && !isNativeAppShell() && isEmbeddedOrNativeWebview()) {
    const fb = $('auth-browser-fallback');
    const link = $('link-open-browser-signin');
    if (fb && link) {
      link.href = getStandaloneSignInUrl();
      fb.hidden = false;
    }
  }

  if (u) {
    if ($('account-name')) $('account-name').textContent = u.displayName || 'Lunar Member';
    if ($('account-email')) $('account-email').textContent = u.email || '';
    const avLg = $('account-avatar');
    if (avLg) {
      if (u.photoURL) {
        avLg.src = u.photoURL;
        avLg.hidden = false;
      } else {
        avLg.hidden = true;
      }
    }
    const tierPill = $('account-tier-pill');
    if (tierPill) {
      if (ent.devUnlocked) {
        tierPill.className = 'creator-crown-pill role-dev';
        tierPill.textContent = '⚡ DEVELOPER';
      } else if (ent.isAdmin) {
        tierPill.className = 'creator-crown-pill role-admin';
        tierPill.textContent = '🛡 ADMIN';
      } else {
        tierPill.className = 'creator-crown-pill';
        tierPill.textContent = tier === 'founders' ? '👑 FOUNDER' : tier === 'creator' ? '★ CREATOR' : tier === 'pro' ? '★ PRO' : 'FREE';
      }
    }
    const keyNote = $('account-devkey-note');
    if (keyNote) {
      if (ent.devKeyIssued) {
        keyNote.hidden = false;
        keyNote.textContent = `One-Time Dev Key Issued (${ent.devKeyHint || 'LPK-DEV-••••'}) • ${ent.devUnlocked ? 'Activated' : 'Paste in Admin/Dev to unlock'}`;
      } else {
        keyNote.hidden = true;
      }
    }
  }

  // Store Gateway Badge & Plans Grid
  if ($('store-gateway-badge')) {
    $('store-gateway-badge').textContent = cloudState.stripeConfigured ? 'Stripe Checkout' : 'Instant Unlock';
  }
  if ($('checkout-card-fields')) {
    $('checkout-card-fields').hidden = Boolean(cloudState.stripeConfigured || checkoutMethod !== 'card');
  }

  const plansEl = $('store-plans-list');
  if (plansEl) {
    const plans = cloudState.storePlans || [];
    if (!plans.length) {
      plansEl.innerHTML = '<p class="banner-desc">Loading Lunar Passes…</p>';
    } else {
      const ownedSet = new Set(ent.purchasedPlans || []);
      const tierRanks = { free: 0, pro: 1, creator: 2, founders: 3 };
      const userRank = tierRanks[tier] || 0;

      plansEl.innerHTML = plans
        .map((p) => {
          const isOwned = ownedSet.has(p.planId) || userRank >= Number(p.tierRank || 99);
          const featured = p.planId === 'founders';
          const feats = (Array.isArray(p.features) ? p.features : [])
            .map((f) => `<li>${escapeHtml(f)}</li>`)
            .join('');
          return `
            <div class="store-plan-card ${isOwned ? 'owned' : featured ? 'featured' : ''}">
              <div class="store-plan-head">
                <div>
                  <span class="store-plan-title">${escapeHtml(p.name)}</span>
                  <span class="creator-crown-pill" style="margin-left:6px;">${escapeHtml(p.badge || '')}</span>
                </div>
                <span class="store-plan-price">${formatPriceUsd(p.priceCents)}</span>
              </div>
              <div class="setting-desc">${escapeHtml(p.tagline || '')}</div>
              <ul class="store-plan-features">${feats}</ul>
              <button type="button" class="btn ${isOwned ? 'btn-secondary' : 'btn-primary'} btn-sm btn-block"
                      data-buy-plan="${escapeHtml(p.planId)}" ${isOwned ? 'disabled' : ''}>
                ${isOwned ? '✓ Unlocked on Your Account' : `Unlock ${escapeHtml(p.name)} — ${formatPriceUsd(p.priceCents)}`}
              </button>
            </div>`;
        })
        .join('');
    }
  }

  // Receipts List
  const ordersSec = $('account-orders-section');
  const ordersList = $('account-orders-list');
  if (ordersSec && ordersList) {
    const orders = cloudState.orders || [];
    ordersSec.hidden = !orders.length;
    if ($('account-orders-count')) {
      $('account-orders-count').textContent = `${orders.length} receipt${orders.length === 1 ? '' : 's'}`;
    }
    ordersList.innerHTML = orders
      .slice(0, 8)
      .map((o) => {
        const dateStr = o.createdAt ? new Date(o.createdAt).toLocaleDateString() : '';
        return `
          <div class="receipt-row">
            <div>
              <strong>${escapeHtml(o.planName || o.planId)}</strong>
              <div class="setting-desc mono">${escapeHtml(o.receiptNumber || o.orderId)} • ${dateStr}</div>
            </div>
            <div class="mono" style="text-align:right;">
              <strong>${formatPriceUsd(o.amountCents)}</strong>
              <div class="setting-desc" style="color:var(--status-ok);">${escapeHtml(String(o.status || 'paid').toUpperCase())}</div>
            </div>
          </div>`;
      })
      .join('');
  }
}

async function syncAccountProfileToCloud() {
  const summary = getAchievementSummary(getUnlockOpts());
  const snapshot = {
    prefs: {
      unit: prefs.unit,
      theme: prefs.theme,
      chimePack: prefs.chimePack,
      appTitle: prefs.appTitle,
      customTheme: prefs.customTheme,
      specialFxId: prefs.specialFxId,
      dialStyle: prefs.dialStyle,
      dialGlow: prefs.dialGlow,
      radius: prefs.radius,
      creatorMode: prefs.creatorMode,
      creatorHandle: prefs.creatorHandle,
    },
    customMoods: loadCustomMoods(),
    vault: loadVault(),
    achievementsRaw: localStorage.getItem('lunarpeak.achievements.v1') || '',
  };

  await cloudClient.saveCloudProfile({
    displayName: cloudState.user?.displayName || prefs.creatorHandle || 'Lunar Member',
    creatorHandle: prefs.creatorHandle || '',
    theme: prefs.theme || 'lunar',
    specialFxId: prefs.specialFxId || '',
    syncPayload: JSON.stringify(snapshot),
  });
}

function applyLoadedCloudProfile(prof) {
  if (!prof || !prof.ownerId || cloudHydratedUid === prof.ownerId) return;
  cloudHydratedUid = prof.ownerId;
  if (!prof.syncPayload) return;

  try {
    const parsed = JSON.parse(prof.syncPayload);
    if (parsed.prefs && typeof parsed.prefs === 'object') {
      Object.assign(prefs, parsed.prefs);
      savePrefs();
    }
    if (Array.isArray(parsed.customMoods) && parsed.customMoods.length && !loadCustomMoods().length) {
      for (const m of parsed.customMoods.slice(0, 12)) {
        saveCustomMood(m);
      }
      renderSavedMoods();
    }
    if (Array.isArray(parsed.vault) && parsed.vault.length && !loadVault().length) {
      for (const v of parsed.vault.slice(0, 12)) {
        addToVault(v, v.note || 'Synced from Account');
      }
      renderVaultList();
    }
    applyTheme(prefs.theme || 'lunar', { keepCustomColors: Boolean(prefs.customTheme || prefs.specialFxId) });
    renderAll();
  } catch {}
}

async function refreshAdminStoreStats() {
  if (!cloudState.user || !isAdminAuthorized()) return;
  try {
    const data = await cloudClient.fetchAdminOverview();
    if ($('admin-paid-orders')) $('admin-paid-orders').textContent = String(data.paidOrders ?? 0);
    if ($('admin-revenue-total')) $('admin-revenue-total').textContent = formatPriceUsd(data.revenueCents ?? 0);
    const listEl = $('admin-promo-list');
    if (listEl) {
      const promos = Array.isArray(data.promoCodes) ? data.promoCodes : [];
      listEl.innerHTML = promos.length
        ? promos
            .map(
              (p) =>
                `<span class="saved-mood-chip mono">${escapeHtml(p.code)} <small style="opacity:0.7;">(${escapeHtml(p.planId)} • ${p.usedCount}/${p.maxUses})</small></span>`
            )
            .join('')
        : '<span class="card-meta">No VIP promo codes created yet.</span>';
    }
  } catch {}
}

function logDevPacket(tag, msg) {
  devPacketCount += 1;
  const ts = new Date().toTimeString().slice(0, 8);
  devPacketLines.push(`[${ts}] [${tag}] ${msg}`);
  if (devPacketLines.length > 80) devPacketLines.shift();
  const box = $('dev-packet-box');
  if (box && prefs.devMode && isDevAuthorized()) {
    box.textContent = devPacketLines.join('\n');
    box.scrollTop = box.scrollHeight;
  }
  if ($('dev-packet-count')) {
    $('dev-packet-count').textContent = `${devPacketCount} events`;
  }
  if ($('dev-hud-pkts')) {
    $('dev-hud-pkts').textContent = `PKT ${devPacketCount}`;
  }
}

function updateDevHudTelemetry(st) {
  if (!prefs.devMode || !isDevAuthorized() || !prefs.devHud) return;
  if ($('dev-hud-fps')) $('dev-hud-fps').textContent = `${devFps}fps`;
  if ($('dev-hud-proto')) {
    $('dev-hud-proto').textContent = st?.connected ? (st.family || 'BLE').toUpperCase() : 'IDLE';
  }
  if ($('dev-hud-temp')) {
    $('dev-hud-temp').textContent = `${Number(st?.heaterTempC || 24).toFixed(1)}°C`;
  }
  if ($('dev-hud-power')) {
    $('dev-hud-power').textContent = `${Number(st?.heaterPowerW || 0).toFixed(1)}W`;
  }
  if ($('dev-hud-pkts')) {
    $('dev-hud-pkts').textContent = `PKT ${devPacketCount}`;
  }
}

function ensureDevFpsLoop() {
  if (!prefs.devMode || !isDevAuthorized() || !prefs.devHud) {
    devHudLoopActive = false;
    return;
  }
  if (devHudLoopActive) return;
  devHudLoopActive = true;
  devFpsFrames = 0;
  devFpsLastMs = performance.now();

  const tick = (now) => {
    if (!devHudLoopActive || !prefs.devMode || !isDevAuthorized() || !prefs.devHud) {
      devHudLoopActive = false;
      return;
    }
    devFpsFrames += 1;
    if (now - devFpsLastMs >= 1000) {
      devFps = Math.min(120, Math.round((devFpsFrames * 1000) / Math.max(1, now - devFpsLastMs)));
      devFpsFrames = 0;
      devFpsLastMs = now;
      updateDevHudTelemetry(deviceState);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function stopSpecialLedSync() {
  if (specialLedTimer) {
    clearInterval(specialLedTimer);
    specialLedTimer = null;
  }
}

function startSpecialLedSync(special) {
  stopSpecialLedSync();
  activeSpecialMood = special || null;
  specialLedStep = 0;
  if (!prefs.specialLedSync || !special?.palette?.length) return;
  specialLedTimer = setInterval(() => {
    if (!prefs.specialLedSync || !activeDriver?.connected || !deviceState?.lanternOn || !activeSpecialMood?.palette?.length) {
      return;
    }
    specialLedStep = (specialLedStep + 1) % activeSpecialMood.palette.length;
    const hex = activeSpecialMood.palette[specialLedStep];
    const rgb = hexToRgb(hex);
    activeDriver.setLantern(true, { ...rgb, anim: 1 }).catch(() => {});
  }, 1600);
}

function appendLog({ time, level, msg }) {
  logDevPacket((level || 'info').toUpperCase(), msg);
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

function hexToRgba(hex, alpha = 0.16) {
  const { r, g, b } = hexToRgb(hex || '#e2c799');
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function clearCustomColorOverrides() {
  const root = document.documentElement;
  ['--accent', '--accent-soft', '--bg-app', '--bg-surface', '--bg-elevated', '--bg-glass', '--special-gradient'].forEach((prop) => {
    root.style.removeProperty(prop);
  });
}

function applyCustomEverything() {
  enforceRoleEntitlements();
  const root = document.documentElement;
  root.setAttribute('data-dial-style', prefs.dialStyle || 'classic');
  root.setAttribute('data-radius', prefs.radius || 'sleek');
  root.style.setProperty('--dial-glow', `${Number(prefs.dialGlow ?? 10)}px`);

  clearCustomColorOverrides();
  if (prefs.customTheme && typeof prefs.customTheme === 'object') {
    const { accent, bg, surface } = prefs.customTheme;
    if (accent) {
      root.style.setProperty('--accent', accent);
      root.style.setProperty('--accent-soft', hexToRgba(accent, 0.18));
    }
    if (bg) {
      root.style.setProperty('--bg-app', bg);
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', bg);
    }
    if (surface) {
      root.style.setProperty('--bg-surface', surface);
      root.style.setProperty('--bg-glass', hexToRgba(surface, 0.88));
    }
  }

  // Apply Special Color FX if active and unlocked
  const activeSp = prefs.specialFxId
    ? SPECIAL_COLORS.find((s) => s.id === prefs.specialFxId)
    : null;
  if (activeSp) {
    root.setAttribute('data-special-fx', activeSp.fx);
    root.style.setProperty('--special-gradient', activeSp.gradient);
    root.style.setProperty('--accent', activeSp.hex);
    root.style.setProperty('--accent-soft', hexToRgba(activeSp.hex, 0.20));
  } else {
    root.removeAttribute('data-special-fx');
  }

  soundEngine.setPack(prefs.chimePack || 'lunar');

  // Header Role / Creator Badge
  const badge = $('header-creator-badge');
  if (badge) {
    const info = getActiveRoleBadgeInfo();
    badge.hidden = !info.visible;
    badge.className = info.cls;
    badge.textContent = info.text;
  }

  const activeDev = Boolean(isDevAuthorized() && prefs.devMode);
  // Developer HUD & Layout Grid Outlines
  const hud = $('dev-hud-bar');
  if (hud) {
    hud.hidden = !(activeDev && prefs.devHud);
  }
  document.body.classList.toggle('dev-grid-debug', Boolean(activeDev && prefs.devGrid));
  ensureDevFpsLoop();
  updateDevHudTelemetry(deviceState);

  // Sync forge & role form controls if rendered
  if ($('input-custom-app-title')) $('input-custom-app-title').value = prefs.appTitle || '';
  if ($('forge-glow')) $('forge-glow').value = String(prefs.dialGlow ?? 10);
  if ($('forge-glow-val')) $('forge-glow-val').textContent = `${prefs.dialGlow ?? 10}px`;
  if ($('select-dial-style')) $('select-dial-style').value = prefs.dialStyle || 'classic';
  document.querySelectorAll('[data-radius-opt]').forEach((b) => {
    b.classList.toggle('active', b.dataset.radiusOpt === (prefs.radius || 'sleek'));
  });
  if ($('select-chime-pack')) $('select-chime-pack').value = prefs.chimePack || 'lunar';
  if ($('toggle-special-led-sync')) $('toggle-special-led-sync').checked = Boolean(prefs.specialLedSync);

  if ($('toggle-creator-mode')) $('toggle-creator-mode').checked = Boolean(prefs.creatorMode);
  if ($('toggle-creator-unlock-all')) $('toggle-creator-unlock-all').checked = Boolean(prefs.creatorUnlockAll);
  if ($('input-creator-handle')) $('input-creator-handle').value = prefs.creatorHandle || '@iitzlunarttv';
  if ($('select-overlay-style')) $('select-overlay-style').value = prefs.overlayStyle || 'pill';
  if ($('toggle-overlay-dabs')) $('toggle-overlay-dabs').checked = prefs.overlayDabs !== false;
  if ($('toggle-overlay-batt')) $('toggle-overlay-batt').checked = prefs.overlayBatt !== false;

  renderAdminDevPanel();
}

function renderAdminDevPanel() {
  const canAdmin = isAdminAuthorized();
  const canDev = isDevAuthorized();
  const isDev = Boolean(canDev && prefs.devMode);
  const isAdmin = Boolean((canAdmin && prefs.adminMode) || isDev);

  if ($('toggle-admin-mode')) {
    $('toggle-admin-mode').disabled = !canAdmin;
    $('toggle-admin-mode').checked = Boolean(canAdmin && prefs.adminMode);
  }
  if ($('btn-admin-signin-prompt')) {
    $('btn-admin-signin-prompt').hidden = Boolean(cloudState.user || canAdmin);
  }
  if ($('toggle-dev-mode')) {
    $('toggle-dev-mode').disabled = !canDev;
    $('toggle-dev-mode').checked = isDev;
  }

  const keyBadge = $('dev-key-lock-badge');
  const keyDesc = $('dev-key-status-desc');
  if (keyBadge) {
    keyBadge.textContent = canDev ? '✓ VERIFIED' : 'LOCKED';
    keyBadge.style.color = canDev ? '#00ff88' : '';
  }
  if (keyDesc) {
    const hint = cloudState.entitlements?.devKeyHint || prefs.deviceDevHint;
    if (canDev) {
      keyDesc.textContent = `Developer Key verified${hint ? ` (${hint})` : ''} — Developer Mode switch is unlocked.`;
    } else if (cloudState.entitlements?.devKeyIssued) {
      keyDesc.textContent = `Your one-time Developer Key (${hint || 'LPK-DEV-••••'}) was already generated on first login. Paste it below to unlock Developer Mode.`;
    } else {
      keyDesc.textContent = 'Randomly generated once when the developer signs in. Enter your Developer Key to unlock Developer Mode, Matrix/Chroma colors & BLE Inspector.';
    }
  }

  if ($('input-role-badge-label') && document.activeElement !== $('input-role-badge-label')) {
    $('input-role-badge-label').value = prefs.roleBadgeLabel || '';
  }

  const statusPill = $('admin-role-status-pill');
  if (statusPill) {
    if (isDev) {
      statusPill.className = 'creator-crown-pill role-dev';
      statusPill.textContent = '⚡ DEVELOPER';
    } else if (isAdmin) {
      statusPill.className = 'creator-crown-pill role-admin';
      statusPill.textContent = '🛡 ADMIN';
    } else {
      statusPill.className = 'creator-crown-pill';
      statusPill.textContent = getEffectivePassTier().toUpperCase();
    }
  }

  if ($('admin-pin-status')) {
    $('admin-pin-status').textContent = prefs.adminPin
      ? 'PIN Protected — enter your PIN when toggling Admin/Dev roles'
      : 'Set an extra PIN to guard active Admin/Dev toggles on shared devices';
  }

  if ($('admin-locked-note')) $('admin-locked-note').hidden = isAdmin;
  if ($('admin-controls-body')) $('admin-controls-body').hidden = !isAdmin;
  if ($('dev-locked-note')) $('dev-locked-note').hidden = isDev;
  if ($('dev-controls-body')) $('dev-controls-body').hidden = !isDev;

  if ($('toggle-admin-overclock')) $('toggle-admin-overclock').checked = Boolean(prefs.adminOverclock);
  if ($('toggle-admin-tap-grant')) $('toggle-admin-tap-grant').checked = prefs.adminTapGrant !== false;
  if ($('input-admin-dab-override') && document.activeElement !== $('input-admin-dab-override')) {
    $('input-admin-dab-override').value = prefs.adminDabOverride != null ? String(prefs.adminDabOverride) : '';
  }
  if ($('toggle-dev-hud')) $('toggle-dev-hud').checked = Boolean(prefs.devHud);
  if ($('toggle-dev-grid')) $('toggle-dev-grid').checked = Boolean(prefs.devGrid);
  if ($('ach-admin-hint')) $('ach-admin-hint').hidden = !(isAdmin && prefs.adminTapGrant !== false);
}

function applyTheme(themeId, { keepCustomColors = false } = {}) {
  const found = THEMES.find((t) => t.id === themeId) || THEMES[0];
  if (found.requiresUnlock) {
    const summary = getAchievementSummary(getUnlockOpts());
    if (!summary.unlockedThemes.has(found.id)) {
      const hint = found.roleTier
        ? `Enable ${found.unlockHint} in Studio → Admin/Dev to unlock "${found.name}"`
        : `Unlock "${found.name}" via ${found.unlockHint} achievement (or Creator/Admin Mode)`;
      showToast(hint);
      return;
    }
  }
  prefs.theme = found.id;
  if (!keepCustomColors) {
    prefs.customTheme = null;
    prefs.specialFxId = '';
  }
  document.documentElement.setAttribute('data-theme', found.id);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', found.bg);
  savePrefs();
  applyCustomEverything();
  renderThemes();
  renderAchievementsAndUnlocks();
  drawTempChart();
  renderFlexCard();
}

function awardAchievements(updates) {
  const { newlyUnlocked } = recordAchievementMetrics(updates, {
    creatorUnlockAll: prefs.creatorUnlockAll || prefs.adminMode || prefs.devMode,
  });
  if (newlyUnlocked.length > 0) {
    soundEngine.playUnlock();
    const first = newlyUnlocked[0];
    const rewardTxt = first.rewardTheme
      ? `Unlocked ${first.rewardColor.name} + Theme!`
      : `Unlocked Color: ${first.rewardColor.name}!`;
    showToast(`🏆 ${first.title} — ${rewardTxt}`);
  }
  renderAchievementsAndUnlocks();
  renderThemes();
}

function pushOverlayTelemetry(st) {
  const now = Date.now();
  if (now - lastOverlayPushMs < 280) return;
  lastOverlayPushMs = now;

  const activeProf = st.profiles?.[st.selectedProfile] || st.profiles?.[0];
  const heating = st.operatingState === 'HeatCyclePreheat' || st.operatingState === 'HeatCycleActive';
  const targetC = heating ? st.targetTempC : (activeProf?.tempC || st.targetTempC || 265);
  const currentF = cToF(st.heaterTempC || 24);
  const targetF = cToF(targetC);
  const tempPct = Math.max(0.05, Math.min(1, (currentF - 60) / Math.max(100, targetF - 60)));

  let timerText = '';
  if (st.operatingState === 'HeatCycleActive') {
    timerText = formatDuration(Math.max(0, (st.stateTotalSec || 0) - (st.stateElapsedSec || 0)));
  } else if (st.operatingState === 'HeatCyclePreheat') {
    timerText = 'PREHEAT';
  }

  const ledHex = st.lanternOn
    ? rgbToHex(st.lanternColor)
    : activeProf?.color
      ? rgbToHex(activeProf.color)
      : (prefs.customTheme?.accent || '#d8b474');

  const payload = {
    connected: Boolean(st.connected),
    deviceName: st.connected ? (st.deviceName || 'LunarPeak') : (prefs.appTitle || 'LunarPeak'),
    chamberType: st.chamberType || '3DXL',
    operatingState: st.operatingState || 'Idle',
    tempText: formatTemp(st.heaterTempC || 24),
    targetText: formatTemp(targetC),
    tempPct,
    timerText,
    profileName: activeProf?.name || 'Custom',
    ledHex,
    totalDabs: Number(st.totalHeatCycles || 0),
    battSoc: Number(st.battSoc || 0),
  };

  if (window.lunarDesktop?.pushTelemetry) {
    window.lunarDesktop.pushTelemetry(payload);
  }
  if (overlayChannel) {
    try { overlayChannel.postMessage(payload); } catch {}
  }
  try {
    localStorage.setItem('lunarpeak.overlayState.v1', JSON.stringify(payload));
  } catch {}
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
    showToast('Install LunarPeak .ipa/.dmg or open in Path Browser / Bluefy');
    openModal('modal-connect');
    return;
  }

  const customInput = $('input-custom-ble-name');
  const customName = (customInput ? customInput.value : prefs.customName || '').trim();
  if (customName !== (prefs.customName || '')) {
    prefs.customName = customName;
    savePrefs();
  }

  // Native Apple CoreBluetooth (macOS Desktop & iOS .ipa) — opens instant live scanner modal!
  if (PuffcoBleDriver.hasNativeCoreBluetooth() && typeof window.__lunarOpenNativeScanner === 'function') {
    window.__lunarOpenNativeScanner();
    return;
  }

  if (activeDriver === simDriver && simDriver.connected) {
    await simDriver.disconnect();
  }
  activeDriver = bleDriver;
  bleDriver.autoReconnect = prefs.autoReconnect;

  $('header-status-dot').className = 'status-dot connecting';
  $('header-connect-label').textContent = 'Pairing…';

  try {
    await bleDriver.connect({ scanAll, customName });
    rememberPuffcoDevice({
      id: bleDriver.device?.id || '',
      bleName: bleDriver.device?.name || '',
      hwName: bleDriver.state.deviceName || '',
    });
    awardAchievements({
      connects: { inc: 1 },
      has3dxl: bleDriver.state.chamberType === '3DXL' ? 1 : 0,
      lifetimeDabs: { max: Number(bleDriver.state.totalHeatCycles || 0) },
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

async function connectNativeDevice(deviceId, deviceName) {
  soundEngine.unlock();
  if (activeDriver === simDriver && simDriver.connected) {
    await simDriver.disconnect();
  }
  activeDriver = bleDriver;
  bleDriver.autoReconnect = prefs.autoReconnect;

  $('header-status-dot').className = 'status-dot connecting';
  $('header-connect-label').textContent = 'Pairing…';

  try {
    await bleDriver.connect({ nativeDeviceId: deviceId, nativeDeviceName: deviceName });
    rememberPuffcoDevice({
      id: deviceId,
      bleName: deviceName || bleDriver.device?.name || '',
      hwName: bleDriver.state.deviceName || '',
    });
    awardAchievements({
      connects: { inc: 1 },
      has3dxl: bleDriver.state.chamberType === '3DXL' ? 1 : 0,
      lifetimeDabs: { max: Number(bleDriver.state.totalHeatCycles || 0) },
    });
    closeModal('modal-connect');
    closeModal('modal-mac-scanner');
    showToast(`Connected to ${bleDriver.state.deviceName}`);
  } catch (err) {
    showToast(err.message || 'Connection failed');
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
  awardAchievements({
    connects: { inc: 1 },
    has3dxl: simDriver.state.chamberType === '3DXL' ? 1 : 0,
    lifetimeDabs: { max: Number(simDriver.state.totalHeatCycles || 0) },
  });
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
  pushOverlayTelemetry(deviceState);
  renderAll();
}

function handleDeviceState(st) {
  const prevState = lastOpState;
  deviceState = st;
  lastOpState = st.operatingState;

  const isHeating = st.operatingState === 'HeatCyclePreheat' || st.operatingState === 'HeatCycleActive';
  const wasHeating = prevState === 'HeatCyclePreheat' || prevState === 'HeatCycleActive';
  const curTempF = cToF(st.heaterTempC || 24);

  if (isHeating) {
    currentSessionPeakF = Math.max(currentSessionPeakF, curTempF);
  }

  // Trigger audio ready cue when transitioning from Preheat -> Active
  if (prevState === 'HeatCyclePreheat' && st.operatingState === 'HeatCycleActive') {
    soundEngine.playReady();
    showToast('Chamber Ready — Enjoy your session');
  }

  // Session completed (Active -> Idle / Cooldown): log session, increment maintenance, check achievements!
  if (prevState === 'HeatCycleActive' && !isHeating) {
    lastSessionEndedAt = Date.now();
    const activeProf = st.profiles?.[st.selectedProfile] || st.profiles?.[0];
    const targetF = Math.round(cToF(st.targetTempC || activeProf?.tempC || 265));
    const hour = new Date().getHours();
    const isNight = hour >= 22 || hour < 4;
    const isMorning = hour >= 5 && hour < 10;

    appendSessionEntry({
      profileName: activeProf?.name || 'Custom',
      targetTempF: targetF,
      peakTempF: Math.round(currentSessionPeakF || targetF),
      durationSec: Math.round(st.stateTotalSec || activeProf?.timeSec || 45),
      boosts: currentSessionBoosts,
      chamber: st.chamberType || '3DXL',
      simulated: Boolean(st.simulated),
    });
    incrementCleanCounter();

    const achUpdates = {
      sessions: { inc: 1 },
      lifetimeDabs: { max: Number(st.totalHeatCycles || 0) },
      maxSessionBoosts: { max: currentSessionBoosts },
    };
    if (targetF <= 490) achUpdates.lowTempSessions = { inc: 1 };
    if (targetF >= 535 || (activeProf?.intensity ?? 0) >= 1.4) achUpdates.xlSessions = { inc: 1 };
    if (isNight) achUpdates.nightSessions = { inc: 1 };
    if (isMorning) achUpdates.morningSessions = { inc: 1 };
    awardAchievements(achUpdates);

    currentSessionPeakF = 0;
    currentSessionBoosts = 0;
    renderMaintenanceAndHistory();
  } else if (wasHeating && !isHeating) {
    lastSessionEndedAt = Date.now();
    currentSessionPeakF = 0;
    currentSessionBoosts = 0;
  }

  // Sync hardware lifetime dabs & 3DXL chamber achievements automatically
  if (st.connected && (st.totalHeatCycles > 0 || st.chamberType === '3DXL')) {
    const syncUpdates = {};
    if (st.totalHeatCycles > 0) syncUpdates.lifetimeDabs = { max: Number(st.totalHeatCycles) };
    if (st.chamberType === '3DXL') syncUpdates.has3dxl = 1;
    const { newlyUnlocked } = recordAchievementMetrics(syncUpdates, {
      creatorUnlockAll: prefs.creatorUnlockAll || prefs.adminMode || prefs.devMode,
    });
    if (newlyUnlocked.length > 0) {
      soundEngine.playUnlock();
      showToast(`🏆 ${newlyUnlocked[0].title} — Unlocked ${newlyUnlocked[0].rewardColor.name}!`);
      renderAchievementsAndUnlocks();
      renderThemes();
    }
  }

  // Record temperature history sample
  const now = Date.now();
  const lastSample = tempHistory[tempHistory.length - 1];
  if (!lastSample || now - lastSample.t >= 450) {
    tempHistory.push({
      t: now,
      tempF: curTempF,
      targetF: cToF(st.targetTempC),
    });
    if (tempHistory.length > 160) tempHistory.shift();
  }

  updateDevHudTelemetry(st);
  pushOverlayTelemetry(st);
  renderAll();
}

// ---------- Rendering ----------

function renderAll() {
  const st = deviceState;
  const connected = Boolean(st?.connected);
  const heating = st.operatingState === 'HeatCyclePreheat' || st.operatingState === 'HeatCycleActive';

  // Header
  const brandFallback = (prefs.appTitle || '').trim() || 'LunarPeak';
  $('header-device-name').textContent = connected ? st.deviceName : brandFallback;
  $('header-protocol').textContent = connected ? st.protocolLabel : 'Ready to pair • Direct Bluetooth';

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

  // Device, Maintenance & History tab
  renderDeviceTelemetry(st, connected);
  renderMaintenanceAndHistory();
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

  // Quick Temp Tune buttons (-5° / +5°)
  const canNudge = connected && !heating;
  if ($('btn-temp-down')) $('btn-temp-down').disabled = !canNudge;
  if ($('btn-temp-up')) $('btn-temp-up').disabled = !canNudge;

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

  // Cooldown & Swab Assistant Pill
  const coolPill = $('cooldown-pill');
  if (coolPill) {
    const recentlyHeated = Date.now() - lastSessionEndedAt < 10 * 60 * 1000;
    if (connected && !heating && currentF >= 170 && currentF <= 260) {
      coolPill.hidden = false;
      coolPill.className = 'cooldown-pill swab-ready';
      $('cooldown-pill-label').textContent = 'Swab Window — Ideal for dry Q-Tip';
      $('cooldown-pill-temp').textContent = formatTemp(st.heaterTempC);
    } else if (connected && !heating && currentF > 260) {
      coolPill.hidden = false;
      coolPill.className = 'cooldown-pill';
      $('cooldown-pill-label').textContent = 'Chamber Hot — Let cool before swabbing';
      $('cooldown-pill-temp').textContent = formatTemp(st.heaterTempC);
    } else if (connected && !heating && currentF >= 120 && currentF < 170) {
      coolPill.hidden = false;
      coolPill.className = 'cooldown-pill';
      $('cooldown-pill-label').textContent = 'Cooling Down — Wait for <120°F before ISO';
      $('cooldown-pill-temp').textContent = formatTemp(st.heaterTempC);
    } else if (connected && !heating && recentlyHeated && currentF < 120) {
      coolPill.hidden = false;
      coolPill.className = 'cooldown-pill iso-safe';
      $('cooldown-pill-label').textContent = 'ISO Safe — Ceramic cool enough to clean';
      $('cooldown-pill-temp').textContent = formatTemp(st.heaterTempC);
    } else {
      coolPill.hidden = true;
    }
  }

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
  const summary = getAchievementSummary(getUnlockOpts());
  $('themes-grid').innerHTML = THEMES.map((t) => {
    const locked = Boolean(t.requiresUnlock && !summary.unlockedThemes.has(t.id));
    const isActive = prefs.theme === t.id && !prefs.customTheme && !prefs.specialFxId;
    const roleTag = t.roleTier === 'dev'
      ? '<span class="special-tier-tag tier-dev">DEV</span>'
      : t.roleTier === 'admin'
        ? '<span class="special-tier-tag tier-admin">ADMIN</span>'
        : '';
    return `
      <button type="button" class="theme-btn theme-card ${isActive ? 'active' : ''} ${locked ? 'locked' : ''}" data-set-theme="${t.id}">
        <span class="theme-preview" style="background:${t.bg};">
          <span class="theme-preview-dot" style="background:${t.accent};"></span>
        </span>
        <span>
          <div class="theme-name">${locked ? '🔒 ' : ''}${t.name}${roleTag}</div>
          <div class="theme-sub">${locked ? `Unlock: ${t.unlockHint}` : t.sub}</div>
        </span>
      </button>`;
  }).join('');
}

function renderSpecialColorsGrid(container, specialColors, mode) {
  if (!container) return;
  const tierLabel = (tier) =>
    tier === 'dev'
      ? '<span class="special-tier-tag tier-dev">DEV</span>'
      : tier === 'admin'
        ? '<span class="special-tier-tag tier-admin">ADMIN</span>'
        : '<span class="special-tier-tag tier-mythic">FX</span>';

  container.innerHTML = specialColors
    .map((sp) => {
      const locked = !sp.available;
      const active = mode === 'studio'
        ? prefs.specialFxId === sp.id
        : activeSpecialMood?.id === sp.id;
      const attr = mode === 'studio' ? 'data-special-accent' : 'data-special-mood';
      return `
        <button type="button" class="special-swatch ${locked ? 'locked' : ''} ${active ? 'active-fx' : ''}"
                ${attr}="${sp.id}" data-special-locked="${locked ? '1' : '0'}"
                data-special-hint="${escapeHtml(sp.lockReason)}">
          <span class="special-swatch-orb" style="background-image:${sp.gradient};"></span>
          <span style="min-width:0;">
            <div class="unlock-swatch-name">${locked ? '🔒 ' : ''}${escapeHtml(sp.name)}${tierLabel(sp.tier)}</div>
            <div class="unlock-swatch-sub">${locked ? escapeHtml(sp.lockReason) : escapeHtml(sp.sub)}</div>
          </span>
        </button>`;
    })
    .join('');
}

function renderAchievementsAndUnlocks() {
  const summary = getAchievementSummary(getUnlockOpts());
  const canAdminToggle = Boolean((prefs.adminMode || prefs.devMode) && prefs.adminTapGrant !== false);

  // Rank Card
  if ($('rank-emblem')) $('rank-emblem').textContent = summary.rank.icon;
  if ($('rank-name')) $('rank-name').textContent = summary.rank.name;
  if ($('rank-sub')) {
    $('rank-sub').textContent = `${summary.xp.toLocaleString()} XP • ${summary.unlockedCount} / ${summary.totalCount} Achievements`;
  }
  if ($('rank-next-label')) {
    $('rank-next-label').textContent = summary.nextRank
      ? `Next: ${summary.nextRank.minXp} XP`
      : 'MAX RANK';
  }
  if ($('rank-progress-fill')) {
    $('rank-progress-fill').style.width = `${summary.rankProgressPct}%`;
  }
  if ($('ach-summary-meta')) {
    $('ach-summary-meta').textContent = `${summary.unlockedCount} / ${summary.totalCount} earned`;
  }

  // Special & Role-Exclusive Colors in both Lights & Studio
  renderSpecialColorsGrid($('lights-special-colors'), summary.specialColors, 'lights');
  renderSpecialColorsGrid($('studio-special-colors'), summary.specialColors, 'studio');

  // Unlocked Colors inside Lights Tab (click applies to Puffco Mood Light)
  const lightsGrid = $('lights-unlocked-colors');
  if (lightsGrid) {
    if ($('lights-unlock-count')) {
      $('lights-unlock-count').textContent = `${summary.unlockedColors.length} / ${ACHIEVEMENTS.length} unlocked`;
    }
    lightsGrid.innerHTML = summary.items
      .map((item) => {
        const c = item.rewardColor;
        const locked = !item.available;
        return `
          <button type="button" class="unlock-swatch ${locked ? 'locked' : ''}"
                  data-unlock-mood-hex="${c.hex}" data-unlock-locked="${locked ? '1' : '0'}"
                  data-unlock-hint="${escapeHtml(item.title)}">
            <span class="unlock-swatch-dot" style="background:${c.hex};"></span>
            <span>
              <div class="unlock-swatch-name">${locked ? '🔒 ' : ''}${escapeHtml(c.name)}</div>
              <div class="unlock-swatch-sub">${escapeHtml(item.title)}</div>
            </span>
          </button>`;
      })
      .join('');
  }

  // Unlocked Color Vault inside Studio Tab (click applies as Custom App Accent!)
  const studioGrid = $('studio-unlocked-colors');
  if (studioGrid) {
    studioGrid.innerHTML = summary.items
      .map((item) => {
        const c = item.rewardColor;
        const locked = !item.available;
        return `
          <button type="button" class="unlock-swatch ${locked ? 'locked' : ''}"
                  data-unlock-accent-hex="${c.hex}" data-unlock-locked="${locked ? '1' : '0'}"
                  data-unlock-hint="${escapeHtml(item.title)}">
            <span class="unlock-swatch-dot" style="background:${c.hex};"></span>
            <span>
              <div class="unlock-swatch-name">${locked ? '🔒 ' : ''}${escapeHtml(c.name)}</div>
              <div class="unlock-swatch-sub">${locked ? escapeHtml(item.title) : 'Apply Accent'}</div>
            </span>
          </button>`;
      })
      .join('');
  }

  // 30 Achievements Grid (filtered + Admin tap-to-toggle)
  const achGrid = $('achievements-grid');
  if (achGrid) {
    const visibleItems = summary.items.filter((item) => {
      if (achFilter === 'earned') return item.earned;
      if (achFilter === 'locked') return !item.earned;
      return true;
    });
    if (!visibleItems.length) {
      achGrid.innerHTML = `<p class="banner-desc" style="padding:8px 0;">No ${achFilter} achievements in this view.</p>`;
      return;
    }
    achGrid.innerHTML = visibleItems
      .map((item) => `
        <div class="ach-card ${item.earned ? 'earned' : ''} ${canAdminToggle ? 'admin-clickable' : ''}"
             ${canAdminToggle ? `data-admin-toggle-ach="${item.id}" title="Admin: click to grant or revoke"` : ''}>
          <div class="ach-head">
            <div>
              <div class="ach-title">${item.earned ? '🏆 ' : '○ '}${escapeHtml(item.title)}</div>
              <div class="ach-desc">${escapeHtml(item.desc)}</div>
            </div>
            <span class="ach-xp">+${item.xp} XP</span>
          </div>
          <div class="progress-bar-track">
            <div class="progress-bar-fill" style="width:${item.pct}%;"></div>
          </div>
          <div class="ach-reward-row">
            <span class="ach-reward-chip">
              <span class="ach-dot" style="background:${item.rewardColor.hex};"></span>
              ${escapeHtml(item.rewardColor.name)}${item.rewardTheme ? ' + Theme' : ''}
            </span>
            <span class="mono">${item.current.toLocaleString()} / ${item.target.toLocaleString()}</span>
          </div>
        </div>
      `)
      .join('');
  }
}

function renderSavedMoods() {
  const listEl = $('saved-moods-list');
  if (!listEl) return;
  const moods = loadCustomMoods();
  if (!moods.length) {
    listEl.innerHTML = '<span class="card-meta" style="font-size:12px;">No saved moods yet — pick any RGB + animation and tap Save Mood.</span>';
    return;
  }
  listEl.innerHTML = moods
    .map((m) => {
      const animName = LED_ANIM_LABELS.find((a) => a.id === m.anim)?.name || 'Steady';
      return `
        <span class="saved-mood-chip">
          <button type="button" data-apply-saved-mood="${escapeHtml(m.id)}" style="display:inline-flex;align-items:center;gap:7px;">
            <span class="ach-dot" style="background:${escapeHtml(m.hex)};"></span>
            <span>${escapeHtml(m.name)} <small style="opacity:0.65;">(${animName})</small></span>
          </button>
          <button type="button" class="saved-mood-del" data-del-saved-mood="${escapeHtml(m.id)}" aria-label="Delete mood">✕</button>
        </span>`;
    })
    .join('');
}

function renderMaintenanceAndHistory() {
  const maint = loadMaintenance();
  const interval = Number(maint.cleanIntervalDabs || 50);
  if ($('select-clean-interval')) $('select-clean-interval').value = String(interval);

  let dabsSince = Number(maint.manualDabsSinceClean || 0);
  const hwTotal = Number(deviceState?.totalHeatCycles || 0);
  if (deviceState?.connected && hwTotal > 0 && maint.lastCleanHardwareDabs != null && hwTotal >= maint.lastCleanHardwareDabs) {
    dabsSince = hwTotal - maint.lastCleanHardwareDabs;
  }

  const pct = Math.min(100, Math.round((dabsSince / Math.max(1, interval)) * 100));
  if ($('maint-dabs-text')) $('maint-dabs-text').textContent = `${dabsSince} / ${interval} dabs since last ISO soak`;
  if ($('maint-progress-fill')) $('maint-progress-fill').style.width = `${pct}%`;
  if ($('maint-status-badge')) {
    $('maint-status-badge').textContent = pct >= 100 ? 'ISO Soak Due' : pct >= 70 ? 'Clean Soon' : 'Fresh';
  }

  // Session History
  const stats = getSessionAnalytics();
  if ($('hist-today')) $('hist-today').textContent = String(stats.todayCount);
  if ($('hist-week')) $('hist-week').textContent = String(stats.weekCount);

  const histEl = $('session-history-list');
  if (!histEl) return;
  if (!stats.recent.length) {
    histEl.innerHTML = '<p class="banner-desc" style="padding:6px 0;">Complete a heat cycle to start logging session history &amp; analytics.</p>';
    return;
  }
  histEl.innerHTML = stats.recent
    .map((s) => {
      const dt = new Date(s.timestamp);
      const timeStr = dt.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
      const tempDisp = prefs.unit === 'C' ? `${Math.round(fToC(s.targetTempF))}°C` : `${s.targetTempF}°F`;
      return `
        <div class="history-row">
          <div>
            <strong>${escapeHtml(s.profileName)}</strong>${s.simulated ? ' <span class="card-meta">(Demo)</span>' : ''}
            <div class="history-meta">${timeStr} • ${escapeHtml(s.chamber)}${s.boosts ? ` • ${s.boosts} boost${s.boosts === 1 ? '' : 's'}` : ''}</div>
          </div>
          <div class="mono" style="text-align:right;">
            <strong>${tempDisp}</strong>
            <div class="history-meta">${s.durationSec}s</div>
          </div>
        </div>`;
    })
    .join('');
}

function getCurrentAccentHex() {
  if (prefs.specialFxId) {
    const sp = SPECIAL_COLORS.find((s) => s.id === prefs.specialFxId);
    if (sp) return sp.hex;
  }
  if (prefs.customTheme?.accent) return prefs.customTheme.accent;
  const theme = THEMES.find((t) => t.id === prefs.theme) || THEMES[0];
  return theme.accent || '#e2c799';
}

function getCurrentBgHex() {
  if (prefs.customTheme?.bg) return prefs.customTheme.bg;
  const theme = THEMES.find((t) => t.id === prefs.theme) || THEMES[0];
  return theme.bg || '#0b0d12';
}

function renderOverlayStudio() {
  const url = buildOverlayUrl({
    baseHref: location.href,
    style: prefs.overlayStyle || 'pill',
    handle: prefs.creatorHandle || '@iitzlunarttv',
    showDabs: prefs.overlayDabs !== false,
    showBatt: prefs.overlayBatt !== false,
    accent: getCurrentAccentHex(),
    sse: Boolean(window.lunarDesktop?.isElectron),
  });
  const urlInput = $('input-overlay-url');
  if (urlInput) urlInput.value = url;

  const iframe = $('overlay-preview-iframe');
  if (iframe && iframe.dataset.lastUrl !== url) {
    iframe.dataset.lastUrl = url;
    iframe.src = url;
  }
}

function renderFlexCard() {
  const canvas = $('creator-flex-canvas');
  if (!canvas) return;
  const summary = getAchievementSummary(getUnlockOpts());
  const analytics = getSessionAnalytics();
  const activeProf = deviceState?.profiles?.[deviceState.selectedProfile] || deviceState?.profiles?.[0];
  const avgTempC = analytics.avgTempF ? fToC(analytics.avgTempF) : (activeProf?.tempC || 262.8);
  const roleInfo = getActiveRoleBadgeInfo();
  const hasDabOverride = (prefs.adminMode || prefs.devMode) && prefs.adminDabOverride != null && !Number.isNaN(Number(prefs.adminDabOverride));
  const totalDabs = hasDabOverride
    ? Number(prefs.adminDabOverride)
    : (deviceState?.totalHeatCycles || analytics.totalLogged || 0);

  drawFlexCardCanvas(canvas, {
    handle: prefs.creatorHandle || '@iitzlunarttv',
    appTitle: (prefs.appTitle || '').trim() || 'LunarPeak',
    deviceName: deviceState?.connected ? deviceState.deviceName : 'Peak Pro 3DXL',
    chamber: deviceState?.connected ? deviceState.chamberType : '3DXL',
    totalDabs,
    dabsPerDay: deviceState?.dabsPerDay || analytics.todayCount || 0,
    avgTempLabel: formatTemp(avgTempC),
    favoriteProfile: activeProf?.name || 'Live Rosin',
    rankIcon: summary.rank.icon,
    rankName: summary.rank.name,
    trophiesUnlocked: summary.unlockedCount,
    trophiesTotal: summary.totalCount,
    accent: getCurrentAccentHex(),
    bgHex: getCurrentBgHex(),
    creatorBadge: Boolean(prefs.creatorMode || prefs.creatorHandle),
    roleBadge: roleInfo.flexText || '',
  });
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

  const overclock = Boolean((prefs.adminMode || prefs.devMode) && prefs.adminOverclock);
  const minTempF = overclock ? 350 : 400;
  const maxTempF = overclock ? 650 : 644;
  const maxTimeSec = overclock ? 180 : 120;

  $('modal-editor-title').textContent = `Edit Slot ${slotIndex + 1}${overclock ? ' (Extended)' : ''}`;
  $('edit-slot-index').value = String(slotIndex);
  $('edit-name').value = p.name;

  $('edit-temp').min = String(minTempF);
  $('edit-temp').max = String(maxTempF);
  const tempF = Math.max(minTempF, Math.min(maxTempF, Math.round(cToF(p.tempC))));
  $('edit-temp').value = String(tempF);
  $('edit-temp-val').textContent = prefs.unit === 'C' ? `${Math.round(fToC(tempF))}°C` : `${tempF}°F`;

  $('edit-time').max = String(maxTimeSec);
  const timeSec = Math.max(15, Math.min(maxTimeSec, Math.round(p.timeSec)));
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
      if (target === 'lights') {
        renderAchievementsAndUnlocks();
        renderSavedMoods();
        renderThemes();
      }
      if (target === 'studio') {
        renderAchievementsAndUnlocks();
        renderOverlayStudio();
        renderFlexCard();
      }
      if (target === 'device') {
        renderMaintenanceAndHistory();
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

  // Quick Temp Tune (-5° / +5° on active profile)
  const nudgeActiveTemp = async (deltaDeg) => {
    if (!activeDriver?.connected) return;
    const idx = deviceState.selectedProfile;
    const prof = deviceState.profiles?.[idx];
    if (!prof) return;
    const overclock = Boolean((prefs.adminMode || prefs.devMode) && prefs.adminOverclock);
    const minF = overclock ? 350 : 400;
    const maxF = overclock ? 650 : 644;
    const deltaC = prefs.unit === 'C' ? deltaDeg : (deltaDeg * 5) / 9;
    const nextC = Math.max(fToC(minF), Math.min(fToC(maxF), prof.tempC + deltaC));
    try {
      soundEngine.playTap();
      await activeDriver.saveProfile(idx, { ...prof, tempC: nextC });
      awardAchievements({ tempNudges: { inc: 1 } });
      showToast(`${prof.name}: ${formatTemp(nextC)}`);
    } catch (err) {
      showToast(err.message);
    }
  };
  $('btn-temp-down')?.addEventListener('click', () => nudgeActiveTemp(-5));
  $('btn-temp-up')?.addEventListener('click', () => nudgeActiveTemp(5));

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
        currentSessionPeakF = 0;
        currentSessionBoosts = 0;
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
      currentSessionBoosts += 1;
      awardAchievements({ boosts: { inc: 1 }, maxSessionBoosts: { max: currentSessionBoosts } });
      showToast(`Temp boosted ${formatDeltaTemp(p?.boostTempC || 5.56)}`);
    } catch (e) { showToast(e.message); }
  });

  $('btn-boost-time').addEventListener('click', async () => {
    const p = deviceState.profiles[deviceState.selectedProfile];
    try {
      soundEngine.playBoost();
      await activeDriver.boostTime(p?.boostTimeSec || 15);
      currentSessionBoosts += 1;
      awardAchievements({ boosts: { inc: 1 }, maxSessionBoosts: { max: currentSessionBoosts } });
      showToast(`Added +${Math.round(p?.boostTimeSec || 15)}s`);
    } catch (e) { showToast(e.message); }
  });

  $('btn-boost-both').addEventListener('click', async () => {
    const p = deviceState.profiles[deviceState.selectedProfile];
    try {
      soundEngine.playBoost();
      await activeDriver.boostTemp(p?.boostTempC || 5.56);
      await activeDriver.boostTime(p?.boostTimeSec || 15);
      currentSessionBoosts += 1;
      awardAchievements({ boosts: { inc: 1 }, maxSessionBoosts: { max: currentSessionBoosts } });
      showToast('Boosted Temp + Time');
    } catch (e) { showToast(e.message); }
  });

  // Quick toggles on Session screen
  $('btn-quick-stealth').addEventListener('click', async () => {
    try {
      soundEngine.playTap();
      const next = !deviceState.stealthMode;
      await activeDriver.setStealthMode(next);
      if (next) awardAchievements({ stealthUses: { inc: 1 } });
    } catch (e) { showToast(e.message); }
  });

  $('btn-quick-lantern').addEventListener('click', async () => {
    try {
      soundEngine.playTap();
      const next = !deviceState.lanternOn;
      const rgb = hexToRgb(moodSelectedColor);
      await activeDriver.setLantern(next, { ...rgb, anim: moodSelectedAnim });
      if (next) awardAchievements({ lanternUses: { inc: 1 } });
    } catch (e) { showToast(e.message); }
  });

  $('btn-quick-chime').addEventListener('click', () => {
    prefs.chime = !prefs.chime;
    soundEngine.setEnabled(prefs.chime);
    if (prefs.chime) soundEngine.playTap();
    savePrefs();
    renderAll();
  });

  // Delegated clicks for Slots, Profile Edit, Templates, Vault, Themes, Mood Swatches, Special FX, Unlocked Colors & Saved Moods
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
        awardAchievements({ vaultCount: { max: loadVault().length } });
        showToast(`Loaded into Slot ${slotIdx + 1}`);
      } catch (err) { showToast(err.message); }
      return;
    }

    const moodSwatch = e.target.closest('[data-mood-hex]');
    if (moodSwatch) {
      stopSpecialLedSync();
      activeSpecialMood = null;
      moodSelectedColor = moodSwatch.dataset.moodHex;
      $('mood-color-picker').value = moodSelectedColor;
      renderMoodControls();
      renderAchievementsAndUnlocks();
      if (activeDriver?.connected && deviceState.lanternOn) {
        const rgb = hexToRgb(moodSelectedColor);
        activeDriver.setLantern(true, { ...rgb, anim: moodSelectedAnim }).catch(() => {});
      }
      return;
    }

    const specialMoodBtn = e.target.closest('[data-special-mood]');
    if (specialMoodBtn) {
      if (specialMoodBtn.dataset.specialLocked === '1') {
        showToast(`Locked — requires ${specialMoodBtn.dataset.specialHint}`);
        return;
      }
      const sp = SPECIAL_COLORS.find((s) => s.id === specialMoodBtn.dataset.specialMood);
      if (sp) {
        moodSelectedColor = sp.hex;
        moodSelectedAnim = sp.anim;
        $('mood-color-picker').value = sp.hex;
        activeSpecialMood = sp;
        renderMoodControls();
        renderAchievementsAndUnlocks();
        if (activeDriver?.connected) {
          const rgb = hexToRgb(sp.hex);
          activeDriver.setLantern(true, { ...rgb, anim: sp.anim }).catch(() => {});
          awardAchievements({ lanternUses: { inc: 1 } });
          startSpecialLedSync(sp);
        }
        showToast(`Special Mood: ${sp.name}`);
      }
      return;
    }

    const specialAccentBtn = e.target.closest('[data-special-accent]');
    if (specialAccentBtn) {
      if (specialAccentBtn.dataset.specialLocked === '1') {
        showToast(`Locked — requires ${specialAccentBtn.dataset.specialHint}`);
        return;
      }
      const sp = SPECIAL_COLORS.find((s) => s.id === specialAccentBtn.dataset.specialAccent);
      if (sp) {
        prefs.specialFxId = sp.id;
        prefs.customTheme = {
          accent: sp.hex,
          bg: prefs.customTheme?.bg || getCurrentBgHex(),
          surface: prefs.customTheme?.surface || '#13161e',
        };
        if ($('forge-accent')) $('forge-accent').value = sp.hex;
        savePrefs();
        applyCustomEverything();
        renderThemes();
        renderAchievementsAndUnlocks();
        drawTempChart();
        renderFlexCard();
        renderOverlayStudio();
        showToast(`✨ Applied Special FX: ${sp.name}`);
      }
      return;
    }

    const unlockMoodBtn = e.target.closest('[data-unlock-mood-hex]');
    if (unlockMoodBtn) {
      if (unlockMoodBtn.dataset.unlockLocked === '1') {
        showToast(`Locked — earn "${unlockMoodBtn.dataset.unlockHint}" or enable Creator/Admin Mode`);
        return;
      }
      stopSpecialLedSync();
      activeSpecialMood = null;
      moodSelectedColor = unlockMoodBtn.dataset.unlockMoodHex;
      $('mood-color-picker').value = moodSelectedColor;
      renderMoodControls();
      showToast(`Selected unlocked color ${moodSelectedColor}`);
      if (activeDriver?.connected && deviceState.lanternOn) {
        const rgb = hexToRgb(moodSelectedColor);
        activeDriver.setLantern(true, { ...rgb, anim: moodSelectedAnim }).catch(() => {});
      }
      return;
    }

    const unlockAccentBtn = e.target.closest('[data-unlock-accent-hex]');
    if (unlockAccentBtn) {
      if (unlockAccentBtn.dataset.unlockLocked === '1') {
        showToast(`Locked — earn "${unlockAccentBtn.dataset.unlockHint}" or enable Creator/Admin Mode`);
        return;
      }
      const hex = unlockAccentBtn.dataset.unlockAccentHex;
      prefs.specialFxId = '';
      prefs.customTheme = {
        accent: hex,
        bg: prefs.customTheme?.bg || getCurrentBgHex(),
        surface: prefs.customTheme?.surface || '#13161e',
      };
      if ($('forge-accent')) $('forge-accent').value = hex;
      savePrefs();
      applyCustomEverything();
      renderThemes();
      renderAchievementsAndUnlocks();
      drawTempChart();
      renderFlexCard();
      renderOverlayStudio();
      showToast(`Applied unlocked accent color!`);
      return;
    }

    const adminAchCard = e.target.closest('[data-admin-toggle-ach]');
    if (adminAchCard && (prefs.adminMode || prefs.devMode) && prefs.adminTapGrant !== false) {
      const { granted, ach } = adminToggleAchievement(adminAchCard.dataset.adminToggleAch);
      if (ach) {
        if (granted) soundEngine.playUnlock();
        renderAchievementsAndUnlocks();
        renderThemes();
        renderFlexCard();
        showToast(granted ? `🛡 Granted "${ach.title}"` : `🛡 Revoked "${ach.title}"`);
      }
      return;
    }

    const savedMoodApply = e.target.closest('[data-apply-saved-mood]');
    if (savedMoodApply) {
      const m = loadCustomMoods().find((item) => item.id === savedMoodApply.dataset.applySavedMood);
      if (m) {
        stopSpecialLedSync();
        activeSpecialMood = null;
        moodSelectedColor = m.hex;
        moodSelectedAnim = m.anim;
        $('mood-color-picker').value = m.hex;
        renderMoodControls();
        if (activeDriver?.connected) {
          const rgb = hexToRgb(m.hex);
          activeDriver.setLantern(true, { ...rgb, anim: m.anim }).catch(() => {});
          awardAchievements({ lanternUses: { inc: 1 } });
        }
        showToast(`Mood: ${m.name}`);
      }
      return;
    }

    const savedMoodDel = e.target.closest('[data-del-saved-mood]');
    if (savedMoodDel) {
      deleteCustomMood(savedMoodDel.dataset.delSavedMood);
      renderSavedMoods();
      showToast('Deleted saved mood');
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
      return;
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

  // Studio subtabs (Trophies / Customize / Creator / Admin & Dev)
  document.querySelectorAll('[data-studio]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.studio;
      document.querySelectorAll('[data-studio]').forEach((b) => b.classList.toggle('active', b === btn));
      $('studio-panel-achievements').hidden = mode !== 'achievements';
      $('studio-panel-custom').hidden = mode !== 'custom';
      $('studio-panel-creator').hidden = mode !== 'creator';
      if ($('studio-panel-admin')) $('studio-panel-admin').hidden = mode !== 'admin';
      if (mode === 'achievements') renderAchievementsAndUnlocks();
      if (mode === 'creator') {
        renderOverlayStudio();
        renderFlexCard();
      }
      if (mode === 'admin') {
        renderAdminDevPanel();
      }
    });
  });

  // Achievement Filter Pills (All / Earned / Locked)
  document.querySelectorAll('[data-ach-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      achFilter = btn.dataset.achFilter || 'all';
      document.querySelectorAll('[data-ach-filter]').forEach((b) => b.classList.toggle('active', b === btn));
      renderAchievementsAndUnlocks();
    });
  });

  $('btn-clear-special-fx')?.addEventListener('click', () => {
    prefs.specialFxId = '';
    savePrefs();
    applyCustomEverything();
    renderAchievementsAndUnlocks();
    renderThemes();
    drawTempChart();
    renderFlexCard();
    showToast('Cleared active Special FX');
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
      awardAchievements({ packsApplied: { inc: 1 }, vaultCount: { max: loadVault().length } });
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
    awardAchievements({ vaultCount: { max: loadVault().length } });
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

  // Lights tab controls & Custom Saved Moods
  $('mood-color-picker').addEventListener('input', (e) => {
    moodSelectedColor = e.target.value;
    renderMoodControls();
  });

  $('btn-lantern-toggle').addEventListener('click', async () => {
    if (!activeDriver?.connected) return;
    try {
      const next = !deviceState.lanternOn;
      const rgb = hexToRgb(moodSelectedColor);
      await activeDriver.setLantern(next, { ...rgb, anim: moodSelectedAnim });
      if (next) awardAchievements({ lanternUses: { inc: 1 } });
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

  $('btn-save-custom-mood')?.addEventListener('click', () => {
    const input = $('input-custom-mood-name');
    const name = (input?.value || '').trim() || `Mood ${loadCustomMoods().length + 1}`;
    saveCustomMood({ name, hex: moodSelectedColor, anim: moodSelectedAnim });
    if (input) input.value = '';
    renderSavedMoods();
    awardAchievements({ savedMoodsCount: { max: loadCustomMoods().length } });
    showToast(`Saved mood "${name}"`);
  });

  $('toggle-special-led-sync')?.addEventListener('change', (e) => {
    prefs.specialLedSync = e.target.checked;
    savePrefs();
    if (prefs.specialLedSync && activeSpecialMood) {
      startSpecialLedSync(activeSpecialMood);
      showToast('Live LED Palette Cycling active');
    } else {
      stopSpecialLedSync();
      showToast(prefs.specialLedSync ? 'Select a Special Color to cycle LED' : 'Live LED Cycle off');
    }
  });

  $('toggle-stealth').addEventListener('change', async (e) => {
    if (!activeDriver?.connected) return;
    try {
      await activeDriver.setStealthMode(e.target.checked);
      if (e.target.checked) awardAchievements({ stealthUses: { inc: 1 } });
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

  // ===== Studio: Custom Everything Forge =====
  $('btn-save-app-title')?.addEventListener('click', () => {
    const title = ($('input-custom-app-title')?.value || '').trim();
    prefs.appTitle = title;
    savePrefs();
    renderAll();
    renderFlexCard();
    if (title) awardAchievements({ customIdentities: { inc: 1 } });
    showToast(title ? `App title set to "${title}"` : 'Reset app title to LunarPeak');
  });

  $('btn-apply-custom-colors')?.addEventListener('click', () => {
    prefs.specialFxId = '';
    prefs.customTheme = {
      accent: $('forge-accent')?.value || '#e2c799',
      bg: $('forge-bg')?.value || '#0b0d12',
      surface: $('forge-surface')?.value || '#13161e',
    };
    savePrefs();
    applyCustomEverything();
    renderThemes();
    renderAchievementsAndUnlocks();
    drawTempChart();
    renderOverlayStudio();
    renderFlexCard();
    awardAchievements({ customThemeSaves: { inc: 1 } });
    showToast('Custom theme forged & applied!');
  });

  $('forge-glow')?.addEventListener('input', (e) => {
    prefs.dialGlow = Number(e.target.value);
    savePrefs();
    applyCustomEverything();
  });

  $('select-dial-style')?.addEventListener('change', (e) => {
    prefs.dialStyle = e.target.value;
    savePrefs();
    applyCustomEverything();
    showToast(`Dial style: ${e.target.options[e.target.selectedIndex].text}`);
  });

  document.querySelectorAll('[data-radius-opt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      prefs.radius = btn.dataset.radiusOpt;
      savePrefs();
      applyCustomEverything();
    });
  });

  $('select-chime-pack')?.addEventListener('change', (e) => {
    prefs.chimePack = e.target.value;
    savePrefs();
    soundEngine.setPack(prefs.chimePack);
    soundEngine.playReady(prefs.chimePack);
    awardAchievements({ chimeTests: { inc: 1 } });
  });

  $('btn-test-chime')?.addEventListener('click', () => {
    soundEngine.unlock();
    const prevEnabled = soundEngine.enabled;
    soundEngine.setEnabled(true);
    soundEngine.playReady(prefs.chimePack);
    soundEngine.setEnabled(prevEnabled);
    awardAchievements({ chimeTests: { inc: 1 } });
  });

  $('btn-reset-custom-forge')?.addEventListener('click', () => {
    prefs.appTitle = '';
    prefs.customTheme = null;
    prefs.specialFxId = '';
    prefs.dialStyle = 'classic';
    prefs.dialGlow = 10;
    prefs.radius = 'sleek';
    prefs.chimePack = 'lunar';
    savePrefs();
    applyTheme(prefs.theme);
    renderAll();
    showToast('Custom forge reset to preset');
  });

  // ===== Studio: Creator Suite (iitzlunarttv) =====
  $('toggle-creator-mode')?.addEventListener('change', (e) => {
    prefs.creatorMode = e.target.checked;
    savePrefs();
    applyCustomEverything();
    if (prefs.creatorMode) awardAchievements({ creatorActivated: { max: 1 } });
    renderFlexCard();
    showToast(prefs.creatorMode ? '★ Creator Mode enabled!' : 'Creator Mode badge hidden');
  });

  $('toggle-creator-unlock-all')?.addEventListener('change', (e) => {
    prefs.creatorUnlockAll = e.target.checked;
    savePrefs();
    if (prefs.creatorUnlockAll) awardAchievements({ creatorActivated: { max: 1 } });
    renderAchievementsAndUnlocks();
    renderThemes();
    showToast(prefs.creatorUnlockAll ? 'Creator Key active — all colors & themes unlocked!' : 'Creator Key disabled');
  });

  $('btn-save-creator-handle')?.addEventListener('click', () => {
    const val = ($('input-creator-handle')?.value || '').trim() || '@iitzlunarttv';
    prefs.creatorHandle = val;
    savePrefs();
    applyCustomEverything();
    renderOverlayStudio();
    renderFlexCard();
    showToast(`Creator handle: ${val}`);
  });

  $('select-overlay-style')?.addEventListener('change', (e) => {
    prefs.overlayStyle = e.target.value;
    savePrefs();
    renderOverlayStudio();
  });
  $('toggle-overlay-dabs')?.addEventListener('change', (e) => {
    prefs.overlayDabs = e.target.checked;
    savePrefs();
    renderOverlayStudio();
  });
  $('toggle-overlay-batt')?.addEventListener('change', (e) => {
    prefs.overlayBatt = e.target.checked;
    savePrefs();
    renderOverlayStudio();
  });

  $('btn-copy-overlay-url')?.addEventListener('click', async () => {
    const url = $('input-overlay-url')?.value || '';
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      showToast('Copied OBS Browser Source URL!');
    } catch {
      $('input-overlay-url')?.select();
      showToast('Select & copy the OBS URL above');
    }
  });

  $('btn-popout-overlay')?.addEventListener('click', () => {
    const url = $('input-overlay-url')?.value || new URL('overlay.html', location.href).toString();
    if (window.lunarDesktop?.openOverlayPreview) {
      window.lunarDesktop.openOverlayPreview(url);
    } else {
      window.open(url, '_blank', 'width=460,height=260');
    }
  });

  $('btn-refresh-flex-card')?.addEventListener('click', () => {
    renderFlexCard();
    showToast('Flex Card refreshed');
  });

  $('btn-download-flex-card')?.addEventListener('click', () => {
    renderFlexCard();
    const canvas = $('creator-flex-canvas');
    if (!canvas) return;
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `lunarpeak-flex-${new Date().toISOString().slice(0, 10)}.png`;
    a.click();
    awardAchievements({ flexShares: { inc: 1 } });
    showToast('Downloaded Creator Flex Card PNG!');
  });

  $('btn-export-creator-pack')?.addEventListener('click', () => {
    const json = exportCreatorPack({
      creatorHandle: prefs.creatorHandle,
      customTheme: prefs.customTheme || { accent: getCurrentAccentHex(), bg: getCurrentBgHex(), surface: '#13161e' },
      customMoods: loadCustomMoods(),
      deviceProfiles: deviceState?.profiles || [],
    });
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lunarpeak-creator-pack-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    awardAchievements({ flexShares: { inc: 1 } });
    showToast('Exported shareable Creator Pack (.json)');
  });

  $('btn-import-creator-pack')?.addEventListener('click', () => $('input-import-creator-pack')?.click());
  $('input-import-creator-pack')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const pack = parseCreatorPack(await file.text());
      if (pack.customTheme) {
        prefs.customTheme = pack.customTheme;
        savePrefs();
        applyCustomEverything();
      }
      for (const m of pack.customMoods) saveCustomMood(m);
      for (const p of pack.profiles) addToVault(p, `Creator Pack (${pack.creator})`);
      renderSavedMoods();
      renderVaultList();
      renderThemes();
      renderOverlayStudio();
      renderFlexCard();
      showToast(`Imported Creator Pack from ${pack.creator}!`);
    } catch (err) {
      showToast(`Creator Pack error: ${err.message}`);
    }
    e.target.value = '';
  });

  // ===== Account, Lunar Pass Store & One-Time Developer Key =====
  const openAccountStoreModal = () => {
    renderAccountAndStoreModal();
    cloudClient.fetchStoreCatalog().catch(() => {});
    openModal('modal-account');
  };

  $('btn-open-account')?.addEventListener('click', openAccountStoreModal);
  $('btn-studio-open-store')?.addEventListener('click', openAccountStoreModal);
  $('btn-admin-signin-prompt')?.addEventListener('click', openAccountStoreModal);

  $('btn-google-signin')?.addEventListener('click', async () => {
    try {
      const user = await cloudClient.signInWithGoogle();
      if (user) {
        showToast(`Signed in as ${user.displayName || user.email}`);
      }
    } catch (err) {
      if (err?.code !== 'auth/popup-closed-by-user') {
        showToast(err.message || 'Sign-in could not complete');
      }
    }
  });

  $('btn-handoff-copy')?.addEventListener('click', async () => {
    if (!activeHandoffUrl) return;
    try {
      await navigator.clipboard.writeText(activeHandoffUrl);
      showToast('Sign-in link copied! Open Safari & paste to sign in.');
    } catch {
      showToast(activeHandoffUrl);
    }
  });

  $('btn-handoff-reopen')?.addEventListener('click', () => {
    if (activeHandoffUrl) {
      openExternalOrAuthUrl(activeHandoffUrl);
    }
  });

  $('btn-handoff-cancel')?.addEventListener('click', () => {
    cloudClient.cancelPendingHandoff();
    showToast('Sign-in cancelled');
  });

  $('btn-handoff-google-continue')?.addEventListener('click', async () => {
    const handoffId = getPendingHandoffIdFromUrl();
    if (!handoffId) return;
    const btn = $('btn-handoff-google-continue');
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Connecting Google Account…';
    }
    try {
      const user = await cloudClient.completeBrowserHandoff(handoffId);
      if ($('handoff-modal-done')) $('handoff-modal-done').hidden = false;
      if (btn) btn.hidden = true;
      window.history.replaceState({}, '', window.location.pathname);
      showToast(`Connected ${user.displayName || user.email} to LunarPeak!`);
      setTimeout(() => {
        try { window.close(); } catch {}
      }, 900);
    } catch (err) {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Continue with Google';
      }
      if (err?.code !== 'auth/popup-closed-by-user') {
        showToast(err.message || 'Could not complete app sign-in');
      }
    }
  });

  $('btn-google-signout')?.addEventListener('click', async () => {
    await cloudClient.signOutUser();
    enforceRoleEntitlements();
    applyCustomEverything();
    renderAchievementsAndUnlocks();
    renderThemes();
    showToast('Signed out');
  });

  const handleCloudSyncClick = async () => {
    try {
      await syncAccountProfileToCloud();
      showToast('Synced Profile, Trophies & Vault to your account!');
    } catch (err) {
      if (err?.code !== 'auth/popup-closed-by-user') {
        showToast(`Sync error: ${err.message || 'Sign in required'}`);
      }
    }
  };
  $('btn-sync-cloud-now')?.addEventListener('click', handleCloudSyncClick);
  $('btn-studio-sync')?.addEventListener('click', handleCloudSyncClick);

  document.addEventListener('click', (e) => {
    const buyBtn = e.target.closest('[data-buy-plan]');
    if (buyBtn && !buyBtn.disabled) {
      const planId = buyBtn.dataset.buyPlan;
      const plan = (cloudState.storePlans || []).find((p) => p.planId === planId);
      if (plan) {
        $('checkout-plan-id').value = plan.planId;
        $('checkout-plan-name').textContent = plan.name;
        $('checkout-plan-price').textContent = formatPriceUsd(plan.priceCents);
        $('checkout-sheet').hidden = false;
        $('checkout-sheet').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }

    const methodBtn = e.target.closest('[data-pay-method]');
    if (methodBtn) {
      checkoutMethod = methodBtn.dataset.payMethod || 'card';
      document.querySelectorAll('[data-pay-method]').forEach((b) => b.classList.toggle('active', b === methodBtn));
      if ($('checkout-card-fields')) {
        $('checkout-card-fields').hidden = Boolean(cloudState.stripeConfigured || checkoutMethod !== 'card');
      }
    }
  });

  $('btn-cancel-checkout')?.addEventListener('click', () => {
    if ($('checkout-sheet')) $('checkout-sheet').hidden = true;
  });

  $('checkout-sheet')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const planId = $('checkout-plan-id')?.value || 'pro';
    const promoCode = ($('input-checkout-promo')?.value || '').trim();
    const cardholderName = ($('checkout-card-name')?.value || '').trim();
    const submitBtn = $('btn-submit-checkout');
    if (submitBtn) submitBtn.disabled = true;

    try {
      const res = await cloudClient.checkoutPlan({
        planId,
        promoCode,
        paymentMethod: checkoutMethod,
        cardholderName,
      });

      if (res.mode === 'stripe_redirect' && res.checkoutUrl) {
        if (isNativeAppShell()) {
          openExternalOrAuthUrl(res.checkoutUrl);
          showToast('Opened secure checkout — your pass syncs automatically once paid!');
        } else {
          window.location.assign(res.checkoutUrl);
        }
        return;
      }

      soundEngine.playUnlock();
      if ($('checkout-sheet')) $('checkout-sheet').hidden = true;
      if ($('input-checkout-promo')) $('input-checkout-promo').value = '';
      renderAccountAndStoreModal();
      renderAchievementsAndUnlocks();
      renderThemes();
      renderFlexCard();
      showToast(`🎉 Unlocked ${res.order?.planName || 'Lunar Pass'}! Receipt ${res.order?.receiptNumber || ''}`);
    } catch (err) {
      showToast(err.message || 'Checkout could not complete');
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  // One-Time Developer Key Vault Modal Controls
  $('btn-copy-onetime-key')?.addEventListener('click', async () => {
    if (!pendingOneTimeDevKey) return;
    try {
      await navigator.clipboard.writeText(pendingOneTimeDevKey);
      showToast('Copied your One-Time Developer Key!');
    } catch {
      showToast('Select & copy the key shown above');
    }
  });

  $('btn-download-onetime-key')?.addEventListener('click', () => {
    if (!pendingOneTimeDevKey) return;
    const content = [
      'LunarPeak — One-Time Developer Key Backup',
      `Issued: ${new Date().toISOString()}`,
      `Developer Key: ${pendingOneTimeDevKey}`,
      '',
      'Paste this key in Studio -> Admin/Dev -> Developer Key Unlock on Web, iPhone (.ipa), or macOS (.dmg).',
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'lunarpeak-developer-key.txt';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Downloaded lunarpeak-developer-key.txt');
  });

  $('btn-activate-onetime-key')?.addEventListener('click', async () => {
    if (!pendingOneTimeDevKey) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(pendingOneTimeDevKey).catch(() => {});
      }
      await cloudClient.activateDeveloperKey(pendingOneTimeDevKey);
      prefs.deviceDevVerified = true;
      prefs.devMode = true;
      prefs.adminMode = true;
      savePrefs();
      applyCustomEverything();
      renderAchievementsAndUnlocks();
      renderThemes();
      renderFlexCard();
      if ($('chk-saved-onetime-key')) $('chk-saved-onetime-key').checked = true;
      if ($('btn-close-onetime-key')) $('btn-close-onetime-key').disabled = false;
      showToast('⚡ Developer Key copied & Developer Mode activated!');
    } catch (err) {
      showToast(err.message || 'Activation failed');
    }
  });

  $('chk-saved-onetime-key')?.addEventListener('change', (e) => {
    if ($('btn-close-onetime-key')) $('btn-close-onetime-key').disabled = !e.target.checked;
  });

  $('btn-close-onetime-key')?.addEventListener('click', () => {
    pendingOneTimeDevKey = '';
    closeModal('modal-onetime-devkey');
  });

  // ===== Studio: Admin & Developer Suite =====
  const verifyAdminPin = () => {
    if (!prefs.adminPin) return true;
    const entered = prompt('Enter Admin/Dev PIN:');
    if (entered === prefs.adminPin) return true;
    showToast('Incorrect PIN');
    return false;
  };

  $('btn-activate-dev-key')?.addEventListener('click', async () => {
    const raw = ($('input-dev-key-unlock')?.value || '').trim();
    if (!raw) {
      showToast('Paste your LPK-DEV Developer Key first');
      return;
    }
    try {
      const res = await cloudClient.activateDeveloperKey(raw);
      prefs.deviceDevVerified = true;
      prefs.deviceDevHint = res.keyHint || cloudState.entitlements?.devKeyHint || '';
      prefs.devMode = true;
      prefs.adminMode = true;
      if ($('input-dev-key-unlock')) $('input-dev-key-unlock').value = '';
      savePrefs();
      soundEngine.playUnlock();
      applyCustomEverything();
      renderAchievementsAndUnlocks();
      renderThemes();
      renderFlexCard();
      refreshAdminStoreStats();
      showToast('⚡ Developer Key verified — Developer & Admin Suites unlocked!');
    } catch (err) {
      showToast(err.message || 'Invalid Developer Key');
    }
  });

  $('toggle-admin-mode')?.addEventListener('change', (e) => {
    if (!isAdminAuthorized()) {
      e.target.checked = false;
      showToast('Sign in with your Admin account or enter your Developer Key first');
      return;
    }
    if (e.target.checked && !verifyAdminPin()) {
      e.target.checked = false;
      return;
    }
    prefs.adminMode = e.target.checked;
    savePrefs();
    applyCustomEverything();
    renderAchievementsAndUnlocks();
    renderThemes();
    renderFlexCard();
    if (prefs.adminMode) {
      soundEngine.playUnlock();
      refreshAdminStoreStats();
    }
    showToast(prefs.adminMode ? '🛡 Admin Mode active — exclusive colors & controls unlocked!' : 'Admin Mode disabled');
  });

  $('toggle-dev-mode')?.addEventListener('change', (e) => {
    if (!isDevAuthorized()) {
      e.target.checked = false;
      showToast('Unlock Developer Mode with your one-time Developer Key first');
      return;
    }
    if (e.target.checked && !verifyAdminPin()) {
      e.target.checked = false;
      return;
    }
    prefs.devMode = e.target.checked;
    savePrefs();
    applyCustomEverything();
    renderAchievementsAndUnlocks();
    renderThemes();
    renderFlexCard();
    if (prefs.devMode) {
      soundEngine.playUnlock();
      logDevPacket('DEV', 'Developer Mode enabled — Matrix/Cybergrid themes, Special Dev FX & Inspector online.');
    }
    showToast(prefs.devMode ? '⚡ Developer Mode active — Dev colors & tools unlocked!' : 'Developer Mode disabled');
  });

  $('btn-admin-refresh-store')?.addEventListener('click', () => {
    refreshAdminStoreStats();
    showToast('Refreshed store metrics');
  });

  $('btn-admin-create-promo')?.addEventListener('click', async () => {
    const code = ($('input-admin-promo-code')?.value || '').trim();
    const planId = $('select-admin-promo-plan')?.value || 'founders';
    try {
      const res = await cloudClient.createAdminPromoCode({
        code,
        planId,
        discountPct: 100,
        maxUses: 25,
      });
      if ($('input-admin-promo-code')) $('input-admin-promo-code').value = '';
      await refreshAdminStoreStats();
      showToast(`Created 100%-Off VIP Code: ${res.promo?.code}`);
    } catch (err) {
      showToast(err.message || 'Sign in as Admin on live app to create promo codes');
    }
  });

  $('btn-save-role-badge')?.addEventListener('click', () => {
    const val = ($('input-role-badge-label')?.value || '').trim().slice(0, 16);
    prefs.roleBadgeLabel = val;
    savePrefs();
    applyCustomEverything();
    renderFlexCard();
    showToast(val ? `Role badge set to "${val}"` : 'Role badge reset to Auto');
  });

  $('btn-set-admin-pin')?.addEventListener('click', () => {
    if (prefs.adminPin && !verifyAdminPin()) return;
    const nextPin = ($('input-admin-pin')?.value || '').trim();
    prefs.adminPin = nextPin;
    if ($('input-admin-pin')) $('input-admin-pin').value = '';
    savePrefs();
    renderAdminDevPanel();
    showToast(nextPin ? 'Access PIN saved' : 'Access PIN cleared (Owner Mode)');
  });

  $('toggle-admin-overclock')?.addEventListener('change', (e) => {
    prefs.adminOverclock = e.target.checked;
    savePrefs();
    showToast(prefs.adminOverclock ? 'Extended Range ON (350°F–650°F, 180s)' : 'Standard Range restored');
  });

  $('toggle-admin-tap-grant')?.addEventListener('change', (e) => {
    prefs.adminTapGrant = e.target.checked;
    savePrefs();
    renderAdminDevPanel();
    renderAchievementsAndUnlocks();
  });

  $('btn-admin-unlock-all')?.addEventListener('click', () => {
    adminGrantAllAchievements();
    soundEngine.playUnlock();
    renderAchievementsAndUnlocks();
    renderThemes();
    renderFlexCard();
    showToast('🛡 Unlocked all 30 achievements & colors!');
  });

  $('btn-admin-unlock-next')?.addEventListener('click', () => {
    const next = adminUnlockNextAchievement();
    if (!next) {
      showToast('All 30 achievements are already unlocked!');
      return;
    }
    soundEngine.playUnlock();
    renderAchievementsAndUnlocks();
    renderThemes();
    renderFlexCard();
    showToast(`🛡 Granted "${next.title}" (+${next.xp} XP)`);
  });

  $('btn-admin-add-xp')?.addEventListener('click', () => {
    adminAddBonusXp(500);
    soundEngine.playTap();
    renderAchievementsAndUnlocks();
    renderFlexCard();
    showToast('🛡 Added +500 Bonus XP!');
  });

  $('btn-admin-reset-ach')?.addEventListener('click', () => {
    if (!confirm('Reset all achievement progress and bonus XP back to 0?')) return;
    adminResetAchievements();
    renderAchievementsAndUnlocks();
    renderThemes();
    renderFlexCard();
    showToast('Achievements reset to 0');
  });

  $('btn-apply-dab-override')?.addEventListener('click', () => {
    const raw = ($('input-admin-dab-override')?.value || '').trim();
    if (!raw) {
      prefs.adminDabOverride = null;
      savePrefs();
      renderFlexCard();
      showToast('Cleared Flex Card dab override');
      return;
    }
    const n = Math.max(0, Math.min(999999, Math.round(Number(raw) || 0)));
    prefs.adminDabOverride = n;
    savePrefs();
    renderFlexCard();
    showToast(`Flex Card dab display set to ${n.toLocaleString()}`);
  });

  $('btn-admin-export-all')?.addEventListener('click', () => {
    const dump = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('lunarpeak.')) {
        dump[k] = localStorage.getItem(k);
      }
    }
    const payload = JSON.stringify({ format: 'lunarpeak-full-backup', version: 2, exportedAt: new Date().toISOString(), storage: dump }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lunarpeak-admin-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported full LunarPeak backup (.json)');
  });

  $('btn-admin-import-all')?.addEventListener('click', () => $('input-admin-import-all')?.click());
  $('input-admin-import-all')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const entries = parsed?.storage;
      if (!entries || typeof entries !== 'object') throw new Error('Invalid backup format');
      for (const [k, v] of Object.entries(entries)) {
        if (k.startsWith('lunarpeak.') && typeof v === 'string') {
          localStorage.setItem(k, v);
        }
      }
      showToast('Backup restored — reloading LunarPeak…');
      setTimeout(() => location.reload(), 650);
    } catch (err) {
      showToast(`Backup restore failed: ${err.message}`);
    }
    e.target.value = '';
  });

  // Developer Suite Controls
  $('toggle-dev-hud')?.addEventListener('change', (e) => {
    prefs.devHud = e.target.checked;
    savePrefs();
    applyCustomEverything();
    showToast(prefs.devHud ? '⚡ Live Dev HUD active' : 'Dev HUD hidden');
  });

  $('toggle-dev-grid')?.addEventListener('change', (e) => {
    prefs.devGrid = e.target.checked;
    savePrefs();
    applyCustomEverything();
  });

  $('btn-dev-sim-dabs')?.addEventListener('click', async () => {
    if (activeDriver !== simDriver || !simDriver.connected) {
      await connectSimulator('peakpro');
    }
    simDriver.state.totalHeatCycles = Number(simDriver.state.totalHeatCycles || 0) + 100;
    simDriver.state.tripHeatCycles = Number(simDriver.state.tripHeatCycles || 0) + 100;
    simDriver._emit();
    logDevPacket('SIM', `Injected +100 dabs -> total=${simDriver.state.totalHeatCycles}`);
    showToast(`⚡ Sim Total Dabs: ${simDriver.state.totalHeatCycles.toLocaleString()}`);
  });

  $('btn-dev-sim-chamber')?.addEventListener('click', async () => {
    if (activeDriver !== simDriver || !simDriver.connected) {
      await connectSimulator('peakpro');
    }
    const order = ['3DXL', '3D', 'Standard', 'Proxy'];
    const nextIdx = (order.indexOf(simDriver.state.chamberType) + 1) % order.length;
    simDriver.state.chamberType = order[nextIdx];
    simDriver._emit();
    logDevPacket('SIM', `Chamber switched -> ${simDriver.state.chamberType}`);
    showToast(`⚡ Chamber: ${simDriver.state.chamberType}`);
  });

  $('btn-dev-sim-preheat')?.addEventListener('click', async () => {
    if (activeDriver !== simDriver || !simDriver.connected) {
      await connectSimulator('peakpro');
    }
    if (simDriver.state.operatingState !== 'HeatCyclePreheat' && simDriver.state.operatingState !== 'HeatCycleActive') {
      await simDriver.startHeatCycle(simDriver.state.selectedProfile);
    }
    simDriver.state.heaterTempC = simDriver.state.targetTempC;
    simDriver.state.operatingState = 'HeatCycleActive';
    simDriver.state.operatingStateId = 8;
    simDriver.state.stateElapsedSec = 0;
    const prof = simDriver.state.profiles[simDriver.state.selectedProfile];
    simDriver.state.stateTotalSec = prof ? prof.timeSec : 45;
    simDriver._emit();
    logDevPacket('SIM', `Instant Ready @ ${formatTemp(simDriver.state.targetTempC)}`);
  });

  $('btn-dev-test-unlock')?.addEventListener('click', () => {
    soundEngine.unlock();
    soundEngine.playUnlock();
    showToast('⚡ Test Unlock Fanfare + Visual Check OK!');
  });

  $('btn-dev-dump-state')?.addEventListener('click', () => {
    const dump = {
      version: '2.2.0',
      platform: window.lunarNativeBle?.platform || (window.lunarDesktop?.isElectron ? 'electron' : 'web'),
      roles: { admin: prefs.adminMode, dev: prefs.devMode, creator: prefs.creatorMode },
      theme: prefs.theme,
      specialFx: prefs.specialFxId || null,
      connected: Boolean(deviceState?.connected),
      protocol: deviceState?.protocolLabel || 'none',
      chamber: deviceState?.chamberType || 'none',
      tempC: Number((deviceState?.heaterTempC || 0).toFixed(2)),
      targetC: Number((deviceState?.targetTempC || 0).toFixed(2)),
      battSoc: deviceState?.battSoc || 0,
      totalDabs: deviceState?.totalHeatCycles || 0,
      opState: deviceState?.operatingState || 'Idle',
    };
    const box = $('dev-packet-box');
    if (box) {
      box.textContent = JSON.stringify(dump, null, 2);
      box.scrollTop = 0;
    }
    showToast('Dumped live app & device state JSON');
  });

  $('btn-dev-copy-state')?.addEventListener('click', async () => {
    const text = $('dev-packet-box')?.textContent || '';
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      showToast('Copied inspector output');
    } catch {
      showToast('Clipboard unavailable');
    }
  });

  $('btn-dev-force-sync')?.addEventListener('click', async () => {
    if (!activeDriver?.connected) {
      showToast('Connect a device or simulator first');
      return;
    }
    logDevPacket('BLE', 'Manual Force Sync requested');
    if (typeof activeDriver.refreshAll === 'function') {
      try {
        await activeDriver.refreshAll();
        showToast('⚡ Forced BLE telemetry sync');
      } catch (err) {
        showToast(`Sync error: ${err.message}`);
      }
    } else if (activeDriver === simDriver) {
      simDriver._emit();
      showToast('⚡ Simulator state synced');
    }
  });

  $('btn-dev-clear-packets')?.addEventListener('click', () => {
    devPacketCount = 0;
    devPacketLines = [];
    if ($('dev-packet-box')) $('dev-packet-box').textContent = 'Inspector cleared.';
    if ($('dev-packet-count')) $('dev-packet-count').textContent = '0 events';
    updateDevHudTelemetry(deviceState);
  });

  // ===== Chamber Maintenance & Session History =====
  $('select-clean-interval')?.addEventListener('change', (e) => {
    const maint = loadMaintenance();
    maint.cleanIntervalDabs = Number(e.target.value) || 50;
    saveMaintenance(maint);
    renderMaintenanceAndHistory();
  });

  $('btn-mark-cleaned')?.addEventListener('click', () => {
    markChamberCleaned(deviceState?.connected ? Number(deviceState.totalHeatCycles || 0) : null);
    renderMaintenanceAndHistory();
    awardAchievements({ cleanLogs: { inc: 1 } });
    showToast('Chamber marked freshly cleaned!');
  });

  $('btn-export-sessions')?.addEventListener('click', () => {
    const list = loadSessionHistory();
    const blob = new Blob([JSON.stringify(list, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lunarpeak-sessions-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Exported ${list.length} sessions`);
  });

  $('btn-clear-sessions')?.addEventListener('click', () => {
    if (!confirm('Clear your saved session history log?')) return;
    clearSessionHistory();
    renderMaintenanceAndHistory();
    showToast('Session history cleared');
  });

  // Device settings
  $('unit-f').addEventListener('click', () => {
    prefs.unit = 'F';
    savePrefs();
    renderAll();
    renderTemplatesList();
    renderVaultList();
    renderPackPreview();
    renderFlexCard();
  });

  $('unit-c').addEventListener('click', () => {
    prefs.unit = 'C';
    savePrefs();
    renderAll();
    renderTemplatesList();
    renderVaultList();
    renderPackPreview();
    renderFlexCard();
  });

  $('toggle-batt-preserve').addEventListener('change', async (e) => {
    if (!activeDriver?.connected) return;
    try {
      await activeDriver.setBatteryPreservation(e.target.checked);
      if (e.target.checked) awardAchievements({ battPreserveUses: { inc: 1 } });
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
      awardAchievements({ customIdentities: { inc: 1 } });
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
  if (isSaved) return { rank: 5, badge: 'Saved Puffco', highlight: true };

  if (device.alreadyConnected && device.isPuffcoAdv) {
    return { rank: 4, badge: 'Paired Puffco', highlight: true };
  }

  // Hardware-level detection (LORAX/Legacy service UUID or Puffco Company ID 3075) — works with ANY custom name!
  if (device.isPuffcoAdv) {
    return { rank: 4, badge: '★ Puffco', highlight: true };
  }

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
  const nativeBle = window.lunarNativeBle;
  if (!desk?.isElectron && !nativeBle) return;

  if (desk?.platform === 'darwin') {
    document.body.classList.add('platform-mac');
    const guideBtn = $('btn-banner-guide');
    if (guideBtn) guideBtn.textContent = 'Pairing Help';
    const modalTitle = $('modal-connect-title');
    if (modalTitle) modalTitle.textContent = 'Connect Puffco (macOS)';
    const modalPrimary = $('btn-modal-connect');
    if (modalPrimary) modalPrimary.textContent = 'Scan & Connect Puffco (Any Name)';
  } else if (nativeBle?.platform === 'ios') {
    document.body.classList.add('platform-ios-app');
    const guideBtn = $('btn-banner-guide');
    if (guideBtn) guideBtn.textContent = 'Pairing Help';
    const modalTitle = $('modal-connect-title');
    if (modalTitle) modalTitle.textContent = 'Connect Puffco (iOS Native)';
    const modalPrimary = $('btn-modal-connect');
    if (modalPrimary) modalPrimary.textContent = 'Scan & Connect Puffco (Any Name)';
  }

  const deviceMap = new Map();
  let scanningNative = false;

  const setBtStateUi = (btState) => {
    const settingsBtn = $('btn-open-bt-settings');
    if (btState === 'unauthorized') {
      $('mac-scan-status').textContent = 'Bluetooth permission denied — allow LunarPeak in Privacy & Security → Bluetooth.';
      if (settingsBtn && typeof nativeBle?.openBluetoothSettings === 'function') settingsBtn.hidden = false;
    } else if (btState === 'poweredOff') {
      $('mac-scan-status').textContent = 'Bluetooth is turned OFF — turn Bluetooth ON in Control Center or Settings.';
      if (settingsBtn && typeof nativeBle?.openBluetoothSettings === 'function') settingsBtn.hidden = false;
    } else if (btState === 'poweredOn') {
      if (settingsBtn) settingsBtn.hidden = true;
    }
  };

  const renderMacScannerList = () => {
    const listEl = $('mac-device-list');
    if (!listEl) return;

    const searchRaw = ($('mac-scan-search')?.value || '').trim();
    const searchLower = searchRaw.toLowerCase();
    const hideUnnamed = Boolean($('toggle-hide-unnamed')?.checked);
    const knownDevices = loadKnownDevices();
    const customPref = (prefs.customName || '').trim();

    const enriched = [...deviceMap.values()].map((d) => ({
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
      const rssiA = typeof a.device.rssi === 'number' ? a.device.rssi : -100;
      const rssiB = typeof b.device.rssi === 'number' ? b.device.rssi : -100;
      if (rssiA !== rssiB) return rssiB - rssiA;
      return String(a.device.deviceName || '').localeCompare(String(b.device.deviceName || ''));
    });

    const totalCount = enriched.length;
    const hiddenCount = totalCount - filtered.length;
    const prevScrollTop = listEl.scrollTop;

    if (!filtered.length) {
      if (totalCount > 0) {
        $('mac-scan-status').textContent = `Found ${totalCount} device${totalCount === 1 ? '' : 's'} (${hiddenCount} hidden by filter)`;
      }
      listEl.innerHTML = `<p class="banner-desc" style="padding:10px 0;">${
        searchLower
          ? `No nearby Bluetooth device matches "${escapeHtml(searchRaw)}". Clear search or uncheck "Hide unnamed".`
          : 'Scanning via Native CoreBluetooth… Hold your Peak button ~6s until BLUE (or uncheck "Hide unnamed").'
      }</p>`;
      return;
    }

    $('mac-scan-status').textContent =
      `Found ${filtered.length} of ${totalCount} Bluetooth device${totalCount === 1 ? '' : 's'} — tap your Puffco to connect`;

    listEl.innerHTML = filtered
      .map(({ device: d, meta }) => {
        const name = d.deviceName || 'Unnamed BLE Device';
        const shortId = String(d.deviceId || '').slice(0, 18);
        const rssiStr = typeof d.rssi === 'number' && d.rssi < 0 && d.rssi > -120 ? ` • ${d.rssi} dBm` : '';
        return `
          <button type="button" class="mac-device-row ${meta.highlight ? 'is-puffco' : ''}" data-mac-ble-id="${escapeHtml(d.deviceId)}" data-mac-ble-name="${escapeHtml(name)}">
            <div>
              <div class="mac-device-name">${escapeHtml(name)}</div>
              <div class="mac-device-id mono">${escapeHtml(shortId)}${escapeHtml(rssiStr)}</div>
            </div>
            ${meta.badge ? `<span class="mac-puffco-badge">${escapeHtml(meta.badge)}</span>` : '<span class="card-meta">Connect →</span>'}
          </button>
        `;
      })
      .join('');

    listEl.scrollTop = prevScrollTop;
  };

  const stopNativeScan = () => {
    scanningNative = false;
    if (nativeBle) {
      nativeBle.stopScan().catch(() => {});
    }
  };

  const cancelDesktopScan = () => {
    deviceMap.clear();
    stopNativeScan();
    closeModal('modal-mac-scanner');
    if (desk?.cancelScan) desk.cancelScan();
  };

  $('btn-mac-scan-close')?.addEventListener('click', cancelDesktopScan);
  $('btn-mac-scan-cancel')?.addEventListener('click', cancelDesktopScan);
  $('btn-open-bt-settings')?.addEventListener('click', () => {
    if (nativeBle?.openBluetoothSettings) nativeBle.openBluetoothSettings();
    else if (desk?.openBluetoothSettings) desk.openBluetoothSettings();
  });
  $('modal-mac-scanner')?.addEventListener('click', (e) => {
    if (e.target.id === 'modal-mac-scanner') cancelDesktopScan();
  });
  $('mac-scan-search')?.addEventListener('input', renderMacScannerList);
  $('toggle-hide-unnamed')?.addEventListener('change', renderMacScannerList);

  $('mac-device-list')?.addEventListener('click', (e) => {
    const row = e.target.closest('[data-mac-ble-id]');
    if (!row) return;
    const id = row.dataset.macBleId;
    const name = row.dataset.macBleName || '';
    if (nativeBle && scanningNative) {
      stopNativeScan();
      closeModal('modal-mac-scanner');
      connectNativeDevice(id, name);
      return;
    }
    closeModal('modal-mac-scanner');
    desk?.selectDevice(id);
  });

  if (nativeBle) {
    nativeBle.onEvent((ev) => {
      if (!ev) return;
      if (ev.type === 'state') {
        setBtStateUi(ev.state);
      } else if (ev.type === 'device' && scanningNative && ev.device?.deviceId) {
        const prev = deviceMap.get(ev.device.deviceId);
        const merged = {
          ...(prev || {}),
          ...ev.device,
          deviceName: ev.device.deviceName || prev?.deviceName || '',
          isPuffcoAdv: Boolean(ev.device.isPuffcoAdv || prev?.isPuffcoAdv),
          alreadyConnected: Boolean(ev.device.alreadyConnected || prev?.alreadyConnected),
        };
        deviceMap.set(ev.device.deviceId, merged);
        renderMacScannerList();
      }
    });

    window.__lunarOpenNativeScanner = async () => {
      deviceMap.clear();
      scanningNative = true;
      closeModal('modal-connect');
      openModal('modal-mac-scanner');
      const searchEl = $('mac-scan-search');
      if (searchEl) searchEl.value = '';
      $('mac-scan-status').textContent = 'Scanning via Native CoreBluetooth… Hold Peak button ~6s until BLUE.';
      renderMacScannerList();

      try {
        const res = await nativeBle.startScan();
        if (res?.state) setBtStateUi(res.state);
      } catch (err) {
        $('mac-scan-status').textContent = `Bluetooth error: ${err.message}`;
        appendLog({ time: new Date(), level: 'error', msg: `Native CoreBluetooth scan error: ${err.message}` });
      }
    };
  }

  if (desk?.onDeviceList) {
    desk.onDeviceList((devices) => {
      const scannerModal = $('modal-mac-scanner');
      const wasOpen = scannerModal?.classList.contains('open');
      closeModal('modal-connect');
      openModal('modal-mac-scanner');
      if (!wasOpen) {
        const searchEl = $('mac-scan-search');
        if (searchEl) searchEl.value = '';
      }
      deviceMap.clear();
      for (const d of (devices || [])) {
        if (d?.deviceId) deviceMap.set(d.deviceId, d);
      }
      renderMacScannerList();
    });
  }

  if (desk?.onMenuAction) {
    desk.onMenuAction((action) => {
      if (action === 'open-connect') openModal('modal-connect');
      else if (action === 'open-account') {
        renderAccountAndStoreModal();
        cloudClient.fetchStoreCatalog().catch(() => {});
        openModal('modal-account');
      }
      else if (action === 'toggle-heat') $('btn-heat-toggle')?.click();
      else if (action === 'demo-peak') connectSimulator('peakpro');
      else if (action === 'disconnect') disconnectCurrent();
    });
  }
}

// ---------- Boot ----------

function init() {
  enforceRoleEntitlements();
  soundEngine.setEnabled(prefs.chime);
  soundEngine.setPack(prefs.chimePack || 'lunar');

  const chimeSelect = $('select-chime-pack');
  if (chimeSelect) {
    chimeSelect.innerHTML = CHIME_PACKS.map(
      (p) => `<option value="${p.id}">${escapeHtml(p.label)}</option>`
    ).join('');
    chimeSelect.value = prefs.chimePack || 'lunar';
  }

  applyTheme(prefs.theme, { keepCustomColors: Boolean(prefs.customTheme || prefs.specialFxId) });

  if ($('forge-accent')) $('forge-accent').value = getCurrentAccentHex();
  if ($('forge-bg')) $('forge-bg').value = getCurrentBgHex();
  if ($('forge-surface')) $('forge-surface').value = prefs.customTheme?.surface || '#13161e';

  const customBleInput = $('input-custom-ble-name');
  if (customBleInput && prefs.customName) {
    customBleInput.value = prefs.customName;
  }
  renderMoodControls();
  renderSavedMoods();
  renderAchievementsAndUnlocks();
  renderTemplatesList();
  renderVaultList();
  renderPackPreview();
  renderMaintenanceAndHistory();
  renderOverlayStudio();
  renderFlexCard();
  renderAccountAndStoreModal();
  bindEvents();
  setupDesktopIntegration();
  renderAll();
  cloudClient.init();

  if (getPendingHandoffIdFromUrl()) {
    openModal('modal-app-handoff');
  }

  if (!PuffcoBleDriver.isSupported()) {
    $('banner-desc-text').innerHTML =
      '<strong>Bluetooth unavailable in this browser.</strong> On iPhone/iPad, install the native <strong>LunarPeak .ipa</strong> or open in <strong>Path Browser</strong> / <strong>Bluefy</strong>.';
  }

  appendLog({
    time: new Date(),
    level: 'info',
    msg: window.lunarDesktop?.isElectron
      ? 'LunarPeak v2.4.0 macOS Desktop ready (CoreBluetooth + Cloud Accounts active).'
      : window.lunarNativeBle?.platform === 'ios'
        ? 'LunarPeak v2.4.0 iOS Native ready (CoreBluetooth + Cloud Accounts active).'
        : PuffcoBleDriver.isSupported()
          ? 'LunarPeak v2.4.0 ready. Tap Connect or Try Live Simulator.'
          : 'Web Bluetooth unavailable in this browser — use native iOS/macOS app, Path Browser / Bluefy, or Live Simulator.',
  });

  // Inside native macOS (.dmg) and iOS (.ipa) shells, assets are local — unregister any old ServiceWorker caches!
  if (isNativeAppShell()) {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistrations().then((regs) => {
        for (const r of regs) r.unregister().catch(() => {});
      }).catch(() => {});
    }
    if ('caches' in window) {
      caches.keys().then((keys) => {
        for (const k of keys) caches.delete(k).catch(() => {});
      }).catch(() => {});
    }
  } else if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  // Optional ?demo query param for instant testing
  const params = new URLSearchParams(location.search);
  if (params.has('demo')) {
    connectSimulator(params.get('demo') === 'proxy' ? 'proxy' : 'peakpro');
  }
}

init();
