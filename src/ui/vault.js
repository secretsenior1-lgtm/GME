import { addPageCard } from './page.js';
import { create3DPreview } from './preview3d.js';

export function initVault(state, updateUI, playerModel) {
  return {
    render: () => {
      state.ownedOutfits.forEach(item => {
        const equipped = state.equippedOutfit === item.color;
        const card = addPageCard(`
          <canvas class="preview-canvas" data-color="${item.color}"></canvas>
          <div class="name">${item.name}</div>
          <div class="gender">${item.gender || 'Unisex'}</div>
          <button class="ff-action-btn ${equipped ? 'owned' : 'gold-btn'}">
            ${equipped ? 'EQUIPPED' : 'EQUIP'}
          </button>
        `);
        
        create3DPreview(card.querySelector('canvas'), 'character', { color: item.color });

        const btn = card.querySelector('button');
        if (!equipped) {
          btn.onclick = () => {
            state.equippedOutfit = item.color;
            playerModel.torso.material.color.setHex(item.color);
            window.showToast('Outfit Equipped!');
            vault.render(); // Re-render
          };
        }
      });
    }
  };
}