import * as THREE from 'three';
import profile from '../data/profile.json';
import './base.css';
import './style.css';
import * as planetMath from './planet.js';
import { R, D2R, createPlanet, createWater, isWater, stepOnSphere, surfaceRadius } from './planet.js';
import { createNature } from './nature.js';
import { createLife } from './life.js';
import { planStations, buildStations } from './stations.js';
import { createPlayer } from './player.js';
import { createStars, createConfetti } from './quest.js';
import { createSky } from './sky.js';
import { createInput } from './input.js';
import { createUI } from './ui.js';
import { loadAll } from './assets.js';

const isTouch = matchMedia('(pointer: coarse)').matches;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const canvas = document.getElementById('scene');
const { clamp } = THREE.MathUtils;

// ---------- Renderer / scene ----------
// No WebGL? Send visitors to the classic page instead of a blank screen.
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch {
  location.replace('classic.html?reason=webgl');
  throw new Error('WebGL unavailable');
}
let pixelRatio = Math.min(devicePixelRatio, isTouch ? 1.75 : 2);
renderer.setPixelRatio(pixelRatio);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 700);
const ambient = new THREE.AmbientLight();
const sun = new THREE.DirectionalLight();
sun.castShadow = true;
sun.shadow.mapSize.setScalar(isTouch ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 120 });
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.03;
const fill = new THREE.DirectionalLight();
const sky = createSky({ ambient, sun, fill });
scene.add(sky.mesh, ambient, sun, sun.target, fill, fill.target);

// ---------- Progress survives a reload or a trip to the classic page (this tab only) ----------
const store = {
  read() {
    try {
      return JSON.parse(sessionStorage.getItem('planet-progress')) ?? {};
    } catch {
      return {};
    }
  },
  write(patch) {
    try {
      sessionStorage.setItem('planet-progress', JSON.stringify({ ...this.read(), ...patch }));
    } catch {
      /* private mode: progress simply isn't remembered */
    }
  },
};

// ---------- World ----------
const input = createInput();
let world = null;
/** 'intro' (card over a spinning planet) | 'play' (walking) | 'globe' (seen from space) */
let mode = 'intro';

async function init() {
  const start = document.getElementById('start-btn');
  const failed = await loadAll((k) => (start.textContent = `Loading planet… ${Math.round(k * 100)}%`));
  if (failed.length) {
    // Keep going without the missing pieces, but say so (and which files) so it can be fixed.
    const note = document.getElementById('intro-error');
    note.textContent = `Some 3D models couldn't load (${failed.map((f) => f.path.split('/').pop()).join(', ')}), so a few things may be missing. Try refreshing, or open the classic version.`;
    note.classList.remove('hidden');
  }
  // Labels are drawn on canvas, so wait (briefly) for the Lexend font first.
  await Promise.race([document.fonts.load('800 64px Lexend'), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});

  const saved = store.read();
  const defs = planStations(profile);
  const planet = createPlanet();
  const stations = buildStations(defs, profile);
  const water = createWater();
  const decor = createNature();
  const colliders = [...stations.colliders, ...decor.colliders];
  const life = createLife({ patches: decor.patches, colliders });
  const stars = createStars({ colliders, collected: saved.stars ?? [] });
  const confetti = createConfetti();
  const player = createPlayer();
  const pin = createPin();
  scene.add(planet, water, stations.group, decor.group, life.group, stars.group, confetti.mesh, player.root, pin);
  sky.onChange(decor.setMood);
  world = { planet, water, stations, decor, life, stars, confetti, player, pin, colliders };

  world.ui = createUI({
    profile,
    stations: stations.list,
    isTouch,
    visited: saved.visited ?? [],
    onStart: () => {
      mode = 'play';
      entered = 0;
    },
    onTravel: travelTo,
    onOpen: (id, firstVisit) => firstVisit && player.emote(id === 'contact' || id === 'secret' ? 'cheer' : 'wave'),
    onVisited: (ids) => store.write({ visited: ids }),
    onComplete: celebrate,
    onGlobe: toggleGlobe,
    onTime: () => sky.next(),
    onJump: jump,
  });
  world.ui.setStars(stars.count, stars.total);
  world.ui.ready();
  if (import.meta.env.DEV) window.__world = Object.assign(world, { renderer, scene, camera, sky, sun, orbit, look: () => ({ mode, zoom, yaw, lift }), pick, landingSpot, changeZoom, P: planetMath }); // debugging aid, stripped from production builds
}

/** "You are here" marker, only shown from space. */
function createPin() {
  const g = new THREE.Group();
  const lime = new THREE.MeshBasicMaterial({ color: '#ccff00', toneMapped: false });
  const ink = new THREE.MeshBasicMaterial({ color: '#1b1b1b', side: THREE.BackSide });
  const cone = new THREE.ConeGeometry(0.75, 1.5, 20).rotateX(Math.PI).translate(0, 0.75, 0);
  const ball = new THREE.SphereGeometry(0.75, 20, 14).translate(0, 1.6, 0);
  g.add(new THREE.Mesh(cone, lime), new THREE.Mesh(ball, lime), new THREE.Mesh(cone.clone().scale(1.22, 1.12, 1.22).translate(0, -0.1, 0), ink), new THREE.Mesh(ball.clone().translate(0, -1.6, 0).scale(1.2, 1.2, 1.2).translate(0, 1.6, 0), ink));
  g.visible = false;
  return g;
}

function celebrate() {
  const { player, confetti } = world;
  player.emote('cheer');
  for (let i = 0; i < 4; i++) setTimeout(() => confetti.burst(player.root.position.clone().addScaledVector(player.state.n, 2.2), 55, 6.5), i * 350);
}

function jump() {
  if (mode === 'play' && !world.ui.blocking) world.player.jump();
}

// ---------- Camera ----------
let entered = 0; // seconds since the current camera mode began (eases the first moments)
let zoom = 1; // walking: smoothed value of zoomTo
let zoomTo = 1;
let yaw = 0; // walking: drag to look around, springs back when you move
let lift = 0; // walking: raises the camera over trees/houses standing in the way
const ZOOM = { min: 0.55, max: 1.8 };
const SPACE = { min: 0.6, max: 1.45 };
const orbit = { q: new THREE.Quaternion(), zoom: 1, zoomTo: 1, vx: 0, vy: 0 };
const cam = { look: new THREE.Vector3(0, 3, 0), up: new THREE.Vector3(0, 1, 0) };
const desired = new THREE.Vector3();
const lookT = new THREE.Vector3();
const upT = new THREE.Vector3();
const back = new THREE.Vector3();
const vA = new THREE.Vector3();
const vB = new THREE.Vector3();
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const qA = new THREE.Quaternion();

/** Distance at which a ball of radius `r` just fits the screen, whatever its shape. */
function fitDistance(r) {
  const v = (camera.fov * D2R) / 2;
  const h = Math.atan(Math.tan(v) * camera.aspect);
  return r / Math.sin(Math.min(v, h));
}

/** Move toward a pose around the planet (never through it): angle and height ease separately. */
function easeCamera(k) {
  const r0 = camera.position.length();
  const r1 = desired.length();
  vA.copy(camera.position).normalize();
  vB.copy(desired).normalize();
  const angle = vA.angleTo(vB);
  if (angle > 1e-6) {
    upT.normalize();
    back.crossVectors(vA, vB);
    if (back.lengthSq() < 1e-8) back.crossVectors(vA, Math.abs(vA.y) < 0.9 ? Y : X); // exactly opposite: any way round
    vA.applyAxisAngle(back.normalize(), angle * k);
  }
  camera.position.copy(vA).multiplyScalar(r0 + (r1 - r0) * k);
  cam.look.lerp(lookT, k);
  cam.up.lerp(upT, k);
  if (cam.up.lengthSq() < 1e-4) cam.up.copy(upT);
  cam.up.normalize();
  camera.up.copy(cam.up);
  camera.lookAt(cam.look);
}

function introCamera(t) {
  const a = t * (calm ? 0.02 : 0.12);
  const dist = fitDistance(25);
  camera.position.set(Math.sin(a) * 0.9, 0.43, Math.cos(a) * 0.9).multiplyScalar(dist);
  cam.look.set(0, 0, 0);
  cam.up.set(0, 1, 0);
  camera.up.copy(cam.up);
  camera.lookAt(cam.look);
}

function walkCamera(dt, inp, snap = false) {
  const { n, f, air } = world.player.state;
  zoom += (zoomTo - zoom) * (snap ? 1 : 1 - Math.exp(-9 * dt));
  if ((inp?.forward || inp?.turn) && !dragging()) yaw *= Math.exp(-3.5 * dt);
  back.copy(f).applyAxisAngle(n, yaw);
  // Ground position without the jump, so hopping doesn't shake the whole view
  vA.copy(world.player.root.position).addScaledVector(n, -air * 0.75);
  desired.copy(vA).addScaledVector(n, 6.6 * zoom + 1 + lift).addScaledVector(back, -8.2 * zoom);
  lookT.copy(vA).addScaledVector(n, 1.5).addScaledVector(back, 2.4);
  upT.copy(n);

  // Something tall between the camera and the explorer? Rise above it.
  let need = 0;
  for (const part of [0.55, 1]) {
    vB.copy(vA).addScaledVector(back, -8.2 * zoom * part).normalize();
    for (const c of world.colliders) {
      const size = c.rad * R;
      if (size < 0.28) continue;
      const gap = vB.angleTo(c.dir) * R - size;
      if (gap < 1.3) need = Math.max(need, Math.min(1, (1.3 - gap) / 1.3) * (size > 0.9 ? 3.4 : 2));
    }
  }
  lift += (need - lift) * (snap ? 1 : 1 - Math.exp(-2.2 * dt));

  entered += dt;
  easeCamera(snap ? 1 : 1 - Math.exp(-(entered < 2.5 ? 1.6 + entered : 4.5) * dt));
}

function globeCamera(dt) {
  entered += dt;
  orbit.zoom += (orbit.zoomTo - orbit.zoom) * (1 - Math.exp(-8 * dt));
  // Arrow keys / WASD spin the planet too
  const inp = world.ui.blocking ? STILL : input.state();
  if (inp.turn || inp.forward) {
    orbit.vx = -inp.turn * 1.3;
    orbit.vy = -inp.forward * 1.3;
  }
  if (!dragging()) {
    spin(orbit.vx * dt, orbit.vy * dt);
    const slow = Math.exp(-2.4 * dt);
    orbit.vx *= slow;
    orbit.vy *= slow;
    idle += dt;
    if (!calm && idle > 4) spin(0.07 * dt * Math.min(1, idle - 4), 0); // gentle showcase spin
  }
  desired.copy(Z).applyQuaternion(orbit.q).multiplyScalar(fitDistance(camera.aspect < 0.8 ? 21 : 25.5) * orbit.zoom);
  lookT.set(0, 0, 0);
  upT.copy(Y).applyQuaternion(orbit.q);
  easeCamera(1 - Math.exp(-(entered < 1.6 ? 3 + entered * 3 : 14) * dt));
}
let idle = 0;
/** Rotate the view around the planet; no poles, so it can be turned every which way. */
function spin(dx, dy) {
  orbit.q.multiply(qA.setFromAxisAngle(Y, dx)).multiply(qA.setFromAxisAngle(X, dy)).normalize();
}

function updateLights() {
  if (mode !== 'play') {
    // Light comes from over the viewer's shoulder, so the side you look at is always bright
    vA.copy(camera.position).normalize();
    back.crossVectors(cam.up, vA).normalize();
    sun.position.copy(vA).multiplyScalar(0.85).addScaledVector(cam.up, 0.38).addScaledVector(back, 0.36).normalize().multiplyScalar(62);
    sun.target.position.set(0, 0, 0);
    fill.position.copy(back).multiplyScalar(-40).addScaledVector(vA, 20);
    fill.target.position.set(0, 0, 0);
    return;
  }
  const { n, f } = world.player.state;
  const p = world.player.root.position;
  back.setFromMatrixColumn(camera.matrixWorld, 0);
  sun.position.copy(p).addScaledVector(n, 30).addScaledVector(back, 14).addScaledVector(f, -10);
  sun.target.position.copy(p);
  fill.position.copy(p).addScaledVector(n, 8).addScaledVector(f, 20);
  fill.target.position.copy(p);
}

// ---------- Globe view ----------
let switched = -9; // time of the last mode change: ignores leftover scroll momentum
function enterGlobe() {
  if (mode !== 'play' || world.ui.travelling) return;
  world.ui.closePanel();
  mode = 'globe';
  entered = 0;
  idle = 0;
  switched = t;
  orbit.zoom = orbit.zoomTo = 1;
  orbit.vx = orbit.vy = 0;
  // Start right above the explorer, with their heading pointing up the screen
  const { n, f } = world.player.state;
  vA.copy(n).addScaledVector(f, -0.35).normalize();
  vB.copy(f).addScaledVector(vA, -f.dot(vA)).normalize();
  orbit.q.setFromRotationMatrix(new THREE.Matrix4().makeBasis(back.crossVectors(vB, vA), vB, vA));
  world.ui.setGlobe(true);
}
function leaveGlobe() {
  if (mode !== 'globe') return;
  mode = 'play';
  entered = 0;
  switched = t;
  zoomTo = Math.min(zoomTo, 1.3);
  yaw = 0;
  world.stations.hover(null);
  world.ui.setGlobe(false);
}
const toggleGlobe = () => (mode === 'globe' ? leaveGlobe() : enterGlobe());

function changeZoom(factor) {
  if (!world?.ui.started || world.ui.blocking || t - switched < 0.7) return;
  if (mode === 'play') {
    if (zoomTo >= ZOOM.max - 0.001 && factor > 1) return enterGlobe();
    zoomTo = clamp(zoomTo * factor, ZOOM.min, ZOOM.max);
  } else if (mode === 'globe') {
    if (orbit.zoomTo <= SPACE.min + 0.001 && factor < 1) return leaveGlobe();
    orbit.zoomTo = clamp(orbit.zoomTo * factor, SPACE.min, SPACE.max);
  }
}

// ---------- Travel / interaction ----------
function dropAt(n, f) {
  world.player.placeAt(n, f);
  if (mode === 'globe') leaveGlobe();
  entered = 10;
  yaw = 0;
  walkCamera(0, null, true); // first pass measures obstacles, second one uses them
  walkCamera(0, null, true);
}
function travelTo(id) {
  const st = world.stations.byId[id];
  if (!st || world.ui.travelling) return;
  world.ui.closePanel();
  world.ui.fade(
    () => {
      const { n, f } = st.approach();
      dropAt(n, f);
    },
    () => world.ui.openPanel(id),
  );
}

/** Nearest dry, unobstructed spot to a clicked point (null if you clicked open water). */
function landingSpot(point) {
  const c = point.clone().normalize();
  if (isWater(c)) return null;
  const ok = (d) => !isWater(d) && world.colliders.every((k) => d.angleTo(k.dir) > k.rad + 0.6 / R);
  const t1 = new THREE.Vector3().crossVectors(c, Math.abs(c.y) < 0.9 ? Y : X).normalize();
  for (let ring = 0; ring <= 8; ring++) {
    for (let i = 0; i < (ring ? 14 : 1); i++) {
      const d = stepOnSphere(c, vA.copy(t1).applyAxisAngle(c, (i / 14) * Math.PI * 2), (ring * 0.5) / R);
      if (ok(d)) return d;
    }
  }
  return null;
}
function landOn(point) {
  if (world.ui.travelling) return;
  const spot = landingSpot(point);
  if (!spot) return world.ui.toast("That's water! Pick a dry spot to land");
  // Keep "up on screen" as the walking direction
  const f = cam.up.clone().addScaledVector(spot, -cam.up.dot(spot));
  if (f.lengthSq() < 1e-4) f.crossVectors(spot, X);
  world.ui.fade(() => dropAt(spot, f.normalize()));
}

let near = null;
function findNearby() {
  const p = world.player.root.position;
  let best = null;
  let bestD = Infinity;
  for (const st of world.stations.list) {
    const d = st.group.position.distanceTo(p);
    if (d < st.def.reach && d < bestD) {
      best = st;
      bestD = d;
    }
  }
  if (best !== near) {
    near = best;
    world.ui.setPrompt(near);
  }
}

input.on('interact', () => {
  if (!world?.ui.started || world.ui.blocking || world.ui.travelling) return;
  if (mode === 'globe') return leaveGlobe();
  if (near && !world.ui.panelOpen) world.ui.openPanel(near.id);
});
input.on('escape', () => {
  if (!world?.ui.started) return;
  if (!world.ui.escape() && mode === 'globe') leaveGlobe();
});
input.on('map', () => world?.ui.started && !world.ui.travelling && world.ui.toggleMap());
input.on('globe', () => world?.ui.started && !world.ui.blocking && toggleGlobe());
input.on('time', () => world?.ui.started && !world.ui.blocking && world.ui.cycleTime());
input.on('jump', () => world?.ui.started && jump());

// ---------- Pointer: tap to open, drag to look/spin, pinch or wheel to zoom ----------
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const globeBall = new THREE.Sphere(new THREE.Vector3(), R);
/** What is under the pointer: { stationId } | { critter object } | { ground point }. */
function pick(x, y) {
  ndc.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  // The planet is tested as a perfect ball: far cheaper than its 74k triangles
  const ground = raycaster.ray.intersectSphere(globeBall, new THREE.Vector3());
  raycaster.far = ground ? ground.distanceTo(raycaster.ray.origin) + 0.6 : Infinity;
  const hit = raycaster.intersectObjects([...world.stations.pickables, ...world.life.pickables], true).find((h) => h.object.material.opacity > 0.3);
  return { object: hit?.object ?? null, id: hit?.object.userData.stationId ?? null, ground };
}
const pointers = new Map();
let gesture = null; // { moved, pinch }
const dragging = () => pointers.size > 0 && !!gesture?.moved;
let hover = null; // latest mouse position, resolved once per frame
const spread = () => {
  const [a, b] = [...pointers.values()];
  return Math.hypot(a.x - b.x, a.y - b.y);
};

canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (!world?.ui.started || world.ui.blocking) return;
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
  if (pointers.size === 1) gesture = { moved: false, pinch: 0 };
  if (pointers.size === 2) Object.assign(gesture, { moved: true, pinch: spread() });
  orbit.vx = orbit.vy = 0;
  idle = 0;
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse') hover = { x: e.clientX, y: e.clientY };
  const p = pointers.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x;
  const dy = e.clientY - p.y;
  p.x = e.clientX;
  p.y = e.clientY;
  if (pointers.size === 2) {
    const now = spread();
    if (gesture.pinch > 0 && now > 0) changeZoom(clamp(gesture.pinch / now, 0.8, 1.25));
    gesture.pinch = now;
    return;
  }
  if (!gesture.moved && Math.hypot(p.x - p.x0, p.y - p.y0) < (e.pointerType === 'mouse' ? 5 : 9)) return;
  gesture.moved = true;
  if (mode === 'globe') {
    // The ground follows the finger: one planet radius on screen = one radian
    const pxPerRadian = (innerHeight / 2 / Math.tan((camera.fov * D2R) / 2)) * (R / Math.max(8, camera.position.length() - R));
    const ax = -dx / pxPerRadian;
    const ay = -dy / pxPerRadian;
    spin(ax, ay);
    const w = 0.35;
    orbit.vx += (clamp(ax * 60, -5, 5) - orbit.vx) * w;
    orbit.vy += (clamp(ay * 60, -5, 5) - orbit.vy) * w;
    orbit.last = performance.now();
    idle = 0;
  } else if (mode === 'play') yaw = THREE.MathUtils.euclideanModulo(yaw - dx * 0.006 + Math.PI, Math.PI * 2) - Math.PI;
});
function release(e) {
  if (!pointers.delete(e.pointerId)) return;
  if (performance.now() - (orbit.last ?? 0) > 90) orbit.vx = orbit.vy = 0; // held still before letting go: no fling
  if (pointers.size || !gesture) return;
  const tap = !gesture.moved && e.type === 'pointerup';
  gesture = null;
  if (!tap || !world?.ui.started || world.ui.blocking || world.ui.travelling) return;
  const hit = pick(e.clientX, e.clientY);
  if (world.life.poke(hit.object)) return;
  if (hit.id && world.stations.byId[hit.id]) mode === 'globe' ? travelTo(hit.id) : world.ui.openPanel(hit.id);
  else if (mode === 'globe' && hit.ground) {
    // Buildings are tiny from space: tapping their plaza counts as tapping them
    const dir = hit.ground.clone().normalize();
    const st = world.stations.list.find((s) => dir.angleTo(s.def.dir) < (s.def.plaza + 1.5) * D2R);
    st ? travelTo(st.id) : landOn(hit.ground);
  }
  else if (mode === 'play') world.ui.closePanel();
}
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);
canvas.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && (hover = { off: true }));
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const px = clamp(e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1), -120, 120);
    changeZoom(Math.exp(px * (e.ctrlKey ? 0.008 : 0.0016)));
  },
  { passive: false },
);

function updateHover() {
  if (!hover || pointers.size) {
    if (dragging()) canvas.style.cursor = 'grabbing';
    return;
  }
  const h = hover;
  hover = null;
  const hit = h.off || world.ui.blocking ? {} : pick(h.x, h.y);
  const id = hit.id && world.stations.byId[hit.id] ? hit.id : null;
  world.stations.hover(id);
  canvas.style.cursor = id || hit.object?.userData.critter ? 'pointer' : mode === 'globe' && hit.ground ? 'grab' : '';
}

function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.fov = camera.aspect < 0.8 ? 64 : 50;
  camera.updateProjectionMatrix();
  sky.resize(camera.aspect);
  renderer.setSize(innerWidth, innerHeight);
}
addEventListener('resize', resize);
resize();

// ---------- Loop ----------
const timer = new THREE.Timer();
timer.connect(document); // no time jump after switching tabs
let t = 0;
const STILL = { forward: 0, turn: 0, run: false };

// Slow device? Refresh shadows every other frame, then lower the resolution step by step.
const pace = { time: 0, frames: 0, skipShadows: false, odd: false };
function keepPace(raw) {
  if (raw > 0.25) return; // tab switch or hiccup, not a slow device
  pace.time += raw;
  pace.frames++;
  if (pace.time < 3) return;
  const fps = pace.frames / pace.time;
  pace.time = pace.frames = 0;
  if (fps < 45 && !pace.skipShadows) pace.skipShadows = true;
  else if (fps < 28 && pixelRatio > 1) {
    pixelRatio = Math.max(1, pixelRatio - 0.25);
    renderer.setPixelRatio(pixelRatio);
  }
}

function frame(now) {
  timer.update(now);
  const raw = timer.getDelta();
  const dt = Math.min(raw, 0.05);
  t += dt;
  sky.update(dt);
  if (!world) {
    introCamera(t);
    renderer.render(scene, camera);
    return;
  }
  const { ui, player, stations, stars, pin } = world;
  if (mode === 'play') {
    const inp = ui.blocking || ui.travelling ? STILL : input.state();
    // Walking away closes the info panel
    if (ui.panelOpen && (inp.forward || inp.turn)) ui.closePanel();
    player.update(dt, inp, world.colliders);
    walkCamera(dt, inp);
    findNearby();
  } else {
    player.idle(dt);
    if (mode === 'globe') globeCamera(dt);
    else introCamera(t);
  }
  camera.updateMatrixWorld();
  const space = clamp((camera.position.length() - 34) / 14, 0, 1);
  stations.update(t, dt);
  stations.updateLabels(camera.position, dt);
  world.decor.update(t, dt, camera.position);
  world.water.userData.update(t);
  world.life.update(t, dt, mode === 'play' ? player.root.position : null, camera.position);
  stars.update(t, dt, mode === 'play' ? player.root.position : null, space, onStar);
  world.confetti.update(dt);
  pin.visible = mode === 'globe' && space > 0;
  if (pin.visible) {
    const { n } = player.state;
    // Leans toward the top of the screen, so it reads as a map pin from any angle
    vA.copy(n).multiplyScalar(0.45).addScaledVector(cam.up, 0.9).normalize();
    pin.position.copy(n).multiplyScalar(surfaceRadius(n) + 1.9).addScaledVector(vA, 0.5 + Math.abs(Math.sin(t * 3)) * 0.8);
    pin.quaternion.setFromUnitVectors(Y, vA);
    pin.scale.setScalar(space);
  }
  updateHover();
  updateLights();
  pace.odd = !pace.odd;
  renderer.shadowMap.autoUpdate = !pace.skipShadows || pace.odd;
  renderer.render(scene, camera);
  if (mode !== 'intro') keepPace(raw);
}
function onStar(star) {
  const { stars, ui, confetti } = world;
  confetti.burst(star.pivot.position.clone(), 26, 4);
  store.write({ stars: stars.ids });
  ui.setStars(stars.count, stars.total);
  if (stars.count === stars.total) {
    ui.toast('★ All stars found! You know this planet better than I do.', 5000);
    celebrate();
  } else ui.toast(`★ Star found! ${stars.total - stars.count} left to find`);
}
renderer.setAnimationLoop(frame);

init().catch((err) => {
  console.error(err);
  const start = document.getElementById('start-btn');
  start.textContent = 'Could not load the planet';
  const note = document.getElementById('intro-error');
  note.innerHTML = `The 3D world couldn't start (<code>${String(err?.message ?? err).replace(/[<>&]/g, '')}</code>). The <a href="classic.html">classic version</a> has everything too.`;
  note.classList.remove('hidden');
});
