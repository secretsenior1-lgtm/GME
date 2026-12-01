import { addPageCard } from './page.js';
import { create3DPreview } from './preview3d.js';

export function initPreset(state, updateUI) {
  const skills = [
    { name: 'ALOK', color: 0xff1744 },
    { name: 'K', color: 0x00e5ff },
    { name: 'CHRONO', color: 0xffd600 },
    { name: 'TATSUYA', color: 0x7c4dff }
  ];

  return {
    render: () => {
      skills.forEach(sk => {
        const isCurrent = state.preset.skill.includes(sk.name);
        const card = addPageCard(`
          <canvas class="preview-canvas" data-color="${sk.color}"></canvas>
          <div class="name">${sk.name}</div>
          <div class="tag">Active Skill</div>
          <button class="ff-action-btn ${isCurrent ? 'owned' : 'gold-btn'}">
            ${isCurrent ? 'ACTIVE' : 'SELECT'}
          </button>
        `);
        
        create3DPreview(card.querySelector('canvas'), 'character', { color: sk.color });

        const btn = card.querySelector('button');
        if (!isCurrent) {
          btn.onclick = () => {
            state.preset.skill = sk.name;
            window.showToast(`Skill switched to ${sk.name}`);
            preset.render();
          };
        }
      });
    }
  };
}