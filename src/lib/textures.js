// Composition des textures (avant, dos, tranche, côtés) à partir de la jaquette.
import * as THREE from 'three';

const FONT = '"Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif';
const imageCache = new Map();

export function loadImage(url) {
  if (!url) return Promise.resolve(null);
  if (imageCache.has(url)) return imageCache.get(url);
  const p = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
  imageCache.set(url, p);
  return p;
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(2, Math.round(w));
  c.height = Math.max(2, Math.round(h));
  return c;
}

function drawCoverFit(ctx, img, x, y, w, h, align = 0.5) {
  const ir = img.width / img.height;
  const r = w / h;
  let sw, sh, sx, sy;
  if (ir > r) { sh = img.height; sw = sh * r; sx = (img.width - sw) * align; sy = 0; }
  else { sw = img.width; sh = sw / r; sx = 0; sy = (img.height - sh) * 0.3; }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function hashHue(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return h % 360;
}

export function averageColor(img) {
  if (!img) return null;
  const c = canvas(8, 8);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, 8, 8);
  const d = ctx.getImageData(0, 0, 8, 8).data;
  let r = 0, g = 0, b = 0;
  for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
  const n = d.length / 4;
  return [r / n, g / n, b / n];
}

const rgb = (c, k = 1) => `rgb(${Math.round(c[0] * k)},${Math.round(c[1] * k)},${Math.round(c[2] * k)})`;

function wrapLines(ctx, text, maxW, maxLines) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (ctx.measureText(t).width > maxW && cur) {
      lines.push(cur);
      cur = w;
      if (lines.length === maxLines) break;
    } else cur = t;
  }
  if (lines.length < maxLines && cur) lines.push(cur);
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    let last = lines[maxLines - 1];
    while (ctx.measureText(last + '…').width > maxW && last.length) last = last.slice(0, -1);
    lines[maxLines - 1] = last + '…';
  }
  return lines;
}

// Logo typographique de la plateforme dessiné dans le bandeau.
function drawLogo(ctx, plat, x, y, h, color, align = 'left') {
  ctx.save();
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  ctx.textAlign = align;
  const logo = plat.logo || plat.label;
  const isPS = /^PS\d$/.test(logo);
  const size = isPS ? h * 0.62 : h * (logo.length > 12 ? 0.36 : 0.44);
  ctx.font = `${isPS ? 'italic 800' : '700'} ${size}px ${FONT}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = isPS ? '0px' : `${size * 0.08}px`;
  let tx = x;
  if (logo === 'STEAM') {
    // pastille « valve » stylisée
    const r = h * 0.26;
    ctx.beginPath(); ctx.arc(x + r, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = plat.band; ctx.beginPath(); ctx.arc(x + r * 1.15, y - r * 0.15, r * 0.42, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = color;
    tx = x + r * 2.6;
  }
  if (logo === 'EPIC GAMES') {
    const w = h * 0.42, hh = h * 0.56;
    ctx.beginPath();
    ctx.moveTo(x, y - hh / 2); ctx.lineTo(x + w, y - hh / 2); ctx.lineTo(x + w, y + hh * 0.3);
    ctx.lineTo(x + w / 2, y + hh / 2); ctx.lineTo(x, y + hh * 0.3); ctx.closePath(); ctx.fill();
    ctx.fillStyle = plat.band; ctx.font = `800 ${h * 0.2}px ${FONT}`; ctx.textAlign = 'center';
    ctx.fillText('EPIC', x + w / 2, y - hh * 0.06);
    ctx.fillStyle = color; ctx.font = `700 ${size}px ${FONT}`; ctx.textAlign = align;
    tx = x + w + h * 0.22;
  }
  ctx.fillText(logo, tx, y + (isPS ? h * 0.02 : 0));
  ctx.restore();
}

// Jaquette « logo » pour les jeux connus sans visuel officiel (ex. osu! : disque rose et texte blanc).
function brandArt(ctx, brand, x, y, w, h) {
  const g = ctx.createLinearGradient(x, y, x + w * 0.4, y + h);
  g.addColorStop(0, brand.colors[0]);
  g.addColorStop(1, brand.colors[1]);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  // triangles flottants en fond, comme dans le menu du jeu
  ctx.save();
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 26; i++) {
    const cx = x + rnd() * w, cy = y + rnd() * h, r = w * (0.04 + rnd() * 0.12);
    ctx.globalAlpha = 0.05 + rnd() * 0.1;
    ctx.fillStyle = rnd() > 0.5 ? '#ffffff' : '#000000';
    ctx.beginPath();
    ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r * 0.87, cy + r * 0.5); ctx.lineTo(cx - r * 0.87, cy + r * 0.5); ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  const cx = x + w / 2, cy = y + h * 0.46, R = w * 0.34;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = w * 0.06;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  const inner = ctx.createLinearGradient(cx, cy - R, cx, cy + R);
  inner.addColorStop(0, brand.colors[0]);
  inner.addColorStop(1, brand.colors[1]);
  ctx.fillStyle = inner;
  ctx.beginPath(); ctx.arc(cx, cy, R * 0.86, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let size = R * 0.62;
  ctx.font = `800 ${size}px ${FONT}`;
  while (ctx.measureText(brand.text).width > R * 1.45 && size > 10) { size -= 2; ctx.font = `800 ${size}px ${FONT}`; }
  ctx.fillText(brand.text, cx, cy + size * 0.04);
}

function proceduralArt(ctx, game, plat, x, y, w, h, art = null) {
  const hue = hashHue(game.title);
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, `hsl(${hue},55%,32%)`);
  g.addColorStop(1, `hsl(${(hue + 50) % 360},60%,10%)`);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  if (art) {
    // image du trailer/fond recadrée comme illustration de jaquette
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    drawCoverFit(ctx, art, x, y, w, h);
    const shade = ctx.createLinearGradient(0, y, 0, y + h);
    shade.addColorStop(0, 'rgba(0,0,0,0.05)');
    shade.addColorStop(0.55, 'rgba(0,0,0,0.25)');
    shade.addColorStop(1, 'rgba(0,0,0,0.75)');
    ctx.fillStyle = shade;
    ctx.fillRect(x, y, w, h);
    ctx.restore();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.font = `800 ${w * 0.1}px ${FONT}`;
    ctx.shadowColor = 'rgba(0,0,0,0.8)';
    ctx.shadowBlur = w * 0.03;
    const lines = wrapLines(ctx, game.title.toUpperCase(), w * 0.86, 3);
    const lh = w * 0.112;
    lines.forEach((l, i) => ctx.fillText(l, x + w / 2, y + h * 0.88 - (lines.length - 1 - i) * lh));
    ctx.shadowBlur = 0;
    return;
  }
  ctx.save();
  ctx.globalAlpha = 0.08;
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = w * 0.01;
  for (let i = -h; i < w + h; i += w * 0.06) { ctx.beginPath(); ctx.moveTo(x + i, y); ctx.lineTo(x + i - h, y + h); ctx.stroke(); }
  ctx.restore();
  const glow = ctx.createRadialGradient(x + w * 0.5, y + h * 0.4, 0, x + w * 0.5, y + h * 0.4, w * 0.7);
  glow.addColorStop(0, 'rgba(255,255,255,0.18)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `800 ${w * 0.115}px ${FONT}`;
  const lines = wrapLines(ctx, game.title.toUpperCase(), w * 0.84, 4);
  const lh = w * 0.13;
  const top = y + h * 0.45 - (lines.length * lh) / 2;
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = w * 0.03;
  lines.forEach((l, i) => ctx.fillText(l, x + w / 2, top + (i + 1) * lh));
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 0.7;
  ctx.font = `600 ${w * 0.045}px ${FONT}`;
  ctx.fillText(plat.label.toUpperCase(), x + w / 2, y + h * 0.9);
  ctx.globalAlpha = 1;
}

function makeFront(game, plat, tpl, cover, hero, scale = 1) {
  const W = 768 * scale;
  const H = W * (tpl.h / tpl.w);
  const c = canvas(W, H);
  const ctx = c.getContext('2d');
  // les scans libretro contiennent déjà le bandeau officiel : on les applique sur toute la face
  const scan = !!(cover && game.media.coverScan);
  const bandH = scan ? 0 : tpl.band * H;
  ctx.fillStyle = plat.case;
  ctx.fillRect(0, 0, W, H);
  if (cover) drawCoverFit(ctx, cover, 0, bandH, W, H - bandH);
  else if (game.media.brand) brandArt(ctx, game.media.brand, 0, bandH, W, H - bandH);
  else proceduralArt(ctx, game, plat, 0, bandH, W, H - bandH, hero);
  if (bandH > 0) {
    ctx.fillStyle = plat.band;
    ctx.fillRect(0, 0, W, bandH);
    // liseré sous le bandeau
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(0, bandH - 2, W, 2);
    drawLogo(ctx, plat, W * 0.05, bandH / 2, bandH, plat.bandText);
    if (game.source === 'steam' || game.source === 'epic') {
      ctx.save();
      ctx.font = `800 ${bandH * 0.38}px ${FONT}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = plat.bandText;
      ctx.globalAlpha = 0.9;
      ctx.fillText('PC', W * 0.95, bandH / 2);
      ctx.restore();
    }
  }
  // léger vignettage pour le réalisme
  const v = ctx.createRadialGradient(W / 2, H / 2, W * 0.3, W / 2, H / 2, W * 0.9);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
  return c;
}

function makeSpine(game, plat, tpl, cover, avg, scale = 1) {
  const H = 1024 * scale;
  const W = Math.max(48, H * (tpl.d / tpl.h));
  const c = canvas(W, H);
  const ctx = c.getContext('2d');
  const base = avg ? rgb(avg, 0.55) : plat.case;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);
  if (cover) {
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.filter = 'blur(6px)';
    drawCoverFit(ctx, cover, -W, 0, W * 3, H);
    ctx.restore();
  }
  const bandH = Math.max(tpl.band * H * 1.1, H * 0.09);
  if (tpl.band > 0) {
    ctx.fillStyle = plat.band;
    ctx.fillRect(0, 0, W, bandH);
    ctx.save();
    ctx.translate(W / 2, bandH / 2);
    ctx.fillStyle = plat.bandText;
    ctx.font = `800 ${Math.min(W * 0.42, bandH * 0.3)}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const short = /^PS\d$/.test(plat.logo) ? plat.logo : plat.label.toUpperCase().slice(0, 6);
    ctx.rotate(Math.PI / 2);
    ctx.fillText(short, 0, 0);
    ctx.restore();
  }
  // titre vertical (lecture de haut en bas, comme sur une étagère)
  ctx.save();
  ctx.translate(W / 2, bandH + (H - bandH) / 2);
  ctx.rotate(Math.PI / 2);
  ctx.fillStyle = '#fff';
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 4;
  let size = W * 0.42;
  ctx.font = `700 ${size}px ${FONT}`;
  const maxLen = (H - bandH) * 0.86;
  while (ctx.measureText(game.title).width > maxLen && size > 10) { size -= 1; ctx.font = `700 ${size}px ${FONT}`; }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(game.title, 0, 0);
  ctx.restore();
  return c;
}

function makeBack(game, plat, tpl, cover, hero, avg, media, scale = 1) {
  const W = 768 * scale;
  const H = W * (tpl.h / tpl.w);
  const c = canvas(W, H);
  const ctx = c.getContext('2d');
  const bandH = tpl.band * H;
  const base = avg ? rgb(avg, 0.28) : '#111';
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);
  const pad = W * 0.06;
  const heroImg = hero || cover;
  const heroTop = bandH + pad * 0.6;
  const heroH = H * 0.36;
  if (heroImg) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(pad, heroTop, W - pad * 2, heroH);
    ctx.clip();
    drawCoverFit(ctx, heroImg, pad, heroTop, W - pad * 2, heroH);
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 2;
    ctx.strokeRect(pad, heroTop, W - pad * 2, heroH);
  } else {
    proceduralArt(ctx, game, plat, pad, heroTop, W - pad * 2, heroH);
  }
  let y = heroTop + heroH + pad * 0.9;
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `800 ${W * 0.06}px ${FONT}`;
  for (const l of wrapLines(ctx, game.title, W - pad * 2, 2)) { ctx.fillText(l, pad, y); y += W * 0.068; }
  y += W * 0.01;
  ctx.fillStyle = 'rgba(255,255,255,0.78)';
  ctx.font = `400 ${W * 0.032}px ${FONT}`;
  const desc = media.description || `Un jeu ${plat.label} de votre bibliothèque Nexus.`;
  for (const l of wrapLines(ctx, desc, W - pad * 2, 7)) { ctx.fillText(l, pad, y); y += W * 0.044; }
  // pied : infos + code-barres
  const footY = H - H * 0.11;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(0, footY, W, H - footY);
  ctx.fillStyle = '#fff';
  for (let i = 0, x = W - pad - W * 0.22; i < 34; i++) {
    const bw = ((hashHue(game.title + i) % 3) + 1) * 1.6;
    if (i % 2 === 0) ctx.fillRect(x, footY + H * 0.025, bw, H * 0.06);
    x += bw + 2.2;
  }
  ctx.font = `600 ${W * 0.026}px ${FONT}`;
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  const meta = [media.developer, media.year].filter(Boolean).join(' · ') || plat.label;
  ctx.fillText(meta, pad, footY + H * 0.065);
  if (bandH > 0) {
    ctx.fillStyle = plat.band;
    ctx.fillRect(0, 0, W, bandH);
    drawLogo(ctx, plat, W * 0.05, bandH / 2, bandH, plat.bandText);
  }
  return c;
}

// Côté carton (boîtes de cartouches) : bandeau + logo.
function makeSide(game, plat, len, thick, avg) {
  const H = 160;
  const W = H * (len / thick);
  const c = canvas(W, H);
  const ctx = c.getContext('2d');
  ctx.fillStyle = avg ? rgb(avg, 0.45) : plat.band;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = plat.band;
  ctx.fillRect(0, 0, H * 2.2, H);
  drawLogo(ctx, { ...plat, logo: plat.label.toUpperCase() }, H * 0.2, H / 2, H * 0.9, plat.bandText);
  ctx.fillStyle = '#fff';
  ctx.font = `700 ${H * 0.38}px ${FONT}`;
  ctx.textBaseline = 'middle';
  ctx.fillText(game.title, H * 2.6, H / 2);
  return c;
}

function toTexture(c, gl) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = gl ? Math.min(16, gl.capabilities.getMaxAnisotropy()) : 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}

export async function buildBoxTextures(game, plat, tpl, gl, scale = 1) {
  const [cover, hero] = await Promise.all([loadImage(game.media.cover), loadImage(game.media.hero)]);
  const avg = averageColor(cover) || averageColor(hero);
  const out = {
    front: toTexture(makeFront(game, plat, tpl, cover, hero, scale), gl),
    back: toTexture(makeBack(game, plat, tpl, cover, hero, avg, game.media, scale), gl),
    spine: toTexture(makeSpine(game, plat, tpl, cover, avg, scale), gl),
    hasCover: !!cover,
  };
  if (tpl.shell === 'cardboard') {
    out.side = toTexture(makeSide(game, plat, tpl.w, tpl.d, avg), gl);
    out.edge = toTexture(makeSpine(game, plat, tpl, cover, avg, scale), gl);
  }
  return out;
}

export function disposeTextures(t) {
  if (!t) return;
  for (const k of ['front', 'back', 'spine', 'side', 'edge']) if (t[k]) t[k].dispose();
}
