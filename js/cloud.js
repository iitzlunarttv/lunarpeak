// LunarPeak Cloud Accounts, One-Time Developer Key Client & Lunar Pass Store Engine
// Uses bundled Firebase Web SDK (js/vendor/firebase-sdk.js) with Google Sign-In,
// scoped onAuthStateChanged Firestore listeners, and structured FirestoreErrorInfo diagnostics.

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

// When running on GitHub Pages or inside the iOS .ipa / macOS .dmg loopback shell,
// point API calls to the deployed Cloud Run service URL (updated once live).
const CONFIGURED_CLOUD_ORIGIN = 'https://lunarpeak-542169467729.us-west2.run.app';

export function resolveApiBase() {
  const isNativeLoopback = Boolean(window.lunarDesktop?.isElectron || window.lunarNativeBle);
  const isGithubPages = /\.github\.io$/i.test(window.location.hostname);
  if (isNativeLoopback || isGithubPages) {
    return CONFIGURED_CLOUD_ORIGIN;
  }
  return '';
}

export function isEmbeddedOrNativeWebview() {
  if (window.lunarDesktop?.isElectron || window.lunarNativeBle) return true;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function getStandaloneSignInUrl() {
  const isNativeLoopback = Boolean(window.lunarDesktop?.isElectron || window.lunarNativeBle);
  const isGithubPages = /\.github\.io$/i.test(window.location.hostname);
  if (isNativeLoopback || isGithubPages) return CONFIGURED_CLOUD_ORIGIN;
  const u = new URL(window.location.href);
  if (u.hostname === '127.0.0.1') u.hostname = 'localhost';
  return u.toString();
}

// Normalize 127.0.0.1 -> localhost in standard desktop browsers so Firebase Auth popups succeed
export function enforceLocalhostRedirectGuard() {
  const isNativeLoopback = Boolean(window.lunarDesktop?.isElectron || window.lunarNativeBle);
  if (!isNativeLoopback && window.location.hostname === '127.0.0.1') {
    const standaloneUrl = new URL(window.location.href);
    standaloneUrl.hostname = 'localhost';
    window.location.replace(standaloneUrl.toString());
    return true;
  }
  return false;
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
  constructor({ onUpdate, onOneTimeDevKey, onAuthFallbackNeeded, onCloudProfileLoaded }) {
    this.onUpdate = onUpdate || (() => {});
    this.onOneTimeDevKey = onOneTimeDevKey || (() => {});
    this.onAuthFallbackNeeded = onAuthFallbackNeeded || (() => {});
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

      // Connectivity & entitlement bootstrap on backend (mints one-time Developer Key once for owner!)
      if (this._bootstrappedUid !== user.uid) {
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

  async signInWithGoogle() {
    if (enforceLocalhostRedirectGuard()) return null;

    if (window.lunarDesktop?.isElectron || window.lunarNativeBle) {
      this.onAuthFallbackNeeded(getStandaloneSignInUrl(), 'native-shell');
      throw new Error('Open LunarPeak in Browser to sign in with Google, or paste your Developer Key below.');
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

    // Portable verification for native iOS .ipa / macOS .dmg shells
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
        returnOrigin: window.location.origin,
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
