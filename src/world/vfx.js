import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { getTerrainHeight, getTerrainNormal } from './terrain.js';

// --- Curated Monument Valley Time-of-Day Presets ---
export const TOD_PRESETS = {
  morning: {
    elevation: 18,
    azimuth: 112,
    turbidity: 5.5,
    rayleigh: 1.8,
    mieCoefficient: 0.005,
    mieDirectionalG: 0.82,
    sunColor: 0xffe4bc,
    sunIntensity: 2.8,
    hemiSky: 0x8ec5ea,
    hemiGround: 0xb8663a,
    hemiIntensity: 0.85,
    fogColor: 0xdca583,
    fogDensity: 0.0024,
    exposure: 1.05,
    headlights: 0.35,
  },
  midday: {
    elevation: 44,
    azimuth: 148,
    turbidity: 3.4,
    rayleigh: 1.15,
    mieCoefficient: 0.004,
    mieDirectionalG: 0.78,
    sunColor: 0xfff4e0,
    sunIntensity: 3.25,
    hemiSky: 0x7ab9e8,
    hemiGround: 0xc26e40,
    hemiIntensity: 0.92,
    fogColor: 0xd9b398,
    fogDensity: 0.0019,
    exposure: 1.02,
    headlights: 0.2,
  },
  golden: {
    elevation: 9.5,
    azimuth: 235,
    turbidity: 8.5,
    rayleigh: 2.9,
    mieCoefficient: 0.008,
    mieDirectionalG: 0.88,
    sunColor: 0xffb169,
    sunIntensity: 3.1,
    hemiSky: 0xd49b80,
    hemiGround: 0x8c3c20,
    hemiIntensity: 0.78,
    fogColor: 0xd47d54,
    fogDensity: 0.0028,
    exposure: 1.08,
    headlights: 1.4,
  },
  dusk: {
    elevation: 2.2,
    azimuth: 252,
    turbidity: 10.0,
    rayleigh: 3.6,
    mieCoefficient: 0.011,
    mieDirectionalG: 0.91,
    sunColor: 0xff7845,
    sunIntensity: 1.9,
    hemiSky: 0x5c5b82,
    hemiGround: 0x4b2419,
    hemiIntensity: 0.65,
    fogColor: 0x6f434a,
    fogDensity: 0.0033,
    exposure: 0.95,
    headlights: 3.4,
  },
};

export class EnvironmentSystem {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;

    // Procedural Atmospheric Sky
    this.sky = new Sky();
    this.sky.scale.setScalar(1800);
    scene.add(this.sky);

    // Sun Directional Light with crisp truck-following shadow frustum
    this.sunLight = new THREE.DirectionalLight(0xfff4e0, 3.2);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 260;
    const d = 58;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.04;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    // Warm desert sky-to-sand bounce hemisphere light
    this.hemiLight = new THREE.HemisphereLight(0x7ab9e8, 0xc26e40, 0.92);
    scene.add(this.hemiLight);

    // Atmospheric desert haze
    this.fog = new THREE.FogExp2(0xd9b398, 0.0019);
    scene.fog = this.fog;

    this.sunDir = new THREE.Vector3();
    this.currentPreset = 'midday';
    this.clouds = this._createClouds();
    scene.add(this.clouds);

    this.applyPreset('midday');
  }

  _createClouds() {
    const group = new THREE.Group();
    // Soft painted cumulus cloud billboard texture (eliminates low-poly saucer look!)
    const cCanvas = document.createElement('canvas');
    cCanvas.width = 256;
    cCanvas.height = 128;
    const ctx = cCanvas.getContext('2d');
    const blobs = [
      [128, 72, 62, 34, 0.55],
      [84, 76, 48, 28, 0.48],
      [172, 78, 50, 26, 0.45],
      [112, 54, 44, 28, 0.52],
      [152, 58, 38, 24, 0.46],
    ];
    for (const [bx, by, rx, ry, a] of blobs) {
      ctx.save();
      ctx.translate(bx, by);
      ctx.scale(1, ry / rx);
      const g = ctx.createRadialGradient(0, 0, 4, 0, 0, rx);
      g.addColorStop(0, `rgba(255, 250, 244, ${a})`);
      g.addColorStop(0.6, `rgba(255, 244, 232, ${a * 0.45})`);
      g.addColorStop(1, 'rgba(255, 244, 232, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    const cloudTex = new THREE.CanvasTexture(cCanvas);
    const mat = new THREE.MeshBasicMaterial({
      map: cloudTex,
      color: 0xfff8ef,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    this.cloudMat = mat;

    const planeGeo = new THREE.PlaneGeometry(1, 0.5);
    let seed = 8821;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967295;
    };

    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2 + (rand() - 0.5) * 0.25;
      const r = 340 + rand() * 320;
      const m = new THREE.Mesh(planeGeo, mat);
      const w = 120 + rand() * 140;
      m.position.set(Math.cos(a) * r, 110 + rand() * 75, Math.sin(a) * r);
      m.scale.set(w, w * (0.75 + rand() * 0.35), 1);
      m.lookAt(0, m.position.y * 0.6, 0);
      group.add(m);
    }
    return group;
  }

  applyPreset(name, truck = null) {
    const p = TOD_PRESETS[name] || TOD_PRESETS.midday;
    this.currentPreset = name;

    const uniforms = this.sky.material.uniforms;
    uniforms.turbidity.value = p.turbidity;
    uniforms.rayleigh.value = p.rayleigh;
    uniforms.mieCoefficient.value = p.mieCoefficient;
    uniforms.mieDirectionalG.value = p.mieDirectionalG;

    const phi = THREE.MathUtils.degToRad(90 - p.elevation);
    const theta = THREE.MathUtils.degToRad(p.azimuth);
    this.sunDir.setFromSphericalCoords(1, phi, theta);
    uniforms.sunPosition.value.copy(this.sunDir);

    this.sunLight.color.setHex(p.sunColor);
    this.sunLight.intensity = p.sunIntensity;
    this.hemiLight.color.setHex(p.hemiSky);
    this.hemiLight.groundColor.setHex(p.hemiGround);
    this.hemiLight.intensity = p.hemiIntensity;

    this.fog.color.setHex(p.fogColor);
    this.fog.density = p.fogDensity;
    this.renderer.toneMappingExposure = p.exposure;

    if (this.cloudMat) {
      this.cloudMat.color.setHex(p.sunColor).lerp(new THREE.Color(0xffffff), 0.45);
    }
    if (truck?.headLightMat) {
      truck.headLightMat.emissiveIntensity = p.headlights;
    }
  }

  update(dt, focusPos) {
    // Keep shadow frustum centered snugly around the truck so shadows stay ultra-sharp!
    const snap = 2.0;
    const tx = Math.round(focusPos.x / snap) * snap;
    const tz = Math.round(focusPos.z / snap) * snap;
    this.sunLight.target.position.set(tx, focusPos.y, tz);
    this.sunLight.position.set(
      tx + this.sunDir.x * 115,
      focusPos.y + this.sunDir.y * 115,
      tz + this.sunDir.z * 115
    );
    this.clouds.rotation.y += dt * 0.0025;
  }
}

// --- Zero-GC Volumetric Desert Dust Plume Ring-Buffer ---
export class DustSystem {
  constructor(scene, maxParticles = 320) {
    this.max = maxParticles;
    this.cursor = 0;

    // Soft radial puff sprite texture generated cleanly on an offscreen canvas
    const texCanvas = document.createElement('canvas');
    texCanvas.width = 128;
    texCanvas.height = 128;
    const ctx = texCanvas.getContext('2d');
    const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
    grad.addColorStop(0.0, 'rgba(232, 162, 118, 0.92)');
    grad.addColorStop(0.42, 'rgba(210, 132, 88, 0.56)');
    grad.addColorStop(0.75, 'rgba(190, 112, 74, 0.18)');
    grad.addColorStop(1.0, 'rgba(180, 102, 68, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    const texture = new THREE.CanvasTexture(texCanvas);

    this.positions = new Float32Array(maxParticles * 3);
    this.velocities = new Float32Array(maxParticles * 3);
    this.ages = new Float32Array(maxParticles);
    this.lifetimes = new Float32Array(maxParticles);
    this.baseSizes = new Float32Array(maxParticles);
    this.sizes = new Float32Array(maxParticles);
    this.alphas = new Float32Array(maxParticles);

    for (let i = 0; i < maxParticles; i++) {
      this.ages[i] = 999;
      this.lifetimes[i] = 1;
      this.alphas[i] = 0;
      this.sizes[i] = 0;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: texture },
        uTint: { value: new THREE.Color(0xe6a176) },
      },
      vertexShader: `
        attribute float aSize;
        attribute float aAlpha;
        varying float vAlpha;
        void main() {
          vAlpha = aAlpha;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPos;
          gl_PointSize = aSize * (340.0 / max(1.0, -mvPos.z));
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform vec3 uTint;
        varying float vAlpha;
        void main() {
          if (vAlpha <= 0.01) discard;
          vec4 tex = texture2D(uMap, gl_PointCoord);
          gl_FragColor = vec4(tex.rgb * uTint, tex.a * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
    });

    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);

    this._emitAccum = 0;
    this._wheelPos = new THREE.Vector3();
  }

  emit(x, y, z, vx, vy, vz, size, life) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    const i3 = i * 3;
    this.positions[i3] = x;
    this.positions[i3 + 1] = y;
    this.positions[i3 + 2] = z;
    this.velocities[i3] = vx;
    this.velocities[i3 + 1] = vy;
    this.velocities[i3 + 2] = vz;
    this.ages[i] = 0;
    this.lifetimes[i] = life;
    this.baseSizes[i] = size;
  }

  update(dt, truck) {
    const absSpeed = Math.abs(truck.speed);
    const slip = truck.slipIntensity;

    // Emit billowing red-desert dust behind both rear wheels proportional to speed & drift
    if (absSpeed > 1.8) {
      const rate = Math.min(130, absSpeed * 3.4 + slip * 85);
      this._emitAccum += dt * rate;
      while (this._emitAccum >= 1) {
        this._emitAccum -= 1;
        const wheelIdx = Math.random() < 0.5 ? 2 : 3;
        truck.getWheelWorldPosition(wheelIdx, this._wheelPos);
        const spread = 0.55 + slip * 0.85;
        this.emit(
          this._wheelPos.x + (Math.random() - 0.5) * spread,
          this._wheelPos.y + 0.35 + Math.random() * 0.25,
          this._wheelPos.z + (Math.random() - 0.5) * spread,
          -truck.velocity.x * 0.16 + (Math.random() - 0.5) * 2.2 + 1.1,
          1.25 + Math.random() * 1.65 + slip * 1.35,
          -truck.velocity.z * 0.16 + (Math.random() - 0.5) * 2.2,
          2.2 + Math.min(3.4, absSpeed * 0.085) + slip * 2.2,
          1.45 + Math.random() * 0.95
        );
      }
    }

    // Advance particles in-place
    const drag = Math.exp(-1.4 * dt);
    for (let i = 0; i < this.max; i++) {
      if (this.ages[i] >= this.lifetimes[i]) {
        this.alphas[i] = 0;
        this.sizes[i] = 0;
        continue;
      }
      this.ages[i] += dt;
      const t = Math.min(1, this.ages[i] / this.lifetimes[i]);
      const i3 = i * 3;
      this.velocities[i3] *= drag;
      this.velocities[i3 + 1] *= drag;
      this.velocities[i3 + 2] *= drag;
      // Gentle desert breeze
      this.positions[i3] += (this.velocities[i3] + 1.2) * dt;
      this.positions[i3 + 1] += this.velocities[i3 + 1] * dt;
      this.positions[i3 + 2] += (this.velocities[i3 + 2] - 0.4) * dt;

      // Expand softly and fade smoothly into warm volumetric haze
      this.sizes[i] = this.baseSizes[i] * (0.75 + t * 2.85);
      const fadeIn = Math.min(1, t * 5.5);
      const fadeOut = (1 - t) * (1 - t);
      this.alphas[i] = fadeIn * fadeOut * 0.72;
    }

    const geo = this.points.geometry;
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aSize.needsUpdate = true;
    geo.attributes.aAlpha.needsUpdate = true;
  }
}

// --- Persistent Sand Tire Track Marks (Instanced Quad Decals) ---
export class TireTrackSystem {
  constructor(scene, maxMarks = 420) {
    this.max = maxMarks;
    this.cursor = 0;

    const geo = new THREE.PlaneGeometry(0.42, 0.95);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x3b1c0e,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });

    this.mesh = new THREE.InstancedMesh(geo, mat, maxMarks);
    this.mesh.frustumCulled = false;

    this._dummy = new THREE.Object3D();
    this._dummy.scale.set(0, 0, 0);
    this._dummy.updateMatrix();
    for (let i = 0; i < maxMarks; i++) {
      this.mesh.setMatrixAt(i, this._dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    scene.add(this.mesh);

    this._lastPos = [new THREE.Vector3(), new THREE.Vector3()];
    this._currPos = new THREE.Vector3();
    this._normal = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);
    this._quat = new THREE.Quaternion();
    this._yawQuat = new THREE.Quaternion();
    this._initialized = false;
  }

  update(truck) {
    if (Math.abs(truck.speed) < 0.8) return;

    for (let w = 0; w < 2; w++) {
      const wheelIdx = w + 2; // Rear left & rear right
      truck.getWheelWorldPosition(wheelIdx, this._currPos);
      if (!this._initialized) {
        this._lastPos[w].copy(this._currPos);
        continue;
      }
      const dist = this._currPos.distanceTo(this._lastPos[w]);
      if (dist >= 0.72) {
        getTerrainNormal(this._currPos.x, this._currPos.z, this._normal);
        this._dummy.position.set(
          this._currPos.x + this._normal.x * 0.04,
          getTerrainHeight(this._currPos.x, this._currPos.z) + 0.05,
          this._currPos.z + this._normal.z * 0.04
        );
        const dirAng = Math.atan2(
          this._currPos.x - this._lastPos[w].x,
          this._currPos.z - this._lastPos[w].z
        );
        this._quat.setFromUnitVectors(this._up, this._normal);
        this._yawQuat.setFromAxisAngle(this._up, dirAng);
        this._dummy.quaternion.copy(this._quat).multiply(this._yawQuat);
        const widen = 1 + truck.slipIntensity * 0.45;
        this._dummy.scale.set(widen, 1, Math.min(1.45, dist / 0.72));
        this._dummy.updateMatrix();

        this.mesh.setMatrixAt(this.cursor, this._dummy.matrix);
        this.cursor = (this.cursor + 1) % this.max;
        this._lastPos[w].copy(this._currPos);
      }
    }
    this._initialized = true;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
