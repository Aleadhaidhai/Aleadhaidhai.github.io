import test from 'node:test';
import assert from 'node:assert/strict';
import { create, update, fly, snapshot, styles, roles } from './engine.mjs';
import { decide } from './server.mjs';
import { keyboardMotion } from './controls.mjs';
import { drive, step } from './engine.mjs';

test('WASD and arrows give the same eight headings at constant speed', () => {
  for (const [up, left, down, right] of [
    ['KeyW', 'KeyA', 'KeyS', 'KeyD'],
    ['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'],
  ]) {
    const directions = [
      [right],
      [right, down],
      [down],
      [down, left],
      [left],
      [left, up],
      [up],
      [up, right],
    ];
    directions.forEach((keys, i) => {
      const { a, rad } = keyboardMotion(new Set(keys));
      const t = { x: 0, y: 0, hull: 2 };
      drive(t, sanitize({ heading: a, move: rad, aim: -1 }), [], []);
      const angle = (i * Math.PI) / 4;
      assert.ok(Math.abs(t.x - 92 * step * Math.cos(angle)) < 1e-9);
      assert.ok(Math.abs(t.y - 92 * step * Math.sin(angle)) < 1e-9);
      assert.equal(t.a, -1);
    });
  }
});
test('mixed keys merge, cancel and preserve heading on release', () => {
  assert.equal(
    keyboardMotion(new Set(['KeyW', 'ArrowUp', 'ArrowRight'])).a,
    -Math.PI / 4,
  );
  for (const keys of [[], ['KeyW', 'ArrowDown'], ['ArrowLeft', 'KeyD']]) {
    const { a, rad } = keyboardMotion(new Set(keys));
    const t = { x: 0, y: 0, hull: 2 };
    drive(t, sanitize({ heading: a, move: rad }), [], []);
    assert.equal(t.hull, 2);
    assert.equal(Math.hypot(t.x, t.y), 0);
  }
});
import {
  lobby,
  join,
  canStart,
  begin,
  advance,
  idle,
  sanitize,
  pack,
  restore,
  validState,
} from './room.mjs';
test('room capacity, readiness, duplicate joins and input bounds', () => {
  const r = lobby('a');
  r.fill = false;
  assert.ok(!canStart(r));
  assert.equal(join(r, 'b'), 1);
  assert.equal(join(r, 'b'), 1);
  assert.ok(!canStart(r));
  r.seats[1].ready = true;
  assert.ok(canStart(r));
  r.teams = true;
  r.size = 4;
  assert.ok(!canStart(r));
  for (const next of ['c', 'd', 'e']) join(r, next);
  assert.equal(r.seats.length, 4);
  assert.deepEqual(sanitize({ move: 12, turn: -3, aim: Infinity, fire: 1 }), {
    move: 1,
    turn: -1,
    heading: null,
    aim: null,
    fire: false,
  });
});
test('human input overrides bot and deterministic guest map matches host', () => {
  const r = lobby('a');
  join(r, 'b');
  r.fill = false;
  const g = begin(r);
  for (let i = 0; i < 180; i++) advance(r, g, []);
  const x = g.tanks[0].x;
  for (let i = 0; i < 36; i++)
    advance(r, g, [{ ...idle, heading: 0, move: 1, fire: true }, idle]);
  assert.ok(g.tanks[0].x > x);
  assert.equal(g.shots.length, 1);
  assert.equal(g.tanks[1].x, 950);
  const d = pack(g);
  assert.ok(validState(r, d));
  assert.deepEqual(restore(r, d).walls, g.walls);
  assert.deepEqual(pack(restore(r, d)), d);
  assert.ok(!validState(r, { ...d, tanks: [] }));
});
test('teammates survive friendly fire and share three-win victory', () => {
  const r = lobby('a');
  r.teams = true;
  r.size = 4;
  const g = begin(r);
  r.phase = 'fight';
  r.wins[0] = 2;
  g.tick = 100;
  const friend = g.tanks[2];
  g.shots.push({
    x: friend.x,
    y: friend.y,
    owner: 0,
    vx: 270,
    vy: 0,
    bounces: 0,
    life: 4,
  });
  advance(r, g, Array(4).fill(idle));
  assert.ok(friend.alive);
  g.tanks[1].alive = g.tanks[3].alive = false;
  advance(r, g, Array(4).fill(idle));
  assert.equal(r.phase, 'end');
  assert.equal(r.winner, 0);
  assert.equal(r.wins[0], 3);
});
test('spawn protection and five-shot cap', () => {
  const r = lobby('a');
  const g = begin(r);
  r.phase = 'fight';
  const t = g.tanks[0];
  t.shot = 0;
  g.shots = Array.from({ length: 5 }, () => ({
    owner: 0,
    x: t.x,
    y: t.y,
    vx: 270,
    vy: 0,
    bounces: 1,
    life: 4,
  }));
  advance(r, g, [{ ...idle, fire: true }, ...Array(5).fill(idle)]);
  assert.equal(g.shots.length, 5);
  assert.ok(t.alive);
});
import { applyOrders, forecast, firingSolution } from './engine.mjs';
test('forecast follows actual wall reflections for three seconds', () => {
  const b = { owner: 0, x: 50, y: 150, vx: -270, vy: 0, bounces: 0, life: 4 };
  const walls = [[0, 0, 0, 700]];
  const path = forecast(b, walls);
  assert.equal(path.at(-1).dt, 3);
  for (let i = 1; i <= 180; i++) {
    fly(b, walls, 1 / 60);
    if (i % 5 === 0) assert.equal(path[i / 5 - 1].x, b.x);
  }
  assert.equal(path.at(-1).bounces, 1);
});
test('lead a crossing target and hold fire across a sealed wall', () => {
  const t = { x: 150, y: 150, id: 0, hull: 0 };
  const p = { x: 300, y: 150, vx: 0, vy: 92 };
  assert.ok(firingSolution({ walls: [] }, t, p).vy > 40);
  assert.equal(
    firingSolution({ walls: [[200, -1000, 200, 1500]] }, t, p),
    undefined,
  );
});
test('bank around cover when a direct hit is blocked', () => {
  const t = { x: 150, y: 150, id: 0, hull: 0, style: '弹射' };
  const g = {
    walls: [
      [250, 100, 250, 200],
      [0, 0, 600, 0],
    ],
  };
  const b = firingSolution(g, t, { x: 350, y: 150 });
  assert.ok(
    b &&
      forecast(b, g.walls).some(
        (p) => p.bounces === 1 && Math.hypot(p.x - 350, p.y - 150) < 22,
      ),
  );
});
test('per-driver history is bounded and dead targets are replaced', () => {
  const g = create();
  for (let i = 0; i < 5; i++)
    applyOrders(g, [{ id: 0, target: 1, style: '包抄' }]);
  assert.equal(snapshot(g).tanks[0].at(-1).length, 3);
  assert.deepEqual(snapshot(g).tanks[1].at(-1), []);
  update(g);
  assert.equal(g.tanks[0].focus, 1);
  g.tanks[1].alive = false;
  for (let i = 0; i < 7; i++) update(g);
  assert.notEqual(g.tanks[0].focus, 1);
});
test('random arenas are connected and games terminate', () => {
  let seed = 1234;
  for (let i = 0; i < 12; i++) {
    const game = create(
      () => (seed = (seed * 16807) % 2147483647) / 2147483647,
    );
    assert.equal(Object.keys(game.paths[0]).length, 77);
    while (!game.done && game.tick < 5401) update(game);
    assert.ok(game.done && game.time <= 90);
    assert.equal(game.events.length, game.tanks.filter((t) => !t.alive).length);
    assert.equal(
      game.tanks.reduce((n, t) => n + t.kills, 0),
      game.events.filter((e) => e.owner !== e.id).length,
    );
  }
});
test('reflected round can destroy its owner', () => {
  const game = create();
  const b = { owner: 0, x: 11, y: 150, vx: -270, vy: 0, bounces: 0, life: 4 };
  fly(b, game.walls, 1 / 60);
  assert.equal(b.vx, 270);
  game.tanks[0].x = 30;
  game.shots.push(b);
  game.tick = 2;
  update(game);
  assert.equal(game.tanks[0].alive, false);
  assert.equal(game.tanks[0].kills, 0);
});
test('GPT must return one valid order per live driver', async () => {
  const state = snapshot(create());
  const orders = roles.map((_, id) => ({
    id,
    target: (id + 1) % 6,
    style: styles[id],
  }));
  const mock = async () =>
    Response.json({
      choices: [{ message: { content: JSON.stringify({ orders }) } }],
    });
  assert.deepEqual(await decide(state, mock), orders);
  orders[0].target = 0;
  await assert.rejects(decide(state, mock), /orders/);
  orders.shift();
  await assert.rejects(decide(state, mock), /orders/);
});
