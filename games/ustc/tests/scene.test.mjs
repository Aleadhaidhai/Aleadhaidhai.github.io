// Run with Node 22+ from any working directory. Check native reader assumptions and walking routes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { walk, clear } from '../walk.js';
const data = (name) => readFileSync(new URL('../Native/Content/Scenes/' + name, import.meta.url));
const campuses = JSON.parse(data('tour.json'));
assert.deepEqual(campuses.map((c) => c.id), ['library', 'jinzhai']);
for (const c of campuses) {
  const glb = data(c.id + '.glb');
  assert.equal(glb.readUInt32LE(0), 0x46546c67);
  assert.equal(glb.readUInt32LE(4), 2);
  assert.equal(glb.readUInt32LE(8), glb.length);
  const len = glb.readUInt32LE(12);
  const doc = JSON.parse(glb.subarray(20, len + 20));
  const nodes = doc.nodes.filter((n) => n.mesh !== undefined);
  assert.equal(new Set(nodes.map((n) => n.mesh)).size, doc.meshes.length);
  assert.equal(nodes.filter((n) => n.name.startsWith('乔木')).length, c.trees.length);
  for (const n of nodes) {
    assert(doc.meshes[n.mesh] && !n.matrix && !n.children);
    if (n.scale) assert(Math.min(...n.scale) > 0);
  }
  function buffer(id, scalar) {
    const a = doc.accessors[id],
      v = doc.bufferViews[a.bufferView];
    assert(!v.byteStride && !a.sparse);
    assert.equal(a.type, scalar ? 'SCALAR' : 'VEC3');
    assert(scalar ? [5123, 5125].includes(a.componentType) : a.componentType === 5126);
    const width = scalar ? (a.componentType === 5123 ? 2 : 4) : 12;
    const offset = 28 + len + (v.byteOffset || 0) + (a.byteOffset || 0);
    assert((a.byteOffset || 0) + a.count * width <= v.byteLength);
    assert(offset + a.count * width <= glb.length);
    return [offset, a.count, width];
  }
  let triangles = 0;
  for (const mesh of doc.meshes)
    for (const p of mesh.primitives) {
      assert.equal(p.mode ?? 4, 4);
      const [, count] = buffer(p.attributes.POSITION, false);
      assert.equal(buffer(p.attributes.NORMAL, false)[1], count);
      const [start, size, width] = buffer(p.indices, true);
      assert.equal(size % 3, 0);
      for (let i = 0; i < size; i++) assert(glb.readUIntLE(start + i * width, width) < count);
      triangles += size / 3;
      const m = doc.materials[p.material].pbrMetallicRoughness;
      assert.equal(m.baseColorFactor.length, 4);
      assert(Number.isFinite(m.roughnessFactor) && Number.isFinite(m.metallicFactor));
    }
  assert.equal(c.stops.length, 1);
  assert(clear(c, ...c.spawn));
  const seen = new Set([c.spawn.join()]),
    q = [c.spawn];
  for (const [x, z] of q) {
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const pt = [x + dx, z + dz],
        key = pt.join();
      if (seen.has(key)) continue;
      if ([0.25, 0.5, 0.75, 1].every((t) => clear(c, x + dx * t, z + dz * t))) {
        q.push(pt);
        seen.add(key);
      }
    }
  }
  for (const [name, , x, z] of c.stops) assert(seen.has([x, z].join()), name + ' unreachable');
  for (const [x, z] of c.lakes) assert(!clear(c, x, z));
  const player = { x: c.spawn[0], z: c.spawn[1], yaw: 0 };
  const direct = { ...player };
  const steps = Math.round((c.spawn[1] - c.stops[0][3]) / (8.4 / 30));
  for (let i = 0; i < steps; i++) walk(c, direct, 1, 0, 1 / 30, true);
  assert(Math.hypot(direct.x - c.stops[0][2], direct.z - c.stops[0][3]) <= 4.2);
  if (c.id === 'jinzhai') {
    for (let i = 0; i < 75; i++) walk(c, direct, 1, 0, 1 / 30, true);
    assert(direct.z < -10, 'central lane must lead through the gate');
    for (const [x, z] of [[-8, -2], [8, -2], [-4, -3], [0, -33], [31, 0], [0, 28]]) {
      assert(!clear(c, x, z));
    }
  }
  for (let i = 0; i < 240; i++) {
    walk(c, player, 1, 0.12, 1 / 30, true);
    assert(clear(c, player.x, player.z));
  }
  console.log(c.id, triangles, 'triangles,', seen.size, 'walkable 1m grid points, stamp reachable');
}
