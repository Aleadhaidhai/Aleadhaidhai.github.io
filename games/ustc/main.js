import { createWorld } from './world.js';
import { walk, drawMap } from './walk.js';
import { sfx } from '../../js/sfx.js';
import { authManager } from '../../js/auth.js';

const $ = (id) => document.getElementById(id);
const icon = (name) => '<svg aria-hidden="true"><use href="#' + name + '"/></svg>';
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const saveKey = 'ustc.walk.stamps.1';
let stamps = new Set();
try {
  const data = JSON.parse(localStorage.getItem(saveKey));
  if (Array.isArray(data)) stamps = new Set(data.filter((i) => Number.isInteger(i) && i >= 0 && i < 15));
} catch {}
let tour,
  world,
  controller,
  index = 0,
  target = 0,
  near = -1,
  playing = false,
  ready = false,
  dark = false;
let now = 0,
  previous = 0,
  lastUI = 0,
  statusTimer,
  helpTimer,
  ambientTimer,
  stepTime = 0,
  slow = 0;
const player = { x: 0, y: 1.76, z: 0, yaw: 0, pitch: 0.08, fov: 69 };
const keys = new Set(),
  stick = { x: 0, y: 0 },
  panel = $('panel');
const place = () => tour[index],
  has = (i) => stamps.has(index * 5 + i);
const count = () => place().stops.filter((_, i) => has(i)).length;
function message(s, ms = 0) {
  clearTimeout(statusTimer);
  $('status').hidden = !s;
  $('status').textContent = s;
  if (ms) statusTimer = setTimeout(() => message(''), ms);
}
function totals() {
  $('total').textContent = stamps.size + ' / 15';
  $('journal').lastElementChild.textContent = stamps.size + '/15';
  $('progress').textContent = count() + '/5';
}
function nextTarget() {
  const order = index === 2 ? [1, 2, 3, 0, 4] : [0, 1, 2, 3, 4];
  target = order.find((i) => !has(i)) ?? 0;
}
function cameraPose() {
  const phone = innerWidth / innerHeight < 0.92;
  const views = phone
    ? [
        [0, 3.1, 28, 0, -0.055, 80],
        [14, 3.2, 27, -0.43, 0.1, 89],
        [0, 3, 33, 0, 0.13, 90],
      ]
    : [
        [-17, 3.6, 22, 0.024, 0.089, 54],
        [15, 4, 22, -0.25, 0.224, 65],
        [0, 3, 30, -0.18, 0.28, 65],
      ];
  const [x, y, z, yaw, pitch, fov] = views[index];
  return { x, y, z, yaw: yaw + (reduced ? 0 : Math.sin(now * 0.14) * 0.021), pitch, fov };
}
function resetPlayer() {
  [player.x, player.z] = place().spawn;
  player.pitch = index === 2 ? 0.23 : index === 1 ? 0.15 : 0.085;
  player.yaw = index === 1 ? -0.18 : 0;
  near = -1;
  nextTarget();
  stopMoving();
}
function pauseControls() {
  keys.clear();
  drag = null;
  joy = null;
  stick.x = stick.y = 0;
  $('joystick').firstElementChild.style.transform = '';
}
function stopMoving() {
  pauseControls();
  player.y = 1.76;
}
function showGame(on) {
  playing = on;
  document.body.classList.toggle('playing', playing);
  for (const id of ['homeMenu', 'backHub', 'mast']) $(id).hidden = on;
  for (const id of ['hud', 'location', 'leave']) $(id).hidden = !on;
  $('where').textContent = place().name;
  stopMoving();
  clearTimeout(helpTimer);
  if (on) {
    document.querySelectorAll('.keys,.touchHelp').forEach((o) => (o.hidden = false));
    helpTimer = setTimeout(
      () => document.querySelectorAll('.keys,.touchHelp').forEach((o) => (o.hidden = true)),
      8500,
    );
    updateHud();
    ambience();
  } else clearTimeout(ambientTimer);
}
async function select(i, enter = false) {
  controller?.abort();
  controller = new AbortController();
  const { signal } = controller;
  const c = tour[i];
  ready = false;
  $('start').disabled = true;
  $('poster').style.backgroundImage = 'url(art/' + c.id + '.webp)';
  $('poster').style.opacity = '1';
  document.querySelectorAll('[data-place]').forEach((el, j) => el.setAttribute('aria-pressed', i === j));
  message('正在前往' + c.name + '…');
  try {
    await world.load(c, signal);
    if (signal.aborted) return;
    index = i;
    resetPlayer();
    totals();
    showGame(enter);
    world.render(enter ? player : cameraPose(), 0);
    ready = true;
    $('start').disabled = false;
    $('poster').style.opacity = 0;
    message('');
    if (enter) message(place().name + ' · 寻找五枚风景章', 2400);
  } catch (e) {
    if (signal.aborted) return;
    console.error(e);
    showGame(false);
    message('场景载入失败，请重新选择校区或刷新重试。');
  }
}
function start() {
  if (!ready) return;
  try {
    authManager.markGamePlayed('ustc');
  } catch {}
  sfx.play('travel');
  showGame(true);
  message(
    matchMedia('(pointer:coarse)').matches ? '靠近景点，点按钮盖章' : '靠近景点，按 E 或点按钮盖章',
    3200,
  );
  $('start').blur();
}
function updateHud() {
  const c = place(),
    spot = c.stops[target];
  const distance = (s) => Math.hypot(s[2] - player.x, s[3] - player.z);
  const j = c.stops.findIndex((s) => distance(s) <= 4.2);
  $('guide').firstElementChild.style.transform =
    'rotate(' + (Math.atan2(spot[2] - player.x, player.z - spot[3]) - player.yaw) + 'rad)';
  $('guide').children[1].textContent = spot[0];
  $('guide').lastElementChild.textContent = Math.round(distance(spot)) + ' m';
  $('guide').hidden = count() === 5 && has(target);
  if (j !== near || (j < 0 && !$('claim').hidden)) {
    near = j;
    $('claim').hidden = j < 0;
    if (j >= 0)
      $('claim').innerHTML =
        icon(has(j) ? 'check' : c.stops[j][1]) + (has(j) ? '回看 · ' : '盖章 · ') + c.stops[j][0];
  }
  drawMap($('radar'), c, player, target, has);
}
function open(html) {
  stopMoving();
  $('inside').innerHTML = html;
  if (!panel.open) panel.showModal();
  panel.scrollTop = 0;
}
function journal() {
  if (!tour) return;
  const body = tour
    .map(
      (c, j) =>
        '<h3>' +
        c.name +
        '</h3><div class="stamps">' +
        c.stops
          .map(([name, shape], i) => {
            const got = stamps.has(j * 5 + i);
            return (
              '<button data-stamp="' +
              (j * 5 + i) +
              '" class="stamp ' +
              (got ? 'got' : '') +
              '" title="' +
              name +
              '"><i>' +
              icon(shape) +
              '</i>' +
              {
                lake: name,
                gate: '校门',
                book: '图书馆',
                food: '食堂',
                home: '宿舍',
                ball: j === 0 ? '羽毛球馆' : '体育馆',
              }[shape] +
              '</button>'
            );
          })
          .join('') +
        '</div>',
    )
    .join('');
  open(
    '<h2>风景印章册</h2><p>' +
      (stamps.size === 15
        ? '十五枚风景章已集齐，三段旅程都留在这里。'
        : '已收集 ' + stamps.size + ' / 15 枚 · 选择一枚印章查看景点') +
      '</p>' +
      body +
      '<footer>非官方校园艺术重构 · 进度保存在此浏览器<button id="goBack" class="primary">返回</button></footer>',
  );
  $('goBack').onclick = () => panel.close();
  panel.querySelectorAll('[data-stamp]').forEach(
    (el) =>
      (el.onclick = () => {
        const n = Number(el.dataset.stamp);
        if (stamps.has(n)) memory(n, false, true);
        else {
          panel.close();
          if (ready && index === Math.floor(n / 5)) {
            if (!playing) start();
            track(n % 5);
          } else
            select(Math.floor(n / 5), true).then(() => {
              if (ready && Math.floor(n / 5) === index) track(n % 5);
            });
        }
      }),
  );
}
function track(i) {
  target = i;
  updateHud();
  message('目标 · ' + place().stops[i][0] + '　点小地图可直达', 2300);
}
function map() {
  if (!ready || !playing) return;
  open(
    '<h2>' +
      place().name +
      ' · 地图</h2><canvas id="largeMap" width="720" height="720" style="width:100%;height:clamp(100px,25vh,236px);object-fit:contain;background:#244d47;border-radius:14px;margin-top:16px"></canvas>' +
      place()
        .stops.map(
          ([name, shape], i) =>
            '<div class="row">' +
            icon(has(i) ? 'check' : shape) +
            '<b>' +
            (i + 1) +
            '　' +
            name +
            '</b><button data-track="' +
            i +
            '">指路</button><button data-warp="' +
            i +
            '">直达</button></div>',
        )
        .join('') +
      '<footer>游戏路线已缩短<button id="switch" class="primary">换校区</button></footer>',
  );
  drawMap($('largeMap'), place(), player, target, has);
  $('switch').onclick = () => {
    panel.close();
    showGame(false);
  };
  panel.querySelectorAll('[data-track]').forEach(
    (b) =>
      (b.onclick = () => {
        panel.close();
        track(+b.dataset.track);
      }),
  );
  panel.querySelectorAll('[data-warp]').forEach(
    (b) =>
      (b.onclick = () => {
        const i = +b.dataset.warp;
        const [, , x, z, yaw] = place().stops[i];
        Object.assign(player, { x, z, yaw, pitch: i === 1 ? (index === 0 ? 0.43 : 0.65) : 0.095 });
        target = i;
        near = -1;
        panel.close();
        updateHud();
        sfx.play('travel');
        message('');
      }),
  );
}
function memory(n, fresh, fromJournal = false) {
  const i = Math.floor(n / 5),
    c = tour[i],
    [name, shape, , , , description] = c.stops[n % 5];
  const full = fresh && count() === 5;
  const title = full ? (stamps.size === 15 ? '三校区全收集！' : c.name + ' · 五枚集齐') : name;
  const go = tour.findIndex((v, j) => v.stops.some((_, k) => !stamps.has(j * 5 + k)));
  const label = fromJournal
    ? '返回印章册'
    : full
      ? go === -1
        ? '查看印章册'
        : '前往' + tour[go].name
      : '继续漫游';
  open(
    '<section class="memory"><div class="medal">' +
      icon(shape) +
      '</div><h2>' +
      title +
      '</h2><p>' +
      (full ? name + ' · ' : '') +
      description +
      '</p><button class="primary" id="resume">' +
      label +
      icon('go') +
      '</button></section>',
  );
  $('resume').onclick = () => {
    if (fromJournal || (full && go === -1)) journal();
    else {
      panel.close();
      if (full) select(go, true);
    }
  };
}
function collect() {
  if (!playing || !ready || panel.open) return;
  updateHud();
  if (near < 0) {
    message('走到景点四米内即可盖章', 2000);
    return;
  }
  const n = index * 5 + near,
    fresh = !stamps.has(n);
  if (fresh) {
    stamps.add(n);
    sfx.play('recruit');
    totals();
    nextTarget();
    try {
      localStorage.setItem(saveKey, JSON.stringify([...stamps]));
    } catch {
      message('浏览器禁止存储，进度仅保留到本次离开。', 4000);
    }
  }
  memory(n, fresh);
  near = -1;
  updateHud();
}

let drag = null,
  joy = null;
const keymap = { KeyM: map, KeyE: collect, KeyJ: journal };
addEventListener('keydown', (e) => {
  if (!playing || panel.open || !ready || e.ctrlKey || e.altKey || e.metaKey) return;
  if (e.code === 'Escape') {
    showGame(false);
    return;
  }
  if (e.code.startsWith('Arrow')) e.preventDefault();
  if (keymap[e.code] && !e.repeat) keymap[e.code]();
  else keys.add(e.code);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', stopMoving);
document.addEventListener('visibilitychange', () => {
  stopMoving();
  previous = 0;
});
const canvas = $('scene');
canvas.addEventListener('pointerdown', (e) => {
  if (!playing || panel.open || drag) return;
  canvas.setPointerCapture(e.pointerId);
  drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
});
canvas.addEventListener('pointermove', (e) => {
  if (drag?.id !== e.pointerId) return;
  const sensitivity = e.pointerType === 'touch' ? 0.005 : 0.0037;
  player.yaw += (e.clientX - drag.x) * sensitivity;
  player.pitch = Math.min(1.38, Math.max(-1.26, player.pitch - (e.clientY - drag.y) * sensitivity));
  drag.x = e.clientX;
  drag.y = e.clientY;
});
canvas.onlostpointercapture = () => (drag = null);
function steer(e) {
  if (joy !== e.pointerId) return;
  const b = $('joystick').getBoundingClientRect(),
    r = b.width * 0.38;
  const dx = e.clientX - b.left - b.width / 2,
    dy = e.clientY - b.top - b.height / 2,
    k = Math.max(r, Math.hypot(dx, dy));
  stick.x = dx / k;
  stick.y = dy / k;
  $('joystick').firstElementChild.style.transform = 'translate(' + stick.x * r + 'px,' + stick.y * r + 'px)';
}
$('joystick').onpointerdown = (e) => {
  joy = e.pointerId;
  $('joystick').setPointerCapture(joy);
  steer(e);
};
$('joystick').onpointermove = steer;
$('joystick').onlostpointercapture = () => {
  joy = null;
  stick.x = stick.y = 0;
  $('joystick').firstElementChild.style.transform = '';
};
function soundUI() {
  $('audio').innerHTML = icon(sfx.isMuted() ? 'mute' : 'sound');
  $('audio').setAttribute('aria-pressed', !sfx.isMuted());
}
function ambience() {
  clearTimeout(ambientTimer);
  if (!playing || sfx.isMuted()) return;
  if (!document.hidden && !panel.open) {
    const f = 1750 + Math.random() * 780;
    for (const delay of [0, 0.19, 0.27]) sfx._tone(f, 0.105, { volume: 0.013, delay, endFreq: f * 1.24 });
  }
  ambientTimer = setTimeout(ambience, 3800 + Math.random() * 6100);
}
$('audio').onclick = () => {
  sfx.toggleMute();
  soundUI();
  ambience();
};
soundUI();
$('day').onclick = () => {
  if (!world) return;
  dark = !dark;
  world.lighting(dark);
  $('day').innerHTML = icon(dark ? 'sun' : 'moon');
  $('day').title = dark ? '切换晴天' : '切换黄昏';
  $('day').setAttribute('aria-label', $('day').title);
};
$('screen').hidden = !document.fullscreenEnabled;
$('screen').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    message('此浏览器无法开启全屏', 2000);
  }
};
$('leave').onclick = () => {
  showGame(false);
  message('');
};
$('start').onclick = start;
$('start').disabled = true;
$('openJournal').onclick = $('journal').onclick = journal;
$('mini').onclick = $('location').onclick = $('guide').onclick = map;
$('claim').onclick = collect;
panel.querySelector('.close').onclick = () => panel.close();
panel.onclick = (e) => {
  if (e.target !== panel) return;
  const b = panel.getBoundingClientRect();
  if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) panel.close();
};
document.querySelectorAll('[data-place]').forEach(
  (el) =>
    (el.onclick = () => {
      if (tour && world) select(+el.dataset.place);
    }),
);

function frame(ms) {
  requestAnimationFrame(frame);
  if (!ready || panel.open || document.hidden) return;
  const raw = (ms - previous) / 1000;
  if (!playing && raw < 1 / 24) return;
  previous = ms;
  const dt = Math.min(raw, 0.1);
  if (!reduced) now += dt;
  if (playing) {
    const held = (k) => (keys.has(k) ? 1 : 0);
    const forward = held('KeyW') + held('ArrowUp') - held('KeyS') - held('ArrowDown') - stick.y;
    const side = held('KeyD') - held('KeyA') + stick.x;
    player.yaw += (held('ArrowRight') - held('ArrowLeft')) * dt * 1.92;
    const fast = keys.has('ShiftLeft') || keys.has('ShiftRight') || Math.hypot(stick.x, stick.y) > 0.96;
    const x = player.x,
      z = player.z;
    walk(place(), player, forward, side, dt, fast);
    if (x !== player.x || z !== player.z) {
      stepTime += Math.hypot(player.x - x, player.z - z);
      if (stepTime > 1.85) {
        stepTime = 0;
        if (!sfx.isMuted()) sfx._tone(122, 0.069, { volume: 0.032, endFreq: 44, type: 'triangle' });
      }
      if (!reduced) player.y = 1.76 + Math.sin(stepTime * 3.396) * 0.032;
    }
    if (ms - lastUI > 60) {
      updateHud();
      lastUI = ms;
    }
    if (raw > 0.045 && ++slow > (raw > 0.15 ? 5 : 32)) {
      world.reduce();
      slow = 0;
    }
    if (raw < 0.033) slow = Math.max(0, slow - 1);
  }
  world.render(playing ? player : cameraPose(), reduced ? 0 : dt);
}
async function boot() {
  try {
    tour = await (await fetch('./Native/Content/Scenes/tour.json')).json();
    totals();
    world = createWorld(canvas);
    requestAnimationFrame(frame);
    await select(0);
  } catch (e) {
    console.error(e);
    message('无法启动三维场景，请检查网络并使用支持 WebGL 2 的浏览器。');
  }
}
boot();
