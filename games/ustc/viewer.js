import { OrbitControls, Vector3 } from './vendor/engine.js?v=orbit';

// Match the original preview's focus distances and portrait framing.
export function sceneViews(cameras, focus) {
  const views = cameras.map((camera, i) => {
    const position = camera.getWorldPosition(new Vector3());
    const target = position.clone().addScaledVector(camera.getWorldDirection(new Vector3()), (focus ?? [48, 197, 16.3])[i]);
    return { position, target, fov: camera.fov, framing: focus ? [1.49, 1.48, 1.59, 1.5][i] : null };
  });
  if (!focus) views.push({ position: new Vector3(91, 61, -168), target: new Vector3(0, 23.5, -32), fov: 41.2 });
  return views;
}

export function viewFov(view, index, aspect) {
  const margin = [1.02, 1.13, 1.01, 1.055][index];
  const width = Math.max(1, (view.framing ?? (index === 0 ? 1.055 : 1.24)) / aspect);
  return Math.min(121.5, Math.atan(Math.tan(view.fov * Math.PI / 360) * margin * width) * 360 / Math.PI);
}

export function createViewer(canvas, camera, reduced) {
  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, {
    rotateSpeed: 0.63, panSpeed: 0.64, zoomSpeed: 0.79,
    minDistance: 2.1, maxDistance: 360, minPolarAngle: 0.028, maxPolarAngle: Math.PI * 0.79,
  });
  let views, gate;
  const buttons = document.querySelectorAll('#views button');
  let index = 0, flight, timer, dirty = true;
  function invalidate() {
    dirty = true;
  }
  canvas.addEventListener('webglcontextrestored', invalidate);
  function focus(active) {
    clearTimeout(timer);
    document.body.classList.toggle('observing', active);
  }
  function fade() {
    focus(true);
    timer = setTimeout(() => focus(false), 1500);
  }
  controls.addEventListener('start', () => {
    flight = null;
    focus(true);
  });
  controls.addEventListener('end', fade);
  controls.addEventListener('change', () => {
    invalidate();
    if (camera.position.y < 0.54) {
      camera.position.y = 0.54;
      camera.lookAt(controls.target);
    }
  });
  function project(fov) {
    invalidate();
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
  function resize() {
    if (views) project(viewFov(views[index], index, camera.aspect));
  }
  addEventListener('resize', resize);
  function select(i, animate = !reduced) {
    index = i;
    buttons.forEach((b, j) => b.setAttribute('aria-pressed', i === j));
    if (animate) {
      flight = {
        start: performance.now(), position: camera.position.clone(),
        target: controls.target.clone(), fov: camera.fov,
      };
    } else {
      flight = null;
      camera.position.copy(views[i].position);
      controls.target.copy(views[i].target);
      resize();
      controls.update();
    }
  }
  function update(ms) {
    if (!flight) return;
    const view = views[index];
    const t = Math.max(0, Math.min(1, (ms - flight.start) / 720));
    const k = t * t * (3 - 2 * t);
    // Sweep around the east side instead of flying through the tower on rear views.
    const a = flight.position, b = view.position;
    camera.position.lerpVectors(a, b, k);
    const middle = gate ? -2.8 : -36;
    if ((a.z < middle) !== (b.z < middle)) camera.position.x += (gate ? 23 : 75) * Math.sin(Math.PI * k);
    controls.target.lerpVectors(flight.target, view.target, k);
    project(flight.fov + (viewFov(view, index, camera.aspect) - flight.fov) * k);
    controls.update();
    if (t === 1) flight = null;
  }
  function zoom(factor) {
    flight = null;
    camera.position.sub(controls.target).multiplyScalar(factor).add(controls.target);
    controls.update();
    fade();
  }
  buttons.forEach((button, i) => (button.onclick = () => select(i)));
  document.getElementById('zoomIn').onclick = () => zoom(0.799);
  document.getElementById('zoomOut').onclick = () => zoom(1.26);
  document.getElementById('resetView').onclick = () => select(index);
  return {
    setScene(campus, cameras) {
      gate = campus.id === 'jinzhai';
      views = sceneViews(cameras, campus.focus);
      const labels = gate
        ? ['正面全景', '建筑鸟瞰', '题字近景', '校内回望']
        : ['正面仰视', '建筑鸟瞰', '入口近景', '背面露台'];
      buttons.forEach((button, i) => {
        button.lastChild.textContent = labels[i];
        button.title = (i + 1) + ' · ' + labels[i];
      });
      controls.maxDistance = gate ? 95 : 360;
      select(0, false);
    },
    invalidate,
    needsRender(ms) {
      update(ms);
      const changed = dirty;
      dirty = false;
      return changed;
    },
    enable(on) {
      invalidate();
      controls.enabled = on;
      flight = null;
      focus(false);
      document.getElementById('viewer').hidden = !on;
    },
    key(key) {
      if (/^[0-4]$/.test(key)) select(key === '0' ? index : Number(key) - 1);
    },
  };
}
