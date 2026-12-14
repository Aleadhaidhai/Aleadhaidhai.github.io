// Metres in the shared Blender / glTF coordinate system. Positive yaw turns right.
export function clear(campus, x, z) {
  if (Math.abs(x) > 49 || Math.abs(z) > 46) return false;
  for (const [cx, cz, w, d] of campus.walls)
    if (Math.abs(cx - x) < w / 2 + 0.32 && Math.abs(cz - z) < d / 2 + 0.32) return false;
  for (const [cx, cz, w, d] of campus.lakes)
    if (((x - cx) / (w + 0.48)) ** 2 + ((z - cz) / (d + 0.48)) ** 2 < 1) return false;
  for (const [cx, cz, h] of campus.trees)
    if ((x - cx) ** 2 + (z - cz) ** 2 < (0.23 + h * 0.022) ** 2) return false;
  return true;
}

export function walk(campus, player, forward, side, dt, fast) {
  const step = (Math.min(0.1, dt) * (fast ? 8.4 : 4.5)) / Math.max(1, Math.hypot(forward, side));
  const c = Math.cos(player.yaw),
    s = Math.sin(player.yaw);
  const dx = (s * forward + c * side) * step,
    dz = (-c * forward + s * side) * step;
  const n = Math.max(1, Math.ceil(step / 0.18));
  for (let i = 0; i < n; i++) {
    if (clear(campus, player.x + dx / n, player.z)) player.x += dx / n;
    if (clear(campus, player.x, player.z + dz / n)) player.z += dz / n;
  }
}

export function drawMap(canvas, place, player, target, has) {
  const ctx = canvas.getContext('2d'),
    w = canvas.width;
  ctx.setTransform(w / 126, 0, 0, w / 126, w / 2, w / 2);
  ctx.fillStyle = '#244d47';
  ctx.fillRect(-63, -63, 126, 126);
  ctx.fillStyle = '#799884';
  ctx.fillRect(-51, -49, 102, 98);
  ctx.fillStyle = '#bdc4a7';
  for (const x of [-29, 0, 29]) ctx.fillRect(x - 2, -46, 4, 92);
  for (const z of [-22, 22]) ctx.fillRect(-49, z - 2, 98, 4);
  ctx.fillStyle = '#496769';
  for (const [x, z, a, b] of place.walls) ctx.fillRect(x - a / 2, z - b / 2, a, b);
  ctx.fillStyle = '#467f9d';
  for (const [x, z, a, b] of place.lakes) {
    ctx.beginPath();
    ctx.ellipse(x, z, a, b, 0, 0, 7);
    ctx.fill();
  }
  place.stops.forEach(([, , x, z], i) => {
    ctx.beginPath();
    ctx.arc(x, z, target === i ? 5 : 3.4, 0, 7);
    ctx.fillStyle = has(i) ? '#235c4b' : target === i ? '#ffcc56' : '#fffcf2';
    ctx.fill();
    ctx.strokeStyle = has(i) ? '#fff' : '#163a3b';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    if (w > 400) {
      ctx.fillStyle = has(i) ? 'white' : '#122e3a';
      ctx.font = 'bold 5px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText(i + 1, x, z + 1.7);
    }
  });
  ctx.save();
  ctx.translate(player.x, player.z);
  ctx.rotate(player.yaw);
  ctx.beginPath();
  ctx.moveTo(0, -6);
  ctx.lineTo(3.5, 3);
  ctx.lineTo(0, 2);
  ctx.lineTo(-3.5, 3);
  ctx.closePath();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.fillStyle = '#ef553c';
  ctx.fill();
  ctx.restore();
}
