import test from 'node:test';
import assert from 'node:assert/strict';
import { move, restart } from '../js/engine.js';

// 每次独立导入相当于一个新标签页，所有标签页共享同一份浏览器存储。
const tab = (id) => import('../js/storage.js?tab=' + id);

function storage(t) {
  const data = new Map();
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => data.set(key, value),
    },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  });
  return data;
}

test('刷新时恢复上次尺寸，损坏存档不影响其他尺寸和有效纪录', async (t) => {
  const data = storage(t);
  const a = await tab('first');
  assert.equal(a.lastSize(), 4);
  const { game } = a.load(5);
  assert.equal(a.save(game, null), 'saved');
  const b = await tab('reload');
  assert.equal(b.lastSize(), 5);
  assert.deepEqual(b.load(5).game, game);
  data.set('number-puzzle-v1:4', '{');
  assert.equal(b.load(4).game.size, 4);
  const best = { moves: 42, time: 12345 };
  data.set('number-puzzle-v1:3', JSON.stringify({ game, best }));
  const slot = b.load(3);
  assert.equal(slot.game.size, 3);
  assert.deepEqual(slot.best, best);
  assert.deepEqual(b.load(5).game, game);
});

test('第二个标签页无法覆盖另一页刚完成的棋局与最佳纪录', async (t) => {
  storage(t);
  const a = await tab('winner');
  const b = await tab('stale');
  a.load(3);
  const game = restart({ size: 3, initial: [1, 2, 3, 4, 5, 6, 0, 7, 8] });
  a.save(game, null);
  const stale = b.load(3).game;
  move(game, 7);
  move(game, 8);
  game.elapsed = 1350;
  const best = { moves: 2, time: game.elapsed };
  assert.equal(a.save(game, best), 'saved');
  move(stale, 4);
  assert.equal(b.save(stale, null), 'changed');
  assert.deepEqual(b.load(3), { game, best });
});

test('写入失败时可在内存中续玩，也能读取未打开的其他尺寸', async (t) => {
  storage(t);
  const a = await tab('full');
  const large = a.load(5);
  a.save(large.game, null);
  const b = await tab('fallback');
  localStorage.setItem = () => { throw new Error('QuotaExceededError'); };
  const small = b.load(3);
  assert.equal(b.save(small.game, null), 'memory');
  assert.deepEqual(b.load(5), large);
  assert.deepEqual(b.load(3), small);
});
