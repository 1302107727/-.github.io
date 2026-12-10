/* 各业务页面 */
const V = {};

/* 把 GeoJSON 的 Polygon / MultiPolygon 统一转成 Leaflet 的环数组 */
function isOverdue(o) {
  const now = Date.now();
  const t = v => (v ? new Date(String(v).replace(' ', 'T')).getTime() : 0);
  if (o.status === '待分配' && t(o.created_at) && now - t(o.created_at) > 6 * 3600e3) return true;
  if (o.status === '进行中' && t(o.started_at) && now - t(o.started_at) > 8 * 3600e3) return true;
  return false;
}

function geomRings(geom) {
  if (!geom || !geom.coordinates) return [];
  const toLatLng = ring => ring.map(p => [p[1], p[0]]);
  if (geom.type === 'Polygon') return [toLatLng(geom.coordinates[0])];
  if (geom.type === 'MultiPolygon') return geom.coordinates.map(poly => toLatLng(poly[0]));
  return [];
}
function geomPoints(geom) {
  return geomRings(geom).flat();
}
function padCfg() {
  if (window.innerWidth <= 640) return { paddingTopLeft: [14, 60], paddingBottomRight: [14, 70] };
  return { paddingTopLeft: [280, 40], paddingBottomRight: [40, 40] };
}

const COMMUNITY_COLORS = { 1: '#2f6fed', 2: '#0fa6a0', 3: '#8b6ff0' };
const URGENCY_COLOR = { '紧急': '#cf3b3b', '普通': '#e08a2e', '低': '#8b96ac' };
const VOL_COLOR = { '在岗': '#12893f', '休息': '#e08a2e', '停用': '#9aa6bd' };


/* ---------------- 坐标系纠偏：WGS84 -> GCJ-02（高德/腾讯底图） ---------------- */
const GCJ = {
  a: 6378245.0, ee: 0.00669342162296594323,
  out(lng, lat) { return !(lng > 73.66 && lng < 135.05 && lat > 3.86 && lat < 53.55); },
  tLat(x, y) {
    let r = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
    r += (20 * Math.sin(6 * x * Math.PI) + 20 * Math.sin(2 * x * Math.PI)) * 2 / 3;
    r += (20 * Math.sin(y * Math.PI) + 40 * Math.sin(y / 3 * Math.PI)) * 2 / 3;
    r += (160 * Math.sin(y / 12 * Math.PI) + 320 * Math.sin(y * Math.PI / 30)) * 2 / 3;
    return r;
  },
  tLng(x, y) {
    let r = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
    r += (20 * Math.sin(6 * x * Math.PI) + 20 * Math.sin(2 * x * Math.PI)) * 2 / 3;
    r += (20 * Math.sin(x * Math.PI) + 40 * Math.sin(x / 3 * Math.PI)) * 2 / 3;
    r += (150 * Math.sin(x / 12 * Math.PI) + 300 * Math.sin(x / 30 * Math.PI)) * 2 / 3;
    return r;
  },
  wgs2gcj(lng, lat) {
    if (this.out(lng, lat)) return { lon: lng, lat };
    let dLat = this.tLat(lng - 105, lat - 35);
    let dLon = this.tLng(lng - 105, lat - 35);
    const rad = lat / 180 * Math.PI;
    let magic = Math.sin(rad);
    magic = 1 - this.ee * magic * magic;
    const sq = Math.sqrt(magic);
    dLat = (dLat * 180) / ((this.a * (1 - this.ee)) / (magic * sq) * Math.PI);
    dLon = (dLon * 180) / (this.a / sq * Math.cos(rad) * Math.PI);
    return { lon: lng + dLon, lat: lat + dLat };
  },
  gcj2wgs(lng, lat) {
    let wl = lng, wa = lat;
    for (let i = 0; i < 3; i++) {
      const g = this.wgs2gcj(wl, wa);
      wl += lng - g.lon;
      wa += lat - g.lat;
    }
    return { lon: wl, lat: wa };
  },
};
/* WGS84 [lat,lon] -> Leaflet GCJ 坐标 */
function toG(p) {
  const g = GCJ.wgs2gcj(p[1], p[0]);
  return [g.lat, g.lon];
}
const AMAP_ROAD = 'https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}';
const AMAP_SAT = 'https://webst0{s}.is.autonavi.com/appmaptile?style=6&x={x}&y={y}&z={z}';

/* ============================== 总览看板 ============================== */
V.dashboard = {
  async render(el) {
    el.innerHTML = `<div class="empty">正在汇总运行数据…</div>`;
    let d;
    try { d = await API.get('/api/overview'); } catch (e) { return UI.error(el, e); }
    const k = d.kpis;

    el.innerHTML = `
      <div class="grid kpis">
        <div class="card kpi">
          <div class="kpi-label">在岗志愿者</div>
          <div class="kpi-value">${k.volunteers_active}<small>/ ${k.volunteers_total} 人</small></div>
          <div class="kpi-foot">覆盖 ${d.grid_rank.length} 个责任网格</div>
        </div>
        <div class="card kpi">
          <div class="kpi-label">今日新增工单</div>
          <div class="kpi-value">${k.orders_today}<small>单</small></div>
          <div class="kpi-foot">累计 ${k.orders_total} 单</div>
        </div>
        <div class="card kpi warn">
          <div class="kpi-label">待分配</div>
          <div class="kpi-value">${k.pending}<small>单</small></div>
          <div class="kpi-foot">等待就近派单</div>
        </div>
        <div class="card kpi">
          <div class="kpi-label">进行中</div>
          <div class="kpi-value">${k.in_progress}<small>单</small></div>
          <div class="kpi-foot">志愿者正在服务</div>
        </div>
        <div class="card kpi ok">
          <div class="kpi-label">工单完成率</div>
          <div class="kpi-value">${k.done_rate}<small>%</small></div>
          <div class="kpi-foot">已完成 ${k.done} 单</div>
        </div>
        <div class="card kpi">
          <div class="kpi-label">平均响应时长</div>
          <div class="kpi-value">${k.avg_response_min}<small>分钟</small></div>
          <div class="kpi-foot">累计服务 ${k.service_hours} 小时</div>
        </div>
        <div class="card kpi danger">
          <div class="kpi-label">超时工单</div>
          <div class="kpi-value">${k.overdue}<small>单</small></div>
          <div class="kpi-foot">待分配 &gt;6h、进行中 &gt;8h</div>
        </div>
        <div class="card kpi warn">
          <div class="kpi-label">证书 90 天内到期</div>
          <div class="kpi-value">${k.expiring_certs}<small>本</small></div>
          <div class="kpi-foot">需提醒志愿者换证</div>
        </div>
      </div>

      <div class="split-2">
        <div class="card">
          <div class="card-head"><div><h3>近 14 天工单量走势</h3><div class="sub">新建与完成的工单数量对比</div></div></div>
          <div class="card-body"><div id="trend" class="chart-box"></div>
            <div class="chart-legend">
              <div class="cl"><i style="background:#2f6fed"></i>新建工单</div>
              <div class="cl"><i style="background:#0fa6a0"></i>完成工单</div>
            </div>
          </div>
        </div>
        <div class="card">
          <div class="card-head"><div><h3>工单类型构成</h3><div class="sub">按服务事项分类</div></div></div>
          <div class="card-body" style="display:flex;gap:16px;align-items:center">
            <div id="type-donut" style="flex:0 0 auto"></div>
            <div style="flex:1;display:flex;flex-direction:column;gap:7px">
              ${d.type_dist.slice(0, 6).map((t, i) => `
                <div style="display:flex;align-items:center;gap:7px;font-size:11.5px">
                  <i style="width:8px;height:8px;border-radius:2px;background:${['#2f6fed', '#0fa6a0', '#f0a13a', '#8b6ff0', '#e2654f', '#4aa96c'][i % 6]}"></i>
                  <span style="flex:1;color:#4a5670">${UI.esc(t.type)}</span>
                  <b style="color:#16213a;font-weight:600">${t.n}</b>
                </div>`).join('')}
            </div>
          </div>
        </div>
      </div>

      <div class="split-2 mt14">
        <div class="card">
          <div class="card-head"><div><h3>网格服务负荷</h3><div class="sub">按工单总量排序，反映派单压力分布</div></div></div>
          <div class="card-body"><div id="grid-bars"></div></div>
        </div>
        <div class="card">
          <div class="card-head"><div><h3>最新工单</h3></div>
            <a class="btn ghost sm" href="#/orders">全部工单 →</a></div>
          <div class="card-body" style="padding-top:10px">
            <div class="table-wrap" style="border:none">
              <table class="tbl">
                <tbody>
                ${d.recent_orders.map(o => `<tr>
                  <td style="width:96px" class="mono">${o.code}</td>
                  <td><div class="name">${UI.esc(o.title)}</div>
                      <div class="tiny muted">${UI.esc(o.grid_name)}</div></td>
                  <td style="width:84px;white-space:nowrap">${UI.statusBadge(o.status)}</td>
                  <td style="width:72px;white-space:nowrap" class="tiny muted right">${UI.rel(o.created_at)}</td>
                </tr>`).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>`;

    Charts.line(document.getElementById('trend'), {
      labels: d.trend.map(t => t.date),
      series: [
        { name: '新建', color: '#2f6fed', data: d.trend.map(t => t.created) },
        { name: '完成', color: '#0fa6a0', data: d.trend.map(t => t.finished) },
      ],
      height: 196,
    });
    Charts.donut(document.getElementById('type-donut'), d.type_dist.slice(0, 6).map(t => ({ name: t.type, value: t.n })),
      { size: 150, total: d.type_dist.reduce((a, b) => a + b.n, 0), unit: '工单' });
    Charts.bars(document.getElementById('grid-bars'),
      d.grid_rank.slice(0, 7).map(g => ({ name: g.name.replace('社区', '·'), value: g.orders })));
  },
};

/* ============================== 地图态势 ============================== */
V.map = {
  data: null,

  async render(el) {
    el.classList.add('map-mode');
    el.innerHTML = `
      <div class="map-shell">
        <div id="map"></div>
        <div class="map-panel">
          <div class="mp-head"><h4>图层与筛选</h4><span class="tiny muted" id="mp-count"></span></div>
          <div class="mp-body">
            <div class="mp-sec">
              <div class="mp-sec-title">社区范围</div>
              <select id="map-community" class="form-item" style="width:100%;border:1px solid var(--line);border-radius:8px;padding:6px 9px;font-size:12.5px">
                <option value="">全部社区</option>
              </select>
            </div>
            <div class="mp-sec">
              <div class="mp-sec-title">图层</div>
              <label class="layer-row"><input type="checkbox" data-layer="grid" checked>社区网格<span class="dot" style="background:#2f6fed"></span></label>
              <label class="layer-row"><input type="checkbox" data-layer="site" checked>服务站点<span class="dot" style="background:#0f766e"></span></label>
              <label class="layer-row"><input type="checkbox" data-layer="demand" checked>需求点位<span class="dot" style="background:#e08a2e"></span></label>
              <label class="layer-row"><input type="checkbox" data-layer="vol" checked>志愿者<span class="dot" style="background:#12893f"></span></label>
            </div>
            <div class="mp-sec">
              <div class="mp-sec-title">缓冲区检索半径</div>
              <div class="chip-row" id="radius-row">
                <button class="chip active" data-r="500">500 m</button>
                <button class="chip" data-r="1000">1 km</button>
                <button class="chip" data-r="1500">1.5 km</button>
              </div>
            </div>
            <div class="mp-sec" id="mp-stats"></div>
          </div>
        </div>
        <div class="map-hint">${UI.icon('pin')} 点击中原区任意位置，检索周边可用志愿者</div>
        <div class="map-legend">
          <div class="lg-row"><span class="lg-swatch" style="background:#2f6fed;opacity:.5"></span>社区网格</div>
          <div class="lg-row"><span class="lg-swatch" style="background:#0f766e;border-radius:50%"></span>服务站点</div>
          <div class="lg-row"><span class="lg-swatch" style="background:#cf3b3b;border-radius:50%"></span>紧急需求点</div>
          <div class="lg-row"><span class="lg-swatch" style="background:#12893f;border-radius:50%"></span>在岗志愿者</div>
        </div>
        <div class="nearby-panel" id="nearby-panel">
          <div class="np-head"><h4 id="np-title">周边检索</h4>
            <button class="icon-btn" onclick="V.map.closeNearby()">${UI.icon('close')}</button></div>
          <div class="np-body" id="np-body"></div>
        </div>
        <div class="map-tools">
          <button title="放大" id="map-zoom-in" style="font-size:17px;font-weight:600">+</button>
          <button title="缩小" id="map-zoom-out" style="font-size:17px;font-weight:600">−</button>
          <button title="在线底图（需外网）" id="map-basemap">${UI.icon('map')}</button>
          <button title="重置视野" id="map-reset">${UI.icon('pin')}</button>
          <button title="刷新数据" id="map-refresh">${UI.icon('replay')}</button>
        </div>
      </div>`;
    this.init(el);
  },

  async init(el) {
    const [grids, sites, demands, volunteers] = await Promise.all([
      API.get('/api/grids'), API.get('/api/sites'), API.get('/api/demands'), API.get('/api/volunteers', { size: 200 }),
    ]);
    this.data = { grids, sites, demands, volunteers: volunteers.items };

    const map = L.map('map', { zoomControl: false, attributionControl: false })
      .setView([34.75, 113.62], 10);
    STATE.map = map;

    // 离线示意底图：网格面 + 社区名称标签，不依赖外部瓦片服务
    // 高德路网底图（GCJ-02，需将业务坐标纠偏后叠加）
    let baseLayer = L.tileLayer(AMAP_ROAD, { subdomains: '1234', maxZoom: 18 }).addTo(map);
    let baseMode = 'road';

    const layerGrid = L.layerGroup().addTo(map);
    const layerSite = L.layerGroup().addTo(map);
    const layerDemand = L.layerGroup().addTo(map);
    const layerVol = L.layerGroup().addTo(map);
    STATE.mapLayers = { grid: layerGrid, site: layerSite, demand: layerDemand, vol: layerVol };

    // 网格面
    grids.forEach(g => {
      const color = COMMUNITY_COLORS[g.community_id] || '#2f6fed';
      const poly = L.polygon(geomRings(g.geom).map(r => r.map(toG)), {
        color, weight: 1.6, fillColor: color, fillOpacity: .14, opacity: .8,
      }).addTo(layerGrid);
      poly.bindTooltip(`${g.name} · 在岗 ${g.active} / 工单 ${g.orders}`, { className: 'grid-tip', sticky: true });
      poly.bindPopup(`<div class="pop-title">${g.name}</div>
        <div class="pop-row"><span>所属社区</span><b>${g.community_name}</b></div>
        <div class="pop-row"><span>面积</span><b>${(g.area_m2 / 10000).toFixed(1)} 公顷</b></div>
        <div class="pop-row"><span>在岗志愿者</span><b>${g.active} 人</b></div>
        <div class="pop-row"><span>需求点位</span><b>${g.demands} 个</b></div>
        <div class="pop-row"><span>累计工单</span><b>${g.orders} 单</b></div>`);
      poly.on('click', () => this.gridDetail(g));
    });

    // 站点
    sites.forEach(s => {
      L.circleMarker(toG([s.lat, s.lon]), {
        radius: 6, color: '#fff', weight: 2, fillColor: '#0f766e', fillOpacity: 1,
      }).addTo(layerSite)
        .bindTooltip(`${s.name}（${s.type}）`, { className: 'grid-tip' })
        .bindPopup(`<div class="pop-title">${s.name}</div>
          <div class="pop-row"><span>类型</span><b>${s.type}</b></div>
          <div class="pop-row"><span>所属网格</span><b>${s.grid_name}</b></div>
          <div class="pop-row"><span>开放时间</span><b>${s.open_hours}</b></div>
          <div class="pop-row"><span>联系电话</span><b>${s.phone}</b></div>`);
    });

    // 需求点
    demands.forEach(d => {
      L.circleMarker(toG([d.lat, d.lon]), {
        radius: d.urgency === '紧急' ? 5 : 4, color: '#fff', weight: 1.2,
        fillColor: URGENCY_COLOR[d.urgency] || '#8b96ac', fillOpacity: .9,
      }).addTo(layerDemand)
        .bindTooltip(`需求点 ${d.code} · ${d.category}`, { className: 'grid-tip' })
        .bindPopup(`<div class="pop-title">${d.title}</div>
          <div class="pop-row"><span>点位编号</span><b>${d.code}</b></div>
          <div class="pop-row"><span>服务类型</span><b>${d.category}</b></div>
          <div class="pop-row"><span>紧急程度</span><b>${d.urgency}</b></div>
          <div class="pop-row"><span>所属网格</span><b>${d.grid_name}</b></div>
          <div class="pop-row"><span>地址</span><b>${d.address}</b></div>`);
    });

    // 志愿者
    this.data.volunteers.forEach(v => {
      L.circleMarker(toG([v.home_lat, v.home_lon]), {
        radius: 4, color: '#fff', weight: 1.2,
        fillColor: VOL_COLOR[v.status] || '#9aa6bd', fillOpacity: .95,
      }).addTo(layerVol)
        .bindTooltip(`${v.name} · ${v.status}`, { className: 'grid-tip' })
        .bindPopup(`<div class="pop-title">${v.name}</div>
          <div class="pop-row"><span>编号</span><b>${v.code}</b></div>
          <div class="pop-row"><span>网格</span><b>${v.grid_name}</b></div>
          <div class="pop-row"><span>技能</span><b>${v.skills || '未登记'}</b></div>
          <div class="pop-row"><span>当前状态</span><b>${v.status}</b></div>
          <div class="pop-row"><span>服务时长</span><b>${(v.service_hours || 0).toFixed(1)} 小时</b></div>`);
    });

    // 社区名称标注
    const commCenters = {};
    grids.forEach(g => {
      const c = commCenters[g.community_id] || (commCenters[g.community_id] = []);
      c.push(g.center_lat, g.center_lon);
    });
    API.meta.communities.forEach(c => {
      const pts = commCenters[c.id];
      if (!pts || !pts.length) return;
      const lat = pts.filter((_, i) => i % 2 === 0).reduce((a, b) => a + b, 0) / (pts.length / 2);
      const lon = pts.filter((_, i) => i % 2 === 1).reduce((a, b) => a + b, 0) / (pts.length / 2);
      L.marker(toG([lat, lon]), {
        icon: L.divIcon({ className: 'comm-label', html: `<span>${c.name}</span>`, iconSize: [90, 22] }),
        interactive: false,
      }).addTo(layerGrid);
    });

    this.buffer = L.circle(toG([34.75, 113.62]), { radius: 0, color: '#2f6fed', weight: 1.5, fillColor: '#2f6fed', fillOpacity: .08, dashArray: '5 4' }).addTo(map);
    this.buffer.setStyle({ opacity: 0, fillOpacity: 0 });
    this.centerMarker = L.circleMarker([0, 0], { radius: 5, color: '#fff', weight: 2, fillColor: '#2f6fed', fillOpacity: 1 }).addTo(map);
    this.centerMarker.setStyle({ opacity: 0, fillOpacity: 0 });
    this.links = L.layerGroup().addTo(map);

    map.on('click', e => {
      const w = GCJ.gcj2wgs(e.latlng.lng, e.latlng.lat);
      this.nearby(w.lat, w.lon);
    });
    // 分享链接直接定位检索： #/map?nearby=34.752,113.598&r=500
    const mn = decodeURIComponent(location.hash || '').match(/nearby=([\d.]+),([\d.]+)/);
    if (mn) {
      const mr = decodeURIComponent(location.hash).match(/r=(\d+)/);
      if (mr) {
        const btn = el.querySelector(`#radius-row .chip[data-r="${mr[1]}"]`);
        if (btn) { el.querySelectorAll('#radius-row .chip').forEach(x => x.classList.remove('active')); btn.classList.add('active'); this.radius = Number(mr[1]); }
      }
      setTimeout(() => this.nearby(Number(mn[1]), Number(mn[2])), 500);
    }

    // 控件
    const sel = document.getElementById('map-community');
    API.meta.communities.forEach(c => {
      if (API.role === 'community' && String(c.id) !== String(API.community)) return;
      sel.insertAdjacentHTML('beforeend', `<option value="${c.id}">${c.name}</option>`);
    });
    sel.onchange = () => this.filterCommunity(sel.value);

    el.querySelectorAll('input[data-layer]').forEach(cb => {
      cb.onchange = () => {
        const lyr = STATE.mapLayers[cb.dataset.layer];
        cb.checked ? lyr.addTo(map) : map.removeLayer(lyr);
      };
    });

    el.querySelectorAll('#radius-row .chip').forEach(b => {
      b.onclick = () => {
        el.querySelectorAll('#radius-row .chip').forEach(x => x.classList.remove('active'));
        b.classList.add('active');
        this.radius = Number(b.dataset.r);
        // 若结果面板正开着，按新半径重新检索，避免"改了没反应"
        if (this.lastPoint && document.getElementById('nearby-panel').classList.contains('show')) {
          this.nearby(this.lastPoint.lat, this.lastPoint.lon);
        }
      };
    });
    this.radius = 500;

    // 在线底图（需外网，默认关闭）
    document.getElementById('map-basemap').onclick = () => {
      const btn = document.getElementById('map-basemap');
      map.removeLayer(baseLayer);
      baseMode = baseMode === 'road' ? 'sat' : baseMode === 'sat' ? 'none' : 'road';
      if (baseMode === 'none') {
        btn.classList.remove('active');
        UI.toast('已切换为离线示意底图', 'info');
        return;
      }
      baseLayer = L.tileLayer(baseMode === 'road' ? AMAP_ROAD : AMAP_SAT, {
        subdomains: '1234', maxZoom: 18,
      }).addTo(map);
      baseLayer.bringToBack();
      btn.classList.add('active');
      btn.title = baseMode === 'road' ? '当前：高德路网' : '当前：高德卫星';
    };
    document.getElementById('map-zoom-in').onclick = () => map.zoomIn();
    document.getElementById('map-zoom-out').onclick = () => map.zoomOut();
    const fitAll = () => {
      const pts = grids.flatMap(g => geomPoints(g.geom).map(toG));
      if (pts.length) map.fitBounds(pts, padCfg());
    };
    fitAll();
    document.getElementById('map-reset').onclick = fitAll;
    document.getElementById('map-refresh').onclick = () => { map.remove(); V.map.render(document.getElementById('view')); };

    this.updateStats();
    setTimeout(() => map.invalidateSize(), 120);
  },

  updateStats() {
    const d = this.data;
    document.getElementById('mp-stats').innerHTML = `
      <div class="mp-sec-title">当前数据</div>
      <div class="mp-stat"><span>社区网格</span><b>${d.grids.length} 个</b></div>
      <div class="mp-stat"><span>服务站点</span><b>${d.sites.length} 个</b></div>
      <div class="mp-stat"><span>需求点位</span><b>${d.demands.length} 个</b></div>
      <div class="mp-stat"><span>登记志愿者</span><b>${d.volunteers.length} 人</b></div>`;
    document.getElementById('mp-count').textContent = `${d.grids.length} 网格`;
  },

  filterCommunity(cid) {
    const map = STATE.map;
    const keep = (arr, key = 'community_id') => !cid || String(arr[key]) === String(cid);
    Object.values(STATE.mapLayers).forEach(l => l.clearLayers());
    const grids = this.data.grids.filter(g => keep(g));
    const sites = this.data.sites.filter(s => keep(s));
    const demands = this.data.demands.filter(d => keep(d));
    const vols = this.data.volunteers.filter(v => keep(v));
    // 重新绘制（复用 init 中的绘制逻辑过于冗长，这里直接重建图层内容）
    grids.forEach(g => {
      const color = COMMUNITY_COLORS[g.community_id] || '#2f6fed';
      L.polygon(geomRings(g.geom).map(r => r.map(toG)), {
        color, weight: 1.6, fillColor: color, fillOpacity: .14, opacity: .8,
      }).addTo(STATE.mapLayers.grid).bindTooltip(g.name, { className: 'grid-tip', sticky: true });
    });
    sites.forEach(s => L.circleMarker(toG([s.lat, s.lon]), { radius: 6, color: '#fff', weight: 2, fillColor: '#0f766e', fillOpacity: 1 })
      .addTo(STATE.mapLayers.site).bindTooltip(s.name, { className: 'grid-tip' }));
    demands.forEach(d => L.circleMarker(toG([d.lat, d.lon]), {
      radius: d.urgency === '紧急' ? 5 : 4, color: '#fff', weight: 1.2,
      fillColor: URGENCY_COLOR[d.urgency] || '#8b96ac', fillOpacity: .9,
    }).addTo(STATE.mapLayers.demand).bindTooltip(d.code, { className: 'grid-tip' }));
    vols.forEach(v => L.circleMarker(toG([v.home_lat, v.home_lon]), {
      radius: 4, color: '#fff', weight: 1.2, fillColor: VOL_COLOR[v.status] || '#9aa6bd', fillOpacity: .95,
    }).addTo(STATE.mapLayers.vol).bindTooltip(v.name, { className: 'grid-tip' }));
    if (grids.length) map.fitBounds(grids.flatMap(g => geomPoints(g.geom).map(toG)), padCfg());
  },

  closeNearby() {
    document.getElementById('nearby-panel').classList.remove('show');
    if (window.innerWidth <= 640) {
      const mp = document.querySelector('.map-panel');
      if (mp) mp.classList.remove('collapsed');
    }
  },

  async nearby(lat, lon) {
    this.lastPoint = { lat, lon };
    const panel = document.getElementById('nearby-panel');
    panel.classList.add('show');
    // 小屏上结果面板与筛选面板都贴底，打开结果时收起筛选，避免互相遮挡
    if (window.innerWidth <= 640) {
      const mp = document.querySelector('.map-panel');
      if (mp) mp.classList.add('collapsed');
    }
    document.getElementById('np-title').textContent = '周边检索中…';
    document.getElementById('np-body').innerHTML = `<div class="empty" style="padding:20px 0">正在计算距离…</div>`;
    this.buffer.setLatLng(toG([lat, lon])).setRadius(this.radius).setStyle({ opacity: .9, fillOpacity: .07 });
    this.centerMarker.setLatLng(toG([lat, lon])).setStyle({ opacity: 1, fillOpacity: 1 });
    this.links.clearLayers();

    try {
      const r = await API.get('/api/spatial/nearby', { lat, lon, radius: this.radius });
      document.getElementById('np-title').textContent = `${this.radius} 米内可用志愿者`;
      if (!r.count) {
        document.getElementById('np-body').innerHTML = `<div class="empty" style="padding:22px 0">该范围内暂无可用志愿者，可扩大检索半径</div>`;
        return;
      }
      document.getElementById('np-body').innerHTML = `
        <div class="tiny muted" style="padding:2px 3px 7px">
          ${r.grid ? '所在网格：<b style="color:#16213a">' + r.grid.name + '</b>' : '位于已登记网格之外'} ·
          命中 <b style="color:#16213a">${r.count}</b> 人
        </div>
        ${r.items.slice(0, 12).map(v => `
          <div class="np-item">
            <span style="width:7px;height:7px;border-radius:50%;background:${VOL_COLOR[v.status]};flex:0 0 7px"></span>
            <div><div class="np-n">${v.name}</div>
              <div class="tiny muted">${v.skills || '未登记技能'} · 负荷 ${v.load}</div></div>
            <div class="np-d">${v.distance_m} m</div>
          </div>`).join('')}`;
      r.items.slice(0, 8).forEach(v => {
        L.polyline([toG([lat, lon]), toG([v.home_lat, v.home_lon])], {
          color: '#2f6fed', weight: 1, opacity: .35, dashArray: '3 4',
        }).addTo(this.links);
      });
    } catch (e) {
      document.getElementById('np-body').innerHTML = `<div class="empty" style="color:#b93030">${e.message}</div>`;
    }
  },

  gridDetail(g) {
    UI.drawer(g.name, `
      <div class="detail-hero">
        <div class="avatar" style="background:#eef4ff;color:#1d55c4">${g.code.slice(-2)}</div>
        <div class="dh-main"><strong>${g.name}</strong><span>${g.community_name} · ${g.code}</span></div>
      </div>
      <div class="metric-row">
        <div class="metric"><b>${g.active}</b><span>在岗志愿者</span></div>
        <div class="metric"><b>${g.demands}</b><span>需求点位</span></div>
        <div class="metric"><b>${g.orders}</b><span>累计工单</span></div>
      </div>
      <div class="sec-title">空间信息</div>
      <dl class="kv">
        <dt>网格面积</dt><dd>${(g.area_m2 / 10000).toFixed(2)} 公顷</dd>
        <dt>中心坐标</dt><dd>${g.center_lat.toFixed(5)}, ${g.center_lon.toFixed(5)}</dd>
        <dt>外包框</dt><dd>${g.bbox.map(x => x.toFixed(5)).join(', ')}</dd>
        <dt>几何类型</dt><dd>Polygon（WGS84）</dd>
      </dl>
      <div class="sec-title">现场照片</div>
      <div class="form-hint">已归档网格边界核定图 1 张（attachment 表关联）</div>`);
  },
};

/* ============================== 志愿者管理 ============================== */
V.volunteers = {
  page: 1,

  async render(el) {
    el.classList.remove('map-mode');
    const f = STATE.filters.volunteers;
    el.innerHTML = `
      <div class="card">
        <div class="card-head" style="padding-bottom:12px">
          <div><h3>志愿者花名册</h3><div class="sub">按社区、网格、技能与状态多维检索</div></div>
          <div class="flex gap6">
            <a class="btn" href="${API.exportUrl('volunteers')}">导出花名册</a>
            <button class="btn primary" id="btn-add">+ 新增志愿者</button>
          </div>
        </div>
        <div class="card-body" style="padding-top:0">
          <div class="toolbar">
            <div class="field">${UI.icon('search')}<input id="f-q" placeholder="姓名 / 电话 / 编号 / 住址" value="${f.q || ''}"></div>
            <div class="field"><select id="f-comm"><option value="">全部社区</option></select></div>
            <div class="field"><select id="f-grid"><option value="">全部网格</option></select></div>
            <div class="field"><select id="f-status">
              <option value="">全部状态</option><option>在岗</option><option>休息</option><option>停用</option></select></div>
            <div class="field"><select id="f-skill"><option value="">全部技能</option></select></div>
            <div class="grow"></div>
            <button class="btn" id="btn-reset">重置</button>
          </div>
          <div id="vol-table"></div>
        </div>
      </div>`;

    const commSel = document.getElementById('f-comm');
    API.meta.communities.forEach(c => {
      if (API.role === 'community' && String(c.id) !== String(API.community)) return;
      commSel.insertAdjacentHTML('beforeend', `<option value="${c.id}">${c.name}</option>`);
    });
    API.meta.skills.forEach(s => document.getElementById('f-skill')
      .insertAdjacentHTML('beforeend', `<option>${s}</option>`));

    const reloadGrids = async () => {
      const cid = commSel.value;
      const gs = await API.get('/api/grids', cid ? { community: cid } : {});
      document.getElementById('f-grid').innerHTML = `<option value="">全部网格</option>` +
        gs.map(g => `<option value="${g.id}">${g.name}</option>`).join('');
    };

    commSel.onchange = async () => { f.community = commSel.value; delete f.grid; await reloadGrids(); this.page = 1; this.load(); };
    document.getElementById('f-grid').onchange = e => { f.grid = e.target.value; this.page = 1; this.load(); };
    document.getElementById('f-status').onchange = e => { f.status = e.target.value; this.page = 1; this.load(); };
    document.getElementById('f-skill').onchange = e => { f.skill = e.target.value; this.page = 1; this.load(); };
    let timer;
    document.getElementById('f-q').oninput = e => {
      clearTimeout(timer);
      timer = setTimeout(() => { f.q = e.target.value; this.page = 1; this.load(); }, 280);
    };
    document.getElementById('btn-reset').onclick = () => {
      STATE.filters.volunteers = {};
      this.page = 1;
      this.render(el);
    };
    document.getElementById('btn-add').onclick = () => this.form();

    if (f.community) commSel.value = f.community;
    await reloadGrids();
    if (f.grid) document.getElementById('f-grid').value = f.grid;
    if (f.status) document.getElementById('f-status').value = f.status;
    if (f.skill) document.getElementById('f-skill').value = f.skill;
    this.load();
  },

  async load() {
    const box = document.getElementById('vol-table');
    if (!box) return;
    UI.loading(box);
    const f = STATE.filters.volunteers;
    try {
      const d = await API.get('/api/volunteers', { ...f, page: this.page, size: 14 });
      if (!d.total) { box.innerHTML = `<div class="empty">没有符合条件的志愿者</div>`; return; }
      box.innerHTML = `
        <div class="table-wrap">
          <table class="tbl">
            <thead><tr>
              <th>志愿者</th><th>所属网格</th><th>技能证书</th><th>服务岗位</th>
              <th>状态</th><th class="right">服务时长</th><th class="right">进行中</th><th></th>
            </tr></thead>
            <tbody>
            ${d.items.map(v => `<tr class="clickable" data-id="${v.id}">
              <td><div class="name">${UI.esc(v.name)}</div><div class="tiny muted mono">${v.code} · ${UI.esc(v.phone)}</div></td>
              <td><div>${UI.esc(v.grid_name)}</div><div class="tiny muted">${UI.esc(v.community_name)}</div></td>
              <td class="tiny">${(v.skills || '—').split('、').map(s => `<span class="tag">${UI.esc(s)}</span>`).join('')}</td>
              <td class="tiny">${UI.esc(v.posts || '未分配')}</td>
              <td>${UI.volBadge(v.status)}
                ${v.next_expire && (new Date(v.next_expire) - Date.now()) < 90 * 864e5
                  ? '<div class="badge b-urgent" style="margin-top:3px;font-size:10px">证书将到期</div>' : ''}</td>
              <td class="num">${(v.service_hours || 0).toFixed(1)} h</td>
              <td class="num">${v.load || 0}</td>
              <td class="right"><button class="btn sm" data-detail="${v.id}">详情</button></td>
            </tr>`).join('')}
            </tbody>
          </table>
        </div>
        ${UI.pager(d)}`;
      box.querySelectorAll('tr[data-id]').forEach(tr => tr.onclick = e => {
        if (e.target.closest('button')) return;
        this.detail(tr.dataset.id);
      });
      box.querySelectorAll('button[data-detail]').forEach(b => b.onclick = e => {
        e.stopPropagation(); this.detail(b.dataset.detail);
      });
      UI.bindPager(box, d, p => { this.page = p; this.load(); });
    } catch (e) { UI.error(box, e); }
  },

  async detail(id) {
    try {
      const v = await API.get(`/api/volunteers/${id}`);
      const age = v.birth_year ? new Date().getFullYear() - v.birth_year : '—';
      UI.drawer('志愿者档案', `
        <div class="detail-hero">
          <div class="avatar">${UI.esc(v.name.slice(-2))}</div>
          <div class="dh-main"><strong>${UI.esc(v.name)}</strong>
            <span>${v.code} · ${v.gender} · ${age} 岁 · ${UI.esc(v.community_name)}</span></div>
          ${UI.volBadge(v.status)}
        </div>
        <div class="metric-row">
          <div class="metric"><b>${(v.service_hours || 0).toFixed(1)}</b><span>累计服务(小时)</span></div>
          <div class="metric"><b>${v.stats.times}</b><span>完成工单</span></div>
          <div class="metric"><b>${v.stats.rating ? v.stats.rating.toFixed(1) : '—'}</b><span>平均评分</span></div>
        </div>
        <div class="sec-title">基本信息</div>
        <dl class="kv">
          <dt>联系电话</dt><dd>${UI.esc(v.phone)}</dd>
          <dt>紧急联系人</dt><dd>${UI.esc(v.emergency_contact || '—')} ${UI.esc(v.emergency_phone || '')}</dd>
          <dt>所属网格</dt><dd>${UI.esc(v.grid_name)}</dd>
          <dt>住址</dt><dd>${UI.esc(v.address || '—')}</dd>
          <dt>加入日期</dt><dd>${v.join_date || '—'}</dd>
          <dt>坐标</dt><dd>${v.home_lat.toFixed(5)}, ${v.home_lon.toFixed(5)}</dd>
        </dl>
        <div class="sec-title">技能证书</div>
        ${v.certs.length ? v.certs.map(c => `
          <div style="display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid #f1f4fa">
            <span class="tag" style="margin:0">${UI.esc(c.skill_type)}</span>
            <span class="tiny muted">${c.level} · ${c.cert_no}</span>
            <span class="tiny muted" style="margin-left:auto">${c.expire_date} 到期</span>
          </div>`).join('') : '<div class="form-hint">暂未登记技能证书</div>'}
        <div class="sec-title">服务岗位</div>
        ${v.posts.length ? v.posts.map(p => `<span class="tag">${UI.esc(p.name)}</span>`).join('') : '<div class="form-hint">暂未分配岗位</div>'}
        <div class="sec-title">最近工单</div>
        ${v.orders.length ? v.orders.map(o => `
          <div style="display:flex;align-items:center;gap:8px;padding:7px 0;border-bottom:1px solid #f4f6fb">
            <div style="flex:1"><div style="font-size:12.5px">${UI.esc(o.title)}</div>
              <div class="tiny muted mono">${o.code} · ${UI.full(o.created_at)}</div></div>
            ${UI.statusBadge(o.status)}
          </div>`).join('') : '<div class="form-hint">暂无派单记录</div>'}
        <div class="divider"></div>
        <div class="flex gap6">
          <button class="btn" onclick="V.volunteers.form(${v.id})">编辑资料</button>
          <button class="btn danger" onclick="V.volunteers.archive(${v.id}, '${UI.esc(v.name)}')">退出归档</button>
        </div>`);
    } catch (e) { UI.toast(e.message, 'err'); }
  },

  async form(id) {
    const [meta, grids] = await Promise.all([Promise.resolve(API.meta), API.get('/api/grids')]);
    let v = { skills: [], posts: [] };
    if (id) v = await API.get(`/api/volunteers/${id}`);
    const body = `
      <div class="form-grid">
        <div class="form-item"><label>姓名 <span class="req">*</span></label><input id="nm" value="${UI.esc(v.name || '')}"></div>
        <div class="form-item"><label>性别</label><select id="gd">
          <option ${v.gender === '男' ? 'selected' : ''}>男</option><option ${v.gender === '女' ? 'selected' : ''}>女</option></select></div>
        <div class="form-item"><label>出生年份</label><input id="by" type="number" value="${v.birth_year || ''}" placeholder="如 1985"></div>
        <div class="form-item"><label>联系电话</label><input id="ph" value="${UI.esc(v.phone || '')}"></div>
        <div class="form-item"><label>所属社区 <span class="req">*</span></label><select id="cm">
          ${meta.communities.map(c => `<option value="${c.id}" ${String(v.community_id) === String(c.id) ? 'selected' : ''}>${c.name}</option>`).join('')}</select></div>
        <div class="form-item"><label>所属网格 <span class="req">*</span></label><select id="gr">
          ${grids.map(g => `<option value="${g.id}" data-c="${g.community_id}" ${String(v.grid_id) === String(g.id) ? 'selected' : ''}>${g.name}</option>`).join('')}</select></div>
        <div class="form-item"><label>紧急联系人</label><input id="ec" value="${UI.esc(v.emergency_contact || '')}"></div>
        <div class="form-item"><label>紧急联系电话</label><input id="ep" value="${UI.esc(v.emergency_phone || '')}"></div>
        <div class="form-item full"><label>住址</label><input id="ad" value="${UI.esc(v.address || '')}"></div>
        ${id ? `<div class="form-item"><label>状态</label><select id="st">
          <option ${v.status === '在岗' ? 'selected' : ''}>在岗</option>
          <option ${v.status === '休息' ? 'selected' : ''}>休息</option>
          <option ${v.status === '停用' ? 'selected' : ''}>停用</option></select></div>` : `
        <div class="form-item"><label>技能证书</label><select id="sk" multiple size="3" style="height:auto">
          ${meta.skills.map(s => `<option ${v.skills?.includes(s) ? 'selected' : ''}>${s}</option>`).join('')}</select>
          <span class="form-hint">按住 Ctrl 可多选</span></div>`}
        <div class="form-item full"><label>备注</label><textarea id="rm">${UI.esc(v.remark || '')}</textarea></div>
      </div>`;

    UI.modal({
      title: id ? '编辑志愿者资料' : '新增志愿者',
      body,
      okText: id ? '保存修改' : '登记入册',
      onOk: async () => {
        const payload = {
          name: document.getElementById('nm').value.trim(),
          gender: document.getElementById('gd').value,
          birth_year: Number(document.getElementById('by').value) || null,
          phone: document.getElementById('ph').value.trim(),
          community_id: Number(document.getElementById('cm').value),
          grid_id: Number(document.getElementById('gr').value),
          emergency_contact: document.getElementById('ec').value.trim(),
          emergency_phone: document.getElementById('ep').value.trim(),
          address: document.getElementById('ad').value.trim(),
          remark: document.getElementById('rm').value.trim(),
        };
        if (!payload.name) { UI.toast('请填写姓名', 'err'); return false; }
        if (id) {
          payload.status = document.getElementById('st').value;
          await API.put(`/api/volunteers/${id}`, payload);
          UI.toast('资料已更新', 'ok');
        } else {
          payload.skills = [...document.getElementById('sk').selectedOptions].map(o => o.value);
          const r = await API.post('/api/volunteers', payload);
          UI.toast(`已登记入册（编号 #${r.id}），列表已刷新到最新`, 'ok');
          STATE.filters.volunteers = {};
          this.page = 1;
        }
        UI.closeDrawer();
        V.volunteers.load();
      },
    });
    const cm = document.getElementById('cm'), gr = document.getElementById('gr');
    cm.onchange = () => {
      [...gr.options].forEach(o => { o.hidden = cm.value && o.dataset.c !== cm.value; });
      const first = [...gr.options].find(o => !o.hidden);
      if (first) gr.value = first.value;
    };
    cm.onchange();
  },

  archive(id, name) {
    UI.modal({
      title: '退出归档确认',
      body: `<p style="margin:0;font-size:13px;line-height:1.8">
        将 <b>${UI.esc(name)}</b> 标记为「停用」并转入归档。<br>
        <span class="muted">历史工单、服务记录与轨迹将完整保留，不受影响。</span></p>`,
      okText: '确认归档', danger: true,
      onOk: async () => {
        await API.post(`/api/volunteers/${id}/archive`, {});
        UI.toast('已转入停用归档', 'ok');
        UI.closeDrawer();
        V.volunteers.load();
      },
    });
  },
};

/* ============================== 服务工单 ============================== */
V.orders = {
  async render(el) {
    el.classList.remove('map-mode');
    const f = STATE.filters.orders;
    el.innerHTML = `
      <div class="toolbar">
        <div class="field">${UI.icon('search')}<input id="o-q" placeholder="搜索事项 / 编号 / 志愿者" value="${f.q || ''}"></div>
        <div class="field"><select id="o-type"><option value="">全部类型</option></select></div>
        <div class="field"><select id="o-prio">
          <option value="">全部优先级</option><option>紧急</option><option>普通</option><option>低</option></select></div>
        <div class="grow"></div>
        <a class="btn" href="${API.exportUrl('orders')}">导出台账</a>
        <button class="btn primary" id="o-new">+ 新建工单</button>
      </div>
      <div class="kanban" id="kanban">
        <div class="empty" style="grid-column:1/-1;padding:50px 0">加载工单…</div>
      </div>`;

    const ts = document.getElementById('o-type');
    API.meta.order_types.forEach(t => ts.insertAdjacentHTML('beforeend', `<option>${t}</option>`));
    ts.value = f.type || '';
    document.getElementById('o-prio').value = f.priority || '';
    ts.onchange = e => { f.type = e.target.value; this.load(); };
    document.getElementById('o-prio').onchange = e => { f.priority = e.target.value; this.load(); };
    let tm;
    document.getElementById('o-q').oninput = e => {
      clearTimeout(tm); tm = setTimeout(() => { f.q = e.target.value; this.load(); }, 280);
    };
    document.getElementById('o-new').onclick = () => this.form();
    this.load();
  },

  async load() {
    const box = document.getElementById('kanban');
    if (!box) return;
    const f = STATE.filters.orders;
    try {
      const d = await API.get('/api/orders', { ...f, size: 200 });
      const cols = [
        { key: '待分配', cls: 'b-pending' },
        { key: '进行中', cls: 'b-doing' },
        { key: '已完成', cls: 'b-done' },
        { key: '已取消', cls: 'b-cancel' },
      ];
      box.innerHTML = cols.map(c => {
        const list = d.items.filter(o => o.status === c.key);
        return `<div class="kb-col">
          <div class="kb-head"><h4>${c.key}</h4><span class="kb-count">${list.length}</span></div>
          ${list.slice(0, 14).map(o => `
            <div class="kb-card" data-id="${o.id}">
              <div class="kc-title">${UI.esc(o.title)}</div>
              <div class="kc-meta">
                <span class="code">${o.code}</span>
                ${o.priority === '紧急' ? UI.prioBadge('紧急') : ''}
                ${isOverdue(o) ? '<span class="badge b-urgent" style="padding:0 5px;font-size:10px">超时</span>' : ''}
              </div>
              <div class="kc-meta" style="margin-top:5px">
                <span>${UI.esc(o.grid_name.replace('社区', '·'))}</span>
                <span style="margin-left:auto">${o.volunteer_name ? UI.esc(o.volunteer_name) : '待指派'}</span>
              </div>
              <div class="kc-meta" style="margin-top:3px">
                <span class="tiny">${UI.rel(o.created_at)}</span>
                ${o.duration_min ? `<span class="tiny" style="margin-left:auto">${o.duration_min} 分钟</span>` : ''}
              </div>
            </div>`).join('') || `<div class="tiny muted" style="padding:14px 4px">暂无工单</div>`}
        </div>`;
      }).join('');
      box.querySelectorAll('.kb-card').forEach(c => c.onclick = () => this.detail(c.dataset.id));
    } catch (e) { UI.error(box, e); }
  },

  async detail(id) {
    try {
      const o = await API.get(`/api/orders/${id}`);
      const tl = [
        { t: o.created_at, label: '工单创建', done: true },
        { t: o.assigned_at, label: '派单 / 接单', done: !!o.assigned_at },
        { t: o.started_at, label: '开始服务', done: !!o.started_at },
        { t: o.finished_at, label: '服务完成', done: !!o.finished_at },
      ];
      const canAssign = ['待分配', '进行中'].includes(o.status);
      UI.drawer('工单详情', `
        <div class="detail-hero">
          <div class="accent" style="width:44px;height:44px;border-radius:12px;background:#eef4ff;color:#1d55c4;display:grid;place-items:center;font-size:13px;font-weight:600;flex:0 0 44px">
            ${o.type.slice(0, 2)}</div>
          <div class="dh-main"><strong>${UI.esc(o.title)}</strong>
            <span class="mono">${o.code}</span></div>
          ${UI.statusBadge(o.status)}
        </div>
        <div class="metric-row">
          <div class="metric"><b>${o.duration_min || '—'}</b><span>服务时长(分钟)</span></div>
          <div class="metric"><b>${o.rating || '—'}</b><span>对象评分</span></div>
          <div class="metric"><b>${o.demand && o.demand.urgency ? o.demand.urgency : '普通'}</b><span>紧急程度</span></div>
        </div>
        <div class="sec-title">工单信息</div>
        <dl class="kv">
          <dt>服务类型</dt><dd>${UI.esc(o.type)}</dd>
          <dt>所属网格</dt><dd>${UI.esc(o.grid_name)} · ${UI.esc(o.community_name)}</dd>
          <dt>服务对象</dt><dd>${o.demand ? UI.esc(o.demand.contact) + ' ' + UI.esc(o.demand.phone) : '—'}</dd>
          <dt>服务地址</dt><dd>${o.demand ? UI.esc(o.demand.address) : '—'}</dd>
          <dt>执行志愿者</dt><dd>${o.volunteer_name ? UI.esc(o.volunteer_name) + ' · ' + UI.esc(o.volunteer_phone || '') : '<span class="muted">尚未指派</span>'}</dd>
          <dt>服务说明</dt><dd>${UI.esc(o.description || '—')}</dd>
        </dl>
        <div class="sec-title">流转记录</div>
        <div class="timeline">
          ${tl.map(x => `<div class="tl-item ${x.done ? 'done' : ''}">
            <div>${x.label}</div><div class="tl-t">${x.t ? UI.full(x.t) : '待处理'}</div></div>`).join('')}
        </div>
        ${o.track && o.track.length ? `<div class="sec-title">服务轨迹</div>
          <div class="form-hint">已记录 ${o.track.length} 个定位点，可在「时空回放」中查看动态过程。</div>` : ''}
        <div class="divider"></div>
        <div class="flex gap6" style="flex-wrap:wrap">
          ${canAssign ? `<button class="btn primary" onclick="V.orders.recommend(${o.id})">智能派单</button>` : ''}
          ${o.status === '进行中' ? `<button class="btn" onclick="V.orders.finish(${o.id})">完成服务</button>` : ''}
          ${['待分配', '进行中'].includes(o.status) ? `<button class="btn danger" onclick="V.orders.cancel(${o.id})">取消工单</button>` : ''}
        </div>`);
    } catch (e) { UI.toast(e.message, 'err'); }
  },

  async recommend(id) {
    const body = document.getElementById('drawer-body');
    body.innerHTML = `<div class="empty">正在按距离、技能与负荷评分…</div>`;
    try {
      const r = await API.get(`/api/orders/${id}/recommend`);
      document.getElementById('drawer-title').textContent = '智能派单推荐';
      body.innerHTML = `
        <div class="tiny muted" style="margin-bottom:10px">
          工单「${UI.esc(r.order.title)}」· 服务点在 ${r.demand.address || '需求点位'}。
          评分综合考虑距离（PostGIS 实测）、技能证书、在岗状态与当前负荷。
        </div>
        ${r.candidates.map((c, i) => `
          <div class="rec-card ${i === 0 ? 'top' : ''}">
            <div class="rec-head">
              <span class="rec-rank">${i + 1}</span>
              <span class="rec-name">${UI.esc(c.name)}</span>
              ${UI.volBadge(c.status)}
              <span class="rec-score">${c.score} 分</span>
            </div>
            <div class="rec-meta">
              <span>${c.distance_m} 米</span><span>步行约 ${c.eta_min} 分钟</span>
              <span>负荷 ${c.load}</span><span>评分 ${c.rating || '—'}</span>
            </div>
            <div class="rec-reasons">${c.reasons.map(x => `<span>${UI.esc(x)}</span>`).join('')}</div>
            <div class="rec-actions">
              <button class="btn primary sm" onclick="V.orders.assign(${id}, ${c.id})">派遣该志愿者</button>
              <span class="tiny muted" style="align-self:center">${UI.esc(c.phone)}</span>
            </div>
          </div>`).join('')}
        <button class="btn ghost sm" onclick="V.orders.detail(${id})">← 返回工单详情</button>`;
    } catch (e) {
      body.innerHTML = `<div class="empty" style="color:#b93030">${e.message}</div>`;
    }
  },

  async assign(oid, vid) {
    try {
      await API.post(`/api/orders/${oid}/assign`, { volunteer_id: vid });
      UI.toast('派单成功，工单进入进行中', 'ok');
      this.load();
      this.detail(oid);
    } catch (e) { UI.toast(e.message, 'err'); }
  },

  finish(id) {
    UI.modal({
      title: '完成服务',
      body: `<div class="form-grid">
        <div class="form-item"><label>服务时长（分钟）</label>
          <input id="dur" type="number" value="60" min="5"></div>
        <div class="form-item"><label>对象评分</label>
          <select id="rate"><option value="5">5 分 · 非常满意</option><option value="4">4 分 · 满意</option>
          <option value="3">3 分 · 一般</option></select></div>
        <div class="form-item full"><label>服务说明</label>
          <textarea id="cont">服务已完成，对象反馈良好。</textarea></div>
      </div>`,
      okText: '确认完成',
      onOk: async () => {
        await API.post(`/api/orders/${id}/status`, {
          status: '已完成',
          duration_min: Number(document.getElementById('dur').value),
          rating: Number(document.getElementById('rate').value),
          content: document.getElementById('cont').value,
        });
        UI.toast('工单已完成，服务记录与时长已归档', 'ok');
        UI.closeDrawer();
        this.load();
      },
    });
  },

  cancel(id) {
    UI.modal({
      title: '取消工单',
      body: `<p style="margin:0;font-size:13px">确定取消该工单？取消后不可再流转。</p>`,
      okText: '确认取消', danger: true,
      onOk: async () => {
        await API.post(`/api/orders/${id}/status`, { status: '已取消' });
        UI.toast('工单已取消', 'ok');
        UI.closeDrawer();
        this.load();
      },
    });
  },

  async form() {
    const [demands, grids] = await Promise.all([API.get('/api/demands'), API.get('/api/grids')]);
    const dm = demands.filter(d => d.status === '有效');
    UI.modal({
      title: '新建服务工单',
      body: `<div class="form-grid">
        <div class="form-item full"><label>需求点位 <span class="req">*</span></label>
          <select id="fd">${dm.map(d => `<option value="${d.id}">${d.code} · ${UI.esc(d.title)} · ${UI.esc(d.grid_name)}</option>`).join('')}</select></div>
        <div class="form-item"><label>事项名称</label><input id="ft" placeholder="默认沿用点位标题"></div>
        <div class="form-item"><label>优先级</label><select id="fp">
          <option>普通</option><option>紧急</option><option>低</option></select></div>
        <div class="form-item full"><label>补充说明</label><textarea id="fm"></textarea></div>
      </div>`,
      okText: '创建工单',
      onOk: async () => {
        await API.post('/api/orders', {
          demand_id: Number(document.getElementById('fd').value),
          title: document.getElementById('ft').value.trim(),
          priority: document.getElementById('fp').value,
          description: document.getElementById('fm').value.trim(),
        });
        UI.toast('工单已创建，等待派单', 'ok');
        this.load();
      },
    });
  },
};

/* ============================== 时空回放 ============================== */
function parseTs(str) {
  const m = String(str || '').match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return NaN;
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)).getTime();
}

V.replay = {
  async render(el) {
    el.classList.add('replay-mode');
    el.innerHTML = `
      <div class="replay-shell">
        <div id="replay-map"></div>
        <div class="replay-bar">
          <div class="rb-top">
            <button class="rb-play" id="rb-play">${UI.icon('replay')}</button>
            <div><div class="rb-time" id="rb-time">--:--</div><div class="rb-date" id="rb-date">--</div></div>
            <div class="rb-range"><input type="range" id="rb-slider" min="0" max="1000" value="0"></div>
            <div class="rb-speed" id="rb-speed">
              <button data-s="1" class="active">1×</button>
              <button data-s="2">2×</button>
              <button data-s="4">4×</button>
            </div>
            <div class="flex gap6">
              <div class="field" style="height:30px"><select id="rb-day" style="height:28px;font-size:12px"></select></div>
            </div>
            <div class="tiny muted" id="rb-stat"></div>
          </div>
          <div class="rb-tracks" id="rb-tracks"></div>
        </div>
      </div>`;
    this.init(el);
  },

  async init(el) {
    const d = await API.get('/api/replay');
    this.data = d;
    const map = L.map('replay-map', { attributionControl: false }).setView(toG([34.75, 113.62]), 10);
    this.map = map;
    L.tileLayer(AMAP_ROAD, { subdomains: '1234', maxZoom: 18 }).addTo(map);
    this.trackLayer = L.layerGroup().addTo(map);

    const days = d.days.length ? d.days : [d.date];
    const sel = document.getElementById('rb-day');
    sel.innerHTML = days.map(x => `<option ${x === d.date ? 'selected' : ''}>${x}</option>`).join('');
    sel.onchange = () => this.load(sel.value);
    document.getElementById('rb-time').textContent = d.date;
    document.getElementById('rb-date').textContent = d.date;

    this.renderTracks(d);
    this.buildTimeline(d);
    this.progress = 1;
    this.draw();
    const allPts = d.tracks.flatMap(t => t.points.map(p => toG([p.lat, p.lon])));
    if (allPts.length) map.fitBounds(allPts, { padding: [90, 90], maxZoom: 16 });
    setTimeout(() => map.invalidateSize(), 120);

    document.getElementById('rb-play').onclick = () => this.toggle();
    document.getElementById('rb-slider').oninput = e => {
      this.stop();
      this.progress = Number(e.target.value) / 1000;
      this.draw();
    };
    el.querySelectorAll('#rb-speed button').forEach(b => b.onclick = () => {
      el.querySelectorAll('#rb-speed button').forEach(x => x.classList.remove('active'));
      b.classList.add('active');
      this.speed = Number(b.dataset.s);
    });
    this.speed = 1;
    this.progress = 0;
  },

  async load(date) {
    const d = await API.get('/api/replay', { date });
    this.data = d;
    document.getElementById('rb-date').textContent = date;
    document.getElementById('rb-slider').value = 1000;
    this.renderTracks(d);
    this.buildTimeline(d);
    this.progress = 1;
    this.draw();
    const allPts = d.tracks.flatMap(t => t.points.map(p => toG([p.lat, p.lon])));
    if (allPts.length) this.map.fitBounds(allPts, { padding: [90, 90], maxZoom: 16 });
  },

  renderTracks(d) {
    const box = document.getElementById('rb-tracks');
    if (!d.tracks.length) {
      box.innerHTML = `<span class="tiny muted">该日没有轨迹记录，可切换其他日期</span>`;
      document.getElementById('rb-stat').textContent = '';
      return;
    }
    box.innerHTML = d.tracks.map((t, i) => `
      <div class="rb-track ${i === 0 ? 'active' : ''}" data-i="${i}">
        <span style="width:6px;height:6px;border-radius:50%;background:#2f6fed"></span>
        ${UI.esc(t.name)} · ${UI.esc(t.title || '服务轨迹')}
        <span class="s">${t.distance_m} m</span>
      </div>`).join('');
    document.getElementById('rb-stat').textContent =
      `${d.tracks.length} 条轨迹 · 合计 ${(d.tracks.reduce((a, b) => a + b.distance_m, 0) / 1000).toFixed(1)} 公里`;
    box.querySelectorAll('.rb-track').forEach(c => c.onclick = () => {
      box.querySelectorAll('.rb-track').forEach(x => x.classList.remove('active'));
      c.classList.add('active');
      this.focus = Number(c.dataset.i);
      this.draw();
    });
    this.focus = 0;
  },

  buildTimeline(d) {
    const pts = d.tracks.flatMap(t => t.points.map(p => parseTs(p.t))).filter(Number.isFinite);
    if (!pts.length) { this.t0 = this.t1 = Date.now(); return; }
    this.t0 = Math.min(...pts);
    this.t1 = Math.max(...pts);
    this.lines = {};
    d.tracks.forEach((t, i) => {
      t._t = t.points.map(p => parseTs(p.t));
      t._t = t._t.map((v, i2) => (Number.isFinite(v) ? v : (i2 ? t._t[i2 - 1] : this.t0)));
      t._halo = L.polyline([], { color: '#ffffff', weight: 7, opacity: .9, lineCap: 'round' }).addTo(this.trackLayer);
      t._line = L.polyline([], { color: i === this.focus ? '#2f6fed' : '#5b8fe8', weight: 3.4, opacity: .95, lineCap: 'round' }).addTo(this.trackLayer);
      t._halo.bringToBack();
      t._marker = L.circleMarker(toG([34.75, 113.62]), {
        radius: 6, color: '#fff', weight: 2, fillColor: '#2f6fed', fillOpacity: 1,
      }).addTo(this.trackLayer);
      t._marker.bindTooltip(t.name, { className: 'grid-tip' });
    });
    this.draw();
  },

  draw() {
    if (!this.data || !this.data.tracks.length) return;
    const cur = this.t0 + (this.t1 - this.t0) * this.progress;
    const cd = new Date(cur);
    document.getElementById('rb-time').textContent = Number.isFinite(cur)
      ? `${String(cd.getHours()).padStart(2, '0')}:${String(cd.getMinutes()).padStart(2, '0')}`
      : '--:--';
    this.data.tracks.forEach((t, i) => {
      const idx = t._t.filter(x => x <= cur).length;
      const walked = t.points.slice(0, idx).map(p => toG([p.lat, p.lon]));
      const active = i === this.focus;
      if (idx > 0) {
        const p = t.points[idx - 1];
        let pos = [p.lat, p.lon];
        if (idx < t.points.length) {
          const a = p, b = t.points[idx];
          const f = (cur - t._t[idx - 1]) / Math.max(1, t._t[idx] - t._t[idx - 1]);
          pos = [a.lat + (b.lat - a.lat) * f, a.lon + (b.lon - a.lon) * f];
        }
        const gpos = toG(pos);
        if (walked.length > 1) walked[walked.length - 1] = gpos;
        else walked.push(gpos);
        t._line.setLatLngs(walked);
        t._halo.setLatLngs(walked);
        t._line.setStyle({ color: active ? '#2f6fed' : '#5b8fe8', weight: active ? 3.8 : 2.8, opacity: active ? 1 : .8 });
        t._halo.setStyle({ opacity: active ? .95 : .7, weight: active ? 8 : 6 });
        t._marker.setLatLng(toG(pos)).setStyle({ opacity: 1, fillOpacity: 1, fillColor: active ? '#2f6fed' : '#7ba7ee' });
      } else {
        t._line.setLatLngs([]);
        t._halo.setLatLngs([]);
        t._marker.setStyle({ opacity: 0, fillOpacity: 0 });
      }
    });
  },

  toggle() {
    if (this.playing) return this.stop();
    if (this.progress >= 1) this.progress = 0;
    this.playing = true;
    const total = 30000 / (this.speed || 1);
    const start = performance.now();
    const base = this.progress;
    const tick = now => {
      if (!this.playing) return;
      this.progress = base + ((now - start) / total);
      if (this.progress >= 1) { this.progress = 1; this.draw(); this.stop(); return; }
      document.getElementById('rb-slider').value = Math.round(this.progress * 1000);
      this.draw();
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  },

  stop() {
    this.playing = false;
    if (this.raf) cancelAnimationFrame(this.raf);
  },
};

/* ============================== 统计报表 ============================== */
V.stats = {
  async render(el) {
    el.classList.remove('map-mode', 'replay-mode');
    el.innerHTML = `<div class="empty">正在生成统计…</div>`;
    let d;
    try { d = await API.get('/api/stats'); } catch (e) { return UI.error(el, e); }

    el.innerHTML = `
      <div class="split-2">
        <div class="card">
          <div class="card-head"><div><h3>志愿者技能结构</h3><div class="sub">持证人数分布，用于评估服务能力覆盖</div></div></div>
          <div class="card-body"><div id="s-skill"></div></div>
        </div>
        <div class="card">
          <div class="card-head"><div><h3>社区服务对比</h3><div class="sub">工单总量与完成量</div></div></div>
          <div class="card-body"><div id="s-comm"></div>
            <div class="chart-legend"><div class="cl"><i style="background:#2f6fed"></i>工单总量</div>
              <div class="cl"><i style="background:#0fa6a0"></i>已完成</div></div>
          </div>
        </div>
      </div>

      <div class="split-2 mt14">
        <div class="card">
          <div class="card-head"><div><h3>服务时长排行</h3><div class="sub">累计服务小时数前十</div></div>
            <span class="badge b-plain">平均评分 ${d.avg_rating}</span></div>
          <div class="card-body" style="padding-top:8px">
            <div class="table-wrap" style="border:none">
              <table class="tbl"><thead><tr><th style="width:44px">#</th><th>志愿者</th>
                <th>社区</th><th class="right">服务时长</th><th class="right">完成单量</th></tr></thead>
                <tbody>${d.ranks.map((r, i) => `<tr>
                  <td class="muted">${i + 1}</td>
                  <td class="name">${UI.esc(r.name)}</td>
                  <td class="tiny">${UI.esc(r.community_name)}</td>
                  <td class="num">${r.hours} h</td>
                  <td class="num">${r.orders}</td></tr>`).join('')}</tbody>
              </table>
            </div>
          </div>
        </div>
        <div class="card">
          <div class="card-head"><div><h3>月度工单分布</h3><div class="sub">按创建月份统计</div></div></div>
          <div class="card-body"><div id="s-month"></div></div>
        </div>
      </div>

      <div class="card mt14">
        <div class="card-head"><div><h3>网格空间资源</h3><div class="sub">面积、在册志愿者与工单承载</div></div>
          <span class="tiny muted">面积由 ST_Area(geom::geography) 计算</span></div>
        <div class="card-body" style="padding-top:8px">
          <div class="table-wrap">
            <table class="tbl"><thead><tr><th>网格</th><th class="right">面积(公顷)</th>
              <th class="right">在册志愿者</th><th class="right">累计工单</th><th>负荷指数</th></tr></thead>
              <tbody>${d.grids.map(g => {
                const load = g.vols ? (g.orders / g.vols) : g.orders;
                const w = Math.min(100, load * 5);
                return `<tr>
                  <td class="name">${UI.esc(g.name)}</td>
                  <td class="num">${g.area_ha}</td>
                  <td class="num">${g.vols}</td>
                  <td class="num">${g.orders}</td>
                  <td><div style="display:flex;align-items:center;gap:8px">
                    <div class="ri-bar" style="width:90px"><i style="width:${w}%;background:${load > 8 ? '#cf3b3b' : load > 4 ? '#e08a2e' : '#12893f'}"></i></div>
                    <span class="tiny muted">${load.toFixed(1)}</span></div></td></tr>`;
              }).join('')}</tbody>
            </table>
          </div>
        </div>
      </div>`;

    Charts.bars(document.getElementById('s-skill'),
      d.skills.map(s => ({ name: s.name, value: s.value, suffix: ' 人' })));
    Charts.bars(document.getElementById('s-comm'),
      d.by_community.flatMap(c => [
        { name: c.name, value: c.orders, color: '#2f6fed', suffix: ' 单' },
        { name: '', value: c.done, color: '#0fa6a0', suffix: ' 单' },
      ]), { gap: 4 });
    Charts.bars(document.getElementById('s-month'),
      d.monthly.map(m => ({ name: m.m + ' 月', value: m.n, suffix: ' 单' })), { gap: 8 });
  },
};

/* ============================== 系统与权限 ============================== */
V.system = {
  async render(el) {
    el.classList.remove('map-mode', 'replay-mode');
    const logs = await API.get('/api/logs', { size: 12 });
    const tables = [
      ['community', '社区基本表', '业务'], ['volunteer', '志愿者档案（含 home_point 点几何）', '业务'],
      ['skill_cert', '技能证书', '业务'], ['service_post', '服务岗位', '业务'],
      ['volunteer_post', '志愿者-岗位关联', '业务'], ['work_order', '服务工单', '业务'],
      ['service_record', '服务记录', '业务'],
      ['grid', '责任网格面（中原区 4×4 切分）', '空间'], ['service_site', '服务站点（Point）', '空间'],
      ['demand_point', '需求点位（Point）', '空间'], ['volunteer_track', '服务轨迹（Point 序列）', '空间'],
      ['admin_user', '管理员账号', '支撑'], ['operation_log', '操作审计日志', '支撑'],
      ['attachment', '照片与附件', '支撑'],
      ['admin_region', '郑州行政区底表（shp/GeoJSON 导入）', '基础地理'],
      ['h3_cell', 'H3 六边形单元（3095 行，三级）', '空间索引'],
      ['h3_level', 'H3 层级参数（半径/面积）', '空间索引'],
    ];
    const fnMap = [
      ['ST_DWithin(geography, geography, m)', '缓冲区内检索', '派单：500 米内可用志愿者'],
      ['ST_Distance(geography, geography)', '球面距离（米）', '展示距离与预计步行时间'],
      ['ST_Contains(polygon, point)', '点面包含判断', '判断点位所属网格、权限隔离'],
      ['ST_Area(geom::geography)', '面积（平方米）', '网格面积与人口密度分析'],
      ['ST_AsGeoJSON(geom)', '几何转 GeoJSON', '前端 Leaflet 直接渲染网格面'],
      ['GiST 索引', 'R 树空间索引', '加速缓冲区与叠加查询'],
    ];

    el.innerHTML = `
      <div class="split-2">
        <div class="card">
          <div class="card-head"><div><h3>数据库连接</h3><div class="sub">系统直接运行在国产空间数据库上</div></div></div>
          <div class="card-body">
            <dl class="kv">
              <dt>数据库</dt><dd>${UI.esc(API.meta.db)}</dd>
              <dt>空间扩展</dt><dd>PostGIS 3.1（GEOS / PROJ / STATS）</dd>
              <dt>空间基底</dt><dd>郑州市中原区行政边界（DataV GeoJSON，转 WGS84）</dd>
              <dt>数据库名</dt><dd class="mono">volunteer_demo</dd>
              <dt>连接地址</dt><dd class="mono">127.0.0.1:1329</dd>
              <dt>当前身份</dt><dd>${API.role === 'super' ? '系统管理员（全部社区）' : '社区管理员（仅本社区）'}</dd>
              <dt>数据规模</dt><dd>中原区 3 个片区 · 16 个责任网格 · 107 名志愿者</dd>
            </dl>
            <div class="divider"></div>
            <div class="tiny muted">社区管理员访问其他社区接口将返回 403，权限在 API 层按 community_id 强制隔离。</div>
          </div>
        </div>
        <div class="card">
          <div class="card-head"><div><h3>空间函数使用情况</h3><div class="sub">课程设计要求的空间 SQL 落点</div></div></div>
          <div class="card-body" style="padding-top:8px">
            <div class="table-wrap" style="border:none">
              <table class="tbl"><thead><tr><th>函数</th><th>用途</th><th>业务场景</th></tr></thead>
              <tbody>${fnMap.map(f => `<tr>
                <td class="mono" style="font-size:11px">${f[0]}</td>
                <td class="tiny">${f[1]}</td>
                <td class="tiny muted">${f[2]}</td></tr>`).join('')}</tbody></table>
            </div>
          </div>
        </div>
      </div>

      <div class="card mt14">
        <div class="card-head"><div><h3>数据表清单</h3><div class="sub">14 张业务表 + 1 张行政区底表 + 2 张 H3 索引表</div></div></div>
        <div class="card-body">
          <div class="info-grid">
            ${tables.map((t, i) => `<div class="info-card">
              <h4><span class="n">${i + 1}</span>${t[0]}<span class="badge b-plain" style="margin-left:auto">${t[2]}</span></h4>
              <p>${t[1]}</p></div>`).join('')}
          </div>
        </div>
      </div>

      <div class="card mt14">
        <div class="card-head"><div><h3>操作审计日志</h3><div class="sub">所有写操作均记录操作人、动作与目标</div></div></div>
        <div class="card-body" style="padding-top:8px">
          <div class="table-wrap">
            <table class="tbl"><thead><tr><th>时间</th><th>操作人</th><th>动作</th><th>对象</th><th>详情</th><th>IP</th></tr></thead>
              <tbody>${logs.items.map(l => `<tr>
                <td class="mono tiny">${UI.full(l.created_at)}</td>
                <td>${UI.esc(l.user_name)}</td>
                <td><span class="badge b-plain">${UI.esc(l.action)}</span></td>
                <td class="tiny">${UI.esc(l.target)}</td>
                <td class="tiny muted">${UI.esc(l.detail)}</td>
                <td class="mono tiny">${UI.esc(l.ip)}</td></tr>`).join('')}</tbody>
            </table>
          </div>
        </div>
      </div>`;
  },
};

/* ============================== H3 六边形索引 ============================== */
V.h3 = {
  res: 1,
  metric: 'order',
  k: 1,
  selected: null,

  color(v, max) {
    if (!v) return '#eef2f8';
    const t = Math.min(1, Math.sqrt(v / Math.max(1, max)));
    const from = [232, 240, 254], to = [29, 85, 196];
    const c = from.map((f, i) => Math.round(f + (to[i] - f) * t));
    return `rgb(${c.join(',')})`;
  },

  async render(el) {
    el.classList.add('map-mode');
    el.innerHTML = `
      <div class="map-shell">
        <div id="h3-map"></div>
        <div class="map-panel">
          <div class="mp-head"><h4>H3 六边形索引</h4><span class="tiny muted" id="h3-count"></span></div>
          <div class="mp-body">
            <div class="mp-sec">
              <div class="mp-sec-title">分辨率（aperture 7）</div>
              <div class="chip-row" id="h3-res">
                <button data-res="0">L0</button>
                <button data-res="1" class="active">L1</button>
                <button data-res="2">L2</button>
              </div>
              <div class="tiny muted" id="h3-res-info" style="margin-top:6px"></div>
            </div>
            <div class="mp-sec">
              <div class="mp-sec-title">着色指标</div>
              <div class="chip-row" id="h3-metric">
                <button data-m="order" class="active">工单数</button>
                <button data-m="vol">志愿者</button>
                <button data-m="demand">需求点</button>
              </div>
            </div>
            <div class="mp-sec">
              <div class="mp-sec-title">k 环邻域（k-ring）</div>
              <div class="chip-row" id="h3-k">
                <button data-k="0">k=0</button>
                <button data-k="1" class="active">k=1</button>
                <button data-k="2">k=2</button>
              </div>
              <div class="tiny muted" style="margin-top:6px">点击地图任意位置，以该点为中心取中心单元 + k 环</div>
            </div>
            <div class="mp-sec" id="h3-cellinfo">
              <div class="mp-sec-title">单元详情</div>
              <div class="tiny muted">点击任意六边形查看 cell ID、父子关系与内部点位</div>
            </div>
            <div class="mp-sec">
              <div class="mp-sec-title">索引对比实测</div>
              <button class="btn sm" id="h3-bench">运行 H3 vs ST_DWithin</button>
              <div id="h3-benchout" style="margin-top:8px"></div>
            </div>
          </div>
        </div>
        <div class="map-legend" id="h3-legend"></div>
        <div class="map-hint">${UI.icon('pin')} 六边形分级索引：点击单元看归属，点击地图看 k 环</div>
      </div>`;

    this.map = L.map('h3-map', { zoomControl: false, attributionControl: false })
      .setView(toG([34.78, 113.54]), 12);
    L.tileLayer(AMAP_ROAD, { subdomains: '1234', maxZoom: 18 }).addTo(this.map);
    this.layer = L.layerGroup().addTo(this.map);
    this.hlLayer = L.layerGroup().addTo(this.map);
    this.map.on('click', e => {
      const w = GCJ.gcj2wgs(e.latlng.lng, e.latlng.lat);
      this.kring(w.lat, w.lon);
    });

    document.querySelectorAll('#h3-res button').forEach(b => b.onclick = () => {
      document.querySelectorAll('#h3-res button').forEach(x => x.classList.remove('active'));
      b.classList.add('active');
      this.res = Number(b.dataset.res);
      this.load();
    });
    document.querySelectorAll('#h3-metric button').forEach(b => b.onclick = () => {
      document.querySelectorAll('#h3-metric button').forEach(x => x.classList.remove('active'));
      b.classList.add('active');
      this.metric = b.dataset.m;
      this.paint();
    });
    document.querySelectorAll('#h3-k button').forEach(b => b.onclick = () => {
      document.querySelectorAll('#h3-k button').forEach(x => x.classList.remove('active'));
      b.classList.add('active');
      this.k = Number(b.dataset.k);
    });
    document.getElementById('h3-bench').onclick = () => this.bench();

    await this.load();
    setTimeout(() => this.map.invalidateSize(), 120);
  },

  async load() {
    const d = await API.get('/api/h3/cells', { res: this.res });
    this.cells = d.items;
    this.meta = await API.get('/api/h3/meta');
    const lv = this.meta.levels.find(l => l.res === this.res);
    document.getElementById('h3-res-info').textContent =
      `${lv.cells} 个单元 · ${lv.area_km2} km²/单元 · 外接圆 ${lv.radius_m} m · ${lv.h3_equiv}`;
    document.getElementById('h3-count').textContent = `${d.count} 单元`;
    this.layer.clearLayers();
    this.shapes = {};
    this.cells.forEach(c => {
      const poly = L.polygon(c.ring.map(p => toG([p[1], p[0]])), {
        color: '#ffffff', weight: .6, opacity: .9, fillOpacity: .85,
      }).addTo(this.layer);
      poly.on('click', ev => {
        L.DomEvent.stopPropagation(ev);
        this.detail(c.id);
      });
      poly.bindTooltip(`${this.hex(c.id)}<br>工单 ${c.order} · 志愿者 ${c.vol}`, { className: 'grid-tip', sticky: true });
      this.shapes[c.id] = { poly, data: c };
    });
    this.paint();
    this.fit();
    this.legend();
    // 支持分享链接直接定位： #/h3?cell=<id> 或 ?kr=<lat>,<lon>
    const h = decodeURIComponent(location.hash || '');
    const mc = h.match(/cell=(\d+)/);
    const mk = h.match(/kr=([\d.]+),([\d.]+)/);
    if (mc) setTimeout(() => this.detail(mc[1]), 200);
    if (mk) setTimeout(() => this.kring(Number(mk[1]), Number(mk[2])), 300);
    if (/bench=1/.test(h)) setTimeout(() => this.bench(), 400);
  },

  paint() {
    const key = this.metric;
    const max = Math.max(1, ...this.cells.map(c => c[key]));
    this.cells.forEach(c => {
      const s = this.shapes[c.id];
      if (!s) return;
      s.poly.setStyle({ fillColor: this.color(c[key], max) });
    });
    this.curMax = max;
    this.legend();
  },

  legend() {
    const box = document.getElementById('h3-legend');
    if (!box) return;
    const name = { order: '工单数', vol: '志愿者', demand: '需求点' }[this.metric];
    const steps = [0, .25, .5, .75, 1];
    box.innerHTML = `<div class="lg-row" style="font-weight:600;margin-bottom:2px">${name}</div>` +
      `<div style="display:flex;align-items:center;gap:0">` +
      steps.map(t => `<span style="width:22px;height:10px;background:${this.color(Math.round((this.curMax || 1) * t), this.curMax || 1)}"></span>`).join('') +
      `</div><div class="lg-row tiny muted" style="justify-content:space-between;display:flex">` +
      `<span>0</span><span>${this.curMax || 0}</span></div>`;
  },

  fit() {
    const pts = this.cells.flatMap(c => c.ring.map(p => toG([p[1], p[0]])));
    if (pts.length) this.map.fitBounds(pts, padCfg());
  },

  hex(id) {
    return '0x' + BigInt(id).toString(16).padStart(16, '0');
  },

  async kring(lat, lon) {
    const d = await API.get('/api/h3/kring', { lat, lon, res: this.res, k: this.k });
    this.hlLayer.clearLayers();
    const center = this.shapes[d.center.cell];
    d.cells.forEach((id, i) => {
      const s = this.shapes[id];
      if (!s) return;
      s.poly.setStyle({ color: id === d.center.cell ? '#cf3b3b' : '#e08a2e', weight: id === d.center.cell ? 3 : 2, fillOpacity: .55 });
    });
    if (center) {
      L.circleMarker(toG(center.data.c), { radius: 4, color: '#fff', weight: 2, fillColor: '#cf3b3b', fillOpacity: 1 }).addTo(this.hlLayer);
    }
    const box = document.getElementById('h3-cellinfo');
    box.innerHTML = `<div class="mp-sec-title">k 环检索结果</div>
      <dl class="kv" style="font-size:12px">
        <dt>中心单元</dt><dd class="mono" style="font-size:11px">${d.center.cell ? this.hex(d.center.cell) : '—'}</dd>
        <dt>k = ${d.k}</dt><dd>${d.cells.length} 个单元（逐环 ${d.rings.join(' + ')}）</dd>
        <dt>近似覆盖半径</dt><dd>${d.approx_radius_m} m</dd>
        <dt>环内志愿者</dt><dd><b>${d.vol_in_cells}</b> 人</dd>
        <dt>同半径圆内</dt><dd>${d.vol_in_circle} 人（ST_DWithin）</dd>
      </dl>
      <div class="tiny muted" style="margin-top:6px">k 环只做整数坐标加减，不做任何几何运算</div>`;
  },

  async detail(id) {
    const d = await API.get(`/api/h3/cell/${id}`);
    const c = d.cell;
    this.HL = this.HL || L.layerGroup().addTo(this.map);
    this.HL.clearLayers();
    const s = this.shapes[id];
    if (s) {
      L.polygon(s.data.ring.map(p => toG([p[1], p[0]])), { color: '#cf3b3b', weight: 2.6, fill: false }).addTo(this.HL);
    }
    if (c.parent_id && this.shapes[c.parent_id]) {
      L.polygon(this.shapes[c.parent_id].data.ring.map(p => toG([p[1], p[0]])),
        { color: '#8b6ff0', weight: 2, dashArray: '5 4', fill: false }).addTo(this.HL);
    }
    c.neighbors.forEach(nid => {
      const n = this.shapes[nid];
      if (n) n.poly.setStyle({ color: '#e08a2e', weight: 2 });
    });
    const p = c.parse;
    document.getElementById('h3-cellinfo').innerHTML = `
      <div class="mp-sec-title">单元详情</div>
      <dl class="kv" style="font-size:12px">
        <dt>cell ID</dt><dd class="mono" style="font-size:11px">${p.hex}</dd>
        <dt>十进制</dt><dd class="mono" style="font-size:11px">${c.id}</dd>
        <dt>分辨率</dt><dd>L${c.res}（${c.area_km2} km²）</dd>
        <dt>base cell</dt><dd>${p.base_cell}</dd>
        <dt>分级数字</dt><dd class="mono">[${p.digits.join(', ')}]</dd>
        <dt>父单元</dt><dd class="mono" style="font-size:11px">${c.parent_id ? this.hex(c.parent_id) : '—（0 级根单元）'}</dd>
        <dt>子单元</dt><dd>${c.children} 个</dd>
        <dt>邻居</dt><dd>${c.neighbors.length} 个</dd>
        <dt>工单</dt><dd>${d.orders.total} 单（待分配 ${d.orders.pending}、完成 ${d.orders.done}）</dd>
        <dt>志愿者</dt><dd>${d.volunteers.length} 人</dd>
        <dt>需求点</dt><dd>${d.demands.length} 个</dd>
      </dl>
      ${d.volunteers.length ? `<div class="tiny muted" style="margin-top:6px">单元内志愿者：${d.volunteers.slice(0, 5).map(v => UI.esc(v.name)).join('、')}${d.volunteers.length > 5 ? ' 等' : ''}</div>` : ''}
      <div class="tiny muted" style="margin-top:8px;line-height:1.6">
        64 位布局：mode(4) + res(4) + base cell(7) + 15×3 bit 分级数字<br>
        <span class="mono" style="font-size:10px;word-break:break-all">${p.bits}</span>
      </div>`;
  },

  async bench() {
    const box = document.getElementById('h3-benchout');
    box.innerHTML = `<div class="tiny muted">正在执行 40 次重复查询…</div>`;
    try {
      const d = await API.get('/api/h3/benchmark');
      const max = Math.max(...d.items.map(i => i.ms));
      box.innerHTML = `
        <div class="tiny muted" style="margin-bottom:6px">与点 (${d.point.lat}, ${d.point.lon}) 半径 ${d.radius_m} m 内检索志愿者</div>
        ${d.items.map(i => `
          <div style="margin-bottom:7px">
            <div class="tiny" style="display:flex;justify-content:space-between">
              <span>${UI.esc(i.name)}</span><b>${i.ms} ms · ${i.rows} 行</b></div>
            <div style="height:6px;background:#eef2f7;border-radius:4px;overflow:hidden;margin-top:3px"><div style="height:100%;width:${Math.max(4, i.ms / max * 100)}%;background:${i.name.startsWith('H3 等值') ? '#2f6fed' : i.name.startsWith('ST_') ? '#e08a2e' : '#0fa6a0'}"></div></div>
            <div class="tiny muted" style="font-size:10.5px">${UI.esc(i.note)}</div>
          </div>`).join('')}
        <div class="tiny muted" style="margin-top:4px;line-height:1.5">${UI.esc(d.note)}</div>`;
    } catch (e) {
      box.innerHTML = `<div class="tiny" style="color:#b93030">${e.message}</div>`;
    }
  },
};

/* ============================== 我的工作台（志愿者视角） ============================== */
V.me = {
  async render(el) {
    el.classList.remove('map-mode', 'replay-mode');
    el.innerHTML = `<div class="empty">正在加载我的工作台…</div>`;
    let d;
    try { d = await API.get('/api/me'); } catch (e) { return UI.error(el, e); }
    const p = d.profile, s = d.stats;
    const near = await API.get('/api/me/nearby').catch(() => ({ items: [] }));
    const mine = await API.get('/api/me/orders').catch(() => ({ items: [] }));
    const doing = mine.items.filter(o => o.status === '进行中');
    const done = mine.items.filter(o => o.status === '已完成').slice(0, 6);

    el.innerHTML = `
      <div class="me-hero">
        <div class="me-avatar">${UI.esc(p.name.slice(0, 1))}</div>
        <div class="me-id">
          <div class="me-name">${UI.esc(p.name)} ${UI.volBadge(p.status)}</div>
          <div class="me-sub">${p.code} · ${UI.esc(p.community_name)} · ${UI.esc(p.grid_name)}</div>
          <div class="me-sub tiny muted">服务单元 ${p.h3_l1 || '—'} · 住宅点 ${p.lat.toFixed(4)}, ${p.lon.toFixed(4)} · 加入 ${p.join_date || '—'}</div>
        </div>
        <div class="me-tiles">
          <div class="me-tile"><b>${s.month_hours}</b><span>本月工时(h)</span></div>
          <div class="me-tile"><b>${s.month_done}</b><span>本月完成</span></div>
          <div class="me-tile"><b>${s.done}</b><span>累计完成</span></div>
          <div class="me-tile"><b>${s.avg_rating == null ? '—' : s.avg_rating}</b><span>平均评分</span></div>
        </div>
      </div>

      <div class="split-2 mt14">
        <div class="card">
          <div class="card-head"><div><h3>附近待接单</h3>
            <div class="sub">我所在格网 1 环内的待分配工单，按距离排序</div></div>
            <span class="badge b-plain">${near.items.length} 单</span></div>
          <div class="card-body" style="padding-top:6px">
            ${near.items.length ? near.items.map(o => `
              <div class="me-row">
                <div class="me-row-main">
                  <div class="me-row-title">${UI.esc(o.title)} ${o.priority === '紧急' ? UI.prioBadge('紧急') : ''}</div>
                  <div class="me-row-sub">${o.code} · ${UI.esc(o.type)} · ${UI.esc(o.address)}</div>
                  <div class="me-row-sub tiny muted">${UI.esc(o.grid_name)} · 距离 ${o.dist_m} 米 · ${UI.rel(o.created_at)}</div>
                </div>
                <button class="btn primary sm" onclick="V.me.accept(${o.id})">接单</button>
              </div>`).join('') : `<div class="empty" style="padding:26px 0">附近暂无待接工单</div>`}
          </div>
        </div>

        <div class="card">
          <div class="card-head"><div><h3>进行中</h3>
            <div class="sub">服务结束后记得提交时长与评价</div></div>
            <span class="badge b-doing">${doing.length} 单</span></div>
          <div class="card-body" style="padding-top:6px">
            ${doing.length ? doing.map(o => `
              <div class="me-row">
                <div class="me-row-main">
                  <div class="me-row-title">${UI.esc(o.title)}</div>
                  <div class="me-row-sub">${o.code} · ${UI.esc(o.address)}</div>
                  <div class="me-row-sub tiny muted">开始于 ${UI.full(o.started_at)} · ${UI.esc(o.contact)} ${UI.esc(o.phone || '')}</div>
                </div>
                <button class="btn primary sm" onclick="V.me.finish(${o.id})">完成</button>
              </div>`).join('') : `<div class="empty" style="padding:26px 0">暂无进行中的工单</div>`}
          </div>
        </div>
      </div>

      <div class="split-2 mt14">
        <div class="card">
          <div class="card-head"><div><h3>最近服务记录</h3><div class="sub">已完成工单与对象评分</div></div></div>
          <div class="card-body" style="padding-top:6px">
            ${done.length ? done.map(o => `
              <div class="me-row">
                <div class="me-row-main">
                  <div class="me-row-title">${UI.esc(o.title)}</div>
                  <div class="me-row-sub tiny muted">${o.code} · ${UI.full(o.finished_at)} · ${o.duration_min} 分钟</div>
                </div>
                <span class="badge b-done">${o.rating || '—'} 分</span>
              </div>`).join('') : `<div class="empty" style="padding:26px 0">还没有完成记录</div>`}
          </div>
        </div>

        <div class="card">
          <div class="card-head"><div><h3>我的证书</h3><div class="sub">到期前 90 天会提醒换证</div></div></div>
          <div class="card-body" style="padding-top:6px">
            ${(d.certs || []).length ? d.certs.map(c => {
              const left = Number(c.days_left);
              const warn = Number.isFinite(left) && left <= 90;
              return `<div class="me-row">
                <div class="me-row-main">
                  <div class="me-row-title">${UI.esc(c.skill_type)} · ${UI.esc(c.level)}</div>
                  <div class="me-row-sub tiny muted">${c.cert_no} · 有效期至 ${String(c.expire_date).slice(0, 10)}</div>
                </div>
                <span class="badge ${warn ? 'b-urgent' : 'b-plain'}">${Number.isFinite(left) ? (left >= 0 ? left + ' 天后到期' : '已过期') : '—'}</span>
              </div>`;
            }).join('') : `<div class="empty" style="padding:26px 0">暂无证书</div>`}
          </div>
        </div>
      </div>`;
  },

  async accept(oid) {
    try {
      await API.post(`/api/me/orders/${oid}/accept`, {});
      UI.toast('接单成功，工单已进入「进行中」', 'ok');
      this.render(document.getElementById('view'));
    } catch (e) { UI.toast(e.message, 'err'); }
  },

  finish(oid) {
    UI.modal({
      title: '完成服务',
      body: `<div class="form-grid">
        <div class="form-item"><label>服务时长（分钟）</label>
          <input id="me-dur" type="number" value="60" min="5"></div>
        <div class="form-item"><label>对象评分</label>
          <select id="me-rate"><option value="5">5 分 · 非常满意</option>
            <option value="4">4 分 · 满意</option><option value="3">3 分 · 一般</option></select></div>
        <div class="form-item full"><label>服务说明</label>
          <textarea id="me-cont">服务已完成，对象反馈良好。</textarea></div>
      </div>`,
      okText: '确认完成',
      onOk: async () => {
        await API.post(`/api/me/orders/${oid}/finish`, {
          duration_min: Number(document.getElementById('me-dur').value),
          rating: Number(document.getElementById('me-rate').value),
          content: document.getElementById('me-cont').value,
        });
        UI.toast('已结算，工时计入本月', 'ok');
        this.render(document.getElementById('view'));
      },
    });
  },
};
