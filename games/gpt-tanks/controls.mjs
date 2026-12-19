const movementKeys = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowLeft',
  'ArrowDown',
  'ArrowRight',
]);

export function keyboardMotion(keys) {
  const right = keys.has('KeyD') || keys.has('ArrowRight');
  const left = keys.has('KeyA') || keys.has('ArrowLeft');
  const down = keys.has('KeyS') || keys.has('ArrowDown');
  const up = keys.has('KeyW') || keys.has('ArrowUp');
  const x = Number(right) - Number(left);
  const y = Number(down) - Number(up);
  // Match the joystick's angle and throttle, including full speed on diagonals.
  return x || y ? { a: Math.atan2(y, x), rad: 1 } : { rad: 0 };
}

export function controls(canvas, menu, score) {
  const keys = new Set();
  let mouse,
    move,
    aim,
    fire = false,
    click = false;
  const clear = () => {
    keys.clear();
    move = aim = mouse = null;
    fire = click = false;
  };
  window.addEventListener('blur', clear);
  document.addEventListener('visibilitychange', clear);
  window.addEventListener('keydown', (e) => {
    if (
      !document.body.classList.contains('battle') ||
      document.querySelector('dialog[open]')
    )
      return;
    if (e.code === 'Escape') {
      clear();
      menu();
      return;
    }
    if (e.code === 'Tab') {
      e.preventDefault();
      clear();
      score();
      return;
    }
    if (movementKeys.has(e.code) || e.code === 'Space') {
      e.preventDefault();
      if (e.code === 'Space' && !e.repeat) click = true;
      keys.add(e.code);
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  function point(e) {
    const box = canvas.getBoundingClientRect();
    mouse = {
      x: ((e.clientX - box.left) * 1100) / box.width,
      y: ((e.clientY - box.top) * 700) / box.height,
    };
  }
  canvas.onpointermove = (e) => {
    if (e.pointerType === 'mouse') point(e);
  };
  canvas.onpointerdown = (e) => {
    if (e.button === 0 && e.pointerType === 'mouse') {
      point(e);
      fire = click = true;
    }
  };
  window.addEventListener('pointerup', (e) => {
    if (e.pointerType === 'mouse') fire = false;
  });
  for (const id of ['move', 'aim', 'shoot']) {
    const el = document.getElementById(id);
    const drag = (e) => {
      if (!el.hasPointerCapture(e.pointerId)) return;
      if (id === 'shoot') {
        fire = true;
        return;
      }
      const box = el.getBoundingClientRect(),
        dx = e.clientX - box.left - box.width / 2,
        dy = e.clientY - box.top - box.height / 2;
      const a = Math.atan2(dy, dx),
        rad = Math.min(1, Math.hypot(dx, dy) / (box.width * 0.36));
      el.firstElementChild.style.transform =
        'translate(' +
        Math.cos(a) * rad * 30 +
        '%, ' +
        Math.sin(a) * rad * 30 +
        '%)';
      if (id === 'move') move = { a, rad };
      else {
        aim = a;
        mouse = null;
      }
    };
    el.onpointerdown = (e) => {
      el.setPointerCapture(e.pointerId);
      if (id === 'shoot') click = true;
      drag(e);
    };
    el.onpointermove = drag;
    el.onlostpointercapture = () => {
      if (id === 'shoot') fire = false;
      else {
        el.firstElementChild.style.transform = '';
        if (id === 'move') move = null;
      }
    };
  }
  return (t) => {
    const motion = move ?? keyboardMotion(keys);
    const input = {
      turn: 0,
      move: motion.rad,
      heading: motion.a,
      aim: mouse && t ? Math.atan2(mouse.y - t.y, mouse.x - t.x) : aim,
      fire: click || fire || keys.has('Space'),
    };
    click = false;
    return input;
  };
}
