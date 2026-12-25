import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

// KayKit models by Kay Lousberg (CC0) — https://kaylousberg.com
const BASE = `${import.meta.env.BASE_URL}models/kaykit/`;

export const MODELS = {
  // nature
  treeA: 'medieval/nature/tree_single_A.gltf',
  treeB: 'medieval/nature/tree_single_B.gltf',
  treesA: 'medieval/nature/trees_A_small.gltf',
  treesB: 'medieval/nature/trees_B_small.gltf',
  rockA: 'medieval/nature/rock_single_A.gltf',
  rockB: 'medieval/nature/rock_single_B.gltf',
  rockC: 'medieval/nature/rock_single_C.gltf',
  rockD: 'medieval/nature/rock_single_D.gltf',
  rockE: 'medieval/nature/rock_single_E.gltf',
  cloudBig: 'medieval/nature/cloud_big.gltf',
  cloudSmall: 'medieval/nature/cloud_small.gltf',
  mountain: 'medieval/nature/mountain_B_grass_trees.gltf',
  // props
  barrel: 'medieval/props/barrel.gltf',
  crate: 'medieval/props/crate_A_small.gltf',
  sack: 'medieval/props/sack.gltf',
  tent: 'medieval/props/tent.gltf',
  wheelbarrow: 'medieval/props/wheelbarrow.gltf',
  bucket: 'medieval/props/bucket_water.gltf',
  lumber: 'medieval/props/resource_lumber.gltf',
  flagRed: 'medieval/props/flag_red.gltf',
  flagYellow: 'medieval/props/flag_yellow.gltf',
  flagGreen: 'medieval/props/flag_green.gltf',
  flagBlue: 'medieval/props/flag_blue.gltf',
  fence: 'medieval/neutral/fence_wood_straight.gltf',
  // buildings
  home: 'medieval/buildings/building_home_B_red.gltf',
  market: 'medieval/buildings/building_market_red.gltf',
  tower: 'medieval/buildings/building_tower_A_red.gltf',
  castle: 'medieval/buildings/building_castle_red.gltf',
  well: 'medieval/buildings/building_well_red.gltf',
  office: 'city/building_G_withoutBase.gltf',
  car: 'city/car_sedan.gltf',
  bench: 'city/bench.gltf',
  streetlight: 'city/streetlight.gltf',
  // space
  pad: 'space/landingpad_large.gltf',
  landerA: 'space/lander_A.gltf',
  landerB: 'space/lander_B.gltf',
  solar: 'space/solarpanel.gltf',
  turbine: 'space/windturbine_tall.gltf',
  lights: 'space/lights.gltf',
  cargo: 'space/cargo_A.gltf',
  // food
  burger: 'restaurant/food_burger.gltf',
  crateTomatoes: 'restaurant/crate_tomatoes.gltf',
  // character
  rogue: 'characters/Rogue.gltf',
};

const cache = {};

/**
 * Load every model. A file that fails is retried twice; if it still fails the world
 * is built without it (it just won't appear) instead of the whole planet failing.
 * Resolves with the list of models that could not be loaded.
 */
export async function loadAll(onProgress) {
  THREE.Cache.enabled = true; // the models share a handful of texture atlases: decode each only once
  const loader = new GLTFLoader();
  const entries = Object.entries(MODELS);
  let done = 0;
  const failed = [];
  await Promise.all(
    entries.map(async ([key, path]) => {
      for (let attempt = 0; attempt < 3 && !cache[key]; attempt++) {
        try {
          const gltf = await loader.loadAsync(BASE + path + (attempt ? `?retry=${attempt}` : ''));
          gltf.scene.traverse((o) => {
            if (!o.isMesh) return;
            o.castShadow = true;
            o.receiveShadow = true;
          });
          shareMaterials(gltf);
          cache[key] = gltf;
        } catch (err) {
          if (attempt === 2) {
            console.error(`[assets] could not load ${path}`, err);
            failed.push({ key, path, error: err?.message ?? String(err) });
          } else await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        }
      }
      onProgress?.(++done / entries.length);
    }),
  );
  THREE.Cache.clear();
  THREE.Cache.enabled = false;
  return failed;
}

/**
 * Every KayKit file brings its own copy of the same 1024px atlas. Without this the GPU
 * would hold ~40 identical textures (~230 MB) instead of 4.
 */
const shared = new Map();
function shareMaterials(gltf) {
  const uri = gltf.parser.json.images?.[0]?.uri;
  if (!uri) return; // embedded texture (the character): already unique
  gltf.scene.traverse((o) => {
    if (!o.isMesh || Array.isArray(o.material)) return;
    const m = o.material;
    const key = [uri.split('/').pop(), m.name, m.color.getHexString(), m.emissive?.getHexString(), m.roughness, m.metalness, m.side, m.transparent, m.vertexColors].join('|');
    if (!shared.has(key)) shared.set(key, m);
    else if (shared.get(key) !== m) {
      o.material = shared.get(key);
      m.map?.dispose();
      m.dispose();
    }
  });
}

export const has = (key) => !!cache[key];
export const animationsOf = (key) => cache[key]?.animations ?? [];

const _box = new THREE.Box3();
const _size = new THREE.Vector3();
const _center = new THREE.Vector3();

/**
 * A ready-to-place copy of a model, wrapped in a Group whose origin sits at the
 * model's footprint centre on the ground. Size it by height, width (max of x/z) or scale.
 * The scaled size is in `wrap.userData.size`.
 */
export function place(key, { height, width, scale, center = true } = {}) {
  if (!cache[key]) {
    // Model failed to load: an empty stand-in keeps the rest of the world working.
    const empty = new THREE.Group();
    empty.userData.size = new THREE.Vector3(0.01, 0.01, 0.01);
    empty.userData.model = new THREE.Group();
    empty.add(empty.userData.model);
    return empty;
  }
  const src = cache[key].scene;
  const obj = cache[key].animations.length ? cloneSkinned(src) : src.clone(true);
  _box.setFromObject(obj);
  _box.getSize(_size);
  _box.getCenter(_center);
  const k = scale ?? (height ? height / _size.y : width ? width / Math.max(_size.x, _size.z) : 1);
  obj.scale.multiplyScalar(k);
  obj.position.set(center ? -_center.x * k : 0, -_box.min.y * k, center ? -_center.z * k : 0);
  const wrap = new THREE.Group();
  wrap.add(obj);
  wrap.userData.size = _size.clone().multiplyScalar(k);
  wrap.userData.model = obj;
  return wrap;
}

/** Same normalisation as place(), but returns the meshes' geometry/material/matrix for instancing. */
export function parts(key, opts) {
  const wrap = place(key, opts);
  wrap.updateMatrixWorld(true);
  const out = [];
  wrap.traverse((o) => {
    if (o.isMesh) out.push({ geometry: o.geometry, material: o.material, matrix: o.matrixWorld.clone() });
  });
  return { parts: out, size: wrap.userData.size };
}

export const find = (root, name) => {
  let hit = null;
  root.traverse((o) => {
    if (!hit && o.name === name) hit = o;
  });
  return hit;
};
