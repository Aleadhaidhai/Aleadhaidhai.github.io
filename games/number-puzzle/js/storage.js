import { SIZES, createGame, restart, validGame } from './engine.js';
import { LEVELS } from './levels.js';

const prefix = 'number-puzzle-v1:';
const slots = new Map();
let offline = false;

function read(key) {
  // 写入配额用完时，仍可读取尚未打开的其他棋盘。
  if (!offline || !slots.has(key)) {
    try {
      return localStorage.getItem(prefix + key);
    } catch {
      offline = true;
    }
  }
  return slots.get(key) ?? null;
}

function write(key, value) {
  slots.set(key, value);
  if (offline) return;
  try {
    localStorage.setItem(prefix + key, value);
  } catch {
    offline = true;
  }
}

function levelKey(n) {
  if (!Number.isInteger(n) || !LEVELS[n - 1]) throw new RangeError('无效的关卡编号');
  return 'level-' + n;
}

function parse(data, level) {
  let slot;
  try {
    slot = JSON.parse(data);
  } catch {
    // 损坏的存档仅影响当前棋盘。
  }
  const { game, best } = slot || {};
  // 防止其他关卡的棋局或纪录被误用到本关。
  if (level && (game?.initial?.length !== level.initial.length ||
      !level.initial.every((n, i) => n === game.initial[i]))) {
    return { game: null, best: null };
  }
  const validBest = Number.isSafeInteger(best?.moves) && best.moves >= (level?.steps ?? 1) &&
    Number.isFinite(best.time) && best.time >= 0;
  return { game, best: validBest ? best : null };
}

export function lastSize() {
  const size = Number(read('size'));
  return SIZES.includes(size) ? size : 4;
}

export function inCampaign() {
  return read('mode') !== 'free';
}

export function levelRecords() {
  // 选关只查看纪录，不更新当前标签页写入前比对的快照。
  return LEVELS.map((level, i) => parse(read(levelKey(i + 1)), level).best);
}

export function lastLevel() {
  const n = Number(read('level'));
  if (!Number.isInteger(n) || n < 1 || n > LEVELS.length) return 1;
  const firstUnfinished = levelRecords().indexOf(null);
  return firstUnfinished === -1 ? n : Math.min(n, firstUnfinished + 1);
}

function openSlot(key, size, level) {
  const data = read(key);
  slots.set(key, data);
  const { game, best } = parse(data, level);
  if (game?.size === size && validGame(game)) return { game, best };
  return { game: level ? restart({ size, initial: level.initial }) : createGame(size), best };
}

export function load(size) {
  return openSlot(size, size);
}

export function loadLevel(n) {
  return openSlot(levelKey(n), 3, LEVELS[n - 1]);
}

export function save(game, best, level = 0) {
  const key = level ? levelKey(level) : game.size;
  // 拒绝用旧标签页中的快照覆盖另一页已写入的新进度或通关纪录。
  if (!offline && read(key) !== (slots.get(key) ?? null)) return 'changed';
  write(key, JSON.stringify({ game, best }));
  write(level ? 'level' : 'size', String(level || game.size));
  write('mode', level ? 'campaign' : 'free');
  return offline ? 'memory' : 'saved';
}
