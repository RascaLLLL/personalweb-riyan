import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { R, D2R, WATER_R, LAKES, paths, biomeAt, shore, surfaceRadius, deckRadius, isClear, stepOnSphere } from './planet.js';
import { mulberry32 } from './helpers.js';
import { parts, place } from './assets.js';

const UP = new THREE.Vector3(0, 1, 0);

// ---------- Small geometry kit (smooth, rounded shapes) ----------
export const ball = (r, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, detail = r < 0.12 ? 1 : r < 0.32 ? 2 : 3) =>
  new THREE.IcosahedronGeometry(1, detail).scale(r * sx, r * sy, r * sz).translate(x, y, z);
/** A tiny low-poly sphere for details seen by the hundreds (petals, berries, dots). */
export const bead = (r, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => new THREE.SphereGeometry(1, 6, 4).scale(r * sx, r * sy, r * sz).translate(x, y, z);
export const merge = (list) => mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)));

/**
 * Bake sibling meshes that share a material into one, to save draw calls.
 * Groups are kept (they carry the animation); mark a mesh with userData.keep to skip it.
 */
export function mergeStatic(root) {
  for (const node of [...root.children]) if (!node.isMesh && node.children.length) mergeStatic(node);
  const sets = new Map();
  for (const m of root.children) {
    if (!m.isMesh || m.userData.keep || m.children.length || !m.geometry.attributes.uv || m.geometry.attributes.color) continue;
    const key = m.material.uuid + m.castShadow + m.receiveShadow;
    sets.set(key, [...(sets.get(key) ?? []), m]);
  }
  for (const list of sets.values()) {
    if (list.length < 2) continue;
    const geo = merge(
      list.map((m) => {
        m.updateMatrix();
        return m.geometry.clone().applyMatrix4(m.matrix);
      }),
    );
    const one = new THREE.Mesh(geo, list[0].material);
    one.castShadow = list[0].castShadow;
    one.receiveShadow = list[0].receiveShadow;
    root.remove(...list);
    root.add(one);
  }
  return root;
}

const matCache = new Map();
export function soft(color, extra = {}) {
  const key = color + JSON.stringify(extra);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...extra }));
  return matCache.get(key);
}

function radialTexture(inner, outer) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, inner);
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- Everything that makes the planet look alive (but doesn't walk) ----------
export function createNature(seed = 42) {
  const rng = mulberry32(seed);
  const group = new THREE.Group();
  const colliders = [];
  const updaters = [];
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  const range = (a, b) => a + rng() * (b - a);
  const randDir = () => {
    const u = rng() * 2 - 1;
    const th = rng() * Math.PI * 2;
    const s = Math.sqrt(1 - u * u);
    return new THREE.Vector3(s * Math.cos(th), u, s * Math.sin(th));
  };
  const near = (d, maxAng) => stepOnSphere(d, randDir().cross(d).normalize(), Math.sqrt(rng()) * maxAng);
  const sample = (count, tries, test) => {
    const out = [];
    for (let i = 0; i < tries && out.length < count; i++) {
      const d = randDir();
      if (test(d, out)) out.push(d);
    }
    return out;
  };
  const farFrom = (d, list, ang) => !list.some((o) => (o.d ?? o).angleTo(d) < ang);

  const dummy = new THREE.Object3D();
  const placeMatrix = (d, s, yaw, lift = -0.04, r = surfaceRadius(d)) => {
    dummy.position.copy(d).multiplyScalar(r + lift);
    dummy.quaternion.setFromUnitVectors(UP, d);
    dummy.rotateY(yaw);
    dummy.scale.setScalar(s);
    dummy.updateMatrix();
    return dummy.matrix.clone();
  };
  const instanced = (geo, material, matrices, { colors, shadow = true } = {}) => {
    if (!matrices.length) return null;
    const im = new THREE.InstancedMesh(geo, material, matrices.length);
    matrices.forEach((m, i) => im.setMatrixAt(i, m));
    if (colors) {
      const c = new THREE.Color();
      colors.forEach((h, i) => im.setColorAt(i, c.set(h)));
    }
    im.castShadow = shadow;
    im.receiveShadow = true;
    im.computeBoundingSphere();
    group.add(im);
    return im;
  };
  /** One InstancedMesh per mesh of a KayKit model. */
  const instanceModel = (key, opts, matrices, colors) => {
    if (!matrices.length) return;
    for (const p of parts(key, opts).parts) instanced(p.geometry, p.material, matrices.map((m) => m.clone().multiply(p.matrix)), { colors });
  };

  // ---------------- Lanterns along the paths (they light up at night) ----------------
  const lanterns = [];
  for (const p of paths) {
    const count = Math.floor((p.len * R) / 3.1);
    for (let i = 1; i < count; i++) {
      const c = p.a.clone().applyAxisAngle(p.n, (p.len * i) / count).normalize();
      const d = stepOnSphere(c, p.n, (i % 2 ? 1 : -1) * 2.95 * D2R);
      if (isClear(d, 4.5 * D2R, 2.7 * D2R, 1.6) && farFrom(d, lanterns, 5 * D2R)) lanterns.push(d);
    }
  }
  const lanternM = lanterns.map((d) => placeMatrix(d, 1, rng() * 7));
  const LAMP = ['#ffd86b', '#ff9ec7', '#8fe8ff', '#c9a8ff', '#a8f08a'];
  const lampColors = lanterns.map((_, i) => LAMP[i % LAMP.length]);
  instanced(merge([new THREE.CylinderGeometry(0.035, 0.05, 1.2, 8).translate(0, 0.6, 0), new THREE.CylinderGeometry(0.13, 0.06, 0.07, 10).translate(0, 1.2, 0), new THREE.ConeGeometry(0.15, 0.1, 10).translate(0, 1.6, 0)]), soft('#7a5a4a'), lanternM);
  const bulbMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  instanced(new THREE.SphereGeometry(0.19, 14, 10).translate(0, 1.4, 0), bulbMat, lanternM, { colors: lampColors, shadow: false });
  const poolMat = new THREE.MeshBasicMaterial({ map: radialTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)'), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const pools = instanced(new THREE.CircleGeometry(1.5, 24).rotateX(-Math.PI / 2).translate(0, 0.12, 0), poolMat, lanternM, { colors: lampColors, shadow: false });
  const haloGeo = new THREE.BufferGeometry();
  haloGeo.setAttribute('position', new THREE.Float32BufferAttribute(lanterns.flatMap((d) => d.clone().multiplyScalar(surfaceRadius(d) + 1.32).toArray()), 3));
  haloGeo.setAttribute('color', new THREE.Float32BufferAttribute(lampColors.flatMap((c) => new THREE.Color(c).toArray()), 3));
  const haloMat = new THREE.PointsMaterial({ size: 1.7, map: poolMat.map, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const halos = new THREE.Points(haloGeo, haloMat);
  if (pools) pools.receiveShadow = false;
  group.add(halos);
  lanterns.forEach((d) => colliders.push({ dir: d, rad: 0.1 / R }));

  // ---------------- Trees: KayKit pines + round, colourful "puff" trees ----------------
  const trees = [];
  for (let i = 0; i < 5000 && trees.length < 105; i++) {
    const d = randDir();
    if (!isClear(d, 6 * D2R, 5 * D2R, 1.4) || !farFrom(d, trees, 3.3 * D2R)) continue;
    trees.push({ d, s: range(0.8, 1.25), yaw: rng() * 7, kind: rng() < 0.4 ? 'pine' : 'puff' });
  }
  const PINES = [
    { key: 'treeA', opts: { height: 2.5 }, r: 0.45 },
    { key: 'treeB', opts: { height: 2.8 }, r: 0.55 },
    { key: 'treesA', opts: { width: 2.6 }, r: 1.0 },
    { key: 'treesB', opts: { width: 2.6 }, r: 1.0 },
  ];
  trees.filter((t) => t.kind === 'pine').forEach((t) => (t.type = pick(PINES)));
  for (const type of PINES) {
    const mine = trees.filter((t) => t.type === type);
    instanceModel(type.key, type.opts, mine.map((t) => placeMatrix(t.d, t.s, t.yaw)), mine.map(() => pick(['#ffffff', '#e4ffc4', '#c4fff0', '#fff3b8'])));
    mine.forEach((t) => colliders.push({ dir: t.d, rad: (type.r * t.s) / R }));
  }
  const puffs = trees.filter((t) => t.kind === 'puff');
  const trunkGeo = merge([new THREE.CylinderGeometry(0.11, 0.17, 1.15, 10).translate(0, 0.57, 0), new THREE.CylinderGeometry(0.05, 0.07, 0.5, 8).rotateZ(-0.8).translate(0.22, 0.95, 0)]);
  const canopyGeo = merge([
    ball(0.72, 0, 1.55, 0),
    ball(0.5, 0.5, 1.3, 0.12),
    ball(0.52, -0.45, 1.35, -0.12),
    ball(0.48, 0.05, 1.35, 0.5),
    ball(0.46, 0.1, 2.05, -0.05),
  ]);
  const CANOPY = ['#ff9ec7', '#ffc4dd', '#ffb347', '#ffd34d', '#a6e05a', '#7ccf62', '#ff8f80', '#c7a6ff'];
  /** Mostly the region's own colours, with a few strays so it stays lively. */
  const biomeColor = (d, kind, fallback) => {
    const { biome, k } = biomeAt(d);
    return biome && k > 0.25 && rng() < 0.86 ? pick(biome[kind]) : pick(fallback);
  };
  const puffM = puffs.map((t) => placeMatrix(t.d, t.s, t.yaw, -0.05));
  instanced(trunkGeo, soft('#9a6338'), puffM);
  instanced(canopyGeo, soft('#ffffff', { roughness: 0.85 }), puffM, { colors: puffs.map((t) => biomeColor(t.d, 'canopy', CANOPY)) });
  puffs.forEach((t) => colliders.push({ dir: t.d, rad: (0.32 * t.s) / R }));

  // ---------------- Bushes (some with berries / blossoms) ----------------
  const bushes = sample(80, 4000, (d, out) => isClear(d, 2 * D2R, 3.4 * D2R, 0.8) && farFrom(d, lanterns, 1.8 * D2R) && farFrom(d, trees, 2.2 * D2R) && farFrom(d, out, 1.6 * D2R));
  const bushGeo = merge([ball(0.42, 0, 0.3, 0, 1, 1, 1, 2), ball(0.32, 0.34, 0.2, 0.06, 1, 1, 1, 2), ball(0.33, -0.32, 0.22, -0.05, 1, 1, 1, 2), ball(0.28, 0.02, 0.24, -0.3, 1, 1, 1, 2)]);
  const dotsGeo = merge(
    [[0.1, 0.68, 0.18], [-0.25, 0.55, 0.22], [0.38, 0.42, 0.2], [-0.45, 0.35, 0.1], [0.2, 0.5, -0.3], [-0.1, 0.45, -0.35], [0.5, 0.3, -0.1]].map(([x, y, z]) => bead(0.065, x, y, z)),
  );
  const bushM = bushes.map((d) => placeMatrix(d, range(0.75, 1.2), rng() * 7));
  instanced(bushGeo, soft('#ffffff', { roughness: 0.9 }), bushM, { colors: bushes.map(() => pick(['#4fae3f', '#5cbf47', '#3f9a3a', '#6ccd52'])) });
  const dotted = bushM.filter(() => rng() < 0.6);
  instanced(dotsGeo, soft('#ffffff', { roughness: 0.4 }), dotted, { colors: dotted.map(() => pick(['#ff4d5e', '#ff9ec7', '#ffffff', '#ffd23f', '#a77bff'])), shadow: false });

  // ---------------- Flower meadows ----------------
  const FLOWER_COLORS = ['#ff6fa8', '#ffd23f', '#ffffff', '#b28dff', '#ff8c42', '#6ec6ff', '#ff5d5d'];
  const patches = sample(44, 5000, (d, out) => isClear(d, 1.5 * D2R, 3 * D2R, 1.2) && farFrom(d, out, 8 * D2R));
  const flowers = [];
  for (const c of patches) {
    const main = biomeColor(c, 'flowers', FLOWER_COLORS);
    const alt = biomeColor(c, 'flowers', FLOWER_COLORS);
    const n = 12 + Math.floor(rng() * 10);
    let placed = 0;
    for (let i = 0; i < n * 3 && placed < n; i++) {
      const d = near(c, 2.6 * D2R);
      if (!isClear(d, 0.5 * D2R, 2.4 * D2R, 0.6) || !farFrom(d, trees, 0.9 * D2R)) continue;
      flowers.push({ d, color: rng() < 0.78 ? main : alt });
      placed++;
    }
  }
  for (const d of sample(160, 3000, (dd) => isClear(dd, 0.6 * D2R, 2.4 * D2R, 0.6))) flowers.push({ d, color: biomeColor(d, 'flowers', FLOWER_COLORS) });
  const petalGeo = merge([0, 1, 2, 3, 4].map((k) => {
    const a = (k / 5) * Math.PI * 2;
    return new THREE.CircleGeometry(0.08, 7).rotateX(-Math.PI / 2).scale(1, 1, 0.72).rotateZ(0.3).translate(0.08, 0.34, 0).rotateY(a);
  }));
  const stemGeo = merge([new THREE.CylinderGeometry(0.014, 0.018, 0.34, 5).translate(0, 0.17, 0), bead(0.06, 0.05, 0.1, 0, 1, 0.3, 0.6)]);
  const centerGeo = bead(0.042, 0, 0.35, 0, 1, 0.7, 1);
  const flowerM = flowers.map((f) => placeMatrix(f.d, range(0.8, 1.35), rng() * 7, -0.02));
  instanced(petalGeo, soft('#ffffff', { roughness: 0.6, side: THREE.DoubleSide }), flowerM, { colors: flowers.map((f) => f.color), shadow: false });
  instanced(stemGeo, soft('#4f9d3c'), flowerM, { shadow: false });
  instanced(centerGeo, soft('#ffcf33', { emissive: '#ffb000', emissiveIntensity: 0.25 }), flowerM, { shadow: false });

  // ---------------- Mushrooms (little red & white clusters) ----------------
  const shroomSpots = sample(16, 2000, (d) => isClear(d, 1.5 * D2R, 2.8 * D2R, 1));
  const shrooms = shroomSpots.flatMap((c) => [0, 1, 2].map(() => ({ d: near(c, 0.7 * D2R), s: range(0.6, 1.3) })));
  const mStem = merge([new THREE.CylinderGeometry(0.045, 0.06, 0.2, 8).translate(0, 0.1, 0)]);
  const mCap = new THREE.SphereGeometry(0.15, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.85, 1).translate(0, 0.17, 0);
  const mDots = merge([[0, 0.3, 0], [0.09, 0.25, 0.04], [-0.07, 0.26, -0.06], [0.02, 0.24, -0.1], [-0.06, 0.24, 0.09]].map(([x, y, z]) => bead(0.026, x, y, z, 1, 0.5, 1)));
  const shroomM = shrooms.map((m) => placeMatrix(m.d, m.s, rng() * 7, -0.01));
  instanced(mStem, soft('#fff6e6'), shroomM);
  instanced(mCap, soft('#ffffff', { roughness: 0.5 }), shroomM, { colors: shrooms.map(() => pick(['#ff4d4d', '#ff4d4d', '#ff8c42', '#c77dff'])) });
  instanced(mDots, soft('#ffffff'), shroomM, { shadow: false });

  // ---------------- Rocks (KayKit), incl. some along the river banks ----------------
  const ROCKS = ['rockA', 'rockB', 'rockC', 'rockD', 'rockE'];
  const rocks = sample(30, 3000, (d) => isClear(d, 3 * D2R, 3.8 * D2R, 1) && farFrom(d, lanterns, 2.5 * D2R) && farFrom(d, trees, 3 * D2R)).map((d) => ({ d, key: pick(ROCKS), s: range(0.7, 1.5), yaw: rng() * 7 }));
  for (const d of sample(18, 6000, (dd) => {
    const s = shore(dd);
    return s > -2.4 && s < -0.9 && isClear(dd, 2 * D2R, 3 * D2R, -9);
  })) rocks.push({ d, key: pick(ROCKS), s: range(0.5, 0.9), yaw: rng() * 7 });
  for (const key of ROCKS) {
    const mine = rocks.filter((r) => r.key === key);
    instanceModel(key, { width: 1.1 }, mine.map((r) => placeMatrix(r.d, r.s, r.yaw, -0.05)));
  }
  rocks.forEach((r) => r.s > 1.05 && colliders.push({ dir: r.d, rad: (0.45 * r.s) / R }));

  // ---------------- Reeds / cattails along the water ----------------
  const reeds = sample(170, 20000, (d) => {
    const s = shore(d);
    return s > -1.7 && s < -0.3 && isClear(d, 1 * D2R, 2.8 * D2R, -9);
  });
  const reedM = reeds.map((d) => {
    dummy.position.copy(d).multiplyScalar(surfaceRadius(d) - 0.05);
    dummy.quaternion.setFromUnitVectors(UP, d);
    dummy.rotateY(rng() * 7);
    dummy.rotateX(range(-0.2, 0.2));
    dummy.scale.setScalar(range(0.7, 1.3));
    dummy.updateMatrix();
    return dummy.matrix.clone();
  });
  const reedGeo = merge([
    new THREE.CylinderGeometry(0.012, 0.02, 0.85, 4).translate(0, 0.42, 0),
    new THREE.CylinderGeometry(0.01, 0.016, 0.6, 4).rotateZ(0.25).translate(0.08, 0.3, 0.03),
    new THREE.ConeGeometry(0.035, 0.45, 4).rotateZ(-0.35).translate(-0.07, 0.24, -0.02),
  ]);
  instanced(reedGeo, soft('#4f9a3a'), reedM, { shadow: false });
  instanced(new THREE.CapsuleGeometry(0.035, 0.12, 3, 8).translate(0, 0.86, 0), soft('#8a5a33'), reedM.filter((_, i) => i % 2 === 0), { shadow: false });

  // ---------------- Lily pads (some flowering) ----------------
  const pads = sample(55, 30000, (d, out) => shore(d) > 1.1 && isClear(d, 0, 3.4 * D2R, -99) && farFrom(d, out, 0.9 * D2R));
  const padGeo = new THREE.CircleGeometry(0.3, 18, 0.35, Math.PI * 2 - 0.7).rotateX(-Math.PI / 2);
  const padM = pads.map((d) => placeMatrix(d, range(0.7, 1.3), rng() * 7, 0.012, WATER_R));
  instanced(padGeo, soft('#5cc04a', { side: THREE.DoubleSide, roughness: 0.6 }), padM, { shadow: false, colors: pads.map(() => pick(['#5cc04a', '#6fd257', '#4aa83f'])) });
  const lotus = padM.filter((_, i) => i % 3 === 0);
  instanced(merge([0, 1, 2, 3, 4, 5].map((k) => bead(0.07, Math.cos((k * Math.PI) / 3) * 0.06, 0.06, Math.sin((k * Math.PI) / 3) * 0.06, 0.6, 1, 0.6))).translate(0.05, 0, 0.04), soft('#ff9ec7', { roughness: 0.5 }), lotus, { shadow: false });

  // ---------------- Grass tufts ----------------
  const tufts = sample(520, 6000, (d) => isClear(d, 0.4 * D2R, 2.3 * D2R, 0.5));
  const tuftGeo = merge([
    new THREE.ConeGeometry(0.05, 0.34, 4).translate(0, 0.16, 0),
    new THREE.ConeGeometry(0.04, 0.26, 4).rotateZ(0.35).translate(0.05, 0.12, 0),
    new THREE.ConeGeometry(0.04, 0.28, 4).rotateZ(-0.35).translate(-0.05, 0.12, 0.02),
  ]);
  instanced(tuftGeo, soft('#ffffff', { roughness: 0.9 }), tufts.map((d) => placeMatrix(d, range(0.7, 1.3), rng() * 7, -0.02)), {
    shadow: false,
    colors: tufts.map((d) => {
      const { biome, k } = biomeAt(d);
      const green = new THREE.Color(pick(['#5fb543', '#6fc44c', '#84d35a', '#4fa53b']));
      return biome ? green.lerp(biome.color, k * 0.6) : green;
    }),
  });

  // ---------------- Bridges: wooden plank bridges wherever a path crosses water ----------------
  const plankGeo = new RoundedBoxGeometry(1.6, 0.09, 0.27, 2, 0.03);
  const WOOD = ['#b77d4b', '#c98d57', '#a56d3f'].map((c) => soft(c, { roughness: 0.85 }));
  const postGeo = new THREE.CylinderGeometry(0.055, 0.065, 0.62, 8).translate(0, 0.31, 0);
  const railMat = soft('#8a5a33');
  const tmpA = new THREE.Vector3();
  for (const p of paths) {
    const N = 400;
    const samples = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const d = p.a.clone().applyAxisAngle(p.n, p.len * t).normalize();
      samples.push({ d, s: shore(d) });
    }
    // contiguous runs that touch water
    let i = 0;
    while (i <= N) {
      if (samples[i].s <= -1.2) {
        i++;
        continue;
      }
      let j = i;
      while (j <= N && samples[j].s > -1.2) j++;
      buildBridge(p, (i / N) * p.len - 0.35 / R, ((j - 1) / N) * p.len + 0.35 / R);
      i = j;
    }
  }
  function buildBridge(p, a0, a1) {
    const bridge = new THREE.Group();
    const len = (a1 - a0) * R;
    const steps = Math.max(4, Math.round(len / 0.3));
    const posts = { l: [], r: [] };
    const pointAt = (a) => p.a.clone().applyAxisAngle(p.n, a).normalize();
    for (let k = 0; k <= steps; k++) {
      const a = a0 + ((a1 - a0) * k) / steps;
      const d = pointAt(a);
      const tangent = new THREE.Vector3().crossVectors(p.n, d).normalize();
      const plank = new THREE.Mesh(plankGeo, WOOD[k % 3]);
      plank.position.copy(d).multiplyScalar(deckRadius(d) - 0.05);
      plank.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(d, tangent), d, tangent));
      plank.rotateY((rng() - 0.5) * 0.06);
      plank.castShadow = plank.receiveShadow = true;
      bridge.add(plank);
      if (k % 3 === 0 || k === steps) {
        for (const side of ['l', 'r']) {
          const x = side === 'l' ? -0.78 : 0.78;
          const post = new THREE.Mesh(postGeo, railMat);
          post.position.copy(plank.position).add(tmpA.set(x, 0, 0).applyQuaternion(plank.quaternion));
          post.quaternion.copy(plank.quaternion);
          post.castShadow = true;
          bridge.add(post);
          posts[side].push(post.position.clone().addScaledVector(d, 0.56));
        }
      }
    }
    for (const side of ['l', 'r']) {
      const pts = posts[side];
      for (let k = 0; k < pts.length - 1; k++) {
        const A = pts[k];
        const B = pts[k + 1];
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, A.distanceTo(B), 6), railMat);
        rail.position.copy(A).add(B).multiplyScalar(0.5);
        rail.quaternion.setFromUnitVectors(UP, tmpA.copy(B).sub(A).normalize());
        rail.castShadow = true;
        bridge.add(rail);
      }
    }
    group.add(mergeStatic(bridge));
  }

  // ---------------- Puffy clouds ----------------
  const cloudShapes = [
    merge([ball(1, 0, 0, 0), ball(0.75, 1.1, -0.15, 0.1), ball(0.8, -1.05, -0.1, -0.1), ball(0.6, 0.45, 0.55, 0), ball(0.55, 1.9, -0.35, 0)]),
    merge([ball(0.9, 0, 0, 0), ball(0.7, 0.95, -0.1, 0.2), ball(0.65, -0.9, -0.15, 0), ball(0.5, -0.2, 0.55, 0.1)]),
    merge([ball(0.8, 0, 0, 0), ball(0.6, 0.8, -0.1, 0), ball(0.55, -0.75, -0.12, 0.1)]),
  ];
  // Rainbow over the big lake
  const rainbow = new THREE.Group();
  const RAIN = ['#ff5a6a', '#ff9d3d', '#ffe14d', '#5fe07a', '#4db8ff', '#a77bff'];
  const rainMats = RAIN.map((c, i) => {
    const m = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.6, depthWrite: false });
    rainbow.add(new THREE.Mesh(new THREE.TorusGeometry(4.6 - i * 0.19, 0.1, 8, 64, Math.PI), m));
    return m;
  });
  rainbow.position.copy(LAKES[0].dir).multiplyScalar(R - 0.8);
  rainbow.quaternion.setFromUnitVectors(UP, LAKES[0].dir);
  rainbow.rotateY(0.5);
  group.add(rainbow);

  const cloudMat = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#e8f3ff', emissiveIntensity: 0.45, roughness: 1 });
  const clouds = new THREE.Group();
  for (let i = 0; i < 18; i++) {
    const c = new THREE.Mesh(pick(cloudShapes), cloudMat);
    const d = randDir();
    c.position.copy(d).multiplyScalar(R + range(11, 15));
    c.quaternion.setFromUnitVectors(UP, d);
    c.rotateY(rng() * 7);
    c.scale.setScalar(range(0.8, 1.5));
    c.scale.y *= 0.8;
    c.userData.size = c.scale.x;
    clouds.add(c);
  }
  const cloudAxis = new THREE.Vector3(0.3, 1, 0.2).normalize();
  group.add(clouds);
  const cloudPos = new THREE.Vector3();
  updaters.push((t, dt, camPos) => {
    clouds.rotateOnAxis(cloudAxis, dt * 0.018);
    // A cloud drifting right past the camera shrinks away instead of blocking the view
    for (const c of clouds.children) {
      const k = THREE.MathUtils.smoothstep(c.getWorldPosition(cloudPos).distanceTo(camPos), 5, 11);
      c.visible = k > 0.02;
      c.scale.setScalar(c.userData.size * Math.max(k, 0.02));
    }
  });

  // ---------------- Floating sparkles (fireflies / pollen) ----------------
  const SPARKS = 170;
  const sparkBase = [];
  const sparkPos = new Float32Array(SPARKS * 3);
  for (const d of sample(SPARKS, 6000, (dd) => shore(dd) < 2 && isClear(dd, -1, 0, -99))) {
    sparkBase.push({ d, h: range(0.4, 2.6), ph: rng() * 7, sp: range(0.3, 0.8), t1: randDir().cross(d).normalize() });
  }
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  const sparks = new THREE.Points(
    sparkGeo,
    new THREE.PointsMaterial({ size: 0.26, map: radialTexture('rgba(255,250,200,1)', 'rgba(255,240,150,0)'), color: '#fff3a8', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  sparks.frustumCulled = false;
  group.add(sparks);
  const sp = new THREE.Vector3();
  updaters.push((t) => {
    sparkBase.forEach((s, i) => {
      sp.copy(s.d).applyAxisAngle(s.t1, Math.sin(t * s.sp * 0.5 + s.ph) * 0.02);
      sp.multiplyScalar(R + s.h + Math.sin(t * s.sp + s.ph) * 0.35);
      sp.toArray(sparkPos, i * 3);
    });
    sparkGeo.attributes.position.needsUpdate = true;
  });

  // ---------------- Sky: stars, moon, atmosphere glow ----------------
  const starPos = new Float32Array(900 * 3);
  for (let i = 0; i < 900; i++) randDir().multiplyScalar(180 + rng() * 140).toArray(starPos, i * 3);
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({ color: '#ffffff', size: 2.2, transparent: true, opacity: 0.6, map: radialTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)'), depthWrite: false });
  group.add(new THREE.Points(starGeo, starMat));

  const moon = new THREE.Mesh(
    new THREE.IcosahedronGeometry(6, 5),
    new THREE.MeshStandardMaterial({ color: '#fff4d6', emissive: '#ffe7a8', emissiveIntensity: 0.55, roughness: 1 }),
  );
  group.add(moon);
  updaters.push((t) => {
    moon.position.set(Math.cos(t * 0.03) * 165, Math.sin(t * 0.03) * 60, Math.sin(t * 0.03) * 150); // stays beyond the farthest camera
    moon.rotation.y = t * 0.05;
  });

  const atmosphere = new THREE.Mesh(
    new THREE.SphereGeometry(R * 1.22, 64, 32),
    new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color('#8fdcff') } },
      vertexShader: `varying vec3 vN; varying vec3 vV;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 uColor; varying vec3 vN; varying vec3 vV;
        void main(){ float k = smoothstep(0.0, 0.62, abs(dot(vN, vV))); k = k * k * 0.75; gl_FragColor = vec4(uColor * k, k); }`,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
  );
  group.add(atmosphere);

  return {
    group,
    colliders,
    patches,
    lanterns,
    /** Time of day: `night` 0..1 plus colours blended by sky.js */
    setMood(m) {
      starMat.opacity = m.stars;
      cloudMat.color.copy(m.cloud);
      cloudMat.emissive.copy(m.cloudGlow);
      atmosphere.material.uniforms.uColor.value.copy(m.atmosphere);
      haloMat.opacity = m.night * 0.85;
      halos.visible = m.night > 0.02;
      poolMat.opacity = m.night * 0.5;
      if (pools) pools.visible = m.night > 0.02;
      sparks.material.size = 0.24 + m.night * 0.14;
      rainMats.forEach((r) => (r.opacity = 0.6 * (1 - m.night * 0.75)));
    },
    update: (t, dt, camPos) => updaters.forEach((u) => u(t, dt, camPos)),
  };
}
