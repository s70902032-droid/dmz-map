"use strict";

const get = (id) => document.getElementById(id);
const types = { key: "钥匙", boss: "BOSS", item: "物品", other: "其他" };
const columns = "ABCDEFGHIJ";
const originX = 710, originY = 990, size = 268;

function cellOrigin(grid) {
  const match = /^([A-J])([1-9])$/i.exec(grid.trim());
  return match ? [originX + columns.indexOf(match[1].toUpperCase()) * size,
    originY + (Number(match[2]) - 1) * size] : undefined;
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
  const refit = () => { map.invalidateSize(); map.fitBounds(bounds(600, 760, 3480, 3560)); };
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
  for (const column of columns) {
    for (let row = 1; row <= 9; row++) {
      const label = column + row;
      L.marker(point(...cellOrigin(label)), {
        pane: "gridLabels", interactive: false, keyboard: false,
        icon: L.divIcon({ className: "grid-label", html: label, iconSize: [20, 12], iconAnchor: [-2, -1] })
      }).addTo(grid);
    }
  }
  get("grid-toggle").onclick = () => {
    if (map.hasLayer(grid)) map.removeLayer(grid);
    else map.addLayer(grid);
    get("grid-toggle").setAttribute("aria-pressed", String(map.hasLayer(grid)));
  };

  const layer = L.layerGroup().addTo(map);
  const entries = new Map();
  const search = get("search");
  let loaded = false, request = 0, toastTimer, searchTimer, highlightTimer, highlight;

  function setPanel(open) {
    get("panel-body").hidden = !open;
    get("panel-toggle").setAttribute("aria-expanded", String(open));
  }
  const selected = () => new URLSearchParams(location.hash.slice(1)).get("marker");
  function focus(id) {
    const cell = /^([A-J])([1-9])$/i.exec(location.hash.slice(1));
    if (!id && cell) {
      const c = cell[1].toUpperCase().charCodeAt(0) - 65, r = +cell[2] - 1;
      map.flyTo(point(710 + 268 * (c + 0.5), 990 + 268 * (r + 0.5)), 2.5, { duration: 0.55 });
      return;
    }
    const entry = entries.get(id);
    if (!entry) return;
    map.closePopup();
    map.flyTo(entry.pin.getLatLng(), 3, { duration: 0.55 });
    const popup = entry.pin.getPopup();
    popup.options.autoPan = false;
    entry.pin.openPopup();
    popup.options.autoPan = true;
  }

  function popupContent(marker) {
    const content = document.createElement("div");
    content.className = "marker-popup";
    const name = document.createElement("strong");
    name.textContent = marker.name;
    content.append(name);
    const details = [
      `网格：${marker.grid || "—"} · ${types[marker.type]}`,
      marker.approx ? "⚠ 约略位置，仅供参考" : "",
      marker.note,
      `更新日期：${marker.updated || "—"}`
    ];
    for (const detail of details.filter(Boolean)) {
      const line = document.createElement("p");
      line.textContent = detail;
      content.append(line);
    }
    return content;
  }

  function renderList() {
    const query = search.value.trim().toLowerCase();
    const list = get("marker-list");
    list.replaceChildren();
    for (const { marker } of entries.values()) {
      if (![marker.name, marker.grid, marker.note].some((field) => field.toLowerCase().includes(query))) continue;
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = marker.name;
      const meta = document.createElement("small");
      meta.textContent = [marker.grid, types[marker.type]].filter(Boolean).join(" · ");
      button.append(meta);
      button.onclick = () => {
        if (matchMedia("(max-width: 600px)").matches) setPanel(false);
        focus(marker.id);
      };
      item.append(button);
      list.append(item);
    }
    get("panel-toggle").textContent = `标记列表 (${entries.size})`;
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
          updated: typeof source.updated === "string" ? source.updated : ""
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
            iconSize: [32, 32], iconAnchor: [16, 16], popupAnchor: [0, -17]
          })
        }).bindPopup(() => popupContent(marker), { maxHeight: 180 }).addTo(layer);
        pin.getElement().setAttribute("aria-label", marker.name);
        pin.on("popupopen", ({ popup }) => {
          if (selected() !== marker.id) history.replaceState(null, "", `#marker=${encodeURIComponent(marker.id)}`);
          popup.getElement().querySelector(".leaflet-popup-close-button").setAttribute("aria-label", "关闭弹窗");
        });
        entries.set(marker.id, { marker, pin });
      }
      if (!loaded) focus(selected());
      else if (open) entries.get(open)?.pin.openPopup();
      loaded = true;
      renderList();
    } catch {
      if (current !== request) return;
      clearTimeout(toastTimer);
      const toast = get("toast");
      toast.textContent = "标记加载失败，请检查连接后点击刷新。";
      toast.hidden = false;
      toastTimer = setTimeout(() => { toast.hidden = true; }, 4500);
    }
  }

  get("marker-panel").hidden = false;
  get("panel-toggle").onclick = () => setPanel(get("panel-body").hidden);
  get("refresh").onclick = load;
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) load();
  });
  window.addEventListener("hashchange", () => focus(selected()));
  renderList();
  load();
}

init();
