/* 轻量 SVG 图表：折线面积图 / 环形图 / 横向条形图 */
const Charts = {
  _uid: 0,
  uid() { return 'c' + (++this._uid); },

  _size(el, h) {
    let w = el.clientWidth || el.parentElement?.clientWidth || 640;
    if (!Number.isFinite(w) || w < 260) w = 640;
    return { w, h: h || 190 };
  },

  line(el, { labels, series, height = 190, yMax }) {
    const { w, h } = this._size(el, height);
    const padL = 34, padR = 14, padT = 14, padB = 24;
    const iw = w - padL - padR, ih = h - padT - padB;
    series = series.map(s => ({ ...s, data: s.data.map(v => (Number.isFinite(Number(v)) ? Number(v) : 0)) }));
    const max = yMax || Math.max(4, ...series.flatMap(s => s.data));
    const niceMax = Math.ceil(max / 4) * 4;
    const x = i => padL + (labels.length <= 1 ? iw / 2 : (i * iw) / (labels.length - 1));
    const y = v => padT + ih - (v / niceMax) * ih;
    const uid = this.uid();

    let grid = '', yl = '';
    for (let i = 0; i <= 4; i++) {
      const v = (niceMax / 4) * i;
      const yy = y(v);
      grid += `<line x1="${padL}" x2="${w - padR}" y1="${yy}" y2="${yy}" stroke="#eef2f8" stroke-width="1"/>`;
      yl += `<text x="${padL - 8}" y="${yy + 3.5}" text-anchor="end" font-size="10" fill="#9aa6bd">${v}</text>`;
    }

    let xl = '';
    const step = Math.ceil(labels.length / 7);
    labels.forEach((lb, i) => {
      if (i % step !== 0 && i !== labels.length - 1) return;
      xl += `<text x="${x(i)}" y="${h - 6}" text-anchor="middle" font-size="10" fill="#9aa6bd">${lb.slice(5)}</text>`;
    });

    let defs = '', paths = '';
    series.forEach((s, si) => {
      const pts = s.data.map((v, i) => [x(i), y(v)]);
      const line = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
      const area = `${line} L${pts[pts.length - 1][0]},${padT + ih} L${pts[0][0]},${padT + ih} Z`;
      defs += `<linearGradient id="${uid}g${si}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${s.color}" stop-opacity=".22"/>
        <stop offset="100%" stop-color="${s.color}" stop-opacity="0"/></linearGradient>`;
      paths += `<path d="${area}" fill="url(#${uid}g${si})"/>`;
      paths += `<path d="${line}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
      pts.forEach((p, i) => {
        if (labels.length > 16 && i % 2) return;
        paths += `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="2.6" fill="#fff" stroke="${s.color}" stroke-width="1.8"/>`;
      });
    });

    el.innerHTML = `<svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" preserveAspectRatio="none">
      <defs>${defs}</defs>${grid}${yl}${xl}${paths}</svg>`;
  },

  donut(el, data, { size = 168, total, unit = '' } = {}) {
    const sum = data.reduce((a, b) => a + b.value, 0) || 1;
    const cx = size / 2, cy = size / 2, r = size * 0.38, sw = size * 0.115;
    let angle = -Math.PI / 2, arcs = '';
    const colors = ['#2f6fed', '#0fa6a0', '#f0a13a', '#8b6ff0', '#e2654f', '#4aa96c', '#7c88a1'];
    data.forEach((d, i) => {
      const frac = d.value / sum;
      if (frac <= 0) return;
      const a1 = angle + frac * Math.PI * 2;
      const large = frac > .5 ? 1 : 0;
      const p1 = [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
      const p2 = [cx + r * Math.cos(a1), cy + r * Math.sin(a1)];
      arcs += `<path d="M${p1[0].toFixed(2)},${p1[1].toFixed(2)} A${r},${r} 0 ${large} 1 ${p2[0].toFixed(2)},${p2[1].toFixed(2)}"
        fill="none" stroke="${d.color || colors[i % colors.length]}" stroke-width="${sw}" stroke-linecap="butt"/>`;
      angle = a1;
    });
    el.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#f1f4fa" stroke-width="${sw}"/>
      ${arcs}
      <text x="${cx}" y="${cy - 2}" text-anchor="middle" font-size="22" font-weight="600" fill="#16213a">${total ?? sum}</text>
      <text x="${cx}" y="${cy + 17}" text-anchor="middle" font-size="10.5" fill="#8b96ac">${unit}</text>
    </svg>`;
  },

  bars(el, data, { height = 16, gap = 9, color = '#2f6fed', showValue = true } = {}) {
    const max = Math.max(1, ...data.map(d => d.value));
    el.innerHTML = `<div style="display:flex;flex-direction:column;gap:${gap}px">
      ${data.map(d => `<div class="rank-item">
        <div style="width:92px;font-size:11.5px;color:#5b6883;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${d.name}">${d.name}</div>
        <div class="ri-bar" style="height:${height / 2}px"><i style="width:${(d.value / max * 100).toFixed(1)}%;background:${d.color || color}"></i></div>
        ${showValue ? `<div class="ri-v">${d.value}${d.suffix || ''}</div>` : ''}
      </div>`).join('')}
    </div>`;
  },
};
