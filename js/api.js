/* 请求封装与全局状态 */
const API = {
  role: localStorage.getItem('cv_role') || 'super',
  community: localStorage.getItem('cv_community') || null,
  volunteer: localStorage.getItem('cv_vol') || null,
  meta: null,

  headers() {
    const h = { 'Content-Type': 'application/json', 'X-Role': this.role };
    if (this.role === 'community' && this.community) h['X-Community'] = this.community;
    if (this.role === 'volunteer' && this.volunteer) h['X-Volunteer'] = this.volunteer;
    return h;
  },

  qs(params) {
    if (!params) return '';
    const p = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') p.append(k, v);
    });
    const s = p.toString();
    return s ? '?' + s : '';
  },

  async get(path, params) {
    const res = await fetch(path + this.qs(params), { headers: this.headers() });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `请求失败 (${res.status})`);
    return data;
  },

  async send(method, path, body) {
    const res = await fetch(path, {
      method, headers: this.headers(), body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `请求失败 (${res.status})`);
    return data;
  },

  post(path, body) { return this.send('POST', path, body); },
  put(path, body) { return this.send('PUT', path, body); },

  exportUrl(type) {
    const params = { type };
    if (this.role === 'community' && this.community) params.community = this.community;
    return '/api/export' + this.qs(params);
  },
};

const STATE = {
  view: 'dashboard',
  map: null,
  mapLayers: {},
  filters: { volunteers: {}, orders: {} },
};
