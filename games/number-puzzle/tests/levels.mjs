import test from 'node:test';
import assert from 'node:assert/strict';
import { move, restart, isSolved } from '../js/engine.js';
import { LEVELS, hintTile } from '../js/levels.js';

// 从终局逐层枚举可达棋盘，独立于提示算法和游戏的移动判定。
function distancesFromGoal() {
  const distances = new Map([['123456780', 0]]);
  for (const [key, depth] of distances) {
    const blank = key.indexOf('0');
    for (const offset of [-3, 3, -1, 1]) {
      const from = blank + offset;
      if (from < 0 || from >= 9 || Math.abs(from % 3 - blank % 3) > 1) continue;
      const next = key.split('');
      next[blank] = next[from];
      next[from] = '0';
      const id = next.join('');
      if (!distances.has(id)) distances.set(id, depth + 1);
    }
  }
  return distances;
}

const distances = distancesFromGoal();
const remaining = (game) => distances.get(game.board.join(''));

function followHints(game) {
  const steps = remaining(game);
  for (let i = steps; i > 0; i--) {
    const before = structuredClone(game);
    const tile = hintTile(game.board);
    assert.deepEqual(game, before);
    assert.ok(move(game, tile));
    assert.equal(remaining(game), i - 1);
  }
  assert.ok(isSolved(game.board));
  assert.equal(hintTile(game.board), null);
}

test('12 关最短解从 5 步逐关增至 16 步，按提示恰好通关', () => {
  assert.equal(LEVELS.length, 12);
  assert.deepEqual(LEVELS[0].initial.slice(0, 3), [1, 2, 3]);
  for (const [index, { initial, steps }] of LEVELS.entries()) {
    const game = restart({ size: 3, initial });
    assert.equal(steps, 5 + index);
    assert.equal(remaining(game), steps);
    followHints(game);
  }
});

test('走偏后按当前棋盘重新提示，允许临时挪开归位的数字', () => {
  const game = restart({ size: 3, initial: LEVELS[0].initial });
  assert.ok(move(game, 3));
  assert.equal(remaining(game), 6);
  followHints(game);
  assert.equal(game.moves, 7);
});

test('最远的可解棋盘也能逐步提示至通关', () => {
  assert.equal(distances.size, 181440);
  const hardest = [];
  for (const [key, depth] of distances) {
    if (depth >= 31) hardest.push(key);
  }
  assert.equal(hardest.length, 2);
  for (const key of hardest) {
    assert.equal(distances.get(key), 31);
    followHints(restart({ size: 3, initial: key.split('').map(Number) }));
  }
});

test('非 3×3、数字重复或无解棋盘不提供提示', () => {
  for (const board of [null, Array(16).fill(0), [1, 2, 3, 4, 5, 6, 7, 7, 0], [1, 2, 3, 4, 5, 6, 8, 7, 0]]) {
    assert.equal(hintTile(board), null);
  }
});
