import { addPageCard } from './page.js';
import { create3DPreview } from './preview3d.js';

export function initWeapons(state, updateUI, playerModel, WEAPONS) {
  return {
    render: () => {
      state.ownedGunSkins.forEach(skin => {
        const equipped = state.equippedGunSkin[skin.weapon] === skin.color;
        const card = addPageCard(`
          <canvas class="preview-canvas" data-color="${skin.color}"></canvas>
          <div class="name">${skin.name}</div>
          <div class="tag">${skin.stat}</div>
          <button class="ff-action-btn ${equipped ? 'owned' : 'gold-btn'}">
            ${equipped ? 'EQUIPPED' : 'EQUIP'}
          </button>
        `);
        
        create3DPreview(card.querySelector('canvas'), 'weapon', { color: skin.color });

        const btn = card.querySelector('button');
        if (!equipped) {
          btn.onclick = () => {
            state.equippedGunSkin[skin.weapon] = skin.color;
            const w = WEAPONS.find(x => x.name === skin.weapon);
            if (w) w.color = skin.color;
            if (playerModel.gunBody) playerModel.gunBody.material.color.setHex(skin.color);
            window.showToast(`${skin.name} Equipped!`);
            weapons.render();
          };
        }
      });
    }
  };
}