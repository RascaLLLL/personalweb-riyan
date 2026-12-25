import * as THREE from 'three';
import { R, D2R, WATER_R, LAKES, surfaceRadius, isClear, shore, riverLat, dirFromLatLon, stepOnSphere, pathDist } from './planet.js';
import { ball, merge, mergeStatic, soft } from './nature.js';
import { mulberry32 } from './helpers.js';

const _x = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();

/** Stand `obj` at direction `n` (radius r), facing tangent `f`. */
function orient(obj, n, f, r) {
  obj.position.copy(n).multiplyScalar(r);
  _x.crossVectors(n, f).normalize();
  _m.makeBasis(_x, n, _v.crossVectors(_x, n));
  obj.quaternion.setFromRotationMatrix(_m);
}

function add(parent, geo, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  return m;
}
const BLACK = soft('#1d1a1c', { roughness: 0.3 });
const WHITE = soft('#ffffff', { roughness: 0.4 });
function eyes(head, x, y, z, r = 0.03) {
  for (const s of [-1, 1]) add(head, ball(r, s * x, y, z, 1, 1, 0.6, 1), BLACK);
}
function pivotLeg(parent, x, y, z, len, radius, material) {
  const p = new THREE.Group();
  p.position.set(x, y, z);
  add(p, new THREE.CylinderGeometry(radius, radius * 0.9, len, 8).translate(0, -len / 2, 0), material);
  parent.add(p);
  return p;
}

// ======================================================================
// Animal models (feet at y = 0, facing +Z)
// ======================================================================
function makeSheep() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const wool = soft('#fdf9f1', { roughness: 0.95 });
  const face = soft('#3e3437');
  add(body, merge([ball(0.36, 0, 0.58, 0, 1.05, 0.92, 1.25), ball(0.24, 0.2, 0.7, 0.18), ball(0.24, -0.2, 0.7, 0.18), ball(0.24, 0.2, 0.68, -0.2), ball(0.24, -0.2, 0.68, -0.2), ball(0.22, 0, 0.86, 0), ball(0.2, 0, 0.62, -0.42)]), wool);
  const head = new THREE.Group();
  head.position.set(0, 0.72, 0.44);
  body.add(head);
  add(head, ball(0.16, 0, -0.02, 0.07, 0.9, 1, 1.3), face);
  add(head, ball(0.12, 0, 0.11, -0.02, 1.25, 0.7, 1), wool);
  for (const s of [-1, 1]) add(head, ball(0.065, s * 0.17, 0.02, -0.01, 1.7, 0.55, 0.9), face);
  for (const s of [-1, 1]) add(head, ball(0.034, s * 0.075, 0.04, 0.2, 1, 1, 0.7, 1), WHITE);
  eyes(head, 0.08, 0.04, 0.225, 0.018);
  const legs = [[0.17, 0.22], [-0.17, -0.22], [-0.17, 0.22], [0.17, -0.22]].map(([x, z]) => pivotLeg(root, x, 0.4, z, 0.4, 0.05, face));
  return { root, body, head, legs, scale: 0.95 };
}

const BUNNY_FUR = ['#fdfbf7', '#d9b38c', '#bdb6ae', '#f4e1c8'];
function makeBunny(rng) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const fur = soft(BUNNY_FUR[Math.floor(rng() * BUNNY_FUR.length)], { roughness: 0.9 });
  add(body, ball(0.2, 0, 0.22, -0.02, 1, 0.95, 1.2), fur);
  add(body, ball(0.07, 0, 0.27, -0.25), WHITE);
  for (const s of [-1, 1]) add(body, ball(0.065, s * 0.11, 0.05, 0.08, 0.9, 0.5, 1.5), fur);
  const head = new THREE.Group();
  head.position.set(0, 0.38, 0.17);
  body.add(head);
  add(head, ball(0.14, 0, 0, 0.02, 1, 0.95, 1.05), fur);
  for (const s of [-1, 1]) {
    const ear = add(head, ball(0.05, 0, 0.17, 0, 0.75, 2.6, 0.45), fur);
    ear.position.x = s * 0.06;
    ear.rotation.z = s * -0.18;
    const inner = add(head, ball(0.03, 0, 0.17, 0.018, 0.6, 2.2, 0.3), soft('#ffb3c7'));
    inner.position.x = s * 0.06;
    inner.rotation.z = s * -0.18;
  }
  eyes(head, 0.075, 0.03, 0.12, 0.022);
  add(head, ball(0.022, 0, -0.02, 0.155), soft('#ff8fab'));
  return { root, body, head, legs: [], hop: true, scale: 1.1 };
}

function makeChicken() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const feather = soft('#fffaf2', { roughness: 0.9 });
  const red = soft('#ff4d4d');
  const orange = soft('#ffa53d');
  add(body, ball(0.2, 0, 0.32, 0, 1, 0.95, 1.2), feather);
  add(body, ball(0.11, 0, 0.45, -0.21, 0.7, 1.1, 0.8), feather);
  for (const s of [-1, 1]) add(body, ball(0.11, s * 0.18, 0.33, -0.02, 0.35, 0.8, 1.2), feather);
  const head = new THREE.Group();
  head.position.set(0, 0.52, 0.16);
  body.add(head);
  add(head, ball(0.11, 0, 0, 0), feather);
  add(head, ball(0.05, 0, 0.11, -0.01, 0.45, 1, 1.5), red);
  add(head, ball(0.03, 0, -0.07, 0.08, 0.7, 1.2, 0.7), red);
  add(head, new THREE.ConeGeometry(0.035, 0.09, 8).rotateX(Math.PI / 2).translate(0, -0.01, 0.13), orange);
  eyes(head, 0.065, 0.025, 0.08, 0.018);
  const legs = [-0.07, 0.07].map((x) => pivotLeg(root, x, 0.16, 0.02, 0.16, 0.018, orange));
  return { root, body, head, legs, peck: true, scale: 0.95 };
}

function makeDuck(color, scale = 1) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const plume = soft(color, { roughness: 0.6 });
  add(body, ball(0.17, 0, 0.1, 0, 1, 0.75, 1.35), plume);
  add(body, ball(0.07, 0, 0.17, -0.22, 0.7, 0.6, 1.1).rotateX(-0.5), plume);
  const head = new THREE.Group();
  head.position.set(0, 0.29, 0.15);
  body.add(head);
  add(head, ball(0.1, 0, 0, 0), plume);
  add(head, ball(0.05, 0, -0.025, 0.1, 1.1, 0.45, 1.3), soft('#ff9a2e'));
  eyes(head, 0.06, 0.03, 0.07, 0.016);
  root.scale.setScalar(scale);
  return { root, body, head };
}

function makeFish() {
  const g = new THREE.Group();
  const scale = soft('#ff8c42', { roughness: 0.3, emissive: '#ff5a00', emissiveIntensity: 0.15 });
  add(g, ball(0.11, 0, 0, 0, 0.55, 0.85, 1.5), scale);
  add(g, new THREE.ConeGeometry(0.09, 0.14, 4).rotateX(-Math.PI / 2).scale(0.3, 1, 1).translate(0, 0, -0.2), scale);
  return g;
}

const WING_COLORS = ['#ff7eb6', '#ffd23f', '#7ec8ff', '#ffffff', '#ff9f43', '#b28dff', '#8cf27a'];
function makeButterfly(color) {
  const g = new THREE.Group();
  add(g, new THREE.CapsuleGeometry(0.018, 0.12, 3, 6).rotateX(Math.PI / 2), BLACK);
  const wingGeo = merge([new THREE.CircleGeometry(0.1, 14).scale(1.1, 1.3, 1).translate(0.1, 0.05, 0), new THREE.CircleGeometry(0.075, 12).translate(0.08, -0.08, 0)]).rotateX(-Math.PI / 2);
  const m = soft(color, { side: THREE.DoubleSide, roughness: 0.5, emissive: color, emissiveIntensity: 0.25 });
  const left = new THREE.Mesh(wingGeo, m);
  const right = new THREE.Mesh(wingGeo, m);
  right.scale.x = -1;
  g.add(left, right);
  return { root: g, left, right };
}

function makeBird() {
  const g = new THREE.Group();
  const white = soft('#ffffff', { roughness: 0.6 });
  add(g, ball(0.12, 0, 0, 0, 0.8, 0.7, 1.6), white);
  add(g, ball(0.08, 0, 0.05, 0.17), white);
  add(g, new THREE.ConeGeometry(0.025, 0.07, 6).rotateX(Math.PI / 2).translate(0, 0.04, 0.27), soft('#ffa53d'));
  const wings = [-1, 1].map((s) => {
    const p = new THREE.Group();
    p.position.set(s * 0.06, 0.02, 0);
    add(p, ball(0.2, s * 0.18, 0, -0.02, 1, 0.12, 0.45), white);
    g.add(p);
    return p;
  });
  g.scale.setScalar(1.3);
  return { root: g, wings };
}

function makeBalloon(a, b) {
  const g = new THREE.Group();
  const env = new THREE.SphereGeometry(1, 24, 16).toNonIndexed();
  const pos = env.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const ca = new THREE.Color(a);
  const cb = new THREE.Color(b);
  for (let i = 0; i < pos.count; i += 3) {
    const cx = pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2);
    const cz = pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2);
    const stripe = Math.floor(((Math.atan2(cx, cz) + Math.PI) / (Math.PI * 2)) * 8) % 2;
    for (let k = 0; k < 3; k++) (stripe ? ca : cb).toArray(col, (i + k) * 3);
  }
  env.setAttribute('color', new THREE.BufferAttribute(col, 3));
  env.scale(1, 1.15, 1);
  add(g, env, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), 0, 0, 0);
  add(g, new THREE.CylinderGeometry(0.42, 0.2, 0.45, 16).translate(0, -1.2, 0), soft(a));
  add(g, new THREE.CylinderGeometry(0.22, 0.18, 0.28, 12).translate(0, -1.85, 0), soft('#9a6338'));
  for (const [x, z] of [[0.17, 0.17], [-0.17, 0.17], [0.17, -0.17], [-0.17, -0.17]]) {
    const rope = add(g, new THREE.CylinderGeometry(0.01, 0.01, 0.5, 4), soft('#6b4a2b'));
    rope.position.set(x * 1.3, -1.52, z * 1.3);
  }
  return g;
}

function heartTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  ctx.translate(64, 70);
  ctx.beginPath();
  ctx.moveTo(0, 38);
  ctx.bezierCurveTo(-60, 0, -48, -52, 0, -24);
  ctx.bezierCurveTo(48, -52, 60, 0, 0, 38);
  ctx.fillStyle = '#ff4d7a';
  ctx.strokeStyle = '#1b1b1b';
  ctx.lineWidth = 8;
  ctx.fill();
  ctx.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ======================================================================
// The living world
// ======================================================================
export function createLife({ patches = [], colliders = [] } = {}, seed = 7) {
  const solids = colliders.map((c) => ({ dir: c.dir, cos: Math.cos(c.rad + 0.3 / R) }));
  const bumps = (d) => solids.some((c) => d.dot(c.dir) > c.cos);
  const rng = mulberry32(seed);
  const range = (a, b) => a + rng() * (b - a);
  const group = new THREE.Group();
  const updaters = [];
  const pickables = [];
  const tangentOf = (n) => _v.set(rng() - 0.5, rng() - 0.5, rng() - 0.5).cross(n).normalize().clone();

  /** A clear spot within `rad` of (lat, lon). */
  function spotNear(lat, lon, rad, tries = 400) {
    const c = dirFromLatLon(lat, lon);
    for (let i = 0; i < tries; i++) {
      const d = stepOnSphere(c, tangentOf(c), Math.sqrt(rng()) * rad * D2R);
      if (isClear(d, 1.2 * D2R, 2.6 * D2R, 1.2) && !bumps(d)) return d;
    }
    return null;
  }

  // ---------- Walking animals ----------
  const walkers = [];
  function addWalker(model, home, opts) {
    if (!home) return;
    const s = {
      ...opts,
      model,
      home,
      n: home.clone(),
      f: tangentOf(home),
      mode: 'idle',
      timer: range(0, 3),
      turn: 0,
      speed: 0,
      phase: rng() * 6,
      jump: 0,
    };
    mergeStatic(model.root);
    model.root.scale.setScalar(model.scale ?? 1);
    model.root.traverse((o) => (o.userData.critter = s));
    group.add(model.root);
    pickables.push(model.root);
    walkers.push(s);
  }

  const sheepHomes = [[37, 45, 4], [-18, 95, 3], [36, 200, 3]];
  for (const [lat, lon, count] of sheepHomes) {
    const c = spotNear(lat, lon, 4);
    for (let i = 0; i < count; i++) addWalker(makeSheep(), c && (spotNear(lat, lon, 4) ?? c), { speed: 0.55, homeRad: 6 * D2R, graze: true });
  }
  const chickenHome = spotNear(-6, 318, 5);
  for (let i = 0; i < 4; i++) addWalker(makeChicken(), chickenHome, { speed: 0.8, homeRad: 4.5 * D2R, flee: true });
  const bunnySpots = [[20, 150], [-20, 20], [-60, 120], [-58, 300], [40, 300], [16, 260], [-15, 200]];
  for (const [lat, lon] of bunnySpots) addWalker(makeBunny(rng), spotNear(lat, lon, 6), { speed: 1.1, homeRad: 7 * D2R, flee: true });

  const next = new THREE.Vector3();
  const toHome = new THREE.Vector3();
  const away = new THREE.Vector3();
  function updateWalker(s, t, dt, playerPos) {
    const m = s.model;
    s.timer -= dt;
    if (s.flee && playerPos && s.mode !== 'flee' && m.root.position.distanceTo(playerPos) < 2.6) {
      away.copy(m.root.position).sub(playerPos);
      away.addScaledVector(s.n, -away.dot(s.n));
      if (away.lengthSq() > 1e-6) s.f.copy(away.normalize());
      s.mode = 'flee';
      s.timer = 1.3;
    }
    if (s.timer < 0) {
      if (s.mode === 'walk' || s.mode === 'flee') {
        s.mode = s.graze && rng() < 0.6 ? 'graze' : s.peck && rng() < 0.6 ? 'peck' : 'idle';
        s.timer = range(1.5, 4.5);
      } else {
        s.mode = 'walk';
        s.timer = range(1.5, 4.5);
        s.turn = range(-0.9, 0.9);
      }
    }
    const moving = s.mode === 'walk' || s.mode === 'flee';
    const target = moving ? s.speed * (s.mode === 'flee' ? 2.6 : 1) : 0;
    s.v = (s.v ?? 0) + (target - (s.v ?? 0)) * Math.min(1, dt * 5);
    if (s.v > 0.01) {
      if (s.mode === 'walk') s.f.applyAxisAngle(s.n, s.turn * dt);
      if (s.n.angleTo(s.home) > s.homeRad) {
        toHome.copy(s.home).addScaledVector(s.n, -s.home.dot(s.n)).normalize();
        s.f.lerp(toHome, Math.min(1, dt * 2)).normalize();
      }
      stepOnSphere(s.n, s.f, (s.v * dt) / R, next);
      if (!isClear(next, 0.4 * D2R, -1, 0.5) || bumps(next)) s.f.applyAxisAngle(s.n, Math.PI * range(0.6, 1.2));
      else s.n.copy(next);
      s.f.addScaledVector(s.n, -s.f.dot(s.n)).normalize();
    }
    s.phase += dt * (2 + s.v * 9);
    // Pose
    let lift = 0;
    if (m.hop) {
      const hop = s.v > 0.05 ? Math.abs(Math.sin(s.phase * 1.4)) * 0.28 * Math.min(1, s.v * 2) : 0;
      lift = hop;
      m.body.rotation.x = -hop * 0.8;
      m.head.rotation.x = s.mode === 'idle' ? Math.sin(t * 6 + s.phase) * 0.06 : 0;
    } else {
      const sw = Math.sin(s.phase * 1.5) * Math.min(1, s.v * 1.6);
      m.legs.forEach((l, i) => (l.rotation.x = sw * 0.6 * (i % 2 ? -1 : 1)));
      m.body.position.y = Math.abs(sw) * 0.03;
      const down = s.mode === 'graze' ? 0.55 : s.mode === 'peck' ? (Math.sin(t * 9 + s.phase) > 0.3 ? 0.7 : 0.1) : 0;
      m.head.rotation.x += (down - m.head.rotation.x) * Math.min(1, dt * 8);
    }
    if (s.jump > 0) {
      s.jump = Math.max(0, s.jump - dt);
      lift += Math.sin((1 - s.jump / 0.6) * Math.PI) * 0.45;
    }
    orient(m.root, s.n, s.f, surfaceRadius(s.n) - 0.02 + lift);
  }

  // ---------- Ducks: families paddling along the river and around a lake ----------
  const ducks = [];
  /** speed in world units/s along a closed loop of length `circ`. */
  function duckFamily(pathFn, circ, speed, offset) {
    const mom = makeDuck('#ffffff', 1.05);
    const kids = [0, 1, 2].map(() => makeDuck('#ffd84d', 0.55));
    const all = [mom, ...kids];
    all.forEach((d, i) => {
      group.add(mergeStatic(d.root));
      d.root.traverse((o) => (o.userData.critter = d));
      d.jump = 0;
      ducks.push({ d, pathFn, circ, speed, offset, lag: i === 0 ? 0 : 0.45 + i * 0.5, i });
    });
    pickables.push(mom.root, ...kids.map((k) => k.root));
  }
  const river = (u) => {
    const lon = u * 360;
    return dirFromLatLon(riverLat(lon) + Math.sin(u * 40) * 0.5, lon);
  };
  const lakeLoop = (L, k) => {
    const t1 = new THREE.Vector3(0, 1, 0).cross(L.dir).normalize();
    const t2 = new THREE.Vector3().crossVectors(L.dir, t1);
    return (u) => {
      const a = u * Math.PI * 2;
      return L.dir.clone().multiplyScalar(Math.cos(L.rad * k)).addScaledVector(t1.clone().multiplyScalar(Math.cos(a)).addScaledVector(t2, Math.sin(a)), Math.sin(L.rad * k)).normalize();
    };
  };
  const riverLen = 2 * Math.PI * R * Math.cos(28 * D2R);
  duckFamily(river, riverLen, 0.6, 0.1);
  duckFamily(river, riverLen, -0.5, 0.55);
  duckFamily(lakeLoop(LAKES[0], 0.5), 2 * Math.PI * R * Math.sin(LAKES[0].rad * 0.5), 0.3, 0);
  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  function updateDucks(t, dt) {
    for (const k of ducks) {
      const u = k.offset + (t * k.speed - Math.sign(k.speed) * k.lag) / k.circ;
      pA.copy(k.pathFn(u));
      pB.copy(k.pathFn(u + Math.sign(k.speed) * 0.002));
      const f = pB.sub(pA);
      f.addScaledVector(pA, -f.dot(pA)).normalize();
      let lift = Math.sin(t * 3 + k.i) * 0.015;
      if (k.d.jump > 0) {
        k.d.jump = Math.max(0, k.d.jump - dt);
        lift += Math.sin((1 - k.d.jump / 0.6) * Math.PI) * 0.35;
      }
      orient(k.d.root, pA, f, WATER_R - 0.03 + lift);
      k.d.head.rotation.x = Math.sin(t * 2 + k.i * 1.7) * 0.15;
    }
  }

  // ---------- Fish jumping out of the water ----------
  const waterSpots = [];
  for (let i = 0; i < 6000 && waterSpots.length < 60; i++) {
    const d = new THREE.Vector3(rng() * 2 - 1, rng() * 2 - 1, rng() * 2 - 1).normalize();
    if (shore(d) > 1.8 && pathDist(d) > 5 * D2R) waterSpots.push(d);
  }
  const fish = mergeStatic(makeFish());
  fish.visible = false;
  group.add(fish);
  const ringMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false });
  const rings = [0, 1].map(() => {
    const r = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.24, 28).rotateX(-Math.PI / 2), ringMat.clone());
    r.visible = false;
    group.add(r);
    return r;
  });
  let jump = null;
  let nextJump = 2;
  function splash(ring, d) {
    orient(ring, d, tangentOf(d), WATER_R + 0.02);
    ring.userData.t = 0;
    ring.visible = true;
  }
  function updateFish(t, dt) {
    nextJump -= dt;
    if (!jump && nextJump < 0 && waterSpots.length) {
      const d = waterSpots[Math.floor(rng() * waterSpots.length)];
      jump = { d, f: tangentOf(d), u: 0 };
      splash(rings[0], d);
    }
    if (jump) {
      jump.u += dt / 0.9;
      const u = Math.min(1, jump.u);
      const d = stepOnSphere(jump.d, jump.f, (u * 0.9) / R, pA);
      fish.visible = true;
      orient(fish, d, jump.f, WATER_R + Math.sin(u * Math.PI) * 0.85);
      fish.rotateX(-Math.cos(u * Math.PI) * 1.1);
      if (jump.u >= 1) {
        splash(rings[1], d.clone());
        fish.visible = false;
        jump = null;
        nextJump = range(1.5, 4);
      }
    }
    for (const r of rings) {
      if (!r.visible) continue;
      r.userData.t += dt;
      const k = r.userData.t / 0.9;
      r.scale.setScalar(1 + k * 3);
      r.material.opacity = Math.max(0, 1 - k);
      if (k >= 1) r.visible = false;
    }
  }

  // ---------- Butterflies around the flower meadows ----------
  const flies = [];
  const homes = patches.length ? patches : [dirFromLatLon(40, 60)];
  for (let i = 0; i < 26; i++) {
    const b = makeButterfly(WING_COLORS[i % WING_COLORS.length]);
    const home = homes[i % homes.length];
    const t1 = tangentOf(home);
    flies.push({ b, home, t1, t2: new THREE.Vector3().crossVectors(home, t1), ph: rng() * 20, sp: range(0.35, 0.6) });
    group.add(b.root);
  }
  const fp = (fl, t, out) => {
    const a = t * fl.sp + fl.ph;
    const u = Math.sin(a) * 0.045 + Math.sin(a * 2.3) * 0.015;
    const v = Math.cos(a * 0.8) * 0.04 + Math.sin(a * 1.7) * 0.012;
    return out.copy(fl.home).addScaledVector(fl.t1, u).addScaledVector(fl.t2, v).normalize();
  };
  function updateFlies(t) {
    for (const fl of flies) {
      fp(fl, t, pA);
      fp(fl, t + 0.05, pB);
      const f = pB.sub(pA);
      f.addScaledVector(pA, -f.dot(pA));
      if (f.lengthSq() < 1e-12) f.copy(fl.t1);
      f.normalize();
      orient(fl.b.root, pA, f, surfaceRadius(pA) + 0.75 + Math.sin(t * 2.1 + fl.ph) * 0.3);
      const flap = Math.sin(t * 22 + fl.ph) * 0.9;
      fl.b.left.rotation.z = flap;
      fl.b.right.rotation.z = -flap;
    }
  }

  // ---------- Birds & hot-air balloons circling the sky ----------
  const flocks = [0, 1].map((k) => {
    const axis = new THREE.Vector3(range(-0.5, 0.5), 1, range(-0.5, 0.5)).normalize();
    if (k) axis.set(1, range(-0.3, 0.3), 0.3).normalize();
    const start = tangentOf(axis);
    const birds = [[0, 0], [-0.5, -0.45], [0.5, -0.45], [-1, -0.9], [1, -0.9]].map(([x, z]) => {
      const b = makeBird();
      group.add(mergeStatic(b.root));
      return { b, x, z, ph: rng() * 6 };
    });
    return { axis, start, birds, speed: k ? -0.07 : 0.09, height: R + (k ? 9.5 : 7.5) };
  });
  const fwd = new THREE.Vector3();
  const side = new THREE.Vector3();
  function updateBirds(t, dt, player, camPos) {
    for (const fl of flocks) {
      pA.copy(fl.start).applyAxisAngle(fl.axis, t * fl.speed);
      fwd.crossVectors(fl.axis, pA).multiplyScalar(Math.sign(fl.speed)).normalize();
      side.crossVectors(pA, fwd).normalize();
      for (const b of fl.birds) {
        pB.copy(pA).multiplyScalar(fl.height).addScaledVector(side, b.x).addScaledVector(fwd, b.z);
        const r = pB.length();
        pB.normalize();
        orient(b.b.root, pB, fwd, r + Math.sin(t * 1.3 + b.ph) * 0.15);
        b.b.root.visible = b.b.root.position.distanceTo(camPos) > 5; // never right in your face
        const flap = Math.sin(t * 9 + b.ph) * 0.7;
        b.b.wings[0].rotation.z = flap;
        b.b.wings[1].rotation.z = -flap;
      }
    }
  }
  const balloons = [
    { g: makeBalloon('#ff5d5d', '#fff3e0'), axis: new THREE.Vector3(0.2, 1, -0.3).normalize(), speed: 0.025, h: R + 10, ph: 0 },
    { g: makeBalloon('#ffd23f', '#4d9bff'), axis: new THREE.Vector3(-0.8, 0.3, 0.5).normalize(), speed: -0.02, h: R + 11.5, ph: 2.5 },
  ];
  for (const b of balloons) {
    b.start = tangentOf(b.axis);
    b.g.scale.setScalar(0.9);
    group.add(b.g);
  }
  function updateBalloons(t, dt, player, camPos) {
    for (const b of balloons) {
      pA.copy(b.start).applyAxisAngle(b.axis, t * b.speed + b.ph).normalize();
      fwd.crossVectors(b.axis, pA).normalize();
      orient(b.g, pA, fwd, b.h + Math.sin(t * 0.6 + b.ph) * 0.4);
      b.g.rotateZ(Math.sin(t * 0.8 + b.ph) * 0.04);
      b.g.visible = b.g.position.distanceTo(camPos) > 7;
    }
  }

  // ---------- Click an animal: it hops and a heart pops up ----------
  const heartMap = heartTexture();
  const hearts = [];
  function poke(object) {
    const critter = object?.userData?.critter;
    if (!critter) return false;
    critter.jump = 0.6;
    const root = critter.model?.root ?? critter.root;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: heartMap, transparent: true, depthWrite: false }));
    s.position.copy(root.position).addScaledVector(root.position.clone().normalize(), 1.1);
    s.scale.setScalar(0.55);
    s.userData = { t: 0, up: root.position.clone().normalize() };
    group.add(s);
    hearts.push(s);
    return true;
  }
  function updateHearts(dt) {
    for (let i = hearts.length - 1; i >= 0; i--) {
      const h = hearts[i];
      h.userData.t += dt;
      h.position.addScaledVector(h.userData.up, dt * 0.9);
      h.material.opacity = Math.max(0, 1 - h.userData.t / 1.3);
      h.scale.setScalar(0.55 + Math.min(0.15, h.userData.t * 0.4));
      if (h.userData.t > 1.3) {
        group.remove(h);
        h.material.dispose();
        hearts.splice(i, 1);
      }
    }
  }

  updaters.push((t, dt, p) => walkers.forEach((w) => updateWalker(w, t, dt, p)), updateDucks, updateFish, updateFlies, updateBirds, updateBalloons, (t, dt) => updateHearts(dt));
  return {
    group,
    pickables,
    poke,
    update: (t, dt, playerPos, camPos) => updaters.forEach((u) => u(t, dt, playerPos, camPos)),
  };
}
