import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export const R = 18;
export const D2R = Math.PI / 180;
export const WATER_R = R - 0.3;
const PATH_W = 2.1 * D2R;
export const BRIDGE_W = 2.4 * D2R; // half-width of the walkable corridor on a bridge

const clamp1 = (x) => Math.max(-1, Math.min(1, x));
export const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ---------- Sphere helpers ----------
export function dirFromLatLon(lat, lon) {
  return new THREE.Vector3().setFromSphericalCoords(1, (90 - lat) * D2R, lon * D2R);
}
export const latOf = (d) => Math.asin(clamp1(d.y)) / D2R;
export const lonOf = (d) => Math.atan2(d.x, d.z) / D2R;

/** Stand an object on the planet at `dir`, with its local +Z facing toward `faceDir`. */
export function orientOnSphere(obj, dir, faceDir) {
  const up = dir.clone().normalize();
  let fwd = faceDir ? faceDir.clone().addScaledVector(up, -faceDir.dot(up)) : null;
  if (!fwd || fwd.lengthSq() < 1e-6) {
    fwd = new THREE.Vector3(0, 0, 1).addScaledVector(up, -up.z);
    if (fwd.lengthSq() < 1e-6) fwd = new THREE.Vector3(1, 0, 0).addScaledVector(up, -up.x);
  }
  fwd.normalize();
  const x = new THREE.Vector3().crossVectors(up, fwd);
  obj.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, up, fwd));
}

/** Point reached by walking `ang` radians from `d` toward tangent `t`. */
export function stepOnSphere(d, t, ang, out = new THREE.Vector3()) {
  return out.copy(d).multiplyScalar(Math.cos(ang)).addScaledVector(t, Math.sin(ang)).normalize();
}

// ---------- Terrain: flat plazas + paths are registered by stations before the planet is built ----------
export const flatZones = [];
export const paths = [];

export function addFlatZone(dir, rad, color) {
  flatZones.push({ dir: dir.clone().normalize(), rad, color: color ? new THREE.Color(color) : null });
}

export function addPath(a, b) {
  const A = a.clone().normalize();
  const B = b.clone().normalize();
  paths.push({ a: A, b: B, n: new THREE.Vector3().crossVectors(A, B).normalize(), len: A.angleTo(B) });
}

const _q = new THREE.Vector3();
export function pathDist(d) {
  let best = Infinity;
  for (const p of paths) {
    const s = d.dot(p.n);
    const off = Math.asin(Math.min(1, Math.abs(s)));
    _q.copy(d).addScaledVector(p.n, -s);
    if (_q.lengthSq() < 1e-10) continue;
    _q.normalize();
    const along = p.a.angleTo(_q) + _q.angleTo(p.b);
    const dist = along <= p.len + 1e-3 ? off : Math.min(d.angleTo(p.a), d.angleTo(p.b));
    if (dist < best) best = dist;
  }
  return best;
}

export function noise(d) {
  const x = d.x * R;
  const y = d.y * R;
  const z = d.z * R;
  return (
    0.34 * Math.sin(x * 0.42 + 1.3) * Math.sin(y * 0.37 + 0.4) * Math.sin(z * 0.45 + 2.1) +
    0.12 * Math.sin(x * 1.1 + z * 0.9) * Math.cos(y * 1.2 - x * 0.3)
  );
}

// ---------- Water: one winding river around the north + two lakes in the south ----------
const RIVER_HALF = 3.1; // degrees
export const riverLat = (lon) => 28 + 2.6 * Math.sin(3 * lon * D2R + 0.6) + 1.4 * Math.sin(5 * lon * D2R + 2.1);
export const LAKES = [
  { dir: dirFromLatLon(-36, 150), rad: 8.5 * D2R },
  { dir: dirFromLatLon(-28, 330), rad: 5.5 * D2R },
];

/** How far inside the water a point is, in degrees (negative = on land). */
export function shore(d) {
  const lat = latOf(d);
  const lon = lonOf(d);
  const n = noise(d);
  let s = RIVER_HALF + n * 1.1 - Math.abs(lat - riverLat(lon));
  for (const L of LAKES) s = Math.max(s, (L.rad - d.angleTo(L.dir)) / D2R + n * 2.2);
  return s;
}

// ---------- Regions: big patches of colour, each with matching trees & flowers ----------
export const BIOMES = [
  { name: 'sakura', at: [30, 62], rad: 25, ground: '#ff9cc6', canopy: ['#ff8fbd', '#ffb8d6', '#ffd9e8'], flowers: ['#ff6fa8', '#ffffff', '#ffc2dd'] },
  { name: 'golden', at: [28, 180], rad: 25, ground: '#ffd23a', canopy: ['#ffc233', '#ffde59', '#ff9f33'], flowers: ['#ffd23f', '#ff8c42', '#fff6c9'] },
  { name: 'teal', at: [34, 300], rad: 24, ground: '#45dcb8', canopy: ['#3fcfb0', '#8df0d0', '#5fd0ea'], flowers: ['#6ec6ff', '#ffffff', '#3f8cff'] },
  { name: 'autumn', at: [-24, 108], rad: 24, ground: '#ff9750', canopy: ['#ff7a3d', '#ff5a4a', '#ffab40'], flowers: ['#ff5d5d', '#ffd23f', '#ff8c42'] },
  { name: 'lavender', at: [-22, 282], rad: 26, ground: '#b88cff', canopy: ['#a678ff', '#d3b5ff', '#ff9fe0'], flowers: ['#9a6bff', '#d9b8ff', '#ffffff'] },
  { name: 'mint', at: [-32, 15], rad: 24, ground: '#a6f54e', canopy: ['#b6f04d', '#e4f25a', '#6fdc6a'], flowers: ['#ff6fa8', '#ffd23f', '#6ec6ff'] },
  { name: 'rose', at: [-15, 214], rad: 24, ground: '#ff8b9b', canopy: ['#ff6b81', '#ffa3b1', '#ffd0d6'], flowers: ['#ff4f6d', '#ffffff', '#ffd23f'] },
  { name: 'peach', at: [64, 118], rad: 20, ground: '#ffb884', canopy: ['#ff9db0', '#ffc9a8', '#ff8a9c'], flowers: ['#ff7f50', '#ffffff', '#ff6fa8'] },
  { name: 'lilac', at: [66, 238], rad: 20, ground: '#dc9bff', canopy: ['#e3a6ff', '#ffb3ec', '#c58bff'], flowers: ['#c26bff', '#ffffff', '#ffb3ec'] },
  { name: 'honey', at: [-62, 185], rad: 22, ground: '#ffdb4d', canopy: ['#ffd23f', '#ffe98a', '#ffb347'], flowers: ['#ffffff', '#ff8c42', '#ffd23f'] },
  { name: 'candy', at: [-62, 62], rad: 22, ground: '#ff94d0', canopy: ['#ff8fd0', '#ffc1e6', '#c9a4ff'], flowers: ['#ff5fb0', '#ffffff', '#ffd23f'] },
].map((b) => ({ ...b, dir: dirFromLatLon(...b.at), rad: b.rad * D2R, color: new THREE.Color(b.ground) }));

/** The region a point belongs to and how strongly (0..1), with wobbly edges. */
export function biomeAt(d) {
  let best = null;
  let k = 0;
  const wob = noise(d) * 0.16;
  for (const b of BIOMES) {
    const w = smoothstep(b.rad, b.rad * 0.72, d.angleTo(b.dir) + wob);
    if (w > k) {
      k = w;
      best = b;
    }
  }
  return { biome: best, k };
}

const carve = (s) => smoothstep(-0.8, 1.5, s);

function landHeight(d) {
  let f = 1;
  for (const z of flatZones) f = Math.min(f, smoothstep(z.rad * 0.85, z.rad * 1.7, d.angleTo(z.dir)));
  let h = noise(d) * f;
  if (h < -0.12) h = -0.12 + (h + 0.12) * 0.3; // keep valleys above the water line
  return h;
}

export function heightAt(d) {
  const c = carve(shore(d));
  return landHeight(d) * (1 - c) - 0.95 * c;
}

export const surfaceRadius = (d) => R + heightAt(d);

/** Bridges: wherever a path crosses water, the path itself becomes a walkable bridge deck. */
export const onBridge = (d, s = shore(d)) => s > -1.2 && pathDist(d) < BRIDGE_W;
export const deckRadius = (d, s = shore(d)) => R + 0.16 + 0.26 * smoothstep(-1.2, RIVER_HALF, s);
export function walkRadius(d) {
  const s = shore(d);
  const r = surfaceRadius(d);
  return onBridge(d, s) ? Math.max(r, deckRadius(d, s)) : r;
}
/** True where you'd be swimming (not on a bridge). */
export const isWater = (d) => shore(d) > 0.2 && pathDist(d) >= BRIDGE_W;

/** Open ground: away from plazas (rad), paths (rad) and water (degrees of dry land). */
export const isClear = (d, zoneMargin, pathMargin, dryDeg) =>
  !flatZones.some((z) => d.angleTo(z.dir) < z.rad + zoneMargin) && pathDist(d) >= pathMargin && shore(d) < -dryDeg;

// ---------- Planet mesh (smooth, soft colour blends) ----------
export function createPlanet() {
  let geo = new THREE.IcosahedronGeometry(R, 60);
  geo.deleteAttribute('normal');
  geo.deleteAttribute('uv');
  geo = mergeVertices(geo);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const colors = new Float32Array(pos.count * 3);
  const grass = new THREE.Color('#8fd14f');
  const grassLight = new THREE.Color('#bde862');
  const grassDark = new THREE.Color('#5aae45');
  const meadow = new THREE.Color('#d6e86a');
  const sand = new THREE.Color('#f5e2a8');
  const bed = new THREE.Color('#3aa7c9');
  const path = new THREE.Color('#f2d699');
  const plaza = new THREE.Color('#f7e8c2');
  const col = new THREE.Color();
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const n = noise(v) * 2.4;
    col.copy(grass).lerp(n > 0 ? grassLight : grassDark, Math.min(1, Math.abs(n)) * 0.7);
    // big soft patches of yellow-green meadow
    const m = Math.sin(v.x * 4.1 + 1) * Math.sin(v.y * 3.3) * Math.sin(v.z * 3.7 + 2);
    col.lerp(meadow, smoothstep(0.25, 0.6, m) * 0.55);
    const { biome, k: bk } = biomeAt(v);
    if (biome) col.lerp(biome.color, bk * (0.86 + n * 0.12));
    const pd = pathDist(v);
    col.lerp(path, smoothstep(PATH_W * 1.3, PATH_W * 0.7, pd));
    for (const z of flatZones) {
      const k = smoothstep(z.rad * 1.02, z.rad * 0.85, v.angleTo(z.dir));
      if (k > 0) col.lerp(tmp.copy(z.color ?? plaza), k);
    }
    const s = shore(v);
    col.lerp(sand, smoothstep(-2.2, -0.9, s));
    col.lerp(bed, smoothstep(0.0, 1.2, s));
    col.toArray(colors, i * 3);
    v.multiplyScalar(surfaceRadius(v));
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const planet = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
  planet.receiveShadow = true;
  return planet;
}

// ---------- Water surface: only the triangles near water, with foam + moving glints ----------
export function createWater() {
  const src = new THREE.IcosahedronGeometry(WATER_R, 64);
  const p = src.attributes.position;
  const v = new THREE.Vector3();
  const keep = [];
  const shoreVals = [];
  for (let i = 0; i < p.count; i += 3) {
    const s = [0, 1, 2].map((k) => shore(v.fromBufferAttribute(p, i + k).normalize()));
    if (Math.max(...s) < -1.6) continue;
    for (let k = 0; k < 3; k++) {
      v.fromBufferAttribute(p, i + k);
      keep.push(v.x, v.y, v.z);
      shoreVals.push(s[k]);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3));
  geo.setAttribute('aShore', new THREE.Float32BufferAttribute(shoreVals, 1));
  // Smooth normals: on a sphere the normal is just the direction from the centre
  const nrm = new Float32Array(keep.length);
  for (let i = 0; i < keep.length; i += 3) {
    v.set(keep[i], keep[i + 1], keep[i + 2]).normalize().toArray(nrm, i);
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));

  const uTime = { value: 0 };
  const material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.15, metalness: 0.05, transparent: true, opacity: 0.9 });
  material.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aShore;\nvarying float vShore;\nvarying vec3 vWPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvShore = aShore;\nvWPos = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying float vShore;\nvarying vec3 vWPos;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 shallow = vec3(0.30, 0.86, 0.90);
        vec3 deep = vec3(0.03, 0.42, 0.82);
        diffuseColor.rgb = mix(shallow, deep, smoothstep(0.6, 4.0, vShore));
        float wob = 0.18 * sin(uTime * 1.7 + vWPos.x * 2.1 + vWPos.z * 1.7);
        float foam = 1.0 - smoothstep(0.05, 0.75, vShore + wob);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), foam * 0.9);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float w1 = sin(dot(vWPos, vec3(2.3, 1.7, -1.9)) + uTime * 1.6);
        float w2 = sin(dot(vWPos, vec3(-1.6, 2.6, 1.4)) - uTime * 1.3);
        totalEmissiveRadiance += vec3(smoothstep(1.5, 1.95, w1 + w2) * 0.6);`,
      );
  };
  const water = new THREE.Mesh(geo, material);
  water.receiveShadow = true;
  water.userData.update = (t) => (uTime.value = t);
  return water;
}
