import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GLTFLoader } from '../vendor/engine.js?v=orbit';
import { libraryViews, viewFov } from '../viewer.js';

const glb = readFileSync(new URL('../Native/Content/Scenes/library.glb', import.meta.url));
const { cameras, scene } = await new GLTFLoader().parseAsync(
  glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength), '',
);
scene.updateMatrixWorld(true);
const views = libraryViews(cameras);
assert.equal(views.length, 4);
assert.deepEqual(views[3].position.toArray(), [91, 61, -168]);
assert.deepEqual(views[3].target.toArray(), [0, 23.5, -32]);
for (const [i, view] of views.entries()) {
  const distance = view.position.distanceTo(view.target);
  if (i < 3) assert(Math.abs(distance - [48, 197, 16.3][i]) < 1e-5);
  const landscape = viewFov(view, i, 16 / 9);
  const portrait = viewFov(view, i, 390 / 844);
  assert(landscape > 0 && landscape < portrait && portrait <= 121.5);
}
assert.equal(scene.children.filter((o) => o.name.startsWith('乔木')).length, 147);
console.log('Four library cameras, mobile framing and tree groups verified.');
