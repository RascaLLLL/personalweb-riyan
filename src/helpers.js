import * as THREE from 'three';

// ---------- Materials & primitive builders (low-poly, flat shaded) ----------
const cache = new Map();

export function mat(color, opts = {}) {
  const key = color + '|' + JSON.stringify(opts);
  let m = cache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.8, metalness: 0, ...opts });
    cache.set(key, m);
  }
  return m;
}

export function mesh(geo, color, x = 0, y = 0, z = 0, opts) {
  const material = typeof color === 'string' ? mat(color, opts) : color;
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export const box = (w, h, d, color, x, y, z, opts) => mesh(new THREE.BoxGeometry(w, h, d), color, x, y, z, opts);
export const cyl = (rt, rb, h, seg, color, x, y, z, opts) =>
  mesh(new THREE.CylinderGeometry(rt, rb, h, seg), color, x, y, z, opts);
export const glow = (color, intensity = 1) => ({ emissive: color, emissiveIntensity: intensity });

// ---------- Text on canvas (neo-brutalist label style, like the 2D site) ----------
export function textCanvas(input, o = {}) {
  const lines = Array.isArray(input) ? input : [input];
  const {
    size = 64, weight = 800, bg = '#ccff00', fg = '#1b1b1b', border = 8,
    padX = 34, padY = 20, shadow = 10, lineGap = 1.12, family = 'Lexend, system-ui, sans-serif',
  } = o;
  const sizes = lines.map((_, i) => o.sizes?.[i] ?? size);
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  let maxW = 0;
  lines.forEach((l, i) => {
    ctx.font = `${weight} ${sizes[i]}px ${family}`;
    maxW = Math.max(maxW, ctx.measureText(l).width);
  });
  const textH = sizes.reduce((a, s) => a + s * lineGap, 0);
  const w = Math.ceil(maxW + padX * 2 + border * 2 + shadow);
  const h = Math.ceil(textH + padY * 2 + border * 2 + shadow);
  c.width = w;
  c.height = h;
  const bw = w - shadow;
  const bh = h - shadow;
  if (shadow) {
    ctx.fillStyle = fg;
    ctx.fillRect(shadow, shadow, bw, bh);
  }
  ctx.fillStyle = fg;
  ctx.fillRect(0, 0, bw, bh);
  ctx.fillStyle = bg;
  ctx.fillRect(border, border, bw - border * 2, bh - border * 2);
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let y = border + padY;
  lines.forEach((l, i) => {
    const s = sizes[i];
    ctx.font = `${weight} ${s}px ${family}`;
    ctx.fillText(l, bw / 2, y + (s * lineGap) / 2 + s * 0.04);
    y += s * lineGap;
  });
  return c;
}

export function canvasTexture(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function splitLabel(text, max = 16) {
  if (text.length <= max || !text.includes(' ')) return [text];
  const mid = text.length / 2;
  let best = -1;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === ' ' && (best < 0 || Math.abs(i - mid) < Math.abs(best - mid))) best = i;
  }
  return [text.slice(0, best), text.slice(best + 1)];
}

const SINGLE_LINE_PX = 64 * 1.12 + 20 * 2 + 8 * 2 + 10;

export function labelSprite(text, lineHeight = 0.72) {
  const c = textCanvas(splitLabel(text));
  const material = new THREE.SpriteMaterial({ map: canvasTexture(c), transparent: true, depthWrite: false, toneMapped: false });
  const s = new THREE.Sprite(material);
  const h = (lineHeight * c.height) / SINGLE_LINE_PX;
  s.scale.set((h * c.width) / c.height, h, 1);
  s.center.set(0.5, 0);
  s.renderOrder = 10;
  return s;
}

export function boardMesh(lines, width, opts = {}) {
  const c = textCanvas(lines, { shadow: 0, ...opts });
  const h = (width * c.height) / c.width;
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(width, h),
    new THREE.MeshBasicMaterial({ map: canvasTexture(c), toneMapped: false }),
  );
  return { mesh: m, height: h };
}

export function squareTexture(text, { bg = '#ccff00', fg = '#1b1b1b' } = {}) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = fg;
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = bg;
  ctx.fillRect(8, 8, 112, 112);
  ctx.fillStyle = fg;
  ctx.font = '800 54px Lexend, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 64, 68);
  return canvasTexture(c);
}

export function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
