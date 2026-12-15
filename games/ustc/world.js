import * as T from './vendor/engine.js?v=orbit';

const coarse = matchMedia('(pointer:coarse)').matches;
const root = './Native/Content/Scenes/';

// A small sky gradient gives the metallic facade a reflection without a second render pass.
function skyReflection() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const sky = ctx.createLinearGradient(0, 0, 0, canvas.height);
  sky.addColorStop(0, '#3877b4');
  sky.addColorStop(0.42, '#a8dbff');
  sky.addColorStop(0.5, '#fff4da');
  sky.addColorStop(0.55, '#616d59');
  sky.addColorStop(1, '#333844');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const texture = new T.CanvasTexture(canvas);
  texture.mapping = T.EquirectangularReflectionMapping;
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

function skyDome(night, time) {
  return new T.Mesh(
    new T.SphereGeometry(350, 32, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: { night, time },
      vertexShader: `varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `
    varying vec3 d;uniform float time,night;
    float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
    float noise(vec2 p){ vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
    void main(){
      vec3 v=normalize(d); float y=max(0.,v.y);
      float h=smoothstep(.0,.76,pow(y,.66));
      vec3 base=mix(mix(vec3(.65,.86,1.),vec3(.026,.32,.73),h),mix(vec3(.84,.31,.15),vec3(.029,.047,.148),h),night);
      vec2 p=v.xz/(y+.022)*1.8+vec2(time*.012,4.2);
      float f=0.;float a=.53;
      for(int i=0;i<6;i++){f+=noise(p)*a;p=mat2(1.69,1.13,-1.13,1.69)*p;a*=.51;}
      float cl=smoothstep(.51,.728,f)*smoothstep(.03,.19,y);
      base=mix(base,mix(vec3(1.02,.99,.94),vec3(.54,.29,.23),night),cl*.93);
      float sun=max(dot(v,normalize(vec3(-.7,.42,-.8))),0.);
      base+=vec3(1.,.77,.44)*(pow(sun,20.)*.3+pow(sun,430.)*.8);
      gl_FragColor=vec4(base,1.);
      #include <colorspace_fragment>
    }`,
    }),
  );
}

// The gate has metric, baked vertices. Project grain in model space so joints stay
// crisp without a high-resolution texture or visible seams on the corners.
function gateFinish(material) {
  const road = material.name === '沥青';
  if (!road && !/^(花岗岩|基座|石雕|红石|步道|草坪)/.test(material.name)) return;
  material.customProgramCacheKey = () => road ? 'asphalt' : 'stone';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec3 surfacePoint;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n surfacePoint = position;',
    );
    shader.fragmentShader = `
      varying vec3 surfacePoint;
      float fleck(vec2 p) {
        vec3 a = fract(vec3(p.xyx) * vec3(.1031,.1030,.0973));
        a += dot(a, a.yzx + 33.33);
        return fract((a.x+a.y)*a.z);
      }
      float grain(vec2 p) {
        vec2 cell=floor(p), t=smoothstep(0.,1.,fract(p));
        return mix(mix(fleck(cell),fleck(cell+vec2(1,0)),t.x),
                   mix(fleck(cell+vec2(0,1)),fleck(cell+vec2(1)),t.x),t.y)-.5;
      }
    ` + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec2 coord = surfacePoint.xz + vec2(.29,.86)*surfacePoint.y;
      float fine = grain(coord*71.)*(1.-smoothstep(.3,2.,length(fwidth(coord))*71.));
      float specks = grain(coord*19.)*(1.-smoothstep(.3,2.,length(fwidth(coord))*19.));
      float tone = .42*fine + .21*specks + .1*grain(coord*3.7);
      diffuseColor.rgb *= 1. + tone;
      ${road ? 'diffuseColor.rgb *= 1. + .31*grain(coord*.84) + .17*grain(coord*6.);' : ''}
    `);
  };
}

// Group shared tree meshes by 32 m cells. Off-screen groves can still be culled.
function batchTrees(model) {
  model.updateMatrixWorld(true);
  const batches = new Map();
  for (const tree of [...model.children]) {
    if (!tree.name.startsWith('乔木')) continue;
    const cell = [Math.floor(tree.position.x / 32), Math.floor(tree.position.z / 32)];
    tree.traverse((mesh) => {
      if (!mesh.isMesh) return;
      const key = [mesh.geometry.id, mesh.material.id, ...cell].join(':');
      if (!batches.has(key)) batches.set(key, { mesh, matrices: [] });
      batches.get(key).matrices.push(mesh.matrixWorld);
    });
    model.remove(tree);
  }
  for (const { mesh, matrices } of batches.values()) {
    const group = new T.InstancedMesh(mesh.geometry, mesh.material, matrices.length);
    group.name = '乔木';
    matrices.forEach((matrix, i) => group.setMatrixAt(i, matrix));
    model.add(group);
  }
}

export function createWorld(canvas) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(64, 1, 0.085, 520);
  const night = { value: 0 },
    time = { value: 0 },
    sky = skyDome(night, time);
  const sun = new T.DirectionalLight(0xffe2b5, 2.82);
  const ambient = new T.HemisphereLight(0xd4ebff, 0xd9c4ad, 1.48);
  scene.environment = skyReflection();
  scene.environmentIntensity = 0.85;
  scene.fog = new T.FogExp2(0xbad9fe, 0.0026);
  sun.position.set(-46, 68, 34);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(coarse ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -68, right: 68, top: 68, bottom: -68, near: 0.1, far: 205 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.00033;
  sun.shadow.normalBias = 0.048;
  scene.add(sky, sun, ambient);
  const preview = camera.clone();
  let current;
  const trees = [];
  function release(model) {
    scene.remove(model);
    const resources = new Set();
    model.traverse((mesh) => {
      if (!mesh.isMesh) return;
      if (mesh.isInstancedMesh) mesh.dispose();
      resources.add(mesh.geometry);
      resources.add(mesh.material);
    });
    for (const resource of resources) resource.dispose();
  }
  let quality = 1;
  function resize() {
    const w = innerWidth,
      h = innerHeight;
    renderer.setPixelRatio(
      Math.min(devicePixelRatio, coarse ? 1.45 : 1.75, Math.sqrt(2400000 / (w * h))) * quality,
    );
    renderer.setSize(w, h, false);
    preview.aspect = camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  resize();
  addEventListener('resize', resize);
  async function load(campus) {
    const res = await fetch(root + campus.id + '.glb');
    if (!res.ok) throw Error('模型加载失败');
    const { scene: model, cameras } = await new T.GLTFLoader().parseAsync(await res.arrayBuffer(), '');
    if (cameras.length !== (campus.focus?.length ?? 3)) {
      release(model);
      throw Error('模型缺少机位');
    }
    batchTrees(model);
    // Keep the old scene intact until the replacement has parsed successfully.
    if (current) release(current);
    current = model;
    trees.length = 0;
    const materials = new Set();
    model.traverse((mesh) => {
      if (mesh.name.startsWith('乔木')) trees.push(mesh);
      if (!mesh.isMesh) return;
      materials.add(mesh.material);
      mesh.castShadow = !mesh.material.transparent;
      mesh.receiveShadow = true;
    });
    if (campus.id === 'jinzhai') materials.forEach(gateFinish);
    scene.add(model);
    model.updateMatrixWorld(true);
    renderer.shadowMap.needsUpdate = true;
    return cameras;
  }
  function showTrees(visible) {
    for (const tree of trees) tree.visible = visible;
    renderer.shadowMap.needsUpdate = true;
  }
  function lighting(dark) {
    scene.environmentIntensity = dark ? 0.18 : 0.85;
    night.value = dark ? 1 : 0;
    sun.intensity = dark ? 1.05 : 2.82;
    sun.color.setHex(dark ? 0xff9552 : 0xffe2b5);
    ambient.intensity = dark ? 0.78 : 1.48;
    ambient.color.setHex(dark ? 0x91a6ff : 0xd4ebff);
    scene.fog.color.setHex(dark ? 0xc08b84 : 0xbad9fe);
  }
  function render(pos, dt) {
    time.value += dt;
    if (!pos) {
      sky.position.copy(preview.position);
      renderer.render(scene, preview);
      return;
    }
    if (camera.fov !== pos.fov) {
      camera.fov = pos.fov;
      camera.updateProjectionMatrix();
    }
    camera.position.set(pos.x, pos.y, pos.z);
    camera.rotation.set(pos.pitch, -pos.yaw, 0, 'YXZ');
    sky.position.copy(camera.position);
    renderer.render(scene, camera);
  }
  return {
    load,
    preview,
    showTrees,
    lighting,
    render,
    reduce() {
      if (quality > 0.68) {
        quality *= 0.81;
        resize();
      }
    },
  };
}
