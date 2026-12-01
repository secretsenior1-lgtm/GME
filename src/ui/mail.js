import { addPageCard } from './page.js';

export function initMail(state, updateUI) {
  return {
    render: () => {
      state.mails.forEach(m => {
        const claimed = m.claimed;
        const card = addPageCard(`
          <div style="font-size: 40px; margin: 20px 0;">${m.reward === 'none' ? '📢' : '🎁'}</div>
          <div class="name">${m.title}</div>
          <div class="tag" style="color:#ccc">${m.desc}</div>
          <button class="ff-action-btn ${claimed || m.reward === 'none' ? 'owned' : 'gold-btn'}" ${claimed || m.reward === 'none' ? 'disabled' : ''}>
            ${claimed ? 'CLAIMED' : m.reward === 'none' ? 'READ' : 'CLAIM'}
          </button>
        `);

        const btn = card.querySelector('button');
        if (!claimed && m.reward !== 'none') {
          btn.onclick = () => {
            state[m.reward] += m.amount;
            m.claimed = true;
            updateUI();
            window.showToast(`Claimed ${m.amount} Coins!`);
            mail.render();
          };
        } else if (!claimed && m.reward === 'none') {
           btn.onclick = () => {
            m.claimed = true;
            updateUI();
            mail.render();
          };
        }
      });
    }
  };
}