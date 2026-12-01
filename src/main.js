import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { initLobby } from './lobby.js';

// ================= 1. SOUND SYNTHESIZER =================
let sfxEnabled = true;
const AudioCtx = window.AudioContext || window.webkitAudioContext;
let audioCtx = null;
function initAudio() { if (!audioCtx) audioCtx = new AudioCtx(); if (audioCtx.state === 'suspended') audioCtx.resume(); }
function playTone(type, f1, f2, dur, vol = 0.2) {
  if (!sfxEnabled) return; initAudio();
  const now = audioCtx.currentTime, osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
  osc.type = type; osc.frequency.setValueAtTime(f1, now); osc.frequency.exponentialRampToValueAtTime(f2, now + dur);
  gain.gain.setValueAtTime(vol, now); gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
  osc.connect(gain); gain.connect(audioCtx.destination); osc.start(now); osc.stop(now + dur + 0.02);
}

// ================= LAUNCH PLAY BUTTON (FULLSCREEN + LANDSCAPE) =================
const launchOverlay = document.getElementById('launchOverlay');
const launchPlayBtn = document.getElementById('launchPlayBtn');

launchPlayBtn.addEventListener('click', async () => {
  initAudio();
  const docEl = document.documentElement;
  try {
    if (docEl.requestFullscreen) {
      await docEl.requestFullscreen({ navigationUI: 'hide' });
    } else if (docEl.webkitRequestFullscreen) {
      await docEl.webkitRequestFullscreen();
    }
  } catch (err) {
    console.warn('Fullscreen request blocked:', err);
  }

  try {
    if (screen.orientation && screen.orientation.lock) {
      await screen.orientation.lock('landscape');
    }
  } catch (err) {
    console.warn('Landscape lock unsupported:', err);
  }

  launchOverlay.style.display = 'none';
});

// ================= 2. RENDERER & REALISTIC LIGHTING =================
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0f1726);
scene.fog = new THREE.FogExp2(0x0f1726, 0.022);

const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.01, 1000);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;
document.body.appendChild(renderer.domElement);

let ultraGraphics = true;
function toggleGraphics() {
  ultraGraphics = !ultraGraphics; renderer.setPixelRatio(ultraGraphics ? Math.min(window.devicePixelRatio, 2) : 1);
  renderer.shadowMap.enabled = ultraGraphics; return ultraGraphics ? 'ULTRA' : 'SMOOTH';
}

// Realistic 3-Point Lobby + Battle Lights
const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.85); scene.add(hemiLight);
const sun = new THREE.DirectionalLight(0xfff4e0, 1.8); sun.position.set(60, 95, 45); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); sun.shadow.camera.left = -90; sun.shadow.camera.right = 90; sun.shadow.camera.top = 90; sun.shadow.camera.bottom = -90; scene.add(sun);
const lobbyRimLight = new THREE.SpotLight(0x38bdf8, 4.5, 16, Math.PI / 4, 0.5); lobbyRimLight.position.set(-2.6, 3.2, -2.4); scene.add(lobbyRimLight);
const lobbyFill = new THREE.DirectionalLight(0xffedd5, 1.15); lobbyFill.position.set(3.5, 6, 5); scene.add(lobbyFill);

// ================= 3. REALISTIC LOBBY STAGE & BATTLE MAP =================
const lobbyStage = new THREE.Group();
const podium = new THREE.Mesh(
  new THREE.CylinderGeometry(1.65, 2.0, 0.24, 32),
  new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.85, roughness: 0.22 })
);
podium.position.y = -0.12; podium.receiveShadow = true;

const glowRing = new THREE.Mesh(
  new THREE.TorusGeometry(1.7, 0.035, 16, 64),
  new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
);
glowRing.rotation.x = Math.PI / 2; glowRing.position.y = 0.01;

const floorDisc = new THREE.Mesh(
  new THREE.CircleGeometry(14, 48),
  new THREE.MeshStandardMaterial({ color: 0x0b1120, metalness: 0.6, roughness: 0.35 })
);
floorDisc.rotation.x = -Math.PI / 2; floorDisc.position.y = -0.24; floorDisc.receiveShadow = true;

const portalPrism = new THREE.Mesh(
  new THREE.OctahedronGeometry(1.8, 0),
  new THREE.MeshStandardMaterial({ color: 0x3b82f6, emissive: 0x1d4ed8, emissiveIntensity: 0.7, roughness: 0.15, metalness: 0.7, transparent: true, opacity: 0.38 })
);
portalPrism.position.set(0, 2.2, -4.2);
lobbyStage.add(podium, glowRing, floorDisc, portalPrism);
scene.add(lobbyStage);

const battleMap = new THREE.Group(); battleMap.visible = false; scene.add(battleMap);
const obstacles = [], glooWalls = [], mapSurfaces = [];
const gltfLoader = new GLTFLoader();

// ================= 4. MAP DOWNLOAD WITH PROGRESS (MOBILE GATE) =================
let isMapDownloaded = false;
let mobileMode = 'ontouchstart' in window || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

const mapDownloadBox = document.getElementById('mapDownloadBox');
const downloadMapBtn = document.getElementById('downloadMapBtn');
const mapProgressFill = document.getElementById('mapProgressFill');
const mapProgressText = document.getElementById('mapProgressText');
const startMatchBtn = document.getElementById('startMatchBtn');

async function downloadAndLoadMap() {
  if (isMapDownloaded) return;
  downloadMapBtn.disabled = true;
  mapProgressText.textContent = 'Connecting...';

  try {
    const response = await fetch('/map/source/your_map.glb');
    const totalBytes = Number(response.headers.get('Content-Length')) || 54079840;
    const reader = response.body.getReader();
    const chunks = [];
    let receivedBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      receivedBytes += value.length;

      const percent = Math.min(100, Math.round((receivedBytes / totalBytes) * 100));
      const mbDone = (receivedBytes / (1024 * 1024)).toFixed(1);
      const mbTotal = (totalBytes / (1024 * 1024)).toFixed(1);

      mapProgressFill.style.width = `${percent}%`;
      mapProgressText.textContent = `Downloading Map: ${percent}% (${mbDone} / ${mbTotal} MB)`;
    }

    mapProgressText.textContent = 'Building 3D Map...';
    const blob = new Blob(chunks, { type: 'model/gltf-binary' });
    const blobUrl = URL.createObjectURL(blob);

    gltfLoader.load(blobUrl, (gltf) => {
      const object = gltf.scene;
      object.scale.setScalar(1);
      object.position.set(0, 0, 0);
      object.traverse((child) => {
        if (child.isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
          mapSurfaces.push(child);
        }
      });
      battleMap.add(object);
      URL.revokeObjectURL(blobUrl);

      isMapDownloaded = true;
      mapProgressFill.style.width = '100%';
      mapProgressText.textContent = 'Map Ready!';
      downloadMapBtn.style.display = 'none';
      startMatchBtn.disabled = false;
      startMatchBtn.classList.add('start-ready');
      setTimeout(() => { mapDownloadBox.style.display = 'none'; }, 1200);
    });
  } catch (error) {
    console.error('GLB Map failed:', error);
    mapProgressText.textContent = 'Download failed. Tap to retry.';
    downloadMapBtn.disabled = false;
  }
}

if (mobileMode) {
  mapDownloadBox.style.display = 'flex';
  startMatchBtn.disabled = true;
  startMatchBtn.classList.remove('start-ready');
  downloadMapBtn.addEventListener('click', downloadAndLoadMap);
} else {
  // Desktop auto-loads map in background
  startMatchBtn.classList.add('start-ready');
  downloadAndLoadMap();
}

// ================= 5. ANIMATED CHARACTER LOADER (NORMAL LOBBY SIZE) =================
let playerTemplate = null;
let animations = { idle: null, run: null };
const BATTLE_CHARACTER_SCALE = 0.1;
const LOBBY_CHARACTER_SCALE = 1.0; // Normal human size on the lobby podium

function applyCharacterScale(group, inLobby) {
  if (!group) return;
  const s = inLobby ? LOBBY_CHARACTER_SCALE : BATTLE_CHARACTER_SCALE;
  group.scale.set(s, s, s);
}

gltfLoader.load('/models/Soldier.glb', (gltf) => {
  playerTemplate = gltf.scene;

  if (gltf.animations && gltf.animations.length > 0) {
    gltf.animations.forEach((clip) => {
      const name = clip.name.toLowerCase();
      if (name.includes('run')) animations.run = clip;
      if (name.includes('idle')) animations.idle = clip;
    });
  }

  const playerGroup = createCharacterInstance(0x1e88e5, true);
  playerModel.group = playerGroup;
  playerModel.muzzle = playerGroup.userData.muzzle;
  applyCharacterScale(playerModel.group, player.inLobby);
  scene.add(playerModel.group);
}, undefined, () => {
  const fallback = buildFallbackCharacter(0x1e88e5);
  playerModel.group = fallback.group;
  playerModel.muzzle = fallback.muzzle;
  applyCharacterScale(playerModel.group, player.inLobby);
  scene.add(playerModel.group);
});

function createCharacterInstance(color, forLobby = false) {
  const group = new THREE.Group();

  if (playerTemplate) {
    const clone = cloneSkeleton(playerTemplate);
    clone.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true; child.receiveShadow = true;
        const newMat = child.material.clone();
        if (color === 0xc62828) newMat.color.setHex(0xffaaaa);
        else if (color === 0x1e88e5) newMat.color.setHex(0xaaaaFF);
        child.material = newMat;
        child.userData.part = child.name.toLowerCase().includes('head') ? 'head' : 'body';
      }
    });

    group.add(clone);

    const muzzle = new THREE.Object3D();
    muzzle.position.set(0.2, 1.2, -0.5);
    group.add(muzzle);

    const mixer = new THREE.AnimationMixer(clone);
    let idleAction = null, runAction = null;

    if (animations.idle) { idleAction = mixer.clipAction(animations.idle); idleAction.play(); }
    if (animations.run) { runAction = mixer.clipAction(animations.run); runAction.play(); runAction.setEffectiveWeight(0); }

    group.userData = { mixer, idleAction, runAction, muzzle };
    applyCharacterScale(group, forLobby);
  } else {
    const fallback = buildFallbackCharacter(color);
    group.add(fallback.group);
    group.userData = { muzzle: fallback.muzzle };
  }

  return group;
}

function buildFallbackCharacter(shirtColor) {
  const group = new THREE.Group();
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.86, 0.36), new THREE.MeshStandardMaterial({ color: shirtColor }));
  torso.position.y = 1.24; torso.userData = { part: 'body' };
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), new THREE.MeshStandardMaterial({ color: 0xf1c29b }));
  head.position.y = 1.88; head.userData = { part: 'head' };
  const muzzle = new THREE.Object3D(); muzzle.position.set(0.3, 1.3, -0.5);
  group.add(torso, head, muzzle);
  return { group, muzzle };
}

const playerModel = { group: new THREE.Group(), muzzle: null };
const player = {
  name: 'PLAYER_01', pos: new THREE.Vector3(0, 0, 0), velY: 0, yaw: 0, pitch: 0,
  hp: 200, kills: 0, weaponIdx: 0, glooCount: 3, medCount: 2,
  isHealing: false, healTimer: 0, isGrounded: true, isCrouching: false, isScoped: false,
  inLobby: true, isPlaying: false, isGameOver: false, mouseDown: false, lastShot: 0, radius: 0.15, isMoving: false
};

let selectedBotCount = 8;
const joyInput = { x: 0, y: 0, isSprinting: false };
let manualSprint = false;

// ================= 6. WEAPONS & BOTS =================
const WEAPONS = [
  { name: 'AK-47', mag: 30, ammo: 30, dmg: 34, headDmg: 115, rate: 0.12, auto: true, pellets: 1, spread: 0.008, scopeFov: 44, color: 0x222222, len: 0.82 },
  { name: 'M1887', mag: 2, ammo: 2, dmg: 26, headDmg: 55, rate: 0.55, auto: false, pellets: 6, spread: 0.065, scopeFov: 56, color: 0x5d4037, len: 0.68 },
  { name: 'AWM', mag: 5, ammo: 5, dmg: 150, headDmg: 300, rate: 1.15, auto: false, pellets: 1, spread: 0.001, scopeFov: 16, color: 0x2e7d32, len: 1.18 }
];

const bots = [];
const botNames = ['RAISTAR_BOT', 'AJJU_AI', 'SHADOW_99', 'VIPER_FF', 'GHOST_X', 'KING_BR', 'SNIPER_07', 'TITAN_AI'];

function spawnBots(count) {
  bots.forEach((b) => battleMap.remove(b.model.group));
  bots.length = 0;
  for (let i = 0; i < count; i++) {
    const group = createCharacterInstance(0xc62828, false);
    let bx, bz;
    do { bx = (Math.random() - 0.5) * 150; bz = (Math.random() - 0.5) * 150; } while (Math.hypot(bx, bz) < 30);
    group.position.set(bx, 0, bz);
    battleMap.add(group);
    bots.push({
      name: botNames[i % botNames.length],
      model: { group, mixer: group.userData.mixer, idleAction: group.userData.idleAction, runAction: group.userData.runAction, muzzle: group.userData.muzzle },
      hp: 200,
      dir: new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5).normalize(),
      lastShot: 0
    });
  }
}

// ================= 7. TEAMMATES =================
let teammateModels = [];
export function applySquad(squad) {
  teammateModels.forEach((m) => scene.remove(m.group));
  teammateModels = [];
  const count = squad === 'solo' ? 0 : squad === 'duo' ? 1 : 3;
  const offsets = [[-1.5, 0], [1.5, 0], [0, -1.5]];
  for (let i = 0; i < count; i++) {
    const group = createCharacterInstance(0x1e88e5, true);
    group.position.set(offsets[i][0], 0, offsets[i][1]);
    scene.add(group);
    teammateModels.push({ group });
  }
}

// ================= 8. CONTROLS & SETUP =================
const lobbyEl = document.getElementById('lobby'), hudEl = document.getElementById('hud'), overlayEl = document.getElementById('overlay'), mobileControlsEl = document.getElementById('mobileControls');
function updateMobileUI() { mobileControlsEl.style.display = mobileMode && !player.inLobby ? 'block' : 'none'; }

function setEnvironment(inLobby) {
  lobbyStage.visible = inLobby; battleMap.visible = !inLobby; lobbyRimLight.visible = inLobby; lobbyFill.visible = inLobby;
  scene.background.setHex(inLobby ? 0x0f1726 : 0x7ec0ee); scene.fog.color.setHex(inLobby ? 0x0f1726 : 0x7ec0ee);
  scene.fog.density = inLobby ? 0.022 : 0.0055;
  applyCharacterScale(playerModel.group, inLobby);
}
setEnvironment(true);

function startMatch(botCount = 8) {
  initAudio(); selectedBotCount = botCount;
  player.name = document.getElementById('playerNameInput').value.trim() || 'PLAYER_01';
  player.inLobby = false; setEnvironment(false);
  lobbyEl.style.display = 'none'; hudEl.style.display = 'block'; overlayEl.style.display = 'none';
  resetGame(); updateMobileUI();
  if (mobileMode) player.isPlaying = true; else document.body.requestPointerLock();
}

initLobby({ playerModel, WEAPONS, startMatch, toggleSound: () => (sfxEnabled = !sfxEnabled), toggleMobile: () => { mobileMode = !mobileMode; updateMobileUI(); }, toggleGraphics });
document.getElementById('playBtn').onclick = () => { if (player.isGameOver) resetGame(); overlayEl.style.display = 'none'; if (mobileMode) player.isPlaying = true; else document.body.requestPointerLock(); };
document.getElementById('backLobbyBtn').onclick = () => { player.inLobby = true; player.isPlaying = false; player.pos.set(0, 0, 0); player.yaw = 0; setEnvironment(true); overlayEl.style.display = 'none'; hudEl.style.display = 'none'; lobbyEl.style.display = 'block'; };

const keys = {};
const crosshair = document.getElementById('crosshair'), sniperScope = document.getElementById('sniperScope'), stanceText = document.getElementById('stanceText');

function selectWeapon(idx) { player.weaponIdx = idx; const w = WEAPONS[idx]; document.getElementById('weaponName').textContent = w.name; for (let i = 0; i < 3; i++) document.getElementById(`slot${i}`).classList.toggle('active', i === idx); updateScopeVisuals(); updateHUD(); }
for (let i = 0; i < 3; i++) document.getElementById(`slot${i}`).onclick = () => selectWeapon(i);

function updateScopeVisuals() {
  const isAWM = player.weaponIdx === 2;
  sniperScope.style.display = player.isScoped && isAWM ? 'block' : 'none';
  crosshair.style.display = player.isScoped && isAWM ? 'none' : 'flex';
  if (playerModel.group) playerModel.group.visible = !(player.isScoped && isAWM);
  crosshair.classList.toggle('scoped', player.isScoped);
}

function deployGlooWall() {
  if (player.glooCount <= 0 || !player.isPlaying) return;
  player.glooCount--; playTone('sine', 220, 600, 0.14);
  const pos = player.pos.clone().addScaledVector(new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw)), 1.0); pos.y += 0.2;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.8, 0.2), new THREE.MeshStandardMaterial({ color: 0x80deea, emissive: 0x00acc1, emissiveIntensity: 0.3 }));
  mesh.position.copy(pos); mesh.rotation.y = player.yaw; mesh.castShadow = true; mesh.userData = { isObstacle: true, isGloo: true };
  battleMap.add(mesh); glooWalls.push({ mesh, box: new THREE.Box3().setFromObject(mesh), hp: 350 }); updateHUD();
}
function startMedkit() { if (player.medCount <= 0 || player.hp >= 200 || player.isHealing || !player.isPlaying) return; player.isHealing = true; player.healTimer = 0; document.getElementById('healBarBox').style.display = 'block'; }
function cancelMedkit() { player.isHealing = false; player.healTimer = 0; document.getElementById('healBarBox').style.display = 'none'; }

window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'KeyM' && !player.inLobby) { mobileMode = !mobileMode; updateMobileUI(); }
  if (!player.isPlaying) return;
  if (e.code === 'Digit1') selectWeapon(0); if (e.code === 'Digit2') selectWeapon(1); if (e.code === 'Digit3') selectWeapon(2);
  if (e.code === 'KeyG') deployGlooWall(); if (e.code === 'KeyH') startMedkit();
  if (e.code === 'KeyR') { WEAPONS[player.weaponIdx].ammo = WEAPONS[player.weaponIdx].mag; updateHUD(); }
  if (e.code === 'KeyC') { player.isCrouching = !player.isCrouching; stanceText.textContent = player.isCrouching ? 'CROUCH' : 'STAND'; }
});
window.addEventListener('keyup', (e) => (keys[e.code] = false));
window.addEventListener('contextmenu', (e) => e.preventDefault());

document.addEventListener('pointerlockchange', () => {
  if (player.inLobby || mobileMode) return;
  player.isPlaying = document.pointerLockElement === document.body;
  if (!player.isGameOver) { document.getElementById('overlayTitle').textContent = 'PAUSED'; document.getElementById('playBtn').textContent = 'RESUME'; overlayEl.style.display = player.isPlaying ? 'none' : 'flex'; }
});
document.addEventListener('mousemove', (e) => {
  if (!player.isPlaying || mobileMode) return;
  const sens = player.isScoped ? (player.weaponIdx === 2 ? 0.0005 : 0.0012) : 0.0022;
  player.yaw -= e.movementX * sens; player.pitch = Math.max(-0.85, Math.min(0.85, player.pitch - e.movementY * sens));
});
window.addEventListener('mousedown', (e) => { if (!player.isPlaying || mobileMode) return; if (e.button === 2) { player.isScoped = true; updateScopeVisuals(); } if (e.button === 0) { player.mouseDown = true; tryShoot(); } });
window.addEventListener('mouseup', (e) => { if (e.button === 2) { player.isScoped = false; updateScopeVisuals(); } if (e.button === 0) player.mouseDown = false; });

// ================= MOBILE CONTROLS (SPRINT + DRAGGABLE FIRE) =================
const joyZone = document.getElementById('joyZone'), joyKnob = document.getElementById('joyKnob');
let joyCenter = null, joyTouchId = null, lastTouchAim = null, aimTouchId = null;

joyZone.addEventListener('touchstart', (e) => {
  e.preventDefault();
  const t = e.changedTouches[0];
  joyTouchId = t.identifier;
  const r = joyZone.getBoundingClientRect();
  joyCenter = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}, { passive: false });

joyZone.addEventListener('touchmove', (e) => {
  e.preventDefault();
  if (!joyCenter) return;
  for (const t of e.changedTouches) {
    if (t.identifier === joyTouchId) {
      let dx = t.clientX - joyCenter.x, dy = t.clientY - joyCenter.y;
      const dist = Math.hypot(dx, dy);
      joyInput.isSprinting = dist > 32;
      if (dist > 40) { dx = (dx / dist) * 40; dy = (dy / dist) * 40; }
      joyKnob.style.transform = `translate(${dx}px,${dy}px)`;
      joyInput.x = dx / 40;
      joyInput.y = dy / 40;
    }
  }
}, { passive: false });

function resetJoy(e) {
  for (const t of e.changedTouches) {
    if (t.identifier === joyTouchId) {
      joyTouchId = null;
      joyKnob.style.transform = 'translate(0,0)';
      joyInput.x = 0; joyInput.y = 0;
      joyInput.isSprinting = false;
    }
  }
}
joyZone.addEventListener('touchend', resetJoy);
joyZone.addEventListener('touchcancel', resetJoy);

// Aim zone
document.getElementById('aimZone').addEventListener('touchstart', (e) => {
  const t = e.changedTouches[0];
  aimTouchId = t.identifier;
  lastTouchAim = { x: t.clientX, y: t.clientY };
});

document.getElementById('aimZone').addEventListener('touchmove', (e) => {
  if (!lastTouchAim || !player.isPlaying) return;
  for (const t of e.changedTouches) {
    if (t.identifier === aimTouchId) {
      const sens = player.isScoped ? 0.003 : 0.005;
      player.yaw -= (t.clientX - lastTouchAim.x) * sens;
      player.pitch = Math.max(-0.85, Math.min(0.85, player.pitch - (t.clientY - lastTouchAim.y) * sens));
      lastTouchAim = { x: t.clientX, y: t.clientY };
    }
  }
});

// Dedicated Sprint Toggle Button
const mSprintBtn = document.getElementById('mSprint');
mSprintBtn.addEventListener('touchstart', (e) => {
  e.preventDefault();
  manualSprint = !manualSprint;
  mSprintBtn.classList.toggle('active', manualSprint);
}, { passive: false });

// Draggable Fire Button (Free Fire-style drag aim while shooting)
const mFireBtn = document.getElementById('mFire');
let fireTouchId = null;
let lastFireTouch = null;

mFireBtn.addEventListener('touchstart', (e) => {
  e.preventDefault();
  const t = e.changedTouches[0];
  fireTouchId = t.identifier;
  lastFireTouch = { x: t.clientX, y: t.clientY };
  player.mouseDown = true;
  mFireBtn.classList.add('firing');
  tryShoot();
}, { passive: false });

mFireBtn.addEventListener('touchmove', (e) => {
  e.preventDefault();
  if (!lastFireTouch || !player.isPlaying) return;
  for (const t of e.changedTouches) {
    if (t.identifier === fireTouchId) {
      const sens = player.isScoped ? 0.003 : 0.0055;
      player.yaw -= (t.clientX - lastFireTouch.x) * sens;
      player.pitch = Math.max(-0.85, Math.min(0.85, player.pitch - (t.clientY - lastFireTouch.y) * sens));
      lastFireTouch = { x: t.clientX, y: t.clientY };
    }
  }
}, { passive: false });

function stopFireTouch(e) {
  for (const t of e.changedTouches) {
    if (t.identifier === fireTouchId) {
      fireTouchId = null;
      lastFireTouch = null;
      player.mouseDown = false;
      mFireBtn.classList.remove('firing');
    }
  }
}
mFireBtn.addEventListener('touchend', stopFireTouch);
mFireBtn.addEventListener('touchcancel', stopFireTouch);

document.getElementById('mScope').addEventListener('touchstart', (e) => { e.preventDefault(); player.isScoped = !player.isScoped; updateScopeVisuals(); });
document.getElementById('mJump').addEventListener('touchstart', (e) => { e.preventDefault(); if (player.isGrounded) { player.velY = 0.6; player.isGrounded = false; } });
document.getElementById('mCrouch').addEventListener('touchstart', (e) => { e.preventDefault(); player.isCrouching = !player.isCrouching; stanceText.textContent = player.isCrouching ? 'CROUCH' : 'STAND'; });
document.getElementById('mGloo').addEventListener('touchstart', (e) => { e.preventDefault(); deployGlooWall(); });
document.getElementById('mMed').addEventListener('touchstart', (e) => { e.preventDefault(); startMedkit(); });
document.getElementById('mReload').addEventListener('touchstart', (e) => { e.preventDefault(); WEAPONS[player.weaponIdx].ammo = WEAPONS[player.weaponIdx].mag; updateHUD(); });

// ================= 9. COMBAT & GROUND RAYCAST =================
const raycaster = new THREE.Raycaster(), camRay = new THREE.Raycaster(), botRay = new THREE.Raycaster(), groundRay = new THREE.Raycaster(), wallRay = new THREE.Raycaster();
const hitMarker = document.getElementById('hitMarker'), damageContainer = document.getElementById('damageContainer'), killFeed = document.getElementById('killFeed'), miniCtx = document.getElementById('minimap').getContext('2d');

function getGroundHeight(x, z, currentY) {
  const offsets = [ new THREE.Vector3(x, currentY + 0.2, z), new THREE.Vector3(x - 0.1, currentY + 0.2, z - 0.1), new THREE.Vector3(x + 0.1, currentY + 0.2, z + 0.1) ];
  let highestFloor = -100;
  for (let i = 0; i < offsets.length; i++) {
    groundRay.set(offsets[i], new THREE.Vector3(0, -1, 0));
    const hits = groundRay.intersectObjects(mapSurfaces, true);
    if (hits.length > 0 && hits[0].point.y > highestFloor) highestFloor = hits[0].point.y;
  }
  return highestFloor > -100 ? highestFloor : 0;
}

function addKillFeed(k, v, w) { const el = document.createElement('div'); el.className = 'kill-msg'; el.innerHTML = `${k} [${w}] <span>${v}</span>`; killFeed.appendChild(el); setTimeout(() => el.remove(), 4000); }
function spawnTracer(s, e, c = 0xffee58) { const g = new THREE.BufferGeometry().setFromPoints([s, e]), m = new THREE.LineBasicMaterial({ color: c }), l = new THREE.Line(g, m); scene.add(l); setTimeout(() => { scene.remove(l); g.dispose(); m.dispose(); }, 60); }
function showDamageNumber(pos, dmg, head) {
  const v = pos.clone().project(camera); if (v.z > 1) return;
  const el = document.createElement('div'); el.className = `dmg-num ${head ? 'dmg-head' : 'dmg-body'}`; el.textContent = dmg;
  el.style.left = `${(v.x * 0.5 + 0.5) * window.innerWidth}px`; el.style.top = `${(-v.y * 0.5 + 0.5) * window.innerHeight}px`; damageContainer.appendChild(el); setTimeout(() => el.remove(), 700);
}
function damageGlooWall(mesh, dmg) { const idx = glooWalls.findIndex((g) => g.mesh === mesh); if (idx === -1) return; glooWalls[idx].hp -= dmg; if (glooWalls[idx].hp <= 0) { battleMap.remove(glooWalls[idx].mesh); glooWalls.splice(idx, 1); } }

function tryShoot() {
  const now = performance.now() / 1000, w = WEAPONS[player.weaponIdx];
  if (now - player.lastShot < w.rate || w.ammo <= 0 || player.hp <= 0) return;
  if (player.isHealing) cancelMedkit();
  player.lastShot = now; w.ammo--; updateHUD();
  playTone(w.name === 'AWM' ? 'sawtooth' : w.name === 'M1887' ? 'square' : 'triangle', w.name === 'AWM' ? 190 : 250, 45, w.name === 'AWM' ? 0.25 : 0.1);

  if (playerModel.muzzle) playerModel.muzzle.visible = true;
  setTimeout(() => { if(playerModel.muzzle) playerModel.muzzle.visible = false; }, 50);
  const muzzleWorld = new THREE.Vector3(); if (playerModel.muzzle) playerModel.muzzle.getWorldPosition(muzzleWorld); else muzzleWorld.copy(player.pos);

  const shootables = [...obstacles, ...glooWalls.map((g) => g.mesh), ...mapSurfaces];
  bots.forEach((b) => { if (b.hp > 0) shootables.push(...b.model.group.children); });

  for (let p = 0; p < w.pellets; p++) {
    const sx = (Math.random() - 0.5) * (player.isScoped ? w.spread * 0.3 : w.spread), sy = (Math.random() - 0.5) * (player.isScoped ? w.spread * 0.3 : w.spread);
    raycaster.setFromCamera(new THREE.Vector2(sx, sy), camera);
    const hits = raycaster.intersectObjects(shootables, true);
    if (hits.length > 0) {
      const hit = hits[0]; spawnTracer(muzzleWorld, hit.point);
      if (hit.object.userData.isGloo) { damageGlooWall(hit.object, w.dmg); continue; }
      const isHead = hit.object.userData.part === 'head', dmg = isHead ? w.headDmg : w.dmg;
      playTone('sine', isHead ? 1150 : 520, isHead ? 900 : 400, 0.1, 0.16);
      hitMarker.style.borderColor = isHead ? '#ff1744' : '#ffffff'; hitMarker.style.opacity = '1'; setTimeout(() => (hitMarker.style.opacity = '0'), 110); showDamageNumber(hit.point, dmg, isHead);
      const bot = bots.find((b) => { let obj = hit.object; while (obj) { if (obj === b.model.group) return true; obj = obj.parent; } return false; });
      if (bot && bot.hp > 0) { bot.hp -= dmg; if (bot.hp <= 0) { battleMap.remove(bot.model.group); player.kills++; addKillFeed(player.name, bot.name, w.name); updateHUD(); if (bots.every((b) => b.hp <= 0)) endGame(true); } }
    } else spawnTracer(muzzleWorld, raycaster.ray.origin.clone().addScaledVector(raycaster.ray.direction, 130));
  }
}

function drawMinimap() {
  miniCtx.clearRect(0, 0, 150, 150);
  miniCtx.fillStyle = '#ff3b3b'; bots.forEach((b) => { if (b.hp > 0) { miniCtx.beginPath(); miniCtx.arc(75 + b.model.group.position.x * 0.62, 75 + b.model.group.position.z * 0.62, 3, 0, Math.PI * 2); miniCtx.fill(); } });
  miniCtx.save(); miniCtx.translate(75 + player.pos.x * 0.62, 75 + player.pos.z * 0.62); miniCtx.rotate(-player.yaw); miniCtx.fillStyle = '#ffae00'; miniCtx.beginPath(); miniCtx.moveTo(0, -6); miniCtx.lineTo(-4, 5); miniCtx.lineTo(4, 5); miniCtx.closePath(); miniCtx.fill(); miniCtx.restore();
}

function endGame(won) {
  player.isGameOver = true; player.isPlaying = false; if (document.pointerLockElement) document.exitPointerLock();
  document.getElementById('overlayTitle').textContent = won ? 'BOOYAH!' : 'ELIMINATED'; document.getElementById('overlayTitle').style.color = won ? '#ffae00' : '#ff3b3b';
  document.getElementById('overlaySub').textContent = `${player.name} | Kills: ${player.kills}`; document.getElementById('playBtn').textContent = 'PLAY AGAIN'; overlayEl.style.display = 'flex';
}
function resetGame() {
  player.pos.set(0, 0, 0); player.hp = 200; player.kills = 0; player.glooCount = 3; player.medCount = 2; player.isGameOver = false;
  player.pos.y = getGroundHeight(player.pos.x, player.pos.z, 5); WEAPONS.forEach((w) => (w.ammo = w.mag));
  glooWalls.forEach((g) => battleMap.remove(g.mesh)); glooWalls.length = 0; spawnBots(selectedBotCount); selectWeapon(0); updateHUD();
}

function collidesWithWall(x, z, currentY) {
  if (Math.abs(x) > 300 || Math.abs(z) > 300) return true;
  const rays = [ new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1) ];
  const origin = new THREE.Vector3(x, currentY + 0.1, z);
  for (let i = 0; i < rays.length; i++) {
    wallRay.set(origin, rays[i]);
    const hits = wallRay.intersectObjects(mapSurfaces, true);
    if (hits.length > 0 && hits[0].distance < player.radius) return true;
  }
  return false;
}

function updateHUD() {
  const w = WEAPONS[player.weaponIdx];
  document.getElementById('hpText').textContent = Math.ceil(player.hp); document.getElementById('hpFill').style.width = `${(player.hp / 200) * 100}%`;
  document.getElementById('ammoText').textContent = w.ammo; document.getElementById('magText').textContent = w.mag;
  document.getElementById('glooCount').textContent = player.glooCount; document.getElementById('medCount').textContent = player.medCount;
  document.getElementById('killCount').textContent = player.kills; document.getElementById('aliveCount').textContent = bots.filter((b) => b.hp > 0).length + 1;
}

const clock = new THREE.Clock();
let idleTimer = 0;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05), now = performance.now() / 1000;

  if (player.inLobby) {
    if (playerModel.group) {
      idleTimer += dt; const breath = Math.sin(idleTimer * 1.6) * 0.012;
      playerModel.group.position.set(0, breath, 0); playerModel.group.rotation.y = Math.PI;
      if (playerModel.group.userData.mixer) playerModel.group.userData.mixer.update(dt);
    }
    portalPrism.rotation.y = -now * 0.25;
    camera.fov = 48; camera.updateProjectionMatrix();
    camera.position.set(0, 1.35, 3.2); camera.lookAt(0, 0.95, 0);
    renderer.render(scene, camera); return;
  }

  if (player.isPlaying && playerModel.group) {
    if (player.mouseDown && WEAPONS[player.weaponIdx].auto) tryShoot();
    if (player.isHealing) {
      player.healTimer += dt; document.getElementById('healFill').style.width = `${(player.healTimer / 2.5) * 100}%`;
      if (player.healTimer >= 2.5) { player.hp = Math.min(200, player.hp + 75); player.medCount--; cancelMedkit(); updateHUD(); }
    }

    // SPRINT SYSTEM (Keyboard Shift OR Joystick Push OR Mobile Sprint Button)
    let speed = 0.8;
    const isSprinting = keys['ShiftLeft'] || joyInput.isSprinting || manualSprint;
    if (isSprinting && !player.isCrouching && !player.isScoped && !player.isHealing) speed = 1.45;
    if (player.isCrouching || player.isScoped || player.isHealing) speed = 0.4;

    const forward = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw)), right = new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw)), move = new THREE.Vector3();
    if (keys['KeyW']) move.add(forward); if (keys['KeyS']) move.sub(forward); if (keys['KeyA']) move.sub(right); if (keys['KeyD']) move.add(right);
    if (Math.abs(joyInput.x) > 0.1 || Math.abs(joyInput.y) > 0.1) { move.addScaledVector(forward, -joyInput.y); move.addScaledVector(right, joyInput.x); }
    else if (manualSprint) { move.add(forward); }

    if (move.lengthSq() > 0) {
      move.normalize().multiplyScalar(speed * dt);
      if (!collidesWithWall(player.pos.x + move.x, player.pos.z, player.pos.y)) player.pos.x += move.x;
      if (!collidesWithWall(player.pos.x, player.pos.z + move.z, player.pos.y)) player.pos.z += move.z;

      if (playerModel.group.userData.mixer) {
        if (playerModel.group.userData.idleAction) playerModel.group.userData.idleAction.setEffectiveWeight(0);
        if (playerModel.group.userData.runAction) playerModel.group.userData.runAction.setEffectiveWeight(1);
      }
    } else {
      if (playerModel.group.userData.mixer) {
        if (playerModel.group.userData.idleAction) playerModel.group.userData.idleAction.setEffectiveWeight(1);
        if (playerModel.group.userData.runAction) playerModel.group.userData.runAction.setEffectiveWeight(0);
      }
    }

    if (playerModel.group.userData.mixer) playerModel.group.userData.mixer.update(dt);

    if (keys['Space'] && player.isGrounded) { player.velY = 0.6; player.isGrounded = false; player.isCrouching = false; stanceText.textContent = 'STAND'; }
    player.velY -= 2.2 * dt; player.pos.y += player.velY * dt;

    const groundY = getGroundHeight(player.pos.x, player.pos.z, player.pos.y);
    if (player.pos.y <= groundY) { player.pos.y = groundY; player.velY = 0; player.isGrounded = true; }

    playerModel.group.position.copy(player.pos); playerModel.group.rotation.y = player.yaw;

    bots.forEach((b) => {
      if (b.hp <= 0) return;
      const bPos = b.model.group.position;
      const toP = player.pos.clone().sub(bPos);
      const dist = toP.length();

      bPos.y = getGroundHeight(bPos.x, bPos.z, bPos.y);
      b.model.group.rotation.y = Math.atan2(-toP.x, -toP.z);

      if (dist < 15 && player.hp > 5) {
        const orig = bPos.clone().add(new THREE.Vector3(0, 0.2, 0)), tgt = player.pos.clone().add(new THREE.Vector3(0, 0.2, 0));
        botRay.set(orig, tgt.clone().sub(orig).normalize());
        const bh = botRay.intersectObjects([...mapSurfaces, ...glooWalls.map((g) => g.mesh)]), blocked = bh.length > 0 && bh[0].distance < dist;

        if (!blocked && now - b.lastShot > 1.25) {
          b.lastShot = now; spawnTracer(orig, tgt, 0xff3b3b);
          if (Math.random() < 0.55) { player.hp = Math.max(0, player.hp - 14); if (player.hp <= 5) player.hp = 5; updateHUD(); if (player.hp <= 0) endGame(false); }
        } else if (blocked && bh[0].object.userData.isGloo && now - b.lastShot > 1.25) {
          b.lastShot = now; spawnTracer(orig, bh[0].point, 0xff3b3b); damageGlooWall(bh[0].object, 35);
        }

        if (b.model.mixer) {
          if (b.model.idleAction) b.model.idleAction.setEffectiveWeight(1);
          if (b.model.runAction) b.model.runAction.setEffectiveWeight(0);
        }
      } else {
        const chaseDir = toP.clone().normalize();
        bPos.addScaledVector(chaseDir, 0.8 * dt);

        if (b.model.mixer) {
          if (b.model.idleAction) b.model.idleAction.setEffectiveWeight(0);
          if (b.model.runAction) b.model.runAction.setEffectiveWeight(1);
        }
      }
      if (b.model.mixer) b.model.mixer.update(dt);
    });
    drawMinimap();
  }

  const w = WEAPONS[player.weaponIdx];
  camera.fov = THREE.MathUtils.lerp(camera.fov, player.isScoped ? w.scopeFov : 70, 0.2); camera.updateProjectionMatrix();

  if (playerModel.group) {
    const pivot = player.pos.clone().add(new THREE.Vector3(0, player.isCrouching ? 0.05 : 0.15, 0)).addScaledVector(new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw)), player.isScoped && player.weaponIdx === 2 ? 0 : 0.15);
    const camDist = player.isScoped ? (player.weaponIdx === 2 ? 0.05 : 0.2) : 0.5;

    const desired = pivot.clone().add(new THREE.Vector3(Math.sin(player.yaw) * Math.cos(player.pitch), -Math.sin(player.pitch), Math.cos(player.yaw) * Math.cos(player.pitch)).multiplyScalar(camDist));
    const cDir = desired.clone().sub(pivot).normalize();
    camRay.set(pivot, cDir);
    const wh = camRay.intersectObjects([...obstacles, ...glooWalls.map((g) => g.mesh), ...mapSurfaces]);

    camera.position.copy(wh.length > 0 && wh[0].distance < camDist ? pivot.clone().addScaledVector(cDir, Math.max(0.1, wh[0].distance - 0.1)) : desired);
    camera.rotation.order = 'YXZ'; camera.rotation.y = player.yaw; camera.rotation.x = player.pitch;
  }

  renderer.render(scene, camera);
}

window.addEventListener('resize', () => { camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix(); renderer.setSize(window.innerWidth, window.innerHeight); });
selectWeapon(0);
animate();