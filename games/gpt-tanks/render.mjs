import { roles, colors, fly, step } from './engine.mjs';
export function draw(canvas, g) {
  const c = canvas.getContext('2d'),
    ink = '#202735';
  if (canvas.width !== 2200) {
    canvas.width = 2200;
    canvas.height = 1400;
  }
  c.setTransform(2, 0, 0, 2, 0, 0);
  c.clearRect(0, 0, 1100, 700);
  function line(x, y, u, v, w, color) {
    c.strokeStyle = color;
    c.lineWidth = w;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(u, v);
    c.stroke();
  }
  function disk(x, y, r, color) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }
  for (let x = 25; x < 1100; x += 25)
    for (let y = 25; y < 700; y += 25) disk(x, y, 1, '#e3e8ef');
  c.lineCap = 'round';
  for (const t of g.tanks)
    if (t.alive)
      for (const p of t.marks) {
        c.save();
        c.translate(p.x, p.y);
        c.rotate(p.a);
        for (const y of [-11, 11]) line(-2, y, 2, y, 5, '#18253812');
        c.restore();
      }
  for (const [x, y, u, v] of g.walls) line(x, y + 3, u, v + 3, 11, '#d6dce5');
  for (const [x, y, u, v] of g.walls) line(x, y, u, v, 11, ink);
  const player = g.tanks[g.viewer];
  if (player?.alive && !g.done) {
    const tracer = {
      x: player.x,
      y: player.y,
      vx: 270 * Math.cos(player.a),
      vy: 270 * Math.sin(player.a),
      bounces: 0,
    };
    for (let i = 1; i <= 46; i++) {
      fly(tracer, g.walls, step);
      if (tracer.bounces > 1) break;
      if (i % 3 === 0)
        disk(tracer.x, tracer.y, 2.8, tracer.bounces ? '#f04436' : '#38588599');
    }
    c.save();
    c.strokeStyle = '#118361';
    c.lineWidth = 2.5;
    c.beginPath();
    c.arc(player.x, player.y, 28, 0, 2 * Math.PI);
    c.stroke();
    c.restore();
  }
  for (const b of g.shots) {
    const x = b.x - b.vx * 0.13,
      y = b.y - b.vy * 0.13;
    const grad = c.createLinearGradient(x, y, b.x, b.y);
    grad.addColorStop(0, '#19223200');
    grad.addColorStop(1, '#19223290');
    line(x, y, b.x, b.y, 4, grad);
    disk(b.x, b.y, 5.5, '#10141c');
  }
  for (const t of g.tanks)
    if (t.alive) {
      const color = colors[t.id];
      c.save();
      c.translate(t.x, t.y);
      c.rotate(t.hull);
      function box(x, y, w, h, fill) {
        c.beginPath();
        c.roundRect(x, y, w, h, 3);
        c.fillStyle = fill;
        c.fill();
        c.lineWidth = 2.4;
        c.strokeStyle = ink;
        c.stroke();
      }
      for (const y of [-17, 9]) {
        box(-19, y, 38, 8, color);
        for (let i = -14; i <= 14; i += 7)
          line(i, y + 1, i, y + 7, 1.7, '#16233877');
      }
      box(-16, -11, 32, 22, color);
      c.rotate(t.a - t.hull);
      box(0, -3.5, 30, 7, color);
      disk(0, 0, 11, ink);
      disk(0, 0, 8.5, color);
      disk(-2, -2, 4, '#ffffff88');
      c.restore();
    }
  const labels = [],
    compact = canvas.clientWidth < 600;
  for (const t of g.tanks)
    if (t.alive) {
      const pad = compact ? 51 : 36;
      const x = Math.max(pad, Math.min(1100 - pad, t.x));
      let y = t.y < 68 ? t.y + 55 : t.y - 32;
      const shift = (y > 350 ? -1 : 1) * (compact ? 34 : 22);
      while (
        labels.some(
          (p) =>
            Math.abs(p.x - x) < 2 * pad && Math.abs(p.y - y) < Math.abs(shift),
        )
      )
        y += shift;
      labels.push({ x, y });
      c.font = 'bold ' + (compact ? 29 : 18) + 'px Microsoft YaHei,sans-serif';
      c.textAlign = 'center';
      c.lineWidth = 5;
      c.strokeStyle = 'white';
      c.strokeText(t.label ?? roles[t.id], x, y);
      c.fillStyle = ink;
      c.fillText(t.label ?? roles[t.id], x, y);
    }
  for (const e of g.fx) {
    const f = (g.time - e.time) / 0.45,
      r = (e.boom ? 48 : 18) * f;
    c.save();
    c.globalAlpha = 1 - f;
    c.beginPath();
    c.arc(e.x, e.y, r, 0, Math.PI * 2);
    c.strokeStyle = e.boom ? '#ff6336' : '#ffbb23';
    c.lineWidth = 5;
    c.stroke();
    if (e.boom)
      for (let i = 0; i < 14; i++)
        disk(
          e.x + r * Math.cos(i * 7) * (1 + (i % 3) * 0.25),
          e.y + r * Math.sin(i * 7) * (1 + (i % 3) * 0.25),
          4,
          i % 2 ? '#ffb126' : ink,
        );
    c.restore();
  }
}
