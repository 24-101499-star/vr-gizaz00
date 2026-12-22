// Terrain: one shared height function used by the ground, water, animals and the player.
import * as THREE from 'three';

export const HALF = 140;           // world spans -140..140 m
export const WATER_Y = -0.35;

// ---------------------------------------------------------------- noise
function hash(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, z, oct = 4) {
  let f = 0, a = 0.5, s = 1;
  for (let i = 0; i < oct; i++) { f += a * vnoise(x * s, z * s); s *= 2.03; a *= 0.5; }
  return f;
}
export const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

// ---------------------------------------------------------------- layout
export function riverX(z) { return 64 + 8 * Math.sin(z * 0.024) + 4 * Math.sin(z * 0.063 + 1.3); }

export const PATHS = [
  // grand avenue (old carriage road), gate → north
  [[0, 66], [0, 40], [0, 10], [0, -40], [0, -78], [0, -100]],
  // savannah loop
  [[-6, 18], [-24, 10], [-38, -4], [-56, -14], [-76, -6], [-80, 14], [-60, 26], [-36, 22], [-24, 10]],
  // to the Nile bank, then along the west bank (follows the river)
  [[6, 18], [24, 16], [38, 10], ...[-6, -30, -56, -80].map((z) => [riverX(z) - 19, z])],
  // elephant yard & rhino paddock spurs
  [[0, -78], [12, -86], [20, -92]],
  [[0, -78], [-12, -86], [-20, -92]],
];
export const PLAZA = { x: 0, z: 30, r: 15 };
export const KOPJE = { x: -56, z: -30 };
export const BRIDGE_Z = -12;
export const LAKE = { x: 30, z: 40, r: 11 };

function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az; const L = dx * dx + dz * dz;
  let t = L ? ((px - ax) * dx + (pz - az) * dz) / L : 0; t = Math.max(0, Math.min(1, t));
  const cx = ax + t * dx - px, cz = az + t * dz - pz; return Math.sqrt(cx * cx + cz * cz);
}
export function pathDist(x, z) {
  let d = 1e9;
  for (const p of PATHS) for (let i = 0; i < p.length - 1; i++) d = Math.min(d, segDist(x, z, p[i][0], p[i][1], p[i + 1][0], p[i + 1][1]));
  return d;
}
export function pathMask(x, z) {
  const d = pathDist(x, z);
  const w = (Math.abs(x) < 3 && z < 66 && z > -100) ? 3.2 : 1.7;   // the avenue is wider
  const plaza = 1 - smooth(PLAZA.r - 2, PLAZA.r + 1, Math.hypot(x - PLAZA.x, z - PLAZA.z));
  return Math.max(1 - smooth(w, w + 1.2, d), plaza);
}

// ---------------------------------------------------------------- height
function riverBed(x, z) {
  const sd = x - riverX(z);                       // negative = west bank
  const a = Math.abs(sd);
  if (sd < 0) { // west: wide shallow shelf for the flamingos
    if (a < 5) return -2.5;
    if (a < 8) return lerp(-2.5, -0.62, smooth(5, 8, a));
    if (a < 13) return lerp(-0.62, -0.5, (a - 8) / 5);
    return lerp(-0.5, 0.25, smooth(13, 17, a));
  }
  if (a < 5) return -2.5;
  return lerp(-2.5, 0.6, smooth(5, 11, a));
}

export function heightAt(x, z) {
  let h = (fbm(x * 0.011 + 3.1, z * 0.011 - 1.7) - 0.5) * 2.4 + 0.7;
  h += (fbm(x * 0.05, z * 0.05, 2) - 0.5) * 0.35;
  // gentle rolling plain in the west
  h += smooth(-20, -60, x) * Math.sin(x * 0.05) * Math.cos(z * 0.04) * 0.8;
  // kopje mound
  const kd = Math.hypot(x - KOPJE.x, z - KOPJE.z);
  h += (1 - smooth(0, 11, kd)) * 2.2;
  // outer berm closes the world
  const edge = Math.max(Math.abs(x), Math.abs(z));
  h += smooth(112, 138, edge) * 9;
  // flatten paths and plaza
  const pm = pathMask(x, z);
  h = lerp(h, h * 0.35, pm);
  const pd = Math.hypot(x - PLAZA.x, z - PLAZA.z);
  h = lerp(h, 0, 1 - smooth(PLAZA.r, PLAZA.r + 10, pd));
  // the fish lake
  const ld = Math.hypot(x - LAKE.x, z - LAKE.z);
  if (ld < LAKE.r + 7) {
    const k = Math.min(1, ld / LAKE.r);
    const bed = WATER_Y - 0.15 - 1.5 * (1 - k * k);
    h = lerp(bed, h, smooth(LAKE.r - 1.5, LAKE.r + 6, ld));
  }
  // river
  const sd = Math.abs(x - riverX(z));
  if (sd < 20) h = lerp(riverBed(x, z), h, smooth(15, 20, sd));
  return h;
}

export function normalAt(x, z, out = new THREE.Vector3()) {
  const e = 0.6;
  out.set(heightAt(x - e, z) - heightAt(x + e, z), 2 * e, heightAt(x, z - e) - heightAt(x, z + e));
  return out.normalize();
}

// zone weights: dry savannah grass / lush grass / path dirt / wet mud
export function zoneWeights(x, z, h = heightAt(x, z)) {
  const p = pathMask(x, z);
  const dry = smooth(-8, -34, x) * (1 - p);
  const sd = Math.abs(x - riverX(z));
  const nearLake = Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 6;
  let mud = smooth(WATER_Y + 0.55, WATER_Y - 0.05, h) * (sd < 20 || nearLake ? 1 : 0);
  const lush = Math.max(0, 1 - dry - p - mud);
  mud *= (1 - p);
  return [dry, lush, p, mud];
}

// ---------------------------------------------------------------- ground mesh
export function buildTerrain(tex) {
  const SIZE = HALF * 2, SEG = 280;
  const g = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position, uv = g.attributes.uv;
  const splat = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = heightAt(x, z);
    pos.setY(i, h);
    uv.setXY(i, x * 0.22, z * 0.22);
    const w = zoneWeights(x, z, h);
    splat.set(w, i * 4);
  }
  g.setAttribute('splat', new THREE.BufferAttribute(splat, 4));
  g.computeVertexNormals();

  const m = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.96, metalness: 0,
    normalMap: tex.dirtN, normalScale: new THREE.Vector2(0.9, 0.9),
  });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tGrass = { value: tex.grass };
    sh.uniforms.tDirt = { value: tex.dirt };
    sh.uniforms.tForest = { value: tex.forest }; sh.uniforms.tForestR = { value: tex.forestR };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 splat; varying vec4 vSplat; varying vec2 vXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSplat = splat; vXZ = position.xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D tGrass; uniform sampler2D tDirt; uniform sampler2D tForest; uniform sampler2D tForestR; varying vec4 vSplat; varying vec2 vXZ;')
      .replace('#include <map_fragment>', `
        vec2 wuv = vXZ;
        float macro = texture2D(tDirt, wuv * 0.011).r;
        float macro2 = texture2D(tGrass, wuv * 0.017 + 0.3).g;
        vec3 g1 = texture2D(tGrass, wuv * 0.21).rgb;
        vec3 g2 = texture2D(tGrass, wuv * 0.083 + 0.5).rgb;
        vec3 grass = mix(g1, g2, 0.45);
        vec3 dryDirt = texture2D(tDirt, wuv * 0.13 + 0.21).rgb;
        vec3 cDry = mix(dryDirt * vec3(1.9, 1.55, 1.05), grass * vec3(1.9, 1.5, 0.55), 0.45) * (0.9 + 0.3 * macro2);
        // real forest floor (Poly Haven forrest_ground_01): leaf litter, twigs and moss under the trees
        vec3 fg = texture2D(tForest, wuv * 0.16).rgb, fg2 = texture2D(tForest, wuv * 0.047 + 0.37).rgb;
        vec3 cLush = mix(grass * vec3(0.92, 1.06, 0.72), mix(fg, fg2, 0.35) * vec3(1.05, 1.02, 0.86), 0.62);
        vec3 dirt = texture2D(tDirt, wuv * 0.18).rgb;
        vec3 cPath = dirt * vec3(1.55, 1.36, 1.1);
        vec3 cMud = dirt * vec3(0.42, 0.38, 0.33);
        vec4 w = max(vSplat, 0.0);
        // break up hard borders with noise
        float n = macro * 0.6;
        w.r *= 0.7 + n; w.g *= 0.7 + (0.6 - n);
        float ws = w.r + w.g + w.b + w.a + 1e-4;
        vec3 col = (cDry * w.r + cLush * w.g + cPath * w.b + cMud * w.a) / ws;
        col *= 0.78 + 0.44 * macro;
        diffuseColor.rgb *= col;
      `)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.32, clamp(vSplat.a, 0.0, 1.0)); roughnessFactor *= mix(1.0, 0.78 + 0.25 * texture2D(tForestR, vXZ * 0.16).r, clamp(vSplat.g, 0.0, 1.0));');
  };
  const mesh = new THREE.Mesh(g, m);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  return mesh;
}

// ---------------------------------------------------------------- water ribbon
export function buildWater(tex, envMap) {
  const zs = [], N = 170;
  for (let i = 0; i <= N; i++) zs.push(-HALF + (i / N) * HALF * 2);
  const W0 = -17, W1 = 12, M = 16;
  const verts = [], depth = [], uvs = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const z = zs[i], cx = riverX(z);
    for (let j = 0; j <= M; j++) {
      const sx = W0 + (W1 - W0) * (j / M); const x = cx + sx;
      verts.push(x, WATER_Y, z); uvs.push(x * 0.05, z * 0.05);
      depth.push(Math.max(0, WATER_Y - heightAt(x, z)));
    }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
    const a = i * (M + 1) + j, b = a + 1, c = a + M + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('depth', new THREE.Float32BufferAttribute(depth, 1));
  g.setIndex(idx); g.computeVertexNormals();

  tex.waterN.wrapS = tex.waterN.wrapT = THREE.RepeatWrapping;
  const m = new THREE.MeshStandardMaterial({
    color: 0x2e4a3c, roughness: 0.14, metalness: 0.0, transparent: true,
    normalMap: tex.waterN, normalScale: new THREE.Vector2(0.25, 0.25), envMapIntensity: 0.4,
  });
  const uni = { uTime: { value: 0 } };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uni.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float depth; varying float vDepth; varying vec2 vW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDepth = depth; vW = position.xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; varying float vDepth; varying vec2 vW;')
      .replace('#include <normal_fragment_maps>', `
        vec3 n1 = texture2D(normalMap, vW * 0.045 + vec2(uTime * 0.011, uTime * 0.017)).xyz * 2.0 - 1.0;
        vec3 n2 = texture2D(normalMap, vW * 0.11 - vec2(uTime * 0.019, -uTime * 0.008)).xyz * 2.0 - 1.0;
        vec3 mapN = normalize(vec3((n1.xy + n2.xy) * normalScale, 1.0));
        vec3 wn = normalize(vec3(mapN.x, mapN.z, mapN.y));
        normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
      `)
      .replace('#include <map_fragment>', `
        float dk = clamp(vDepth / 2.4, 0.0, 1.0);
        diffuseColor.rgb = mix(vec3(0.30, 0.30, 0.18), vec3(0.05, 0.12, 0.08), sqrt(dk));
        diffuseColor.a = mix(0.62, 0.95, smoothstep(0.0, 0.8, vDepth));
      `);
  };
  const mesh = new THREE.Mesh(g, m);
  mesh.renderOrder = 2;
  mesh.name = 'water';
  // the lake shares the same water material
  const lg = new THREE.RingGeometry(0.01, LAKE.r + 3, 64, 10); lg.rotateX(-Math.PI / 2); lg.translate(LAKE.x, WATER_Y, LAKE.z);
  const lp = lg.attributes.position, ld = new Float32Array(lp.count), luv = lg.attributes.uv;
  for (let i = 0; i < lp.count; i++) { ld[i] = Math.max(0, WATER_Y - heightAt(lp.getX(i), lp.getZ(i))); luv.setXY(i, lp.getX(i) * 0.05, lp.getZ(i) * 0.05); }
  lg.setAttribute('depth', new THREE.BufferAttribute(ld, 1));
  const lake = new THREE.Mesh(lg, m); lake.renderOrder = 2; lake.name = 'lake'; mesh.add(lake);
  mesh.userData.uni = uni;
  return mesh;
}
