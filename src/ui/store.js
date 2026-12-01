import { addPageCard } from './page.js';
import { create3DPreview } from './preview3d.js';

export function initStore(state, updateUI) {
  const storeItems = [
    { id: 'm_criminal', name: 'Red Criminal', color: 0xd50000, gender: 'Male', currency: 'diamonds', price: 250 },
    { id: 'f_sakura', name: 'Sakura Elite', color: 0xff80ab, gender: 'Female', currency: 'diamonds', price: 300 },
    { id: 'm_gold', name: 'Golden Shadow', color: 0xffd600, gender: 'Male', currency: 'coins', price: 5000 },
    { id: 'f_stealth', name: 'Stealth Carbon', color: 0x161922, gender: 'Female', currency: 'coins', price: 3500 },
    { id: 'm_street', name: 'Street Racer', color: 0x00e676, gender: 'Male', currency: 'coins', price: 2500 },
    { id: 'f_cyber', name: 'Cyber Violet', color: 0x7c4dff, gender: 'Female', currency: 'diamonds', price: 150 }
  ];

  return {
    render: () => {
      storeItems.forEach(item => {
        const owned = state.ownedOutfits.some(o => o.id === item.id);
        const priceLabel = item.currency === 'coins' ? `🪙 ${item.price}` : `💎 ${item.price}`;
        const card = addPageCard(`
          <canvas class="preview-canvas" data-color="${item.color}"></canvas>
          <div class="name">${item.name}</div>
          <div class="gender">${item.gender}</div>
          <button class="ff-action-btn ${owned ? 'owned' : item.currency === 'diamonds' ? 'dia-btn' : 'gold-btn'}">
            ${owned ? 'OWNED' : priceLabel}
          </button>
        `);
        
        create3DPreview(card.querySelector('canvas'), 'character', { color: item.color });

        const btn = card.querySelector('button');
        if (!owned) {
          btn.onclick = () => {
            if (state[item.currency] < item.price) return window.showToast(`Not enough ${item.currency}!`);
            state[item.currency] -= item.price;
            state.ownedOutfits.push(item);
            updateUI();
            window.showToast(`Purchased ${item.name}!`);
            store.render(); // Re-render
          };
        }
      });
    }
  };
}