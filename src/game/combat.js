import * as THREE from 'three';
import {
  WEAPONS, game, player, playerModel, keys, joyInput, spawnAnchor, zoneState,
  glooWalls, mapSurfaces, lootItems, bots, playTone
} from './state.js';
import {
  scene, camera, battleMap, clampToMapX, clampToMapZ,
  getGroundHeightFast, findSafeSpawnPoint, placePlayerAtMapCenter, resetSafeZone
} from './world.js';
import { buildRealisticLootModel, buildTacticalGlooWallModel } from './assets.js';
import { createCharacterInstance, setCharacterAnimation, refreshPlayerWeaponVisuals } from './characters.js';

const raycaster = new THREE.Raycaster();
const botRay = new THREE.Raycaster();

const crosshair = document.getElementById('crosshair');
const sniperScope = document.getElementById('sniperScope');
const hitMarker = document.getElementById('hitMarker');
const damageContainer = document.getElementById('damageContainer');
const killFeed = document.getElementById('killFeed');
const miniCtx = document.getElementById('minimap').getContext('2d');
const overlayEl = document.getElementById('overlay');

// ================= LIVE DRAGGABLE GLOO WALL PREVIEW =================
let glooGhost = null;

function ensureGlooGhost() {
  if (!glooGhost) {
    glooGhost = buildTacticalGlooWallModel();
    glooGhost.traverse((child) => {
      if (child.isMesh && child.material) {
        child.material = child.material.clone();
        child.material.transparent = true;
        child.material.opacity = 0.52;
        child.material.depthWrite = false;
      }
    });
    battleMap.add(glooGhost);
  }
  glooGhost.visible = true;
}

export function beginGlooDrag() {
  if (!player.isPlaying || player.inLobby) return;
  game.isDraggingGloo = true;
  game.glooPreviewYaw = player.yaw;
  game.glooPreviewDist = 2.5;
  ensureGlooGhost();
  updateGlooGhostTransform();
}

export function updateGlooDragOffset(dx, dy) {
  if (!game.isDraggingGloo) return;
  game.glooPreviewYaw -= dx * 0.008;
  game.glooPreviewDist = Math.max(1.6, Math.min(4.8, game.glooPreviewDist - dy * 0.012));
  updateGlooGhostTransform();
}

export function updateGlooGhostTransform() {
  if (!glooGhost || !game.isDraggingGloo) return;
  const fwdX = -Math.sin(game.glooPreviewYaw);
  const fwdZ = -Math.cos(game.glooPreviewYaw);
  const px = clampToMapX(player.pos.x + fwdX * game.glooPreviewDist);
  const pz = clampToMapZ(player.pos.z + fwdZ * game.glooPreviewDist);
  glooGhost.position.set(px, player.pos.y, pz);
  glooGhost.rotation.y = game.glooPreviewYaw + Math.PI;
}

export function cancelGlooDrag() {
  game.isDraggingGloo = false;
  if (glooGhost) glooGhost.visible = false;
}

export function finishGlooDragDeploy() {
  if (!game.isDraggingGloo) return;
  const yaw = game.glooPreviewYaw;
  const dist = game.glooPreviewDist;
  cancelGlooDrag();
  if (!player.isPlaying) return;

  playTone('sine', 220, 620, 0.14);
  const fwdX = -Math.sin(yaw);
  const fwdZ = -Math.cos(yaw);
  const px = clampToMapX(player.pos.x + fwdX * dist);
  const pz = clampToMapZ(player.pos.z + fwdZ * dist);

  const glooGroup = buildTacticalGlooWallModel();
  glooGroup.position.set(px, player.pos.y, pz);
  glooGroup.rotation.y = yaw + Math.PI;
  battleMap.add(glooGroup);
  glooWalls.push({ mesh: glooGroup, hp: 100 });
  if (glooWalls.length > 25) battleMap.remove(glooWalls.shift().mesh);
  updateHUD();
}

export function hasMovementInput() {
  if (keys['KeyW'] || keys['KeyS'] || keys['KeyA'] || keys['KeyD']) return true;
  if (Math.abs(joyInput.x) > 0.1 || Math.abs(joyInput.y) > 0.1) return true;
  if (game.manualSprint) return true;
  return false;
}

export function canPlayerFireNow() {
  if (player.isGrounded && hasMovementInput()) return false;
  return true;
}

// ================= 2-GUN REPLACE PROMPT =================
const lootReplacePrompt = document.getElementById('lootReplacePrompt');
const replaceTitle = document.getElementById('replaceTitle');
const replaceSlot0 = document.getElementById('replaceSlot0');
const replaceSlot1 = document.getElementById('replaceSlot1');
const replaceCancel = document.getElementById('replaceCancel');
let pendingGunLoot = null;

export function closeReplacePrompt() {
  pendingGunLoot = null;
  lootReplacePrompt.style.display = 'none';
}

function openReplacePrompt(lootItem) {
  pendingGunLoot = lootItem;
  replaceTitle.textContent = `Slots full! Replace a gun with ${lootItem.label}?`;
  replaceSlot0.textContent = `1: ${WEAPONS[player.slots[0]].name}`;
  replaceSlot1.textContent = `2: ${WEAPONS[player.slots[1]].name}`;
  lootReplacePrompt.style.display = 'flex';
}

function confirmReplaceSlot(slotIdx) {
  if (!pendingGunLoot) return;
  const newWIdx = pendingGunLoot.weaponIdx;
  player.slots[slotIdx] = newWIdx;
  WEAPONS[newWIdx].ammo = WEAPONS[newWIdx].mag;
  pendingGunLoot.collected = true;
  battleMap.remove(pendingGunLoot.mesh);
  selectSlot(slotIdx);
  if (window.showGameToast) window.showGameToast(`Equipped ${WEAPONS[newWIdx].name} in Slot ${slotIdx + 1}`);
  closeReplacePrompt();
}

replaceSlot0.onclick = (e) => { e.stopPropagation(); confirmReplaceSlot(0); };
replaceSlot1.onclick = (e) => { e.stopPropagation(); confirmReplaceSlot(1); };
replaceCancel.onclick = (e) => { e.stopPropagation(); closeReplacePrompt(); };

// ================= WEAPONS, SCOPE, GLOO & MEDKIT =================
export function updateHUD() {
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

export function updateScopeVisuals() {
  const isAWM = player.weaponIdx === 2;
  sniperScope.style.display = player.isScoped && isAWM ? 'block' : 'none';
  crosshair.style.display = player.isScoped && isAWM ? 'none' : 'flex';
  if (playerModel.group) playerModel.group.visible = !(player.isScoped && isAWM);
  crosshair.classList.toggle('scoped', player.isScoped);
}

export function selectSlot(slotIdx) {
  if (slotIdx < 0 || slotIdx > 1) return;
  if (player.slots[slotIdx] === null) {
    if (window.showGameToast) window.showGameToast(`Slot ${slotIdx + 1} is empty!`);
    return;
  }
  player.activeSlot = slotIdx;
  player.weaponIdx = player.slots[slotIdx];
  const w = WEAPONS[player.weaponIdx];
  document.getElementById('weaponName').textContent = w.name;
  for (let i = 0; i < 2; i++) {
    const slotEl = document.getElementById(`slot${i}`);
    if (slotEl) {
      slotEl.classList.toggle('active', i === slotIdx);
      slotEl.textContent = player.slots[i] !== null ? `${i + 1}: ${WEAPONS[player.slots[i]].name}` : `${i + 1}: EMPTY`;
    }
  }
  playTone('triangle', 420, 620, 0.06, 0.1);
  refreshPlayerWeaponVisuals();
  updateScopeVisuals();
  updateHUD();
}

export function deployGlooWall() {
  if (!player.isPlaying) return;
  playTone('sine', 220, 620, 0.14);
  const forward = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  const pos = player.pos.clone().addScaledVector(forward, 2.5);
  pos.y = player.pos.y;

  const glooGroup = buildTacticalGlooWallModel();
  glooGroup.position.copy(pos);
  glooGroup.rotation.y = player.yaw + Math.PI;
  battleMap.add(glooGroup);
  glooWalls.push({ mesh: glooGroup, hp: 100 });
  if (glooWalls.length > 25) battleMap.remove(glooWalls.shift().mesh);
  updateHUD();
}

export function startMedkit() {
  if (player.medCount <= 0 || player.hp >= 200 || player.isHealing || !player.isPlaying) return;
  player.isHealing = true;
  player.healTimer = 0;
  document.getElementById('healBarBox').style.display = 'block';
}

export function cancelMedkit() {
  player.isHealing = false;
  player.healTimer = 0;
  document.getElementById('healBarBox').style.display = 'none';
}

// ================= LOOT & BOTS SPAWNING =================
export function spawnGroundLoot() {
  lootItems.forEach((l) => battleMap.remove(l.mesh));
  lootItems.length = 0;

  const types = [
    { type: 'gun', weaponIdx: 0, label: 'AK-47', color: 0xff9800 },
    { type: 'gun', weaponIdx: 1, label: 'M1887', color: 0xf44336 },
    { type: 'gun', weaponIdx: 2, label: 'AWM', color: 0x4caf50 },
    { type: 'ammo', label: 'AMMO BOX', color: 0x38bdf8 },
    { type: 'medkit', label: 'MEDKIT', color: 0x00e676 },
    { type: 'gloo', label: 'GLOO WALL', color: 0x22d3ee },
    { type: 'coin', label: 'FF COINS', color: 0xffd600 }
  ];

  const count = game.mobileMode ? 24 : 35;
  for (let i = 0; i < count; i++) {
    const def = types[i % types.length];
    const angle = Math.random() * Math.PI * 2;
    const dist = 4 + Math.random() * 48;
    const lx = clampToMapX(spawnAnchor.x + Math.cos(angle) * dist);
    const lz = clampToMapZ(spawnAnchor.z + Math.sin(angle) * dist);
    const pt = findSafeSpawnPoint(lx, lz);

    const group = new THREE.Group();
    const model = buildRealisticLootModel(def);
    if (def.type === 'gun') { model.rotation.x = Math.PI / 2; model.position.y = 0.08; }

    const shimmerMat = new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0.22,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    });
    const shimmer = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 0.75), shimmerMat);
    shimmer.position.y = 0.42;

    group.add(model, shimmer);
    group.position.copy(pt);
    group.rotation.y = Math.random() * Math.PI * 2;
    battleMap.add(group);
    lootItems.push({ ...def, mesh: group, shimmer, shimmerMat, phase: Math.random() * Math.PI * 2, collected: false });
  }
}

const botNames = ['RAISTAR_BOT', 'AJJU_AI', 'SHADOW_99', 'VIPER_FF', 'GHOST_X', 'KING_BR', 'SNIPER_07', 'TITAN_AI'];
const BOT_STOP_DISTANCES = [11, 15, 21, 35];

export function spawnBots(count) {
  bots.forEach((b) => battleMap.remove(b.model.group));
  bots.length = 0;

  for (let i = 0; i < count; i++) {
    const group = createCharacterInstance(0xc62828, false, true);
    const angle = (i / Math.max(1, count)) * Math.PI * 2 + Math.random() * 0.5;
    const dist = 16 + Math.random() * 34;
    const bx = clampToMapX(spawnAnchor.x + Math.cos(angle) * dist);
    const bz = clampToMapZ(spawnAnchor.z + Math.sin(angle) * dist);

    const pt = findSafeSpawnPoint(bx, bz);
    group.position.copy(pt);
    battleMap.add(group);
    bots.push({
      name: botNames[i % botNames.length],
      model: { group, mixer: group.userData.mixer, muzzle: group.userData.muzzle },
      hp: 200,
      stopDist: BOT_STOP_DISTANCES[i % BOT_STOP_DISTANCES.length],
      lastShot: 0,
      aiState: 'chase',
      stateTimer: 1.5 + Math.random() * 2,
      strafeDir: Math.random() < 0.5 ? 1 : -1
    });
  }
}

// ================= COMBAT & EFFECTS =================
function addKillFeed(k, v, w) {
  const el = document.createElement('div');
  el.className = 'kill-msg';
  el.innerHTML = `${k} [${w}] <span>${v}</span>`;
  killFeed.appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

function spawnTracer(s, e, c = 0xffee58) {
  const g = new THREE.BufferGeometry().setFromPoints([s, e]);
  const m = new THREE.LineBasicMaterial({ color: c });
  const l = new THREE.Line(g, m);
  scene.add(l);
  setTimeout(() => { scene.remove(l); g.dispose(); m.dispose(); }, 55);
}

function showDamageNumber(pos, dmg, head) {
  const v = pos.clone().project(camera);
  if (v.z > 1) return;
  const el = document.createElement('div');
  el.className = `dmg-num ${head ? 'dmg-head' : 'dmg-body'}`;
  el.textContent = dmg;
  el.style.left = `${(v.x * 0.5 + 0.5) * window.innerWidth}px`;
  el.style.top = `${(-v.y * 0.5 + 0.5) * window.innerHeight}px`;
  damageContainer.appendChild(el);
  setTimeout(() => el.remove(), 700);
}

export function damageGlooWall(hitObj, dmg) {
  const idx = glooWalls.findIndex((g) => {
    let cur = hitObj;
    while (cur) { if (cur === g.mesh) return true; cur = cur.parent; }
    return false;
  });
  if (idx === -1) return;
  glooWalls[idx].hp -= dmg;
  if (glooWalls[idx].hp <= 0) {
    battleMap.remove(glooWalls[idx].mesh);
    glooWalls.splice(idx, 1);
  }
}

export function endGame(won) {
  cancelGlooDrag();
  player.isGameOver = true;
  player.isPlaying = false;
  if (document.pointerLockElement) document.exitPointerLock();
  document.getElementById('overlayTitle').textContent = won ? 'BOOYAH!' : 'ELIMINATED';
  document.getElementById('overlayTitle').style.color = won ? '#ffae00' : '#ff3b3b';
  document.getElementById('overlaySub').textContent = `${player.name} | Kills: ${player.kills}`;
  document.getElementById('playBtn').textContent = 'PLAY AGAIN';
  overlayEl.style.display = 'flex';
}

export function resetGame() {
  cancelGlooDrag();
  placePlayerAtMapCenter();
  player.yaw = 0; player.modelYaw = 0; player.pitch = 0;
  player.hp = 200; player.kills = 0; player.medCount = 2;
  player.slots = [0, null]; player.activeSlot = 0; player.weaponIdx = 0;
  player.isGameOver = false;
  game.stopRunForFire = false;
  game.fireAnimTimer = 0;
  closeReplacePrompt();

  WEAPONS.forEach((w) => (w.ammo = w.mag));
  glooWalls.forEach((g) => battleMap.remove(g.mesh)); glooWalls.length = 0;
  resetSafeZone();
  spawnBots(game.selectedBotCount);
  spawnGroundLoot();
  selectSlot(0);
  updateHUD();
}

export function tryShoot() {
  const now = performance.now() / 1000;
  const w = WEAPONS[player.weaponIdx];
  if (now - player.lastShot < w.rate || w.ammo <= 0 || player.hp <= 0) return;

  if (player.isGrounded && hasMovementInput()) {
    game.stopRunForFire = true;
    game.manualSprint = false;
    joyInput.isSprinting = false;
    const mSprint = document.getElementById('mSprint');
    if (mSprint) mSprint.classList.remove('active');
    return;
  }

  if (player.isHealing) cancelMedkit();

  game.fireAnimTimer = Math.max(0.18, w.rate + 0.08);
  player.modelYaw = player.yaw;
  if (playerModel.group) playerModel.group.rotation.y = player.modelYaw;
  player.lastShot = now; w.ammo--; updateHUD();
  playTone(w.name === 'AWM' ? 'sawtooth' : w.name === 'M1887' ? 'square' : 'triangle', w.name === 'AWM' ? 190 : 250, 45, w.name === 'AWM' ? 0.25 : 0.1);

  const muzzleWorld = new THREE.Vector3();
  if (playerModel.muzzle) playerModel.muzzle.getWorldPosition(muzzleWorld);
  else muzzleWorld.copy(player.pos);

  const shootables = [...glooWalls.map((g) => g.mesh), ...mapSurfaces];
  bots.forEach((b) => { if (b.hp > 0) shootables.push(...b.model.group.children); });

  for (let p = 0; p < w.pellets; p++) {
    const sx = (Math.random() - 0.5) * (player.isScoped ? w.spread * 0.3 : w.spread);
    const sy = (Math.random() - 0.5) * (player.isScoped ? w.spread * 0.3 : w.spread);
    raycaster.setFromCamera(new THREE.Vector2(sx, sy), camera);
    const hits = raycaster.intersectObjects(shootables, true);
    if (hits.length > 0) {
      const hit = hits[0]; spawnTracer(muzzleWorld, hit.point);
      if (hit.object.userData.isGloo) { damageGlooWall(hit.object, w.dmg); continue; }
      const isHead = hit.object.userData.part === 'head';
      const dmg = isHead ? w.headDmg : w.dmg;
      const bot = bots.find((b) => { let obj = hit.object; while (obj) { if (obj === b.model.group) return true; obj = obj.parent; } return false; });
      if (bot && bot.hp > 0) {
        playTone('sine', isHead ? 1150 : 520, isHead ? 900 : 400, 0.1, 0.16);
        hitMarker.style.borderColor = isHead ? '#ff1744' : '#ffffff';
        hitMarker.style.opacity = '1';
        setTimeout(() => (hitMarker.style.opacity = '0'), 110);
        showDamageNumber(hit.point, dmg, isHead);
        bot.hp -= dmg;
        if (bot.hp > 0) {
          bot.aiState = 'flee';
          bot.stateTimer = 2.6 + Math.random() * 1.4;
          bot.strafeDir = Math.random() < 0.5 ? 1 : -1;
        }
        if (bot.hp <= 0) {
          battleMap.remove(bot.model.group); player.kills++;
          addKillFeed(player.name, bot.name, w.name); updateHUD();
          if (bots.every((b) => b.hp <= 0)) endGame(true);
        }
      }
    } else {
      spawnTracer(muzzleWorld, raycaster.ray.origin.clone().addScaledVector(raycaster.ray.direction, 120));
    }
  }
}

export function updateLoot(now) {
  if (pendingGunLoot && player.pos.distanceTo(pendingGunLoot.mesh.position) > 2.6) closeReplacePrompt();
  for (let i = 0; i < lootItems.length; i++) {
    const l = lootItems[i];
    if (l.collected) continue;
    if (l.shimmer && l.shimmerMat) {
      l.shimmer.lookAt(camera.position);
      l.shimmerMat.opacity = 0.14 + Math.sin(now * 3.8 + l.phase) * 0.12;
    }
    if (player.pos.distanceTo(l.mesh.position) < 1.65) {
      if (l.type === 'gun') {
        if (player.slots.includes(l.weaponIdx)) {
          WEAPONS[l.weaponIdx].ammo = WEAPONS[l.weaponIdx].mag;
          l.collected = true; battleMap.remove(l.mesh);
          playTone('sine', 660, 1100, 0.12, 0.16);
          if (window.showGameToast) window.showGameToast(`Refilled ${l.label} ammo!`);
          updateHUD();
        } else if (player.slots[1] === null) {
          player.slots[1] = l.weaponIdx;
          WEAPONS[l.weaponIdx].ammo = WEAPONS[l.weaponIdx].mag;
          l.collected = true; battleMap.remove(l.mesh);
          playTone('sine', 660, 1100, 0.12, 0.16);
          selectSlot(1);
          if (window.showGameToast) window.showGameToast(`Picked up ${l.label} (Slot 2)`);
        } else if (pendingGunLoot !== l) {
          openReplacePrompt(l);
        }
      } else {
        l.collected = true; battleMap.remove(l.mesh);
        playTone('sine', 660, 1100, 0.12, 0.16);
        if (l.type === 'ammo') WEAPONS.forEach((w) => (w.ammo = w.mag));
        else if (l.type === 'medkit') player.medCount++;
        else if (l.type === 'coin' && window.addLobbyCoins) window.addLobbyCoins(250);
        if (window.showGameToast) window.showGameToast(`Picked up ${l.label}!`);
        updateHUD();
      }
    }
  }
}

export function updateBots(dt, now, frameCount) {
  const groundCheckStride = game.mobileMode ? 14 : 8;
  bots.forEach((b, idx) => {
    if (b.hp <= 0) return;
    const bPos = b.model.group.position;
    const toP = player.pos.clone().sub(bPos);
    const dist = toP.length();
    const dirToPlayer = toP.clone().normalize();
    const sideDir = new THREE.Vector3(-dirToPlayer.z, 0, dirToPlayer.x);

    if ((frameCount + idx) % groundCheckStride === 0) {
      const bgY = getGroundHeightFast(bPos.x, bPos.z, bPos.y);
      if (bgY !== null) bPos.y = bgY;
    }

    b.stateTimer -= dt;
    if (b.stateTimer <= 0) {
      if (b.aiState === 'flee') {
        b.aiState = dist > b.stopDist ? 'chase' : 'strafe';
        b.stateTimer = 2.0 + Math.random() * 1.5;
      } else if (dist > b.stopDist) {
        b.aiState = 'chase';
        b.stateTimer = 1.5 + Math.random() * 1.5;
      } else {
        b.aiState = 'strafe';
        b.strafeDir = Math.random() < 0.5 ? 1 : -1;
        b.stateTimer = 1.4 + Math.random() * 1.6;
      }
    }

    let botMoving = false;
    const distFromZone = Math.hypot(bPos.x - zoneState.centerX, bPos.z - zoneState.centerZ);

    if (game.safeZoneEnabled && distFromZone > zoneState.radius - 3.0) {
      const toCenter = new THREE.Vector3(zoneState.centerX - bPos.x, 0, zoneState.centerZ - bPos.z).normalize();
      bPos.x = clampToMapX(bPos.x + toCenter.x * 5.2 * dt);
      bPos.z = clampToMapZ(bPos.z + toCenter.z * 5.2 * dt);
      b.model.group.rotation.y = Math.atan2(-toCenter.x, -toCenter.z);
      botMoving = true;
    } else if (b.aiState === 'flee') {
      const awayDir = dirToPlayer.clone().negate().addScaledVector(sideDir, b.strafeDir * 0.45).normalize();
      bPos.x = clampToMapX(bPos.x + awayDir.x * 5.2 * dt);
      bPos.z = clampToMapZ(bPos.z + awayDir.z * 5.2 * dt);
      b.model.group.rotation.y = Math.atan2(-awayDir.x, -awayDir.z);
      botMoving = true;
    } else if (dist > b.stopDist) {
      bPos.x = clampToMapX(bPos.x + dirToPlayer.x * 4.2 * dt);
      bPos.z = clampToMapZ(bPos.z + dirToPlayer.z * 4.2 * dt);
      b.model.group.rotation.y = Math.atan2(-dirToPlayer.x, -dirToPlayer.z);
      botMoving = true;
    } else {
      bPos.x = clampToMapX(bPos.x + sideDir.x * b.strafeDir * 2.5 * dt);
      bPos.z = clampToMapZ(bPos.z + sideDir.z * b.strafeDir * 2.5 * dt);
      b.model.group.rotation.y = Math.atan2(-dirToPlayer.x, -dirToPlayer.z);
      botMoving = true;

      if (b.hp > 5 && player.hp > 50 && now - b.lastShot > 1.15) {
        const orig = bPos.clone().add(new THREE.Vector3(0, 1.2, 0));
        const tgt = player.pos.clone().add(new THREE.Vector3(0, 1.2, 0));
        botRay.set(orig, tgt.clone().sub(orig).normalize());
        botRay.far = dist;
        const bh = botRay.intersectObjects(glooWalls.map((g) => g.mesh), true);
        b.lastShot = now;
        if (bh.length > 0) {
          spawnTracer(orig, bh[0].point, 0xff3b3b);
          damageGlooWall(bh[0].object, 35);
        } else {
          spawnTracer(orig, tgt, 0xff3b3b);
          if (Math.random() < 0.5) { player.hp = Math.max(50, player.hp - 12); updateHUD(); }
        }
      }
    }

    if (game.safeZoneEnabled) {
      const dx = bPos.x - zoneState.centerX, dz = bPos.z - zoneState.centerZ;
      const d = Math.hypot(dx, dz);
      const maxR = Math.max(2, zoneState.radius - 2.0);
      if (d > maxR) { bPos.x = zoneState.centerX + (dx / d) * maxR; bPos.z = zoneState.centerZ + (dz / d) * maxR; }
    }

    setCharacterAnimation(b.model.group, botMoving ? (b.aiState === 'flee' ? 'sprint' : 'run') : 'idle', 1.0);
    if (b.model.mixer) b.model.mixer.update(dt);
  });
}

export function drawMinimap() {
  miniCtx.clearRect(0, 0, 150, 150);
  const scale = 1.1;
  if (game.safeZoneEnabled) {
    const zx = 75 + (zoneState.centerX - player.pos.x) * scale;
    const zz = 75 + (zoneState.centerZ - player.pos.z) * scale;
    miniCtx.strokeStyle = '#38bdf8'; miniCtx.lineWidth = 2;
    miniCtx.beginPath(); miniCtx.arc(zx, zz, zoneState.radius * scale, 0, Math.PI * 2); miniCtx.stroke();
  }
  miniCtx.fillStyle = '#ff3b3b';
  bots.forEach((b) => {
    if (b.hp > 0) {
      const mx = 75 + (b.model.group.position.x - player.pos.x) * scale;
      const mz = 75 + (b.model.group.position.z - player.pos.z) * scale;
      if (mx > 4 && mx < 146 && mz > 4 && mz < 146) { miniCtx.beginPath(); miniCtx.arc(mx, mz, 3, 0, Math.PI * 2); miniCtx.fill(); }
    }
  });
  miniCtx.save();
  miniCtx.translate(75, 75); miniCtx.rotate(-player.yaw);
  miniCtx.fillStyle = '#ffae00';
  miniCtx.beginPath(); miniCtx.moveTo(0, -6); miniCtx.lineTo(-4, 5); miniCtx.lineTo(4, 5); miniCtx.closePath(); miniCtx.fill();
  miniCtx.restore();
}