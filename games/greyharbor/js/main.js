import { authManager } from '../../../js/auth.js';
import { sfx } from '../../../js/sfx.js';
import * as saves from './storage.js';
import { createGame, act, decide, advance, finish, count, money } from './engine.js';
import { $, setupMap, hud, drawMap, panel, btn } from './view.js';
import { sheetFor, slotSheet } from './sheets.js';
import { icon } from './icons.js';
import { radio } from './radio.js';

const ui = { area: 0, layer: 0, recruit: 0, music: false, muted: sfx.isMuted(), scale: 1, x: 0, y: 0 };
const dialog = $('sheet');
let game,
  which = '',
  args,
  slots = [],
  toastTimer,
  busy = false,
  drag;
function notify(message, time = 2600) {
  clearTimeout(toastTimer);
  (dialog.open ? dialog : document.body).append($('toast'));
  $('toast').textContent = message;
  $('toast').classList.add('up');
  toastTimer = setTimeout(() => $('toast').classList.remove('up'), time);
}
function zoom(step = 0) {
  const map = $('map');
  const old = ui.scale;
  if (step !== null) ui.scale = step ? Math.max(1, Math.min(2, old + step * 0.25)) : 1;
  for (const [k, dimension] of [
    ['x', map.clientWidth],
    ['y', map.clientHeight],
  ]) {
    const edge = (dimension * (ui.scale - 1)) / 2;
    ui[k] = Math.max(-edge, Math.min(edge, (ui[k] * ui.scale) / old));
  }
  $('world').style.transform = `translate(${ui.x}px,${ui.y}px) scale(${ui.scale})`;
  map.classList.toggle('zoomed', ui.scale > 1);
  $('zoom').children[0].disabled = ui.scale >= 2;
  $('zoom').children[1].disabled = ui.scale <= 1;
}
function move(e) {
  if (!drag || drag.id !== e.pointerId) return;
  ui.x = e.clientX - drag.x;
  ui.y = e.clientY - drag.y;
  zoom(null);
}
function render() {
  hud(game, ui.muted);
  drawMap(game, ui);
  panel(game, ui);
}
function close() {
  which = '';
  document.body.append($('toast'));
  dialog.close();
}
function forced() {
  return which === 'report' || (which === 'ending' && game.ending === null);
}
function show(name, arg, keep = false) {
  const y = keep ? dialog.querySelector('.body')?.scrollTop || 0 : 0;
  which = name;
  args = arg;
  const page = name === 'saves' ? slotSheet(slots) : sheetFor(name, game, ui, arg);
  const management = ['lots', 'team', 'trade', 'vote', 'law', 'gang'].includes(name);
  dialog.className = page.wide ? 'wide' : '';
  document.body.append($('toast'));
  dialog.innerHTML = `<div class="bar"><h2 id="sheetTitle">${page.title}</h2>
    ${forced() ? '' : btn('close', '关闭', icon('x', 22))}</div>
    ${management ? `<div class="budget"><b>${money(game.cash)}</b><span>◆　${game.ap} / 3 行动点</span></div>` : ''}
    <div class="body">${page.content}</div>
    ${page.footer.trim() ? '<div class="foot">' + page.footer + '</div>' : ''}`;
  if (!dialog.open) dialog.showModal();
  dialog.querySelector('.body').scrollTop = y;
}
function persist() {
  return saves.write(0, game).catch((e) => notify(e.message, 7500));
}
async function saveScreen() {
  slots = await Promise.all([0, 1, 2, 3].map(saves.read));
  show('saves');
}
function resume() {
  close();
  ui.area = 0;
  ui.recruit = 0;
  ui.layer = 0;
  zoom();
  render();
  if (game.report) show('report');
  else if (game.options.length || game.ending !== null) show('ending');
}
function action(arg) {
  const [group, id, index] = arg.split(':');
  const output = act(game, group, +id, +index);
  if (!output) return;
  if (group === 'hire') ui.recruit = 0;
  if (which === 'action') show('lots');
  else show(which, args, true);
  render();
  sfx.play('cash');
  notify(output);
  return persist();
}
async function dispatch(cmd) {
  const [key, a, b, c] = cmd.split(':'),
    n = Number(a);
  switch (key) {
    case 'map':
      close();
      zoom();
      $('map').scrollIntoView({ block: 'nearest' });
      break;
    case 'music':
      if (ui.muted) ui.muted = sfx.toggleMute();
      ui.music = radio(!ui.music);
      hud(game, ui.muted);
      show('settings');
      break;
    case 'sound':
      ui.muted = sfx.toggleMute();
      if (ui.muted) ui.music = radio(false);
      hud(game, ui.muted);
      if (which === 'settings') show(which);
      notify(ui.muted ? '声音已关闭' : '声音已开启');
      break;
    case 'area': {
      const again = ui.area === n;
      ui.area = n;
      drawMap(game, ui);
      panel(game, ui);
      if (again) show('lots');
      else if (matchMedia('(max-width: 820px)').matches) $('intel').scrollIntoView({ block: 'nearest' });
      break;
    }
    case 'switch':
      ui.area = n;
      render();
      show('lots');
      break;
    case 'relation':
      dialog.querySelectorAll('.entry')[n - 1]?.scrollIntoView({ block: 'center' });
      break;
    case 'recruit':
      ui.recruit = n;
      show('team');
      break;
    case 'layer':
      ui.layer = n;
      drawMap(game, ui);
      break;
    case 'zoom':
      zoom(n);
      break;
    case 'act':
      if (a === 'lot' && c === '0' && game.lots[b].owner > 0) show('action', [a, b, c].join(':'));
      else await action([a, b, c].join(':'));
      break;
    case 'commit':
      await action([a, b, c].join(':'));
      break;
    case 'decide':
      if (decide(game, n)) {
        close();
        render();
        sfx.play('play');
        await persist();
      }
      break;
    case 'end':
      show(game.ending !== null ? 'ending' : 'end');
      break;
    case 'focus':
      close();
      document.querySelector('.choice')?.focus();
      break;
    case 'advance':
      if (advance(game)) {
        render();
        show('report');
        sfx.play('round_start');
        await persist();
      }
      break;
    case 'continue':
      game.report = null;
      if (game.options.length) show('ending');
      else {
        close();
        window.scrollTo(0, 0);
      }
      await persist();
      break;
    case 'finish':
      if (finish(game, n)) {
        render();
        show('ending');
        await persist();
        sfx.play(n < 4 ? 'win' : 'pass');
        authManager
          .recordGameResult({
            gameId: 'greyharbor',
            matchKey: game.id,
            wonRound: n < 4,
            wonMatch: n < 4,
            pointsEarned: game.rep + game.power + count(game) * 5,
          })
          .catch(() => notify('战绩同步暂不可用'));
      }
      break;
    case 'saves':
      await saveScreen();
      break;
    case 'save':
      if (slots[n]) {
        show('overwrite', n);
        break;
      }
      await saves.write(n, game);
      await saveScreen();
      notify('已保存至手动档 0' + n);
      break;
    case 'write':
      await saves.write(n, game);
      await saveScreen();
      notify('存档已更新');
      break;
    case 'load':
      show('restore', n);
      break;
    case 'restore':
      game = structuredClone(slots[n].game);
      resume();
      notify('进度已恢复');
      await persist();
      break;
    case 'new':
      game = createGame();
      resume();
      await persist();
      break;
    case 'close':
      if (!forced()) close();
      break;
    case 'team':
      ui.recruit = 0;
      show(key);
      break;
    default:
      show(key, n);
  }
}

async function start() {
  authManager.init().catch(() => {});
  setupMap();
  try {
    const saved = await saves.initialize();
    game = saved?.game || createGame();
    resume();
    if (!saved) await persist();
    if (saves.localOnly()) notify('浏览器存储不可用，刷新后进度将丢失。', 8000);
  } catch (e) {
    game = createGame();
    resume();
    notify('自动存档无法读取，请检查手动存档。', 8000);
  }
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    if (!forced()) close();
  });
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog && !forced()) {
      const r = dialog.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
    }
  });
  document.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-do]');
    if (!el || busy || el.disabled) return;
    busy = true;
    try {
      if (!['sound', 'music'].includes(el.dataset.do)) sfx.play('tap');
      await dispatch(el.dataset.do);
    } catch (err) {
      console.error(err);
      notify(err.message || '操作暂时无法完成');
    } finally {
      busy = false;
    }
  });
  $('world').addEventListener('pointerdown', (e) => {
    if (ui.scale === 1 || e.target.closest('button')) return;
    $('world').setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX - ui.x, y: e.clientY - ui.y };
  });
  $('world').addEventListener('pointermove', move);
  $('world').addEventListener('lostpointercapture', () => {
    drag = null;
  });
  window.addEventListener('resize', () => zoom());
}
start();
