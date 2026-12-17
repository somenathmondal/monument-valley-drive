import * as THREE from 'three';

export const WORLD_SIZE = 760;
export const HALF_WORLD = WORLD_SIZE * 0.5;
export const VALLEY_RADIUS = 315;

// --- Deterministic Fast 2D Gradient/Value Noise ---
function hash2(ix, iz) {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

export function noise2D(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2D(x, z, octaves = 4) {
  let val = 0;
  let amp = 0.5;
  let freq = 1.0;
  for (let i = 0; i < octaves; i++) {
    val += amp * (noise2D(x * freq, z * freq) * 2 - 1);
    freq *= 2.03;
    amp *= 0.48;
  }
  return val;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// --- Iconic Monument Valley Mesa Formations ---
// Hand-curated scenic ring framing the central dirt driving loop
export const MESAS = [
  // Hero West Mitten Butte (iconic silhouette straight ahead from spawn!)
  { x: -18, z: -145, rx: 38, rz: 30, h: 68, angle: 0.25, spire: { dx: 24, dz: 6, r: 10, h: 52 } },
  // Hero East Mitten Butte
  { x: 96, z: -158, rx: 36, rz: 28, h: 64, angle: -0.3, spire: { dx: -22, dz: 8, r: 9.5, h: 48 } },
  // Merrick Butte (massive cathedral-like plateau)
  { x: 148, z: -48, rx: 46, rz: 34, h: 72, angle: 0.55 },
  // Sentinel Mesa (left flank)
  { x: -145, z: -72, rx: 48, rz: 38, h: 74, angle: -0.4 },
  // Elephant Butte (broad stepped tableland)
  { x: -128, z: 92, rx: 54, rz: 38, h: 62, angle: 0.18 },
  // Three Sisters Spire Cluster
  { x: 42, z: 138, rx: 28, rz: 20, h: 58, angle: -0.5, spire: { dx: 20, dz: -10, r: 8.5, h: 54 } },
  // Totem Pole Outcrop (right foreground landmark)
  { x: 132, z: 104, rx: 30, rz: 24, h: 56, angle: 0.4, spire: { dx: -16, dz: -14, r: 7.5, h: 50 } },
  // Distant Horizon Giants
  { x: -215, z: -200, rx: 72, rz: 54, h: 92, angle: 0.1 },
  { x: 35, z: -255, rx: 86, rz: 48, h: 88, angle: -0.15 },
  { x: 235, z: -185, rx: 68, rz: 52, h: 90, angle: 0.42 },
  { x: 245, z: 28, rx: 64, rz: 56, h: 84, angle: -0.25 },
  { x: -245, z: 22, rx: 62, rz: 54, h: 86, angle: 0.35 },
  { x: -195, z: 225, rx: 75, rz: 52, h: 82, angle: -0.2 },
  { x: 175, z: 225, rx: 70, rz: 50, h: 80, angle: 0.28 },
];

// Scenic closed dirt road spline (oval-organic loop winding through the valley floor)
const ROAD_CENTER_X = 6;
const ROAD_CENTER_Z = -8;

export function getRoadCenterPoint(theta, out = { x: 0, z: 0 }) {
  const rx = 86 + Math.sin(theta * 2) * 14 + Math.cos(theta * 3) * 8;
  const rz = 78 + Math.cos(theta * 2 - 0.5) * 16;
  out.x = ROAD_CENTER_X + Math.cos(theta) * rx;
  out.z = ROAD_CENTER_Z + Math.sin(theta) * rz;
  return out;
}

// Precompute 160 road samples for ultra-fast O(1)-ish distance query
const ROAD_SAMPLES = [];
const NUM_ROAD_SAMPLES = 160;
for (let i = 0; i < NUM_ROAD_SAMPLES; i++) {
  const th = (i / NUM_ROAD_SAMPLES) * Math.PI * 2;
  ROAD_SAMPLES.push(getRoadCenterPoint(th, { x: 0, z: 0 }));
}

export function getRoadDistance(x, z) {
  // Fast coarse check
  const dx0 = x - ROAD_CENTER_X;
  const dz0 = z - ROAD_CENTER_Z;
  const r0 = Math.hypot(dx0, dz0);
  if (r0 < 40 || r0 > 145) return 999;

  // Approximate angle index then check nearby segment window
  let ang = Math.atan2(dz0, dx0);
  if (ang < 0) ang += Math.PI * 2;
  const centerIdx = Math.floor((ang / (Math.PI * 2)) * NUM_ROAD_SAMPLES);

  let minSq = 999999;
  for (let offset = -10; offset <= 10; offset++) {
    const idx = (centerIdx + offset + NUM_ROAD_SAMPLES) % NUM_ROAD_SAMPLES;
    const p = ROAD_SAMPLES[idx];
    const dx = x - p.x;
    const dz = z - p.z;
    const sq = dx * dx + dz * dz;
    if (sq < minSq) minSq = sq;
  }
  return Math.sqrt(minSq);
}

// Returns 0..1 where 1 = dead center of packed dirt track, 0 = desert floor
export function getRoadFactor(x, z) {
  const d = getRoadDistance(x, z);
  return 1 - smoothstep(4.2, 11.0, d);
}

// Stepped Monument Valley mesa profile: broad talus skirt -> sheer fluted cliff -> flat caprock
function evalMesaHeight(x, z, m) {
  const dx = x - m.x;
  const dz = z - m.z;
  const maxR = Math.max(m.rx, m.rz) * 2.15;
  if (Math.abs(dx) > maxR || Math.abs(dz) > maxR) return 0;

  const c = Math.cos(m.angle);
  const s = Math.sin(m.angle);
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;

  // Organic fluted rock outline
  const ang = Math.atan2(lz, lx);
  const flute = 1.0 + 0.11 * Math.sin(ang * 5 + m.x * 0.1) + 0.06 * Math.cos(ang * 9 - m.z * 0.1);
  const nd = Math.hypot(lx / (m.rx * flute), lz / (m.rz * flute));

  let h = 0;
  if (nd < 1.95) {
    // 1) Broad conical talus skirt (nd 1.95 -> 0.92)
    const talus = smoothstep(1.92, 0.88, nd) * (m.h * 0.36);
    // 2) Sheer vertical sandstone cliff wall (nd 0.96 -> 0.68)
    const cliff = smoothstep(0.98, 0.68, nd) * (m.h * 0.64);
    // Subtle flat-top terrace weathering
    const topNoise = nd < 0.72 ? fbm2D(x * 0.04, z * 0.04, 2) * 1.6 : 0;
    // Stepped strata ledges along cliff face
    const raw = talus + cliff;
    const step = Math.floor(raw / 9.5) * 9.5;
    const blend = smoothstep(0.15, 0.85, (raw - step) / 9.5);
    h = step + blend * 9.5 + topNoise;
  }

  // Optional iconic "mitten thumb" spire beside the main butte
  if (m.spire) {
    const sx = x - (m.x + m.spire.dx);
    const sz = z - (m.z + m.spire.dz);
    const sd = Math.hypot(sx, sz) / m.spire.r;
    if (sd < 2.2) {
      const sTalus = smoothstep(2.1, 0.9, sd) * (m.spire.h * 0.32);
      const sCliff = smoothstep(0.95, 0.55, sd) * (m.spire.h * 0.68);
      h = Math.max(h, sTalus + sCliff);
    }
  }

  return h;
}

export function getTerrainHeight(x, z) {
  // Base gently rolling desert floor & sand ripples
  const largeDunes = fbm2D(x * 0.0085, z * 0.0085, 3) * 3.6;
  const midRipples = fbm2D(x * 0.032 + 17.3, z * 0.032 - 9.1, 2) * 0.75;
  const microBumps = noise2D(x * 0.14, z * 0.14) * 0.22;

  const road = getRoadFactor(x, z);
  // Flatten micro-bumps along the packed dirt track while keeping pleasant gentle rolls
  let base = largeDunes * (1 - road * 0.45) + (midRipples + microBumps) * (1 - road * 0.82) - road * 0.18;

  // Add Monument Valley mesas
  let mesaH = 0;
  for (let i = 0; i < MESAS.length; i++) {
    const mh = evalMesaHeight(x, z, MESAS[i]);
    if (mh > mesaH) mesaH = mh;
  }

  // Soft desert rim far away so edges disappear cleanly into horizon haze
  const distFromOrigin = Math.hypot(x, z);
  const rim = smoothstep(VALLEY_RADIUS - 25, HALF_WORLD - 10, distFromOrigin) * 22;

  return base + mesaH + rim;
}

const _nTmp = new THREE.Vector3();
export function getTerrainNormal(x, z, out = _nTmp) {
  const eps = 0.65;
  const hL = getTerrainHeight(x - eps, z);
  const hR = getTerrainHeight(x + eps, z);
  const hD = getTerrainHeight(x, z - eps);
  const hU = getTerrainHeight(x, z + eps);
  return out.set(hL - hR, 2 * eps, hD - hU).normalize();
}

// Create the Monument Valley desert terrain mesh with triplanar sedimentary strata shader
export function createTerrainMesh() {
  const segs = 256;
  const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const count = pos.count;
  const roadAttr = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getTerrainHeight(x, z);
    pos.setY(i, y);
    roadAttr[i] = getRoadFactor(x, z);
  }

  geo.setAttribute('aRoad', new THREE.BufferAttribute(roadAttr, 1));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.94,
    metalness: 0.0,
  });

  // Inject crisp Monument Valley sandstone strata, slope scree, desert sand & packed dirt road shader
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aRoad;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying float vRoad;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 wp = modelMatrix * vec4(transformed, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
        vRoad = aRoad;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying float vRoad;

        float mvHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float mvNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mvHash(i), mvHash(i + vec2(1.0, 0.0)), f.x),
            mix(mvHash(i + vec2(0.0, 1.0)), mvHash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float slope = 1.0 - clamp(vWorldNormal.y, 0.0, 1.0);
        float nMacro = mvNoise(vWorldPos.xz * 0.025);
        float nMid = mvNoise(vWorldPos.xz * 0.14);
        float nFine = mvNoise(vWorldPos.xz * 0.65);

        // Organic multi-frequency Navajo sandstone geological strata
        float strataWarp = nMacro * 3.8 + nMid * 1.1;
        float s1 = sin((vWorldPos.y * 0.16 + strataWarp) * 3.14159) * 0.5 + 0.5;
        float s2 = sin((vWorldPos.y * 0.43 + strataWarp * 1.6) * 3.14159) * 0.5 + 0.5;
        float s3 = mvNoise(vec2(vWorldPos.x * 0.06, vWorldPos.y * 0.55));
        float strataSharp = clamp(s1 * 0.52 + s2 * 0.28 + s3 * 0.20, 0.0, 1.0);
        strataSharp = smoothstep(0.18, 0.86, strataSharp);

        // Desert palette: warm golden-red sand, rich rust cliffs, subtle sandstone strata
        vec3 sandLight = vec3(0.79, 0.48, 0.30);
        vec3 sandWarm  = vec3(0.68, 0.37, 0.22);
        vec3 talusCol  = vec3(0.61, 0.30, 0.18);
        vec3 cliffBase = vec3(0.55, 0.24, 0.14);
        vec3 cliffBand = vec3(0.69, 0.34, 0.20);
        vec3 roadCol   = vec3(0.52, 0.28, 0.17);
        vec3 roadRut   = vec3(0.43, 0.22, 0.13);

        // Desert floor variation
        vec3 col = mix(sandWarm, sandLight, smoothstep(0.2, 0.82, nMacro * 0.7 + nMid * 0.3));
        col *= (0.93 + 0.14 * nFine);

        // Blend packed dirt road with twin dusty tire-rut shading
        float rutNoise = mvNoise(vWorldPos.xz * 0.42);
        vec3 trackTone = mix(roadCol, roadRut, smoothstep(0.45, 0.95, vRoad) * 0.6 + rutNoise * 0.2);
        col = mix(col, trackTone, smoothstep(0.05, 0.75, vRoad));

        // Talus scree slopes around mesas
        float talusMask = smoothstep(0.08, 0.28, slope) * smoothstep(2.0, 18.0, vWorldPos.y);
        col = mix(col, talusCol * (0.9 + 0.2 * nMid), talusMask);

        // Vertical stratified sandstone cliffs
        float cliffMask = smoothstep(0.26, 0.52, slope);
        vec3 cliffCol = mix(cliffBase, cliffBand, strataSharp);
        cliffCol *= (0.86 + 0.24 * nFine);
        // Subtle vertical rainwater streaks down tall cliffs
        float streak = mvNoise(vec2(vWorldPos.x * 0.22 + vWorldPos.z * 0.22, vWorldPos.y * 0.04));
        cliffCol *= (0.88 + 0.18 * streak);
        col = mix(col, cliffCol, cliffMask);

        // Flat caprock tops of tall mesas
        float capMask = smoothstep(24.0, 38.0, vWorldPos.y) * (1.0 - smoothstep(0.06, 0.24, slope));
        col = mix(col, vec3(0.68, 0.34, 0.20) * (0.9 + 0.2 * nMid), capMask);

        diffuseColor.rgb = col;`
      );
  };

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  return mesh;
}

// Create instanced desert vegetation (sagebrush, red boulders, saguaro cacti, trail posts)
export function createDesertProps() {
  const group = new THREE.Group();
  const dummy = new THREE.Object3D();
  const normal = new THREE.Vector3();

  // Seeded pseudo-random for deterministic scenic placement
  let seed = 42197;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967295;
  };

  // 1) Red Sandstone Boulders (instanced faceted rocks)
  const rockGeo = new THREE.DodecahedronGeometry(1.0, 1);
  const rPos = rockGeo.attributes.position;
  for (let i = 0; i < rPos.count; i++) {
    const vx = rPos.getX(i);
    const vy = rPos.getY(i);
    const vz = rPos.getZ(i);
    const warp = 0.8 + 0.35 * noise2D(vx * 2.1 + 3.1, vz * 2.1 - vy * 1.7);
    rPos.setXYZ(i, vx * warp, vy * warp * 0.68, vz * warp);
  }
  rockGeo.computeVertexNormals();

  const rockMat = new THREE.MeshStandardMaterial({
    color: 0xa44a2a,
    roughness: 0.92,
    metalness: 0.0,
  });

  const rockTransforms = [];
  for (let i = 0; i < 650 && rockTransforms.length < 340; i++) {
    const a = rand() * Math.PI * 2;
    const r = 18 + Math.sqrt(rand()) * 255;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (getRoadDistance(x, z) < 12.5 || Math.hypot(x - 6, z - 78) < 18) continue;
    const y = getTerrainHeight(x, z);
    getTerrainNormal(x, z, normal);
    if (normal.y < 0.72 || y > 26) continue;
    const s = 0.45 + Math.pow(rand(), 2.2) * 3.1;
    rockTransforms.push({ x, y: y - s * 0.25, z, sx: s * (0.8 + rand() * 0.6), sy: s * (0.55 + rand() * 0.5), sz: s * (0.8 + rand() * 0.6), ry: rand() * Math.PI * 2 });
  }

  const rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, rockTransforms.length);
  rockMesh.castShadow = true;
  rockMesh.receiveShadow = true;
  const rockColor = new THREE.Color();
  rockTransforms.forEach((t, idx) => {
    dummy.position.set(t.x, t.y, t.z);
    dummy.rotation.set((rand() - 0.5) * 0.3, t.ry, (rand() - 0.5) * 0.3);
    dummy.scale.set(t.sx, t.sy, t.sz);
    dummy.updateMatrix();
    rockMesh.setMatrixAt(idx, dummy.matrix);
    rockColor.setHSL(0.042 + (rand() - 0.5) * 0.015, 0.52 + rand() * 0.15, 0.34 + rand() * 0.12);
    rockMesh.setColorAt(idx, rockColor);
  });
  rockMesh.instanceMatrix.needsUpdate = true;
  if (rockMesh.instanceColor) rockMesh.instanceColor.needsUpdate = true;
  group.add(rockMesh);

  // 2) Desert Sagebrush & Scrub Tufts (olive-green desert foliage)
  const bushGeo = new THREE.IcosahedronGeometry(0.75, 1);
  const bPos = bushGeo.attributes.position;
  for (let i = 0; i < bPos.count; i++) {
    const vx = bPos.getX(i);
    const vy = bPos.getY(i);
    const vz = bPos.getZ(i);
    const jag = 0.72 + 0.48 * noise2D(vx * 3.4 + 9.2, vz * 3.4 + vy * 2.3);
    bPos.setXYZ(i, vx * jag, Math.max(-0.25, vy * jag * 0.78), vz * jag);
  }
  bushGeo.computeVertexNormals();

  const bushMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.96,
    metalness: 0.0,
  });

  const bushTransforms = [];
  for (let i = 0; i < 1100 && bushTransforms.length < 520; i++) {
    const a = rand() * Math.PI * 2;
    const r = 14 + Math.sqrt(rand()) * 240;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (getRoadDistance(x, z) < 9.2 || Math.hypot(x - 6, z - 78) < 16) continue;
    const y = getTerrainHeight(x, z);
    getTerrainNormal(x, z, normal);
    if (normal.y < 0.85 || y > 14) continue;
    const s = 0.55 + rand() * 1.15;
    bushTransforms.push({ x, y: y + s * 0.18, z, s, ry: rand() * Math.PI * 2 });
  }

  const bushMesh = new THREE.InstancedMesh(bushGeo, bushMat, bushTransforms.length);
  bushMesh.castShadow = true;
  bushMesh.receiveShadow = true;
  const bushColor = new THREE.Color();
  bushTransforms.forEach((t, idx) => {
    dummy.position.set(t.x, t.y, t.z);
    dummy.rotation.set(0, t.ry, 0);
    dummy.scale.set(t.s * (0.9 + rand() * 0.35), t.s * (0.65 + rand() * 0.35), t.s * (0.9 + rand() * 0.35));
    dummy.updateMatrix();
    bushMesh.setMatrixAt(idx, dummy.matrix);
    // Warm dusty desert sage / olive greens
    bushColor.setHSL(0.22 + (rand() - 0.5) * 0.06, 0.28 + rand() * 0.16, 0.27 + rand() * 0.12);
    bushMesh.setColorAt(idx, bushColor);
  });
  bushMesh.instanceMatrix.needsUpdate = true;
  if (bushMesh.instanceColor) bushMesh.instanceColor.needsUpdate = true;
  group.add(bushMesh);

  // 3) Stylized Saguaro Cacti (merged trunk + 2 arms into one clean geometry!)
  const cactusMat = new THREE.MeshStandardMaterial({
    color: 0x4b6a3b,
    roughness: 0.88,
    metalness: 0.0,
  });
  const cactusTrunkGeo = new THREE.CapsuleGeometry(0.28, 3.2, 5, 8);
  cactusTrunkGeo.translate(0, 1.8, 0);
  const cactusArmGeo = new THREE.CapsuleGeometry(0.2, 1.15, 4, 7);

  const cactusSpots = [];
  for (let i = 0; i < 360 && cactusSpots.length < 75; i++) {
    const a = rand() * Math.PI * 2;
    const r = 24 + Math.sqrt(rand()) * 225;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (getRoadDistance(x, z) < 13.5 || Math.hypot(x - 6, z - 78) < 22) continue;
    const y = getTerrainHeight(x, z);
    getTerrainNormal(x, z, normal);
    if (normal.y < 0.9 || y > 10) continue;
    cactusSpots.push({ x, y: y - 0.15, z, s: 0.72 + rand() * 0.65, ry: rand() * Math.PI * 2 });
  }

  const cTrunkInst = new THREE.InstancedMesh(cactusTrunkGeo, cactusMat, cactusSpots.length);
  const cArm1Inst = new THREE.InstancedMesh(cactusArmGeo, cactusMat, cactusSpots.length);
  const cArm2Inst = new THREE.InstancedMesh(cactusArmGeo, cactusMat, cactusSpots.length);
  cTrunkInst.castShadow = true;
  cArm1Inst.castShadow = true;
  cArm2Inst.castShadow = true;

  const armOffset = new THREE.Vector3();
  cactusSpots.forEach((c, idx) => {
    dummy.position.set(c.x, c.y, c.z);
    dummy.rotation.set(0, c.ry, 0);
    dummy.scale.setScalar(c.s);
    dummy.updateMatrix();
    cTrunkInst.setMatrixAt(idx, dummy.matrix);

    armOffset.set(0.55 * c.s, 2.05 * c.s, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), c.ry);
    dummy.position.set(c.x + armOffset.x, c.y + armOffset.y, c.z + armOffset.z);
    dummy.rotation.set(0, c.ry, -0.22);
    dummy.scale.setScalar(c.s);
    dummy.updateMatrix();
    cArm1Inst.setMatrixAt(idx, dummy.matrix);

    armOffset.set(-0.52 * c.s, 1.55 * c.s, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), c.ry);
    dummy.position.set(c.x + armOffset.x, c.y + armOffset.y, c.z + armOffset.z);
    dummy.rotation.set(0, c.ry, 0.25);
    dummy.scale.setScalar(c.s * 0.9);
    dummy.updateMatrix();
    cArm2Inst.setMatrixAt(idx, dummy.matrix);
  });
  cTrunkInst.instanceMatrix.needsUpdate = true;
  cArm1Inst.instanceMatrix.needsUpdate = true;
  cArm2Inst.instanceMatrix.needsUpdate = true;
  group.add(cTrunkInst, cArm1Inst, cArm2Inst);

  // 4) Wooden Trailside Mileposts along the scenic dirt loop
  const postGeo = new THREE.BoxGeometry(0.18, 1.35, 0.18);
  postGeo.translate(0, 0.65, 0);
  const postMat = new THREE.MeshStandardMaterial({ color: 0x6f4a32, roughness: 0.92 });
  const postCount = 32;
  const postInst = new THREE.InstancedMesh(postGeo, postMat, postCount);
  postInst.castShadow = true;

  for (let i = 0; i < postCount; i++) {
    const th = (i / postCount) * Math.PI * 2;
    const p = getRoadCenterPoint(th, { x: 0, z: 0 });
    const pNext = getRoadCenterPoint(th + 0.03, { x: 0, z: 0 });
    const tx = pNext.x - p.x;
    const tz = pNext.z - p.z;
    const len = Math.hypot(tx, tz) || 1;
    // Place alternately on outside/inside edge of track
    const side = i % 2 === 0 ? 7.8 : -7.8;
    const px = p.x + (-tz / len) * side;
    const pz = p.z + (tx / len) * side;
    const py = getTerrainHeight(px, pz);
    dummy.position.set(px, py - 0.1, pz);
    dummy.rotation.set((rand() - 0.5) * 0.12, Math.atan2(tx, tz), (rand() - 0.5) * 0.12);
    dummy.scale.set(1, 0.9 + rand() * 0.25, 1);
    dummy.updateMatrix();
    postInst.setMatrixAt(i, dummy.matrix);
  }
  postInst.instanceMatrix.needsUpdate = true;
  group.add(postInst);

  // Return lightweight obstacle collision list (only large boulders)
  const colliders = rockTransforms
    .filter((t) => t.sx > 1.55)
    .map((t) => ({ x: t.x, z: t.z, r: Math.max(t.sx, t.sz) * 0.75 }));

  return { group, colliders };
}
