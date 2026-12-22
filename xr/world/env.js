// Sky, sun, fog, image-based lighting, stars and fireflies — driven by a time of day.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { heightAt, riverX } from './terrain.js';

export class Environment {
  constructor(renderer, scene) {
    this.renderer = renderer; this.scene = scene;
    this.hour = 14.2; this.target = 14.2; this.lastEnvHour = -99;
    this.sunDir = new THREE.Vector3();

    this.sky = new Sky(); this.sky.scale.setScalar(1800);
    const u = this.sky.material.uniforms;
    // keep the sky finite in half-float buffers (post-processing): clamp and drop NaNs
    this.sky.material.fragmentShader = this.sky.material.fragmentShader.replace(/gl_FragColor = vec4\( retColor, 1\.0 \);/, 'vec3 sc = clamp(retColor * uSkyGain, 0.0, 24.0); if (sc.r != sc.r || sc.g != sc.g || sc.b != sc.b) sc = vec3(0.6, 0.7, 0.8); gl_FragColor = vec4(sc, 1.0);');
    this.sky.material.fragmentShader = 'uniform float uSkyGain;\n' + this.sky.material.fragmentShader;
    this.sky.material.uniforms.uSkyGain = { value: 1 };
    this.sky.material.needsUpdate = true;
    u.turbidity.value = 1.9; u.rayleigh.value = 1.05; u.mieCoefficient.value = 0.0022; u.mieDirectionalG.value = 0.84;
    scene.add(this.sky);

    this.skyScene = new THREE.Scene();
    this.skyForEnv = new Sky(); this.skyForEnv.scale.setScalar(1000); this.skyForEnv.material = this.sky.material;
    this.skyScene.add(this.skyForEnv);
    this.nightBox = new THREE.Mesh(new THREE.SphereGeometry(500, 16, 8), new THREE.MeshBasicMaterial({ color: 0x0b1424, side: THREE.BackSide, transparent: true, opacity: 0 }));
    this.skyScene.add(this.nightBox);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envRT = null;

    this.sun = new THREE.DirectionalLight(0xfff1dc, 3);
    this.sun.castShadow = true;
    const s = this.sun.shadow; s.mapSize.set(2048, 2048); s.bias = -0.0004; s.normalBias = 0.04;
    const c = s.camera; c.left = -46; c.right = 46; c.top = 46; c.bottom = -46; c.near = 1; c.far = 260;
    scene.add(this.sun, this.sun.target);

    this.hemi = new THREE.HemisphereLight(0xcfe3ff, 0x5a4a32, 0.55);
    scene.add(this.hemi);
    this.moon = new THREE.DirectionalLight(0x8fa8ff, 0);
    this.moon.position.set(-60, 90, 40); scene.add(this.moon);

    scene.fog = new THREE.FogExp2(0xcfd6d0, 0.0068);

    // stars
    const sg = new THREE.BufferGeometry(); const sp = [];
    for (let i = 0; i < 1600; i++) {
      const th = Math.random() * Math.PI * 2, ph = Math.acos(Math.random() * 0.94);
      const r = 900; sp.push(r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph), r * Math.sin(ph) * Math.sin(th));
    }
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    scene.add(this.stars);

    this.fireflies = this.makeFireflies();
    scene.add(this.fireflies);
    this.clouds = makeClouds(); scene.add(this.clouds);
    this.birds = makeBirds(); scene.add(this.birds);
  }

  makeFireflies() {
    const N = 420, pos = [], seed = [];
    const add = (x, z, spread, n) => { for (let i = 0; i < n; i++) {
      const px = x + (Math.random() - 0.5) * spread, pz = z + (Math.random() - 0.5) * spread;
      pos.push(px, heightAt(px, pz) + 0.6 + Math.random() * 2.6, pz); seed.push(Math.random() * 100);
    } };
    add(0, -40, 60, 140); add(0, 25, 40, 60);
    for (let z = -100; z < 100; z += 10) add(riverX(z) - 14, z, 10, 8);
    add(-55, 0, 60, 60);
    while (pos.length / 3 > N) { pos.length -= 3; seed.length -= 1; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('home', new THREE.Float32BufferAttribute(pos.slice(), 3));
    g.setAttribute('seed', new THREE.Float32BufferAttribute(seed, 1));
    g.setAttribute('target', new THREE.Float32BufferAttribute(pos.slice(), 3));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 }, uForm: { value: 0 }, uScale: { value: 300 } },
      vertexShader: `
        attribute vec3 home; attribute vec3 target; attribute float seed;
        uniform float uTime, uForm, uScale; varying float vBlink;
        void main(){
          vec3 wander = home + vec3(sin(uTime*0.4+seed)*1.2, sin(uTime*0.7+seed*1.7)*0.5, cos(uTime*0.35+seed*0.6)*1.2);
          vec3 p = mix(wander, target + vec3(sin(uTime*2.0+seed)*0.08), uForm);
          vec4 mv = modelViewMatrix * vec4(p,1.0);
          vBlink = mix(0.35 + 0.65*pow(max(0.0, sin(uTime*1.7 + seed*3.1)), 6.0), 1.0, uForm);
          gl_PointSize = uScale * (0.06 + 0.05*uForm) / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform float uAlpha; varying float vBlink;
        void main(){ float d = length(gl_PointCoord-0.5); float a = smoothstep(0.5, 0.0, d);
          gl_FragColor = vec4(vec3(1.0,0.86,0.45)*a, a*vBlink*uAlpha); }`,
    });
    const p = new THREE.Points(g, m); p.frustumCulled = false; return p;
  }

  setHour(h, immediate = false) { this.target = h; if (immediate) this.hour = h; }

  update(dt, focus, t) {
    // ease toward target time
    if (Math.abs(this.target - this.hour) > 0.001) this.hour += (this.target - this.hour) * Math.min(1, dt * 0.25);
    const h = this.hour;
    const elev = THREE.MathUtils.degToRad(Math.sin(((h - 6) / 12) * Math.PI) * 72 - 2);
    const az = THREE.MathUtils.degToRad(90 + (h - 6) / 12 * 180);   // east → west
    this.sunDir.setFromSphericalCoords(1, Math.PI / 2 - elev, az);
    this.sky.material.uniforms.sunPosition.value.copy(this.sunDir);

    const day = THREE.MathUtils.smoothstep(this.sunDir.y, -0.08, 0.25);
    const golden = 1 - THREE.MathUtils.smoothstep(this.sunDir.y, 0.05, 0.45);
    this.night = 1 - THREE.MathUtils.smoothstep(this.sunDir.y, -0.16, 0.02);

    const st = this.storm || 0;   // khamaseen: 0 clear … 1 thick sand
    this.sun.intensity = 4.2 * day * (1 - 0.65 * st);
    this.sun.color.setRGB(1, 0.93 - 0.22 * golden, 0.84 - 0.42 * golden);
    this.sun.position.copy(focus).addScaledVector(this.sunDir, 110);
    this.sun.target.position.copy(focus);
    this.sun.castShadow = day > 0.05;

    this.hemi.intensity = 0.18 + 0.5 * day + (0.42 + 0.22 * (this.moonBoost || 0)) * this.night;
    this.hemi.color.setRGB(0.75 + 0.1 * golden, 0.82, 0.95 - 0.15 * golden).lerp(new THREE.Color(0x30406a), this.night);
    this.hemi.groundColor.setRGB(0.34, 0.28, 0.2).lerp(new THREE.Color(0x111522), this.night);
    this.moon.intensity = (1.1 + 1.3 * (this.moonBoost || 0)) * this.night;   // a full summer moon on story nights
    this.moon.color?.setRGB(0.78, 0.86, 1.0);

    const fogDay = new THREE.Color(0.6, 0.72, 0.86).lerp(new THREE.Color(0.84, 0.72, 0.58), golden * 0.7);
    this.scene.fog.color.copy(fogDay).lerp(new THREE.Color(0x0a1220), this.night);
    this.scene.fog.color.lerp(new THREE.Color(0.62, 0.45, 0.29).lerp(new THREE.Color(0.075, 0.055, 0.04), this.night), st * 0.85);
    this.scene.fog.density = 0.0026 + 0.0016 * golden + 0.007 * this.night + st * 0.021;
    this.hemi.color.lerp(new THREE.Color(0.95, 0.72, 0.5), st * 0.35 * (1 - this.night));
    this.renderer.toneMappingExposure = 0.64 - 0.04 * golden + 0.5 * this.night;

    this.sky.material.uniforms.uSkyGain.value = (0.5 + 0.5 * golden) * (1 - 0.55 * st);   // deep summer blue by day, full colour at sunset
    this.stars.material.opacity = this.night * (1 - st);
    this.nightBox.material.opacity = this.night * 0.92;
    this.sky.visible = this.night < 0.98;

    const fm = this.fireflies.material.uniforms;
    fm.uTime.value = t; fm.uAlpha.value = Math.max(this.fireflyBoost || 0, THREE.MathUtils.smoothstep(this.night, 0.15, 0.8));
    this.fireflies.visible = fm.uAlpha.value > 0.01;

    const cu = this.clouds.material.uniforms; cu.uTime.value = t; cu.uCover.value = 0.74 - 0.34 * st; cu.uSun.value.copy(this.sunDir); cu.uSunCol.value.copy(this.sun.color).lerp(new THREE.Color(1, 0.62, 0.38), golden * 0.6); cu.uNight.value = this.night;
    this.clouds.position.copy(focus); this.clouds.position.y = 0;
    this.birds.userData.update(t); this.birds.visible = this.night < 0.8 && st < 0.4;
    // PMREM renders many offscreen passes; never regenerate it during immersive play.
    if (!this.envRT || (!this.xrLite && !this.renderer.xr.isPresenting && Math.abs(this.hour - this.lastEnvHour) > 0.12)) this.refreshEnv();
  }

  refreshEnv() {
    this.lastEnvHour = this.hour;
    const gU = this.sky.material.uniforms.uSkyGain, g0 = gU.value; gU.value = 1;   // light the world with the full sky
    const rt = this.pmrem.fromScene(this.skyScene, 0, 1, 1200);
    gU.value = g0;
    if (this.envRT) this.envRT.dispose();
    this.envRT = rt; this.scene.environment = rt.texture;
  }
}

// ------------------------------------------------------------------ clouds
export function makeClouds() {
  const g = new THREE.SphereGeometry(1500, 48, 16, 0, Math.PI * 2, 0, Math.PI * 0.5);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.BackSide, fog: false,
    uniforms: { uTime: { value: 0 }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(1, 1, 1) }, uNight: { value: 0 }, uCover: { value: 0.74 } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      varying vec3 vDir; uniform float uTime, uNight, uCover; uniform vec3 uSun, uSunCol;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<6;i++){ s+=a*n(p); p=p*2.03+vec2(1.7,9.2); a*=0.5; } return s; }
      void main(){
        if (vDir.y < 0.02) discard;
        vec2 uv = vDir.xz / (vDir.y + 0.18) * 1.6;
        vec2 wind = vec2(uTime*0.024, uTime*0.009);   // a light breeze carries the clouds across
        float d = fbm(uv + wind);
        float d2 = fbm(uv * 2.3 - wind * 1.7 + 4.0);
        float c = smoothstep(uCover, uCover + 0.28, d * 0.75 + d2 * 0.35);
        // light: brighter toward the sun, darker bellies
        float sunAmt = pow(max(dot(normalize(vDir), normalize(uSun)), 0.0), 6.0);
        float thick = smoothstep(uCover, uCover + 0.5, d);
        vec3 lit = mix(vec3(0.92, 0.94, 0.97), uSunCol, 0.5) * (0.82 + sunAmt * 0.45);
        vec3 shade = mix(vec3(0.5, 0.54, 0.62), uSunCol * 0.55, 0.3);
        vec3 col = mix(lit, shade, thick * 0.65);
        col = mix(col, vec3(0.06, 0.08, 0.12), uNight);
        float fade = smoothstep(0.02, 0.22, vDir.y);
        gl_FragColor = vec4(col, c * fade * 0.85);
      }`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.renderOrder = -1; mesh.frustumCulled = false; mesh.name = 'clouds';
  return mesh;
}

// ------------------------------------------------------------------ birds
export function makeBirds() {
  // a simple bird silhouette: body + two wings, flapping in the vertex shader
  const v = [0, 0, 0.18, 0.03, 0, -0.16, -0.03, 0, -0.16, // body
    0.02, 0, 0.06, 0.42, 0.03, -0.02, 0.02, 0, -0.08,       // right wing
    -0.02, 0, 0.06, -0.02, 0, -0.08, -0.42, 0.03, -0.02];   // left wing
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals();
  const groups = [];
  const mk = (n, color, size) => {
    const mat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, fog: true });
    const u = { value: 0 };
    mat.onBeforeCompile = (sh) => { sh.uniforms.uT = u; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace('#include <begin_vertex>', `#include <begin_vertex>
      float ph = instanceMatrix[3][0] * 1.3 + instanceMatrix[3][2] * 0.7;
      float flap = sin(uT * 11.0 + ph);
      transformed.y += abs(position.x) * flap * 0.9;`); };
    const im = new THREE.InstancedMesh(g, mat, n); im.frustumCulled = false;
    im.userData = { u, size, seeds: Array.from({ length: n }, () => [Math.random() * 6.28, Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random()]) };
    groups.push(im); return im;
  };
  const flocks = [
    { im: mk(16, 0x2b2622, 1.1), c: [-60, 34, -20], r: [70, 40], sp: 0.05, spread: 9 },
    { im: mk(12, 0x2b2622, 1.0), c: [20, 40, -70], r: [60, 50], sp: -0.04, spread: 8 },
    { im: mk(9, 0xf4f1ea, 1.0), c: [62, 9, 0], r: [8, 90], sp: 0.035, spread: 5, river: true },   // egrets along the Nile
    { im: mk(10, 0x3a332c, 0.9), c: [0, 26, 40], r: [45, 30], sp: 0.06, spread: 6 },
  ];
  const group = new THREE.Group(); group.name = 'birds';
  flocks.forEach((f) => group.add(f.im));
  const M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3();
  group.userData.update = (t) => {
    for (const f of flocks) {
      const im = f.im; im.userData.u.value = t;
      const a = t * f.sp;
      const cx = f.c[0] + Math.cos(a) * f.r[0], cz = f.c[2] + Math.sin(a * (f.river ? 1 : 1.3)) * f.r[1];
      const dx = -Math.sin(a) * f.r[0] * f.sp, dz = Math.cos(a * (f.river ? 1 : 1.3)) * f.r[1] * f.sp * (f.river ? 1 : 1.3);
      const yaw = Math.atan2(dx, dz);
      im.userData.seeds.forEach((s, i) => {
        const ox = Math.sin(t * 0.3 + s[0]) * f.spread * s[1], oz = Math.cos(t * 0.27 + s[0]) * f.spread * s[2];
        P.set(cx + ox, f.c[1] + Math.sin(t * 0.5 + s[0]) * 2 + s[3] * 4, cz + oz);
        E.set(Math.sin(t + s[0]) * 0.1, yaw, Math.sin(t * 0.7 + s[0]) * 0.25); Q.setFromEuler(E);
        S.setScalar(im.userData.size * (0.85 + s[3] * 0.3));
        M.compose(P, Q, S); im.setMatrixAt(i, M);
      });
      im.instanceMatrix.needsUpdate = true;
    }
  };
  return group;
}
