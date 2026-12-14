import * as T from './vendor/engine.js';

const coarse = matchMedia('(pointer:coarse)').matches;
const root = './Native/Content/Scenes/';
function random(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
function paint(n, draw, color = true) {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  draw(c.getContext('2d'), n);
  const tex = new T.CanvasTexture(c);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  if (color) tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
function surface(type) {
  const r = random(997);
  return paint(512, (ctx, n) => {
    ctx.fillStyle = '#f9f9f9';
    ctx.fillRect(0, 0, n, n);
    for (let s = 64; s >= 1; s /= 2) {
      for (let i = 0; i < (512 * 512) / s / s; i++) {
        ctx.fillStyle = 'rgba(2,14,18,' + r() * (s === 1 ? 0.14 : 0.036) + ')';
        ctx.fillRect(r() * n, r() * n, s, s);
      }
    }
    if (type === 'grass') {
      for (let i = 0; i < 24000; i++) {
        ctx.strokeStyle = r() < 0.6 ? '#44581566' : '#f3eaa590';
        const x = r() * n,
          y = r() * n;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + r() * 7 - 3, y - r() * 8);
        ctx.stroke();
      }
    } else {
      const w = type === 'brick' ? 48 : 128,
        h = type === 'brick' ? 20 : 64;
      for (let y = 0; y < n; y += h)
        for (let x = -w; x < n; x += w) {
          const px = x + (((y / h) % 2) * w) / 2;
          ctx.strokeStyle = type === 'brick' ? '#ffead983' : '#483a3780';
          ctx.fillStyle = 'rgba(30,40,48,' + r() * 0.075 + ')';
          ctx.fillRect(px, y, w, h);
          ctx.strokeRect(px, y, w, h);
          ctx.fillStyle = '#ffffff80';
          ctx.fillRect(px, y + 1, w, 1.3);
        }
    }
  });
}

// Inset curtain walls catch a band of reflected sky, even away from the water.
function finish(mesh, tiles, night) {
  const m = mesh.material,
    name = m.name,
    p = mesh.geometry.attributes.position,
    n = mesh.geometry.attributes.normal;
  mesh.castShadow = !mesh.name.startsWith('Ground_');
  mesh.receiveShadow = true;
  const glass = /^(Glass|DarkPane|SkyGlass)$/.test(name);
  const kind = /^(Grass|Turf|TurfDark)$/.test(name)
    ? 'grass'
    : /^(Paving|Tile|Walk|Concrete|Limestone|Biscuit|Ash|Pearl)$/.test(name)
      ? 'stone'
      : /^(Brick|Fired|Umber)$/.test(name)
        ? 'brick'
        : null;
  if (kind) {
    const uv = [],
      scale = kind === 'brick' ? 3 : kind === 'stone' ? 5 : 4;
    for (let i = 0; i < p.count; i++) {
      const flat = Math.abs(n.getY(i)) > 0.6;
      uv.push(
        (Math.abs(n.getX(i)) > 0.6 ? p.getZ(i) : p.getX(i)) / scale,
        (flat ? p.getZ(i) : p.getY(i)) / scale,
      );
    }
    mesh.geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    m.map = tiles[kind];
    m.bumpMap = tiles[kind];
    m.bumpScale = 0.065;
  }
  if (glass) {
    m.roughness = 0.22;
    m.onBeforeCompile = (shader) => {
      shader.uniforms.dusk = night;
      shader.fragmentShader =
        'uniform float dusk;\n' +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
      vec3 refl=reflect(-normalize(vViewPosition),normal);
      float sky=smoothstep(-.09,.34,(vec4(refl,0.)*viewMatrix).y);
      vec3 wp=cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz;
      vec2 room=floor(vec2((wp.x+wp.z)*.38,wp.y*.29));
      float lit=fract(sin(dot(room,vec2(64.65,43.2)))*3963.18);
      outgoingLight=outgoingLight*.56+mix(vec3(.017,.064,.074),vec3(.14,.31,.44),sky)*(.6+lit*.35)*(1.-dusk*.88);
      outgoingLight+=vec3(1.,.54,.16)*smoothstep(.54,.7,lit)*dusk;
      #include <opaque_fragment>`,
        );
    };
  }
  if (name === 'Glow') {
    m.emissive.setHex(0xffca78);
    m.emissiveIntensity = 1.15;
  }
}

function foliage(list) {
  const r = random(1968);
  const leaf = paint(192, (ctx, n) => {
    for (let i = 0; i < 325; i++) {
      const a = r() * Math.PI * 2,
        d = Math.sqrt(r()) * 83;
      const k = 147 + Math.round(r() * 120);
      ctx.fillStyle = 'rgb(' + k + ',' + k + ',' + k + ')';
      ctx.beginPath();
      ctx.ellipse(
        n / 2 + d * Math.cos(a),
        n / 2 + d * Math.sin(a),
        4 + r() * 8,
        2 + r() * 3,
        a + r() * 2,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  });
  const mat = new T.MeshLambertMaterial({ map: leaf, alphaTest: 0.47, side: T.DoubleSide });
  const count = coarse ? 87 : 145;
  const crowns = new T.InstancedMesh(new T.PlaneGeometry(1, 1), mat, count * list.length);
  const pivot = new T.Object3D();
  let i = 0;
  for (const [x, z, h, pink] of list) {
    for (let j = 0; j < count; j++) {
      const a = r() * 6.283,
        b = r() * 2 - 1,
        radius = h * (0.29 + r() * 0.16) * Math.sqrt(1 - b * b);
      const dx = Math.cos(a) * radius,
        dz = Math.sin(a) * radius,
        y = h * (0.69 + b * 0.354);
      pivot.position.set(x + dx, y, z + dz);
      pivot.lookAt(x + dx * 2, y + b * h * 0.4, z + dz * 2);
      pivot.rotateZ(a);
      pivot.rotateX((r() - 0.5) * 1.25);
      pivot.scale.setScalar(h * (0.23 + r() * 0.17));
      pivot.updateMatrix();
      crowns.setMatrixAt(i, pivot.matrix);
      const color = new T.Color().setHSL(
        pink ? 0.957 + r() * 0.035 : 0.211 + r() * 0.082,
        pink ? 0.78 : 0.47 + r() * 0.29,
        (pink ? 0.74 : 0.33) + b * 0.12 + r() * 0.14,
        T.SRGBColorSpace,
      );
      crowns.setColorAt(i++, color);
    }
  }
  crowns.receiveShadow = true;
  crowns.castShadow = true;
  return crowns;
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

function ripples() {
  const r = random(67);
  const data = new Uint8Array(256 * 256 * 4);
  for (let i = 0; i < 65536; i++) {
    data[i * 4] = 112 + Math.floor(32 * r());
    data[i * 4 + 1] = 108 + Math.floor(40 * r());
    data[i * 4 + 2] = 254;
    data[i * 4 + 3] = 255;
  }
  const t = new T.DataTexture(data, 256, 256, T.RGBAFormat);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.magFilter = T.LinearFilter;
  t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

function petals() {
  const r = random(92),
    xyz = [];
  for (let i = 0; i < 780; i++) xyz.push(r() * 90 - 45, r() * 14, r() * 74 - 37);
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
  const map = paint(32, (c) => {
    c.fillStyle = 'white';
    c.beginPath();
    c.ellipse(16, 16, 8, 15, 0.72, 0, Math.PI * 2);
    c.fill();
  });
  return new T.Points(
    g,
    new T.PointsMaterial({
      color: 0xffd2d6,
      map,
      size: 0.13,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    }),
  );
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
  scene.fog = new T.FogExp2(0xbad9fe, 0.0055);
  sun.position.set(-46, 68, 34);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(coarse ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -68, right: 68, top: 68, bottom: -68, near: 0.1, far: 205 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.00033;
  sun.shadow.normalBias = 0.048;
  scene.add(sky, sun, ambient);
  const mats = { grass: surface('grass'), stone: surface('stone'), brick: surface('brick') };
  const normals = ripples(),
    floating = petals();
  const water = new T.Water(new T.PlaneGeometry(), {
    textureWidth: coarse ? 384 : 768,
    textureHeight: coarse ? 256 : 512,
    waterNormals: normals,
    sunDirection: sun.position.clone().normalize(),
    waterColor: 0x106769,
    distortionScale: 1.65,
    side: T.DoubleSide,
  });
  water.material.uniforms.size.value = 2.1;
  water.material.fragmentShader = water.material.fragmentShader.replace(
    'gl_FragColor = vec4( outgoingLight, alpha );',
    'gl_FragColor = vec4( outgoingLight * vec3(.59,.95,1.03) + vec3(.0,.052,.055), alpha );',
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.148;
  scene.add(floating);
  let current,
    active,
    quality = 1;
  function resize() {
    const w = innerWidth,
      h = innerHeight;
    renderer.setPixelRatio(
      Math.min(devicePixelRatio, coarse ? 1.45 : 1.75, Math.sqrt(2400000 / (w * h))) * quality,
    );
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  resize();
  addEventListener('resize', resize);
  async function load(campus, signal) {
    if (active === campus) return;
    const res = await fetch(root + campus.id + '.glb', { signal });
    if (!res.ok) throw Error('模型加载失败');
    const next = (await new T.GLTFLoader().parseAsync(await res.arrayBuffer(), '')).scene;
    if (signal.aborted) return;
    if (current) {
      scene.remove(current, water);
      current.traverse((o) => {
        if (!o.isMesh) return;
        if (o.isInstancedMesh) {
          o.material.map.dispose();
          o.dispose();
        }
        o.geometry.dispose();
        o.material.dispose();
      });
    }
    active = campus;
    current = next;
    next.traverse((o) => {
      if (!o.isMesh) return;
      finish(o, mats, night);
      if (o.name.startsWith('Grove_') && o.material.name !== 'Bark') {
        // Native trees have solid cores. Leaf clusters provide the canopy on the web.
        o.visible = false;
      }
      if (o.material.name === 'Water') {
        // One reflection pass covers both halves of the lake.
        const p = o.geometry.attributes.position;
        const xyz = [];
        for (let i = 0; i < p.count; i++) xyz.push(p.getX(i), -p.getZ(i), 0);
        water.geometry.dispose();
        water.geometry = new T.BufferGeometry();
        water.geometry.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
        const ix = o.geometry.index.array,
          indices = [];
        for (let i = 0; i < ix.length; i += 3)
          if (o.geometry.attributes.normal.getY(ix[i]) > 0.9) indices.push(ix[i], ix[i + 1], ix[i + 2]);
        water.geometry.setIndex(indices);
        o.visible = false;
        scene.add(water);
      }
    });
    next.add(foliage(campus.trees));
    scene.add(next);
    floating.visible = campus.id === 'east';
    renderer.shadowMap.needsUpdate = true;
  }
  function lighting(dark) {
    night.value = dark ? 1 : 0;
    sun.intensity = dark ? 1.05 : 2.82;
    sun.color.setHex(dark ? 0xff9552 : 0xffe2b5);
    ambient.intensity = dark ? 0.78 : 1.48;
    ambient.color.setHex(dark ? 0x91a6ff : 0xd4ebff);
    scene.fog.color.setHex(dark ? 0xc08b84 : 0xbad9fe);
    water.material.uniforms.sunColor.value.setHex(dark ? 0x694436 : 0xffffff);
  }
  function render(pos, dt) {
    time.value += dt;
    const t = time.value;
    water.material.uniforms.time.value = t;
    if (floating.visible) {
      const p = floating.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        p.setX(i, ((p.getX(i) + 45 + dt * (0.67 + 0.45 * Math.sin(i + t))) % 90) - 45);
        p.setY(i, (p.getY(i) + 14 - dt * (0.55 + 0.22 * Math.cos(i + t))) % 14);
      }
      p.needsUpdate = true;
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
