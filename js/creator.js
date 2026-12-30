// LunarPeak Creator Suite
// Generates shareable retina PNG Flex Cards, OBS Browser Source URLs, and Creator Theme+Profile Packs.

export function buildOverlayUrl({
  origin,
  baseHref,
  style = 'pill',
  handle = '@iitzlunarttv',
  showDabs = true,
  showBatt = true,
  accent = '#d8b474',
  sse = false,
}) {
  const resolved = new URL('overlay.html', baseHref || (origin ? `${String(origin).replace(/\/$/, '')}/` : location.href));
  resolved.search = '';
  resolved.hash = '';
  const params = new URLSearchParams({
    style,
    handle: String(handle || '@iitzlunarttv').trim(),
    dabs: showDabs ? '1' : '0',
    batt: showBatt ? '1' : '0',
    accent: String(accent || '#d8b474'),
  });
  if (sse) params.set('sse', '1');
  resolved.search = params.toString();
  return resolved.toString();
}

export function drawFlexCardCanvas(canvas, {
  handle = '@iitzlunarttv',
  appTitle = 'LunarPeak',
  deviceName = 'Peak Pro 3DXL',
  chamber = '3DXL',
  totalDabs = 0,
  dabsPerDay = 0,
  avgTempLabel = '505°F',
  favoriteProfile = 'Live Rosin',
  rankIcon = '🌕',
  rankName = 'Full Moon',
  trophiesUnlocked = 0,
  trophiesTotal = 18,
  accent = '#d8b474',
  bgHex = '#0b0d12',
  creatorBadge = true,
  roleBadge = '',
}) {
  const W = 1200;
  const H = 630;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Deep space background + radial lunar glow
  ctx.fillStyle = bgHex || '#0b0d12';
  ctx.fillRect(0, 0, W, H);

  const glow1 = ctx.createRadialGradient(940, 120, 20, 940, 120, 520);
  glow1.addColorStop(0, `${accent}3d`);
  glow1.addColorStop(0.55, `${accent}10`);
  glow1.addColorStop(1, 'transparent');
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, W, H);

  const glow2 = ctx.createRadialGradient(180, 540, 10, 180, 540, 420);
  glow2.addColorStop(0, `${accent}24`);
  glow2.addColorStop(1, 'transparent');
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, W, H);

  // Subtle precision grid
  ctx.strokeStyle = 'rgba(255,255,255,0.035)';
  ctx.lineWidth = 1;
  for (let x = 60; x < W; x += 60) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = 60; y < H; y += 60) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }

  // Outer card frame
  const pad = 42;
  drawRoundedRect(ctx, pad, pad, W - pad * 2, H - pad * 2, 30);
  ctx.fillStyle = 'rgba(20, 24, 34, 0.72)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = `${accent}55`;
  ctx.stroke();

  // Top Header: Crest + App Name + Role / Creator Pill
  ctx.save();
  ctx.translate(92, 92);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(24, 24, 22, 0.25 * Math.PI, 1.65 * Math.PI, false);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(24, 10);
  ctx.lineTo(39, 37);
  ctx.lineTo(9, 37);
  ctx.closePath();
  ctx.stroke();
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(24, 29, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = '#f3f5f8';
  ctx.font = '800 34px "Plus Jakarta Sans", -apple-system, sans-serif';
  ctx.fillText(appTitle || 'LunarPeak', 156, 118);

  ctx.fillStyle = '#9aa4b2';
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.fillText(`${deviceName}  •  ${chamber}`, 156, 147);

  if ((creatorBadge && handle) || roleBadge) {
    const label = roleBadge
      ? `${roleBadge}${handle ? `  ${handle}` : ''}`
      : `★ CREATOR  ${handle}`;
    ctx.font = '700 17px "JetBrains Mono", monospace';
    const tw = ctx.measureText(label).width;
    const bw = tw + 36;
    const bx = W - pad - 44 - bw;
    drawRoundedRect(ctx, bx, 90, bw, 44, 22);
    ctx.fillStyle = `${accent}29`;
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.fillText(label, bx + 18, 118);
  }

  // Hero Metric: Lifetime Dabs
  ctx.fillStyle = '#8b95a5';
  ctx.font = '700 16px "Plus Jakarta Sans", -apple-system, sans-serif';
  ctx.fillText('LIFETIME HEAT CYCLES', 92, 232);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 104px "JetBrains Mono", monospace';
  ctx.fillText(Number(totalDabs || 0).toLocaleString(), 88, 336);

  ctx.fillStyle = accent;
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillText(`${Number(dabsPerDay || 0).toFixed(1)} dabs / day`, 92, 376);

  // Right Side Emblem: Lunar Rank + Trophy Progress
  const rx = 740;
  const ry = 200;
  drawRoundedRect(ctx, rx, ry, 368, 192, 24);
  ctx.fillStyle = 'rgba(255,255,255,0.04)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.10)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#8b95a5';
  ctx.font = '700 15px "Plus Jakarta Sans", -apple-system, sans-serif';
  ctx.fillText('LUNAR RANK', rx + 26, ry + 40);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 32px "Plus Jakarta Sans", -apple-system, sans-serif';
  ctx.fillText(`${rankIcon} ${rankName}`, rx + 26, ry + 92);

  ctx.fillStyle = accent;
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillText(`${trophiesUnlocked} / ${trophiesTotal} Achievements`, rx + 26, ry + 132);

  // Progress bar
  const barW = 316;
  drawRoundedRect(ctx, rx + 26, ry + 150, barW, 12, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fill();
  const pct = Math.max(0.06, Math.min(1, trophiesUnlocked / Math.max(1, trophiesTotal)));
  drawRoundedRect(ctx, rx + 26, ry + 150, barW * pct, 12, 6);
  ctx.fillStyle = accent;
  ctx.fill();

  // Bottom 3 Stat Tiles
  const tiles = [
    { label: 'SIGNATURE PROFILE', value: favoriteProfile || 'Live Rosin' },
    { label: 'SWEET SPOT TEMP', value: avgTempLabel || '505°F' },
    { label: 'POWERED BY', value: 'iitzlunarttv.github.io/lunarpeak' },
  ];
  const tileW = 326;
  const tileGap = 19;
  tiles.forEach((tile, idx) => {
    const tx = 92 + idx * (tileW + tileGap);
    const ty = 436;
    drawRoundedRect(ctx, tx, ty, tileW, 108, 20);
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.09)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = '#8b95a5';
    ctx.font = '700 13px "Plus Jakarta Sans", -apple-system, sans-serif';
    ctx.fillText(tile.label, tx + 22, ty + 38);

    ctx.fillStyle = idx === 2 ? accent : '#f3f5f8';
    ctx.font = idx === 2
      ? '600 16px "JetBrains Mono", monospace'
      : '700 26px "Plus Jakarta Sans", -apple-system, sans-serif';
    ctx.fillText(String(tile.value).slice(0, 32), tx + 22, ty + 78);
  });
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function exportCreatorPack({ creatorHandle, customTheme, customMoods, deviceProfiles }) {
  return JSON.stringify(
    {
      format: 'lunarpeak-creator-pack',
      version: 2,
      creator: creatorHandle || '@iitzlunarttv',
      exportedAt: new Date().toISOString(),
      customTheme: customTheme || null,
      customMoods: Array.isArray(customMoods) ? customMoods : [],
      profiles: Array.isArray(deviceProfiles) ? deviceProfiles : [],
    },
    null,
    2
  );
}

export function parseCreatorPack(jsonText) {
  const data = JSON.parse(jsonText);
  if (!data || typeof data !== 'object') {
    throw new Error('Invalid JSON file');
  }
  return {
    creator: data.creator || 'Community',
    customTheme: data.customTheme && typeof data.customTheme === 'object' ? data.customTheme : null,
    customMoods: Array.isArray(data.customMoods) ? data.customMoods : [],
    profiles: Array.isArray(data.profiles) ? data.profiles : [],
  };
}
