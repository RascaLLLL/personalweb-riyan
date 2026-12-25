/** Keyboard + on-screen joystick. Tank controls: forward/back + turn. */
export function createInput() {
  const keys = new Set();
  const handlers = {};
  const fire = (name) => handlers[name]?.();
  const NAV = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'];

  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return; // leave browser shortcuts alone
    const onControl = !!e.target.closest?.('button, a, input, textarea');
    if (NAV.includes(e.code) && !onControl) e.preventDefault();
    keys.add(e.code);
    if (e.repeat) return;
    if (e.code === 'KeyE' || (e.code === 'Enter' && !onControl)) fire('interact');
    if (e.code === 'Space' && !onControl) fire('jump');
    if (e.code === 'KeyG') fire('globe');
    if (e.code === 'KeyT') fire('time');
    if (e.code === 'Escape') fire('escape');
    if (e.code === 'KeyM') fire('map');
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());
  document.addEventListener('visibilitychange', () => keys.clear());

  // Joystick
  const joy = { x: 0, y: 0, active: false, id: null };
  const base = document.getElementById('joystick');
  const knob = base.querySelector('.knob');
  const move = (e) => {
    const r = base.getBoundingClientRect();
    let dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
    let dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      dx /= len;
      dy /= len;
    }
    joy.x = Math.abs(dx) < 0.15 ? 0 : dx;
    joy.y = Math.abs(dy) < 0.15 ? 0 : dy;
    knob.style.transform = `translate(${dx * 36}px, ${dy * 36}px)`;
  };
  const end = (e) => {
    if (e && e.pointerId !== joy.id) return;
    joy.active = false;
    joy.x = joy.y = 0;
    knob.style.transform = '';
  };
  base.addEventListener('pointerdown', (e) => {
    if (joy.active) return;
    joy.active = true;
    joy.id = e.pointerId;
    base.setPointerCapture(e.pointerId);
    move(e);
  });
  base.addEventListener('pointermove', (e) => joy.active && e.pointerId === joy.id && move(e));
  base.addEventListener('pointerup', end);
  base.addEventListener('pointercancel', end);

  return {
    state() {
      const k = (...codes) => codes.some((c) => keys.has(c));
      let forward = (k('KeyW', 'ArrowUp') ? 1 : 0) - (k('KeyS', 'ArrowDown') ? 1 : 0);
      let turn = (k('KeyA', 'ArrowLeft') ? 1 : 0) - (k('KeyD', 'ArrowRight') ? 1 : 0);
      let run = k('ShiftLeft', 'ShiftRight');
      if (joy.active) {
        forward = joy.y ? -joy.y : 0;
        turn = -joy.x * 0.9;
        run = Math.hypot(joy.x, joy.y) > 0.95;
      }
      return { forward, turn, run };
    },
    on(name, fn) {
      handlers[name] = fn;
    },
  };
}
