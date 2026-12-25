import * as THREE from 'three';
import { R, walkRadius, isWater, stepOnSphere } from './planet.js';
import { place, animationsOf, has } from './assets.js';

const PLAYER_RAD = 0.4 / R;
const WALK = 3.4;
const RUN = 6.6;
const TURN = 2.6;
const JUMP = 5.6;
const GRAVITY = 14;
const HIDDEN = ['Knife', 'Knife_Offhand', '1H_Crossbow', '2H_Crossbow', 'Throwable'];

/** Simple rounded explorer, used only if the character model failed to load. */
function fallbackAvatar() {
  const wrap = new THREE.Group();
  const model = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.6, 6, 16), new THREE.MeshStandardMaterial({ color: '#2f9e6e', roughness: 0.6 }));
  body.position.y = 0.62;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 24, 16), new THREE.MeshStandardMaterial({ color: '#f1c7a1', roughness: 0.6 }));
  head.position.y = 1.4;
  body.castShadow = head.castShadow = true;
  model.add(body, head);
  wrap.add(model);
  wrap.userData.model = model;
  return wrap;
}

/**
 * The explorer (KayKit Rogue, animated) walking on the sphere.
 * State lives on the unit sphere: `n` = position direction (local up), `f` = heading (tangent).
 */
export function createPlayer() {
  const root = new THREE.Group();
  const avatar = has('rogue') ? place('rogue', { height: 1.75 }) : fallbackAvatar();
  root.add(avatar);
  avatar.traverse((o) => {
    if (HIDDEN.includes(o.name)) o.visible = false;
    if (o.isMesh) o.frustumCulled = false; // skinned bounds don't follow the animation
  });

  // Animations
  const mixer = new THREE.AnimationMixer(avatar.userData.model);
  const clips = animationsOf('rogue');
  const blank = new THREE.AnimationClip('none', 1, []);
  const action = (name) => mixer.clipAction(THREE.AnimationClip.findByName(clips, name) ?? blank);
  const actions = {
    idle: action('Idle'),
    walk: action('Walking_A'),
    run: action('Running_A'),
    back: action('Walking_Backwards'),
    cheer: action('Cheer'),
    wave: action('Interact'),
    jump: action('Jump_Idle'),
  };
  for (const a of [actions.cheer, actions.wave]) {
    a.setLoop(THREE.LoopOnce, 1);
    a.clampWhenFinished = false;
  }
  let current = actions.idle;
  current.play();
  let oneShot = null;
  function play(next, fade = 0.25) {
    if (next === current) return;
    next.reset().setEffectiveWeight(1).fadeIn(fade).play();
    current.fadeOut(fade);
    current = next;
  }
  mixer.addEventListener('finished', (e) => {
    if (e.action === oneShot) {
      oneShot = null;
      play(actions.idle, 0.3);
    }
  });

  const state = { n: new THREE.Vector3(0, 1, 0), f: new THREE.Vector3(0, 0, 1), speed: 0, t: 0, air: 0, vy: 0 };
  const q = new THREE.Quaternion();
  const axis = new THREE.Vector3();
  const away = new THREE.Vector3();
  const xAxis = new THREE.Vector3();
  const m = new THREE.Matrix4();
  const prevN = new THREE.Vector3();
  const prevF = new THREE.Vector3();
  const slide = new THREE.Vector3();
  const SLIDE = [0.4, -0.4, 0.8, -0.8, 1.2, -1.2];

  function orthonormalize() {
    state.n.normalize();
    state.f.addScaledVector(state.n, -state.f.dot(state.n));
    if (state.f.lengthSq() < 1e-8) state.f.set(1, 0, 0).addScaledVector(state.n, -state.n.x);
    state.f.normalize();
  }

  function sync() {
    root.position.copy(state.n).multiplyScalar(walkRadius(state.n) + state.air);
    xAxis.crossVectors(state.n, state.f);
    m.makeBasis(xAxis, state.n, state.f);
    root.quaternion.setFromRotationMatrix(m);
  }

  function collide(colliders) {
    for (const c of colliders) {
      const dot = state.n.dot(c.dir);
      const r = c.rad + PLAYER_RAD;
      if (dot < Math.cos(r)) continue;
      const ang = Math.acos(Math.min(1, dot));
      away.copy(state.n).multiplyScalar(dot).sub(c.dir);
      if (away.lengthSq() < 1e-12) continue;
      away.normalize();
      const push = r - ang;
      state.n.multiplyScalar(Math.cos(push)).addScaledVector(away, Math.sin(push)).normalize();
    }
  }

  function animate(dt, turning) {
    const s = state.speed;
    if (state.air > 0) {
      oneShot = null;
      play(actions.jump, 0.12);
    } else if (!oneShot || Math.abs(s) > 0.3) {
      if (oneShot && Math.abs(s) > 0.3) {
        oneShot.fadeOut(0.15);
        oneShot = null;
      }
      if (s < -0.3) play(actions.back);
      else if (s > 4.6) play(actions.run);
      else if (s > 0.3 || turning) play(actions.walk);
      else play(actions.idle, 0.35);
    }
    actions.walk.timeScale = turning && s < 0.3 ? 0.7 : THREE.MathUtils.clamp(s / WALK, 0.6, 1.4);
    actions.run.timeScale = THREE.MathUtils.clamp(s / RUN, 0.8, 1.2);
    mixer.update(dt);
  }

  function update(dt, inp, colliders) {
    state.t += dt;
    if (inp.turn) state.f.applyAxisAngle(state.n, inp.turn * TURN * dt);
    const target = inp.forward * (inp.run ? RUN : WALK) * (inp.forward < 0 ? 0.6 : 1);
    state.speed += (target - state.speed) * (1 - Math.exp(-8 * dt));
    if (Math.abs(state.speed) < 0.01 && !inp.forward) state.speed = 0;
    const ang = (state.speed * dt) / R;
    prevN.copy(state.n);
    prevF.copy(state.f);
    if (Math.abs(ang) > 1e-7) {
      axis.crossVectors(state.n, state.f).normalize();
      q.setFromAxisAngle(axis, ang);
      state.n.applyQuaternion(q);
      state.f.applyQuaternion(q);
    }
    collide(colliders);
    // No swimming: slide along the shore (water can only be crossed on the bridges)
    if (isWater(state.n) && !isWater(prevN)) {
      state.n.copy(prevN);
      state.f.copy(prevF);
      for (const a of SLIDE) {
        away.copy(prevF).applyAxisAngle(prevN, a);
        stepOnSphere(prevN, away, ang * Math.cos(a), slide);
        if (!isWater(slide)) {
          state.n.copy(slide);
          break;
        }
      }
      collide(colliders);
      if (isWater(state.n)) state.n.copy(prevN);
    }
    if (state.air > 0 || state.vy > 0) {
      state.vy -= GRAVITY * dt;
      state.air = Math.max(0, state.air + state.vy * dt);
      if (state.air === 0) state.vy = 0;
    }
    orthonormalize();
    sync();
    animate(dt, Math.abs(inp.turn) > 0);
  }

  function idle(dt) {
    state.t += dt;
    state.speed = 0;
    animate(dt, false);
  }

  function placeAt(n, f) {
    state.n.copy(n);
    state.f.copy(f);
    state.speed = state.air = state.vy = 0;
    orthonormalize();
    sync();
  }

  /** Little celebration when a place is opened. */
  function emote(kind = 'wave') {
    if (Math.abs(state.speed) > 0.3 || state.air > 0) return;
    const a = actions[kind];
    current.fadeOut(0.2);
    a.reset().fadeIn(0.2).play();
    current = a;
    oneShot = a;
  }

  function jump() {
    if (state.air > 0 || state.vy > 0) return;
    state.vy = JUMP;
  }

  sync();
  return { root, state, update, idle, placeAt, emote, jump };
}
