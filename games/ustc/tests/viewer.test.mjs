import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GLTFLoader } from '../vendor/engine.js?v=orbit';
import { sceneViews, viewFov } from '../viewer.js';

const dir = new URL('../Native/Content/Scenes/', import.meta.url);
const tour = JSON.parse(readFileSync(new URL('tour.json', dir)));
for (const c of tour) {
  const glb = readFileSync(new URL(c.id + '.glb', dir));
  const { cameras, scene } = await new GLTFLoader().parseAsync(
    glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength), '',
  );
  scene.updateMatrixWorld(true);
  const views = sceneViews(cameras, c.focus);
  assert.equal(views.length, 4);
  if (c.id === 'library') {
    assert.deepEqual(views[3].position.toArray(), [91, 61, -168]);
    assert.deepEqual(views[3].target.toArray(), [0, 23.5, -32]);
  } else {
    assert.equal(cameras.length, 4);
    assert(views[0].position.z > 0 && views[3].position.z < -6);
    assert(Math.abs(views[2].target.y - 8.22) < 0.01);
  }
  for (const [i, view] of views.entries()) {
    const distance = view.position.distanceTo(view.target);
    if (i < cameras.length) assert(Math.abs(distance - (c.focus ?? [48, 197, 16.3])[i]) < 1e-5);
    const landscape = viewFov(view, i, 16 / 9);
    const portrait = viewFov(view, i, 390 / 844);
    assert(landscape > 0 && landscape < portrait && portrait <= 121.5);
  }
  assert.equal(scene.children.filter((o) => o.name.startsWith('乔木')).length, c.trees.length);
  console.log(c.id, 'four cameras, mobile framing and tree groups verified.');
}
