const gridEl = document.getElementById('grid');
const emptyEl = document.getElementById('empty');
const countEl = document.getElementById('count');

async function getList() {
  const { vocabList = [] } = await chrome.storage.local.get('vocabList');
  return vocabList;
}

async function setList(list) {
  await chrome.storage.local.set({ vocabList: list });
}

function sortList(list) {
  return [...list].sort((a, b) => {
    if (!!b.pinned !== !!a.pinned) return (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
    return (b.createdAt || 0) - (a.createdAt || 0);
  });
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);
}

function render(list) {
  countEl.textContent = list.length;
  if (list.length === 0) {
    emptyEl.hidden = false;
    gridEl.innerHTML = '';
    return;
  }
  emptyEl.hidden = true;

  const sorted = sortList(list);
  gridEl.innerHTML = sorted
    .map(
      (item) => `
        <article class="card${item.pinned ? ' pinned' : ''}" data-id="${item.id}">
          <div class="actions">
            <button class="icon-btn pin${item.pinned ? ' pinned-on' : ''}" data-action="pin" title="${item.pinned ? '取消置頂' : '置頂'}">📌</button>
            <button class="icon-btn delete" data-action="delete" title="刪除">🗑</button>
          </div>
          <div class="card-head">
            <span class="word">${escapeHtml(item.word)}</span>
            ${item.pos ? `<span class="pos">${escapeHtml(item.pos)}</span>` : ''}
          </div>
          <div class="translation">${escapeHtml(item.translation)}</div>
          ${item.example ? `<div class="example">${escapeHtml(item.example)}</div>` : ''}
          ${item.exampleZh ? `<div class="example-zh">${escapeHtml(item.exampleZh)}</div>` : ''}
        </article>
      `
    )
    .join('');
}

gridEl.addEventListener('click', async (e) => {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;
  const card = btn.closest('.card');
  const id = card?.dataset.id;
  if (!id) return;
  const action = btn.dataset.action;
  const list = await getList();
  if (action === 'delete') {
    const next = list.filter((v) => v.id !== id);
    await setList(next);
    render(next);
  } else if (action === 'pin') {
    const next = list.map((v) => (v.id === id ? { ...v, pinned: !v.pinned } : v));
    await setList(next);
    render(next);
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.vocabList) {
    render(changes.vocabList.newValue || []);
  }
});

getList().then(render);
