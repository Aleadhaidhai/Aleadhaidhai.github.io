import { authManager } from '../../../js/auth.js';
import { sfx } from '../../../js/sfx.js';
import { adjacent, createGame, isSolved, move, restart, undo } from './engine.js';
import { LEVELS, hintTile } from './levels.js';
import { inCampaign, lastLevel, lastSize, levelRecords, load, loadLevel, save } from './storage.js';

const $ = (id) => document.getElementById(id);
const board = $('board');
const dialog = $('panel');
const picker = $('picker');
const icons = './assets/icons.svg#';
const tiles = new Map();
let game, best, startedAt = null, timer, onConfirm, noticeTimer;
let level = 0; // 自由棋盘为 0，闯关从第 1 关开始。

function timeText(ms) {
  if (ms == null) return '--:--';
  const seconds = Math.floor(ms / 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return pad(Math.floor(seconds / 60)) + ':' + pad(seconds % 60);
}

function notice(message) {
  $('notice').textContent = message;
  $('notice').hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { $('notice').hidden = true; }, 6000);
}

function persist() {
  const status = save(game, best, level);
  if (status === 'changed') {
    openBoard(level ? loadLevel(level) : load(game.size), level, false);
    notice('另一标签页已更新这局游戏，已载入最新进度。');
    return false;
  }
  if (status === 'memory') notice('无法保存到浏览器，刷新后本次进度将丢失。');
  return true;
}

function updateTime() {
  const elapsed = game.elapsed + (startedAt === null ? 0 : performance.now() - startedAt);
  const text = timeText(elapsed);
  if (text !== $('time').textContent) $('time').textContent = text;
}

// 只统计当前棋盘在前台可操作的时间，避免用定时器的回调次数计时。
function checkpoint() {
  if (startedAt === null) return;
  const now = performance.now();
  game.elapsed += now - startedAt;
  startedAt = now;
}

function stopClock() {
  checkpoint();
  startedAt = null;
  clearInterval(timer);
}

function pause() {
  if (startedAt === null) return;
  stopClock();
  updateTime();
  if (!persist()) stopClock();
}

function resume() {
  if (startedAt !== null || document.hidden || dialog.open || picker.open || !game.moves || isSolved(game.board)) return;
  startedAt = performance.now();
  timer = setInterval(updateTime, 200);
}

function draw() {
  const { size, moves, history } = game;
  const won = isSolved(game.board);
  const gap = game.board.indexOf(0);
  game.board.forEach((value, position) => {
    const tile = tiles.get(value);
    const col = position % size;
    const row = Math.floor(position / size);
    tile.style.transform = `translate(${col * 100}%, ${row * 100}%)`;
    tile.classList.remove('suggested');
    if (!value) return;
    const correct = value === position + 1;
    const active = !won && adjacent(position, gap, size);
    tile.classList.toggle('correct', correct);
    tile.setAttribute('aria-label', `${value}，第${row + 1}行第${col + 1}列${correct ? '，已归位' : ''}`);
    tile.setAttribute('aria-disabled', String(!active));
    tile.tabIndex = active ? 0 : -1;
  });
  $('moves').textContent = moves;
  $('best').textContent = timeText(best?.time);
  $('undo').disabled = won || !history.length;
  $('restart').disabled = !moves;
  $('tip').hidden = !level || won;
  $('advance').hidden = !level || !won;
  if (level) {
    $('hint').textContent = won
      ? `第 ${level} 关已通过，用了 ${moves} 步`
      : `第 ${level} 关最少 ${LEVELS[level - 1].steps} 步，按顺序排好 1 到 8`;
  } else {
    $('hint').textContent = won ? '全部归位！重玩本局或换一局挑战' : '按从小到大的顺序排列，右下角留空';
  }
  updateTime();
}

function showHint() {
  const value = hintTile(game.board);
  if (!value) return;
  const blank = game.board.indexOf(0);
  const step = blank - game.board.indexOf(value);
  const [direction, angle] = { 1: ['右', 0], '-1': ['左', 180], 3: ['下', 90], '-3': ['上', -90] }[step];
  tiles.get(value).classList.add('suggested');
  const arrow = tiles.get(0);
  arrow.classList.add('suggested');
  arrow.style.setProperty('--turn', angle + 'deg');
  $('hint').textContent = `把数字 ${value} 向${direction}滑一格`;
  $('live').textContent = $('hint').textContent;
  sfx.play('select');
}

// 每个数字对应一个固定节点，滑动时只更新所在位置，保留动画和键盘焦点。
function openBoard(slot, number = 0, write = true) {
  stopClock();
  level = number;
  ({ game, best } = slot);
  for (const button of $('sizes').children) {
    const active = level ? button.id === 'campaign' : Number(button.dataset.size) === game.size;
    button.setAttribute('aria-pressed', String(active));
  }
  $('freeRecord').hidden = $('shuffle').hidden = Boolean(level);
  $('chooseLevel').hidden = !level;
  if (level) {
    $('level').textContent = `${level} / ${LEVELS.length}`;
    $('chooseLevel').setAttribute('aria-label', `选关，当前第 ${level} 关，共 ${LEVELS.length} 关`);
    $('advance').textContent = level === LEVELS.length ? '选关' : '下一关';
  }
  board.setAttribute('aria-label', `${game.size} 行 ${game.size} 列数字棋盘`);
  board.style.setProperty('--size', game.size);
  tiles.clear();
  board.replaceChildren();
  for (const value of game.board) {
    const tile = document.createElement(value ? 'button' : 'div');
    tile.className = value ? 'tile' : 'empty';
    if (value) {
      tile.dataset.tile = value;
      const face = document.createElement('span');
      face.textContent = value;
      tile.append(face);
    }
    board.append(tile);
    tiles.set(value, tile);
  }
  draw();
  resume();
  if (write) persist();
}

function showDialog({ title, message = '', action, confirm, rules = false, won = false }) {
  pause();
  $('dialogTitle').textContent = title;
  $('message').textContent = message;
  $('message').hidden = !message;
  $('rules').hidden = !rules;
  $('records').hidden = !(rules || won);
  $('recordTitle').textContent = level ? `第 ${level} 关本机纪录` : `${game.size} × ${game.size} 本机纪录`;
  $('recordTime').textContent = '最快 ' + timeText(best?.time);
  $('recordMoves').textContent = `最少 ${best?.moves ?? '--'} 步`;
  dialog.querySelector('.cup').toggleAttribute('hidden', !won);
  $('cancel').hidden = rules;
  $('cancel').textContent = won ? '查看棋盘' : '取消';
  $('confirm').textContent = action;
  onConfirm = confirm;
  dialog.returnValue = '';
  dialog.showModal();
  (rules || won ? $('confirm') : $('cancel')).focus();
}

dialog.addEventListener('close', () => {
  if (dialog.returnValue === 'confirm') onConfirm?.();
  resume();
});

function newGame(retry) {
  const replace = () => {
    openBoard({ game: retry ? restart(game) : createGame(game.size), best }, level);
    sfx.play('round_start');
  };
  if (!game.moves || isSolved(game.board)) return replace();
  showDialog({
    title: retry ? '重玩这一局？' : '换一局？',
    message: retry ? '恢复开局时的排列，步数和用时清零。' : '重新打乱数字，本局进度将丢失。',
    action: retry ? '重玩' : '换一局',
    confirm: replace,
  });
}

function resumeCampaign() {
  const number = lastLevel();
  openBoard(loadLevel(number), number);
}

function selectLevel(number) {
  const slot = loadLevel(number);
  // 已过关的棋盘可直接再挑战，未完成的关卡接着上次玩。
  if (isSolved(slot.game.board)) slot.game = restart(slot.game);
  openBoard(slot, number);
  sfx.play('round_start');
}

function chooseLevel() {
  pause();
  const records = levelRecords();
  $('progress').textContent = `已通过 ${records.filter(Boolean).length} / ${LEVELS.length} 关`;
  $('levels').replaceChildren();
  LEVELS.forEach(({ steps }, index) => {
    const number = index + 1;
    const button = document.createElement('button');
    button.value = number;
    button.disabled = index > 0 && !records[index - 1];
    button.className = 'key';
    if (records[index]) button.classList.add('passed');
    if (number === level) button.setAttribute('aria-current', 'step');
    const state = button.disabled ? '未解锁' : records[index] ? '已通过' : '已解锁';
    button.setAttribute('aria-label', `第 ${number} 关，最少 ${steps} 步，${state}`);
    const lock = button.disabled ? `<svg aria-hidden="true"><use href="${icons}lock" /></svg>` : '';
    button.innerHTML = `第 ${number} 关<small>${lock}最少 ${steps} 步</small>`;
    $('levels').append(button);
  });
  picker.returnValue = '';
  picker.showModal();
  $('levels').querySelector('[aria-current]').focus();
}

picker.addEventListener('close', () => {
  const number = Number(picker.returnValue);
  if (number) selectLevel(number);
  else resume();
});

function advance() {
  if (level === LEVELS.length) chooseLevel();
  else selectLevel(level + 1);
}

function finish() {
  stopClock();
  const { elapsed, moves, size, id } = game;
  const record = !best || elapsed < best.time || moves < best.moves;
  best = { time: Math.min(elapsed, best?.time ?? Infinity), moves: Math.min(moves, best?.moves ?? Infinity) };
  if (!persist()) return;
  draw();
  const points = size * size - 1;
  sfx.play('win');
  const wonTitle = level === LEVELS.length ? '全部通关！' : `第 ${level} 关通过！`;
  showDialog({
    title: level ? wonTitle : record ? '通关！新纪录' : '全部归位！',
    message: `用时 ${timeText(elapsed)}，共 ${moves} 步，获得 ${points} 分。`,
    action: level ? $('advance').textContent : '再来一局',
    confirm: level ? advance : () => newGame(false),
    won: true,
  });
  authManager.recordGameResult({
    gameId: 'number-puzzle', matchKey: id, wonRound: true, wonMatch: true, pointsEarned: points,
  }).catch(() => notice('本局已通关，大厅战绩暂时无法记录。'));
}

function play(value, rewind = false) {
  if (dialog.open || picker.open) return;
  const moved = rewind ? undo(game) : move(game, value);
  if (!moved) return;
  if (isSolved(game.board)) return finish();
  checkpoint();
  if (!persist()) return;
  draw();
  const blank = game.board.indexOf(0);
  $('live').textContent = `第 ${game.moves} 步，空格在第 ${Math.floor(blank / game.size) + 1} 行第 ${blank % game.size + 1} 列`;
  resume();
  sfx.play(rewind ? 'draw' : 'card_land');
}

let touch, swiped = false;
board.addEventListener('pointerdown', (event) => {
  if (!event.isPrimary || event.button !== 0) return;
  swiped = false;
  const target = event.target.closest('.tile');
  if (!target) return;
  target.setPointerCapture(event.pointerId);
  touch = { id: event.pointerId, x: event.clientX, y: event.clientY, tile: Number(target.dataset.tile) };
});
board.addEventListener('pointercancel', () => { touch = null; });
board.addEventListener('pointerup', (event) => {
  if (event.pointerId !== touch?.id) return;
  const { x, y, tile } = touch;
  touch = null;
  const dx = event.clientX - x;
  const dy = event.clientY - y;
  swiped = Math.max(Math.abs(dx), Math.abs(dy)) >= 12;
  if (!swiped) return;
  const step = Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : Math.sign(dy) * game.size;
  if (game.board.indexOf(tile) + step === game.board.indexOf(0)) play(tile);
});
board.addEventListener('click', (event) => {
  // 滑动结束后浏览器可能再合成 click，避免同一数字滑回原位。
  if (swiped && event.detail) return;
  const button = event.target.closest('.tile');
  if (button) play(Number(button.dataset.tile));
});
document.addEventListener('keydown', (event) => {
  if (dialog.open || picker.open || event.altKey || event.ctrlKey || event.metaKey) return;
  const delta = { ArrowUp: game.size, ArrowDown: -game.size, ArrowLeft: 1, ArrowRight: -1 }[event.key];
  if (!delta) return;
  event.preventDefault();
  play(game.board[game.board.indexOf(0) + delta]);
});

$('sizes').addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button || button.getAttribute('aria-pressed') === 'true') return;
  pause();
  if (button.id === 'campaign') resumeCampaign();
  else openBoard(load(Number(button.dataset.size)));
  sfx.play('tap');
});
$('chooseLevel').addEventListener('click', chooseLevel);
$('tip').addEventListener('click', showHint);
$('advance').addEventListener('click', advance);
$('undo').addEventListener('click', () => play(null, true));
$('restart').addEventListener('click', () => newGame(true));
$('shuffle').addEventListener('click', () => newGame(false));
$('help').addEventListener('click', () => showDialog({ title: '怎么玩', rules: true, action: '知道了' }));

function syncSound() {
  $('sound').setAttribute('aria-pressed', String(!sfx.isMuted()));
  $('sound').title = sfx.isMuted() ? '开启音效' : '关闭音效';
  $('sound').querySelector('use').setAttribute('href', icons + (sfx.isMuted() ? 'mute' : 'sound'));
}
$('sound').addEventListener('click', () => {
  sfx.toggleMute();
  syncSound();
});
document.addEventListener('visibilitychange', () => document.hidden ? pause() : resume());
window.addEventListener('pagehide', pause);
window.addEventListener('pageshow', resume);

authManager.init().catch(() => {});
syncSound();
if (inCampaign()) resumeCampaign();
else openBoard(load(lastSize()));
