import test from 'node:test';
import assert from 'node:assert/strict';
import { isSolved, move, restart } from '../js/engine.js';
import { LEVELS, hintTile } from '../js/levels.js';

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

function complete(game, level) {
  for (let i = 0; i < LEVELS[level - 1].steps; i++) {
    assert.ok(move(game, hintTile(game.board)));
  }
  assert.ok(isSolved(game.board));
  game.elapsed = 12000;
  return { moves: game.moves, time: game.elapsed };
}

test('首次升级进入闯关，切换模式和刷新保留原来的自由棋盘与闯关进度', async (t) => {
  const data = storage(t);
  const free = { game: restart({ size: 3, initial: [1, 2, 3, 4, 5, 6, 0, 7, 8] }), best: null };
  data.set('number-puzzle-v1:size', '3');
  data.set('number-puzzle-v1:3', JSON.stringify(free));
  const a = await tab('upgrade');
  assert.equal(a.inCampaign(), true);
  assert.equal(a.lastLevel(), 1);
  assert.deepEqual(a.levelRecords(), LEVELS.map(() => null));
  const { game } = a.loadLevel(1);
  assert.deepEqual(game.initial, LEVELS[0].initial);
  assert.ok(move(game, hintTile(game.board)));
  assert.equal(a.save(game, null, 1), 'saved');
  assert.deepEqual(a.load(a.lastSize()), free);
  assert.equal(a.save(free.game, null, 0), 'saved');
  const b = await tab('free-mode');
  assert.equal(b.inCampaign(), false);
  assert.deepEqual(b.load(3), free);
  assert.deepEqual(b.loadLevel(b.lastLevel()), { game, best: null });
  assert.equal(b.save(game, null, 1), 'saved');
  assert.equal((await tab('campaign-mode')).inCampaign(), true);
});

test('逐关通关后可恢复最后一关，重玩前面关卡不影响已解锁进度', async (t) => {
  storage(t);
  const a = await tab('campaign');
  const records = [];
  for (let n = 1; n <= LEVELS.length; n++) {
    const { game } = a.loadLevel(n);
    assert.deepEqual(game.initial, LEVELS[n - 1].initial);
    const best = complete(game, n);
    assert.equal(a.save(game, best, n), 'saved');
    assert.equal(a.lastLevel(), n);
    records.push(best);
  }
  const b = await tab('all-done');
  assert.equal(b.lastLevel(), LEVELS.length);
  assert.ok(isSolved(b.loadLevel(b.lastLevel()).game.board));
  const { game, best } = b.loadLevel(1);
  assert.equal(b.save(restart(game), best, 1), 'saved');
  assert.deepEqual(b.levelRecords(), records);
  assert.equal(b.lastLevel(), 1);
});

test('错关存档和异常的上次关卡编号不能绕过解锁顺序', async (t) => {
  const data = storage(t);
  const a = await tab('mismatch');
  const one = a.loadLevel(1).game;
  a.save(one, complete(one, 1), 1);
  data.set('number-puzzle-v1:level-2', data.get('number-puzzle-v1:level-1'));
  data.set('number-puzzle-v1:level', '9');
  assert.equal(a.lastLevel(), 2);
  const two = a.loadLevel(2);
  assert.deepEqual(two.game.board, LEVELS[1].initial);
  assert.equal(two.best, null);
  data.set('number-puzzle-v1:level', '-1');
  assert.equal(a.lastLevel(), 1);
  assert.throws(() => a.loadLevel(0), RangeError);
});

test('旧标签页查看选关纪录后仍不可覆盖另一页的新纪录', async (t) => {
  storage(t);
  const a = await tab('first-win');
  const b = await tab('level-picker');
  const { game } = a.loadLevel(1);
  a.save(game, null, 1);
  const stale = b.loadLevel(1).game;
  const best = complete(game, 1);
  assert.equal(a.save(game, best, 1), 'saved');
  assert.deepEqual(b.levelRecords()[0], best);
  assert.equal(b.lastLevel(), 1);
  assert.equal(b.save(stale, null, 1), 'changed');
  assert.deepEqual(b.loadLevel(1), { game, best });
});

test('浏览器拒绝存储时可用内存解锁关卡并切换模式', async (t) => {
  storage(t);
  localStorage.getItem = () => { throw new Error('SecurityError'); };
  const a = await tab('no-storage');
  const first = a.loadLevel(1).game;
  const best = complete(first, 1);
  assert.equal(a.save(first, best, 1), 'memory');
  const next = a.loadLevel(2);
  assert.equal(a.save(next.game, null, 2), 'memory');
  assert.equal(a.inCampaign(), true);
  assert.equal(a.save(a.load(5).game, null), 'memory');
  assert.equal(a.lastSize(), 5);
  assert.equal(a.inCampaign(), false);
  assert.equal(a.lastLevel(), 2);
  assert.deepEqual(a.loadLevel(2), next);
  assert.deepEqual(a.levelRecords()[0], best);
});
