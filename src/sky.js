import * as THREE from 'three';

// ---------- Time of day: every colour below is blended smoothly when the mood changes ----------
const MOODS = {
  day: {
    label: 'Day', inner: '#a5e4ff', mid: '#4a9bf0', outer: '#2350b8', atmosphere: '#8fdcff',
    ambient: '#eef2ff', ambientI: 1.1, sun: '#fff1d6', sunI: 2.5, fill: '#a9c6ff', fillI: 0.65,
    cloud: '#ffffff', cloudGlow: '#6d747d', stars: 0.35, night: 0,
  },
  sunset: {
    label: 'Sunset', inner: '#ffdc94', mid: '#ff8790', outer: '#6a3fae', atmosphere: '#ffb48f',
    ambient: '#ffe0d6', ambientI: 1.0, sun: '#ffc88a', sunI: 2.4, fill: '#c39bff', fillI: 0.85,
    cloud: '#ffe6dc', cloudGlow: '#7a4a4c', stars: 0.6, night: 0.5,
  },
  night: {
    label: 'Night', inner: '#4a63cc', mid: '#262d86', outer: '#0d103c', atmosphere: '#7d8dff',
    ambient: '#a3b0ff', ambientI: 0.95, sun: '#c3ceff', sunI: 1.25, fill: '#8a78ff', fillI: 0.7,
    cloud: '#aeb8ea', cloudGlow: '#262c55', stars: 1, night: 1,
  },
};
const ORDER = Object.keys(MOODS);
const COLORS = ['inner', 'mid', 'outer', 'atmosphere', 'ambient', 'sun', 'fill', 'cloud', 'cloudGlow'];

const parse = (m) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, COLORS.includes(k) ? new THREE.Color(v) : v]));

export function createSky({ ambient, sun, fill }) {
  let name = 'day';
  let target = parse(MOODS.day);
  const now = parse(MOODS.day);
  const listeners = [];
  let settled = false;

  // A full-screen gradient drawn behind everything (never stretched, never clipped).
  const uniforms = {
    uInner: { value: now.inner }, uMid: { value: now.mid }, uOuter: { value: now.outer }, uAspect: { value: 1 },
  };
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = vec4(position.xy, 1.0, 1.0); }',
      fragmentShader: `uniform vec3 uInner, uMid, uOuter; uniform float uAspect; varying vec2 vP;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
          vec2 p = vec2(vP.x * min(uAspect, 1.4), vP.y + 0.12);
          float d = length(p);
          vec3 c = mix(uInner, uMid, smoothstep(0.0, 0.75, d));
          c = mix(c, uOuter, smoothstep(0.55, 1.6, d));
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
          gl_FragColor.rgb += (hash(gl_FragCoord.xy) - 0.5) / 200.0; // hides colour banding
        }`,
      depthTest: false,
      depthWrite: false,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;

  function apply() {
    ambient.color.copy(now.ambient);
    ambient.intensity = now.ambientI;
    sun.color.copy(now.sun);
    sun.intensity = now.sunI;
    fill.color.copy(now.fill);
    fill.intensity = now.fillI;
    listeners.forEach((fn) => fn(now));
  }
  apply();

  return {
    mesh,
    onChange(fn) {
      listeners.push(fn);
      fn(now);
    },
    get label() {
      return MOODS[name].label;
    },
    next() {
      name = ORDER[(ORDER.indexOf(name) + 1) % ORDER.length];
      target = parse(MOODS[name]);
      settled = false;
      return MOODS[name].label;
    },
    resize: (aspect) => (uniforms.uAspect.value = aspect),
    update(dt) {
      if (settled) return;
      const k = 1 - Math.exp(-2.6 * dt);
      let diff = 0;
      for (const key in target) {
        if (key === 'label') continue;
        if (COLORS.includes(key)) {
          const a = now[key];
          const b = target[key];
          diff += Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b);
          a.lerp(b, k);
        } else {
          diff += Math.abs(now[key] - target[key]);
          now[key] += (target[key] - now[key]) * k;
        }
      }
      if (diff < 0.002) settled = true;
      apply();
    },
  };
}
