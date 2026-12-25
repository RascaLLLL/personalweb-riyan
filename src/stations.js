import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { R, dirFromLatLon, addFlatZone, addPath, orientOnSphere } from './planet.js';
import { mat, mesh, labelSprite, boardMesh, squareTexture } from './helpers.js';
import { place, find } from './assets.js';

const D2R = Math.PI / 180;
const NORTH = new THREE.Vector3(0, 1, 0);
const LIME = '#ccff00';
const INK = '#1b1b1b';
const SMOOTH = { flatShading: false, roughness: 0.55 };
const GOLD = { flatShading: false, metalness: 0.5, roughness: 0.3 };

// Longitudes (on the equator ring) for project spots, in data order.
const PROJECT_SPOTS = [35, 85, 160, 205, 300, 330, 140, 265];
const PROJECT_BUILDERS = [buildMountain, buildCar, buildCyber, buildIoT, buildMarket];
const PROJECT_ICONS = ['⛰️', '🚗', '🛡️', '📡', '🍔'];

/**
 * Decide where every place sits and register its plaza + the walking paths.
 * Must run before createPlanet(), because the terrain is flattened/colored from this.
 */
export function planStations(profile) {
  const defs = [
    { id: 'spawn', kind: 'spawn', lat: 90, lon: 0, plaza: 8, faceLatLon: [50, 0], interactive: false, build: buildSpawn },
    { id: 'about', kind: 'about', label: 'ABOUT ME', icon: '🏠', blurb: 'Who I am & education', lat: 50, lon: 0, plaza: 9, reach: 5.2, build: buildHouse },
    { id: 'skills', kind: 'skills', label: 'SKILL TREE', icon: '🌳', blurb: 'Core skills & tech stack', lat: 50, lon: 120, plaza: 10, reach: 5.4, approach: 4.8, build: buildSkillTree },
    { id: 'experience', kind: 'experience', label: 'CAREER HQ', icon: '🏢', blurb: 'Work experience', lat: 50, lon: 240, plaza: 9, reach: 5.2, approach: 3.9, build: buildOffice },
  ];
  profile.projects.forEach((p, i) => {
    const lon = PROJECT_SPOTS[i % PROJECT_SPOTS.length];
    defs.push({
      id: `project-${i}`, kind: 'project', projectIndex: i, label: p.name.toUpperCase(), icon: PROJECT_ICONS[i] ?? '🧩',
      blurb: p.category, lat: 7, lon, faceLatLon: [-20, lon], plaza: 7.5, reach: 4.8,
      build: PROJECT_BUILDERS[i] ?? buildBillboard,
    });
  });
  defs.push(
    { id: 'certificates', kind: 'certificates', label: 'HALL OF FAME', icon: '🏆', blurb: 'Certificates', lat: -48, lon: 60, plaza: 9.5, reach: 5.4, approach: 4.6, build: buildHall },
    { id: 'contact', kind: 'contact', label: "LET'S CONNECT", icon: '📡', blurb: 'Contact & socials', lat: -48, lon: 240, plaza: 9, reach: 5, approach: 4.0, build: buildComms },
    { id: 'secret', kind: 'secret', label: '???', icon: '✨', lat: -90, lon: 0, plaza: 6, reach: 3.8, secret: true, zoneColor: '#8d84b8', build: buildSecret },
  );

  for (const d of defs) {
    d.dir = dirFromLatLon(d.lat, d.lon);
    d.faceDir = d.faceLatLon ? dirFromLatLon(...d.faceLatLon) : NORTH;
    d.interactive ??= true;
    addFlatZone(d.dir, d.plaza * D2R, d.zoneColor);
  }

  const P = dirFromLatLon;
  const at = (id) => defs.find((d) => d.id === id).dir;
  const pole = P(90, 0);
  for (const id of ['about', 'skills', 'experience']) addPath(pole, at(id));
  addPath(at('about'), P(0, 0));
  addPath(at('skills'), P(0, 120));
  addPath(at('experience'), P(0, 240));
  for (let k = 0; k < 6; k++) addPath(P(0, k * 60), P(0, (k + 1) * 60));
  addPath(P(0, 60), at('certificates'));
  addPath(P(0, 240), at('contact'));
  return defs;
}

export function buildStations(defs, profile) {
  const group = new THREE.Group();
  const list = [];
  const byId = {};
  const colliders = [];
  const updaters = [];
  const labels = [];
  let hovered = null;
  const tmp = new THREE.Vector3();

  for (const def of defs) {
    const g = def.build(profile, def);
    g.position.copy(def.dir).multiplyScalar(R);
    orientOnSphere(g, def.dir, def.faceDir);
    g.updateMatrixWorld(true);

    if (def.label) {
      const y = g.userData.top + 0.55;
      const s = labelSprite(def.label, def.kind === 'project' ? 0.6 : 0.72);
      s.position.y = y;
      g.add(s);
      labels.push({ s, dir: def.dir, id: def.id, base: s.scale.clone() });
      const phase = Math.random() * 6;
      updaters.push((t) => (s.position.y = y + Math.sin(t * 2 + phase) * 0.08));
    }
    for (const c of g.userData.colliders ?? []) {
      tmp.set(c.x, 0, c.z);
      g.localToWorld(tmp);
      colliders.push({ dir: tmp.clone().normalize(), rad: c.r / R });
    }
    if (g.userData.update) updaters.push(g.userData.update);
    g.traverse((o) => (o.userData.stationId = def.id));
    group.add(g);

    if (def.interactive) {
      const st = { id: def.id, def, group: g, approach: () => approachOf(def, g) };
      list.push(st);
      byId[def.id] = st;
    }
  }

  return {
    group,
    list,
    byId,
    colliders,
    pickables: list.map((s) => s.group),
    /** Highlight the place under the cursor (null = none). */
    hover: (id) => (hovered = id),
    /**
     * Keep labels readable: fade the ones right in front of the camera, grow them when
     * seen from space, and hide those that are around the far side of the planet.
     */
    updateLabels(camPos, dt) {
      const camR = camPos.length();
      const far = Math.min(1, Math.max(0, (camR - 34) / 14));
      const horizon = R / camR;
      for (const l of labels) {
        const d = l.s.getWorldPosition(tmp).distanceTo(camPos);
        let k = Math.min(1, Math.max(0, (d - 6) / 4));
        const facing = l.dir.dot(camPos) / camR;
        k *= 1 - far * (1 - Math.min(1, Math.max(0, (facing - horizon - 0.02) / 0.12)));
        l.s.material.opacity = k;
        l.s.visible = k > 0.02;
        l.pop = (l.pop ?? 0) + ((hovered === l.id ? 1 : 0) - (l.pop ?? 0)) * Math.min(1, dt * 12);
        const size = 1 + far * Math.min(1.7, Math.max(0, d / 30 - 0.35)) + l.pop * 0.18;
        l.s.scale.set(l.base.x * size, l.base.y * size, 1);
      }
      for (const st of list) {
        const want = hovered === st.id ? 1.05 : 1;
        if (Math.abs(st.group.scale.x - want) > 0.0005) st.group.scale.setScalar(st.group.scale.x + (want - st.group.scale.x) * Math.min(1, dt * 12));
      }
    },
    update: (t, dt) => updaters.forEach((u) => u(t, dt)),
  };
}

/** A spot in front of a place, facing it — used by quick travel. */
function approachOf(def, g) {
  const front = new THREE.Vector3(0, 0, 1).applyQuaternion(g.quaternion).normalize();
  const a = (def.approach ?? def.reach * 0.65) / R;
  const n = def.dir.clone().multiplyScalar(Math.cos(a)).addScaledVector(front, Math.sin(a)).normalize();
  const f = def.dir.clone().addScaledVector(n, -def.dir.dot(n)).normalize();
  return { n, f };
}

// ======================================================================
// Helpers for composing scenes out of KayKit pieces
// ======================================================================

/** Create a place group; `add` drops a model at (x, z) with an optional yaw and returns it. */
function scene() {
  const g = new THREE.Group();
  g.userData.colliders = [];
  g.userData.top = 0;
  const add = (key, opts = {}, x = 0, z = 0, yaw = 0, { collide = true, y = 0 } = {}) => {
    const m = place(key, opts);
    m.position.set(x, y, z);
    m.rotation.y = yaw;
    g.add(m);
    const s = m.userData.size;
    g.userData.top = Math.max(g.userData.top, y + s.y);
    if (collide) g.userData.colliders.push({ x, z, r: (Math.max(s.x, s.z) / 2) * 0.8 });
    return m;
  };
  return { g, add };
}

function signalRings(g, y, color = LIME) {
  const rings = [0, 1, 2].map(() => {
    const r = new THREE.Mesh(
      new THREE.TorusGeometry(0.35, 0.035, 8, 40),
      new THREE.MeshBasicMaterial({ color, transparent: true, toneMapped: false, depthWrite: false }),
    );
    r.position.y = y;
    r.rotation.x = Math.PI / 2;
    g.add(r);
    return r;
  });
  return (t) =>
    rings.forEach((r, i) => {
      const k = (t * 0.45 + i / 3) % 1;
      r.scale.setScalar(1 + k * 6);
      r.material.opacity = 1 - k;
    });
}

// ======================================================================
// Builders — every place is a Group standing on y=0, front facing +Z.
// ======================================================================

function buildSpawn() {
  const { g, add } = scene();
  // Start marker
  g.add(mesh(new THREE.CylinderGeometry(1.25, 1.3, 0.06, 40), mat(INK, SMOOTH), 0, 0.03, 0));
  g.add(mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.08, 40), mat(LIME, SMOOTH), 0, 0.04, 0));
  // The ship I arrived with
  const pad = add('pad', { width: 3.4 }, 3.2, 1.8, 0.4);
  add('landerB', { width: 2.1 }, 3.2, 1.8, 0.9, { y: pad.userData.size.y * 0.92, collide: false });
  add('cargo', { height: 0.6 }, 1.6, 3.0, 0.3);
  add('cargo', { height: 0.6 }, 2.0, 3.5, -0.2);

  // Welcome sign
  const sign = new THREE.Group();
  sign.position.set(-2.9, 0, 1.7);
  sign.rotation.y = Math.PI - 1.0;
  for (const x of [-1.1, 1.1]) sign.add(mesh(new THREE.CylinderGeometry(0.07, 0.08, 1.9, 10), mat('#8b5a2b', SMOOTH), x, 0.95, -0.08));
  const { mesh: board, height } = boardMesh(['WELCOME TO', "HEYRIYAN'S PLANET"], 2.5, { sizes: [40, 60], bg: '#ffffff' });
  board.position.set(0, 1.45, 0.07);
  sign.add(mesh(new RoundedBoxGeometry(2.68, height + 0.16, 0.12, 3, 0.05), mat(INK, SMOOTH), 0, 1.45, 0));
  sign.add(board);
  g.add(sign);
  g.userData.colliders.push({ x: -2.9, z: 1.7, r: 0.6 });
  // Flags flanking the path toward the first house, like a little gate
  add('flagYellow', { height: 1.5 }, -1.3, 4.2, 0, { collide: false });
  add('flagGreen', { height: 1.5 }, 1.3, 4.2, 0, { collide: false });
  return g;
}

function buildHouse() {
  const { g, add } = scene();
  add('home', { height: 3.6 });
  add('barrel', { height: 0.75 }, 1.75, 1.1);
  add('barrel', { height: 0.75 }, 2.1, 0.5, 1);
  add('wheelbarrow', { width: 1.3 }, -1.9, 1.2, 0.6);
  add('bench', { width: 1.3 }, -1.7, -0.2, Math.PI / 2);
  add('flagRed', { height: 1.4 }, 1.3, 1.9, -0.3, { collide: false });
  return g;
}

const TECH_SHORT = { react: 'Re', tailwind: 'Tw', typescript: 'Ts', 'next.js': 'Nx', 'node.js': 'Nd', figma: 'Fi' };

function buildSkillTree(profile) {
  const { g, add } = scene();
  add('treeB', { height: 5.4 });
  g.userData.colliders[0].r = 0.6; // only the trunk blocks; the canopy is overhead
  add('treeA', { height: 2.4 }, -2.2, -1.4, 0.5);
  add('treeA', { height: 2.0 }, 2.3, -1.2, 1.2);
  add('rockC', { width: 0.9 }, 1.7, 1.4);

  // Glowing fruit: one per core skill
  const colors = [LIME, '#ff5a4e', '#ffc83d', '#4d7cff', '#ff9ec0'];
  const fruitGeo = new THREE.IcosahedronGeometry(0.2, 3);
  const fruits = profile.coreSkills.map((_, i) => {
    const a = (i / profile.coreSkills.length) * Math.PI * 2;
    const c = colors[i % colors.length];
    const f = mesh(fruitGeo, mat(c, { ...SMOOTH, emissive: c, emissiveIntensity: 0.6 }), Math.cos(a) * 1.25, 2.6 + (i % 3) * 0.55, Math.sin(a) * 1.25);
    g.add(f);
    return f;
  });

  // Tech stack badges orbiting the tree
  const orbit = new THREE.Group();
  orbit.position.y = 2.2;
  g.add(orbit);
  const badgeGeo = new RoundedBoxGeometry(0.62, 0.62, 0.62, 4, 0.12);
  const badges = profile.techStack.map((name, i) => {
    const short = TECH_SHORT[name.toLowerCase()] ?? name.slice(0, 2);
    const b = new THREE.Mesh(badgeGeo, new THREE.MeshStandardMaterial({ map: squareTexture(short), roughness: 0.5, emissive: '#ffffff', emissiveMap: squareTexture(short), emissiveIntensity: 0.35 }));
    const a = (i / profile.techStack.length) * Math.PI * 2;
    b.position.set(Math.cos(a) * 2.6, 0, Math.sin(a) * 2.6);
    b.castShadow = true;
    orbit.add(b);
    return b;
  });
  g.userData.update = (t) => {
    orbit.rotation.y = t * 0.3;
    badges.forEach((b, i) => {
      b.rotation.set(0, -orbit.rotation.y + Math.PI / 2 + Math.sin(t + i) * 0.4, Math.sin(t * 0.8 + i) * 0.15);
      b.position.y = Math.sin(t * 1.5 + i) * 0.15;
    });
    fruits.forEach((f, i) => f.scale.setScalar(1 + Math.sin(t * 3 + i) * 0.12));
  };
  return g;
}

function buildOffice() {
  const { g, add } = scene();
  add('office', { height: 3.9 }, 0, -0.2);
  add('streetlight', { height: 2.2 }, 2.1, 1.3, -Math.PI / 2, { collide: false });
  add('bench', { width: 1.3 }, -1.8, 1.3, 0.2);
  g.userData.colliders.push({ x: 2.1, z: 1.3, r: 0.2 });
  return g;
}

function buildMountain() {
  const { g, add } = scene();
  add('mountain', { height: 3.8 }, 0, -0.4);
  add('tent', { height: 1.1 }, 1.9, 1.3, -0.6);
  add('flagRed', { height: 1.4 }, -1.7, 1.5, 0.3, { collide: false });
  add('lumber', { width: 0.9 }, -1.9, 0.6, 0.8);
  return g;
}

function buildCar() {
  const { g, add } = scene();
  const car = add('car', { width: 2.6 }, -0.2, 0, Math.PI / 2 - 0.45);
  car.userData.model.traverse((o) => o.name.includes('wheel') && (o.userData.wheel = true));
  add('streetlight', { height: 2.2 }, -1.9, -0.9, 0.3, { collide: false });
  g.userData.colliders.push({ x: -1.9, z: -0.9, r: 0.2 });
  // "98%" accuracy board
  g.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.3, 10), mat('#444933', SMOOTH), 1.65, 0.65, -0.8));
  const { mesh: board, height } = boardMesh(['98%', 'ACCURACY'], 0.95, { sizes: [64, 30] });
  board.position.set(1.65, 1.55, -0.73);
  g.add(mesh(new RoundedBoxGeometry(1.05, height + 0.1, 0.1, 3, 0.04), mat(INK, SMOOTH), 1.65, 1.55, -0.8), board);
  g.userData.colliders.push({ x: 1.65, z: -0.8, r: 0.35 });
  g.userData.top = Math.max(g.userData.top, 2.2);
  g.userData.update = (t) => (car.position.y = Math.abs(Math.sin(t * 3)) * 0.025);
  return g;
}

function buildCyber() {
  const { g, add } = scene();
  add('tower', { height: 3.9 });
  add('fence', { width: 1.4 }, -1.6, 1.1, 0.5, { collide: false });
  add('fence', { width: 1.4 }, 1.6, 1.1, -0.5, { collide: false });
  add('crate', { height: 0.6 }, 1.5, -0.4);
  // Rotating "firewall" shield
  const ringMat = new THREE.MeshStandardMaterial({ color: LIME, emissive: LIME, emissiveIntensity: 0.7, roughness: 0.4 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.05, 10, 72), ringMat);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.035, 10, 72), ringMat);
  ring.position.y = ring2.position.y = 1.6;
  g.add(ring, ring2);
  g.userData.update = (t) => {
    ring.rotation.set(Math.PI / 2 + Math.sin(t * 0.8) * 0.35, t * 0.6, 0);
    ring2.rotation.set(Math.PI / 2 - Math.sin(t * 0.7) * 0.4, -t * 0.8, 0);
  };
  return g;
}

function buildIoT() {
  const { g, add } = scene();
  const turbine = add('turbine', { height: 3.8 }, 0.6, -0.5, -0.3);
  const fan = find(turbine, 'windturbine_tall_fan');
  add('solar', { width: 1.5 }, 1.7, 1.0, -0.4);
  add('solar', { width: 1.5 }, -1.8, -0.6, 0.5);

  // Live dashboard screen
  const screen = new THREE.Group();
  screen.position.set(-1.2, 0, 0.9);
  screen.rotation.y = 0.35;
  for (const x of [-0.55, 0.55]) screen.add(mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.9, 10), mat('#5b5f66', SMOOTH), x, 0.45, 0));
  screen.add(mesh(new RoundedBoxGeometry(1.5, 1.0, 0.12, 3, 0.05), mat(INK, SMOOTH), 0, 1.35, 0));
  screen.add(mesh(new THREE.PlaneGeometry(1.36, 0.86), new THREE.MeshBasicMaterial({ color: '#1e2445' }), 0, 1.35, 0.062));
  const barMat = new THREE.MeshBasicMaterial({ color: LIME, toneMapped: false });
  const bars = [-0.48, -0.24, 0, 0.24, 0.48].map((x) => {
    const b = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 1).translate(0, 0.5, 0), barMat);
    b.position.set(x, 0.98, 0.065);
    screen.add(b);
    return b;
  });
  g.add(screen);
  g.userData.colliders.push({ x: -1.2, z: 0.9, r: 0.5 });
  g.userData.update = (t) => {
    if (fan) fan.rotation.z = t * 2.2;
    bars.forEach((b, i) => (b.scale.y = 0.12 + 0.6 * (0.5 + 0.5 * Math.sin(t * 2.2 + i * 1.3))));
  };
  return g;
}

function buildMarket() {
  const { g, add } = scene();
  add('market', { width: 3.2 });
  add('crateTomatoes', { width: 0.75 }, 1.9, 1.1, 0.3);
  add('sack', { height: 0.55 }, -1.9, 1.2);
  const burger = place('burger', { height: 0.65 });
  const top = g.userData.top;
  burger.position.set(0, top + 0.3, 0.3);
  g.add(burger);
  g.userData.top = top + 0.9;
  g.userData.update = (t) => {
    burger.position.y = top + 0.3 + Math.sin(t * 2.2) * 0.12;
    burger.rotation.y = t * 0.8;
  };
  return g;
}

function buildBillboard(profile, def) {
  const { g } = scene();
  for (const x of [-0.95, 0.95]) g.add(mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.8, 10), mat('#8b5a2b', SMOOTH), x, 0.9, 0));
  const { mesh: board, height } = boardMesh([profile.projects[def.projectIndex].name], 2.0, { bg: '#ffffff', size: 40 });
  board.position.set(0, 1.9, 0.07);
  g.add(mesh(new RoundedBoxGeometry(2.1, height + 0.12, 0.12, 3, 0.04), mat(INK, SMOOTH), 0, 1.9, 0), board);
  g.userData.colliders.push({ x: 0, z: 0, r: 0.6 });
  g.userData.top = 2.4;
  return g;
}

function buildHall(profile) {
  const { g, add } = scene();
  add('castle', { height: 4.4 }, 0, -1.1);
  // Podium + trophy
  const white = mat('#fafafa', SMOOTH);
  const grey = mat('#e2e2e2', SMOOTH);
  g.add(mesh(new RoundedBoxGeometry(0.9, 0.8, 0.9, 3, 0.06), white, 0, 0.4, 1.3));
  g.add(mesh(new RoundedBoxGeometry(0.9, 0.55, 0.9, 3, 0.06), grey, -0.9, 0.275, 1.3));
  g.add(mesh(new RoundedBoxGeometry(0.9, 0.35, 0.9, 3, 0.06), grey, 0.9, 0.175, 1.3));
  const trophy = new THREE.Group();
  trophy.position.set(0, 0.8, 1.3);
  const gold = mat('#ffc83d', GOLD);
  trophy.add(mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.14, 24), mat(INK, SMOOTH), 0, 0.07, 0));
  trophy.add(mesh(new THREE.CylinderGeometry(0.06, 0.1, 0.3, 16), gold, 0, 0.29, 0));
  trophy.add(mesh(new THREE.LatheGeometry([new THREE.Vector2(0.05, 0), new THREE.Vector2(0.2, 0.05), new THREE.Vector2(0.34, 0.3), new THREE.Vector2(0.38, 0.52), new THREE.Vector2(0.34, 0.54)], 28), gold, 0, 0.42, 0));
  for (const x of [-0.4, 0.4]) {
    const h = mesh(new THREE.TorusGeometry(0.14, 0.035, 10, 24), gold, x, 0.75, 0);
    h.rotation.y = 0;
    trophy.add(h);
  }
  g.add(trophy);
  g.userData.colliders.push({ x: 0, z: 1.3, r: 1.3 });

  // One flag per certificate, in an arc
  const flags = ['flagYellow', 'flagRed', 'flagBlue', 'flagGreen'];
  const n = profile.certificates.length;
  for (let i = 0; i < n; i++) {
    const a = n === 1 ? 0 : -1.1 + (2.2 * i) / (n - 1);
    add(flags[i % flags.length], { height: 1.3 }, Math.sin(a) * 2.6, 0.6 + Math.cos(a) * 0.4 - 0.4, -a * 0.6, { collide: false });
  }
  g.userData.update = (t) => (trophy.rotation.y = t * 0.8);
  return g;
}

function buildComms() {
  const { g, add } = scene();
  const lander = add('landerA', { height: 2.6 });
  add('lights', { height: 2.0 }, -1.9, 0.9, 0.3);
  add('cargo', { height: 0.65 }, 1.8, 1.0, 0.2);
  add('cargo', { height: 0.65 }, 2.1, 0.3, -0.3);
  const pulse = signalRings(g, lander.userData.size.y + 0.25);
  g.userData.top += 0.5;
  g.userData.update = pulse;
  return g;
}

function buildSecret() {
  const { g, add } = scene();
  const crystalMat = new THREE.MeshStandardMaterial({ color: LIME, emissive: '#99ff00', emissiveIntensity: 0.9, flatShading: true, roughness: 0.25 });
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), crystalMat);
  crystal.scale.y = 1.6;
  crystal.castShadow = true;
  g.add(crystal);
  const rocks = ['rockA', 'rockB', 'rockC', 'rockD', 'rockE'];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    add(rocks[i % rocks.length], { width: 0.9 }, Math.cos(a) * 1.5, Math.sin(a) * 1.5, a, { collide: false });
  }
  g.userData.colliders = [{ x: 0, z: 0, r: 0.5 }];
  g.userData.top = 2.4;
  g.userData.update = (t) => {
    crystal.rotation.y = t;
    crystal.position.y = 1.5 + Math.sin(t * 2) * 0.15;
    crystalMat.emissiveIntensity = 0.7 + Math.sin(t * 3) * 0.3;
  };
  return g;
}
