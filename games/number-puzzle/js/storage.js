import { SIZES, createGame, validGame } from './engine.js';

const prefix = 'number-puzzle-v1:';
const slots = new Map();
let offline = false;

function read(key) {
  // 写入配额用完时，仍可读取尚未打开的其他棋盘。
  if (!offline || !slots.has(key)) {
    try {
      slots.set(key, localStorage.getItem(prefix + key));
    } catch {
      offline = true;
    }
  }
  return slots.get(key);
}

export function lastSize() {
  const size = Number(read('size'));
  return SIZES.includes(size) ? size : 4;
}

export function load(size) {
  let slot;
  try {
    slot = JSON.parse(read(size) || 'null');
  } catch {
    // 损坏的存档仅影响当前尺寸。
  }
  const { game, best } = slot || {};
  const validBest = Number.isSafeInteger(best?.moves) && best.moves > 0 &&
    Number.isFinite(best.time) && best.time >= 0;
  return {
    game: game?.size === size && validGame(game) ? game : createGame(size),
    best: validBest ? best : null,
  };
}

export function save(game, best) {
  const data = JSON.stringify({ game, best });
  if (!offline) {
    try {
      const key = prefix + game.size;
      // 拒绝用旧标签页中的快照覆盖另一页已写入的新进度或通关纪录。
      if (localStorage.getItem(key) !== slots.get(game.size)) return 'changed';
      localStorage.setItem(key, data);
      localStorage.setItem(prefix + 'size', String(game.size));
    } catch {
      offline = true;
    }
  }
  slots.set(game.size, data);
  return offline ? 'memory' : 'saved';
}
