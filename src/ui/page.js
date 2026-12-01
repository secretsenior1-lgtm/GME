export function openPage(title) {
  document.getElementById('ffPageTitle').textContent = title;
  document.getElementById('ffPageBody').innerHTML = '';
  document.getElementById('ffPage').classList.add('open');
}

export function closePage() {
  document.getElementById('ffPage').classList.remove('open');
}

export function initPageSystem() {
  document.getElementById('ffPageClose').onclick = closePage;
}

export function addPageCard(html) {
  const body = document.getElementById('ffPageBody');
  const wrap = document.createElement('div');
  wrap.className = 'ff-page-card';
  wrap.innerHTML = html;
  body.appendChild(wrap);
  return wrap;
}