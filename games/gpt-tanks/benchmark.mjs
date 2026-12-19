import { create, update } from './engine.mjs';
const games = 24;
let deaths = 0,
  self = 0,
  slow = 0,
  samples = 0,
  time = 0,
  draws = 0;
for (let seed = 1; seed <= games; seed++) {
  let n = seed;
  const g = create(() => (n = (n * 16807) % 2147483647) / 2147483647);
  const prev = g.tanks.map(({ x, y }) => ({ x, y }));
  while (!g.done) {
    update(g);
    if (g.tick % 60 === 0)
      for (const t of g.tanks)
        if (t.alive) {
          const p = prev[t.id];
          samples++;
          if (Math.hypot(p.x - t.x, p.y - t.y) < 10) slow++;
          prev[t.id] = { x: t.x, y: t.y };
        }
  }
  deaths += g.events.length;
  self += g.events.filter((e) => e.owner === e.id).length;
  time += g.time;
  if (g.winner === undefined) draws++;
}
console.log({
  games,
  deaths,
  self,
  slow,
  samples,
  seconds: time / games,
  draws,
});
