/* 路由、导航与全局初始化 */
const TITLES = {
  dashboard: ['总览看板', '社区志愿者服务运行态势'],
  map: ['地图态势', '网格、点位、志愿者分布与缓冲区检索'],
  volunteers: ['志愿者管理', '队伍档案、技能证书与服务岗位'],
  orders: ['服务工单', '工单流转、智能派单与过程记录'],
  h3: ['H3 空间索引', '六边形分级格网：编码、父子、k 环与检索实测'],
  me: ['我的工作台', '志愿者视角：接单、服务与工时记录'],
  replay: ['时空回放', '按时间轴还原志愿者服务轨迹'],
  stats: ['统计报表', '服务能力、负荷与成果分析'],
  system: ['系统与权限', '数据库、空间能力与审计日志'],
};

function cleanup() {
  if (STATE.map && STATE.view !== 'map') {
    try { STATE.map.remove(); } catch (e) { }
    STATE.map = null;
  }
  if (V.replay.map && STATE.view !== 'replay') {
    try { V.replay.stop(); V.replay.map.remove(); } catch (e) { }
    V.replay.map = null;
  }
}

function route() {
  const raw = (location.hash || '#/dashboard').replace(/^#\/?/, '');
  const view = raw.split('?')[0] || 'dashboard';
  let target = V[view] ? view : 'dashboard';
  if (API.role === 'volunteer' && !['me', 'map'].includes(target)) target = 'me';
  cleanup();
  STATE.view = target;

  document.querySelectorAll('#nav a').forEach(a => {
    const adminOnly = !['me', 'map'].includes(a.dataset.view);
    a.style.display = (API.role === 'volunteer' && adminOnly) ? 'none' : '';
    a.classList.toggle('active', a.dataset.view === target);
  });
  const [t, s] = TITLES[target] || ['', ''];
  document.getElementById('page-title').textContent = t;
  document.getElementById('page-sub').textContent = s;

  const el = document.getElementById('view');
  el.className = 'view';
  el.scrollTop = 0;
  el.innerHTML = '';
  Promise.resolve(V[target].render(el)).catch(e => UI.error(el, e));
  setTimeout(mobileTweak, 60);
  if (location.search.includes('debug=1')) {
    setTimeout(() => {
      const v = document.getElementById('view');
      const m = document.querySelector('.main');
      const hero = document.querySelector('.me-hero');
      document.title = ['iw=' + innerWidth, 'body=' + document.body.scrollWidth,
        'main=' + (m ? m.clientWidth : '-'), 'view=' + (v ? v.clientWidth : '-'),
        'hero=' + (hero ? hero.offsetWidth : '-')].join(' | ');
    }, 800);
  }
}

function buildRoleSelect() {
  const sel = document.getElementById('role-select');
  const cur = API.role === 'volunteer' ? `volunteer:${API.volunteer}`
    : API.role === 'super' ? 'super' : `community:${API.community}`;
  const mgr = [['super', '系统管理员']]
    .concat(API.meta.communities.map(c => [`community:${c.id}`, `${c.name}管理员`]));
  const vols = (API.meta.volunteer_options || [])
    .map(v => [`volunteer:${v.id}`, `${v.name} · ${v.code}`]);
  sel.innerHTML =
    `<optgroup label="管理端">` +
    mgr.map(([v, n]) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${n}</option>`).join('') +
    `</optgroup>` +
    `<optgroup label="志愿者端（以本人身份）">` +
    vols.map(([v, n]) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${n}</option>`).join('') +
    `</optgroup>`;
  sel.onchange = () => {
    const v = sel.value;
    if (v === 'super') {
      API.role = 'super';
      API.community = null;
      localStorage.setItem('cv_role', 'super');
      localStorage.removeItem('cv_community');
    } else if (v.startsWith('volunteer:')) {
      API.role = 'volunteer';
      API.volunteer = v.split(':')[1];
      localStorage.setItem('cv_role', 'volunteer');
      localStorage.setItem('cv_vol', API.volunteer);
      UI.toast('已进入志愿者视角，可自助接单与结算', 'ok');
      location.hash = '#/me';
    } else {
      API.role = 'community';
      API.community = v.split(':')[1];
      localStorage.setItem('cv_role', 'community');
      localStorage.setItem('cv_community', API.community);
    }
    STATE.filters = { volunteers: {}, orders: {} };
    route();
    UI.toast('已切换身份，数据范围随之变化', 'info');
  };
}

function startClock() {
  const el = document.getElementById('clock');
  const tick = () => {
    const d = new Date();
    const wd = ['日', '一', '二', '三', '四', '五', '六'][d.getDay()];
    el.textContent = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} 周${wd} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };
  tick();
  setInterval(tick, 20000);
}


/* ---------------- 登录与会话 ---------------- */
const SESSION_KEY = 'cv_session';

function getSession() {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch (e) { return null; }
}

function applySession(s) {
  if (!s) return;
  API.role = s.role;
  API.community = s.role === 'community' ? String(s.community_id) : null;
  API.volunteer = s.role === 'volunteer' ? String(s.volunteer_id) : null;
  localStorage.setItem('cv_role', API.role);
  if (API.community) localStorage.setItem('cv_community', API.community);
  if (API.volunteer) localStorage.setItem('cv_vol', API.volunteer);
  const chip = document.getElementById('user-chip');
  if (chip) {
    document.getElementById('uc-avatar').textContent = (s.name || '志').slice(0, 1);
    document.getElementById('uc-name').textContent = s.name || '—';
    document.getElementById('uc-role').textContent =
      s.role === 'volunteer' ? (s.code || '志愿者') : (s.role === 'super' ? '系统管理员' : '社区管理员');
  }
}

function showLogin(hint) {
  const wrap = document.getElementById('login-wrap');
  if (!wrap) return;
  wrap.classList.remove('hide');
  document.documentElement.classList.remove('has-session');
  document.getElementById('lg-err').textContent = hint || '';
  setTimeout(() => document.getElementById('lg-account').focus(), 120);
}

function hideLogin() {
  const wrap = document.getElementById('login-wrap');
  if (wrap) wrap.classList.add('hide');
}

function logout() {
  localStorage.removeItem(SESSION_KEY);
  localStorage.removeItem('cv_role');
  localStorage.removeItem('cv_community');
  localStorage.removeItem('cv_vol');
  location.reload();
}

function bindLogin() {
  const wrap = document.getElementById('login-wrap');
  if (!wrap) return;
  let kind = 'volunteer';
  const hintEl = document.getElementById('lg-hint');
  const tabs = document.querySelectorAll('#lf-tabs button');
  const setKind = t => {
    kind = t;
    tabs.forEach(b => b.classList.toggle('active', b.dataset.t === t));
    document.getElementById('lg-account').placeholder =
      t === 'volunteer' ? '志愿者编号 V0003，或手机号' : '管理员用户名，如 admin';
    hintEl.innerHTML = t === 'volunteer'
      ? '演示账号：<b>V0003</b> / 123456　　也可以用手机号登录'
      : '演示账号：<b>admin</b> / 123456（系统管理员）<br>社区管理员：zy_north / zy_mid / zy_south，密码同';
    document.getElementById('lg-err').textContent = '';
  };
  tabs.forEach(b => b.onclick = () => setKind(b.dataset.t));
  setKind('volunteer');

  const submit = async () => {
    const account = document.getElementById('lg-account').value.trim();
    const password = document.getElementById('lg-pwd').value;
    const err = document.getElementById('lg-err');
    const btn = document.getElementById('lg-submit');
    if (!account || !password) { err.textContent = '请输入账号与密码'; return; }
    btn.disabled = true; btn.textContent = '登录中…'; err.textContent = '';
    try {
      const r = await API.post('/api/login', { type: kind, account, password });
      localStorage.setItem(SESSION_KEY, JSON.stringify(r));
      applySession(r);
      hideLogin();
      document.getElementById('lg-pwd').value = '';
      UI.toast(`欢迎，${r.name}`, 'ok');
      location.hash = r.role === 'volunteer' ? '#/me' : '#/dashboard';
      route();
    } catch (e) {
      err.textContent = e.message;
      btn.disabled = false; btn.textContent = '登 录';
      return;
    }
    btn.disabled = false; btn.textContent = '登 录';
  };
  document.getElementById('lg-submit').onclick = submit;
  ['lg-account', 'lg-pwd'].forEach(id => {
    document.getElementById(id).addEventListener('keydown', e => { if (e.key === 'Enter') submit(); });
  });
  const out = document.getElementById('btn-logout');
  if (out) out.onclick = logout;
}

(async function boot() {
  // 支持用链接直接进入某个身份，便于演示与分享：?role=volunteer&vol=3
  const qp = new URLSearchParams(location.search);
  if (qp.get('role')) {
    API.role = qp.get('role');
    if (qp.get('vol')) API.volunteer = qp.get('vol');
    if (qp.get('community')) API.community = qp.get('community');
  }
  try {
    API.meta = await API.get('/api/meta');
  } catch (e) {
    document.getElementById('view').innerHTML =
      `<div class="empty" style="padding:70px 0;color:#b93030">
        无法连接后端服务：${UI.esc(e.message)}<br>
        <span class="tiny">请确认 BeyonDB 已启动，并已运行 python server.py</span></div>`;
    return;
  }
  buildRoleSelect();
  startClock();
  bindLogin();
  window.addEventListener('hashchange', route);

  // 链接直达演示（?role=volunteer&vol=3）视为已登录，方便答辩现场切身份
  let session = getSession();
  if (qp.get('role')) {
    session = qp.get('role') === 'volunteer'
      ? { role: 'volunteer', volunteer_id: API.volunteer, name: '志愿者', code: 'V' + String(API.volunteer).padStart(4, '0') }
      : { role: API.role, community_id: API.community, name: '系统管理员' };
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  }
  if (!session) {
    showLogin();
    return;
  }
  applySession(session);
  hideLogin();
  // 链接直达时补一次真实姓名，避免顶栏只显示“志愿者”
  if (session.role === 'volunteer') {
    API.get('/api/me').then(d => {
      const p = d.profile;
      const av = document.getElementById('uc-avatar');
      const nm = document.getElementById('uc-name');
      const rl = document.getElementById('uc-role');
      if (av) av.textContent = p.name.slice(0, 1);
      if (nm) nm.textContent = p.name;
      if (rl) rl.textContent = p.code;
      session.name = p.name; session.code = p.code;
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    }).catch(() => {});
  }
  if (!location.hash) location.hash = session.role === 'volunteer' ? '#/me' : '#/dashboard';
  else route();
})();


/* 小屏适配：地图/索引页的侧栏面板改为可折叠底部抽屉 */
function mobileTweak() {
  if (window.innerWidth > 640) return;
  document.querySelectorAll('.map-panel').forEach(panel => {
    const head = panel.querySelector('.mp-head');
    if (head && !panel.dataset.mobileReady) {
      panel.dataset.mobileReady = '1';
      const caret = document.createElement('span');
      caret.className = 'mp-caret';
      caret.textContent = '▾';
      head.appendChild(caret);
      head.addEventListener('click', e => {
        if (e.target.closest('select,button,input')) return;
        panel.classList.toggle('collapsed');
      });
      panel.classList.add('collapsed');
    }
  });
}
window.addEventListener('resize', () => { if (window.innerWidth > 640) {
  document.querySelectorAll('.map-panel').forEach(p => p.classList.remove('collapsed'));
}});
