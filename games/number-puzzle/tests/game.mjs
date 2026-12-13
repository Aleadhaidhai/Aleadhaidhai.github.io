import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, restart, move, undo, isSolved, validGame, SIZES } from '../js/engine.js';

// 每次滑动都是一次置换，空格到终点的距离也刚好变化一格。
// 这里用还原排列所需的交换次数独立校验洗牌结果。
function reachable(board, size) {
  const tiles = [...board];
  const blank = tiles.indexOf(0);
  const distance = size - 1 - (blank % size) + size - 1 - Math.floor(blank / size);
  let swaps = 0;
  for (let i = 0; i < tiles.length - 1; i++) {
    const j = tiles.indexOf(i + 1);
    if (j === i) continue;
    [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
    swaps++;
  }
  return swaps % 2 === distance % 2;
}

test('三种尺寸都生成可解的随机排列，排除接近通关的开局', () => {
  assert.equal(createGame().size, 4);
  assert.deepEqual(SIZES, [3, 4, 5]);
  assert.throws(() => createGame(6), RangeError);
  for (const size of SIZES) {
    for (let i = 0; i < 100; i++) {
      const game = createGame(size);
      assert.ok(validGame(game));
      assert.ok(reachable(game.board, size));
      assert.ok(game.board.filter((n, i) => n && n !== i + 1).length >= size * 2);
    }
  }
});

test('禁止横跨行尾、斜移、跳格和移动空格，无效操作不改变棋局', () => {
  const game = restart({ size: 3, initial: [1, 2, 3, 0, 4, 6, 7, 5, 8] });
  const before = structuredClone(game);
  for (const tile of [3, 2, 6, 0, -1, 9, '4', null]) assert.equal(move(game, tile), false);
  assert.equal(undo(game), false);
  assert.deepEqual(game, before);
  for (const tile of [1, 4, 7]) {
    assert.ok(move(game, tile));
    assert.equal(game.board[3], tile);
    assert.ok(undo(game));
    assert.deepEqual(game.board, before.initial);
    assert.ok(validGame(game));
  }
  assert.equal(game.moves, 6);
});

test('多步撤销计入步数，重玩保留初始排列并重新计时计步', () => {
  const game = createGame();
  const initial = [...game.board];
  for (let i = 0; i < 5; i++) {
    const blank = game.board.indexOf(0);
    const next = blank % 4 === 3 ? blank - 1 : blank + 1;
    assert.ok(move(game, game.board[next]));
  }
  game.elapsed = 3210.5;
  assert.ok(undo(game));
  assert.ok(undo(game));
  assert.equal(game.history.length, 3);
  assert.equal(game.moves, 7);
  assert.ok(validGame(JSON.parse(JSON.stringify(game))));
  const retry = restart(game);
  assert.notEqual(retry.id, game.id);
  assert.deepEqual(retry.board, initial);
  assert.deepEqual(retry.history, []);
  assert.equal(retry.moves, 0);
  assert.equal(retry.elapsed, 0);
  assert.ok(validGame(retry));
});

test('通关棋局可恢复，继续点击和撤销均被锁定', () => {
  for (const size of SIZES) {
    const last = size * size - 1;
    const initial = Array.from({ length: last - 2 }, (_, i) => i + 1).concat(0, last - 1, last);
    const game = restart({ size, initial });
    assert.ok(move(game, last - 1));
    assert.equal(isSolved(game.board), false);
    assert.ok(move(game, last));
    assert.ok(isSolved(game.board));
    assert.ok(validGame(game));
    assert.equal(move(game, last), false);
    assert.equal(undo(game), false);
    assert.equal(game.moves, 2);
    assert.ok(validGame(game));
  }
});

test('拒绝损坏的存档、不可解的排列和与棋盘不符的操作记录', () => {
  assert.equal(validGame(null), false);
  const game = restart({ size: 3, initial: [1, 2, 3, 4, 5, 6, 0, 7, 8] });
  assert.ok(move(game, 7));
  for (const patch of [
    { size: 4 }, { id: '' }, { elapsed: -1 }, { elapsed: Infinity },
    { initial: [1, 1, 3, 4, 5, 6, 0, 7, 8] }, { board: game.initial },
    { moves: 0 }, { moves: 2 }, { history: [1] }, { history: [7, 8, 8], moves: 3 },
  ]) assert.equal(validGame({ ...game, ...patch }), false);
  for (const size of SIZES) {
    const { initial } = createGame(size);
    const a = initial.indexOf(1);
    const b = initial.indexOf(2);
    [initial[a], initial[b]] = [initial[b], initial[a]];
    assert.equal(validGame(restart({ size, initial })), false);
  }
});
