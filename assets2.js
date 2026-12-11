"use strict";
// 资源加载：本地运行时直接读取 tiles/ 与 icons/；
// 通过只提供仓库文本文件的镜像（如 raw.githack.com）访问时，从 binary/*.b64 解码出瓦片和图标。
window.DMZ_ASSETS = (async () => {
  const cache = new Map();
  async function cached(key, loader) {
    try {
      const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error("idb timeout")), 3000));
      const db = await Promise.race([timeout, new Promise((res, rej) => { const r = indexedDB.open("dmz-map-assets", 1);
        r.onupgradeneeded = () => r.result.createObjectStore("a"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); })]);
      const hit = await new Promise((res) => { const t = db.transaction("a").objectStore("a").get(key); t.onsuccess = () => res(t.result); t.onerror = () => res(null); });
      if (hit) return hit;
      const val = await loader();
      await new Promise((res) => { const t = db.transaction("a", "readwrite").objectStore("a").put(val, key); t.onsuccess = res; t.onerror = res; });
      return val;
    } catch { return loader(); }
  }
  async function loadArchive(name) {
    const res = await fetch("./binary/" + name, { cache: "default" });
    if (!res.ok) throw new Error(name + " " + res.status);
    let buf = await res.arrayBuffer();
    const head = new Uint8Array(buf);
    if (head[0] === 0x1f && head[1] === 0x8b) {
      buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    }
    const text = new TextDecoder().decode(buf).replace(/\s+/g, "");
    const bin = atob(text);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const files = new Map();
    const dec = new TextDecoder();
    for (let off = 0; off + 512 <= bytes.length;) {
      const h = bytes.subarray(off, off + 512);
      if (h.every(b => b === 0)) break;
      let name2 = dec.decode(h.subarray(0, 100)).replace(/\0.*$/, "");
      const prefix = dec.decode(h.subarray(345, 500)).replace(/\0.*$/, "");
      if (prefix) name2 = prefix + "/" + name2;
      const size = parseInt(dec.decode(h.subarray(124, 136)).replace(/\0.*$/, "").trim() || "0", 8);
      const type = String.fromCharCode(h[156]);
      if (type === "0" || type === "\0") {
        const data = bytes.slice(off + 512, off + 512 + size);
        const mime = name2.endsWith(".webp") ? "image/webp" : "image/png";
        files.set(name2.replace(/^\.\//, ""), new Blob([data], { type: mime }));
      }
      off += 512 + Math.ceil(size / 512) * 512;
    }
    return files;
  }
  const probe = await fetch("./tiles/0/0/0.webp", { method: "GET", cache: "no-store" }).catch(() => null);
  let local = false;
  if (probe && probe.ok && (probe.headers.get("content-type") || "").startsWith("image/")) local = true;
  let tiles = null, icons = null;
  if (!local) {
    tiles = await cached("tiles-v1", () => loadArchive("tiles.tar.b64"));
    icons = await cached("icons-v1", () => loadArchive("icons.tar.b64")).catch(() => null);
  }
  function url(path, fallbackLocal) {
    const key = path.replace(/^\.\//, "");
    if (cache.has(key)) return cache.get(key);
    let u = null;
    if (tiles && tiles.has(key)) u = URL.createObjectURL(tiles.get(key));
    else if (icons && icons.has(key)) u = URL.createObjectURL(icons.get(key));
    else u = fallbackLocal;
    cache.set(key, u);
    return u;
  }
  if (!local && icons) {
    for (const sel of ['link[rel="icon"]', 'link[rel="apple-touch-icon"]']) {
      const el = document.querySelector(sel);
      if (el) el.href = url(el.getAttribute("href"), el.getAttribute("href"));
    }
    try {
      const m = await (await fetch("./manifest.webmanifest")).json().catch(async () => JSON.parse(await (await fetch("./manifest.webmanifest")).text()));
      m.start_url = location.href.split("#")[0];
      m.scope = "./";
      m.icons = (m.icons || []).map(i => Object.assign({}, i, { src: url(i.src, i.src) }));
      const link = document.querySelector('link[rel="manifest"]');
      if (link) link.href = URL.createObjectURL(new Blob([JSON.stringify(m)], { type: "application/manifest+json" }));
    } catch (e) { /* 清单不可用时忽略 */ }
  }
  return { local, url };
})();
