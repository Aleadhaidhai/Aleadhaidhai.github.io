import { create, step, update } from './engine.mjs';

export const idle = { move: 0, turn: 0, fire: false };
export function sanitize(input = {}) {
  const axis = (v) => (Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0);
  const angle = (v) => (Number.isFinite(v) ? v % (2 * Math.PI) : null);
  return {
    move: axis(input?.move),
    turn: axis(input?.turn),
    heading: angle(input?.heading),
    aim: angle(input?.aim),
    fire: input?.fire === true,
  };
}
export function lobby(id) {
  return {
    host: id,
    seats: [{ id, ready: true }],
    size: 6,
    teams: false,
    fill: true,
    goal: 3,
    phase: 'lobby',
    round: 0,
    wins: Array(6).fill(0),
  };
}
export function join(r, id) {
  let slot = r.seats.findIndex((p) => p.id === id);
  if (slot >= 0) return slot;
  if (r.phase !== 'lobby' || r.seats.length >= r.size) return -1;
  return r.seats.push({ id, ready: false }) - 1;
}
export function canStart(r) {
  return (
    r.seats.every((p) => p.ready && !p.away) &&
    r.seats.length <= r.size &&
    (r.fill || (r.teams ? r.seats.length === r.size : r.seats.length >= 2))
  );
}
export function arena(r) {
  let n = r.seed;
  const g = create(() => (n = (n * 16807) % 2147483647) / 2147483647);
  const count = r.fill ? r.size : r.seats.length;
  const spawn = {
    2: [0, 5],
    3: [0, 5, 2],
    4: [0, 5, 2, 3],
    5: [0, 5, 2, 3, 1],
    6: [0, 5, 2, 3, 1, 4],
  }[count];
  const positions = g.tanks.map(({ x, y }) => ({ x, y }));
  g.tanks.length = count;
  g.protection = 1.5;
  for (const t of g.tanks) {
    Object.assign(t, positions[spawn[t.id]]);
    t.hull = t.a = Math.atan2(350 - t.y, 550 - t.x);
    t.shot = 0.5;
    if (r.teams) t.team = t.id % 2;
  }
  return g;
}
export function begin(r) {
  r.seed = 1 + Math.floor(Math.random() * 2147483645);
  r.round++;
  r.phase = 'count';
  r.left = 180;
  r.winner = null;
  return arena(r);
}
export function advance(r, g, inputs) {
  if (r.phase === 'count' && --r.left === 0) r.phase = 'fight';
  else if (r.phase === 'fight') {
    update(g, inputs);
    if (g.done) {
      r.winner = g.winningSide ?? null;
      if (r.winner !== null) r.wins[r.winner]++;
      r.phase =
        r.winner !== null && r.wins[r.winner] >= r.goal ? 'end' : 'break';
      r.left = 240;
    }
  } else if (r.phase === 'break' && --r.left === 0) return begin(r);
  return g;
}
// Geometry is generated from the round seed. Keep navigation tables and tracks local.
export function pack(g) {
  if (!g) return null;
  return {
    tick: g.tick,
    tanks: g.tanks.map((t) =>
      [t.x, t.y, t.hull, t.a, +t.alive, t.kills, t.shot].map(
        (v) => Math.round(v * 1000) / 1000,
      ),
    ),
    shots: g.shots.map((b) =>
      [b.x, b.y, b.vx, b.vy, b.owner, b.life, b.bounces].map(
        (v) => Math.round(v * 1000) / 1000,
      ),
    ),
    events: g.events,
    fx: g.fx,
  };
}
export function restore(r, data, g) {
  if (!data) return null;
  if (!g || g.seed !== r.seed) {
    g = arena(r);
    g.seed = r.seed;
  }
  g.tick = data.tick;
  g.time = g.tick * step;
  g.done = ['break', 'end'].includes(r.phase);
  g.events = data.events;
  g.fx = data.fx;
  g.shots = data.shots.map(([x, y, vx, vy, owner, life, bounces]) => ({
    x,
    y,
    vx,
    vy,
    owner,
    life,
    bounces,
  }));
  g.tanks.forEach((t, i) => {
    if (t.alive) {
      t.marks.push({ x: t.x, y: t.y, a: t.hull });
      if (t.marks.length > 14) t.marks.shift();
    }
    const [x, y, hull, a, alive, kills, shot] = data.tanks[i];
    Object.assign(t, { x, y, hull, a, alive: !!alive, kills, shot });
  });
  return g;
}
export function validState(r, d) {
  if (
    !r ||
    !Array.isArray(r.seats) ||
    ![4, 6].includes(r.size) ||
    ![1, 3].includes(r.goal) ||
    typeof r.fill !== 'boolean' ||
    typeof r.teams !== 'boolean' ||
    new Set(r.seats.map((p) => p?.id)).size !== r.seats.length ||
    r.seats.length > r.size ||
    !r.seats.every((p) => typeof p?.id === 'string' && p.id.length <= 64) ||
    !r.seats.some((p) => p.id === r.host) ||
    !Array.isArray(r.wins) ||
    r.wins.length !== 6 ||
    !r.wins.every(Number.isSafeInteger) ||
    !['lobby', 'count', 'fight', 'break', 'end'].includes(r.phase) ||
    !Number.isSafeInteger(r.round)
  )
    return false;
  if (r.phase === 'lobby') return !d;
  const count = r.fill ? r.size : r.seats.length;
  const rows = (v, n) =>
    Array.isArray(v) &&
    v.every(
      (a) => Array.isArray(a) && a.length === n && a.every(Number.isFinite),
    );
  return (
    count >= 2 &&
    Number.isSafeInteger(r.left) &&
    (r.winner === null ||
      (Number.isInteger(r.winner) && r.winner >= 0 && r.winner < count)) &&
    Number.isSafeInteger(r.seed) &&
    Number.isSafeInteger(d?.tick) &&
    rows(d.tanks, 7) &&
    d.tanks.length === count &&
    d.tanks.every(([x, y]) => x >= 0 && x <= 1100 && y >= 0 && y <= 700) &&
    rows(d.shots, 7) &&
    d.shots.length <= 30 &&
    d.shots.every((b) => Number.isInteger(b[4]) && b[4] >= 0 && b[4] < count) &&
    Array.isArray(d.events) &&
    d.events.length <= 6 &&
    d.events.every(
      (e) => Number.isInteger(e?.id) && Number.isInteger(e.owner),
    ) &&
    Array.isArray(d.fx) &&
    d.fx.length <= 120 &&
    d.fx.every(
      (e) =>
        Number.isFinite(e?.x) &&
        Number.isFinite(e.y) &&
        Number.isFinite(e.time),
    )
  );
}
