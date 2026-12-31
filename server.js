// LunarPeak Cloud Backend (Express + Firebase Admin + Firestore Enterprise)
// Handles Google Sign-In token verification, atomic one-time Developer Key generation,
// synced entitlements, Lunar Pass Store checkout (Stripe + Instant Checkout + Promo Codes),
// and OBS telemetry streaming.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const { initializeApp, getApps } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');

const ROOT_DIR = __dirname;
const firebaseConfig = JSON.parse(
  fs.readFileSync(path.join(ROOT_DIR, 'firebase-applet-config.json'), 'utf8')
);

const adminApp = getApps().length
  ? getApps()[0]
  : initializeApp({ projectId: firebaseConfig.projectId });

const adminAuth = getAuth(adminApp);
const db = getFirestore(adminApp, firebaseConfig.firestoreDatabaseId);

// Only the owner account receives the one-time randomly generated Developer Key on login.
const OWNER_EMAIL = String(
  process.env.LUNARPEAK_OWNER_EMAIL || 'iitzlunarttv@gmail.com'
).trim().toLowerCase();

const TIER_RANKS = {
  free: 0,
  pro: 1,
  creator: 2,
  founders: 3,
};

const DEFAULT_STORE_PLANS = [
  {
    planId: 'pro',
    name: 'Lunar Pro Pass',
    badge: '★ PRO',
    priceCents: 499,
    currency: 'USD',
    tagline: 'Unlock all 6 Mythic Animated FX Colors & Cloud Vault Sync.',
    features: [
      'All 6 Mythic Animated FX Colors & Live LED Cycling',
      'Cross-device Cloud Profile & Vault Sync',
      '★ PRO Account & Flex Card Badge',
    ],
    tierRank: 1,
    active: true,
  },
  {
    planId: 'creator',
    name: 'Creator Studio Pass',
    badge: '★ CREATOR',
    priceCents: 999,
    currency: 'USD',
    tagline: 'Full streamer & creator suite with OBS HUD and Creator Gold.',
    features: [
      'Everything in Lunar Pro Pass',
      'Creator Gold Theme & Header Crown Badge',
      'Live Transparent OBS Stream Overlay HUD',
      'Retina PNG Flex Card & Creator Pack Sharing',
    ],
    tierRank: 2,
    active: true,
  },
  {
    planId: 'founders',
    name: 'Founders Lifetime Edition',
    badge: '👑 FOUNDER',
    priceCents: 1999,
    currency: 'USD',
    tagline: 'Every prestige theme, all 30 trophy colors, and lifetime drops.',
    features: [
      'Everything in Pro & Creator Studio Passes',
      'Instant Access to All 30 Trophy Colors & Prestige Editions',
      'Void Gold & Cosmic Prism Founders Themes',
      'Lifetime Access to All Future LunarPeak Drops',
    ],
    tierRank: 3,
    active: true,
  },
];

let catalogSeeded = false;
async function ensureStoreCatalogSeeded() {
  if (catalogSeeded) return;
  const col = db.collection('storePlans');
  const snap = await col.limit(1).get();
  if (snap.empty) {
    const batch = db.batch();
    for (const plan of DEFAULT_STORE_PLANS) {
      batch.set(col.doc(plan.planId), plan);
    }
    await batch.commit();
  }
  catalogSeeded = true;
}

function normalizeDevKey(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function generateRandomDevKey() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(16);
  let chars = '';
  for (let i = 0; i < 16; i++) {
    chars += alphabet[bytes[i] % alphabet.length];
  }
  const g1 = chars.slice(0, 4);
  const g2 = chars.slice(4, 8);
  const g3 = chars.slice(8, 12);
  const g4 = chars.slice(12, 16);
  return `LPK-DEV-${g1}-${g2}-${g3}-${g4}`;
}

function hashDevKey(normalizedKey, salt) {
  return crypto
    .createHash('sha256')
    .update(`${salt}:${normalizedKey}`)
    .digest('hex');
}

function computeLookupTag(normalizedKey) {
  return crypto
    .createHash('sha256')
    .update(`lunarpeak-devkey-lookup:${normalizedKey}`)
    .digest('hex')
    .slice(0, 32);
}

function pickHigherTier(tierA, tierB) {
  const rankA = TIER_RANKS[tierA] ?? 0;
  const rankB = TIER_RANKS[tierB] ?? 0;
  return rankB > rankA ? tierB : (tierA || 'free');
}

const app = express();
app.use(express.json({ limit: '256kb' }));

// Allow cross-origin API calls from GitHub Pages, iOS .ipa, and macOS .dmg clients
app.use('/api', (req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

async function requireAuth(req, res, next) {
  const header = String(req.headers.authorization || '');
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    res.status(401).json({ error: 'Missing Authorization Bearer token' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(match[1]);
    req.user = decoded;
    next();
  } catch (err) {
    res.status(401).json({ error: 'Invalid or expired authentication token' });
  }
}

// ---------- Live OBS Stream Telemetry Endpoints ----------
const sseClients = new Set();
let latestTelemetry = {
  connected: false,
  deviceName: 'LunarPeak',
  chamberType: '3DXL',
  operatingState: 'Idle',
  tempText: '76°F',
  targetText: '505°F',
  tempPct: 0.15,
  timerText: '',
  profileName: 'Live Rosin',
  ledHex: '#d8b474',
  totalDabs: 0,
  battSoc: 0,
};

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    version: '2.4.0',
    stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
  });
});

// ---------- Native macOS / iOS / Cross-Origin Google OAuth Handoff ----------
function isValidHandoffId(raw) {
  return typeof raw === 'string' && /^[a-f0-9]{24,64}$/i.test(raw);
}

app.post('/api/auth/handoff/start', async (req, res) => {
  const handoffId = String(req.body?.handoffId || '').trim().toLowerCase();
  const secretSha256 = String(req.body?.secretSha256 || '').trim().toLowerCase();
  if (!isValidHandoffId(handoffId) || !/^[a-f0-9]{64}$/.test(secretSha256)) {
    res.status(400).json({ error: 'Invalid handoff parameters' });
    return;
  }

  try {
    const nowMs = Date.now();
    await db.collection('authHandoffs').doc(handoffId).set({
      handoffId,
      secretSha256,
      status: 'pending',
      googleIdToken: '',
      googleAccessToken: '',
      createdAtMs: nowMs,
      expiresAtMs: nowMs + 5 * 60_000,
    });
    res.json({ ok: true, handoffId });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to initialize app sign-in handoff' });
  }
});

app.post('/api/auth/handoff/complete', requireAuth, async (req, res) => {
  const handoffId = String(req.body?.handoffId || '').trim().toLowerCase();
  const googleIdToken = String(req.body?.googleIdToken || '').trim();
  const googleAccessToken = String(req.body?.googleAccessToken || '').trim();

  if (!isValidHandoffId(handoffId)) {
    res.status(400).json({ error: 'Invalid handoff ID' });
    return;
  }
  if (!googleIdToken && !googleAccessToken) {
    res.status(400).json({ error: 'Missing Google OAuth credential token' });
    return;
  }

  try {
    await db.runTransaction(async (tx) => {
      const ref = db.collection('authHandoffs').doc(handoffId);
      const snap = await tx.get(ref);
      if (!snap.exists) {
        throw new Error('Sign-in request expired or was already completed — tap Sign In inside the app again.');
      }
      const data = snap.data();
      if (Number(data.expiresAtMs || 0) < Date.now()) {
        tx.delete(ref);
        throw new Error('Sign-in request expired — tap Sign In inside the app again.');
      }
      if (data.status !== 'pending') {
        throw new Error('Sign-in request was already used.');
      }
      tx.set(ref, {
        ...data,
        status: 'completed',
        googleIdToken: googleIdToken.slice(0, 8192),
        googleAccessToken: googleAccessToken.slice(0, 4096),
        expiresAtMs: Date.now() + 2 * 60_000,
      });
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Could not complete sign-in handoff' });
  }
});

app.post('/api/auth/handoff/poll', async (req, res) => {
  const handoffId = String(req.body?.handoffId || '').trim().toLowerCase();
  const secret = String(req.body?.secret || '').trim();
  if (!isValidHandoffId(handoffId) || !/^[a-f0-9]{32,128}$/i.test(secret)) {
    res.status(400).json({ error: 'Invalid poll parameters' });
    return;
  }

  try {
    const computedHash = crypto.createHash('sha256').update(secret).digest('hex');
    const outcome = await db.runTransaction(async (tx) => {
      const ref = db.collection('authHandoffs').doc(handoffId);
      const snap = await tx.get(ref);
      if (!snap.exists) {
        return { httpStatus: 404, body: { error: 'Sign-in session not found or already used' } };
      }
      const data = snap.data();
      if (Number(data.expiresAtMs || 0) < Date.now()) {
        tx.delete(ref);
        return { httpStatus: 410, body: { error: 'Sign-in session expired — tap Sign In again' } };
      }

      const expectedBuf = Buffer.from(String(data.secretSha256 || ''), 'hex');
      const actualBuf = Buffer.from(computedHash, 'hex');
      if (expectedBuf.length !== actualBuf.length || !crypto.timingSafeEqual(expectedBuf, actualBuf)) {
        return { httpStatus: 403, body: { error: 'Invalid handoff secret' } };
      }

      if (data.status !== 'completed') {
        return { httpStatus: 200, body: { status: 'pending' } };
      }

      // Single-use consumption: delete immediately upon delivery to the native app
      tx.delete(ref);
      return {
        httpStatus: 200,
        body: {
          status: 'completed',
          googleIdToken: data.googleIdToken || '',
          googleAccessToken: data.googleAccessToken || '',
        },
      };
    });

    res.status(outcome.httpStatus).json(outcome.body);
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to poll sign-in handoff' });
  }
});

app.get('/api/telemetry', (_req, res) => {
  res.json(latestTelemetry);
});

app.post('/api/telemetry', (req, res) => {
  if (req.body && typeof req.body === 'object') {
    latestTelemetry = { ...latestTelemetry, ...req.body };
    const chunk = `data: ${JSON.stringify(latestTelemetry)}\n\n`;
    for (const client of sseClients) {
      try {
        client.write(chunk);
      } catch {
        sseClients.delete(client);
      }
    }
  }
  res.json({ ok: true });
});

app.get('/api/stream', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });
  res.write(`data: ${JSON.stringify(latestTelemetry)}\n\n`);
  sseClients.add(res);
  req.on('close', () => sseClients.delete(res));
});

// ---------- Store Catalog ----------
app.get('/api/store/plans', async (_req, res) => {
  try {
    await ensureStoreCatalogSeeded();
    const snap = await db.collection('storePlans').get();
    const plans = snap.docs
      .map((d) => d.data())
      .filter((p) => p && p.active !== false)
      .sort((a, b) => Number(a.tierRank || 0) - Number(b.tierRank || 0));
    res.json({
      plans,
      stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to load store plans' });
  }
});

// ---------- Account Bootstrap & Atomic One-Time Developer Key ----------
app.post('/api/account/bootstrap', requireAuth, async (req, res) => {
  const uid = req.user.uid;
  const email = String(req.user.email || '').trim().toLowerCase();
  const isOwner = Boolean(email && email === OWNER_EMAIL);

  try {
    await ensureStoreCatalogSeeded();

    const result = await db.runTransaction(async (tx) => {
      const entRef = db.collection('userEntitlements').doc(uid);
      const keyRef = db.collection('developerKeys').doc(uid);

      const [entSnap, keySnap] = await Promise.all([tx.get(entRef), tx.get(keyRef)]);
      const nowIso = new Date().toISOString();
      const prev = entSnap.exists ? entSnap.data() : {};

      let oneTimeDeveloperKey = null;
      let devKeyIssued = Boolean(prev.devKeyIssued || keySnap.exists);
      let devKeyIssuedAt = String(prev.devKeyIssuedAt || (keySnap.exists ? keySnap.data().issuedAt : '') || '');
      let devKeyHint = String(prev.devKeyHint || (keySnap.exists ? keySnap.data().keyHint : '') || '');

      // Strictly one-time random Developer Key generation for the owner on first login
      if (isOwner && !keySnap.exists) {
        const rawKey = generateRandomDevKey();
        const normalized = normalizeDevKey(rawKey);
        const salt = crypto.randomBytes(16).toString('hex');
        const keySha256 = hashDevKey(normalized, salt);
        const lookupTag = computeLookupTag(normalized);
        const last4 = normalized.slice(-4);
        devKeyHint = `LPK-DEV-••••-••••-${last4}`;
        devKeyIssued = true;
        devKeyIssuedAt = nowIso;
        oneTimeDeveloperKey = rawKey;

        tx.set(keyRef, {
          ownerId: uid,
          email,
          keySalt: salt,
          keySha256,
          lookupTag,
          keyHint: devKeyHint,
          issuedAt: nowIso,
          activated: false,
        });
      }

      const entitlements = {
        ownerId: uid,
        email,
        tier: isOwner ? 'founders' : String(prev.tier || 'free'),
        isAdmin: Boolean(isOwner || prev.isAdmin),
        devKeyIssued,
        devKeyIssuedAt,
        devKeyHint,
        devUnlocked: Boolean(prev.devUnlocked),
        devUnlockedAt: String(prev.devUnlockedAt || ''),
        purchasedPlans: Array.isArray(prev.purchasedPlans)
          ? prev.purchasedPlans
          : isOwner
            ? ['pro', 'creator', 'founders']
            : [],
        updatedAt: nowIso,
      };

      tx.set(entRef, entitlements);
      return { entitlements, oneTimeDeveloperKey };
    });

    res.json({
      entitlements: result.entitlements,
      oneTimeDeveloperKey: result.oneTimeDeveloperKey,
      newlyGeneratedKey: Boolean(result.oneTimeDeveloperKey),
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Account bootstrap failed' });
  }
});

// ---------- Activate Developer Key (Authenticated Account) ----------
app.post('/api/dev-key/activate', requireAuth, async (req, res) => {
  const uid = req.user.uid;
  const email = String(req.user.email || '').trim().toLowerCase();
  const normalizedInput = normalizeDevKey(req.body?.developerKey || '');

  if (normalizedInput.length < 16) {
    res.status(400).json({ error: 'Enter your full LPK-DEV Developer Key.' });
    return;
  }

  try {
    const lookupTag = computeLookupTag(normalizedInput);
    let keyDoc = await db.collection('developerKeys').doc(uid).get();

    // Allow owner key verification across linked sessions if lookupTag matches
    if (!keyDoc.exists) {
      const qSnap = await db
        .collection('developerKeys')
        .where('lookupTag', '==', lookupTag)
        .limit(1)
        .get();
      if (!qSnap.empty) keyDoc = qSnap.docs[0];
    }

    if (!keyDoc.exists) {
      res.status(403).json({ error: 'Invalid Developer Key.' });
      return;
    }

    const vault = keyDoc.data();
    const candidateHash = hashDevKey(normalizedInput, vault.keySalt);
    const expectedBuf = Buffer.from(String(vault.keySha256 || ''), 'hex');
    const candidateBuf = Buffer.from(candidateHash, 'hex');

    if (
      expectedBuf.length !== candidateBuf.length ||
      !crypto.timingSafeEqual(expectedBuf, candidateBuf)
    ) {
      res.status(403).json({ error: 'Invalid Developer Key.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const entRef = db.collection('userEntitlements').doc(uid);

    const entitlements = await db.runTransaction(async (tx) => {
      const entSnap = await tx.get(entRef);
      const prev = entSnap.exists ? entSnap.data() : {};
      const next = {
        ownerId: uid,
        email: email || String(prev.email || ''),
        tier: 'founders',
        isAdmin: true,
        devKeyIssued: Boolean(prev.devKeyIssued || keyDoc.id === uid),
        devKeyIssuedAt: String(prev.devKeyIssuedAt || vault.issuedAt || ''),
        devKeyHint: String(prev.devKeyHint || vault.keyHint || ''),
        devUnlocked: true,
        devUnlockedAt: nowIso,
        purchasedPlans: Array.from(new Set([...(prev.purchasedPlans || []), 'pro', 'creator', 'founders'])),
        updatedAt: nowIso,
      };
      tx.set(entRef, next);
      tx.update(keyDoc.ref, { activated: true });
      return next;
    });

    res.json({ ok: true, entitlements });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Developer Key verification failed' });
  }
});

// ---------- Portable Developer Key Verification (for native iOS .ipa & macOS .dmg) ----------
const keyAttemptTimestamps = [];
app.post('/api/dev-key/verify-device', async (req, res) => {
  const now = Date.now();
  while (keyAttemptTimestamps.length && now - keyAttemptTimestamps[0] > 60000) {
    keyAttemptTimestamps.shift();
  }
  if (keyAttemptTimestamps.length >= 15) {
    res.status(429).json({ error: 'Too many key attempts. Wait a minute and try again.' });
    return;
  }
  keyAttemptTimestamps.push(now);

  const normalizedInput = normalizeDevKey(req.body?.developerKey || '');
  if (normalizedInput.length < 16) {
    res.status(400).json({ error: 'Enter your full LPK-DEV Developer Key.' });
    return;
  }

  try {
    const lookupTag = computeLookupTag(normalizedInput);
    const qSnap = await db
      .collection('developerKeys')
      .where('lookupTag', '==', lookupTag)
      .limit(1)
      .get();

    if (qSnap.empty) {
      res.status(403).json({ error: 'Invalid Developer Key.' });
      return;
    }

    const docSnap = qSnap.docs[0];
    const vault = docSnap.data();
    const candidateHash = hashDevKey(normalizedInput, vault.keySalt);
    const expectedBuf = Buffer.from(String(vault.keySha256 || ''), 'hex');
    const candidateBuf = Buffer.from(candidateHash, 'hex');

    if (
      expectedBuf.length !== candidateBuf.length ||
      !crypto.timingSafeEqual(expectedBuf, candidateBuf)
    ) {
      res.status(403).json({ error: 'Invalid Developer Key.' });
      return;
    }

    await docSnap.ref.update({ activated: true });
    res.json({
      ok: true,
      keyHint: vault.keyHint,
      entitlements: {
        tier: 'founders',
        isAdmin: true,
        devUnlocked: true,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Verification error' });
  }
});

// ---------- Payment System: Checkout (Stripe Hosted + Instant Checkout + Promo Codes) ----------
app.post('/api/payments/checkout', requireAuth, async (req, res) => {
  const uid = req.user.uid;
  const email = String(req.user.email || '').trim().toLowerCase();
  const planId = String(req.body?.planId || '').trim().toLowerCase();
  const promoCodeRaw = String(req.body?.promoCode || '').trim().toUpperCase();
  const returnOrigin = String(req.body?.returnOrigin || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');

  if (!planId) {
    res.status(400).json({ error: 'Missing planId' });
    return;
  }

  try {
    await ensureStoreCatalogSeeded();
    const planSnap = await db.collection('storePlans').doc(planId).get();
    if (!planSnap.exists) {
      res.status(404).json({ error: 'Selected pass does not exist.' });
      return;
    }
    const plan = planSnap.data();
    let finalAmountCents = Number(plan.priceCents || 0);
    let appliedPromo = null;

    if (promoCodeRaw) {
      const promoRef = db.collection('promoCodes').doc(promoCodeRaw);
      const promoSnap = await promoRef.get();
      if (!promoSnap.exists) {
        res.status(400).json({ error: `Promo code "${promoCodeRaw}" was not found.` });
        return;
      }
      const promo = promoSnap.data();
      if (Number(promo.usedCount || 0) >= Number(promo.maxUses || 1)) {
        res.status(400).json({ error: `Promo code "${promoCodeRaw}" has reached its usage limit.` });
        return;
      }
      if (promo.planId !== 'all' && promo.planId !== planId) {
        res.status(400).json({ error: `Promo code "${promoCodeRaw}" applies to ${promo.planId.toUpperCase()} pass.` });
        return;
      }
      const pct = Math.max(0, Math.min(100, Number(promo.discountPct || 100)));
      finalAmountCents = Math.max(0, Math.round(finalAmountCents * (1 - pct / 100)));
      appliedPromo = promoCodeRaw;
    }

    const nowIso = new Date().toISOString();
    const orderId = `ord_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const receiptNumber = `LPK-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    // Live Stripe Checkout Session when STRIPE_SECRET_KEY is configured and amount > 0
    if (process.env.STRIPE_SECRET_KEY && finalAmountCents > 0) {
      const form = new URLSearchParams();
      form.set('mode', 'payment');
      form.set('client_reference_id', uid);
      if (email) form.set('customer_email', email);
      form.set('success_url', `${returnOrigin}/?checkout=success&session_id={CHECKOUT_SESSION_ID}`);
      form.set('cancel_url', `${returnOrigin}/?checkout=cancelled`);
      form.set('line_items[0][price_data][currency]', String(plan.currency || 'USD').toLowerCase());
      form.set('line_items[0][price_data][unit_amount]', String(finalAmountCents));
      form.set('line_items[0][price_data][product_data][name]', plan.name);
      form.set('line_items[0][price_data][product_data][description]', plan.tagline || '');
      form.set('line_items[0][quantity]', '1');
      form.set('metadata[orderId]', orderId);
      form.set('metadata[planId]', planId);
      form.set('metadata[uid]', uid);
      if (appliedPromo) form.set('metadata[promoCode]', appliedPromo);

      const stripeRes = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
      });
      const stripeData = await stripeRes.json();
      if (!stripeRes.ok || !stripeData.url) {
        res.status(502).json({ error: stripeData?.error?.message || 'Stripe checkout initialization failed' });
        return;
      }

      await db.collection('orders').doc(orderId).set({
        orderId,
        ownerId: uid,
        email,
        planId,
        planName: plan.name,
        amountCents: finalAmountCents,
        currency: plan.currency || 'USD',
        status: 'pending',
        paymentMode: 'stripe',
        receiptNumber,
        createdAt: nowIso,
      });

      res.json({
        mode: 'stripe_redirect',
        checkoutUrl: stripeData.url,
        orderId,
      });
      return;
    }

    // Instant Checkout / 100%-Off Promo Redemption Transaction
    const paymentMode = appliedPromo && finalAmountCents === 0 ? 'promo_code' : 'instant_checkout';
    const txOut = await db.runTransaction(async (tx) => {
      const entRef = db.collection('userEntitlements').doc(uid);
      const orderRef = db.collection('orders').doc(orderId);
      const entSnap = await tx.get(entRef);

      if (appliedPromo) {
        const promoRef = db.collection('promoCodes').doc(appliedPromo);
        const pSnap = await tx.get(promoRef);
        if (pSnap.exists) {
          tx.update(promoRef, { usedCount: Number(pSnap.data().usedCount || 0) + 1 });
        }
      }

      const prev = entSnap.exists ? entSnap.data() : {};
      const purchasedPlans = Array.from(new Set([...(prev.purchasedPlans || []), planId]));
      const nextTier = pickHigherTier(prev.tier || 'free', planId);

      const nextEnt = {
        ownerId: uid,
        email: email || String(prev.email || ''),
        tier: nextTier,
        isAdmin: Boolean(prev.isAdmin || email === OWNER_EMAIL),
        devKeyIssued: Boolean(prev.devKeyIssued),
        devKeyIssuedAt: String(prev.devKeyIssuedAt || ''),
        devKeyHint: String(prev.devKeyHint || ''),
        devUnlocked: Boolean(prev.devUnlocked),
        devUnlockedAt: String(prev.devUnlockedAt || ''),
        purchasedPlans,
        updatedAt: nowIso,
      };

      const orderDoc = {
        orderId,
        ownerId: uid,
        email,
        planId,
        planName: plan.name,
        amountCents: finalAmountCents,
        currency: plan.currency || 'USD',
        status: 'paid',
        paymentMode,
        receiptNumber,
        createdAt: nowIso,
      };

      tx.set(entRef, nextEnt);
      tx.set(orderRef, orderDoc);
      return { order: orderDoc, entitlements: nextEnt };
    });

    res.json({
      mode: 'completed',
      order: txOut.order,
      entitlements: txOut.entitlements,
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Payment processing failed' });
  }
});

// ---------- Verify Completed Stripe Session ----------
app.post('/api/payments/verify-stripe', requireAuth, async (req, res) => {
  const sessionId = String(req.body?.sessionId || '').trim();
  if (!sessionId || !process.env.STRIPE_SECRET_KEY) {
    res.status(400).json({ error: 'Missing Stripe session or configuration' });
    return;
  }

  try {
    const stripeRes = await fetch(
      `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
      {
        headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}` },
      }
    );
    const session = await stripeRes.json();
    if (!stripeRes.ok) {
      res.status(502).json({ error: session?.error?.message || 'Unable to verify Stripe session' });
      return;
    }
    if (session.client_reference_id !== req.user.uid || session.payment_status !== 'paid') {
      res.status(403).json({ error: 'Payment session is not paid for this account' });
      return;
    }

    const uid = req.user.uid;
    const email = String(req.user.email || '').trim().toLowerCase();
    const planId = String(session.metadata?.planId || 'pro');
    const orderId = String(session.metadata?.orderId || `ord_stripe_${session.id.slice(-10)}`);
    const nowIso = new Date().toISOString();

    const out = await db.runTransaction(async (tx) => {
      const entRef = db.collection('userEntitlements').doc(uid);
      const orderRef = db.collection('orders').doc(orderId);
      const [entSnap, orderSnap] = await Promise.all([tx.get(entRef), tx.get(orderRef)]);

      const prev = entSnap.exists ? entSnap.data() : {};
      const purchasedPlans = Array.from(new Set([...(prev.purchasedPlans || []), planId]));
      const nextEnt = {
        ownerId: uid,
        email: email || String(prev.email || ''),
        tier: pickHigherTier(prev.tier || 'free', planId),
        isAdmin: Boolean(prev.isAdmin || email === OWNER_EMAIL),
        devKeyIssued: Boolean(prev.devKeyIssued),
        devKeyIssuedAt: String(prev.devKeyIssuedAt || ''),
        devKeyHint: String(prev.devKeyHint || ''),
        devUnlocked: Boolean(prev.devUnlocked),
        devUnlockedAt: String(prev.devUnlockedAt || ''),
        purchasedPlans,
        updatedAt: nowIso,
      };
      tx.set(entRef, nextEnt);

      if (orderSnap.exists) {
        tx.update(orderRef, { status: 'paid' });
      } else {
        tx.set(orderRef, {
          orderId,
          ownerId: uid,
          email,
          planId,
          planName: planId.toUpperCase(),
          amountCents: Number(session.amount_total || 0),
          currency: String(session.currency || 'USD').toUpperCase(),
          status: 'paid',
          paymentMode: 'stripe',
          receiptNumber: `LPK-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
          createdAt: nowIso,
        });
      }
      return nextEnt;
    });

    res.json({ ok: true, entitlements: out });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Stripe verification failed' });
  }
});

// ---------- Admin Payment Overview & VIP Promo Code Generator ----------
async function assertAdminCaller(req, res) {
  const uid = req.user.uid;
  const email = String(req.user.email || '').trim().toLowerCase();
  if (email === OWNER_EMAIL) return true;
  const entSnap = await db.collection('userEntitlements').doc(uid).get();
  if (entSnap.exists && entSnap.data()?.isAdmin) return true;
  res.status(403).json({ error: 'Admin privileges required.' });
  return false;
}

app.get('/api/admin/overview', requireAuth, async (req, res) => {
  try {
    if (!(await assertAdminCaller(req, res))) return;
    const [ordersSnap, promosSnap] = await Promise.all([
      db.collection('orders').limit(100).get(),
      db.collection('promoCodes').limit(50).get(),
    ]);

    let paidCount = 0;
    let revenueCents = 0;
    for (const d of ordersSnap.docs) {
      const o = d.data();
      if (o.status === 'paid') {
        paidCount += 1;
        revenueCents += Number(o.amountCents || 0);
      }
    }

    const promoCodes = promosSnap.docs.map((d) => d.data());
    res.json({
      paidOrders: paidCount,
      revenueCents,
      stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
      promoCodes,
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to load admin overview' });
  }
});

app.post('/api/admin/promo-codes', requireAuth, async (req, res) => {
  try {
    if (!(await assertAdminCaller(req, res))) return;
    const rawCode = String(req.body?.code || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 24);
    const code = rawCode || `LUNAR-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const planId = ['pro', 'creator', 'founders', 'all'].includes(req.body?.planId)
      ? req.body.planId
      : 'founders';
    const discountPct = Math.max(1, Math.min(100, Math.round(Number(req.body?.discountPct || 100))));
    const maxUses = Math.max(1, Math.min(10000, Math.round(Number(req.body?.maxUses || 10))));
    const nowIso = new Date().toISOString();

    const docData = {
      code,
      planId,
      discountPct,
      maxUses,
      usedCount: 0,
      createdBy: req.user.uid,
      createdAt: nowIso,
    };
    await db.collection('promoCodes').doc(code).set(docData);
    res.json({ ok: true, promo: docData });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to create promo code' });
  }
});

// ---------- Static Web Application ----------
app.use(express.static(ROOT_DIR, { extensions: ['html'] }));

app.get('*', (_req, res) => {
  res.sendFile(path.join(ROOT_DIR, 'index.html'));
});

const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

app.listen(PORT, HOST, () => {
  console.log(`LunarPeak server listening at http://localhost:${PORT}`);
});
