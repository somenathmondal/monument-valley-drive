import * as THREE from 'three';
import { getTerrainHeight, getTerrainNormal, VALLEY_RADIUS } from '../world/terrain.js';

// Stylized 1960s Teal-and-Cream Vintage Off-Road Pickup Truck with 4-Wheel Spring Suspension
export class DesertTruck {
  constructor(colliders = []) {
    this.colliders = colliders;
    this.root = new THREE.Group();
    this.chassisGroup = new THREE.Group();
    this.root.add(this.chassisGroup);

    // Physics state
    this.position = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.heading = 0; // radians, +Z forward in local space
    this.steerAngle = 0;
    this.speed = 0; // signed forward speed (m/s)
    this.lateralSpeed = 0;
    this.slipIntensity = 0; // 0..1 for dust plumes & tire tracks
    this.boost = 1.0; // 0..1 nitro reserve
    this.isBoosting = false;
    this.isBraking = false;
    this.wheelSpin = 0;

    // Suspension & body inertia
    this.bodyPitch = 0;
    this.bodyRoll = 0;
    this.bodyHeave = 0;
    this.heaveVel = 0;
    this.prevSpeed = 0;

    // Reusable scratch vectors (zero per-frame GC!)
    this._fwd = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._up = new THREE.Vector3();
    this._normal = new THREE.Vector3();
    this._quat = new THREE.Quaternion();
    this._mat = new THREE.Matrix4();
    this._wheelWorld = [
      new THREE.Vector3(),
      new THREE.Vector3(),
      new THREE.Vector3(),
      new THREE.Vector3(),
    ];

    this.wheelOffsets = [
      { x: -1.04, y: 0.44, z: 1.56, front: true },  // FL
      { x: 1.04, y: 0.44, z: 1.56, front: true },   // FR
      { x: -1.04, y: 0.44, z: -1.46, front: false }, // RL
      { x: 1.04, y: 0.44, z: -1.46, front: false },  // RR
    ];

    this.wheelPivots = [];
    this.wheelMeshes = [];
    this.brakeLightMat = null;
    this.headLightMat = null;

    this._buildMesh();
    this.reset();
  }

  _buildMesh() {
    const tealPaint = new THREE.MeshStandardMaterial({
      color: 0x2c8c90,
      roughness: 0.34,
      metalness: 0.28,
    });
    const creamPaint = new THREE.MeshStandardMaterial({
      color: 0xf4e8d2,
      roughness: 0.38,
      metalness: 0.12,
    });
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xe6e9ec,
      roughness: 0.14,
      metalness: 0.92,
    });
    const darkMetal = new THREE.MeshStandardMaterial({
      color: 0x222020,
      roughness: 0.72,
      metalness: 0.4,
    });
    const woodMat = new THREE.MeshStandardMaterial({
      color: 0x855331,
      roughness: 0.85,
      metalness: 0.02,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x1a2c34,
      roughness: 0.08,
      metalness: 0.75,
    });
    this.headLightMat = new THREE.MeshStandardMaterial({
      color: 0xfff6dc,
      emissive: 0xffdf99,
      emissiveIntensity: 0.65,
      roughness: 0.15,
    });
    this.brakeLightMat = new THREE.MeshStandardMaterial({
      color: 0x991818,
      emissive: 0xff2814,
      emissiveIntensity: 0.35,
      roughness: 0.25,
    });
    const jerryRed = new THREE.MeshStandardMaterial({
      color: 0xb83524,
      roughness: 0.55,
      metalness: 0.15,
    });

    const addBox = (w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0, parent = this.chassisGroup) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };

    // Underbody frame rails
    addBox(1.55, 0.22, 4.45, darkMetal, 0, 0.44, 0.04);

    // Lower teal body & fenders
    addBox(1.94, 0.58, 4.78, tealPaint, 0, 0.84, 0.05);
    // Iconic cream side accent stripe
    addBox(1.98, 0.13, 4.66, creamPaint, 0, 0.90, 0.05);

    // Sculpted vintage hood
    addBox(1.72, 0.24, 1.65, tealPaint, 0, 1.20, 1.56, 0.05, 0, 0);
    // Raised wheel arch flares
    addBox(2.12, 0.16, 1.05, tealPaint, 0, 0.98, 1.56);
    addBox(2.12, 0.16, 1.05, tealPaint, 0, 0.98, -1.46);

    // Cab pillars & greenhouse
    addBox(1.76, 0.72, 1.38, tealPaint, 0, 1.48, 0.12);
    // Vintage cream rounded cab roof cap
    addBox(1.82, 0.16, 1.48, creamPaint, 0, 1.89, 0.11);
    // Windshield & rear/side windows
    addBox(1.62, 0.54, 1.41, glassMat, 0, 1.52, 0.12);
    addBox(1.79, 0.52, 1.12, glassMat, 0, 1.52, 0.12);
    // Chrome side mirrors
    addBox(0.18, 0.12, 0.06, chromeMat, -1.02, 1.38, 0.62);
    addBox(0.18, 0.12, 0.06, chromeMat, 1.02, 1.38, 0.62);

    // Open pickup bed walls + wooden plank floor
    addBox(1.74, 0.08, 1.82, woodMat, 0, 0.74, -1.42);
    addBox(0.12, 0.46, 1.88, tealPaint, -0.92, 1.06, -1.42);
    addBox(0.12, 0.46, 1.88, tealPaint, 0.92, 1.06, -1.42);
    addBox(1.94, 0.46, 0.12, tealPaint, 0, 1.06, -2.30);

    // Off-road rollbar behind cab
    addBox(0.09, 0.85, 0.09, darkMetal, -0.78, 1.56, -0.62);
    addBox(0.09, 0.85, 0.09, darkMetal, 0.78, 1.56, -0.62);
    addBox(1.64, 0.09, 0.09, darkMetal, 0, 1.96, -0.62);
    // Roof rack trail lamps
    const lampGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.1, 12);
    lampGeo.rotateX(Math.PI / 2);
    for (const lx of [-0.42, 0, 0.42]) {
      const lamp = new THREE.Mesh(lampGeo, chromeMat);
      lamp.position.set(lx, 2.08, -0.60);
      this.chassisGroup.add(lamp);
      const bulb = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.04, 10).rotateX(Math.PI / 2), this.headLightMat);
      bulb.position.set(lx, 2.08, -0.54);
      this.chassisGroup.add(bulb);
    }

    // Cargo in the bed: wooden supply crate + red fuel jerrycan + angled spare tire
    addBox(0.68, 0.42, 0.56, woodMat, -0.36, 0.99, -1.16, 0, 0.12, 0);
    addBox(0.24, 0.44, 0.36, jerryRed, 0.48, 0.99, -1.04, 0, -0.18, 0);

    // Front chrome grille & bumper
    addBox(2.04, 0.20, 0.24, chromeMat, 0, 0.58, 2.50);
    addBox(2.00, 0.18, 0.20, chromeMat, 0, 0.58, -2.42);
    addBox(1.32, 0.34, 0.08, chromeMat, 0, 0.91, 2.45);
    addBox(1.22, 0.24, 0.10, darkMetal, 0, 0.91, 2.45);
    addBox(1.26, 0.05, 0.12, chromeMat, 0, 0.91, 2.46);

    // Classic round headlights
    const hlGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.08, 14);
    hlGeo.rotateX(Math.PI / 2);
    for (const hx of [-0.74, 0.74]) {
      const bezel = new THREE.Mesh(hlGeo, chromeMat);
      bezel.position.set(hx, 0.93, 2.44);
      this.chassisGroup.add(bezel);
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.09, 12).rotateX(Math.PI / 2), this.headLightMat);
      lens.position.set(hx, 0.93, 2.45);
      this.chassisGroup.add(lens);
    }

    // Rear tail/brake lights
    for (const tx of [-0.78, 0.78]) {
      addBox(0.22, 0.28, 0.08, this.brakeLightMat, tx, 0.96, -2.36);
    }

    // Dual chrome exhaust tips
    const exhGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.35, 8);
    exhGeo.rotateX(Math.PI / 2);
    for (const ex of [-0.46, 0.46]) {
      const pipe = new THREE.Mesh(exhGeo, chromeMat);
      pipe.position.set(ex, 0.44, -2.42);
      this.chassisGroup.add(pipe);
    }

    // Build shared tire & steelie rim geometry
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x1c1a19, roughness: 0.92, metalness: 0.05 });
    const tireGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.34, 20);
    tireGeo.rotateZ(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.355, 14);
    rimGeo.rotateZ(Math.PI / 2);
    const hubGeo = new THREE.CylinderGeometry(0.12, 0.13, 0.38, 12);
    hubGeo.rotateZ(Math.PI / 2);
    const lugGeo = new THREE.BoxGeometry(0.36, 0.07, 0.14);

    // Angled spare tire resting in rear bed
    const spare = new THREE.Group();
    spare.add(new THREE.Mesh(tireGeo, tireMat), new THREE.Mesh(rimGeo, creamPaint));
    spare.position.set(0.24, 1.02, -1.82);
    spare.rotation.set(0, 0.4, 1.12);
    spare.scale.setScalar(0.88);
    this.chassisGroup.add(spare);

    // 4 independent wheel pivots + spinning meshes
    for (let i = 0; i < 4; i++) {
      const cfg = this.wheelOffsets[i];
      const pivot = new THREE.Group();
      pivot.position.set(cfg.x, cfg.y, cfg.z);

      const wheel = new THREE.Group();
      const tire = new THREE.Mesh(tireGeo, tireMat);
      tire.castShadow = true;
      tire.receiveShadow = true;
      const rim = new THREE.Mesh(rimGeo, creamPaint);
      const hub = new THREE.Mesh(hubGeo, chromeMat);
      wheel.add(tire, rim, hub);

      // Subtle tread bars so wheel spin is clearly readable in motion!
      for (let t = 0; t < 6; t++) {
        const a = (t / 6) * Math.PI * 2;
        const lug = new THREE.Mesh(lugGeo, tireMat);
        lug.position.set(0, Math.sin(a) * 0.43, Math.cos(a) * 0.43);
        lug.rotation.x = -a;
        wheel.add(lug);
      }

      pivot.add(wheel);
      this.root.add(pivot);
      this.wheelPivots.push(pivot);
      this.wheelMeshes.push(wheel);
    }
  }

  reset() {
    // Spawn on the sunlit southern scenic track looking straight toward the iconic twin Mitten Buttes!
    const sx = 6;
    const sz = 78;
    const sy = getTerrainHeight(sx, sz);
    this.position.set(sx, sy, sz);
    this.velocity.set(0, 0, 0);
    // Heading toward the twin Mitten Buttes (-Z / slight west)
    this.heading = Math.PI + 0.18;
    this.steerAngle = 0;
    this.speed = 0;
    this.lateralSpeed = 0;
    this.slipIntensity = 0;
    this.boost = 1.0;
    this.bodyPitch = 0;
    this.bodyRoll = 0;
    this.bodyHeave = 0;
    this.heaveVel = 0;
    this.prevSpeed = 0;
    this._syncTransform(0.016);
  }

  getWheelWorldPosition(index, out = new THREE.Vector3()) {
    const cfg = this.wheelOffsets[index];
    const sinH = Math.sin(this.heading);
    const cosH = Math.cos(this.heading);
    out.set(
      this.position.x + cfg.x * cosH + cfg.z * sinH,
      this.position.y,
      this.position.z - cfg.x * sinH + cfg.z * cosH
    );
    out.y = getTerrainHeight(out.x, out.z);
    return out;
  }

  update(dt, input) {
    const clampedDt = Math.min(dt, 0.045);

    const throttle = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
    const steerInput = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    const handbrake = Boolean(input.drift);
    const wantBoost = Boolean(input.boost) && throttle > 0 && this.boost > 0.04;

    this.isBoosting = wantBoost;
    if (wantBoost) {
      this.boost = Math.max(0, this.boost - clampedDt * 0.34);
    } else {
      this.boost = Math.min(1, this.boost + clampedDt * 0.16);
    }

    // Current forward & right vectors in XZ
    const sinH = Math.sin(this.heading);
    const cosH = Math.cos(this.heading);
    this._fwd.set(sinH, 0, cosH);
    this._right.set(cosH, 0, -sinH);

    // Decompose current horizontal velocity into forward + lateral
    let vFwd = this.velocity.x * this._fwd.x + this.velocity.z * this._fwd.z;
    let vLat = this.velocity.x * this._right.x + this.velocity.z * this._right.z;

    // Terrain slope gravity assistance/resistance
    getTerrainNormal(this.position.x, this.position.z, this._normal);
    const slopeFwd = this._normal.x * this._fwd.x + this._normal.z * this._fwd.z;
    const slopeLat = this._normal.x * this._right.x + this._normal.z * this._right.z;

    // Engine & braking forces
    const maxFwd = wantBoost ? 39.5 : 30.5; // ~88 MPH boosted, ~68 MPH normal
    const maxRev = -12.0;
    const accelForce = wantBoost ? 31.0 : 21.5;

    this.isBraking = false;
    if (throttle > 0) {
      if (vFwd < -1.0) {
        vFwd += 36.0 * clampedDt;
        this.isBraking = true;
      } else {
        const speedRatio = Math.max(0, vFwd / maxFwd);
        vFwd += accelForce * (1 - speedRatio * 0.78) * clampedDt;
      }
    } else if (throttle < 0) {
      if (vFwd > 1.0) {
        vFwd -= 34.0 * clampedDt;
        this.isBraking = true;
      } else {
        vFwd -= 15.0 * clampedDt;
      }
    } else {
      // Natural rolling resistance
      vFwd *= Math.exp(-1.55 * clampedDt);
    }

    if (handbrake) {
      this.isBraking = true;
      vFwd *= Math.exp(-1.45 * clampedDt);
    }

    // Slope gravity pull
    vFwd += slopeFwd * 15.5 * clampedDt;
    vLat += slopeLat * 9.5 * clampedDt;

    // Clamp forward/reverse speeds
    vFwd = Math.max(maxRev, Math.min(maxFwd, vFwd));

    // Smooth steering angle with speed-sensitive curve
    const absSpeed = Math.abs(vFwd);
    const maxSteer = THREE.MathUtils.lerp(0.54, 0.28, Math.min(1, absSpeed / 28));
    const targetSteer = steerInput * maxSteer;
    this.steerAngle = THREE.MathUtils.lerp(this.steerAngle, targetSteer, 1 - Math.exp(-11 * clampedDt));

    // Heading angular velocity (carves tighter during drift!)
    if (absSpeed > 0.25) {
      const dirSign = vFwd >= 0 ? 1 : -1;
      const steerFactor = Math.min(1, absSpeed / 5.5);
      const driftTurnBoost = handbrake ? 1.48 : 1.0;
      const yawRate = this.steerAngle * 2.45 * steerFactor * driftTurnBoost * dirSign;
      this.heading += yawRate * clampedDt;

      // Kick lateral velocity out slightly when drifting at speed
      if (handbrake && Math.abs(steerInput) > 0.1 && absSpeed > 6) {
        vLat -= steerInput * absSpeed * 0.34 * clampedDt * 8.0;
      }
    }

    // Lateral tire grip (looser during handbrake drift so tail slides smoothly!)
    const lateralGrip = handbrake ? 1.85 : 6.8;
    vLat *= Math.exp(-lateralGrip * clampedDt);

    // Reconstruct world velocity along updated heading
    const nSin = Math.sin(this.heading);
    const nCos = Math.cos(this.heading);
    this.velocity.x = nSin * vFwd + nCos * vLat;
    this.velocity.z = nCos * vFwd - nSin * vLat;

    // Integrate position
    const nextX = this.position.x + this.velocity.x * clampedDt;
    const nextZ = this.position.z + this.velocity.z * clampedDt;

    // Steep sandstone cliff protection (smoothly deflect off vertical canyon walls)
    const nextNormal = getTerrainNormal(nextX, nextZ, this._normal);
    const nextH = getTerrainHeight(nextX, nextZ);
    const steepCliff = nextNormal.y < 0.72 && nextH > this.position.y + 0.6;
    const outOfBounds = Math.hypot(nextX, nextZ) > VALLEY_RADIUS;

    if (steepCliff || outOfBounds) {
      // Slide cleanly along cliff normal / valley rim
      const pushX = outOfBounds ? -nextX / Math.hypot(nextX, nextZ) : nextNormal.x;
      const pushZ = outOfBounds ? -nextZ / Math.hypot(nextX, nextZ) : nextNormal.z;
      const dot = this.velocity.x * pushX + this.velocity.z * pushZ;
      if (dot < 0) {
        this.velocity.x -= pushX * dot * 1.35;
        this.velocity.z -= pushZ * dot * 1.35;
      }
      this.velocity.multiplyScalar(0.76);
      this.position.x += pushX * 0.35;
      this.position.z += pushZ * 0.35;
    } else {
      this.position.x = nextX;
      this.position.z = nextZ;
    }

    // Large boulder bump deflection
    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      const dx = this.position.x - c.x;
      const dz = this.position.z - c.z;
      const minD = c.r + 1.35;
      const dSq = dx * dx + dz * dz;
      if (dSq < minD * minD && dSq > 0.0001) {
        const d = Math.sqrt(dSq);
        const nx = dx / d;
        const nz = dz / d;
        this.position.x = c.x + nx * minD;
        this.position.z = c.z + nz * minD;
        this.velocity.x += nx * 4.5;
        this.velocity.z += nz * 4.5;
        this.velocity.multiplyScalar(0.65);
      }
    }

    this.speed = vFwd;
    this.lateralSpeed = vLat;
    this.slipIntensity = Math.min(1, (Math.abs(vLat) / 7.5) + (handbrake && absSpeed > 5 ? 0.55 : 0) + (wantBoost ? 0.35 : 0));

    // Wheel visual rotation
    this.wheelSpin += (vFwd / 0.45) * clampedDt;

    // Update brake light glow
    if (this.brakeLightMat) {
      this.brakeLightMat.emissiveIntensity = this.isBraking ? 2.6 : 0.35;
    }

    this._syncTransform(clampedDt);
  }

  _syncTransform(dt) {
    // Sample exact terrain height at all 4 wheel contact points for authentic 4-wheel suspension!
    let avgY = 0;
    for (let i = 0; i < 4; i++) {
      this.getWheelWorldPosition(i, this._wheelWorld[i]);
      avgY += this._wheelWorld[i].y;
    }
    avgY *= 0.25;

    // Spring-damper chassis vertical heave (bounces softly over desert undulations!)
    const targetY = avgY;
    const springForce = (targetY - this.position.y) * 95.0;
    this.heaveVel = (this.heaveVel + springForce * dt) * Math.exp(-12.5 * dt);
    this.position.y += this.heaveVel * dt;
    // Prevent chassis bottoming out underground
    if (this.position.y < avgY - 0.14) {
      this.position.y = avgY - 0.14;
      this.heaveVel = Math.max(0, this.heaveVel);
    }

    // Compute terrain pitch & roll plane directly from the 4 wheel ground heights
    const frontY = (this._wheelWorld[0].y + this._wheelWorld[1].y) * 0.5;
    const rearY = (this._wheelWorld[2].y + this._wheelWorld[3].y) * 0.5;
    const leftY = (this._wheelWorld[0].y + this._wheelWorld[2].y) * 0.5;
    const rightY = (this._wheelWorld[1].y + this._wheelWorld[3].y) * 0.5;

    const terrainPitch = -Math.atan2(frontY - rearY, 3.02);
    const terrainRoll = Math.atan2(leftY - rightY, 2.08);

    // Dynamic inertia: squat on acceleration, dive on braking, lean into turns!
    const accel = (this.speed - this.prevSpeed) / Math.max(dt, 0.008);
    this.prevSpeed = this.speed;
    const targetPitchInertia = THREE.MathUtils.clamp(-accel * 0.0045, -0.065, 0.065);
    const targetRollInertia = THREE.MathUtils.clamp(this.steerAngle * (this.speed / 24) * 0.19, -0.11, 0.11);

    const smooth = 1 - Math.exp(-10 * dt);
    this.bodyPitch = THREE.MathUtils.lerp(this.bodyPitch, terrainPitch + targetPitchInertia, smooth);
    this.bodyRoll = THREE.MathUtils.lerp(this.bodyRoll, terrainRoll + targetRollInertia, smooth);

    // Apply transform to truck root
    this.root.position.copy(this.position);
    this.root.rotation.order = 'YXZ';
    this.root.rotation.set(this.bodyPitch, this.heading, this.bodyRoll);

    // Individual wheel strut vertical compression + steering + rolling
    for (let i = 0; i < 4; i++) {
      const cfg = this.wheelOffsets[i];
      const deltaY = THREE.MathUtils.clamp(this._wheelWorld[i].y - this.position.y, -0.22, 0.24);
      this.wheelPivots[i].position.y = cfg.y + deltaY * 0.72;
      this.wheelPivots[i].rotation.y = cfg.front ? this.steerAngle : 0;
      this.wheelMeshes[i].rotation.x = this.wheelSpin;
    }
  }
}
