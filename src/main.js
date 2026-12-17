import * as THREE from 'three';
import './style.css';
import { createTerrainMesh, createDesertProps, getTerrainHeight } from './world/terrain.js';
import { DesertTruck } from './vehicle/truck.js';
import { EnvironmentSystem, DustSystem, TireTrackSystem } from './world/vfx.js';
import { EngineAudio } from './systems/audio.js';

// --- DOM References ---
const canvas = document.getElementById('scene');
const loaderEl = document.getElementById('loader');
const loaderFill = document.getElementById('loader-fill');
const loaderStatus = document.getElementById('loader-status');

const speedValEl = document.getElementById('speed-val');
const gearValEl = document.getElementById('gear-val');
const boostFillEl = document.getElementById('boost-fill');
const headingValEl = document.getElementById('heading-val');
const camModeLabel = document.getElementById('cam-mode-label');
const audioLabel = document.getElementById('audio-label');

// --- Renderer & Scene ---
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.25, 2200);

// --- Build World ---
loaderFill.style.width = '45%';
loaderStatus.textContent = 'SHAPING RED-ROCK CANYONS...';

const env = new EnvironmentSystem(scene, renderer);
const terrain = createTerrainMesh();
scene.add(terrain);

const { group: propsGroup, colliders } = createDesertProps();
scene.add(propsGroup);

loaderFill.style.width = '80%';
loaderStatus.textContent = 'TUNING OFF-ROAD SUSPENSION...';

const truck = new DesertTruck(colliders);
scene.add(truck.root);
env.applyPreset('midday', truck);

const dust = new DustSystem(scene, 320);
const tracks = new TireTrackSystem(scene, 420);
const audio = new EngineAudio();

// --- Input State (Keyboard + Mobile Touch) ---
const input = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  drift: false,
  boost: false,
};

const keyMap = {
  KeyW: 'forward',
  ArrowUp: 'forward',
  KeyS: 'backward',
  ArrowDown: 'backward',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  Space: 'drift',
  ShiftLeft: 'boost',
  ShiftRight: 'boost',
};

const CAM_MODES = ['CHASE', 'LOW', 'HOOD', 'ORBIT'];
let camModeIdx = 0;

function cycleCamera() {
  camModeIdx = (camModeIdx + 1) % CAM_MODES.length;
  camModeLabel.textContent = CAM_MODES[camModeIdx];
}

function toggleAudio() {
  const on = audio.toggle();
  const btn = document.getElementById('btn-audio');
  if (btn) {
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', String(on));
    btn.title = on ? 'Sound Effects On (M)' : 'Sound Effects Off (M)';
  }
}

window.addEventListener('keydown', (e) => {
  if (keyMap[e.code]) {
    input[keyMap[e.code]] = true;
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  } else if (e.code === 'KeyC' && !e.repeat) {
    cycleCamera();
  } else if (e.code === 'KeyR' && !e.repeat) {
    truck.reset();
  } else if (e.code === 'KeyM' && !e.repeat) {
    toggleAudio();
  }
});

window.addEventListener('keyup', (e) => {
  if (keyMap[e.code]) {
    input[keyMap[e.code]] = false;
  }
});

window.addEventListener('blur', () => {
  for (const k of Object.keys(input)) input[k] = false;
});

// Touch button bindings (multi-touch friendly via pointer events)
function bindTouch(id, prop) {
  const btn = document.getElementById(id);
  if (!btn) return;
  const down = (e) => {
    e.preventDefault();
    input[prop] = true;
    btn.classList.add('pressed');
  };
  const up = (e) => {
    e.preventDefault();
    input[prop] = false;
    btn.classList.remove('pressed');
  };
  btn.addEventListener('pointerdown', down);
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointercancel', up);
  btn.addEventListener('pointerleave', up);
}
bindTouch('touch-left', 'left');
bindTouch('touch-right', 'right');
bindTouch('touch-gas', 'forward');
bindTouch('touch-brake', 'backward');
bindTouch('touch-drift', 'drift');

// Toolbar UI bindings
document.querySelectorAll('[data-tod]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-tod]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    env.applyPreset(btn.dataset.tod, truck);
  });
});

document.getElementById('btn-camera')?.addEventListener('click', cycleCamera);
document.getElementById('btn-audio')?.addEventListener('click', toggleAudio);
document.getElementById('btn-reset')?.addEventListener('click', () => truck.reset());

// About Dev menu tap toggle (clean toggle on touch, zero sticky focus/hover!)
const devMenuWrap = document.getElementById('dev-menu-wrap');
const devBadgeBtn = document.getElementById('dev-badge-btn');
if (devMenuWrap && devBadgeBtn) {
  const closeDevMenu = () => {
    devMenuWrap.classList.remove('open');
    devBadgeBtn.setAttribute('aria-expanded', 'false');
    devBadgeBtn.blur();
  };
  devBadgeBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const isOpen = devMenuWrap.classList.toggle('open');
    devBadgeBtn.setAttribute('aria-expanded', String(isOpen));
    if (!isOpen) devBadgeBtn.blur();
  });
  document.addEventListener('pointerdown', (e) => {
    if (devMenuWrap.classList.contains('open') && !devMenuWrap.contains(e.target)) {
      closeDevMenu();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && devMenuWrap.classList.contains('open')) closeDevMenu();
  });
}

// Pointer drag orbit in ORBIT camera mode (or gentle look-around in CHASE)
let dragActive = false;
let dragLastX = 0;
let dragLastY = 0;
let orbitYaw = 0.45;
let orbitPitch = 0.24;

canvas.addEventListener('pointerdown', (e) => {
  dragActive = true;
  dragLastX = e.clientX;
  dragLastY = e.clientY;
});
window.addEventListener('pointermove', (e) => {
  if (!dragActive) return;
  const dx = e.clientX - dragLastX;
  const dy = e.clientY - dragLastY;
  dragLastX = e.clientX;
  dragLastY = e.clientY;
  orbitYaw -= dx * 0.006;
  orbitPitch = THREE.MathUtils.clamp(orbitPitch + dy * 0.004, 0.08, 0.72);
});
window.addEventListener('pointerup', () => { dragActive = false; });

// --- Camera Rig (Zero-GC scratch vectors) ---
const camCurrentPos = new THREE.Vector3();
const camTargetPos = new THREE.Vector3();
const camLookAt = new THREE.Vector3();
const camSmoothLook = new THREE.Vector3();
let camInitialized = false;

function updateCamera(dt) {
  const mode = CAM_MODES[camModeIdx];
  const sinH = Math.sin(truck.heading);
  const cosH = Math.cos(truck.heading);

  const isPortrait = window.innerWidth / window.innerHeight < 0.78;
  const baseFov = isPortrait ? 66 : 56;
  const targetFov = mode === 'HOOD'
    ? (truck.isBoosting ? baseFov + 18 : baseFov + 10)
    : (truck.isBoosting ? baseFov + 10 : baseFov);
  if (Math.abs(camera.fov - targetFov) > 0.05) {
    camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-5 * dt));
    camera.updateProjectionMatrix();
  }

  if (mode === 'CHASE' || mode === 'LOW') {
    const dist = mode === 'LOW' ? 7.6 : 10.2;
    const height = mode === 'LOW' ? 2.65 : 4.25;
    // Slight camera lag behind drift angle for cinematic desert feel
    const driftSwing = truck.steerAngle * 0.55;
    const s = Math.sin(truck.heading - driftSwing);
    const c = Math.cos(truck.heading - driftSwing);

    camTargetPos.set(
      truck.position.x - s * dist,
      truck.position.y + height,
      truck.position.z - c * dist
    );
    // Keep camera safely above desert ground
    const groundY = getTerrainHeight(camTargetPos.x, camTargetPos.z);
    if (camTargetPos.y < groundY + 1.35) camTargetPos.y = groundY + 1.35;

    camLookAt.set(
      truck.position.x + sinH * 6.0,
      truck.position.y + 1.55,
      truck.position.z + cosH * 6.0
    );
  } else if (mode === 'HOOD') {
    camTargetPos.set(
      truck.position.x + sinH * 0.45,
      truck.position.y + 1.95,
      truck.position.z + cosH * 0.45
    );
    camLookAt.set(
      truck.position.x + sinH * 22.0,
      truck.position.y + 1.65 - truck.bodyPitch * 12.0,
      truck.position.z + cosH * 22.0
    );
  } else {
    // Cinematic Orbit Cam
    if (!dragActive) orbitYaw += dt * 0.16;
    const radius = 12.5;
    camTargetPos.set(
      truck.position.x + Math.sin(orbitYaw) * Math.cos(orbitPitch) * radius,
      truck.position.y + 1.6 + Math.sin(orbitPitch) * radius,
      truck.position.z + Math.cos(orbitYaw) * Math.cos(orbitPitch) * radius
    );
    const groundY = getTerrainHeight(camTargetPos.x, camTargetPos.z);
    if (camTargetPos.y < groundY + 1.2) camTargetPos.y = groundY + 1.2;
    camLookAt.set(truck.position.x, truck.position.y + 1.35, truck.position.z);
  }

  if (!camInitialized || mode === 'HOOD') {
    camCurrentPos.copy(camTargetPos);
    camSmoothLook.copy(camLookAt);
    camInitialized = true;
  } else {
    const posLerp = 1 - Math.exp(-6.5 * dt);
    const lookLerp = 1 - Math.exp(-9.0 * dt);
    camCurrentPos.lerp(camTargetPos, posLerp);
    camSmoothLook.lerp(camLookAt, lookLerp);
  }

  camera.position.copy(camCurrentPos);
  camera.lookAt(camSmoothLook);
}

// --- HUD Telemetry Update (throttled cleanly to 12Hz so DOM never causes frame drops!) ---
const COMPASS = ['S', 'SE', 'E', 'NE', 'N', 'NW', 'W', 'SW'];
let hudAccum = 0;

function updateHud(dt) {
  hudAccum += dt;
  if (hudAccum < 0.08) return;
  hudAccum = 0;

  const mph = Math.round(Math.abs(truck.speed) * 2.237);
  speedValEl.textContent = String(mph).padStart(2, '0');

  let gear = 'N';
  if (truck.speed < -0.5) gear = 'R';
  else if (mph > 52) gear = '4';
  else if (mph > 34) gear = '3';
  else if (mph > 16) gear = '2';
  else if (mph > 1) gear = '1';
  gearValEl.textContent = gear;

  boostFillEl.style.transform = `scaleX(${truck.boost.toFixed(3)})`;

  const normAng = ((truck.heading % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const idx = Math.round((normAng / (Math.PI * 2)) * 8) % 8;
  headingValEl.textContent = COMPASS[idx];
}

// --- Resize Handler ---
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// --- Main Render Loop ---
let prevTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min((now - prevTime) / 1000, 0.05);
  prevTime = now;

  truck.update(dt, input);
  dust.update(dt, truck);
  tracks.update(truck);
  env.update(dt, truck.position);
  updateCamera(dt);
  audio.update(truck);
  updateHud(dt);

  renderer.render(scene, camera);

  // Lightweight read-only debug telemetry for automated QA
  window.__MV_STATE__ = {
    x: +truck.position.x.toFixed(1),
    y: +truck.position.y.toFixed(1),
    z: +truck.position.z.toFixed(1),
    mph: Math.round(Math.abs(truck.speed) * 2.237),
    tod: env.currentPreset,
    cam: CAM_MODES[camModeIdx],
    calls: renderer.info.render.calls,
    tris: renderer.info.render.triangles,
  };
}

// Pre-warm one frame then reveal smoothly
updateCamera(0.016);
renderer.render(scene, camera);
loaderFill.style.width = '100%';
loaderStatus.textContent = 'READY TO DRIVE';
setTimeout(() => loaderEl.classList.add('hidden'), 120);

requestAnimationFrame(animate);
