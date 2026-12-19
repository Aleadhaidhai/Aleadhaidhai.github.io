export const roles = ['狂战士', '狙击手', '数学家', '刺客', '生存家', '指挥官'];
export const styles = ['冲锋', '狙击', '弹射', '绕后', '撤退', '包抄'];
export const colors = [
  '#ff8b23',
  '#9765ff',
  '#388cff',
  '#10c6b6',
  '#ff505b',
  '#f8fbff',
];
const dist = (p, q) => Math.hypot(q.x - p.x, q.y - p.y);
const angle = (p, q) => Math.atan2(q.y - p.y, q.x - p.x);
const cell = (p) => Math.floor(p.y / 100) * 11 + Math.floor(p.x / 100);
const center = (i) => ({
  x: (i % 11) * 100 + 50,
  y: Math.floor(i / 11) * 100 + 50,
});
const clamp = (v, a, b) => Math.max(a, Math.min(v, b));
function routes(graph, from) {
  const queue = [from],
    next = { [from]: from };
  for (const i of queue)
    for (const j of graph[i])
      if (!(j in next)) {
        next[j] = i;
        queue.push(j);
      }
  return next;
}
export function create(random = Math.random) {
  const graph = Array.from({ length: 77 }, () => []),
    walls = [
      [0, 0, 1100, 0],
      [0, 700, 1100, 700],
      [0, 0, 0, 700],
      [1100, 0, 1100, 700],
    ];
  const edges = [];
  graph.forEach((a, i) => {
    for (const j of [i + 1, i + 11]) {
      if (j >= 77 || (j === i + 1 && j % 11 === 0)) continue;
      a.push(j);
      graph[j].push(i);
      edges.push([i, j]);
    }
  });
  while (walls.length < 42 && edges.length) {
    const [i, j] = edges.splice(Math.floor(random() * edges.length), 1)[0];
    graph[i] = graph[i].filter((k) => k !== j);
    graph[j] = graph[j].filter((k) => k !== i);
    if (!(i in routes(graph, j))) {
      graph[i].push(j);
      graph[j].push(i);
      continue;
    }
    const { x, y } = center(j);
    walls.push([
      x - 50,
      y - 50,
      x + (j - i === 1 ? -50 : 50),
      y + (j - i === 1 ? 50 : -50),
    ]);
  }
  // Each collision radius is smaller than a cell. Include walls bordering the cell.
  wallIndex.set(
    walls,
    graph.map((_, i) => {
      const p = center(i);
      return walls.filter(
        ([x, y, u, v]) =>
          x <= p.x + 50 && u >= p.x - 50 && y <= p.y + 50 && v >= p.y - 50,
      );
    }),
  );
  const tanks = [12, 16, 20, 56, 60, 64].map((pos, id) => ({
    ...center(pos),
    id,
    alive: true,
    a: id < 3 ? 1.57 : -1.57,
    hull: 0,
    kills: 0,
    shot: 1 + random(),
    style: styles[id],
    marks: [],
  }));
  return {
    tanks,
    walls,
    graph,
    paths: graph.map((_, i) => routes(graph, i)),
    shots: [],
    time: 0,
    events: [],
    fx: [],
    tick: 0,
  };
}
const wallIndex = new WeakMap();
function blocked(p, r, walls) {
  const nearby = wallIndex.get(walls)?.[cell(p)] ?? walls;
  for (const w of nearby) {
    const dx = p.x - clamp(p.x, w[0], w[2]),
      dy = p.y - clamp(p.y, w[1], w[3]);
    if (dx * dx + dy * dy < (r + 5) ** 2) return true;
  }
  return false;
}
// Integrate one axis at a time so a corner can reverse both components.
export function fly(b, walls, dt) {
  for (const axis of ['x', 'y']) {
    const key = axis === 'x' ? 'vx' : 'vy',
      old = b[axis];
    b[axis] += b[key] * dt;
    if (blocked(b, 5, walls)) {
      b[axis] = old;
      b[key] *= -1;
      b.bounces++;
    }
  }
}
// Use the same 60 Hz collision solver for live and hypothetical rounds.
export function forecast(b, walls) {
  const p = { ...b },
    path = [];
  for (let i = 1; i <= 180 && i <= b.life * 60 + 0.001; i++) {
    fly(p, walls, step);
    if (i % 5 === 0 || p.bounces > 6)
      path.push({
        x: p.x,
        y: p.y,
        dt: i * step,
        owner: b.owner,
        bounces: p.bounces,
      });
    if (p.bounces > 6) break;
  }
  return path;
}
function visible(a, b, walls, r) {
  const n = Math.ceil(dist(a, b) / 9);
  for (let i = 1; i < n; i++)
    if (
      blocked(
        { x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n },
        r,
        walls,
      )
    )
      return false;
  return true;
}
function predict(t, seconds, walls) {
  const p = { x: t.x, y: t.y };
  // Cap extrapolation at the next likely change of course.
  for (let left = Math.min(seconds, 0.85); left > 0; left -= 0.1) {
    const dt = Math.min(0.1, left);
    p.x += (t.vx || 0) * dt;
    p.y += (t.vy || 0) * dt;
    if (blocked(p, 18, walls)) {
      p.x -= (t.vx || 0) * dt;
      p.y -= (t.vy || 0) * dt;
      break;
    }
  }
  return p;
}
function chooseTarget(g, t, others) {
  const assigned = others.find((p) => p.id === t.target);
  if (assigned) return assigned;
  let best = Infinity,
    chosen;
  for (const p of others) {
    const score =
      dist(t, p) +
      (visible(t, p, g.walls, 6) ? 0 : 210) -
      (p.id === t.focus ? 65 : 0) -
      (t.style === '包抄' ? p.kills * 80 : 0);
    if (score < best) {
      best = score;
      chosen = p;
    }
  }
  return chosen;
}
function steer(g, t, target, hazards) {
  const s = t.style,
    d = dist(t, target),
    from = cell(t),
    to = cell(target);
  let dir = angle(t, target);
  const near = center(from),
    next = center(g.paths[to][from]);
  if (from !== to && !visible(t, target, g.walls, 18)) {
    dir = angle(t, visible(t, next, g.walls, 18) ? next : near);
  } else if ((s === '撤退' && d < 330) || (s === '狙击' && d < 230)) {
    dir += Math.PI;
  } else if (s === '绕后' || s === '包抄') {
    dir += (s === '绕后' ? 1 : -1) * (d < 240 ? 1.25 : 0.65);
  } else if (s === '弹射' && d < 170) dir += 1.45;
  const danger = hazards.filter(
    (p) => (p.owner !== t.id || p.bounces) && dist(t, p) < 115,
  );
  let best = -Infinity,
    heading = dir;
  for (let i = 0; i < 16; i++) {
    const a = dir + (i * Math.PI) / 8,
      vx = Math.cos(a) * 92,
      vy = Math.sin(a) * 92;
    let score = 2 * Math.cos(a - dir) + 0.55 * Math.cos(a - t.hull);
    let travel = 0;
    for (let j = 1; j <= 8; j++) {
      const dt = j * 0.1,
        p = { x: t.x + vx * dt, y: t.y + vy * dt };
      if (
        blocked(p, 18, g.walls) ||
        g.tanks.some((o) => o !== t && o.alive && dist(p, o) < 37)
      )
        break;
      travel = dt;
    }
    score -= Math.max(0, 0.35 - travel) * 16;
    if (s === '撤退' || s === '绕后' || s === '狙击') {
      const future = { x: t.x + vx * travel, y: t.y + vy * travel };
      if (!visible(future, target, g.walls, 5))
        score += s === '撤退' ? 1.1 : t.shot > 0.35 ? 0.6 : 0;
    }
    for (const p of danger) {
      const dt = Math.min(p.dt, travel);
      const gap = Math.hypot(t.x + vx * dt - p.x, t.y + vy * dt - p.y);
      if (gap < 40)
        score -= ((40 - gap) * (p.dt < 0.8 ? 1 : 0.05)) / (1 + p.dt * 3);
    }
    if (score > best) {
      best = score;
      heading = a;
    }
  }
  t.hull = heading;
}
export function firingSolution(g, t, target) {
  const anticipated = predict(target, dist(t, target) / 270, g.walls);
  const lead = angle(t, anticipated);
  const angles = [lead, angle(t, target)];
  // Sample the full circle for bank shots. Trace each candidate through actual wall ends.
  const count = t.style === '弹射' ? 96 : 48;
  for (let i = 0; i < count; i++) angles.push(lead + (i * 2 * Math.PI) / count);
  const positions = Array.from({ length: 61 }, (_, i) =>
    predict(target, i * 0.05, g.walls),
  );
  let best = Infinity,
    shot;
  for (const a of angles) {
    const b = {
      owner: t.id,
      x: t.x,
      y: t.y,
      vx: Math.cos(a) * 270,
      vy: Math.sin(a) * 270,
      life: 4,
      bounces: 0,
    };
    const p = { ...b };
    let score = Infinity,
      unsafe = false;
    for (let j = 1; j <= 180; j++) {
      fly(p, g.walls, step);
      const seconds = j * step;
      if (p.bounces) {
        const move = Math.min(0.55, seconds) * 92;
        if (
          dist(p, t) < 27 ||
          Math.hypot(
            p.x - t.x - move * Math.cos(t.hull),
            p.y - t.y - move * Math.sin(t.hull),
          ) < 26
        ) {
          unsafe = true;
          break;
        }
      }
      if (p.bounces > 6) break;
      if (j % 3 === 0 && p.bounces <= 3) {
        const miss = dist(p, positions[j / 3]);
        if (miss < 21)
          score = Math.min(
            score,
            miss + seconds * 10 + p.bounces * (t.style === '弹射' ? 1 : 6),
          );
      }
      if (score === Infinity && (p.bounces > 3 || seconds * 10 >= best)) break;
    }
    if (!unsafe && score < best) {
      best = score;
      shot = b;
    }
  }
  return shot;
}
function think(g, t, others, hazards) {
  const target = chooseTarget(g, t, others);
  t.focus = target.id;
  steer(g, t, target, hazards);
  t.a = angle(t, predict(target, dist(t, target) / 270, g.walls));
  if (t.shot > 0 || g.shots.filter((b) => b.owner === t.id).length >= 5) return;
  const b = firingSolution(g, t, target);
  if (!b) {
    t.shot = 0.32;
    return;
  }
  t.a = Math.atan2(b.vy, b.vx);
  g.shots.push(b);
  t.shot = t.style === '冲锋' ? 0.78 : 1.28;
}
export const step = 1 / 60;
export function drive(t, input, walls, others) {
  const speed = input ? 92 * input.move : 92;
  if (input) {
    t.hull = input.heading ?? t.hull + input.turn * 3.8 * step;
    t.a = input.aim ?? t.hull;
  }
  const x = t.x,
    y = t.y;
  for (const axis of ['x', 'y']) {
    const old = t[axis];
    t[axis] +=
      (axis === 'x' ? Math.cos(t.hull) : Math.sin(t.hull)) * speed * step;
    if (blocked(t, 18, walls) || others.some((p) => dist(t, p) < 37))
      t[axis] = old;
  }
  t.vx = (t.x - x) / step;
  t.vy = (t.y - y) / step;
}
export function update(g, inputs = []) {
  if (g.done) return;
  g.time = ++g.tick * step;
  const live = g.tanks.filter((t) => t.alive);
  if (g.tick % 7 === 1) {
    const hazards = g.shots.flatMap((b) => forecast(b, g.walls));
    for (const t of live)
      if (!inputs[t.id])
        think(
          g,
          t,
          live.filter((p) => p !== t && (t.team == null || p.team !== t.team)),
          hazards,
        );
  }
  for (const t of live) {
    const others = live.filter((p) => p !== t);
    t.shot -= step;
    const input = inputs[t.id];
    drive(t, input, g.walls, others);
    if (input) {
      if (
        input.fire &&
        t.shot <= 0 &&
        g.shots.filter((b) => b.owner === t.id).length < 5
      ) {
        g.shots.push({
          owner: t.id,
          x: t.x,
          y: t.y,
          vx: 270 * Math.cos(t.a),
          vy: 270 * Math.sin(t.a),
          life: 4,
          bounces: 0,
        });
        t.shot = 0.48;
      }
    }
    if (g.tick % 6 === 0) {
      t.marks.push({ x: t.x, y: t.y, a: t.hull });
      if (t.marks.length > 14) t.marks.shift();
    }
  }
  g.shots = g.shots.filter((b) => {
    const n = b.bounces;
    fly(b, g.walls, step);
    if (b.bounces !== n) g.fx.push({ x: b.x, y: b.y, time: g.time });
    const hit = live.find(
      (t) =>
        t.alive &&
        g.time >= (g.protection ?? 0) &&
        (b.owner === t.id
          ? b.bounces
          : t.team == null || t.team !== g.tanks[b.owner].team) &&
        dist(t, b) < 22,
    );
    if (hit) {
      hit.alive = false;
      if (hit.id !== b.owner) g.tanks[b.owner].kills++;
      g.events.unshift({ owner: b.owner, id: hit.id, time: g.time });
      g.fx.push({ x: hit.x, y: hit.y, time: g.time, boom: true });
      return false;
    }
    return (b.life -= step) > 0 && b.bounces <= 6;
  });
  g.fx = g.fx.filter((e) => g.time - e.time < 0.45);
  const remaining = live.filter((t) => t.alive);
  const teams = new Set(remaining.map((t) => t.team ?? t.id));
  g.done = teams.size <= 1 || g.time >= 90;
  if (teams.size === 1) g.winningSide = [...teams][0];
  if (g.done && remaining.length === 1) g.winner = remaining[0].id;
}
export function applyOrders(g, orders) {
  for (const { id, target, style } of orders) {
    const t = g.tanks[id];
    if (!t.alive) continue;
    t.target = g.tanks[target]?.alive ? target : undefined;
    t.style = style;
    t.history = [
      ...(t.history || []),
      [Math.round(g.time), target, style, t.kills],
    ].slice(-3);
  }
}
export function snapshot(g) {
  const round = Math.round;
  return {
    time: round(g.time),
    events: g.events.slice(0, 3),
    walls: g.walls,
    tanks: g.tanks
      .filter((t) => t.alive)
      .map((t) => [
        t.id,
        round(t.x),
        round(t.y),
        t.kills,
        round(t.vx || 0),
        round(t.vy || 0),
        t.history || [],
      ]),
    shots: g.shots.map((b) => [
      round(b.x),
      round(b.y),
      round(b.vx),
      round(b.vy),
    ]),
  };
}
