// LunarPeak Cloud Accounts, One-Time Developer Key Client & Lunar Pass Store Engine
// Uses bundled Firebase Web SDK (js/vendor/firebase-sdk.js) with Google Sign-In,
// native macOS/iOS OAuth credential handoff (signInWithCredential), scoped onAuthStateChanged
// Firestore listeners, and structured FirestoreErrorInfo diagnostics.

import {
  GoogleAuthProvider,
  collection,
  doc,
  getApps,
  getAuth,
  getDocFromServer,
  getFirestore,
  initializeApp,
  onAuthStateChanged,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  signInWithCredential,
  signInWithPopup,
  signOut,
  where,
} from './vendor/firebase-sdk.js';

export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyC1C-BPSJdbB61jgTz7K-xjoSzzCpHKwTU',
  appId: '1:542169467729:web:bf0d4d9325df23c03ae170',
  authDomain: 'amplified-tranquility-ztpdm.firebaseapp.com',
  messagingSenderId: '542169467729',
  projectId: 'amplified-tranquility-ztpdm',
  projectNumber: '542169467729',
  storageBucket: 'amplified-tranquility-ztpdm.firebasestorage.app',
  version: '2',
  firestoreDatabaseId: 'lunarpeak-db',
};

// Live deployed Cloud Run custom URL for native macOS .dmg, iOS .ipa, and GitHub Pages clients
export const CONFIGURED_CLOUD_ORIGIN = 'https://lunarpeak-studio.cloud.run';

export function isNativeAppShell() {
  return Boolean(window.lunarDesktop?.isElectron || window.lunarNativeBle);
}

export function isGithubPagesHost() {
  return /\.github\.io$/i.test(window.location.hostname);
}

export function isNativeOrCrossOriginHandoffNeeded() {
  return isNativeAppShell() || isGithubPagesHost();
}

export function resolveApiBase() {
  if (isNativeOrCrossOriginHandoffNeeded()) {
    return CONFIGURED_CLOUD_ORIGIN;
  }
  return '';
}

export function isEmbeddedOrNativeWebview() {
  if (isNativeAppShell()) return true;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function getStandaloneSignInUrl() {
  if (isNativeOrCrossOriginHandoffNeeded()) return CONFIGURED_CLOUD_ORIGIN;
  const u = new URL(window.location.href);
  if (u.hostname === '127.0.0.1') u.hostname = 'localhost';
  return u.toString();
}

export function getPendingHandoffIdFromUrl() {
  const raw = new URLSearchParams(window.location.search).get('app_handoff') || '';
  const clean = raw.trim().toLowerCase();
  return /^[a-f0-9]{24,64}$/.test(clean) ? clean : '';
}

export function openExternalOrAuthUrl(url) {
  if (typeof window.lunarNativeBle?.openAuthUrl === 'function') {
    window.lunarNativeBle.openAuthUrl(url);
    return null;
  }
  if (typeof window.lunarDesktop?.openExternal === 'function') {
    window.lunarDesktop.openExternal(url);
    return null;
  }
  return window.open(url, 'lunarpeak_auth', 'width=500,height=660,noopener=no');
}

// Normalize 127.0.0.1 -> localhost in standard desktop browsers so Firebase Auth popups succeed
export function enforceLocalhostRedirectGuard() {
  if (!isNativeAppShell() && window.location.hostname === '127.0.0.1') {
    const standaloneUrl = new URL(window.location.href);
    standaloneUrl.hostname = 'localhost';
    window.location.replace(standaloneUrl.toString());
    return true;
  }
  return false;
}

function randomHexBytes(byteCount) {
  const buf = new Uint8Array(byteCount);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(str) {
  const bytes = new TextEncoder().encode(str);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export const OperationType = Object.freeze({
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
});

const app = getApps().length ? getApps()[0] : initializeApp(FIREBASE_CONFIG);
export const auth = getAuth(app);
export const db = getFirestore(app, FIREBASE_CONFIG.firestoreDatabaseId);

export function handleFirestoreError(error, operationType, path) {
  const u = auth.currentUser;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u?.uid || null,
      email: u?.email || null,
      emailVerified: u?.emailVerified ?? null,
      isAnonymous: u?.isAnonymous ?? null,
      tenantId: u?.tenantId || null,
      providerInfo:
        u?.providerData?.map((p) => ({
          providerId: p.providerId || null,
          email: p.email || null,
        })) || [],
    },
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function apiFetch(pathname, { method = 'GET', body = null, authRequired = false } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (authRequired || auth.currentUser) {
    if (!auth.currentUser && authRequired) {
      throw new Error('Sign in with Google first.');
    }
    if (auth.currentUser) {
      const token = await auth.currentUser.getIdToken();
      headers.Authorization = `Bearer ${token}`;
    }
  }
  const url = `${resolveApiBase()}${pathname}`;
  const res = await fetch(url, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export class LunarCloudClient {
  constructor({ onUpdate, onOneTimeDevKey, onAuthFallbackNeeded, onHandoffStatus, onCloudProfileLoaded }) {
    this.onUpdate = onUpdate || (() => {});
    this.onOneTimeDevKey = onOneTimeDevKey || (() => {});
    this.onAuthFallbackNeeded = onAuthFallbackNeeded || (() => {});
    this.onHandoffStatus = onHandoffStatus || (() => {});
    this.onCloudProfileLoaded = onCloudProfileLoaded || (() => {});

    this.user = null;
    this.entitlements = {
      tier: 'free',
      isAdmin: false,
      devKeyIssued: false,
      devKeyHint: '',
      devUnlocked: false,
      purchasedPlans: [],
    };
    this.cloudProfile = null;
    this.storePlans = [];
    this.orders = [];
    this.stripeConfigured = false;
    this._unsubs = [];
    this._bootstrappedUid = null;
    this._activeHandoffCancel = null;
  }

  init() {
    this.fetchStoreCatalog().catch(() => {});

    onAuthStateChanged(auth, async (user) => {
      this._cleanupListeners();
      this.user = user || null;

      if (!user) {
        this._bootstrappedUid = null;
        this.cloudProfile = null;
        this.orders = [];
        this.entitlements = {
          tier: 'free',
          isAdmin: false,
          devKeyIssued: false,
          devKeyHint: '',
          devUnlocked: false,
          purchasedPlans: [],
        };
        this.onUpdate(this.getState());
        return;
      }

      // Skip consuming one-time Developer Key inside a temporary ?app_handoff= browser tab
      // so the key is minted and revealed directly inside the native macOS/iOS app upon handoff!
      const isTemporaryHandoffTab = Boolean(getPendingHandoffIdFromUrl());

      if (!isTemporaryHandoffTab && this._bootstrappedUid !== user.uid) {
        this._bootstrappedUid = user.uid;
        try {
          const boot = await apiFetch('/api/account/bootstrap', {
            method: 'POST',
            body: {},
            authRequired: true,
          });
          if (boot.entitlements) {
            this.entitlements = { ...this.entitlements, ...boot.entitlements };
          }
          if (boot.oneTimeDeveloperKey) {
            this.onOneTimeDevKey(boot.oneTimeDeveloperKey, this.entitlements);
          }
        } catch (err) {
          console.warn('Account bootstrap warning:', err.message);
        }

        // Verify Firestore connectivity on authenticated user document
        getDocFromServer(doc(db, 'userProfiles', user.uid)).catch((err) => {
          if (String(err?.message || '').toLowerCase().includes('the client is offline')) {
            console.warn('Firestore client is offline — verify Firestore database configuration.');
          }
        });
      }

      // 1. Scoped realtime listener on userEntitlements/{uid}
      this._unsubs.push(
        onSnapshot(
          doc(db, 'userEntitlements', user.uid),
          (snap) => {
            if (snap.exists()) {
              this.entitlements = { ...this.entitlements, ...snap.data() };
              this.onUpdate(this.getState());
            }
          },
          (err) => handleFirestoreError(err, OperationType.GET, `userEntitlements/${user.uid}`)
        )
      );

      // 2. Scoped realtime listener on userProfiles/{uid}
      this._unsubs.push(
        onSnapshot(
          doc(db, 'userProfiles', user.uid),
          (snap) => {
            if (snap.exists()) {
              this.cloudProfile = snap.data();
              this.onCloudProfileLoaded(this.cloudProfile);
              this.onUpdate(this.getState());
            }
          },
          (err) => handleFirestoreError(err, OperationType.GET, `userProfiles/${user.uid}`)
        )
      );

      // 3. Scoped realtime listener on storePlans
      this._unsubs.push(
        onSnapshot(
          collection(db, 'storePlans'),
          (snap) => {
            const list = snap.docs
              .map((d) => d.data())
              .filter((p) => p && p.active !== false)
              .sort((a, b) => Number(a.tierRank || 0) - Number(b.tierRank || 0));
            if (list.length) {
              this.storePlans = list;
              this.onUpdate(this.getState());
            }
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'storePlans')
        )
      );

      // 4. Scoped realtime listener on orders where ownerId == user.uid
      this._unsubs.push(
        onSnapshot(
          query(collection(db, 'orders'), where('ownerId', '==', user.uid)),
          (snap) => {
            this.orders = snap.docs
              .map((d) => d.data())
              .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
            this.onUpdate(this.getState());
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'orders')
        )
      );

      this.onUpdate(this.getState());

      // Complete pending Stripe return if ?checkout=success&session_id=... is in URL
      const params = new URLSearchParams(window.location.search);
      if (params.get('checkout') === 'success' && params.get('session_id')) {
        const sid = params.get('session_id');
        window.history.replaceState({}, '', window.location.pathname);
        this.verifyStripeSession(sid).catch(() => {});
      }
    });
  }

  _cleanupListeners() {
    while (this._unsubs.length) {
      const u = this._unsubs.pop();
      try { u(); } catch {}
    }
  }

  getState() {
    return {
      user: this.user
        ? {
            uid: this.user.uid,
            email: this.user.email || '',
            displayName: this.user.displayName || 'Lunar Member',
            photoURL: this.user.photoURL || '',
          }
        : null,
      entitlements: this.entitlements,
      cloudProfile: this.cloudProfile,
      storePlans: this.storePlans,
      orders: this.orders,
      stripeConfigured: this.stripeConfigured,
    };
  }

  async fetchStoreCatalog() {
    const data = await apiFetch('/api/store/plans');
    if (Array.isArray(data.plans)) {
      this.storePlans = data.plans;
    }
    this.stripeConfigured = Boolean(data.stripeConfigured);
    this.onUpdate(this.getState());
    return data;
  }

  cancelPendingHandoff() {
    if (this._activeHandoffCancel) {
      this._activeHandoffCancel();
      this._activeHandoffCancel = null;
    }
    try {
      window.lunarNativeBle?.closeAuthSheet?.();
    } catch {}
    this.onHandoffStatus({ state: 'idle' });
  }

  async _signInViaOAuthHandoff() {
    this.cancelPendingHandoff();

    const handoffId = randomHexBytes(16);
    const secret = randomHexBytes(32);
    const secretSha256 = await sha256Hex(secret);

    await apiFetch('/api/auth/handoff/start', {
      method: 'POST',
      body: { handoffId, secretSha256 },
    });

    const handoffUrl = `${CONFIGURED_CLOUD_ORIGIN}/?app_handoff=${handoffId}`;
    if (window.lunarNativeBle?.platform === 'ios' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(handoffUrl).catch(() => {});
    }
    const popupWin = openExternalOrAuthUrl(handoffUrl);
    this.onHandoffStatus({ state: 'waiting', url: handoffUrl });

    return new Promise((resolve, reject) => {
      let cancelled = false;
      let timer = null;
      let pollingNow = false;
      const deadline = Date.now() + 5 * 60_000;

      const onResume = () => {
        if (!cancelled && document.visibilityState !== 'hidden') {
          if (timer) clearTimeout(timer);
          pollOnce();
        }
      };
      document.addEventListener('visibilitychange', onResume);
      window.addEventListener('focus', onResume);

      const cleanup = () => {
        cancelled = true;
        if (timer) clearTimeout(timer);
        document.removeEventListener('visibilitychange', onResume);
        window.removeEventListener('focus', onResume);
        if (this._activeHandoffCancel === cancelFn) {
          this._activeHandoffCancel = null;
        }
      };

      const cancelFn = () => {
        cleanup();
        this.onHandoffStatus({ state: 'idle' });
        const err = new Error('Sign-in cancelled');
        err.code = 'auth/popup-closed-by-user';
        reject(err);
      };

      this._activeHandoffCancel = cancelFn;

      const pollOnce = async () => {
        if (cancelled || pollingNow) return;
        if (Date.now() > deadline) {
          cleanup();
          this.onHandoffStatus({ state: 'idle' });
          reject(new Error('Sign-in timed out — tap Sign in with Google to try again.'));
          return;
        }

        pollingNow = true;
        try {
          const res = await apiFetch('/api/auth/handoff/poll', {
            method: 'POST',
            body: { handoffId, secret },
          });

          if (cancelled) return;

          if (res.status === 'completed') {
            cleanup();
            try { popupWin?.close?.(); } catch {}
            try { window.lunarNativeBle?.closeAuthSheet?.(); } catch {}
            try { window.lunarDesktop?.focusApp?.(); } catch {}

            const googleCred = GoogleAuthProvider.credential(
              res.googleIdToken || null,
              res.googleAccessToken || null
            );
            const userCred = await signInWithCredential(auth, googleCred);
            this.onHandoffStatus({ state: 'done' });
            resolve(userCred.user);
            return;
          }
        } catch (err) {
          if (cancelled) return;
          const msg = String(err?.message || '');
          if (msg.includes('expired') || msg.includes('not found') || msg.includes('Invalid handoff')) {
            cleanup();
            this.onHandoffStatus({ state: 'idle' });
            reject(err);
            return;
          }
        } finally {
          pollingNow = false;
        }

        if (!cancelled) {
          timer = setTimeout(pollOnce, 1400);
        }
      };

      timer = setTimeout(pollOnce, 1000);
    });
  }

  async completeBrowserHandoff(handoffId) {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const cred = await signInWithPopup(auth, provider);
    const oauthCred = GoogleAuthProvider.credentialFromResult(cred);

    await apiFetch('/api/auth/handoff/complete', {
      method: 'POST',
      authRequired: true,
      body: {
        handoffId,
        googleIdToken: oauthCred?.idToken || '',
        googleAccessToken: oauthCred?.accessToken || '',
      },
    });
    return cred.user;
  }

  async signInWithGoogle() {
    if (enforceLocalhostRedirectGuard()) return null;

    // Native macOS (.dmg), native iOS (.ipa), and GitHub Pages sign directly into Firebase Auth
    // via single-use Google OAuth credential handoff on https://lunarpeak-studio.cloud.run
    if (isNativeOrCrossOriginHandoffNeeded()) {
      return this._signInViaOAuthHandoff();
    }

    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      const cred = await signInWithPopup(auth, provider);
      return cred.user;
    } catch (err) {
      const code = String(err?.code || '');
      if (
        isEmbeddedOrNativeWebview() ||
        code === 'auth/popup-blocked' ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/unauthorized-domain'
      ) {
        this.onAuthFallbackNeeded(getStandaloneSignInUrl(), code || 'popup');
      }
      throw err;
    }
  }

  async ensureSignedIn() {
    if (auth.currentUser) return auth.currentUser;
    return this.signInWithGoogle();
  }

  async signOutUser() {
    this.cancelPendingHandoff();
    await signOut(auth);
  }

  async saveCloudProfile({ displayName, creatorHandle, theme, specialFxId, syncPayload }) {
    const user = await this.ensureSignedIn();
    if (!user) return null;

    const cleanTheme = String(theme || 'lunar').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32) || 'lunar';
    const cleanName = String(displayName || user.displayName || 'Lunar Member').trim().slice(0, 60) || 'Lunar Member';
    const docData = {
      ownerId: user.uid,
      displayName: cleanName,
      creatorHandle: String(creatorHandle || '').slice(0, 32),
      theme: cleanTheme,
      specialFxId: String(specialFxId || '').slice(0, 40),
      syncPayload: String(syncPayload || '{}').slice(0, 50000),
      createdAt: this.cloudProfile?.createdAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const path = `userProfiles/${user.uid}`;
    try {
      await setDoc(doc(db, 'userProfiles', user.uid), docData);
      return docData;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }

  async activateDeveloperKey(developerKey) {
    if (auth.currentUser) {
      const res = await apiFetch('/api/dev-key/activate', {
        method: 'POST',
        body: { developerKey },
        authRequired: true,
      });
      if (res.entitlements) {
        this.entitlements = { ...this.entitlements, ...res.entitlements };
        this.onUpdate(this.getState());
      }
      return res;
    }

    // Portable verification for native iOS .ipa / macOS .dmg shells even when offline from Google account
    const res = await apiFetch('/api/dev-key/verify-device', {
      method: 'POST',
      body: { developerKey },
      authRequired: false,
    });
    if (res.entitlements) {
      this.entitlements = { ...this.entitlements, ...res.entitlements };
      this.onUpdate(this.getState());
    }
    return res;
  }

  async checkoutPlan({ planId, promoCode = '', paymentMethod = 'card', cardholderName = '' }) {
    await this.ensureSignedIn();
    const res = await apiFetch('/api/payments/checkout', {
      method: 'POST',
      authRequired: true,
      body: {
        planId,
        promoCode,
        paymentMethod,
        cardholderName,
        returnOrigin: isNativeOrCrossOriginHandoffNeeded() ? CONFIGURED_CLOUD_ORIGIN : window.location.origin,
      },
    });
    if (res.entitlements) {
      this.entitlements = { ...this.entitlements, ...res.entitlements };
      this.onUpdate(this.getState());
    }
    return res;
  }

  async verifyStripeSession(sessionId) {
    const res = await apiFetch('/api/payments/verify-stripe', {
      method: 'POST',
      authRequired: true,
      body: { sessionId },
    });
    if (res.entitlements) {
      this.entitlements = { ...this.entitlements, ...res.entitlements };
      this.onUpdate(this.getState());
    }
    return res;
  }

  async fetchAdminOverview() {
    return apiFetch('/api/admin/overview', { authRequired: true });
  }

  async createAdminPromoCode({ code, planId, discountPct, maxUses }) {
    return apiFetch('/api/admin/promo-codes', {
      method: 'POST',
      authRequired: true,
      body: { code, planId, discountPct, maxUses },
    });
  }
}
