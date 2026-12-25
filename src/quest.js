import * as THREE from 'three';
import { R, D2R, dirFromLatLon, isClear, stepOnSphere, surfaceRadius } from './planet.js';
import { mulberry32 } from './helpers.js';

const UP = new THREE.Vector3(0, 1, 0);

// ---------- Confetti ----------
export function createConfetti(max = 260) {
  const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.13, 0.2), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), max);
  im.frustumCulled = false;
  im.count = 0;
  const COLORS = ['#ccff00', '#ff6fa8', '#ffd23f', '#6ec6ff', '#b28dff', '#ff8c42', '#ffffff'].map((c) => new THREE.Color(c));
  const bits = [];
  const o = new THREE.Object3D();
  const side = new THREE.Vector3();
  return {
    mesh: im,
    /** Throw `n` bits from `pos`, away from the planet. */
    burst(pos, n = 40, power = 5) {
      const up = pos.clone().normalize();
      for (let i = 0; i < n; i++) {
        if (bits.length >= max) bits.shift();
        side.randomDirection().addScaledVector(up, -side.dot(up));
        bits.push({
          p: pos.clone(), up, v: up.clone().multiplyScalar(power * (0.6 + Math.random() * 0.7)).addScaledVector(side, power * 0.55 * Math.random()),
          r: new THREE.Vector3().randomDirection(), a: Math.random() * 6, w: 4 + Math.random() * 8, life: 1.5 + Math.random() * 0.9, c: COLORS[Math.floor(Math.random() * COLORS.length)],
        });
      }
    },
    update(dt) {
      if (!bits.length && !im.count) return;
      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i];
        b.life -= dt;
        if (b.life <= 0) {
          bits.splice(i, 1);
          continue;
        }
        b.v.addScaledVector(b.up, -7 * dt).multiplyScalar(Math.exp(-1.1 * dt));
        b.p.addScaledVector(b.v, dt);
        b.a += b.w * dt;
      }
      bits.forEach((b, i) => {
        o.position.copy(b.p);
        o.quaternion.setFromAxisAngle(b.r, b.a);
        o.scale.setScalar(Math.min(1, b.life * 2.5));
        o.updateMatrix();
        im.setMatrixAt(i, o.matrix);
        im.setColorAt(i, b.c);
      });
      im.count = bits.length;
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    },
  };
}

// ---------- Star hunt: golden stars hidden around the planet ----------
const STAR_SPOTS = [[68, 60], [38, 95], [37, 330], [20, 60], [17, 190], [14, 265], [-14, 20], [-20, 185], [-26, 235], [-50, 0], [-62, 175], [-24, 125]];

export function createStars({ colliders = [], collected = [] } = {}, seed = 11) {
  const rng = mulberry32(seed);
  const group = new THREE.Group();
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 ? 0.17 : 0.36;
    shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.09, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 3 }).translate(0, 0, -0.045);
  const gold = new THREE.MeshStandardMaterial({ color: '#ffc928', emissive: '#ff9d00', emissiveIntensity: 0.55, roughness: 0.3, metalness: 0.1 });
  const free = (d) => isClear(d, 1 * D2R, 3 * D2R, 1.4) && !colliders.some((c) => d.angleTo(c.dir) < c.rad + 0.9 / R);

  const stars = [];
  STAR_SPOTS.forEach(([lat, lon], id) => {
    const c = dirFromLatLon(lat, lon);
    let dir = null;
    for (let i = 0; i < 900 && !dir; i++) {
      const t = new THREE.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).cross(c).normalize();
      const d = stepOnSphere(c, t, (i / 900) * 14 * D2R);
      if (free(d)) dir = d;
    }
    if (!dir) return;
    const pivot = new THREE.Group();
    pivot.quaternion.setFromUnitVectors(UP, dir);
    const m = new THREE.Mesh(geo, gold);
    m.castShadow = true;
    pivot.add(m);
    group.add(pivot);
    const s = { id, dir, pivot, mesh: m, base: surfaceRadius(dir), got: collected.includes(id), pop: 0 };
    pivot.visible = !s.got;
    stars.push(s);
  });

  return {
    group,
    stars,
    total: stars.length,
    get count() {
      return stars.filter((s) => s.got).length;
    },
    get ids() {
      return stars.filter((s) => s.got).map((s) => s.id);
    },
    /** `big` enlarges the stars in the globe view. Calls onPick(star) when the player touches one. */
    update(t, dt, playerPos, big, onPick) {
      for (const s of stars) {
        if (s.got && s.pop <= 0) continue;
        const k = 1 + big * 1.3;
        s.pivot.position.copy(s.dir).multiplyScalar(s.base + 0.75 * k + Math.sin(t * 2.2 + s.id) * 0.12);
        s.mesh.rotation.y = t * 1.8 + s.id;
        if (s.got) {
          s.pop -= dt;
          s.pivot.position.addScaledVector(s.dir, (0.4 - s.pop) * 3);
          s.mesh.scale.setScalar(Math.max(0.01, s.pop / 0.4) * 1.5);
          if (s.pop <= 0) s.pivot.visible = false;
          continue;
        }
        s.mesh.scale.setScalar(k);
        if (playerPos && s.pivot.position.distanceTo(playerPos) < 1.35) {
          s.got = true;
          s.pop = 0.4;
          onPick?.(s);
        }
      }
    },
  };
}
