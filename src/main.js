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
    if (docEl.requestFullscreen) await docEl.requestFullscreen({ navigationUI: 'hide' });
    else if (docEl.webkitRequestFullscreen) await docEl.webkitRequestFullscreen();
  } catch (err) { console.warn('Fullscreen blocked:', err); }
  try {
    if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape');
  } catch (err) { console.warn('Orientation lock unsupported:', err); }
  launchOverlay.style.display = 'none';
});

// ================= 2. OPTIMIZED RENDERER & LIGHTING =================
let mobileMode = 'ontouchstart' in window || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
let ultraGraphics = !mobileMode;

const scene = new THREE.Scene();
scene.background = null;
scene.fog = new THREE.FogExp2(0x101828, 0.015);

const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.01, 600);
const renderer = new THREE.WebGLRenderer({ antialias: !mobileMode, alpha: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, ultraGraphics ? 1.5 : 1.0));
renderer.shadowMap.enabled = ultraGraphics;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.22;
document.body.appendChild(renderer.domElement);

function toggleGraphics() {
  ultraGraphics = !ultraGraphics;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, ultraGraphics ? 1.5 : 1.0));
  renderer.shadowMap.enabled = ultraGraphics;
  return ultraGraphics ? 'ULTRA' : 'SMOOTH';
}

const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x1e293b, 0.95); scene.add(hemiLight);
const sun = new THREE.DirectionalLight(0xfff4e0, 1.85); sun.position.set(50, 85, 40); sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024); sun.shadow.camera.left = -60; sun.shadow.camera.right = 60; sun.shadow.camera.top = 60; sun.shadow.camera.bottom = -60; scene.add(sun);
const lobbyRimLight = new THREE.SpotLight(0x38bdf8, 5.0, 18, Math.PI / 4, 0.5); lobbyRimLight.position.set(-2.6, 3.2, -2.4); scene.add(lobbyRimLight);
const lobbyFill = new THREE.DirectionalLight(0xffedd5, 1.25); lobbyFill.position.set(3.5, 6, 5); scene.add(lobbyFill);

// ================= 3. REALISTIC 3D LOBBY STAGE =================
const lobbyStage = new THREE.Group();
const podium = new THREE.Mesh(
  new THREE.CylinderGeometry(2.1, 2.5, 0.24, 36),
  new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.88, roughness: 0.2 })
);
podium.position.y = -0.12; podium.receiveShadow = true;

const innerRing = new THREE.Mesh(
  new THREE.TorusGeometry(2.12, 0.035, 16, 64),
  new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
);
innerRing.rotation.x = Math.PI / 2; innerRing.position.y = 0.01;

const outerRing = new THREE.Mesh(
  new THREE.TorusGeometry(2.5, 0.025, 12, 64),
  new THREE.MeshBasicMaterial({ color: 0xffae00 })
);
outerRing.rotation.x = Math.PI / 2; outerRing.position.y = -0.22;

const crateMat = new THREE.MeshStandardMaterial({ color: 0x263244, metalness: 0.65, roughness: 0.35 });
const accentMat = new THREE.MeshStandardMaterial({ color: 0xffae00, metalness: 0.8, roughness: 0.25 });
const crateLeft = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.52, 0.52), crateMat);
crateLeft.position.set(-2.6, 0.14, -1.5); crateLeft.rotation.y = 0.4;
const crateStripe = new THREE.Mesh(new THREE.BoxGeometry(0.77, 0.08, 0.54), accentMat);
crateStripe.position.set(-2.6, 0.26, -1.5); crateStripe.rotation.y = 0.4;

const crateRight = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.44, 0.65), crateMat);
crateRight.position.set(2.65, 0.1, -1.4); crateRight.rotation.y = -0.35;
const supplyCase = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.22, 0.32), new THREE.MeshStandardMaterial({ color: 0x0f766e, metalness: 0.5, roughness: 0.4 }));
supplyCase.position.set(2.65, 0.43, -1.4); supplyCase.rotation.y = -0.2;

lobbyStage.add(podium, innerRing, outerRing, crateLeft, crateStripe, crateRight, supplyCase);
scene.add(lobbyStage);

const battleMap = new THREE.Group(); battleMap.visible = false; scene.add(battleMap);
const glooWalls = [], mapSurfaces = [], lootItems = [];
const gltfLoader = new GLTFLoader();

// World-Space Map Bounds
const mapBounds = { minX: -110, maxX: 110, minY: 0, maxY: 16, minZ: -110, maxZ: 110 };

// ================= 4. MAP FETCH & BOUNDARY DETECTION =================
let isMapDownloaded = false;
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
          child.castShadow = false;
          child.receiveShadow = ultraGraphics;
          if (child.material && child.material.color) {
            child.material.color.offsetHSL(0, 0.18, 0.03);
          }
          mapSurfaces.push(child);
        }
      });
      battleMap.add(object);
      object.updateMatrixWorld(true);
      URL.revokeObjectURL(blobUrl);

      const box = new THREE.Box3().setFromObject(object);
      if (isFinite(box.min.x) && (box.max.x - box.min.x) > 10) {
        const margin = 3.5;
        mapBounds.minX = box.min.x + margin;
        mapBounds.maxX = box.max.x - margin;
        mapBounds.minY = box.min.y;
        mapBounds.maxY = box.max.y;
        mapBounds.minZ = box.min.z + margin;
        mapBounds.maxZ = box.max.z - margin;
      }

      isMapDownloaded = true;
      mapProgressFill.style.width = '100%';
      mapProgressText.textContent = 'Map Ready!';
      downloadMapBtn.style.display = 'none';
      startMatchBtn.disabled = false;
      startMatchBtn.classList.add('start-ready');
      setTimeout(() => { mapDownloadBox.style.display = 'none'; }, 1000);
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
  startMatchBtn.classList.add('start-ready');
  downloadAndLoadMap();
}

// ================= 5. CHARACTER LOADER, TRANSPARENT SQUAD SLOTS & HEAD NAMEPLATES =================
let playerTemplate = null;
let animations = { idle: null, run: null };
const BATTLE_CHARACTER_SCALE = 0.1;
const LOBBY_CHARACTER_SCALE = 1.0;

function applyCharacterScale(group, inLobby) {
  if (!group) return;
  const s = inLobby ? LOBBY_CHARACTER_SCALE : BATTLE_CHARACTER_SCALE;
  group.scale.set(s, s, s);
}

let currentSquadType = 'solo';
let squadMembersState = [null, null, null];
let lobbySlotVisuals = [];
const lobbyNameplatesEl = document.getElementById('lobbyNameplates');

function createTransparentEmptySlot() {
  const group = new THREE.Group();
  const holoMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.45,
    transparent: true, opacity: 0.26, roughness: 0.15, metalness: 0.6
  });

  const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.85, 14), holoMat);
  legs.position.y = 0.425;
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.62, 14), holoMat);
  torso.position.y = 1.15;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 14), holoMat);
  head.position.y = 1.66;

  const padRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.45, 0.022, 10, 32),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.75 })
  );
  padRing.rotation.x = Math.PI / 2;
  padRing.position.y = 0.02;

  group.add(legs, torso, head, padRing);
  return group;
}

function rebuildLobbyNameplatesDOM() {
  lobbyNameplatesEl.innerHTML = '';
  const playerName = document.getElementById('playerNameInput').value.trim() || 'PLAYER_01';

  const mainTag = document.createElement('div');
  mainTag.className = 'lobby-head-tag main-tag';
  mainTag.id = 'headTagMain';
  mainTag.innerHTML = `<span class="crown">👑</span> <span class="tag-name">${playerName}</span>`;
  lobbyNameplatesEl.appendChild(mainTag);

  lobbySlotVisuals.forEach((slot) => {
    const tag = document.createElement('div');
    tag.className = slot.member ? 'lobby-head-tag member-tag' : 'lobby-head-tag empty-tag';
    tag.dataset.slotIdx = slot.slotIdx;
    if (slot.member) {
      tag.innerHTML = `<span class="tag-name">${slot.member.name}</span> <button class="kick-btn" title="Remove">✕</button>`;
      tag.querySelector('.kick-btn').onclick = (e) => {
        e.stopPropagation();
        if (window.removeSquadMember) window.removeSquadMember(slot.slotIdx);
      };
    } else {
      tag.innerHTML = `<button class="invite-head-btn">+ INVITE FRIENDS</button>`;
      tag.querySelector('.invite-head-btn').onclick = (e) => {
        e.stopPropagation();
        if (window.openInviteForSlot) window.openInviteForSlot(slot.slotIdx);
      };
    }
    lobbyNameplatesEl.appendChild(tag);
    slot.domEl = tag;
  });
}

document.getElementById('playerNameInput').addEventListener('input', () => {
  const el = document.querySelector('#headTagMain .tag-name');
  if (el) el.textContent = document.getElementById('playerNameInput').value.trim() || 'PLAYER_01';
});

function updateLobbyNameplatePositions() {
  const mainTag = document.getElementById('headTagMain');
  if (mainTag) {
    const v = new THREE.Vector3(0, 2.08, 0).project(camera);
    mainTag.style.left = `${(v.x * 0.5 + 0.5) * window.innerWidth}px`;
    mainTag.style.top = `${(-v.y * 0.5 + 0.5) * window.innerHeight}px`;
  }
  lobbySlotVisuals.forEach((slot) => {
    if (!slot.domEl) return;
    const headPos = slot.worldPos.clone().add(new THREE.Vector3(0, 2.05, 0));
    const v = headPos.project(camera);
    slot.domEl.style.left = `${(v.x * 0.5 + 0.5) * window.innerWidth}px`;
    slot.domEl.style.top = `${(-v.y * 0.5 + 0.5) * window.innerHeight}px`;
  });
}

export function setSquadMembers(members) {
  squadMembersState = members;
}

export function applySquad(squad) {
  currentSquadType = squad;
  lobbySlotVisuals.forEach((s) => lobbyStage.remove(s.group));
  lobbySlotVisuals = [];

  const count = squad === 'solo' ? 0 : squad === 'duo' ? 1 : 3;
  const offsets = [
    new THREE.Vector3(-1.35, 0, -0.35),
    new THREE.Vector3(1.35, 0, -0.35),
    new THREE.Vector3(-0.75, 0, -1.15)
  ];
  const colors = [0x00b0ff, 0x00e676, 0xffab00];

  for (let i = 0; i < count; i++) {
    const member = squadMembersState[i] || null;
    const group = member
      ? createCharacterInstance(colors[i], true)
      : createTransparentEmptySlot();

    group.position.copy(offsets[i]);
    group.rotation.y = Math.PI;
    lobbyStage.add(group);
    lobbySlotVisuals.push({ group, slotIdx: i, member, worldPos: offsets[i].clone(), domEl: null });
  }
  rebuildLobbyNameplatesDOM();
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
  applySquad(currentSquadType);
}, undefined, () => {
  const fallback = buildFallbackCharacter(0x1e88e5);
  playerModel.group = fallback.group;
  playerModel.muzzle = fallback.muzzle;
  applyCharacterScale(playerModel.group, player.inLobby);
  scene.add(playerModel.group);
  applySquad(currentSquadType);
});

function createCharacterInstance(color, forLobby = false) {
  const group = new THREE.Group();
  if (playerTemplate) {
    const clone = cloneSkeleton(playerTemplate);
    clone.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = ultraGraphics;
        child.receiveShadow = ultraGraphics;
        const newMat = child.material.clone();
        if (color === 0xc62828) newMat.color.setHex(0xff9999);
        else if (color === 0x1e88e5) newMat.color.setHex(0x99bbff);
        else newMat.color.setHex(color);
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
    applyCharacterScale(group, forLobby);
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
  name: 'PLAYER_01', pos: new THREE.Vector3(0, 0, 0), velY: 0, yaw: 0, pitch: -0.35,
  hp: 200, kills: 0, weaponIdx: 0, medCount: 2,
  isHealing: false, healTimer: 0, isGrounded: true, isCrouching: false, isScoped: false,
  inLobby: true, isPlaying: false, isGameOver: false, mouseDown: false, lastShot: 0,
  radius: 0.15, dropState: 'ground'
};

let selectedBotCount = 8;
const joyInput = { x: 0, y: 0, isSprinting: false };
let manualSprint = false;
let isEditingHud = false;

// ================= 6. END-TO-END AIRPLANE & PARACHUTE (360° VIEW) =================
const airplaneGroup = new THREE.Group();
const fuselage = new THREE.Mesh(
  new THREE.CylinderGeometry(0.32, 0.45, 4.2, 12),
  new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.7, roughness: 0.3 })
);
fuselage.rotation.x = Math.PI / 2;

const nose = new THREE.Mesh(
  new THREE.ConeGeometry(0.32, 1.0, 12),
  new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.6, roughness: 0.3 })
);
nose.rotation.x = Math.PI / 2;
nose.position.set(0, 0, 2.55);

const wings = new THREE.Mesh(
  new THREE.BoxGeometry(4.8, 0.08, 0.9),
  new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.5, roughness: 0.4 })
);

const tail = new THREE.Mesh(
  new THREE.BoxGeometry(1.6, 0.08, 0.45),
  new THREE.MeshStandardMaterial({ color: 0xef4444 })
);
tail.position.set(0, 0.2, -1.85);

const tailFin = new THREE.Mesh(
  new THREE.BoxGeometry(0.08, 0.75, 0.55),
  new THREE.MeshStandardMaterial({ color: 0xef4444 })
);
tailFin.position.set(0, 0.45, -1.85);

airplaneGroup.add(fuselage, nose, wings, tail, tailFin);
airplaneGroup.visible = false;
scene.add(airplaneGroup);

const parachuteMesh = new THREE.Group();
const canopy = new THREE.Mesh(
  new THREE.SphereGeometry(0.42, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
  new THREE.MeshStandardMaterial({ color: 0xffae00, side: THREE.DoubleSide, roughness: 0.6 })
);
canopy.position.y = 0.55;
parachuteMesh.add(canopy);
parachuteMesh.visible = false;
scene.add(parachuteMesh);

const airdropControls = document.getElementById('airdropControls');
const ejectBtn = document.getElementById('ejectBtn');
const chuteBtn = document.getElementById('chuteBtn');
const altitudeText = document.getElementById('altitudeText');

const planeState = {
  pos: new THREE.Vector3(),
  start: new THREE.Vector3(),
  end: new THREE.Vector3(),
  dir: new THREE.Vector3(),
  totalDist: 100,
  traveled: 0,
  speed: 6
};

function startAirplaneDrop() {
  const cx = (mapBounds.minX + mapBounds.maxX) * 0.5;
  const cz = (mapBounds.minZ + mapBounds.maxZ) * 0.5;
  const centerGroundY = getGroundHeightFast(cx, cz, mapBounds.maxY + 10);
  const altitude = centerGroundY + 11;

  const paths = [
    [new THREE.Vector3(mapBounds.minX, altitude, cz), new THREE.Vector3(mapBounds.maxX, altitude, cz)],
    [new THREE.Vector3(mapBounds.maxX, altitude, cz), new THREE.Vector3(mapBounds.minX, altitude, cz)],
    [new THREE.Vector3(cx, altitude, mapBounds.minZ), new THREE.Vector3(cx, altitude, mapBounds.maxZ)],
    [new THREE.Vector3(cx, altitude, mapBounds.maxZ), new THREE.Vector3(cx, altitude, mapBounds.minZ)],
    [new THREE.Vector3(mapBounds.minX, altitude, mapBounds.minZ), new THREE.Vector3(mapBounds.maxX, altitude, mapBounds.maxZ)],
    [new THREE.Vector3(mapBounds.maxX, altitude, mapBounds.minZ), new THREE.Vector3(mapBounds.minX, altitude, mapBounds.maxZ)]
  ];

  const chosen = paths[Math.floor(Math.random() * paths.length)];
  planeState.start.copy(chosen[0]);
  planeState.end.copy(chosen[1]);
  planeState.pos.copy(planeState.start);
  planeState.dir.subVectors(planeState.end, planeState.start).normalize();
  planeState.totalDist = Math.max(40, planeState.start.distanceTo(planeState.end));
  planeState.traveled = 0;
  planeState.speed = planeState.totalDist / 25;

  airplaneGroup.position.copy(planeState.pos);
  airplaneGroup.lookAt(planeState.end);
  airplaneGroup.visible = true;
  parachuteMesh.visible = false;

  player.dropState = 'plane';
  player.pos.copy(planeState.pos);
  player.yaw = Math.atan2(-planeState.dir.x, -planeState.dir.z);
  player.pitch = -0.35;
  if (playerModel.group) playerModel.group.visible = false;

  airdropControls.style.display = 'flex';
  ejectBtn.style.display = 'block';
  chuteBtn.style.display = 'none';
}

function ejectFromPlane(e) {
  if (e) { e.preventDefault(); e.stopPropagation(); }
  if (player.dropState !== 'plane') return;
  player.dropState = 'falling';
  player.velY = -1.2;
  if (playerModel.group) playerModel.group.visible = true;
  ejectBtn.style.display = 'none';
  chuteBtn.style.display = 'block';
  playTone('sawtooth', 180, 90, 0.25, 0.15);
}

function openParachute(e) {
  if (e) { e.preventDefault(); e.stopPropagation(); }
  if (player.dropState !== 'falling') return;
  player.dropState = 'parachute';
  parachuteMesh.visible = true;
  chuteBtn.style.display = 'none';
  playTone('sine', 300, 620, 0.22, 0.18);
}

ejectBtn.addEventListener('touchstart', ejectFromPlane, { passive: false });
ejectBtn.addEventListener('click', ejectFromPlane);
chuteBtn.addEventListener('touchstart', openParachute, { passive: false });
chuteBtn.addEventListener('click', openParachute);

// ================= 7. WEAPONS, GROUND LOOT & BOTS =================
const WEAPONS = [
  { name: 'AK-47', mag: 30, ammo: 30, dmg: 34, headDmg: 115, rate: 0.12, auto: true, pellets: 1, spread: 0.008, scopeFov: 44, color: 0x222222 },
  { name: 'M1887', mag: 2, ammo: 2, dmg: 26, headDmg: 55, rate: 0.55, auto: false, pellets: 6, spread: 0.065, scopeFov: 56, color: 0x5d4037 },
  { name: 'AWM', mag: 5, ammo: 5, dmg: 150, headDmg: 300, rate: 1.15, auto: false, pellets: 1, spread: 0.001, scopeFov: 16, color: 0x2e7d32 }
];

function spawnGroundLoot() {
  lootItems.forEach((l) => battleMap.remove(l.mesh));
  lootItems.length = 0;

  const types = [
    { type: 'gun', weaponIdx: 0, label: 'AK-47', color: 0xff9800 },
    { type: 'gun', weaponIdx: 1, label: 'M1887', color: 0xf44336 },
    { type: 'gun', weaponIdx: 2, label: 'AWM', color: 0x4caf50 },
    { type: 'ammo', label: 'AMMO BOX', color: 0x38bdf8 },
    { type: 'medkit', label: 'MEDKIT', color: 0x00e676 },
    { type: 'coin', label: 'FF COINS', color: 0xffd600 }
  ];

  const spanX = Math.max(40, (mapBounds.maxX - mapBounds.minX) * 0.75);
  const spanZ = Math.max(40, (mapBounds.maxZ - mapBounds.minZ) * 0.75);
  const cx = (mapBounds.minX + mapBounds.maxX) * 0.5;
  const cz = (mapBounds.minZ + mapBounds.maxZ) * 0.5;

  for (let i = 0; i < 32; i++) {
    const def = types[i % types.length];
    const lx = clampToMapX(cx + (Math.random() - 0.5) * spanX);
    const lz = clampToMapZ(cz + (Math.random() - 0.5) * spanZ);
    const ly = getGroundHeightFast(lx, lz, mapBounds.maxY + 10);

    const group = new THREE.Group();
    const geom = def.type === 'coin'
      ? new THREE.CylinderGeometry(0.11, 0.11, 0.03, 12)
      : def.type === 'gun'
        ? new THREE.BoxGeometry(0.28, 0.08, 0.08)
        : new THREE.BoxGeometry(0.16, 0.12, 0.16);
    const body = new THREE.Mesh(geom, new THREE.MeshStandardMaterial({ color: def.color, emissive: def.color, emissiveIntensity: 0.45 }));
    body.position.y = 0.1;

    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.04, 0.75, 8),
      new THREE.MeshBasicMaterial({ color: def.color, transparent: true, opacity: 0.35 })
    );
    beam.position.y = 0.42;

    group.add(body, beam);
    group.position.set(lx, ly, lz);
    battleMap.add(group);
    lootItems.push({ ...def, mesh: group, collected: false });
  }
}

const bots = [];
const botNames = ['RAISTAR_BOT', 'AJJU_AI', 'SHADOW_99', 'VIPER_FF', 'GHOST_X', 'KING_BR', 'SNIPER_07', 'TITAN_AI'];
const BOT_STOP_DISTANCES = [11, 15, 21, 35];

function spawnBots(count) {
  bots.forEach((b) => battleMap.remove(b.model.group));
  bots.length = 0;
  const spanX = Math.max(40, (mapBounds.maxX - mapBounds.minX) * 0.7);
  const spanZ = Math.max(40, (mapBounds.maxZ - mapBounds.minZ) * 0.7);
  const cx = (mapBounds.minX + mapBounds.maxX) * 0.5;
  const cz = (mapBounds.minZ + mapBounds.maxZ) * 0.5;

  for (let i = 0; i < count; i++) {
    const group = createCharacterInstance(0xc62828, false);
    const bx = clampToMapX(cx + (Math.random() - 0.5) * spanX);
    const bz = clampToMapZ(cz + (Math.random() - 0.5) * spanZ);
    const by = getGroundHeightFast(bx, bz, mapBounds.maxY + 10);
    group.position.set(bx, by, bz);
    battleMap.add(group);
    bots.push({
      name: botNames[i % botNames.length],
      model: { group, mixer: group.userData.mixer, idleAction: group.userData.idleAction, runAction: group.userData.runAction, muzzle: group.userData.muzzle },
      hp: 200,
      stopDist: BOT_STOP_DISTANCES[i % BOT_STOP_DISTANCES.length],
      lastShot: 0
    });
  }
}

function clampToMapX(x) { return Math.max(mapBounds.minX, Math.min(mapBounds.maxX, x)); }
function clampToMapZ(z) { return Math.max(mapBounds.minZ, Math.min(mapBounds.maxZ, z)); }

// ================= 8. ENVIRONMENT, PAUSE & CUSTOM HUD EDITOR =================
const lobbyEl = document.getElementById('lobby'), hudEl = document.getElementById('hud'), overlayEl = document.getElementById('overlay'), mobileControlsEl = document.getElementById('mobileControls');
function updateMobileUI() { mobileControlsEl.style.display = (mobileMode || isEditingHud) && !player.inLobby ? 'block' : 'none'; }

function setEnvironment(inLobby) {
  document.body.classList.toggle('in-lobby', inLobby);
  document.body.classList.toggle('in-battle', !inLobby);
  lobbyStage.visible = inLobby;
  battleMap.visible = !inLobby;
  lobbyRimLight.visible = inLobby;
  lobbyFill.visible = inLobby;
  airplaneGroup.visible = false;
  parachuteMesh.visible = false;
  scene.background = inLobby ? null : new THREE.Color(0x64b5f6);
  scene.fog.color.setHex(inLobby ? 0x101828 : 0x81d4fa);
  scene.fog.density = inLobby ? 0.015 : 0.0045;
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

function pauseGame() {
  if (player.inLobby || player.isGameOver) return;
  player.isPlaying = false;
  if (document.pointerLockElement) document.exitPointerLock();
  document.getElementById('overlayTitle').textContent = 'PAUSED';
  document.getElementById('overlayTitle').style.color = '#ffae00';
  document.getElementById('overlaySub').textContent = 'Resume match or customize your HUD controls';
  document.getElementById('playBtn').textContent = 'RESUME';
  overlayEl.style.display = 'flex';
}

document.getElementById('hudPauseBtn').onclick = pauseGame;

initLobby({
  playerModel, WEAPONS, startMatch, applySquad, setSquadMembers,
  toggleSound: () => (sfxEnabled = !sfxEnabled),
  toggleMobile: () => { mobileMode = !mobileMode; updateMobileUI(); },
  toggleGraphics
});

document.getElementById('playBtn').onclick = () => {
  if (player.isGameOver) resetGame();
  overlayEl.style.display = 'none';
  if (mobileMode) player.isPlaying = true; else document.body.requestPointerLock();
};
document.getElementById('backLobbyBtn').onclick = () => {
  player.inLobby = true; player.isPlaying = false; player.dropState = 'ground';
  player.pos.set(0, 0, 0); player.yaw = 0;
  airdropControls.style.display = 'none';
  setEnvironment(true);
  overlayEl.style.display = 'none'; hudEl.style.display = 'none'; lobbyEl.style.display = 'block';
};

// --- CUSTOM HUD EDITOR ---
const hudEditorBar = document.getElementById('hudEditorBar');
const hudSizeSlider = document.getElementById('hudSizeSlider');
const hudSizeVal = document.getElementById('hudSizeVal');
const editableBtns = document.querySelectorAll('.hud-editable');
let selectedHudEl = null;

function loadSavedHudLayout() {
  try {
    const saved = JSON.parse(localStorage.getItem('ff_custom_hud') || '{}');
    editableBtns.forEach((el) => {
      const cfg = saved[el.id];
      if (!cfg) return;
      if (cfg.left) { el.style.left = cfg.left; el.style.right = 'auto'; }
      if (cfg.top) { el.style.top = cfg.top; el.style.bottom = 'auto'; }
      if (cfg.scale) { el.dataset.scale = cfg.scale; el.style.transform = `scale(${cfg.scale})`; }
    });
  } catch (e) { console.warn('HUD load failed:', e); }
}
loadSavedHudLayout();

document.getElementById('customHudBtn').onclick = () => {
  isEditingHud = true;
  overlayEl.style.display = 'none';
  hudEditorBar.style.display = 'flex';
  mobileControlsEl.style.display = 'block';
  mobileControlsEl.classList.add('editing-hud');
};
hudSizeSlider.oninput = () => {
  hudSizeVal.textContent = `${hudSizeSlider.value}%`;
  if (selectedHudEl) {
    const s = Number(hudSizeSlider.value) / 100;
    selectedHudEl.dataset.scale = s;
    selectedHudEl.style.transform = `scale(${s})`;
  }
};
document.getElementById('hudResetBtn').onclick = () => {
  localStorage.removeItem('ff_custom_hud');
  editableBtns.forEach((el) => {
    el.style.left = ''; el.style.top = ''; el.style.right = ''; el.style.bottom = '';
    el.style.transform = ''; delete el.dataset.scale;
  });
  hudSizeSlider.value = 100; hudSizeVal.textContent = '100%';
};
document.getElementById('hudSaveBtn').onclick = () => {
  const layout = {};
  editableBtns.forEach((el) => { layout[el.id] = { left: el.style.left, top: el.style.top, scale: el.dataset.scale || 1 }; });
  localStorage.setItem('ff_custom_hud', JSON.stringify(layout));
  isEditingHud = false; selectedHudEl = null;
  editableBtns.forEach((el) => el.classList.remove('hud-selected'));
  hudEditorBar.style.display = 'none'; mobileControlsEl.classList.remove('editing-hud');
  updateMobileUI(); overlayEl.style.display = 'flex';
  if (window.showGameToast) window.showGameToast('Custom HUD Saved!');
};

editableBtns.forEach((el) => {
  let dragging = false, offsetX = 0, offsetY = 0;
  const startDrag = (clientX, clientY) => {
    if (!isEditingHud) return;
    dragging = true;
    editableBtns.forEach((b) => b.classList.remove('hud-selected'));
    el.classList.add('hud-selected'); selectedHudEl = el;
    const sc = Math.round((Number(el.dataset.scale) || 1) * 100);
    hudSizeSlider.value = sc; hudSizeVal.textContent = `${sc}%`;
    const rect = el.getBoundingClientRect();
    offsetX = clientX - rect.left; offsetY = clientY - rect.top;
  };
  const moveDrag = (clientX, clientY) => {
    if (!dragging || !isEditingHud) return;
    el.style.left = `${Math.max(0, Math.min(window.innerWidth - 40, clientX - offsetX))}px`;
    el.style.top = `${Math.max(0, Math.min(window.innerHeight - 40, clientY - offsetY))}px`;
    el.style.right = 'auto'; el.style.bottom = 'auto';
  };
  const endDrag = () => { dragging = false; };

  el.addEventListener('touchstart', (e) => { if (isEditingHud) { e.stopPropagation(); e.preventDefault(); startDrag(e.touches[0].clientX, e.touches[0].clientY); } }, { passive: false });
  el.addEventListener('touchmove', (e) => { if (isEditingHud && dragging) { e.stopPropagation(); e.preventDefault(); moveDrag(e.touches[0].clientX, e.touches[0].clientY); } }, { passive: false });
  el.addEventListener('touchend', endDrag);
  el.addEventListener('mousedown', (e) => { if (isEditingHud) { e.stopPropagation(); startDrag(e.clientX, e.clientY); } });
  window.addEventListener('mousemove', (e) => { if (isEditingHud && dragging) moveDrag(e.clientX, e.clientY); });
  window.addEventListener('mouseup', endDrag);
});

// ================= 9. WEAPON SWITCHING (1/2/3), GLOO WALL & CONTROLS =================
const keys = {};
const crosshair = document.getElementById('crosshair'), sniperScope = document.getElementById('sniperScope'), stanceText = document.getElementById('stanceText');

function selectWeapon(idx) {
  player.weaponIdx = idx;
  const w = WEAPONS[idx];
  document.getElementById('weaponName').textContent = w.name;
  for (let i = 0; i < 3; i++) {
    const slotEl = document.getElementById(`slot${i}`);
    if (slotEl) slotEl.classList.toggle('active', i === idx);
  }
  playTone('triangle', 420, 620, 0.06, 0.1);
  updateScopeVisuals();
  updateHUD();
}

for (let i = 0; i < 3; i++) {
  const slotEl = document.getElementById(`slot${i}`);
  if (slotEl) {
    slotEl.addEventListener('click', (e) => { e.stopPropagation(); selectWeapon(i); });
    slotEl.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); selectWeapon(i); }, { passive: false });
  }
}

function updateScopeVisuals() {
  const isAWM = player.weaponIdx === 2;
  sniperScope.style.display = player.isScoped && isAWM ? 'block' : 'none';
  crosshair.style.display = player.isScoped && isAWM ? 'none' : 'flex';
  if (playerModel.group && player.dropState === 'ground') playerModel.group.visible = !(player.isScoped && isAWM);
  crosshair.classList.toggle('scoped', player.isScoped);
}

function deployGlooWall() {
  if (!player.isPlaying || player.dropState !== 'ground') return;
  playTone('sine', 220, 620, 0.14);
  const forward = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  const pos = player.pos.clone().addScaledVector(forward, 0.42);
  pos.y = player.pos.y + 0.14;

  const curvedGeom = new THREE.CylinderGeometry(0.32, 0.34, 0.28, 16, 1, true, Math.PI - 1.05, 2.1);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x80deea, emissive: 0x00acc1, emissiveIntensity: 0.35,
    roughness: 0.25, metalness: 0.2, side: THREE.DoubleSide
  });
  const mesh = new THREE.Mesh(curvedGeom, mat);
  mesh.position.copy(pos);
  mesh.rotation.y = player.yaw;
  mesh.userData = { isObstacle: true, isGloo: true };
  battleMap.add(mesh);
  glooWalls.push({ mesh, hp: 350 });
  if (glooWalls.length > 25) battleMap.remove(glooWalls.shift().mesh);
  updateHUD();
}

function startMedkit() { if (player.medCount <= 0 || player.hp >= 200 || player.isHealing || !player.isPlaying) return; player.isHealing = true; player.healTimer = 0; document.getElementById('healBarBox').style.display = 'block'; }
function cancelMedkit() { player.isHealing = false; player.healTimer = 0; document.getElementById('healBarBox').style.display = 'none'; }

window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'KeyM' && !player.inLobby) { mobileMode = !mobileMode; updateMobileUI(); }
  if (!player.isPlaying) return;
  if (e.code === 'Digit1' || e.code === 'Numpad1') selectWeapon(0);
  if (e.code === 'Digit2' || e.code === 'Numpad2') selectWeapon(1);
  if (e.code === 'Digit3' || e.code === 'Numpad3') selectWeapon(2);
  if (e.code === 'Space' && player.dropState === 'plane') { ejectFromPlane(); return; }
  if (e.code === 'Space' && player.dropState === 'falling') { openParachute(); return; }
  if (e.code === 'KeyG') deployGlooWall();
  if (e.code === 'KeyH') startMedkit();
  if (e.code === 'KeyR') { WEAPONS[player.weaponIdx].ammo = WEAPONS[player.weaponIdx].mag; updateHUD(); }
  if (e.code === 'KeyC') { player.isCrouching = !player.isCrouching; stanceText.textContent = player.isCrouching ? 'CROUCH' : 'STAND'; }
});
window.addEventListener('keyup', (e) => (keys[e.code] = false));
window.addEventListener('contextmenu', (e) => e.preventDefault());

document.addEventListener('pointerlockchange', () => {
  if (player.inLobby || mobileMode || isEditingHud) return;
  player.isPlaying = document.pointerLockElement === document.body;
  if (!player.isGameOver && !player.isPlaying) pauseGame();
});
document.addEventListener('mousemove', (e) => {
  if (!player.isPlaying || mobileMode) return;
  const sens = player.isScoped ? (player.weaponIdx === 2 ? 0.0005 : 0.0012) : 0.0022;
  player.yaw -= e.movementX * sens;
  player.pitch = Math.max(-1.25, Math.min(1.25, player.pitch - e.movementY * sens));
});
window.addEventListener('mousedown', (e) => { if (!player.isPlaying || mobileMode) return; if (e.button === 2) { player.isScoped = true; updateScopeVisuals(); } if (e.button === 0 && document.pointerLockElement) { player.mouseDown = true; tryShoot(); } });
window.addEventListener('mouseup', (e) => { if (e.button === 2) { player.isScoped = false; updateScopeVisuals(); } if (e.button === 0) player.mouseDown = false; });

// ================= MOBILE CONTROLS (GLOBAL 360° DRAG + JUMP + DRAG FIRE) =================
const joyZone = document.getElementById('joyZone'), joyKnob = document.getElementById('joyKnob');
let joyCenter = null, joyTouchId = null, lastTouchAim = null, aimTouchId = null;

joyZone.addEventListener('touchstart', (e) => {
  if (isEditingHud) return;
  e.preventDefault();
  const t = e.changedTouches[0];
  joyTouchId = t.identifier;
  const r = joyZone.getBoundingClientRect();
  joyCenter = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}, { passive: false });

joyZone.addEventListener('touchmove', (e) => {
  if (isEditingHud || !joyCenter) return;
  e.preventDefault();
  for (const t of e.changedTouches) {
    if (t.identifier === joyTouchId) {
      let dx = t.clientX - joyCenter.x, dy = t.clientY - joyCenter.y;
      const dist = Math.hypot(dx, dy);
      joyInput.isSprinting = dist > 32;
      if (dist > 40) { dx = (dx / dist) * 40; dy = (dy / dist) * 40; }
      joyKnob.style.transform = `translate(${dx}px,${dy}px)`;
      joyInput.x = dx / 40; joyInput.y = dy / 40;
    }
  }
}, { passive: false });

function resetJoy(e) {
  for (const t of e.changedTouches) {
    if (t.identifier === joyTouchId) {
      joyTouchId = null;
      joyKnob.style.transform = 'translate(0,0)';
      joyInput.x = 0; joyInput.y = 0; joyInput.isSprinting = false;
    }
  }
}
joyZone.addEventListener('touchend', resetJoy);
joyZone.addEventListener('touchcancel', resetJoy);

// Global 360° touch drag (plane, free-fall, parachute, ground)
window.addEventListener('touchstart', (e) => {
  if (isEditingHud || player.inLobby || !player.isPlaying) return;
  if (e.target.closest('button, input, #joyZone, .w-slot, .ff-modal-box')) return;
  if (aimTouchId !== null) return;
  const t = e.changedTouches[0];
  aimTouchId = t.identifier;
  lastTouchAim = { x: t.clientX, y: t.clientY };
}, { passive: true });

window.addEventListener('touchmove', (e) => {
  if (isEditingHud || player.inLobby || !player.isPlaying || aimTouchId === null || !lastTouchAim) return;
  for (const t of e.changedTouches) {
    if (t.identifier === aimTouchId) {
      e.preventDefault();
      const sens = player.isScoped ? 0.003 : 0.0065;
      player.yaw -= (t.clientX - lastTouchAim.x) * sens;
      player.pitch = Math.max(-1.25, Math.min(1.25, player.pitch - (t.clientY - lastTouchAim.y) * sens));
      lastTouchAim = { x: t.clientX, y: t.clientY };
    }
  }
}, { passive: false });

function stopAimTouch(e) {
  for (const t of e.changedTouches) {
    if (t.identifier === aimTouchId) {
      aimTouchId = null;
      lastTouchAim = null;
    }
  }
}
window.addEventListener('touchend', stopAimTouch);
window.addEventListener('touchcancel', stopAimTouch);

// Desktop click-and-drag 360° look fallback when pointer lock is inactive
let isMouseDraggingLook = false, lastMouseLook = null;
window.addEventListener('mousedown', (e) => {
  if (!player.isPlaying || document.pointerLockElement || e.target.closest('button')) return;
  if (e.button === 0) {
    isMouseDraggingLook = true;
    lastMouseLook = { x: e.clientX, y: e.clientY };
  }
});
window.addEventListener('mousemove', (e) => {
  if (!isMouseDraggingLook || !lastMouseLook || !player.isPlaying || document.pointerLockElement) return;
  player.yaw -= (e.clientX - lastMouseLook.x) * 0.005;
  player.pitch = Math.max(-1.25, Math.min(1.25, player.pitch - (e.clientY - lastMouseLook.y) * 0.005));
  lastMouseLook = { x: e.clientX, y: e.clientY };
});
window.addEventListener('mouseup', () => { isMouseDraggingLook = false; lastMouseLook = null; });

const mSprintBtn = document.getElementById('mSprint');
mSprintBtn.addEventListener('touchstart', (e) => {
  if (isEditingHud) return;
  e.preventDefault();
  manualSprint = !manualSprint;
  mSprintBtn.classList.toggle('active', manualSprint);
}, { passive: false });

const mFireBtn = document.getElementById('mFire');
let fireTouchId = null, lastFireTouch = null;

mFireBtn.addEventListener('touchstart', (e) => {
  if (isEditingHud) return;
  e.preventDefault();
  const t = e.changedTouches[0];
  fireTouchId = t.identifier;
  lastFireTouch = { x: t.clientX, y: t.clientY };
  player.mouseDown = true;
  mFireBtn.classList.add('firing');
  tryShoot();
}, { passive: false });

mFireBtn.addEventListener('touchmove', (e) => {
  if (isEditingHud || !lastFireTouch || !player.isPlaying) return;
  e.preventDefault();
  for (const t of e.changedTouches) {
    if (t.identifier === fireTouchId) {
      const sens = player.isScoped ? 0.0032 : 0.0062;
      player.yaw -= (t.clientX - lastFireTouch.x) * sens;
      player.pitch = Math.max(-0.85, Math.min(0.85, player.pitch - (t.clientY - lastFireTouch.y) * sens));
      lastFireTouch = { x: t.clientX, y: t.clientY };
    }
  }
}, { passive: false });

function stopFireTouch(e) {
  for (const t of e.changedTouches) {
    if (t.identifier === fireTouchId) {
      fireTouchId = null; lastFireTouch = null;
      player.mouseDown = false;
      mFireBtn.classList.remove('firing');
    }
  }
}
mFireBtn.addEventListener('touchend', stopFireTouch);
mFireBtn.addEventListener('touchcancel', stopFireTouch);

const mJumpBtn = document.getElementById('mJump');
function handleMobileJump(e) {
  if (isEditingHud) return;
  e.preventDefault();
  e.stopPropagation();
  if (player.dropState === 'plane') { ejectFromPlane(); return; }
  if (player.dropState === 'falling') { openParachute(); return; }
  if (player.isGrounded && player.dropState === 'ground') {
    player.velY = 1.15;
    player.isGrounded = false;
    player.isCrouching = false;
    stanceText.textContent = 'STAND';
  }
}
mJumpBtn.addEventListener('touchstart', handleMobileJump, { passive: false });
mJumpBtn.addEventListener('click', handleMobileJump);

document.getElementById('mScope').addEventListener('touchstart', (e) => { if (!isEditingHud) { e.preventDefault(); player.isScoped = !player.isScoped; updateScopeVisuals(); } });
document.getElementById('mCrouch').addEventListener('touchstart', (e) => { if (!isEditingHud) { e.preventDefault(); player.isCrouching = !player.isCrouching; stanceText.textContent = player.isCrouching ? 'CROUCH' : 'STAND'; } });
document.getElementById('mGloo').addEventListener('touchstart', (e) => { if (!isEditingHud) { e.preventDefault(); deployGlooWall(); } });
document.getElementById('mMed').addEventListener('touchstart', (e) => { if (!isEditingHud) { e.preventDefault(); startMedkit(); } });
document.getElementById('mReload').addEventListener('touchstart', (e) => { if (!isEditingHud) { e.preventDefault(); WEAPONS[player.weaponIdx].ammo = WEAPONS[player.weaponIdx].mag; updateHUD(); } });

// ================= 10. FAST RAYCASTING & COMBAT =================
const raycaster = new THREE.Raycaster(), botRay = new THREE.Raycaster(), groundRay = new THREE.Raycaster(), wallRay = new THREE.Raycaster();
wallRay.far = player.radius + 0.15;
groundRay.far = 65;

const hitMarker = document.getElementById('hitMarker'), damageContainer = document.getElementById('damageContainer'), killFeed = document.getElementById('killFeed'), miniCtx = document.getElementById('minimap').getContext('2d');

function getGroundHeightFast(x, z, currentY) {
  if (mapSurfaces.length === 0) return 0;
  groundRay.set(new THREE.Vector3(x, currentY + 0.4, z), new THREE.Vector3(0, -1, 0));
  const hits = groundRay.intersectObjects(mapSurfaces, false);
  return hits.length > 0 ? hits[0].point.y : 0;
}

function addKillFeed(k, v, w) { const el = document.createElement('div'); el.className = 'kill-msg'; el.innerHTML = `${k} [${w}] <span>${v}</span>`; killFeed.appendChild(el); setTimeout(() => el.remove(), 4000); }
function spawnTracer(s, e, c = 0xffee58) { const g = new THREE.BufferGeometry().setFromPoints([s, e]), m = new THREE.LineBasicMaterial({ color: c }), l = new THREE.Line(g, m); scene.add(l); setTimeout(() => { scene.remove(l); g.dispose(); m.dispose(); }, 55); }
function showDamageNumber(pos, dmg, head) {
  const v = pos.clone().project(camera); if (v.z > 1) return;
  const el = document.createElement('div'); el.className = `dmg-num ${head ? 'dmg-head' : 'dmg-body'}`; el.textContent = dmg;
  el.style.left = `${(v.x * 0.5 + 0.5) * window.innerWidth}px`; el.style.top = `${(-v.y * 0.5 + 0.5) * window.innerHeight}px`; damageContainer.appendChild(el); setTimeout(() => el.remove(), 700);
}
function damageGlooWall(mesh, dmg) { const idx = glooWalls.findIndex((g) => g.mesh === mesh); if (idx === -1) return; glooWalls[idx].hp -= dmg; if (glooWalls[idx].hp <= 0) { battleMap.remove(glooWalls[idx].mesh); glooWalls.splice(idx, 1); } }

function tryShoot() {
  if (player.dropState !== 'ground') return;
  const now = performance.now() / 1000, w = WEAPONS[player.weaponIdx];
  if (now - player.lastShot < w.rate || w.ammo <= 0 || player.hp <= 0) return;
  if (player.isHealing) cancelMedkit();
  player.lastShot = now; w.ammo--; updateHUD();
  playTone(w.name === 'AWM' ? 'sawtooth' : w.name === 'M1887' ? 'square' : 'triangle', w.name === 'AWM' ? 190 : 250, 45, w.name === 'AWM' ? 0.25 : 0.1);

  const muzzleWorld = new THREE.Vector3();
  if (playerModel.muzzle) playerModel.muzzle.getWorldPosition(muzzleWorld); else muzzleWorld.copy(player.pos);

  const shootables = [...glooWalls.map((g) => g.mesh), ...mapSurfaces];
  bots.forEach((b) => { if (b.hp > 0) shootables.push(...b.model.group.children); });

  for (let p = 0; p < w.pellets; p++) {
    const sx = (Math.random() - 0.5) * (player.isScoped ? w.spread * 0.3 : w.spread), sy = (Math.random() - 0.5) * (player.isScoped ? w.spread * 0.3 : w.spread);
    raycaster.setFromCamera(new THREE.Vector2(sx, sy), camera);
    const hits = raycaster.intersectObjects(shootables, true);
    if (hits.length > 0) {
      const hit = hits[0]; spawnTracer(muzzleWorld, hit.point);
      if (hit.object.userData.isGloo) { damageGlooWall(hit.object, w.dmg); continue; }
      const isHead = hit.object.userData.part === 'head', dmg = isHead ? w.headDmg : w.dmg;
      const bot = bots.find((b) => { let obj = hit.object; while (obj) { if (obj === b.model.group) return true; obj = obj.parent; } return false; });
      if (bot && bot.hp > 0) {
        playTone('sine', isHead ? 1150 : 520, isHead ? 900 : 400, 0.1, 0.16);
        hitMarker.style.borderColor = isHead ? '#ff1744' : '#ffffff'; hitMarker.style.opacity = '1'; setTimeout(() => (hitMarker.style.opacity = '0'), 110);
        showDamageNumber(hit.point, dmg, isHead);
        bot.hp -= dmg;
        if (bot.hp <= 0) {
          battleMap.remove(bot.model.group); player.kills++;
          addKillFeed(player.name, bot.name, w.name); updateHUD();
          if (bots.every((b) => b.hp <= 0)) endGame(true);
        }
      }
    } else spawnTracer(muzzleWorld, raycaster.ray.origin.clone().addScaledVector(raycaster.ray.direction, 120));
  }
}

function drawMinimap() {
  miniCtx.clearRect(0, 0, 150, 150);
  const cx = (mapBounds.minX + mapBounds.maxX) * 0.5;
  const cz = (mapBounds.minZ + mapBounds.maxZ) * 0.5;
  const scale = 135 / Math.max(80, mapBounds.maxX - mapBounds.minX, mapBounds.maxZ - mapBounds.minZ);
  miniCtx.fillStyle = '#ff3b3b';
  bots.forEach((b) => {
    if (b.hp > 0) {
      miniCtx.beginPath();
      miniCtx.arc(75 + (b.model.group.position.x - cx) * scale, 75 + (b.model.group.position.z - cz) * scale, 3, 0, Math.PI * 2);
      miniCtx.fill();
    }
  });
  miniCtx.save();
  miniCtx.translate(75 + (player.pos.x - cx) * scale, 75 + (player.pos.z - cz) * scale);
  miniCtx.rotate(-player.yaw);
  miniCtx.fillStyle = '#ffae00';
  miniCtx.beginPath(); miniCtx.moveTo(0, -6); miniCtx.lineTo(-4, 5); miniCtx.lineTo(4, 5); miniCtx.closePath(); miniCtx.fill();
  miniCtx.restore();
}

function endGame(won) {
  player.isGameOver = true; player.isPlaying = false; if (document.pointerLockElement) document.exitPointerLock();
  document.getElementById('overlayTitle').textContent = won ? 'BOOYAH!' : 'ELIMINATED';
  document.getElementById('overlayTitle').style.color = won ? '#ffae00' : '#ff3b3b';
  document.getElementById('overlaySub').textContent = `${player.name} | Kills: ${player.kills}`;
  document.getElementById('playBtn').textContent = 'PLAY AGAIN';
  overlayEl.style.display = 'flex';
}

function resetGame() {
  player.hp = 200; player.kills = 0; player.medCount = 2; player.isGameOver = false;
  WEAPONS.forEach((w) => (w.ammo = w.mag));
  glooWalls.forEach((g) => battleMap.remove(g.mesh)); glooWalls.length = 0;
  spawnBots(selectedBotCount);
  spawnGroundLoot();
  selectWeapon(0);
  startAirplaneDrop();
  updateHUD();
}

function collidesWithWall(x, z, currentY) {
  if (x <= mapBounds.minX || x >= mapBounds.maxX || z <= mapBounds.minZ || z >= mapBounds.maxZ) return true;
  if (mapSurfaces.length === 0) return false;
  const dirs = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1)];
  const origin = new THREE.Vector3(x, currentY + 0.1, z);
  for (let i = 0; i < dirs.length; i++) {
    wallRay.set(origin, dirs[i]);
    if (wallRay.intersectObjects(mapSurfaces, false).length > 0) return true;
  }
  return false;
}

function updateHUD() {
  const w = WEAPONS[player.weaponIdx];
  document.getElementById('hpText').textContent = Math.ceil(player.hp);
  document.getElementById('hpFill').style.width = `${(player.hp / 200) * 100}%`;
  document.getElementById('ammoText').textContent = w.ammo;
  document.getElementById('magText').textContent = w.mag;
  document.getElementById('glooCount').textContent = '∞';
  document.getElementById('medCount').textContent = player.medCount;
  document.getElementById('killCount').textContent = player.kills;
  document.getElementById('aliveCount').textContent = bots.filter((b) => b.hp > 0).length + 1;
}

const clock = new THREE.Clock();
let idleTimer = 0, frameCount = 0, cachedPlayerGroundY = 0;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05), now = performance.now() / 1000;
  frameCount++;

  if (player.inLobby) {
    if (playerModel.group) {
      idleTimer += dt; const breath = Math.sin(idleTimer * 1.6) * 0.012;
      playerModel.group.position.set(0, breath, 0); playerModel.group.rotation.y = Math.PI;
      if (playerModel.group.userData.mixer) playerModel.group.userData.mixer.update(dt);
    }
    lobbySlotVisuals.forEach((s) => {
      if (s.group.userData && s.group.userData.mixer) s.group.userData.mixer.update(dt);
    });
    camera.fov = 48; camera.updateProjectionMatrix();
    camera.position.set(0, 1.48, 4.1); camera.lookAt(0, 0.95, 0);
    updateLobbyNameplatePositions();
    renderer.render(scene, camera); return;
  }

  if (player.isPlaying && playerModel.group) {
    if (player.dropState === 'plane') {
      const step = planeState.speed * dt;
      planeState.pos.addScaledVector(planeState.dir, step);
      planeState.traveled += step;
      airplaneGroup.position.copy(planeState.pos);
      player.pos.copy(planeState.pos);
      altitudeText.textContent = `IN AIRPLANE — DRAG 360° • TAP JUMP`;

      if (planeState.traveled >= planeState.totalDist) ejectFromPlane();

      const planeCamDist = 8.5;
      const offset = new THREE.Vector3(
        Math.sin(player.yaw) * Math.cos(player.pitch),
        -Math.sin(player.pitch),
        Math.cos(player.yaw) * Math.cos(player.pitch)
      ).multiplyScalar(planeCamDist);
      camera.position.copy(planeState.pos).add(offset);
      camera.lookAt(planeState.pos);
      if (frameCount % 3 === 0) drawMinimap();
      renderer.render(scene, camera); return;
    }

    if (player.dropState === 'falling' || player.dropState === 'parachute') {
      const groundY = getGroundHeightFast(player.pos.x, player.pos.z, player.pos.y);
      const heightAbove = Math.max(0, player.pos.y - groundY);
      altitudeText.textContent = `ALTITUDE: ${Math.round(heightAbove)}m (DRAG 360°)`;

      if (player.dropState === 'falling' && heightAbove <= 4.0) openParachute();

      const descent = player.dropState === 'parachute' ? 2.2 : 5.5;
      player.pos.y -= descent * dt;

      const forward = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
      const right = new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
      const airMove = new THREE.Vector3();
      if (keys['KeyW']) airMove.add(forward); if (keys['KeyS']) airMove.sub(forward);
      if (keys['KeyA']) airMove.sub(right); if (keys['KeyD']) airMove.add(right);
      if (Math.abs(joyInput.x) > 0.1 || Math.abs(joyInput.y) > 0.1) { airMove.addScaledVector(forward, -joyInput.y); airMove.addScaledVector(right, joyInput.x); }
      if (airMove.lengthSq() > 0) {
        airMove.normalize().multiplyScalar(4.2 * dt);
        player.pos.x = clampToMapX(player.pos.x + airMove.x);
        player.pos.z = clampToMapZ(player.pos.z + airMove.z);
      }

      if (player.pos.y <= groundY) {
        player.pos.y = groundY; player.velY = 0; player.isGrounded = true;
        cachedPlayerGroundY = groundY;
        player.dropState = 'ground';
        parachuteMesh.visible = false;
        airplaneGroup.visible = false;
        airdropControls.style.display = 'none';
      }

      playerModel.group.position.copy(player.pos);
      playerModel.group.rotation.y = player.yaw;
      if (parachuteMesh.visible) { parachuteMesh.position.copy(player.pos); parachuteMesh.rotation.y = player.yaw; }
    } else {
      if (player.mouseDown && WEAPONS[player.weaponIdx].auto) tryShoot();
      if (player.isHealing) {
        player.healTimer += dt; document.getElementById('healFill').style.width = `${(player.healTimer / 2.5) * 100}%`;
        if (player.healTimer >= 2.5) { player.hp = Math.min(200, player.hp + 75); player.medCount--; cancelMedkit(); updateHUD(); }
      }

      let speed = 1.7;
      const isSprinting = keys['ShiftLeft'] || joyInput.isSprinting || manualSprint;
      if (isSprinting && !player.isCrouching && !player.isScoped && !player.isHealing) speed = 3.0;
      if (player.isCrouching || player.isScoped || player.isHealing) speed = 0.84;

      const forward = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw)), right = new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw)), move = new THREE.Vector3();
      if (keys['KeyW']) move.add(forward); if (keys['KeyS']) move.sub(forward); if (keys['KeyA']) move.sub(right); if (keys['KeyD']) move.add(right);
      if (Math.abs(joyInput.x) > 0.1 || Math.abs(joyInput.y) > 0.1) { move.addScaledVector(forward, -joyInput.y); move.addScaledVector(right, joyInput.x); }
      else if (manualSprint) move.add(forward);

      if (move.lengthSq() > 0) {
        move.normalize().multiplyScalar(speed * dt);
        const nx = clampToMapX(player.pos.x + move.x);
        const nz = clampToMapZ(player.pos.z + move.z);
        if (!collidesWithWall(nx, player.pos.z, player.pos.y)) player.pos.x = nx;
        if (!collidesWithWall(player.pos.x, nz, player.pos.y)) player.pos.z = nz;
        cachedPlayerGroundY = getGroundHeightFast(player.pos.x, player.pos.z, player.pos.y);

        if (playerModel.group.userData.mixer) {
          if (playerModel.group.userData.idleAction) playerModel.group.userData.idleAction.setEffectiveWeight(0);
          if (playerModel.group.userData.runAction) {
            playerModel.group.userData.runAction.setEffectiveWeight(1);
            playerModel.group.userData.runAction.timeScale = isSprinting ? 1.55 : 1.15;
          }
        }
      } else {
        if (playerModel.group.userData.mixer) {
          if (playerModel.group.userData.idleAction) playerModel.group.userData.idleAction.setEffectiveWeight(1);
          if (playerModel.group.userData.runAction) playerModel.group.userData.runAction.setEffectiveWeight(0);
        }
      }

      if (playerModel.group.userData.mixer) playerModel.group.userData.mixer.update(dt);

      if (keys['Space'] && player.isGrounded) { player.velY = 1.15; player.isGrounded = false; player.isCrouching = false; stanceText.textContent = 'STAND'; }
      player.velY -= 2.2 * dt; player.pos.y += player.velY * dt;
      if (player.pos.y <= cachedPlayerGroundY) { player.pos.y = cachedPlayerGroundY; player.velY = 0; player.isGrounded = true; }

      playerModel.group.position.copy(player.pos); playerModel.group.rotation.y = player.yaw;

      for (let i = 0; i < lootItems.length; i++) {
        const l = lootItems[i];
        if (l.collected) continue;
        l.mesh.rotation.y += dt * 1.8;
        if (player.pos.distanceTo(l.mesh.position) < 0.75) {
          l.collected = true;
          battleMap.remove(l.mesh);
          playTone('sine', 660, 1100, 0.12, 0.16);
          if (l.type === 'gun') { selectWeapon(l.weaponIdx); WEAPONS[l.weaponIdx].ammo = WEAPONS[l.weaponIdx].mag; }
          else if (l.type === 'ammo') { WEAPONS.forEach((w) => (w.ammo = w.mag)); }
          else if (l.type === 'medkit') { player.medCount++; }
          else if (l.type === 'coin' && window.addLobbyCoins) { window.addLobbyCoins(250); }
          if (window.showGameToast) window.showGameToast(`Picked up ${l.label}!`);
          updateHUD();
        }
      }

      bots.forEach((b, idx) => {
        if (b.hp <= 0) return;
        const bPos = b.model.group.position;
        const toP = player.pos.clone().sub(bPos);
        const dist = toP.length();

        if ((frameCount + idx) % 8 === 0) bPos.y = getGroundHeightFast(bPos.x, bPos.z, bPos.y);
        b.model.group.rotation.y = Math.atan2(-toP.x, -toP.z);

        if (dist <= b.stopDist) {
          if (b.hp > 5 && player.hp > 5 && now - b.lastShot > 1.25) {
            const orig = bPos.clone().add(new THREE.Vector3(0, 0.18, 0));
            const tgt = player.pos.clone().add(new THREE.Vector3(0, 0.18, 0));
            botRay.set(orig, tgt.clone().sub(orig).normalize());
            botRay.far = dist;
            const bh = botRay.intersectObjects(glooWalls.map((g) => g.mesh), false);
            b.lastShot = now;
            if (bh.length > 0) {
              spawnTracer(orig, bh[0].point, 0xff3b3b);
              damageGlooWall(bh[0].object, 35);
            } else {
              spawnTracer(orig, tgt, 0xff3b3b);
              if (Math.random() < 0.52) {
                player.hp = Math.max(0, player.hp - 12);
                updateHUD();
                if (player.hp <= 0) endGame(false);
              }
            }
          }
          if (b.model.mixer) {
            if (b.model.idleAction) b.model.idleAction.setEffectiveWeight(1);
            if (b.model.runAction) b.model.runAction.setEffectiveWeight(0);
          }
        } else {
          const chaseDir = toP.clone().normalize();
          bPos.x = clampToMapX(bPos.x + chaseDir.x * 1.1 * dt);
          bPos.z = clampToMapZ(bPos.z + chaseDir.z * 1.1 * dt);
          if (b.model.mixer) {
            if (b.model.idleAction) b.model.idleAction.setEffectiveWeight(0);
            if (b.model.runAction) b.model.runAction.setEffectiveWeight(1);
          }
        }
        if (b.model.mixer) b.model.mixer.update(dt);
      });
    }
    if (frameCount % 3 === 0) drawMinimap();
  }

  const w = WEAPONS[player.weaponIdx];
  camera.fov = THREE.MathUtils.lerp(camera.fov, player.isScoped ? w.scopeFov : 70, 0.2); camera.updateProjectionMatrix();

  if (playerModel.group) {
    const isAir = player.dropState === 'falling' || player.dropState === 'parachute';
    const pivot = player.pos.clone().add(new THREE.Vector3(0, isAir ? 0.3 : (player.isCrouching ? 0.06 : 0.16), 0)).addScaledVector(new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw)), (isAir || (player.isScoped && player.weaponIdx === 2)) ? 0 : 0.14);
    const camDist = isAir ? 2.2 : player.isScoped ? (player.weaponIdx === 2 ? 0.05 : 0.2) : 0.55;
    const desired = pivot.clone().add(new THREE.Vector3(Math.sin(player.yaw) * Math.cos(player.pitch), -Math.sin(player.pitch), Math.cos(player.yaw) * Math.cos(player.pitch)).multiplyScalar(camDist));
    camera.position.copy(desired);
    if (isAir) camera.lookAt(pivot);
    else { camera.rotation.order = 'YXZ'; camera.rotation.y = player.yaw; camera.rotation.x = player.pitch; }
  }

  renderer.render(scene, camera);
}

window.addEventListener('resize', () => { camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix(); renderer.setSize(window.innerWidth, window.innerHeight); });
selectWeapon(0);
animate();