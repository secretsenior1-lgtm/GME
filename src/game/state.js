import * as THREE from 'three';

export const WEAPONS = [
  { name: 'AK-47', mag: 30, ammo: 30, dmg: 34, headDmg: 115, rate: 0.12, auto: true, pellets: 1, spread: 0.008, scopeFov: 44, color: 0x222222 },
  { name: 'M1887', mag: 2, ammo: 2, dmg: 26, headDmg: 55, rate: 0.55, auto: false, pellets: 6, spread: 0.065, scopeFov: 56, color: 0x5d4037 },
  { name: 'AWM', mag: 5, ammo: 5, dmg: 150, headDmg: 300, rate: 1.15, auto: false, pellets: 1, spread: 0.001, scopeFov: 16, color: 0x2e7d32 }
];

const isTouchDevice = 'ontouchstart' in window || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
const savedSens = Number(localStorage.getItem('ff_look_sens'));

export const game = {
  sfxEnabled: true,
  mobileMode: isTouchDevice,
  ultraGraphics: !isTouchDevice,
  safeZoneEnabled: true,
  lookSensitivity: Number.isFinite(savedSens) && savedSens > 0 ? savedSens : 1.99,
  allAssetsReady: false,
  selectedBotCount: 8,
  cachedPlayerGroundY: 0,
  manualSprint: false,
  stopRunForFire: false,
  fireAnimTimer: 0,
  isDraggingGloo: false,
  glooPreviewYaw: 0,
  glooPreviewDist: 2.5,
  isEditingHud: false,
  currentSquadType: 'solo',
  squadMembersState: [null, null, null],
  playerTemplate: null,
  lobbyYaw: Math.PI
};

export const playerModel = { group: null, muzzle: null };

export const player = {
  name: 'PLAYER_01',
  pos: new THREE.Vector3(0, 0, 0),
  velY: 0,
  yaw: 0,
  modelYaw: 0,
  pitch: 0,
  hp: 200,
  kills: 0,
  slots: [0, null],
  activeSlot: 0,
  weaponIdx: 0,
  medCount: 2,
  isHealing: false,
  healTimer: 0,
  isGrounded: true,
  isCrouching: false,
  isScoped: false,
  inLobby: true,
  isPlaying: false,
  isGameOver: false,
  mouseDown: false,
  lastShot: 0,
  radius: 0.55
};

export const keys = {};
export const joyInput = { x: 0, y: 0, isSprinting: false };
export const mapBounds = { minX: -110, maxX: 110, minY: 0, maxY: 20, minZ: -110, maxZ: 110 };
export const spawnAnchor = new THREE.Vector3(0, 0, 0);

export const zoneState = {
  centerX: 0, centerZ: 0, radius: 140, targetRadius: 140,
  minRadius: 14, countdown: 10, shrinkStep: 18
};

export const glooWalls = [];
export const mapSurfaces = [];
export const lootItems = [];
export const bots = [];

export const customModels = {
  ak47: null, m1887: null, awm: null, ammo: null,
  coins: null, medkit: null, gloo_pickup: null, gloo_wall: null
};

export const animations = {
  idle: null, run: null, sprint: null,
  crouchIdle: null, crouchWalk: null, stableJump: null, runningJump: null,
  fire: null, crouchFire: null, jumpFire: null
};

const AudioCtx = window.AudioContext || window.webkitAudioContext;
let audioCtx = null;

export function initAudio() {
  if (!audioCtx) audioCtx = new AudioCtx();
  if (audioCtx.state === 'suspended') audioCtx.resume();
}

export function playTone(type, f1, f2, dur, vol = 0.2) {
  if (!game.sfxEnabled) return;
  initAudio();
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f1, now);
  osc.frequency.exponentialRampToValueAtTime(f2, now + dur);
  gain.gain.setValueAtTime(vol, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + dur + 0.02);
}

export function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export function applyCharacterScale(group, inLobby) {
  if (!group) return;
  group.scale.set(1.0, 1.0, 1.0);
}

export function setSensitivity(val) {
  game.lookSensitivity = Math.max(0.2, Math.min(2.5, val));
  localStorage.setItem('ff_look_sens', String(game.lookSensitivity));
  const pct = Math.round(game.lookSensitivity * 100);
  const slider = document.getElementById('sensSliderPause');
  const label = document.getElementById('sensValPause');
  if (slider) slider.value = pct;
  if (label) label.textContent = `${pct}%`;
}