"use strict";

const get = (id) => document.getElementById(id);
const types = { key: "钥匙", boss: "BOSS", item: "物品", poi: "地点", zone: "区域", other: "其他" };
  const areaTypes = { boss: "BOSS区域", zone: "区域", poi: "地点", other: "其他" };
  const areaColors = { boss: "#ff4d4f", zone: "#ffb020", poi: "#3fb6ff", other: "#c9d4d8" };
const columns = "ABCDEFGHIJ";
const originX = 710, originY = 990, size = 268;

function cellOrigin(grid) {
  const match = /^([A-J])([1-9])$/i.exec(grid.trim());
  return match ? [originX + columns.indexOf(match[1].toUpperCase()) * size,
    originY + (Number(match[2]) - 1) * size] : undefined;
}


  const svgGlyphs = {
    key: '<circle cx="17" cy="14" r="4.2" fill="none" stroke="#1a1406" stroke-width="2.4"/><path d="M17 18.2v8.3M17 22.5h3.4M17 25.3h2.6" stroke="#1a1406" stroke-width="2.4" stroke-linecap="round"/>',
    boss: '<circle cx="17" cy="18" r="6.2" fill="none" stroke="#fff" stroke-width="2"/><path d="M17 8.5v4M17 23.5v4M7.5 18h4M22.5 18h4" stroke="#fff" stroke-width="2" stroke-linecap="round"/><circle cx="17" cy="18" r="1.8" fill="#fff"/>',
    item: '<path d="M17 10.5l6.5 3.6v7.8L17 25.5l-6.5-3.6v-7.8z" fill="none" stroke="#04161c" stroke-width="2.2" stroke-linejoin="round"/><path d="M10.5 14.1L17 17.7l6.5-3.6M17 17.7v7.8" fill="none" stroke="#04161c" stroke-width="1.8"/>',
    poi: '<path d="M17 10.5l2.3 4.8 5.2.7-3.8 3.6.9 5.2-4.6-2.5-4.6 2.5.9-5.2-3.8-3.6 5.2-.7z" fill="#0c1418"/>',
    other: '<circle cx="17" cy="18" r="4.5" fill="#0c1418"/>'
  };
  function markerSvg(type) {
    const glyph = svgGlyphs[type] || svgGlyphs.other;
    return `<svg viewBox="0 0 34 42" width="34" height="42" aria-hidden="true"><path class="pin-body" d="M17 41C9.5 30.5 3 25.2 3 17.5a14 14 0 0 1 28 0C31 25.2 24.5 30.5 17 41z" stroke="rgba(0,0,0,.55)" stroke-width="1.5"/>${glyph}</svg>`;
  }

async function init() {
  get("retry").onclick = () => location.reload();
  if (!window.L) {
    get("map-error").hidden = false;
    get("grid-toggle").disabled = get("refresh").disabled = true;
    return;
  }
  const map = L.map("map", {
    crs: L.CRS.Simple, minZoom: 0, maxZoom: 6, zoomSnap: 0.25,
    zoomControl: false, attributionControl: false, maxBoundsViscosity: 1
  });
  const point = (x, y) => map.unproject([x, y], 4);
  const bounds = (x, y, right, bottom) => L.latLngBounds(point(x, y), point(right, bottom));
  const whole = bounds(0, 0, 4096, 4096);
  map.setMaxBounds(whole.pad(0.15));
  map.fitBounds(bounds(600, 760, 3480, 3560));
  // 样式表晚于脚本加载时（如 htmlpreview 镜像），容器尺寸会变化，需要重新计算
  const initialSize = map.getSize();
  const refit = () => {
    map.invalidateSize();
    if (!location.hash && !initialSize.equals(map.getSize()) && get("category-clear").hidden) {
      map.fitBounds(bounds(600, 760, 3480, 3560));
    }
  };
  if (window.ResizeObserver) new ResizeObserver(() => map.invalidateSize()).observe(get("map"));
  window.addEventListener("load", () => setTimeout(refit, 50));
  [300, 1000, 2500].forEach(t => setTimeout(() => map.invalidateSize(), t));
  const assets = await window.DMZ_ASSETS.catch(() => ({ local: true, url: (p, f) => f }));
  const BaseTiles = L.TileLayer.extend({
    getTileUrl(coords) {
      const path = `tiles/${coords.z}/${coords.x}/${coords.y}.webp`;
      return assets.local ? "./" + path : assets.url(path, "./" + path);
    }
  });
  new BaseTiles("", {
    tileSize: 256, minZoom: 0, maxZoom: 6, maxNativeZoom: 4, noWrap: true, bounds: whole
  }).addTo(map);
  const zoom = L.control.zoom({
    position: "topright", zoomInTitle: "放大", zoomOutTitle: "缩小"
  }).addTo(map);
  for (const button of zoom.getContainer().querySelectorAll("a")) {
    button.setAttribute("aria-label", button.title);
  }

  const pane = map.createPane("gridLabels");
  pane.style.zIndex = 450;
  pane.style.pointerEvents = "none";
  const grid = L.layerGroup().addTo(map);
  const line = { color: "#e9f4f7", weight: 1, opacity: 0.38, interactive: false };
  const right = originX + columns.length * size, bottom = originY + 9 * size;
  for (let x = originX; x <= right; x += size) {
    L.polyline([point(x, originY), point(x, bottom)], line).addTo(grid);
  }
  for (let y = originY; y <= bottom; y += size) {
    L.polyline([point(originX, y), point(right, y)], line).addTo(grid);
  }
  // 边缘坐标标签（列字母在上边，行数字在左边），格子内编号缩小淡化
  [...columns].forEach((column, i) => {
    L.marker(point(originX + (i + 0.5) * size, originY), {
      pane: "gridLabels", interactive: false, keyboard: false,
      icon: L.divIcon({ className: "grid-edge grid-edge-col", html: column, iconSize: [24, 18], iconAnchor: [12, 22] })
    }).addTo(grid);
  });
  for (let row = 1; row <= 9; row++) {
    L.marker(point(originX, originY + (row - 0.5) * size), {
      pane: "gridLabels", interactive: false, keyboard: false,
      icon: L.divIcon({ className: "grid-edge grid-edge-row", html: String(row), iconSize: [18, 18], iconAnchor: [22, 9] })
    }).addTo(grid);
  }
  for (const column of columns) {
    for (let row = 1; row <= 9; row++) {
      const label = column + row;
      L.marker(point(...cellOrigin(label)), {
        pane: "gridLabels", interactive: false, keyboard: false,
        icon: L.divIcon({ className: "grid-label", html: label, iconSize: [20, 12], iconAnchor: [-3, -2] })
      }).addTo(grid);
    }
  }
  get("grid-toggle").onclick = () => {
    if (map.hasLayer(grid)) map.removeLayer(grid);
    else map.addLayer(grid);
    get("grid-toggle").setAttribute("aria-pressed", String(map.hasLayer(grid)));
  };

  const areaPane = map.createPane("areas");
  areaPane.style.zIndex = 420;
  const areaLayer = L.layerGroup().addTo(map);
  const areaEntries = new Map();
  let categories = new Map();
  let materials = new Map();
  let areaFilter = { kind: "all" };
  const expanded = new Set();

  const cellRect = (cell) => {
    const o = cellOrigin(cell);
    return o ? [o, [o[0] + size, o[1] + size]] : null;
  };
  const isNum = (v) => Number.isFinite(v);
  const isPt = (p) => Array.isArray(p) && p.length >= 2 && isNum(p[0]) && isNum(p[1]);

  // Chaikin 平滑：让多边形边缘更像手绘的圆润轮廓
  function chaikin(p, n) {
    let q = p;
    for (let k = 0; k < n; k++) {
      const out = [];
      for (let i = 0; i < q.length; i++) {
        const a = q[i], b = q[(i + 1) % q.length];
        out.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]], [0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
      }
      q = out;
    }
    return q;
  }

  // 返回 {layers:[...], points:[[x,y]...]}，points 用于计算范围与中心
  function buildArea(src) {
    const type = Object.prototype.hasOwnProperty.call(areaColors, src.type) ? src.type : "other";
    const color = categories.get(src.category)?.color || (typeof src.color === "string" && /^#[0-9a-f]{3,8}$/i.test(src.color) ? src.color : areaColors[type]);
    const style = { pane: "areas", color, weight: 2, opacity: 0.95, fillColor: color, fillOpacity: 0.25 };
    const shape = src.shape;
    const layers = [], pts = [];
    if (shape === "circle" && isNum(src.x) && isNum(src.y) && isNum(src.r) && src.r > 0) {
      layers.push(L.circle(point(src.x, src.y), { ...style, radius: src.r / 16 }));
      pts.push([src.x - src.r, src.y - src.r], [src.x + src.r, src.y + src.r]);
    } else if (shape === "rect" && [src.x1, src.y1, src.x2, src.y2].every(isNum)) {
      const x1 = Math.min(src.x1, src.x2), x2 = Math.max(src.x1, src.x2);
      const y1 = Math.min(src.y1, src.y2), y2 = Math.max(src.y1, src.y2);
      layers.push(L.rectangle(bounds(x1, y1, x2, y2), style));
      pts.push([x1, y1], [x2, y2]);
    } else if (shape === "polygon" && Array.isArray(src.points) && src.points.filter(isPt).length >= 3) {
      const p = src.points.filter(isPt);
      const sm = src.smooth === false ? p : chaikin(p, 2);
      layers.push(L.polygon(sm.map(([x, y]) => point(x, y)), { ...style, weight: 2.5, lineJoin: "round", lineCap: "round", dashArray: src.dashed === false ? null : "9 5", fillOpacity: 0.22 }));
      pts.push(...p);
    } else if (shape === "polyline" && Array.isArray(src.points) && src.points.filter(isPt).length >= 2) {
      const p = src.points.filter(isPt);
      layers.push(L.polyline(p.map(([x, y]) => point(x, y)), { pane: "areas", color, weight: 4, opacity: 0.85, dashArray: "10 8" }));
      pts.push(...p);
    } else if (shape === "cells" && Array.isArray(src.cells)) {
      for (const cell of src.cells) {
        if (typeof cell !== "string") continue;
        const r = cellRect(cell.trim().toUpperCase());
        if (!r) continue;
        layers.push(L.rectangle(bounds(r[0][0], r[0][1], r[1][0], r[1][1]), style));
        pts.push(r[0], r[1]);
      }
    }
    if (!layers.length) return null;
    return { layers, pts, color, type };
  }

  function updateAreaLabels() {
    const show = map.getZoom() >= 1.5;
    const occupied = [];
    const compact = map.getZoom() < 3;
    const viewport = map.getContainer().getBoundingClientRect();
    const ordered = [...areaEntries.values()].sort((a, b) =>
      Number(a.area.type === "boss") - Number(b.area.type === "boss"));
    for (const { label, area, color } of ordered) {
      const el = label.getElement();
      if (!el) continue;
      el.style.display = show ? "" : "none";
      if (!show) continue;
      if (!el.firstChild) {
        const span = document.createElement("span");
        span.style.color = color;
        span.style.borderColor = color;
        el.append(span);
      }
      const span = el.firstChild;
      span.textContent = compact ? (area.type === "boss" ? `坦克 · ${area.grid.split(" ")[0]}` :
        area.name.split(" (")[0]) : area.name;
      const box = span.getBoundingClientRect();
      const overlaps = occupied.some((other) => box.left < other.right + 4 && box.right > other.left - 4 &&
        box.top < other.bottom + 4 && box.bottom > other.top - 4);
      if (overlaps || box.left < viewport.left || box.right > viewport.right ||
          box.top < viewport.top || box.bottom > viewport.bottom) el.style.display = "none";
      else occupied.push(box);
    }
  }
  const layer = L.layerGroup().addTo(map);
  const entries = new Map();
  const search = get("search");
  let filter = "all";
  let signature = null;
  let loaded = false, request = 0, toastTimer, searchTimer, highlightTimer, highlight;

  function setPanel(open) {
    get("panel-body").hidden = !open;
    get("panel-toggle").setAttribute("aria-expanded", String(open));
    get("list-button").setAttribute("aria-expanded", String(open));
    document.body.classList.toggle("sheet-open", open);
  }
  // 使用完整地址，避免 htmlpreview 的 <base> 让 "#..." 被解析到别的域名而报错
  function setHash(id) {
    try { history.replaceState(null, "", location.href.split("#")[0] + `#marker=${encodeURIComponent(id)}`); } catch { /* 忽略 */ }
  }
  const selected = () => new URLSearchParams(location.hash.slice(1)).get("marker");
  function focus(id) {
    const cell = /^([A-J])([1-9])$/i.exec(location.hash.slice(1));
    if (!id && cell) {
      const c = cell[1].toUpperCase().charCodeAt(0) - 65, r = +cell[2] - 1;
      map.flyTo(point(710 + 268 * (c + 0.5), 990 + 268 * (r + 0.5)), 2.5, { duration: 0.55 });
      return;
    }
    if (id && !entries.has(id) && areaEntries.has(id)) { focusArea(id); return; }
    const entry = entries.get(id);
    if (!entry) return;
    map.closePopup();
    map.flyTo(entry.pin.getLatLng(), 3, { duration: 0.55 });
    const popup = entry.pin.getPopup();
    popup.options.autoPan = false;
    entry.pin.openPopup();
    popup.options.autoPan = true;
  }

  function buildPopup(name, badge, badgeClass, grid, approx, approxText, note, updated) {
    const content = document.createElement("div");
    content.className = "marker-popup";
    const head = document.createElement("div");
    head.className = "popup-head";
    const title = document.createElement("strong");
    title.textContent = name;
    head.append(title);
    content.append(head);
    const tags = document.createElement("div");
    tags.className = "popup-tags";
    const b = document.createElement("span");
    b.className = "tag tag-type " + badgeClass;
    b.textContent = badge;
    tags.append(b);
    if (grid) {
      const g = document.createElement("span");
      g.className = "tag tag-grid";
      g.textContent = "网格 " + grid;
      tags.append(g);
    }
    if (approx) {
      const ap = document.createElement("span");
      ap.className = "tag tag-approx";
      ap.textContent = approxText;
      tags.append(ap);
    }
    content.append(tags);
    if (note) {
      const p = document.createElement("p");
      p.className = "popup-note";
      p.textContent = note;
      content.append(p);
    }
    if (updated) {
      const u = document.createElement("p");
      u.className = "popup-updated";
      u.textContent = "更新：" + updated;
      content.append(u);
    }
    return content;
  }

  function popupContent(marker) {
    return buildPopup(marker.name, types[marker.type], "type-" + marker.type, marker.grid,
      marker.approx, "约略位置", marker.note, marker.updated);
  }

  function addTranslationBadge(parent, material) {
    if (material.nameNote !== "译名") return;
    const badge = document.createElement("span");
    badge.className = "translation-badge";
    badge.textContent = "译名";
    parent.append(" ", badge);
  }

  function areaPopup(area) {
    const category = categories.get(area.category);
    const [, note, sources] = /^(.*?)(?:\s*来源[:：]\s*(https?:\/\/.*))?$/s.exec(area.note);
    const content = buildPopup(area.name, category?.name || areaTypes[area.type] || "区域",
      "type-area type-" + area.type, area.grid, area.approx, "约略范围", note, area.updated);
    if (category) {
      const badge = content.querySelector(".tag-type");
      badge.style.color = category.color;
      badge.style.borderColor = category.color;
    }
    const items = document.createElement("ul");
    items.className = "popup-materials";
    for (const id of area.items) {
      const material = materials.get(id) || { name: id };
      const item = document.createElement("li");
      item.textContent = material.name;
      addTranslationBadge(item, material);
      items.append(item);
    }
    if (items.childElementCount) content.querySelector(".popup-tags").after(items);
    const urls = [...new Set(sources?.match(/https?:\/\/[^\s，、；）]+/g))];
    if (urls.length) {
      const links = document.createElement("div");
      links.className = "popup-sources";
      for (const [index, url] of urls.entries()) {
        const link = document.createElement("a");
        link.href = url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = `来源 ${index + 1}`;
        links.append(link);
      }
      content.append(links);
    }
    return content;
  }

  function matchesArea(area) {
    switch (areaFilter.kind) {
      case "none": return false;
      case "category": return area.category === areaFilter.id;
      case "material": return area.items.includes(areaFilter.id);
      default: return true;
    }
  }

  function updateAreaVisibility() {
    for (const entry of areaEntries.values()) {
      const visible = matchesArea(entry.area);
      for (const part of [entry.label, ...entry.layers]) {
        if (visible) areaLayer.addLayer(part);
        else areaLayer.removeLayer(part);
      }
    }
    updateAreaLabels();
  }

  function setDrawer(open) {
    const drawer = get("category-drawer");
    drawer.classList.toggle("open", open);
    drawer.inert = !open;
    get("category-toggle").setAttribute("aria-expanded", String(open));
  }

  function setAreaFilter(kind, id) {
    map.closePopup();
    areaFilter = { kind, id };
    updateAreaVisibility();
    renderCategories();
    renderList();
    if (kind !== "material") return;
    const target = L.latLngBounds([]);
    for (const entry of areaEntries.values()) {
      if (matchesArea(entry.area)) target.extend(entry.bounds);
    }
    if (target.isValid()) {
      if (matchMedia("(max-width: 600px)").matches) setDrawer(false);
      const drawerOpen = get("category-drawer").classList.contains("open");
      map.fitBounds(target, { paddingTopLeft: [drawerOpen ? 290 : 30, 60],
        paddingBottomRight: [30, 36], maxZoom: 3.5 });
    }
  }

  function categoryButton(text, pressed, click) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = text;
    if (pressed !== null) button.setAttribute("aria-pressed", String(pressed));
    button.onclick = click;
    return button;
  }

  function swatch(color) {
    const node = document.createElement("span");
    node.className = "category-swatch";
    node.style.setProperty("--category", color);
    return node;
  }

  function renderCategories() {
    const list = get("category-list");
    const legend = get("legend-categories");
    const areas = [...areaEntries.values()].map(({ area }) => area);
    const focusedId = list.contains(document.activeElement) ? document.activeElement.id : "";
    list.replaceChildren();
    legend.replaceChildren();
    const activeMaterial = areaFilter.kind === "material" ? materials.get(areaFilter.id) : null;
    const clear = get("category-clear");
    clear.hidden = areaFilter.kind === "all";
    get("drawer-clear").hidden = clear.hidden;
    const activeName = activeMaterial?.name || categories.get(areaFilter.id)?.name;
    clear.textContent = activeName ? `${activeName} · 清除筛选` : "清除筛选";
    get("drawer-clear").textContent = clear.textContent;
    get("category-all").setAttribute("aria-pressed", String(areaFilter.kind === "all"));
    get("category-none").setAttribute("aria-pressed", String(areaFilter.kind === "none"));

    for (const [id, category] of categories) {
      const categoryMaterials = [...materials.values()].filter((material) => material.category === id);
      const count = areas.filter((area) => area.category === id).length;
      const legendRow = document.createElement("div");
      legendRow.append(swatch(category.color), category.name);
      legend.append(legendRow);

      const row = document.createElement("div");
      row.className = "category-row";
      const pressed = areaFilter.kind === "category" && areaFilter.id === id;
      const button = categoryButton(category.name, pressed, () => setAreaFilter(pressed ? "all" : "category", id));
      button.id = `category-filter-${id}`;
      const summary = document.createElement("small");
      summary.textContent = `${categoryMaterials.length} 材料 / ${count} 区`;
      button.prepend(swatch(category.color));
      button.append(summary);

      const open = expanded.has(id);
      const expand = categoryButton(open ? "▾" : "▸", null, () => {
        if (open) expanded.delete(id);
        else expanded.add(id);
        renderCategories();
      });
      expand.id = `category-expand-${id}`;
      expand.setAttribute("aria-label", `${category.name}材料`);
      expand.setAttribute("aria-expanded", String(open));
      expand.setAttribute("aria-controls", `category-items-${id}`);
      row.append(button, expand);
      list.append(row);

      const items = document.createElement("div");
      items.id = `category-items-${id}`;
      items.className = "category-materials";
      items.hidden = !open;
      if (!categoryMaterials.length) items.textContent = "暂无材料";
      for (const material of categoryMaterials) {
        const item = categoryButton(material.name, activeMaterial?.id === material.id,
          () => setAreaFilter("material", material.id));
        item.id = `category-material-${material.id}`;
        addTranslationBadge(item, material);
        const itemCount = document.createElement("small");
        itemCount.textContent = `${areas.filter((area) => area.items.includes(material.id)).length} 区`;
        item.append(itemCount);
        items.append(item);
      }
      list.append(items);
    }
    if (focusedId && !get("category-drawer").inert) get(focusedId)?.focus();
  }

  function focusArea(id) {
    const entry = areaEntries.get(id);
    if (!entry) return false;
    if (!matchesArea(entry.area)) setAreaFilter("all");
    map.closePopup();
    map.flyToBounds(entry.bounds, { padding: [40, 40], maxZoom: 3.5, duration: 0.55 });
    const popup = entry.layers[0].getPopup();
    popup.options.autoPan = false;
    entry.layers[0].openPopup(entry.bounds.getCenter());
    popup.options.autoPan = true;
    return true;
  }

  function renderList() {
    const query = search.value.trim().toLowerCase();
    const list = get("marker-list");
    list.replaceChildren();
    const addItem = (name, metaText, onClick, swatch, kind) => {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      const ico = document.createElement("span");
      ico.className = "list-ico" + (swatch ? " list-ico-area" : " list-ico-" + (kind || "other"));
      if (swatch) ico.style.setProperty("--sw", swatch);
      else ico.innerHTML = markerSvg(kind);
      button.append(ico);
      const text = document.createElement("span");
      text.className = "list-text";
      text.append(document.createTextNode(name));
      button.append(text);
      const meta = document.createElement("small");
      meta.textContent = metaText;
      text.append(meta);
      button.onclick = onClick;
      item.append(button);
      list.append(item);
    };
    for (const { area, color } of areaEntries.values()) {
      if (!matchesArea(area) || (filter !== "all" && filter !== "area")) continue;
      if (![area.name, area.grid, area.note, area.id].some((field) => String(field || "").toLowerCase().includes(query))) continue;
      addItem(area.name, [area.grid, areaTypes[area.type] || "区域"].filter(Boolean).join(" · "), () => {
        if (matchMedia("(max-width: 600px)").matches) setPanel(false);
        focusArea(area.id);
      }, color);
    }
    for (const { marker } of entries.values()) {
      if (filter === "area") continue;
      if (filter === "key" && marker.type !== "key") continue;
      if (filter === "boss" && marker.type !== "boss") continue;
      if (filter === "other" && (marker.type === "key" || marker.type === "boss")) continue;
      if (![marker.name, marker.grid, marker.note].some((field) => field.toLowerCase().includes(query))) continue;
      addItem(marker.name, [marker.grid, types[marker.type]].filter(Boolean).join(" · "), () => {
        if (matchMedia("(max-width: 600px)").matches) setPanel(false);
        focus(marker.id);
      }, null, marker.type);
    }
    get("panel-toggle").textContent = `标记列表 (${entries.size + areaEntries.size})`;
    get("list-status").textContent = list.childElementCount ? "" :
      loaded ? (query ? "没有匹配的标记" : "暂无标记") : "标记尚未加载";
  }

  search.oninput = () => {
    renderList();
    clearTimeout(searchTimer);
    const cell = cellOrigin(search.value);
    if (!cell) return;
    searchTimer = setTimeout(() => {
      const [x, y] = cell;
      const target = bounds(x, y, x + size, y + size);
      clearTimeout(highlightTimer);
      if (highlight) map.removeLayer(highlight);
      highlight = L.rectangle(target, {
        color: "#ffda74", weight: 2, fillOpacity: 0.22, interactive: false
      }).addTo(map);
      map.closePopup();
      map.flyToBounds(target, { padding: [30, 30], maxZoom: 4, duration: 0.55 });
      highlightTimer = setTimeout(() => map.removeLayer(highlight), 3500);
    }, 250);
  };


  // 标记数据：优先通过 GitHub API 取 main 最新提交号，再按提交号读取 markers.json（按提交号的地址不会是旧版本）。
  // API 失败（限流、网络、被屏蔽）时退回直接读取 markers.json。
  const REPO_API = "https://api.github.com/repos/s70902032-droid/dmz-map";
  const RAW_BASE = "https://raw.githubusercontent.com/s70902032-droid/dmz-map/";
  async function fetchJson(url, headers) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(url, { cache: "no-store", headers, signal: controller.signal });
      if (!response.ok) throw new Error(String(response.status));
      return await response.json();
    } finally {
      clearTimeout(timer);
    }
  }
  async function loadMarkers() {
    try {
      const ref = await fetchJson(REPO_API + "/git/refs/heads/main?t=" + Date.now());
      const sha = ref?.object?.sha;
      if (!/^[0-9a-f]{40}$/.test(sha || "")) throw new Error("sha");
      const data = await fetchJson(RAW_BASE + sha + "/markers.json");
      if (!Array.isArray(data?.markers)) throw new Error("markers");
      return data;
    } catch (apiError) {
      try {
        const data = await fetchJson(REPO_API + "/contents/markers.json?ref=main&t=" + Date.now(),
          { Accept: "application/vnd.github.raw+json" });
        if (Array.isArray(data?.markers)) return data;
      } catch { /* 继续退回 */ }
      const data = await fetchJson("./markers.json?t=" + Date.now());
      return data;
    }
  }

  async function load() {
    const current = ++request;
    try {
      const data = await loadMarkers();
      if (!Array.isArray(data?.markers)) throw new Error("markers");
      if (current !== request) return;
      const valid = new Map();
      for (const source of data.markers) {
        if (typeof source?.id !== "string" || !source.id || typeof source.name !== "string") continue;
        const grid = typeof source.grid === "string" ? source.grid.trim().toUpperCase() : "";
        const coords = Number.isFinite(source.x) && Number.isFinite(source.y) ? [source.x, source.y] :
          cellOrigin(grid)?.map((coordinate) => coordinate + size / 2);
        if (!coords) continue;
        valid.set(source.id, {
          coords, grid, id: source.id, name: source.name,
          type: Object.prototype.hasOwnProperty.call(types, source.type) ? source.type : "other",
          note: typeof source.note === "string" ? source.note : "",
          updated: typeof source.updated === "string" ? source.updated : "",
          approx: source.approx === true
        });
      }
      let latest;
      for (const marker of valid.values()) {
        if (!latest || marker.updated > latest.updated) latest = marker;
      }
      const open = [...entries.values()].find(({ pin }) => pin.isPopupOpen())?.marker.id;
      layer.clearLayers();
      entries.clear();
      for (const marker of valid.values()) {
        const pin = L.marker(point(...marker.coords), {
          title: marker.name, riseOnHover: true,
          icon: L.divIcon({
            className: `marker-pin marker-${marker.type}${marker === latest ? " marker-latest" : ""}`,
            html: markerSvg(marker.type),
            iconSize: [34, 42], iconAnchor: [17, 40], popupAnchor: [0, -38]
          })
        }).bindPopup(() => popupContent(marker), { maxHeight: 180 }).addTo(layer);
        pin.getElement().setAttribute("aria-label", marker.name);
        pin.on("popupopen", ({ popup }) => {
          if (selected() !== marker.id) setHash(marker.id);
          popup.getElement().querySelector(".leaflet-popup-close-button").setAttribute("aria-label", "关闭弹窗");
        });
        entries.set(marker.id, { marker, pin });
      }
      areaLayer.clearLayers();
      areaEntries.clear();
      categories = new Map((Array.isArray(data.categories) ? data.categories : [])
        .filter((item) => item && typeof item.id === "string" && typeof item.name === "string" &&
          typeof item.color === "string" && /^#[0-9a-f]{6}$/i.test(item.color))
        .map((item) => [item.id, item]));
      materials = new Map((Array.isArray(data.materials) ? data.materials : [])
        .filter((item) => item && typeof item.id === "string" && typeof item.name === "string")
        .map((item) => [item.id, item]));
      if ((areaFilter.kind === "category" && !categories.has(areaFilter.id)) ||
          (areaFilter.kind === "material" && !materials.has(areaFilter.id))) areaFilter = { kind: "all" };
      for (const src of Array.isArray(data.areas) ? data.areas : []) {
        if (!src || typeof src.id !== "string" || !src.id || typeof src.name !== "string") continue;
        const built = buildArea(src);
        if (!built) continue;
        const area = {
          id: src.id, name: src.name, type: built.type,
          category: src.category, items: Array.isArray(src.items) ? src.items.filter((item) => typeof item === "string") : [],
          grid: typeof src.grid === "string" ? src.grid.trim().toUpperCase() : "",
          note: typeof src.note === "string" ? src.note : "",
          updated: typeof src.updated === "string" ? src.updated : "",
          approx: src.approx === true
        };
        const xs = built.pts.map((p) => p[0]), ys = built.pts.map((p) => p[1]);
        const b = bounds(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys));
        for (const l of built.layers) {
          l.bindPopup(() => areaPopup(area), { maxHeight: 220 }).addTo(areaLayer);
          l.on("popupopen", () => {
            if (selected() !== area.id) setHash(area.id);
          });
        }
        const label = L.marker(b.getCenter(), {
          pane: "gridLabels", interactive: false, keyboard: false,
          icon: L.divIcon({ className: "area-label", html: "", iconSize: [0, 0] })
        });
        areaEntries.set(area.id, { area, layers: built.layers, label, bounds: b, color: built.color });
      }
      updateAreaVisibility();
      renderCategories();
      if (!loaded) focus(selected());
      else if (open) entries.get(open)?.pin.openPopup();
      const sig = JSON.stringify([data.markers, data.areas, data.categories, data.materials]);
      if (signature !== null && sig !== signature) {
        const toast = get("toast");
        clearTimeout(toastTimer);
        toast.textContent = `标记已更新：${entries.size} 个标记，${areaEntries.size} 个区域`;
        toast.hidden = false;
        toast.classList.remove("toast-error");
        toastTimer = setTimeout(() => { toast.hidden = true; }, 3500);
      }
      signature = sig;
      loaded = true;
      renderList();
    } catch {
      if (current !== request) return;
      clearTimeout(toastTimer);
      const toast = get("toast");
      toast.textContent = "标记加载失败，请检查连接后点击刷新。";
      toast.classList.add("toast-error");
      toast.hidden = false;
      toastTimer = setTimeout(() => { toast.hidden = true; }, 4500);
    }
  }

  get("category-toggle").onclick = () => {
    setDrawer(true);
    get("category-close").focus();
  };
  get("category-close").onclick = () => {
    setDrawer(false);
    get("category-toggle").focus();
  };
  get("category-drawer").onkeydown = (event) => {
    if (event.key === "Escape") get("category-close").click();
  };
  get("category-all").onclick = get("category-clear").onclick = get("drawer-clear").onclick =
    () => setAreaFilter("all");
  get("category-none").onclick = () => setAreaFilter("none");
  map.on("click", () => {
    if (matchMedia("(max-width: 600px)").matches) setDrawer(false);
  });

  get("marker-panel").hidden = false;
  get("panel-toggle").onclick = () => setPanel(get("panel-body").hidden);
  get("refresh").onclick = load;
  get("list-button").onclick = () => setPanel(get("panel-body").hidden);
  get("sheet-close").onclick = () => setPanel(false);
  get("legend-toggle").onclick = () => {
    const box = get("legend");
    box.hidden = !box.hidden;
    get("legend-toggle").setAttribute("aria-expanded", String(!box.hidden));
  };
  for (const chip of document.querySelectorAll(".chip")) {
    chip.onclick = () => {
      filter = chip.dataset.filter;
      for (const c of document.querySelectorAll(".chip")) {
        c.classList.toggle("active", c === chip);
        c.setAttribute("aria-pressed", String(c === chip));
      }
      renderList();
    };
  }
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) load();
  });
  window.addEventListener("hashchange", () => focus(selected()));
  map.on("moveend", updateAreaLabels);
  renderList();
  load();
}

init();
