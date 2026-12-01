export function initLobby({ playerModel, WEAPONS, startMatch, applySquad, setSquadMembers, toggleSound, toggleMobile, toggleGraphics }) {
  const state = {
    coins: 25387,
    diamonds: 400,
    squad: 'solo',
    squadMembers: [null, null, null], // Teammate slots 0, 1, 2 (null = empty transparent slot)
    selectedMode: { name: 'BR-RANKED', map: 'Bermuda', bots: 8 },
    equippedOutfit: 0x1e88e5,
    equippedGunSkin: { 'AK-47': 0x222222, 'M1887': 0x5d4037, 'AWM': 0x2e7d32 },
    ownedOutfits: [
      { id: 'default', name: 'Tactical Blue', color: 0x1e88e5 },
      { id: 'arctic', name: 'Arctic Blue Bundle', color: 0x00b0ff },
      { id: 'bunny', name: 'Neon Bunny', color: 0xe91e63 }
    ],
    ownedGunSkins: [
      { id: 'ak_draco', weapon: 'AK-47', name: 'Blue Flame Draco AK', color: 0x00e5ff, stat: 'DMG ++' },
      { id: 'm1887_opm', weapon: 'M1887', name: 'Crimson Fury M1887', color: 0xff1744, stat: 'RELOAD ++' },
      { id: 'awm_gold', weapon: 'AWM', name: 'Golden Duke AWM', color: 0xffab00, stat: 'RANGE +' }
    ],
    claimedMissions: {},
    claimedEvents: {},
    mails: [
      { id: 'm1', title: 'Welcome Bonus', desc: 'Claim 2,000 Token Coins!', reward: 'coins', amount: 2000, claimed: false },
      { id: 'm2', title: 'Rank Season Reward', desc: 'Heroic Tier Bonus: 1,500 Coins', reward: 'coins', amount: 1500, claimed: false }
    ],
    preset: { skill: 'ALOK (Drop the Beat)', pet: 'Mr. Waggor (Gloo Maker)', loadout: 'Bonfire (+1 Medkit)' },
    friends: [
      { name: 'VALENCIA', uid: '10492811', status: 'Online', invited: false },
      { name: 'SOUL_OP', uid: '29384712', status: 'In Lobby', invited: false },
      { name: 'RAISTAR_99', uid: '88291044', status: 'Online', invited: false }
    ]
  };

  window.addLobbyCoins = (amount) => {
    state.coins += amount;
    updateUI();
  };

  const modal = document.getElementById('ffModal');
  const modalTitle = document.getElementById('ffModalTitle');
  const modalBody = document.getElementById('ffModalBody');

  function updateUI() {
    document.getElementById('coinVal').textContent = state.coins;
    document.getElementById('diamondVal').textContent = state.diamonds;
    document.getElementById('modeTitleText').textContent = state.selectedMode.name;
    document.getElementById('modeMapText').textContent = `${state.selectedMode.map} • ${state.selectedMode.bots} Bots`;
    document.getElementById('onlineCount').textContent = state.friends.length;
    const hasUnreadMail = state.mails.some((m) => !m.claimed);
    document.getElementById('mailDot').style.display = hasUnreadMail ? 'block' : 'none';
  }

  function showToast(msg) {
    const t = document.createElement('div');
    t.className = 'ff-toast';
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2200);
  }
  window.showGameToast = showToast;

  function openModal(title, html) {
    modalTitle.textContent = title;
    modalBody.innerHTML = html;
    modal.style.display = 'flex';
  }
  document.getElementById('ffModalClose').onclick = () => (modal.style.display = 'none');

  function syncSquadVisuals() {
    if (setSquadMembers) setSquadMembers(state.squadMembers);
    if (applySquad) applySquad(state.squad);
  }

  function assignFriendToSlot(friend, preferredSlot = null) {
    const maxSlots = state.squad === 'solo' ? 0 : state.squad === 'duo' ? 1 : 3;
    if (maxSlots === 0) {
      // Automatically switch to DUO if inviting while in SOLO
      state.squad = 'duo';
      document.querySelectorAll('#squadSwitch .sq-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.squad === 'duo');
      });
    }
    const allowed = state.squad === 'duo' ? 1 : 3;
    if (state.squadMembers.slice(0, allowed).some((m) => m && m.name === friend.name)) {
      showToast(`${friend.name} is already in your squad!`);
      return;
    }
    let idx = preferredSlot;
    if (idx === null || idx >= allowed || state.squadMembers[idx]) {
      idx = state.squadMembers.findIndex((m, i) => i < allowed && !m);
    }
    if (idx === -1) {
      showToast('Squad is full!');
      return;
    }
    friend.invited = true;
    state.squadMembers[idx] = { name: friend.name, uid: friend.uid };
    syncSquadVisuals();
    renderFriends();
    showToast(`${friend.name} joined your squad!`);
  }

  window.openInviteForSlot = (slotIdx) => {
    openFriendListModal(slotIdx);
  };

  window.removeSquadMember = (slotIdx) => {
    const removed = state.squadMembers[slotIdx];
    if (removed) {
      const f = state.friends.find((x) => x.name === removed.name);
      if (f) f.invited = false;
      state.squadMembers[slotIdx] = null;
      syncSquadVisuals();
      renderFriends();
      showToast(`${removed.name} left the squad`);
    }
  };

  // ================= SOLO / DUO / SQUAD SWITCHING =================
  const squadBtns = document.querySelectorAll('#squadSwitch .sq-btn');
  squadBtns.forEach((btn) => {
    btn.onclick = () => {
      squadBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.squad = btn.dataset.squad;
      syncSquadVisuals();
      const label = state.squad === 'solo' ? 'SOLO (1 Player)' : state.squad === 'duo' ? 'DUO (2 Players)' : 'SQUAD (4 Players)';
      showToast(`Lobby switched to ${label}`);
    };
  });

  // ================= 1. DIAMOND TOP-UP =================
  const diamondPacks = [
    { id: 'p1', amount: 100, bonus: '+10 Bonus', price: '₹80' },
    { id: 'p2', amount: 310, bonus: '+30 Bonus', price: '₹250' },
    { id: 'p3', amount: 520, bonus: '+50 Bonus', price: '₹400' },
    { id: 'p4', amount: 1060, bonus: '+120 Bonus', price: '₹800' },
    { id: 'p5', amount: 2180, bonus: '+300 Bonus', price: '₹1,600' },
    { id: 'p6', amount: 5600, bonus: '+800 Bonus', price: '₹4,000' }
  ];

  function openDiamondTopUp() {
    const cards = diamondPacks.map((p) => `
      <div class="ff-card">
        <div style="font-size:28px;">💎</div>
        <div class="ff-card-name">${p.amount} Diamonds</div>
        <small style="color:#00e5ff">${p.bonus}</small>
        <button class="ff-action-btn dia-btn" data-pack="${p.id}">BUY ${p.price}</button>
      </div>`).join('');
    openModal('DIAMOND TOP-UP STORE', `
      <p style="font-size:12px;color:#aaa;margin-bottom:12px;">Select a Diamond pack to purchase (Test Mode — instant credit):</p>
      <div class="ff-grid">${cards}</div>
    `);
    modalBody.querySelectorAll('[data-pack]').forEach((btn) => {
      btn.onclick = () => {
        const pack = diamondPacks.find((x) => x.id === btn.dataset.pack);
        state.diamonds += pack.amount;
        updateUI();
        showToast(`Purchase Successful! +${pack.amount} 💎 added (${pack.price})`);
      };
    });
  }

  // ================= 2. STORE =================
  const storeItems = [
    { id: 'criminal', name: 'Red Criminal Bundle', color: 0xd50000, currency: 'diamonds', price: 250 },
    { id: 'sakura', name: 'Sakura Elite Bundle', color: 0xff80ab, currency: 'diamonds', price: 300 },
    { id: 'gold_ninja', name: 'Golden Shadow', color: 0xffd600, currency: 'coins', price: 5000 },
    { id: 'stealth', name: 'Stealth Carbon', color: 0x161922, currency: 'coins', price: 3500 }
  ];

  function openStore() {
    const cards = storeItems.map((item) => {
      const owned = state.ownedOutfits.some((o) => o.id === item.id);
      const label = item.currency === 'coins' ? `🪙 ${item.price}` : `💎 ${item.price}`;
      return `
        <div class="ff-card">
          <div class="ff-swatch" style="background:#${item.color.toString(16).padStart(6, '0')}"></div>
          <div class="ff-card-name">${item.name}</div>
          <button class="ff-action-btn ${owned ? 'owned' : item.currency === 'diamonds' ? 'dia-btn' : 'gold-btn'}" data-buy="${item.id}" ${owned ? 'disabled' : ''}>
            ${owned ? 'OWNED' : label}
          </button>
        </div>`;
    }).join('');
    openModal('STORE — BUNDLES & OUTFITS', `<div class="ff-grid">${cards}</div>`);
    modalBody.querySelectorAll('[data-buy]').forEach((btn) => {
      btn.onclick = () => {
        const item = storeItems.find((i) => i.id === btn.dataset.buy);
        if (state[item.currency] < item.price) {
          showToast(item.currency === 'diamonds' ? 'Not enough Diamonds! Click + to Top-Up.' : 'Not enough Token Coins!');
          return;
        }
        state[item.currency] -= item.price;
        state.ownedOutfits.push({ id: item.id, name: item.name, color: item.color });
        updateUI();
        showToast(`Purchased ${item.name}! Equip in VAULT.`);
        openStore();
      };
    });
  }

  // ================= 3. VAULT =================
  function openVault() {
    const cards = state.ownedOutfits.map((o) => {
      const eq = state.equippedOutfit === o.color;
      return `
        <div class="ff-card">
          <div class="ff-swatch" style="background:#${o.color.toString(16).padStart(6, '0')}"></div>
          <div class="ff-card-name">${o.name}</div>
          <button class="ff-action-btn ${eq ? 'owned' : 'gold-btn'}" data-eq="${o.color}">${eq ? 'EQUIPPED' : 'EQUIP'}</button>
        </div>`;
    }).join('');
    openModal('VAULT — WARDROBE', `<div class="ff-grid">${cards}</div>`);
    modalBody.querySelectorAll('[data-eq]').forEach((btn) => {
      btn.onclick = () => {
        const col = parseInt(btn.dataset.eq, 10);
        state.equippedOutfit = col;
        if (playerModel.group) {
          playerModel.group.traverse((child) => {
            if (child.isMesh && child.material && child.material.color) {
              child.material.color.setHex(col);
            }
          });
        }
        showToast('Outfit Equipped!');
        openVault();
      };
    });
  }

  // ================= 4. WEAPONS =================
  function openWeapons() {
    const cards = state.ownedGunSkins.map((s) => {
      const eq = state.equippedGunSkin[s.weapon] === s.color;
      return `
        <div class="ff-card">
          <div class="ff-swatch" style="background:#${s.color.toString(16).padStart(6, '0')}"></div>
          <div class="ff-card-name">${s.name}</div>
          <small style="color:#00e676">${s.stat}</small>
          <button class="ff-action-btn ${eq ? 'owned' : 'gold-btn'}" data-gun="${s.id}">${eq ? 'EQUIPPED' : 'EQUIP'}</button>
        </div>`;
    }).join('');
    openModal('WEAPONS ARMORY', `<div class="ff-grid">${cards}</div>`);
    modalBody.querySelectorAll('[data-gun]').forEach((btn) => {
      btn.onclick = () => {
        const s = state.ownedGunSkins.find((x) => x.id === btn.dataset.gun);
        state.equippedGunSkin[s.weapon] = s.color;
        const w = WEAPONS.find((x) => x.name === s.weapon);
        if (w) w.color = s.color;
        showToast(`${s.name} Equipped!`);
        openWeapons();
      };
    });
  }

  // ================= 5. EVENTS & MISSIONS =================
  function openEvents() {
    const evs = [
      { id: 'e1', title: '4-Day Login Streak', reward: '🪙 2,000 Coins', fn: () => (state.coins += 2000) },
      { id: 'e2', title: 'Weekend Booyah Rush', reward: '👕 Cyber Violet Outfit', fn: () => {
          if (!state.ownedOutfits.some(o => o.id === 'cyber_v')) state.ownedOutfits.push({ id: 'cyber_v', name: 'Cyber Violet', color: 0x7c4dff });
        }
      }
    ];
    openModal('EVENTS', `<div class="ff-list">${evs.map((e) => `
      <div class="ff-row">
        <div><b>${e.title}</b><br><small style="color:#ffae00">${e.reward}</small></div>
        <button class="ff-action-btn ${state.claimedEvents[e.id] ? 'owned' : 'gold-btn'}" data-ev="${e.id}" ${state.claimedEvents[e.id] ? 'disabled' : ''}>
          ${state.claimedEvents[e.id] ? 'CLAIMED' : 'CLAIM'}
        </button>
      </div>`).join('')}</div>`);
    modalBody.querySelectorAll('[data-ev]').forEach((btn) => {
      btn.onclick = () => {
        const ev = evs.find((x) => x.id === btn.dataset.ev);
        ev.fn(); state.claimedEvents[ev.id] = true; updateUI();
        showToast(`Event Reward Claimed: ${ev.reward}`);
        openEvents();
      };
    });
  }

  function openMissions() {
    const list = [
      { id: 'ms1', text: 'Daily Check-In (1/1)', reward: '🪙 600 Coins', amt: 600 },
      { id: 'ms2', text: 'Eliminate 5 Enemies', reward: '🪙 1,200 Coins', amt: 1200 },
      { id: 'ms3', text: 'Deploy 3 Gloo Walls', reward: '🪙 800 Coins', amt: 800 }
    ];
    openModal('MISSIONS', `<div class="ff-list">${list.map((m) => `
      <div class="ff-row">
        <div><b>${m.text}</b><br><small style="color:#ffae00">${m.reward}</small></div>
        <button class="ff-action-btn ${state.claimedMissions[m.id] ? 'owned' : 'gold-btn'}" data-mis="${m.id}" ${state.claimedMissions[m.id] ? 'disabled' : ''}>
          ${state.claimedMissions[m.id] ? 'CLAIMED' : 'CLAIM'}
        </button>
      </div>`).join('')}</div>`);
    modalBody.querySelectorAll('[data-mis]').forEach((btn) => {
      btn.onclick = () => {
        const m = list.find((x) => x.id === btn.dataset.mis);
        state.coins += m.amt; state.claimedMissions[m.id] = true; updateUI();
        showToast(`Claimed ${m.reward}`);
        openMissions();
      };
    });
  }

  // ================= 6. PRESET =================
  function openPreset() {
    const skills = ['ALOK (Drop the Beat)', 'K (Master of All)', 'CHRONO (Time Turner)', 'TATSUYA (Rebel Rush)'];
    openModal('PRESET — CHARACTER SKILL & LOADOUT', `
      <div class="ff-list">
        <div class="ff-row"><div><b>Active Skill:</b> ${state.preset.skill}</div><span style="color:#00e676">ACTIVE</span></div>
        <div class="ff-row"><div><b>Pet Companion:</b> ${state.preset.pet}</div><span style="color:#00e5ff">EQUIPPED</span></div>
        <div class="ff-row"><div><b>Battle Loadout:</b> ${state.preset.loadout}</div><span style="color:#ffae00">READY</span></div>
      </div>
      <div style="margin-top:14px;font-size:12px;color:#aaa;margin-bottom:8px;">Switch Active Character Skill:</div>
      <div class="ff-grid">${skills.map((sk) => `
        <button class="ff-action-btn ${state.preset.skill === sk ? 'owned' : ''}" data-sk="${sk}">${sk.split(' ')[0]}</button>
      `).join('')}</div>
    `);
    modalBody.querySelectorAll('[data-sk]').forEach((btn) => {
      btn.onclick = () => {
        state.preset.skill = btn.dataset.sk;
        showToast(`Skill switched to ${state.preset.skill}`);
        openPreset();
      };
    });
  }

  // ================= 7. MAIL BOX =================
  function openMail() {
    openModal('MAIL BOX', `<div class="ff-list">${state.mails.map((m) => `
      <div class="ff-row">
        <div><b>${m.title}</b><br><small style="color:#ccc">${m.desc}</small></div>
        <button class="ff-action-btn ${m.claimed ? 'owned' : 'gold-btn'}" data-mail="${m.id}" ${m.claimed ? 'disabled' : ''}>
          ${m.claimed ? 'CLAIMED' : 'CLAIM'}
        </button>
      </div>`).join('')}</div>`);
    modalBody.querySelectorAll('[data-mail]').forEach((btn) => {
      btn.onclick = () => {
        const m = state.mails.find((x) => x.id === btn.dataset.mail);
        state[m.reward] += m.amount; m.claimed = true; updateUI();
        showToast(`Claimed ${m.amount} Coins from Mail!`);
        openMail();
      };
    });
  }

  // ================= 8. FRIENDS & INVITE =================
  function renderFriends() {
    const el = document.getElementById('friendList');
    el.innerHTML = state.friends.map((f, idx) => `
      <div class="friend-item" data-inv="${idx}">
        <div class="friend-av">★</div>
        <div>
          <div class="f-name">${f.name}</div>
          <div class="f-stat">${f.invited ? 'In Squad ✓' : f.status}</div>
        </div>
      </div>`).join('');
    el.querySelectorAll('[data-inv]').forEach((item) => {
      item.onclick = () => {
        assignFriendToSlot(state.friends[item.dataset.inv]);
      };
    });
    updateUI();
  }

  function openFriendListModal(targetSlot = null) {
    openModal('INVITE FRIENDS TO SQUAD', `<div class="ff-list">${state.friends.map((f, idx) => `
      <div class="ff-row">
        <div><b>${f.name}</b> <small style="color:#888">(UID: ${f.uid})</small><br><small style="color:#00e676">${f.status}</small></div>
        <button class="ff-action-btn ${f.invited ? 'owned' : 'gold-btn'}" data-finv="${idx}">${f.invited ? 'IN SQUAD' : '+ INVITE'}</button>
      </div>`).join('')}</div>`);
    modalBody.querySelectorAll('[data-finv]').forEach((btn) => {
      btn.onclick = () => {
        assignFriendToSlot(state.friends[btn.dataset.finv], targetSlot);
        modal.style.display = 'none';
      };
    });
  }

  function openAddFriendModal() {
    openModal('ADD FRIEND', `
      <div class="ff-list">
        <p style="font-size:13px;color:#ccc;">Enter a Player Nickname or UID to send a friend request:</p>
        <input id="newFriendInput" class="ff-input" type="text" placeholder="e.g. CYBER_KING or 1246889977" maxlength="16" />
        <button class="ff-action-btn gold-btn" id="confirmAddFriend">ADD FRIEND</button>
      </div>
    `);
    document.getElementById('confirmAddFriend').onclick = () => {
      const val = document.getElementById('newFriendInput').value.trim();
      if (!val) return showToast('Enter a name or UID!');
      state.friends.unshift({
        name: val.toUpperCase(),
        uid: Math.floor(10000000 + Math.random() * 89999999).toString(),
        status: 'Online',
        invited: false
      });
      renderFriends();
      modal.style.display = 'none';
      showToast(`${val.toUpperCase()} added to your Friend List!`);
    };
  }

  const drawer = document.getElementById('friendDrawer');
  const drawerBtn = document.getElementById('toggleFriendBar');
  drawerBtn.onclick = () => {
    const collapsed = drawer.classList.toggle('collapsed');
    drawerBtn.textContent = collapsed ? '◀' : '▶';
  };

  // ================= 9. MODE SELECTOR & SETTINGS =================
  function openModeSelector() {
    const modes = [
      { name: 'BR-RANKED', map: 'Bermuda', bots: 8 },
      { name: 'CS-RANKED', map: 'Clash Arena', bots: 4 },
      { name: 'LONE WOLF', map: 'Iron Cage (1v1)', bots: 1 }
    ];
    openModal('SELECT GAME MODE', `<div class="ff-grid">${modes.map((m) => `
      <div class="ff-card">
        <div class="ff-card-name">${m.name}</div>
        <small style="color:#aaa">${m.map} • ${m.bots} Bots</small>
        <button class="ff-action-btn ${state.selectedMode.name === m.name ? 'owned' : 'gold-btn'}" data-mode="${m.name}">
          ${state.selectedMode.name === m.name ? 'SELECTED' : 'SELECT'}
        </button>
      </div>`).join('')}</div>`);
    modalBody.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.onclick = () => {
        state.selectedMode = modes.find((x) => x.name === btn.dataset.mode);
        updateUI();
        modal.style.display = 'none';
      };
    });
  }

  function openSettings() {
    openModal('SETTINGS', `<div class="ff-list">
      <div class="ff-row"><div><b>Sound Effects (SFX)</b></div><button class="ff-action-btn" id="setSfx">TOGGLE</button></div>
      <div class="ff-row"><div><b>Mobile Touch Controls</b></div><button class="ff-action-btn" id="setTouch">TOGGLE</button></div>
      <div class="ff-row"><div><b>Graphics Mode (ULTRA / SMOOTH)</b></div><button class="ff-action-btn gold-btn" id="setGfx">SWITCH</button></div>
    </div>`);
    document.getElementById('setSfx').onclick = () => { toggleSound(); showToast('Sound toggled'); };
    document.getElementById('setTouch').onclick = () => { toggleMobile(); showToast('Touch HUD toggled'); };
    document.getElementById('setGfx').onclick = () => { const mode = toggleGraphics(); showToast(`Graphics set to ${mode}`); };
  }

  document.getElementById('btnDiamondTopUp').onclick = openDiamondTopUp;
  document.getElementById('btnStore').onclick = openStore;
  document.getElementById('btnEvents').onclick = openEvents;
  document.getElementById('btnMissions').onclick = openMissions;
  document.getElementById('btnVault').onclick = openVault;
  document.getElementById('btnWeapons').onclick = openWeapons;
  document.getElementById('btnPreset').onclick = openPreset;
  document.getElementById('btnMail').onclick = openMail;
  document.getElementById('btnFriendListTop').onclick = () => openFriendListModal(null);
  document.getElementById('btnAddFriendTop').onclick = openAddFriendModal;
  document.getElementById('btnAddFriendSide').onclick = openAddFriendModal;
  document.getElementById('btnSettings').onclick = openSettings;
  document.getElementById('btnModeCard').onclick = openModeSelector;
  document.getElementById('startMatchBtn').onclick = () => {
    if (document.getElementById('startMatchBtn').disabled) {
      showToast('Please download the map first!');
      return;
    }
    startMatch(state.selectedMode.bots);
  };

  renderFriends();
  updateUI();
}