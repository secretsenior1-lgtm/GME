import * as THREE from 'three';
import {
  game, player, playerModel, mapBounds, spawnAnchor, zoneState,
  glooWalls, mapSurfaces, applyCharacterScale
} from './state.js';

export const scene = new THREE.Scene();
scene.background = null;
scene.fog = new THREE.FogExp2(0x101828, 0.015);

export const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.05, 450);
export const renderer = new THREE.WebGLRenderer({
  antialias: !game.mobileMode, // Antialiasing on PC; off on mobile for 60 FPS
  alpha: true,
  powerPreference: 'high-performance'
});

function getTargetPixelRatio() {
  if (game.mobileMode) {
    return Math.min(window.devicePixelRatio, game.ultraGraphics ? 1.35 : 1.0);
  }
  return Math.min(window.devicePixelRatio, game.ultraGraphics ? 1.75 : 1.2);
}

renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(getTargetPixelRatio());
// Real-time shadows are the #1 lag source on mobile GPUs — keep enabled on PC only
renderer.shadowMap.enabled = !game.mobileMode && game.ultraGraphics;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.22;
document.body.appendChild(renderer.domElement);

// 4x anisotropy keeps mobile textures sharp with almost zero FPS cost
export const maxAnisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());

export function toggleGraphics() {
  game.ultraGraphics = !game.ultraGraphics;
  renderer.setPixelRatio(getTargetPixelRatio());
  renderer.shadowMap.enabled = !game.mobileMode && game.ultraGraphics;
  return game.ultraGraphics ? 'ULTRA' : 'SMOOTH';
}

// ================= LIGHTING =================
const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x1e293b, 1.05);
scene.add(hemiLight);

const sun = new THREE.DirectionalLight(0xfff4e0, 1.85);
sun.position.set(50, 85, 40);
sun.castShadow = !game.mobileMode;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -60; sun.shadow.camera.right = 60; sun.shadow.camera.top = 60; sun.shadow.camera.bottom = -60;
scene.add(sun);

const lobbyRimLight = new THREE.SpotLight(0x38bdf8, 5.0, 18, Math.PI / 4, 0.5);
lobbyRimLight.position.set(-2.6, 3.2, -2.4);
scene.add(lobbyRimLight);

const lobbyFill = new THREE.DirectionalLight(0xffedd5, 1.25);
lobbyFill.position.set(3.5, 6, 5);
scene.add(lobbyFill);

// ================= LOBBY STAGE =================
export const lobbyStage = new THREE.Group();
const podium = new THREE.Mesh(
  new THREE.CylinderGeometry(2.1, 2.5, 0.24, 32),
  new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.88, roughness: 0.2 })
);
podium.position.y = -0.12; podium.receiveShadow = !game.mobileMode;

const innerRing = new THREE.Mesh(new THREE.TorusGeometry(2.12, 0.035, 12, 48), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
innerRing.rotation.x = Math.PI / 2; innerRing.position.y = 0.01;
const outerRing = new THREE.Mesh(new THREE.TorusGeometry(2.5, 0.025, 10, 48), new THREE.MeshBasicMaterial({ color: 0xffae00 }));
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

// ================= BATTLE MAP & SAFE ZONE =================
export const battleMap = new THREE.Group();
battleMap.visible = false;
scene.add(battleMap);

export const zoneWallMesh = new THREE.Mesh(
  new THREE.CylinderGeometry(1, 1, 90, 48, 1, true),
  new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false })
);
zoneWallMesh.position.set(0, 35, 0);
battleMap.add(zoneWallMesh);

export function resetSafeZone() {
  const halfX = Math.max(40, (mapBounds.maxX - mapBounds.minX) * 0.5);
  const halfZ = Math.max(40, (mapBounds.maxZ - mapBounds.minZ) * 0.5);
  const outerR = Math.hypot(halfX, halfZ) + 14;
  zoneState.centerX = 0;
  zoneState.centerZ = 0;
  zoneState.radius = outerR;
  zoneState.targetRadius = outerR;
  zoneState.shrinkStep = Math.max(10, (outerR - zoneState.minRadius) / 6);
  zoneState.countdown = 10;
  zoneWallMesh.visible = game.safeZoneEnabled;
  zoneWallMesh.position.set(zoneState.centerX, 35, zoneState.centerZ);
  zoneWallMesh.scale.set(zoneState.radius, 1, zoneState.radius);
}

export function setEnvironment(inLobby) {
  document.body.classList.toggle('in-lobby', inLobby);
  document.body.classList.toggle('in-battle', !inLobby);
  lobbyStage.visible = inLobby;
  battleMap.visible = !inLobby;
  lobbyRimLight.visible = inLobby;
  lobbyFill.visible = inLobby;
  scene.background = inLobby ? null : new THREE.Color(0x64b5f6);
  scene.fog.color.setHex(inLobby ? 0x101828 : 0x81d4fa);
  scene.fog.density = inLobby ? 0.015 : 0.0045;
  applyCharacterScale(playerModel.group, inLobby);
}

// ================= OPTIMIZED COLLISIONS & TERRAIN RAYCASTING =================
const groundRay = new THREE.Raycaster();
const wallRay = new THREE.Raycaster();
const camRay = new THREE.Raycaster();
wallRay.far = player.radius + 0.35;

// 4 cardinal rays instead of 8 cuts mobile CPU collision cost in half
const WALL_DIRS = [
  new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0),
  new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1)
];

const tempOrigin = new THREE.Vector3();
const downDir = new THREE.Vector3(0, -1, 0);

export function clampToMapX(x) { return Math.max(mapBounds.minX, Math.min(mapBounds.maxX, x)); }
export function clampToMapZ(z) { return Math.max(mapBounds.minZ, Math.min(mapBounds.maxZ, z)); }

export function getGroundHeightFast(x, z, currentY) {
  if (mapSurfaces.length === 0) return currentY;
  groundRay.far = 25;
  tempOrigin.set(x, currentY + 2.5, z);
  groundRay.set(tempOrigin, downDir);
  const localHits = groundRay.intersectObjects(mapSurfaces, false);
  if (localHits.length > 0) return localHits[0].point.y;

  groundRay.far = 600;
  tempOrigin.set(x, mapBounds.maxY + 80, z);
  groundRay.set(tempOrigin, downDir);
  const rescueHits = groundRay.intersectObjects(mapSurfaces, false);
  if (rescueHits.length > 0) return rescueHits[0].point.y;
  return null;
}

export function findSafeSpawnPoint(startX = 0, startZ = 0) {
  if (mapSurfaces.length === 0) return new THREE.Vector3(startX, 0, startZ);
  groundRay.far = 600;
  const rayTop = mapBounds.maxY + 80;
  const radii = [0, 4, 10, 20, 35, 50];
  for (const r of radii) {
    const steps = r === 0 ? 1 : 8;
    for (let s = 0; s < steps; s++) {
      const ang = (s / steps) * Math.PI * 2;
      const x = clampToMapX(startX + Math.cos(ang) * r);
      const z = clampToMapZ(startZ + Math.sin(ang) * r);
      tempOrigin.set(x, rayTop, z);
      groundRay.set(tempOrigin, downDir);
      const hits = groundRay.intersectObjects(mapSurfaces, false);
      if (hits.length > 0) return new THREE.Vector3(x, hits[0].point.y + 0.08, z);
    }
  }
  return new THREE.Vector3(startX, 0, startZ);
}

export function placePlayerAtMapCenter() {
  const spawn = findSafeSpawnPoint(spawnAnchor.x, spawnAnchor.z);
  player.pos.copy(spawn);
  game.cachedPlayerGroundY = spawn.y;
  player.velY = 0;
  player.isGrounded = true;
  if (playerModel.group) {
    playerModel.group.visible = true;
    playerModel.group.position.copy(player.pos);
  }
}

export function collidesWithWall(x, z, currentY) {
  if (x <= mapBounds.minX || x >= mapBounds.maxX || z <= mapBounds.minZ || z >= mapBounds.maxZ) return true;
  tempOrigin.set(x, currentY + 0.85, z);
  const glooMeshes = glooWalls.length > 0 ? glooWalls.map((g) => g.mesh) : null;

  for (let i = 0; i < WALL_DIRS.length; i++) {
    wallRay.set(tempOrigin, WALL_DIRS[i]);
    if (mapSurfaces.length > 0 && wallRay.intersectObjects(mapSurfaces, false).length > 0) return true;
    if (glooMeshes && wallRay.intersectObjects(glooMeshes, true).length > 0) return true;
  }
  return false;
}

let camCheckCounter = 0;
let cachedCamDist = 3.2;

export function updateBattleCamera(weapon) {
  camera.fov = THREE.MathUtils.lerp(camera.fov, player.isScoped ? weapon.scopeFov : 70, 0.2);
  camera.updateProjectionMatrix();

  if (!playerModel.group) return;
  const pivot = player.pos.clone()
    .add(new THREE.Vector3(0, player.isCrouching ? 0.8 : 1.45, 0))
    .addScaledVector(
      new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw)),
      (player.isScoped && player.weaponIdx === 2) ? 0 : 0.55
    );
  const targetDist = player.isScoped ? (player.weaponIdx === 2 ? 0.2 : 1.2) : 3.2;
  const camDir = new THREE.Vector3(
    Math.sin(player.yaw) * Math.cos(player.pitch),
    -Math.sin(player.pitch),
    Math.cos(player.yaw) * Math.cos(player.pitch)
  ).normalize();

  // Check camera-to-wall collision every 2nd frame on mobile to save CPU
  camCheckCounter++;
  if (!game.mobileMode || camCheckCounter % 2 === 0) {
    camRay.set(pivot, camDir);
    camRay.far = targetDist;
    const camHits = camRay.intersectObjects(mapSurfaces, false);
    cachedCamDist = (camHits.length > 0 && camHits[0].distance < targetDist)
      ? Math.max(0.25, camHits[0].distance - 0.35)
      : targetDist;
  }

  camera.position.copy(pivot).addScaledVector(camDir, Math.min(targetDist, cachedCamDist));
  camera.rotation.order = 'YXZ';
  camera.rotation.y = player.yaw;
  camera.rotation.x = player.pitch;
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});