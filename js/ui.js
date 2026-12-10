/* 通用 UI 工具 */
const UI = {
  esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  },
  icon(name, cls = '') {
    return `<svg class="ico ${cls}"><use href="#i-${name}"/></svg>`;
  },
  fmt(s) {
    if (!s) return '—';
    return String(s).slice(5, 16);
  },
  full(s) { return s ? String(s).slice(0, 19) : '—'; },
  rel(s) {
    if (!s) return '';
    const t = new Date(String(s).replace(' ', 'T')).getTime();
    const d = Date.now() - t;
    if (d < 60000) return '刚刚';
    if (d < 3600000) return Math.floor(d / 60000) + ' 分钟前';
    if (d < 86400000) return Math.floor(d / 3600000) + ' 小时前';
    if (d < 86400000 * 30) return Math.floor(d / 86400000) + ' 天前';
    return String(s).slice(0, 10);
  },
  statusBadge(s) {
    const map = { '待分配': 'b-pending', '进行中': 'b-doing', '已完成': 'b-done', '已取消': 'b-cancel' };
    return `<span class="badge ${map[s] || 'b-plain'}">${this.esc(s)}</span>`;
  },
  prioBadge(p) {
    const map = { '紧急': 'b-urgent', '普通': 'b-normal', '低': 'b-low' };
    return `<span class="badge ${map[p] || 'b-plain'}">${this.esc(p)}</span>`;
  },
  volBadge(s) {
    const map = { '在岗': 'b-on', '休息': 'b-rest', '停用': 'b-off' };
    return `<span class="badge ${map[s] || 'b-plain'}">${this.esc(s)}</span>`;
  },
  toast(msg, type = 'info') {
    const box = document.getElementById('toasts');
    const el = document.createElement('div');
    el.className = 'toast ' + type;
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateY(6px)'; el.style.transition = '.25s'; }, 2600);
    setTimeout(() => el.remove(), 2950);
  },
  loading(target, text = '加载中…') {
    target.innerHTML = `<div class="empty" style="padding:60px 0">${text}</div>`;
  },
  error(target, e) {
    target.innerHTML = `<div class="empty" style="padding:50px 0;color:#b93030">加载失败：${this.esc(e.message || e)}</div>`;
  },

  drawer(title, html) {
    document.getElementById('drawer-title').textContent = title;
    document.getElementById('drawer-body').innerHTML = html;
    document.getElementById('drawer').classList.add('show');
    document.getElementById('drawer-mask').classList.add('show');
  },
  closeDrawer() {
    document.getElementById('drawer').classList.remove('show');
    document.getElementById('drawer-mask').classList.remove('show');
  },
  modal({ title, body, okText = '保存', onOk, danger = false }) {
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-body').innerHTML = body;
    const foot = document.getElementById('modal-foot');
    foot.innerHTML = `<button class="btn" onclick="UI.closeModal()">取消</button>
      <button class="btn ${danger ? 'danger' : 'primary'}" id="modal-ok">${okText}</button>`;
    document.getElementById('modal-mask').classList.add('show');
    document.getElementById('modal-ok').onclick = async () => {
      const btn = document.getElementById('modal-ok');
      btn.disabled = true;
      try {
        const keep = await onOk?.();
        if (keep !== false) this.closeModal();
      } catch (e) {
        this.toast(e.message, 'err');
      } finally { btn.disabled = false; }
    };
    return document.getElementById('modal-body');
  },
  closeModal() {
    document.getElementById('modal-mask').classList.remove('show');
  },

  pager(data, go) {
    if (!data) return '';
    return `<div class="pager">
      <span>共 ${data.total} 条 · 第 ${data.page}/${data.pages} 页</span>
      <button ${data.page <= 1 ? 'disabled' : ''} data-p="${data.page - 1}">上一页</button>
      <button ${data.page >= data.pages ? 'disabled' : ''} data-p="${data.page + 1}">下一页</button>
    </div>`;
  },

  bindPager(root, data, cb) {
    root.querySelectorAll('.pager button[data-p]').forEach(b => {
      b.onclick = () => cb(Number(b.dataset.p));
    });
  },
};

document.getElementById('drawer-mask').onclick = () => UI.closeDrawer();
document.getElementById('modal-mask').onclick = e => { if (e.target.id === 'modal-mask') UI.closeModal(); };
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { UI.closeDrawer(); UI.closeModal(); }
});
