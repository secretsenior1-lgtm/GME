import * as THREE from 'three';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { game, player, playerModel, animations, applyCharacterScale } from './state.js';
import { scene, camera, lobbyStage } from './world.js';
import { buildRealisticLootModel } from './assets.js';

export let lobbySlotVisuals = [];
const lobbyNameplatesEl = document.getElementById('lobbyNameplates');

const BASE_MODEL_YAW = Math.PI;
const CROUCH_WALK_YAW_OFFSET = Math.PI / 2;
const STABLE_JUMP_START_RATIO = 0.35;

function makeClipInPlace(clip) {
  const cloned = clip.clone();
  cloned.tracks.forEach((track) => {
    if (track.name.toLowerCase().includes('hips.position')) {
      const vals = track.values;
      if (vals.length >= 3) {
        const startX = vals[0];
        const startZ = vals[2];
        for (let i = 0; i < vals.length; i += 3) {
          vals[i] = startX;
          vals[i + 2] = startZ;
        }
      }
    }
  });
  return cloned;
}

function createTransparentEmptySlot() {
  const group = new THREE.Group();
  const holoMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.45,
    transparent: true, opacity: 0.26, roughness: 0.15, metalness: 0.6
  });
  const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.85, 14), holoMat); legs.position.y = 0.425;
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.62, 14), holoMat); torso.position.y = 1.15;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 14), holoMat); head.position.y = 1.66;
  const padRing = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.022, 10, 32), new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.75 }));
  padRing.rotation.x = Math.PI / 2; padRing.position.y = 0.02;
  group.add(legs, torso, head, padRing);
  return group;
}

function rebuildLobbyNameplatesDOM() {
  lobbyNameplatesEl.innerHTML = '';
  const playerName = document.getElementById('playerNameInput').value.trim() || 'PLAYER_01';

  const mainTag = document.createElement('div');
  mainTag.className = 'lobby-head-tag main-tag'; mainTag.id = 'headTagMain';
  mainTag.innerHTML = `<span class="crown">👑</span> <span class="tag-name">${playerName}</span>`;
  lobbyNameplatesEl.appendChild(mainTag);

  lobbySlotVisuals.forEach((slot) => {
    const tag = document.createElement('div');
    tag.className = slot.member ? 'lobby-head-tag member-tag' : 'lobby-head-tag empty-tag';
    if (slot.member) {
      tag.innerHTML = `<span class="tag-name">${slot.member.name}</span> <button class="kick-btn" title="Remove">✕</button>`;
      tag.querySelector('.kick-btn').onclick = (e) => { e.stopPropagation(); if (window.removeSquadMember) window.removeSquadMember(slot.slotIdx); };
    } else {
      tag.innerHTML = `<button class="invite-head-btn">+ INVITE FRIENDS</button>`;
      tag.querySelector('.invite-head-btn').onclick = (e) => { e.stopPropagation(); if (window.openInviteForSlot) window.openInviteForSlot(slot.slotIdx); };
    }
    lobbyNameplatesEl.appendChild(tag);
    slot.domEl = tag;
  });
}

document.getElementById('playerNameInput').addEventListener('input', () => {
  const el = document.querySelector('#headTagMain .tag-name');
  if (el) el.textContent = document.getElementById('playerNameInput').value.trim() || 'PLAYER_01';
});

export function updateLobbyNameplatePositions() {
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
  game.squadMembersState = members;
}

export function applySquad(squad) {
  game.currentSquadType = squad;
  lobbySlotVisuals.forEach((s) => lobbyStage.remove(s.group));
  lobbySlotVisuals = [];
  const count = squad === 'solo' ? 0 : squad === 'duo' ? 1 : 3;
  const offsets = [new THREE.Vector3(-1.35, 0, -0.35), new THREE.Vector3(1.35, 0, -0.35), new THREE.Vector3(-0.75, 0, -1.15)];
  const colors = [0x00b0ff, 0x00e676, 0xffab00];

  for (let i = 0; i < count; i++) {
    const member = game.squadMembersState[i] || null;
    const group = member ? createCharacterInstance(colors[i], true, false) : createTransparentEmptySlot();
    group.position.copy(offsets[i]);
    group.rotation.y = Math.PI;
    lobbyStage.add(group);
    lobbySlotVisuals.push({ group, slotIdx: i, member, worldPos: offsets[i].clone(), domEl: null });
  }
  rebuildLobbyNameplatesDOM();
}

function createGunMeshForCharacter(weaponIdx) {
  const mesh = buildRealisticLootModel({ type: 'gun', weaponIdx });
  mesh.traverse((c) => { if (c.isMesh) c.userData.isWeapon = true; });
  return mesh;
}

export function buildFallbackCharacter(shirtColor) {
  const group = new THREE.Group();
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.86, 0.36), new THREE.MeshStandardMaterial({ color: shirtColor }));
  torso.position.y = 1.24; torso.userData = { part: 'body' };
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), new THREE.MeshStandardMaterial({ color: 0xf1c29b }));
  head.position.y = 1.88; head.userData = { part: 'head' };
  const muzzle = new THREE.Object3D(); muzzle.position.set(0.3, 1.3, -0.5);
  const handMount = new THREE.Group(); handMount.position.set(0.28, 1.18, -0.35);
  const backMount = new THREE.Group(); backMount.position.set(0, 1.28, 0.24);
  group.add(torso, head, muzzle, handMount, backMount);
  return { group, muzzle, handMount, backMount };
}

export function createCharacterInstance(color, forLobby = false, isEnemy = false) {
  const group = new THREE.Group();
  if (game.playerTemplate) {
    const clone = cloneSkeleton(game.playerTemplate);
    clone.rotation.set(0, 0, 0);
    clone.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = !game.mobileMode && game.ultraGraphics;
        child.receiveShadow = !game.mobileMode && game.ultraGraphics;
        if (isEnemy && child.material && child.material.color) {
          child.material = child.material.clone();
          child.material.color.lerp(new THREE.Color(0xff4444), 0.35);
        }
        child.userData.part = child.name.toLowerCase().includes('head') ? 'head' : 'body';
      }
    });

    const modelPivot = new THREE.Group();
    modelPivot.rotation.y = BASE_MODEL_YAW;
    modelPivot.add(clone);
    group.add(modelPivot);

    const muzzle = new THREE.Object3D();
    muzzle.position.set(0.26, 1.28, -0.75);
    group.add(muzzle);

    const handMount = new THREE.Group();
    handMount.position.set(0.28, 1.18, -0.35);
    handMount.rotation.set(0, Math.PI / 2, 0);
    group.add(handMount);

    const backMount = new THREE.Group();
    backMount.position.set(0.0, 1.28, 0.24);
    backMount.rotation.set(0, 0, Math.PI * 0.35);
    group.add(backMount);

    if (isEnemy) {
      const enemyGun = createGunMeshForCharacter(Math.floor(Math.random() * 2));
      enemyGun.scale.setScalar(0.85);
      handMount.add(enemyGun);
    }

    const mixer = new THREE.AnimationMixer(clone);
    const actions = {};
    Object.keys(animations).forEach((k) => {
      if (animations[k]) {
        const cleanClip = makeClipInPlace(animations[k]);
        const act = mixer.clipAction(cleanClip);
        if (k === 'stableJump' || k === 'runningJump' || k === 'fire' || k === 'crouchFire' || k === 'jumpFire') {
          act.setLoop(THREE.LoopOnce, 1);
          act.clampWhenFinished = true;
        } else {
          act.setLoop(THREE.LoopRepeat, Infinity);
        }
        actions[k] = act;
      }
    });

    const startKey = actions.idle ? 'idle' : Object.keys(actions)[0];
    if (startKey) actions[startKey].play();

    group.userData = {
      mixer, actions, modelPivot,
      activeAnim: startKey || null, muzzle, handMount, backMount
    };
    applyCharacterScale(group, forLobby);
  } else {
    const fallback = buildFallbackCharacter(color);
    group.add(fallback.group);
    group.userData = { muzzle: fallback.muzzle, handMount: fallback.handMount, backMount: fallback.backMount };
    applyCharacterScale(group, forLobby);
  }
  return group;
}

// Smooth fallback recoil/stance adjustment when custom fire FBX clips aren't provided
function applyFiringFallbackPose(group, targetKey, isFiring) {
  if (!group || !group.userData) return;
  const { handMount, modelPivot, actions } = group.userData;
  if (modelPivot) {
    modelPivot.position.y = 0;
  }
  const hasDedicatedClip = Boolean(actions && actions[targetKey]);
  if (handMount) {
    handMount.rotation.x = (isFiring && !hasDedicatedClip) ? -0.22 : 0;
  }
}

export function setCharacterAnimation(group, targetKey, timeScale = 1.0) {
  if (!group || !group.userData || !group.userData.actions) return;
  const actions = group.userData.actions;
  const isFireKey = targetKey === 'fire' || targetKey === 'crouchFire' || targetKey === 'jumpFire';

  applyFiringFallbackPose(group, targetKey, isFireKey);

  // If a specific firing clip isn't loaded, fall back to crouchIdle/idle while keeping the recoil pose
  let chosenKey = targetKey;
  if (!actions[chosenKey]) {
    if (targetKey === 'crouchFire') chosenKey = actions.crouchIdle ? 'crouchIdle' : 'idle';
    else if (targetKey === 'jumpFire') chosenKey = actions.stableJump ? 'stableJump' : 'idle';
    else if (targetKey === 'fire') chosenKey = 'idle';
  }
  if (!actions[chosenKey]) {
    chosenKey = actions.idle ? 'idle' : Object.keys(actions)[0];
  }
  if (!chosenKey) return;

  const nextAction = actions[chosenKey];
  nextAction.timeScale = timeScale;

  if (group.userData.modelPivot) {
    group.userData.modelPivot.rotation.y = (chosenKey === 'crouchWalk')
      ? BASE_MODEL_YAW + CROUCH_WALK_YAW_OFFSET
      : BASE_MODEL_YAW;
  }

  if (group.userData.activeAnim === chosenKey && !isFireKey) return;

  const prevAction = group.userData.activeAnim ? actions[group.userData.activeAnim] : null;
  const fadeDuration = (chosenKey === 'stableJump' || chosenKey === 'runningJump' || isFireKey) ? 0.06 : 0.16;

  nextAction.reset();

  if (chosenKey === 'stableJump') {
    nextAction.time = nextAction.getClip().duration * STABLE_JUMP_START_RATIO;
  }

  nextAction.setEffectiveTimeScale(timeScale);
  nextAction.setEffectiveWeight(1);
  nextAction.play();

  if (prevAction && prevAction !== nextAction) {
    prevAction.crossFadeTo(nextAction, fadeDuration, false);
  }

  group.userData.activeAnim = chosenKey;
}

export function refreshPlayerWeaponVisuals() {
  if (!playerModel.group || !playerModel.group.userData) return;
  const { handMount, backMount } = playerModel.group.userData;
  if (!handMount || !backMount) return;

  handMount.clear();
  backMount.clear();

  const activeGunIdx = player.slots[player.activeSlot];
  const otherSlot = player.activeSlot === 0 ? 1 : 0;
  const backGunIdx = player.slots[otherSlot];

  if (activeGunIdx !== null && activeGunIdx !== undefined) {
    const handGun = createGunMeshForCharacter(activeGunIdx);
    handGun.scale.setScalar(0.85);
    handMount.add(handGun);
  }
  if (backGunIdx !== null && backGunIdx !== undefined) {
    const backGun = createGunMeshForCharacter(backGunIdx);
    backGun.scale.setScalar(0.85);
    backMount.add(backGun);
  }
}

export function setupRiggedCharacterTemplate(fbxObj) {
  fbxObj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(fbxObj);
  const size = box.getSize(new THREE.Vector3());
  const scale = size.y > 0.01 ? 1.8 / size.y : 0.01;
  fbxObj.scale.setScalar(scale);
  fbxObj.rotation.set(0, 0, 0);
  fbxObj.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(fbxObj);
  const scaledCenter = scaledBox.getCenter(new THREE.Vector3());
  fbxObj.position.set(-scaledCenter.x, -scaledBox.min.y, -scaledCenter.z);

  game.playerTemplate = fbxObj;

  if (playerModel.group) scene.remove(playerModel.group);
  const playerGroup = createCharacterInstance(0x1e88e5, player.inLobby, false);
  playerModel.group = playerGroup;
  playerModel.muzzle = playerGroup.userData.muzzle;
  scene.add(playerModel.group);
  refreshPlayerWeaponVisuals();
  applySquad(game.currentSquadType);
}

const initialFallback = buildFallbackCharacter(0x1e88e5);
playerModel.group = initialFallback.group;
playerModel.muzzle = initialFallback.muzzle;
scene.add(playerModel.group);