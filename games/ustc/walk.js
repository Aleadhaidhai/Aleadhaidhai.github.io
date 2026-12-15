const libraryBounds = [70, -90, 49];

// Metres in the shared Blender / glTF coordinate system. Positive yaw turns right.
export function clear(campus, x, z) {
  const [half, top, bottom] = campus.bounds ?? libraryBounds;
  if (Math.abs(x) > half || z < top || z > bottom) return false;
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
  const [half, top, bottom] = place.bounds ?? libraryBounds;
  const size = Math.max(half * 2, bottom - top) * 8 / 7;
  const scale = w / size;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#244d47';
  ctx.fillRect(0, 0, w, w);
  ctx.setTransform(scale, 0, 0, scale, w / 2, w / 2 - (bottom + top) / 2 * scale);
  ctx.fillStyle = '#799884';
  ctx.fillRect(-half, top, 2 * half, bottom - top);
  ctx.fillStyle = '#bdc4a7';
  if (place.id === 'jinzhai') {
    ctx.fillRect(-7, top, 14, bottom - top);
    ctx.fillRect(-half, 16, 2 * half, bottom - 16);
    ctx.fillRect(-half, -29, 2 * half, 8);
  } else ctx.fillRect(-8, 0, 16, 49);
  ctx.fillStyle = '#436b50';
  for (const [x, z] of place.trees) ctx.fillRect(x - 1, z - 1, 2, 2);
  ctx.fillStyle = '#496769';
  for (const [x, z, a, b] of place.walls) ctx.fillRect(x - a / 2, z - b / 2, a, b);
  ctx.fillStyle = '#467f9d';
  for (const [x, z, a, b] of place.lakes) {
    ctx.beginPath();
    ctx.ellipse(x, z, a, b, 0, 0, 7);
    ctx.fill();
  }
  const unit = size / 160;
  place.stops.forEach(([, , x, z], i) => {
    ctx.save();
    ctx.translate(x, z);
    ctx.scale(unit, unit);
    ctx.beginPath();
    ctx.arc(0, 0, target === i ? 5 : 3.4, 0, 7);
    ctx.fillStyle = has(i) ? '#235c4b' : target === i ? '#ffcc56' : '#fffcf2';
    ctx.fill();
    ctx.strokeStyle = has(i) ? '#fff' : '#163a3b';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    if (w > 400) {
      ctx.fillStyle = has(i) ? 'white' : '#122e3a';
      ctx.font = 'bold 5px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText(i + 1, 0, 1.7);
    }
    ctx.restore();
  });
  ctx.save();
  ctx.translate(player.x, player.z);
  ctx.scale(unit, unit);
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
