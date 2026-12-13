export const SIZES = [3, 4, 5];

export function isSolved(board) {
  return board.at(-1) === 0 && board.every((tile, i) => tile === (i + 1) % board.length);
}

function solvable(board, size) {
  const numbers = board.filter(Boolean);
  let inversions = 0;
  for (let i = 0; i < numbers.length; i++) {
    for (let j = i + 1; j < numbers.length; j++) {
      if (numbers[i] > numbers[j]) inversions++;
    }
  }
  // 偶数阶棋盘上，空格每次跨行都会改变数字序列的逆序数奇偶性。
  if (size % 2) return inversions % 2 === 0;
  const rowFromBottom = size - Math.floor(board.indexOf(0) / size);
  return (inversions + rowFromBottom) % 2 === 1;
}

export function createGame(size = 4) {
  if (!SIZES.includes(size)) throw new RangeError('不支持的棋盘尺寸');
  const initial = Array.from({ length: size * size }, (_, i) => i);
  do {
    for (let i = initial.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [initial[i], initial[j]] = [initial[j], initial[i]];
    }
    // 互换两个非空数字即可改变奇偶性，同时保留空格位置。
    if (!solvable(initial, size)) {
      const a = initial.indexOf(1);
      const b = initial.indexOf(2);
      [initial[a], initial[b]] = [initial[b], initial[a]];
    }
  } while (initial.filter((tile, i) => tile && tile !== i + 1).length < size * 2);
  return restart({ size, initial });
}

export function restart({ size, initial }) {
  const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return { id, size, initial: [...initial], board: [...initial], moves: 0, history: [], elapsed: 0 };
}

export function adjacent(from, blank, size) {
  const dx = Math.abs((from % size) - (blank % size));
  const dy = Math.abs(Math.floor(from / size) - Math.floor(blank / size));
  return dx + dy === 1;
}

function slide(board, size, tile) {
  const from = board.indexOf(tile);
  const blank = board.indexOf(0);
  if (from < 0 || isSolved(board) || !adjacent(from, blank, size)) return false;
  [board[from], board[blank]] = [0, tile];
  return true;
}

export function move(game, tile) {
  if (!slide(game.board, game.size, tile)) return false;
  game.history.push(tile);
  game.moves++;
  return true;
}

export function undo(game) {
  if (!game.history.length) return false;
  if (!slide(game.board, game.size, game.history.at(-1))) return false;
  game.history.pop();
  game.moves++;
  return true;
}

export function validGame(game) {
  if (!game || !SIZES.includes(game.size)) return false;
  const { id, size, initial, board, history, moves, elapsed } = game;
  const count = size * size;
  if (typeof id !== 'string' || !id.trim()) return false;
  if (!Number.isFinite(elapsed) || elapsed < 0 || elapsed > Number.MAX_SAFE_INTEGER) return false;
  if (!Array.isArray(initial) || initial.length !== count || new Set(initial).size !== count) return false;
  for (const n of initial) {
    if (!Number.isInteger(n) || n < 0 || n >= count) return false;
  }
  if (isSolved(initial) || !solvable(initial, size)) return false;
  if (!Array.isArray(board) || board.length !== count || !Array.isArray(history)) return false;

  // 每次撤销会从历史中移除一步，同时新增一次操作，故差值必为偶数。
  if (!Number.isSafeInteger(moves) || moves < history.length || (moves - history.length) % 2) return false;
  const replay = [...initial];
  for (const tile of history) {
    if (!slide(replay, size, tile)) return false;
  }
  return replay.every((tile, i) => tile === board[i]);
}
