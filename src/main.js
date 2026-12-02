import * as THREE from 'three';
import { initLobby } from './lobby.js';
import {
  WEAPONS, game, player, playerModel, keys, joyInput, zoneState,
  initAudio, lerpAngle, setSensitivity
} from './game/state.js';
import {
  scene, camera, renderer, zoneWallMesh, toggleGraphics, setEnvironment,
  clampToMapX, clampToMapZ, getGroundHeightFast, collidesWithWall, updateBattleCamera
} from './game/world.js';
import { initAssetSystem } from './game/assets.js';
import {
  lobbySlotVisuals, applySquad, setSquadMembers, updateLobbyNameplatePositions,
  setCharacterAnimation, refreshPlayerWeaponVisuals, setupRiggedCharacterTemplate
} from './game/characters.js';
import {
  selectSlot, tryShoot, cancelMedkit, updateHUD, resetGame,
  updateLoot, updateBots, drawMinimap, canPlayerFireNow, updateGlooGhostTransform
} from './game/combat.js';
import { initControls, updateMobileUI } from './game/controls.js';

const lobbyEl = document.getElementById('lobby');
const hudEl = document.getElementById('hud');
const overlayEl = document.getElementById('overlay');
const zoneStatusEl = document.getElementById('zoneStatus');
const stanceText = document.getElementById('stanceText');
const healFillEl = document.getElementById('healFill');

const tempForward = new THREE.Vector3();
const tempRight = new THREE.Vector3();
const tempMove = new THREE.Vector3();
const tempMoveDir = new THREE.Vector3();

function startMatch(botCount = 8) {
  if (!game.allAssetsReady) {
    if (window.showGameToast) window.showGameToast('Please download all assets first!');
    return;
  }
  initAudio();
  game.selectedBotCount = botCount;
  player.name = document.getElementById('playerNameInput').value.trim() || 'PLAYER_01';
  player.inLobby = false;
  setEnvironment(false);
  lobbyEl.style.display = 'none';
  hudEl.style.display = 'block';
  overlayEl.style.display = 'none';
  resetGame();
  updateMobileUI();
  if (game.mobileMode) player.isPlaying = true;
  else document.body.requestPointerLock();
}

setEnvironment(true);
initControls();

initLobby({
  playerModel, WEAPONS, startMatch, applySquad, setSquadMembers,
  toggleSound: () => (game.sfxEnabled = !game.sfxEnabled),
  toggleMobile: () => { game.mobileMode = !game.mobileMode; updateMobileUI(); },
  toggleGraphics,
  toggleSafeZone: () => { game.safeZoneEnabled = !game.safeZoneEnabled; zoneWallMesh.visible = game.safeZoneEnabled; return game.safeZoneEnabled; },
  getSensitivity: () => game.lookSensitivity,
  setSensitivity
});

initAssetSystem({
  onCharacterReady: (fbxObj) => setupRiggedCharacterTemplate(fbxObj),
  onAllReady: () => refreshPlayerWeaponVisuals()
});

selectSlot(0);

// ================= MAIN GAME LOOP =================
const clock = new THREE.Clock();
let idleTimer = 0;
let frameCount = 0;
let hudSyncTimer = 0;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const now = performance.now() / 1000;
  frameCount++;

  if (player.inLobby) {
    if (playerModel.group) {
      idleTimer += dt;
      playerModel.group.position.set(0, Math.sin(idleTimer * 1.6) * 0.012, 0);
      playerModel.group.rotation.y = game.lobbyYaw;
      setCharacterAnimation(playerModel.group, 'idle', 1.0);
      if (playerModel.group.userData.mixer) playerModel.group.userData.mixer.update(dt);
    }
    for (let i = 0; i < lobbySlotVisuals.length; i++) {
      const s = lobbySlotVisuals[i];
      if (s.group.userData && s.group.userData.mixer) s.group.userData.mixer.update(dt);
    }
    camera.fov = 48; camera.updateProjectionMatrix();
    camera.position.set(0, 1.48, 4.1); camera.lookAt(0, 0.95, 0);
    updateLobbyNameplatePositions();
    renderer.render(scene, camera);
    return;
  }

  if (player.isPlaying && playerModel.group) {
    // 1. Safe Zone Shrink
    if (game.safeZoneEnabled) {
      zoneState.countdown -= dt;
      if (zoneState.countdown <= 0) {
        zoneState.targetRadius = Math.max(zoneState.minRadius, zoneState.targetRadius - zoneState.shrinkStep);
        zoneState.countdown = 10;
      }
      if (zoneState.radius > zoneState.targetRadius) {
        zoneState.radius = Math.max(zoneState.targetRadius, zoneState.radius - 4.5 * dt);
        zoneWallMesh.scale.set(zoneState.radius, 1, zoneState.radius);
      }

      const distFromCenter = Math.hypot(player.pos.x - zoneState.centerX, player.pos.z - zoneState.centerZ);
      if (distFromCenter > zoneState.radius) {
        zoneStatusEl.textContent = 'OUTSIDE ZONE!';
        zoneStatusEl.className = 'stat zone-danger';
        if (player.hp > 50) {
          player.hp = Math.max(50, player.hp - 5 * dt);
          hudSyncTimer += dt;
          if (hudSyncTimer >= 0.15) { hudSyncTimer = 0; updateHUD(); }
        }
      } else {
        zoneStatusEl.textContent = `ZONE SHRINKS: ${Math.ceil(zoneState.countdown)}s`;
        zoneStatusEl.className = 'stat zone-warn';
      }
    } else {
      zoneStatusEl.textContent = 'SAFE ZONE: OFF';
      zoneStatusEl.className = 'stat zone-warn';
    }

    // 2. Medkit & Auto-Fire
    if (player.isHealing) {
      player.healTimer += dt;
      healFillEl.style.width = `${(player.healTimer / 2.5) * 100}%`;
      if (player.healTimer >= 2.5) { player.hp = Math.min(200, player.hp + 75); player.medCount--; cancelMedkit(); updateHUD(); }
    }
    if (player.mouseDown && WEAPONS[player.weaponIdx].auto && canPlayerFireNow()) {
      tryShoot();
    }
    if (game.fireAnimTimer > 0) {
      game.fireAnimTimer = Math.max(0, game.fireAnimTimer - dt);
    }

    // 3. Player Movement & Ground-Synced Speed Calculation
    let maxSpeed = 6.0;
    const isSprinting = keys['ShiftLeft'] || joyInput.isSprinting || game.manualSprint;
    if (isSprinting && !player.isCrouching && !player.isScoped && !player.isHealing) maxSpeed = 10.5;
    if (player.isCrouching || player.isScoped || player.isHealing) maxSpeed = 3.0;

    tempForward.set(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
    tempRight.set(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
    tempMove.set(0, 0, 0);

    if (!game.stopRunForFire) {
      if (keys['KeyW']) tempMove.add(tempForward); if (keys['KeyS']) tempMove.sub(tempForward);
      if (keys['KeyA']) tempMove.sub(tempRight); if (keys['KeyD']) tempMove.add(tempRight);
      if (Math.abs(joyInput.x) > 0.1 || Math.abs(joyInput.y) > 0.1) {
        tempMove.addScaledVector(tempForward, -joyInput.y);
        tempMove.addScaledVector(tempRight, joyInput.x);
      } else if (game.manualSprint) {
        tempMove.add(tempForward);
      }
    }

    const inputMag = Math.min(1, tempMove.length());
    const isMoving = inputMag > 0.05;
    let actualGroundSpeed = 0;

    if (isMoving) {
      const prevX = player.pos.x;
      const prevZ = player.pos.z;
      tempMoveDir.copy(tempMove).normalize();
      const stepDist = maxSpeed * inputMag * dt;
      const nx = clampToMapX(player.pos.x + tempMoveDir.x * stepDist);
      const nz = clampToMapZ(player.pos.z + tempMoveDir.z * stepDist);
      if (!collidesWithWall(nx, player.pos.z, player.pos.y)) player.pos.x = nx;
      if (!collidesWithWall(player.pos.x, nz, player.pos.y)) player.pos.z = nz;

      actualGroundSpeed = Math.hypot(player.pos.x - prevX, player.pos.z - prevZ) / Math.max(dt, 0.001);

      if (!player.isScoped && !player.mouseDown && game.fireAnimTimer <= 0) {
        player.modelYaw = lerpAngle(player.modelYaw, Math.atan2(-tempMoveDir.x, -tempMoveDir.z), 0.24);
      }
      const gY = getGroundHeightFast(player.pos.x, player.pos.z, player.pos.y);
      if (gY !== null) game.cachedPlayerGroundY = gY;
    }

    if (player.isScoped || player.mouseDown || game.fireAnimTimer > 0) {
      player.modelYaw = lerpAngle(player.modelYaw, player.yaw, 0.35);
    }

    // 4. Jump & Gravity
    if (keys['Space'] && player.isGrounded) {
      game.stopRunForFire = false;
      player.velY = 3.2; player.isGrounded = false; player.isCrouching = false; stanceText.textContent = 'STAND';
    }
    player.velY -= 5.5 * dt;
    player.pos.y += player.velY * dt;
    if (player.pos.y <= game.cachedPlayerGroundY) {
      player.pos.y = game.cachedPlayerGroundY; player.velY = 0; player.isGrounded = true;
    }

    // 5. Character Animations
    const isFiringNow = game.fireAnimTimer > 0;
    if (!player.isGrounded) {
      setCharacterAnimation(playerModel.group, isFiringNow ? 'jumpFire' : (isMoving ? 'runningJump' : 'stableJump'), 1.2);
    } else if (player.isCrouching) {
      if (isFiringNow && actualGroundSpeed <= 0.2) {
        setCharacterAnimation(playerModel.group, 'crouchFire', 1.0);
      } else if (actualGroundSpeed > 0.2) {
        setCharacterAnimation(playerModel.group, 'crouchWalk', Math.max(0.7, actualGroundSpeed / 2.2));
      } else {
        setCharacterAnimation(playerModel.group, 'crouchIdle', 1.0);
      }
    } else if (actualGroundSpeed > 0.2) {
      if (isSprinting) {
        setCharacterAnimation(playerModel.group, 'sprint', Math.max(0.9, actualGroundSpeed / 6.8));
      } else {
        setCharacterAnimation(playerModel.group, 'run', Math.max(0.7, actualGroundSpeed / 4.2));
      }
    } else {
      setCharacterAnimation(playerModel.group, isFiringNow ? 'fire' : 'idle', 1.0);
    }
    if (playerModel.group.userData.mixer) playerModel.group.userData.mixer.update(dt);

    playerModel.group.position.copy(player.pos);
    playerModel.group.rotation.y = player.modelYaw;

    if (game.isDraggingGloo) updateGlooGhostTransform();

    // 6. Loot, Bots & Minimap
    updateLoot(now);
    updateBots(dt, now, frameCount);
    const minimapStride = game.mobileMode ? 5 : 3;
    if (frameCount % minimapStride === 0) drawMinimap();
  }

  updateBattleCamera(WEAPONS[player.weaponIdx]);
  renderer.render(scene, camera);
}

animate();