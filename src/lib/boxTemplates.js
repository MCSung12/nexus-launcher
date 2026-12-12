// Gabarits de boîtiers réels (dimensions en millimètres).
// shell : 'keep' = boîtier plastique (DVD/Blu-ray/Switch), 'jewel' = boîtier CD, 'cardboard' = boîte carton.
export const BOX_TEMPLATES = {
  pc:     { label: 'Boîtier PC (DVD-ROM)', w: 135, h: 190, d: 14, shell: 'keep', band: 0.075, radius: 2.2 },
  dvd:    { label: 'Boîtier DVD',          w: 135, h: 190, d: 14, shell: 'keep', band: 0.07,  radius: 2.2 },
  bluray: { label: 'Boîtier Blu-ray',      w: 135, h: 171, d: 12, shell: 'keep', band: 0.085, radius: 2.0 },
  switch: { label: 'Boîtier Switch',       w: 105, h: 170, d: 11, shell: 'keep', band: 0.075, radius: 2.0 },
  umd:    { label: 'Boîtier UMD',          w: 105, h: 180, d: 15, shell: 'keep', band: 0.07,  radius: 2.4 },
  ds:     { label: 'Boîtier DS / 3DS',     w: 125, h: 137, d: 14, shell: 'keep', band: 0.09,  radius: 2.4 },
  cd:     { label: 'Boîtier CD (jewel)',   w: 142, h: 125, d: 10, shell: 'jewel', band: 0.0,  radius: 0.8 },
  cart:   { label: 'Boîte carton',         w: 225, h: 155, d: 40, shell: 'cardboard', band: 0.1, radius: 0.4 },
};

// Taille maximale du modèle dans la scène (unités Three.js).
const MAX_H = 2.0;
const MAX_W = 1.55;

export function templateFor(platform) {
  return BOX_TEMPLATES[platform && platform.box] || BOX_TEMPLATES.dvd;
}

export function sceneDims(tpl) {
  const s = Math.min(MAX_H / tpl.h, MAX_W / tpl.w);
  return { w: tpl.w * s, h: tpl.h * s, d: tpl.d * s, r: tpl.radius * s, s };
}
