import { WEAPONS, game, player, keys, joyInput, initAudio, setSensitivity } from './state.js';
import { setEnvironment } from './world.js';
import {
  selectSlot, updateScopeVisuals, deployGlooWall, startMedkit,
  tryShoot, updateHUD, resetGame, closeReplacePrompt, hasMovementInput,
  beginGlooDrag, updateGlooDragOffset, finishGlooDragDeploy, cancelGlooDrag
} from './combat.js';

const lobbyEl = document.getElementById('lobby');
const hudEl = document.getElementById('hud');
const overlayEl = document.getElementById('overlay');
const mobileControlsEl = document.getElementById('mobileControls');
const stanceText = document.getElementById('stanceText');

export function updateMobileUI() {
  mobileControlsEl.style.display = (game.mobileMode || game.isEditingHud) && !player.inLobby ? 'block' : 'none';
}

export function pauseGame() {
  if (player.inLobby || player.isGameOver) return;
  cancelGlooDrag();
  player.isPlaying = false;
  if (document.pointerLockElement) document.exitPointerLock();
  document.getElementById('overlayTitle').textContent = 'PAUSED';
  document.getElementById('overlayTitle').style.color = '#ffae00';
  document.getElementById('overlaySub').textContent = 'Adjust sensitivity, customize HUD, or resume';
  document.getElementById('playBtn').textContent = 'RESUME';
  overlayEl.style.display = 'flex';
}

function triggerFireAction() {
  if (player.isGrounded && hasMovementInput()) {
    game.stopRunForFire = true;
    game.manualSprint = false;
    joyInput.isSprinting = false;
    const mSprint = document.getElementById('mSprint');
    if (mSprint) mSprint.classList.remove('active');
    return;
  }
  player.mouseDown = true;
  tryShoot();
}

export function initControls() {
  if (typeof game.lobbyYaw !== 'number') game.lobbyYaw = Math.PI;

  const launchOverlay = document.getElementById('launchOverlay');
  document.getElementById('launchPlayBtn').addEventListener('click', async () => {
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

  setSensitivity(game.lookSensitivity);
  const sensSliderPause = document.getElementById('sensSliderPause');
  if (sensSliderPause) sensSliderPause.oninput = (e) => setSensitivity(Number(e.target.value) / 100);

  document.getElementById('hudPauseBtn').onclick = pauseGame;
  document.getElementById('playBtn').onclick = () => {
    if (player.isGameOver) resetGame();
    overlayEl.style.display = 'none';
    if (game.mobileMode) player.isPlaying = true; else document.body.requestPointerLock();
  };
  document.getElementById('backLobbyBtn').onclick = () => {
    cancelGlooDrag();
    player.inLobby = true; player.isPlaying = false;
    player.pos.set(0, 0, 0); player.yaw = 0; player.modelYaw = 0; player.pitch = 0;
    game.stopRunForFire = false;
    closeReplacePrompt();
    setEnvironment(true);
    overlayEl.style.display = 'none'; hudEl.style.display = 'none'; lobbyEl.style.display = 'block';
  };

  for (let i = 0; i < 2; i++) {
    const slotEl = document.getElementById(`slot${i}`);
    if (slotEl) {
      slotEl.addEventListener('click', (e) => { e.stopPropagation(); selectSlot(i); });
      slotEl.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); selectSlot(i); }, { passive: false });
    }
  }

  // Custom HUD Editor
  const hudEditorBar = document.getElementById('hudEditorBar');
  const hudSizeSlider = document.getElementById('hudSizeSlider');
  const hudSizeVal = document.getElementById('hudSizeVal');
  const editableBtns = document.querySelectorAll('.hud-editable');
  let selectedHudEl = null;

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

  document.getElementById('customHudBtn').onclick = () => {
    game.isEditingHud = true; overlayEl.style.display = 'none';
    hudEditorBar.style.display = 'flex'; mobileControlsEl.style.display = 'block';
    mobileControlsEl.classList.add('editing-hud');
  };
  hudSizeSlider.oninput = () => {
    hudSizeVal.textContent = `${hudSizeSlider.value}%`;
    if (selectedHudEl) { const s = Number(hudSizeSlider.value) / 100; selectedHudEl.dataset.scale = s; selectedHudEl.style.transform = `scale(${s})`; }
  };
  document.getElementById('hudResetBtn').onclick = () => {
    localStorage.removeItem('ff_custom_hud');
    editableBtns.forEach((el) => { el.style.left = ''; el.style.top = ''; el.style.right = ''; el.style.bottom = ''; el.style.transform = ''; delete el.dataset.scale; });
    hudSizeSlider.value = 100; hudSizeVal.textContent = '100%';
  };
  document.getElementById('hudSaveBtn').onclick = () => {
    const layout = {};
    editableBtns.forEach((el) => { layout[el.id] = { left: el.style.left, top: el.style.top, scale: el.dataset.scale || 1 }; });
    localStorage.setItem('ff_custom_hud', JSON.stringify(layout));
    game.isEditingHud = false; selectedHudEl = null;
    editableBtns.forEach((el) => el.classList.remove('hud-selected'));
    hudEditorBar.style.display = 'none'; mobileControlsEl.classList.remove('editing-hud');
    updateMobileUI(); overlayEl.style.display = 'flex';
    if (window.showGameToast) window.showGameToast('Custom HUD Saved!');
  };

  editableBtns.forEach((el) => {
    let dragging = false, offsetX = 0, offsetY = 0;
    const startDrag = (cx, cy) => {
      if (!game.isEditingHud) return;
      dragging = true;
      editableBtns.forEach((b) => b.classList.remove('hud-selected'));
      el.classList.add('hud-selected'); selectedHudEl = el;
      const sc = Math.round((Number(el.dataset.scale) || 1) * 100);
      hudSizeSlider.value = sc; hudSizeVal.textContent = `${sc}%`;
      const rect = el.getBoundingClientRect();
      offsetX = cx - rect.left; offsetY = cy - rect.top;
    };
    const moveDrag = (cx, cy) => {
      if (!dragging || !game.isEditingHud) return;
      el.style.left = `${Math.max(0, Math.min(window.innerWidth - 40, cx - offsetX))}px`;
      el.style.top = `${Math.max(0, Math.min(window.innerHeight - 40, cy - offsetY))}px`;
      el.style.right = 'auto'; el.style.bottom = 'auto';
    };
    const endDrag = () => { dragging = false; };

    el.addEventListener('touchstart', (e) => { if (game.isEditingHud) { e.stopPropagation(); e.preventDefault(); startDrag(e.touches[0].clientX, e.touches[0].clientY); } }, { passive: false });
    el.addEventListener('touchmove', (e) => { if (game.isEditingHud && dragging) { e.stopPropagation(); e.preventDefault(); moveDrag(e.touches[0].clientX, e.touches[0].clientY); } }, { passive: false });
    el.addEventListener('touchend', endDrag);
    el.addEventListener('mousedown', (e) => { if (game.isEditingHud) { e.stopPropagation(); startDrag(e.clientX, e.clientY); } });
    window.addEventListener('mousemove', (e) => { if (game.isEditingHud && dragging) moveDrag(e.clientX, e.clientY); });
    window.addEventListener('mouseup', endDrag);
  });

  // Keyboard & Mouse
  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ShiftLeft'].includes(e.code)) {
      game.stopRunForFire = false;
    }
    if (e.code === 'KeyM' && !player.inLobby) { game.mobileMode = !game.mobileMode; updateMobileUI(); }
    if (!player.isPlaying) return;
    if (e.code === 'Digit1' || e.code === 'Numpad1') selectSlot(0);
    if (e.code === 'Digit2' || e.code === 'Numpad2') selectSlot(1);
    if (e.code === 'KeyG') deployGlooWall();
    if (e.code === 'KeyH') startMedkit();
    if (e.code === 'KeyR') { WEAPONS[player.weaponIdx].ammo = WEAPONS[player.weaponIdx].mag; updateHUD(); }
    if (e.code === 'KeyC') { player.isCrouching = !player.isCrouching; stanceText.textContent = player.isCrouching ? 'CROUCH' : 'STAND'; }
  });
  window.addEventListener('keyup', (e) => (keys[e.code] = false));
  window.addEventListener('contextmenu', (e) => e.preventDefault());

  document.addEventListener('pointerlockchange', () => {
    if (player.inLobby || game.mobileMode || game.isEditingHud) return;
    player.isPlaying = document.pointerLockElement === document.body;
    if (!player.isGameOver && !player.isPlaying) pauseGame();
  });
  document.addEventListener('mousemove', (e) => {
    if (!player.isPlaying || game.mobileMode) return;
    const sens = (player.isScoped ? (player.weaponIdx === 2 ? 0.0005 : 0.0012) : 0.0022) * game.lookSensitivity;
    player.yaw -= e.movementX * sens;
    player.pitch = Math.max(-1.0, Math.min(1.0, player.pitch - e.movementY * sens));
  });
  window.addEventListener('mousedown', (e) => {
    if (!player.isPlaying || game.mobileMode) return;
    if (e.button === 2) { player.isScoped = true; updateScopeVisuals(); }
    if (e.button === 0 && document.pointerLockElement) triggerFireAction();
  });
  window.addEventListener('mouseup', (e) => {
    if (e.button === 2) { player.isScoped = false; updateScopeVisuals(); }
    if (e.button === 0) player.mouseDown = false;
  });

  // Mobile Joystick
  const joyZone = document.getElementById('joyZone'), joyKnob = document.getElementById('joyKnob');
  let joyCenter = null, joyTouchId = null;

  joyZone.addEventListener('touchstart', (e) => {
    if (game.isEditingHud) return;
    e.preventDefault();
    game.stopRunForFire = false;
    const t = e.changedTouches[0];
    joyTouchId = t.identifier;
    const r = joyZone.getBoundingClientRect();
    joyCenter = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, { passive: false });

  joyZone.addEventListener('touchmove', (e) => {
    if (game.isEditingHud || !joyCenter) return;
    e.preventDefault();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === joyTouchId) {
        let dx = t.clientX - joyCenter.x, dy = t.clientY - joyCenter.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 6) game.stopRunForFire = false;
        joyInput.isSprinting = dist > 32;
        if (dist > 40) { dx = (dx / dist) * 40; dy = (dy / dist) * 40; }
        joyKnob.style.transform = `translate3d(${dx}px,${dy}px,0)`;
        joyInput.x = dx / 40; joyInput.y = dy / 40;
      }
    }
  }, { passive: false });

  const resetJoy = (e) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === joyTouchId) {
        joyTouchId = null; joyKnob.style.transform = 'translate3d(0,0,0)';
        joyInput.x = 0; joyInput.y = 0; joyInput.isSprinting = false;
      }
    }
  };
  joyZone.addEventListener('touchend', resetJoy);
  joyZone.addEventListener('touchcancel', resetJoy);

  // Mobile Sprint & Jump
  const mSprintBtn = document.getElementById('mSprint');
  mSprintBtn.addEventListener('touchstart', (e) => {
    if (game.isEditingHud) return;
    e.preventDefault();
    game.stopRunForFire = false;
    game.manualSprint = !game.manualSprint;
    mSprintBtn.classList.toggle('active', game.manualSprint);
  }, { passive: false });

  const mJumpBtn = document.getElementById('mJump');
  const handleMobileJump = (e) => {
    if (game.isEditingHud) return;
    e.preventDefault(); e.stopPropagation();
    if (player.isGrounded) {
      game.stopRunForFire = false;
      player.velY = 3.2; player.isGrounded = false; player.isCrouching = false; stanceText.textContent = 'STAND';
    }
  };
  mJumpBtn.addEventListener('touchstart', handleMobileJump, { passive: false });
  mJumpBtn.addEventListener('click', handleMobileJump);

  // Free Fire Draggable Firing (#mFire)
  const mFireBtn = document.getElementById('mFire');
  let fireTouchId = null, lastFireTouch = null;

  mFireBtn.addEventListener('touchstart', (e) => {
    if (game.isEditingHud) return;
    e.preventDefault(); e.stopPropagation();
    const t = e.changedTouches[0];
    fireTouchId = t.identifier;
    lastFireTouch = { x: t.clientX, y: t.clientY };
    mFireBtn.classList.add('firing');
    triggerFireAction();
  }, { passive: false });

  mFireBtn.addEventListener('touchmove', (e) => {
    if (game.isEditingHud || !lastFireTouch || !player.isPlaying) return;
    e.preventDefault(); e.stopPropagation();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === fireTouchId) {
        const sens = (player.isScoped ? 0.0032 : 0.0062) * game.lookSensitivity;
        player.yaw -= (t.clientX - lastFireTouch.x) * sens;
        player.pitch = Math.max(-0.85, Math.min(0.85, player.pitch - (t.clientY - lastFireTouch.y) * sens));
        lastFireTouch = { x: t.clientX, y: t.clientY };
        if (player.mouseDown && canPlayerFireNow()) tryShoot();
      }
    }
  }, { passive: false });

  const stopFireTouch = (e) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === fireTouchId) {
        fireTouchId = null; lastFireTouch = null; player.mouseDown = false; mFireBtn.classList.remove('firing');
      }
    }
  };
  mFireBtn.addEventListener('touchend', stopFireTouch);
  mFireBtn.addEventListener('touchcancel', stopFireTouch);

  // Free Fire Draggable Gloo Wall Deployment (#mGloo)
  const mGlooBtn = document.getElementById('mGloo');
  let glooTouchId = null, lastGlooTouch = null;

  mGlooBtn.addEventListener('touchstart', (e) => {
    if (game.isEditingHud) return;
    e.preventDefault(); e.stopPropagation();
    const t = e.changedTouches[0];
    glooTouchId = t.identifier;
    lastGlooTouch = { x: t.clientX, y: t.clientY };
    mGlooBtn.classList.add('active');
    beginGlooDrag();
  }, { passive: false });

  mGlooBtn.addEventListener('touchmove', (e) => {
    if (game.isEditingHud || !game.isDraggingGloo || !lastGlooTouch) return;
    e.preventDefault(); e.stopPropagation();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === glooTouchId) {
        const dx = t.clientX - lastGlooTouch.x;
        const dy = t.clientY - lastGlooTouch.y;
        updateGlooDragOffset(dx, dy);
        lastGlooTouch = { x: t.clientX, y: t.clientY };
      }
    }
  }, { passive: false });

  const endGlooTouch = (e) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === glooTouchId) {
        glooTouchId = null;
        lastGlooTouch = null;
        mGlooBtn.classList.remove('active');
        finishGlooDragDeploy();
      }
    }
  };
  mGlooBtn.addEventListener('touchend', endGlooTouch);
  mGlooBtn.addEventListener('touchcancel', () => {
    glooTouchId = null; lastGlooTouch = null; mGlooBtn.classList.remove('active'); cancelGlooDrag();
  });

  // Free-Look Aim Drag on Screen (Ignores touches claimed by joystick, fire, or gloo)
  let lastTouchAim = null, aimTouchId = null;

  window.addEventListener('touchstart', (e) => {
    if (game.isEditingHud || player.inLobby || !player.isPlaying) return;
    if (e.target.closest('button, input, #joyZone, .w-slot, .ff-modal-box, #lootReplacePrompt')) return;
    if (aimTouchId !== null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier !== joyTouchId && t.identifier !== fireTouchId && t.identifier !== glooTouchId) {
        aimTouchId = t.identifier;
        lastTouchAim = { x: t.clientX, y: t.clientY };
        break;
      }
    }
  }, { passive: true });

  window.addEventListener('touchmove', (e) => {
    if (game.isEditingHud || player.inLobby || !player.isPlaying || aimTouchId === null || !lastTouchAim) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === aimTouchId) {
        e.preventDefault();
        const sens = (player.isScoped ? 0.003 : 0.0065) * game.lookSensitivity;
        player.yaw -= (t.clientX - lastTouchAim.x) * sens;
        player.pitch = Math.max(-1.0, Math.min(1.0, player.pitch - (t.clientY - lastTouchAim.y) * sens));
        lastTouchAim = { x: t.clientX, y: t.clientY };
      }
    }
  }, { passive: false });

  const stopAimTouch = (e) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === aimTouchId) { aimTouchId = null; lastTouchAim = null; }
    }
  };
  window.addEventListener('touchend', stopAimTouch);
  window.addEventListener('touchcancel', stopAimTouch);

  document.getElementById('mScope').addEventListener('touchstart', (e) => { if (!game.isEditingHud) { e.preventDefault(); player.isScoped = !player.isScoped; updateScopeVisuals(); } });
  document.getElementById('mCrouch').addEventListener('touchstart', (e) => { if (!game.isEditingHud) { e.preventDefault(); player.isCrouching = !player.isCrouching; stanceText.textContent = player.isCrouching ? 'CROUCH' : 'STAND'; } });
  document.getElementById('mMed').addEventListener('touchstart', (e) => { if (!game.isEditingHud) { e.preventDefault(); startMedkit(); } });
  document.getElementById('mReload').addEventListener('touchstart', (e) => { if (!game.isEditingHud) { e.preventDefault(); WEAPONS[player.weaponIdx].ammo = WEAPONS[player.weaponIdx].mag; updateHUD(); } });

  // 360° Draggable Character in Lobby
  let lobbyDragging = false;
  let lastLobbyX = 0;

  window.addEventListener('mousedown', (e) => {
    if (!player.inLobby || e.button !== 0) return;
    if (e.target.closest('button, input, .ff-modal-box, .ff-page, .friend-drawer, .ff-mode-card')) return;
    lobbyDragging = true;
    lastLobbyX = e.clientX;
  });
  window.addEventListener('mousemove', (e) => {
    if (!lobbyDragging || !player.inLobby) return;
    game.lobbyYaw += (e.clientX - lastLobbyX) * 0.01;
    lastLobbyX = e.clientX;
  });
  window.addEventListener('mouseup', () => { lobbyDragging = false; });

  window.addEventListener('touchstart', (e) => {
    if (!player.inLobby) return;
    if (e.target.closest('button, input, .ff-modal-box, .ff-page, .friend-drawer, .ff-mode-card')) return;
    lobbyDragging = true;
    lastLobbyX = e.touches[0].clientX;
  }, { passive: true });
  window.addEventListener('touchmove', (e) => {
    if (!lobbyDragging || !player.inLobby) return;
    game.lobbyYaw += (e.touches[0].clientX - lastLobbyX) * 0.012;
    lastLobbyX = e.touches[0].clientX;
  }, { passive: true });
  window.addEventListener('touchend', () => { lobbyDragging = false; });
}