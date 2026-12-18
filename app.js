"use strict";

// Test de impresión para window.KioskPrint (ver docs/printing.md). Vanilla JS, sin dependencias.

const $ = (s, r = document) => r.querySelector(s);
const h = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

let uid = 0;
const state = { items: [], cut: "", feed: "", paper: 384 };

// ---------- Esquema de campos por tipo ----------
const TRI = [["", "(heredar)"], ["true", "Sí"], ["false", "No"]];
const ALIGN = [["", "(heredar)"], ["left", "Izquierda"], ["center", "Centro"], ["right", "Derecha"]];
const FONT = [["", "(heredar)"], ["A", "A (12×24)"], ["B", "B (9×17)"]];
const SIZE = [["", "—"], ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => [String(n), String(n)])];

const STYLE_FIELDS = [
  { k: "align", label: "Alineación", kind: "select", options: ALIGN },
  { k: "bold", label: "Negrita", kind: "select", options: TRI },
  { k: "underline", label: "Subrayado", kind: "select", options: TRI },
  { k: "invert", label: "Invertido", kind: "select", options: TRI },
  { k: "font", label: "Fuente", kind: "select", options: FONT },
  { k: "sizeW", label: "Ancho (1-8)", kind: "select", options: SIZE },
  { k: "sizeH", label: "Alto (1-8)", kind: "select", options: SIZE },
];

const SCHEMA = {
  text: [{ k: "text", label: "Texto", kind: "area", wide: true }, ...STYLE_FIELDS,
    { k: "newline", label: "Salto de línea al final", kind: "check" }],
  style: [...STYLE_FIELDS, { k: "reset", label: "reset (borra estilos previos)", kind: "check" }],
  image: [
    { k: "src", label: "Imagen", kind: "image", wide: true },
    { k: "align", label: "Alineación", kind: "select", options: ALIGN },
    { k: "width", label: "Ancho (puntos o 50%)", kind: "text", ph: "natural" },
    { k: "dither", label: "Dither (tramado)", kind: "check" },
  ],
  qr: [
    { k: "data", label: "Contenido", kind: "area", wide: true },
    { k: "size", label: "Tamaño módulo (1-16)", kind: "num", min: 1, max: 16, ph: "6" },
    { k: "align", label: "Alineación", kind: "select", options: ALIGN },
    { k: "ecc", label: "Corrección (ecc)", kind: "select", options: [["", "M (def.)"], ["L", "L"], ["M", "M"], ["Q", "Q"], ["H", "H"]] },
    { k: "mode", label: "Modo", kind: "select", options: [["", "(según ajustes)"], ["raster", "raster"], ["native", "native"]] },
  ],
  feed: [{ k: "lines", label: "Líneas", kind: "num", min: 0, max: 50, ph: "1" }],
  line: [{ k: "char", label: "Carácter", kind: "text", ph: "-" }],
};
const TITLES = { text: "Texto", style: "Estilo (defaults)", image: "Imagen", qr: "QR", feed: "Salto", line: "Línea" };

function defaults(type) {
  const base = { id: ++uid, type };
  if (type === "text") return { ...base, text: "", newline: true };
  if (type === "style") return { ...base, reset: false };
  if (type === "image") return { ...base, src: "", dither: true };
  if (type === "qr") return { ...base, data: "https://example.com" };
  return base;
}
const mk = (type, props) => Object.assign(defaults(type), props || {});

// ---------- Estado -> petición ----------
const triVal = (v) => (v === "true" ? true : v === "false" ? false : undefined);

function addStyle(o, it) {
  if (it.align) o.align = it.align;
  for (const k of ["bold", "underline", "invert"]) {
    const v = triVal(it[k]);
    if (v !== undefined) o[k] = v;
  }
  if (it.font) o.font = it.font;
  if (it.sizeW || it.sizeH) {
    const w = Number(it.sizeW || 1), hh = Number(it.sizeH || 1);
    o.size = w === hh ? w : { w, h: hh };
  }
}

function toRequestItem(it) {
  const o = { type: it.type };
  switch (it.type) {
    case "text":
      o.text = it.text || "";
      addStyle(o, it);
      if (it.newline === false) o.newline = false;
      break;
    case "style":
      addStyle(o, it);
      if (it.reset) o.reset = true;
      break;
    case "image":
      o.src = it.src || "";
      if (it.align) o.align = it.align;
      if (it.width) o.width = /^\d+$/.test(it.width.trim()) ? Number(it.width) : it.width.trim();
      if (it.dither === false) o.dither = false;
      break;
    case "qr":
      o.data = it.data || "";
      if (it.size !== undefined && it.size !== "") o.size = Number(it.size);
      if (it.align) o.align = it.align;
      if (it.ecc) o.ecc = it.ecc;
      if (it.mode) o.mode = it.mode;
      break;
    case "feed":
      if (it.lines !== undefined && it.lines !== "") o.lines = Number(it.lines);
      break;
    case "line":
      if (it.char) o.char = it.char;
      break;
  }
  return o;
}

function buildRequest() {
  const req = { items: state.items.map(toRequestItem) };
  if (state.cut) req.cut = state.cut;
  if (state.feed !== "") req.feed = Number(state.feed);
  return req;
}

// ---------- Editor ----------
function fieldHtml(it, f) {
  const id = `f${it.id}_${f.k}`;
  const v = it[f.k];
  const cls = f.wide ? "wide" : "";
  if (f.kind === "check") {
    const checked = f.k === "reset" ? !!v : v !== false;
    return `<label class="chk ${cls}"><input type="checkbox" data-k="${f.k}" ${checked ? "checked" : ""}> ${h(f.label)}</label>`;
  }
  let control;
  if (f.kind === "area") control = `<textarea id="${id}" data-k="${f.k}" rows="${f.k === "text" ? 2 : 2}">${h(v || "")}</textarea>`;
  else if (f.kind === "select")
    control = `<select id="${id}" data-k="${f.k}">${f.options.map(([val, lab]) => `<option value="${val}" ${String(v || "") === val ? "selected" : ""}>${h(lab)}</option>`).join("")}</select>`;
  else if (f.kind === "num")
    control = `<input id="${id}" type="number" data-k="${f.k}" min="${f.min}" max="${f.max}" placeholder="${f.ph || ""}" value="${h(v ?? "")}">`;
  else if (f.kind === "image") {
    control = `<div class="row">
        <input type="file" accept="image/*" data-file="1">
        <button type="button" data-act="logo">Logo de ejemplo</button>
        <button type="button" data-act="photo">Degradé / foto de ejemplo</button>
      </div>
      <div class="row"><input type="text" data-k="urlTmp" placeholder="https://… URL de la imagen" value="${h(it.urlTmp || "")}" style="flex:1;min-width:180px">
        <button type="button" data-act="url">Cargar URL</button></div>
      ${v ? `<img class="thumb" src="${h(v)}" alt="">` : `<div class="hint">Sin imagen</div>`}`;
  } else control = `<input id="${id}" type="text" data-k="${f.k}" placeholder="${f.ph || ""}" value="${h(v || "")}">`;
  return `<label class="${cls}">${h(f.label)}${control}</label>`;
}

function cardHtml(it) {
  return `<div class="card" data-id="${it.id}" data-type="${it.type}">
    <div class="card-head"><span class="t">${TITLES[it.type]}</span>
      <button data-act="up" title="Subir">↑</button><button data-act="down" title="Bajar">↓</button>
      <button data-act="dup" title="Duplicar">⧉</button><button data-act="del" title="Quitar">✕</button></div>
    <div class="grid">${SCHEMA[it.type].map((f) => fieldHtml(it, f)).join("")}</div></div>`;
}

function renderItems() {
  const box = $("#items");
  box.innerHTML = state.items.length ? state.items.map(cardHtml).join("") : `<div class="empty">Sin ítems. Agregá uno con los botones de arriba.</div>`;
  refresh();
}

function refresh() {
  const req = buildRequest();
  $("#json").textContent = JSON.stringify(req, (k, v) => (typeof v === "string" && v.startsWith("data:") ? `${v.slice(0, 30)}…(${v.length} car.)` : v), 2);
  renderPreview();
  try { localStorage.setItem("kp-test", JSON.stringify(state)); } catch (e) { /* imágenes grandes: no se guarda */ }
}

const findItem = (el) => {
  const card = el.closest(".card");
  return card ? state.items.find((i) => i.id === Number(card.dataset.id)) : null;
};

$("#items").addEventListener("input", onField);
$("#items").addEventListener("change", (e) => {
  onField(e);
  if (e.target.dataset.file) loadFile(e.target);
});
function onField(e) {
  const t = e.target, it = findItem(t);
  if (!it || !t.dataset.k) return;
  it[t.dataset.k] = t.type === "checkbox" ? t.checked : t.value;
  refresh();
}

$("#items").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-act]");
  if (!b) return;
  const it = findItem(b);
  const idx = state.items.indexOf(it);
  switch (b.dataset.act) {
    case "up": if (idx > 0) [state.items[idx - 1], state.items[idx]] = [it, state.items[idx - 1]]; break;
    case "down": if (idx < state.items.length - 1) [state.items[idx + 1], state.items[idx]] = [it, state.items[idx + 1]]; break;
    case "dup": state.items.splice(idx + 1, 0, { ...it, id: ++uid }); break;
    case "del": state.items.splice(idx, 1); break;
    case "logo": it.src = sampleLogo(); break;
    case "photo": it.src = samplePhoto(); break;
    case "url": loadUrl(it); return;
  }
  renderItems();
});

document.querySelectorAll("[data-add]").forEach((b) =>
  b.addEventListener("click", () => {
    state.items.push(defaults(b.dataset.add));
    renderItems();
    $("#items").lastElementChild.scrollIntoView({ block: "nearest", behavior: "smooth" });
  })
);

// ---------- Imágenes ----------
function loadFile(input) {
  const it = findItem(input), file = input.files && input.files[0];
  if (file) loadBlob(it, file);
}

async function loadUrl(it) {
  const url = (it.urlTmp || "").trim();
  if (!url) { log("err", "Escribí la URL de la imagen"); return; }
  log("info", "Descargando " + url + " …");
  try {
    const res = await fetch(url, { mode: "cors" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    loadBlob(it, await res.blob());
  } catch (e) {
    log("err", "No se pudo cargar la imagen (" + e.message + "). El servidor debe permitir CORS; si no, probá con una imagen de GitHub Pages / raw.githubusercontent.com o un data URL.");
  }
}

function loadBlob(it, file) {
  const fr = new FileReader();
  fr.onload = () => {
    const img = new Image();
    img.onload = () => {
      const max = 1024, k = Math.min(1, max / img.width);
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.width * k));
      c.height = Math.max(1, Math.round(img.height * k));
      const g = c.getContext("2d");
      g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      it.src = c.toDataURL("image/png");
      renderItems();
    };
    img.onerror = () => log("err", "El archivo no es una imagen válida");
    img.src = fr.result;
  };
  fr.readAsDataURL(file);
}

function sampleLogo() {
  const c = document.createElement("canvas");
  c.width = 300; c.height = 120;
  const g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, 300, 120);
  g.fillStyle = "#000";
  g.beginPath(); g.arc(60, 60, 48, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#fff"; g.font = "bold 56px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText("K", 60, 64);
  g.fillStyle = "#000"; g.textAlign = "left"; g.font = "bold 38px sans-serif"; g.fillText("KIOSK", 125, 45);
  g.font = "22px sans-serif"; g.fillText("test logo", 127, 85);
  g.lineWidth = 4; g.strokeRect(2, 2, 296, 116);
  return c.toDataURL("image/png");
}

function samplePhoto() {
  const c = document.createElement("canvas");
  c.width = 384; c.height = 200;
  const g = c.getContext("2d");
  const grad = g.createLinearGradient(0, 0, 384, 0);
  grad.addColorStop(0, "#000"); grad.addColorStop(1, "#fff");
  g.fillStyle = grad; g.fillRect(0, 0, 384, 100);
  const rad = g.createRadialGradient(192, 150, 5, 192, 150, 60);
  rad.addColorStop(0, "#fff"); rad.addColorStop(1, "#222");
  g.fillStyle = rad; g.fillRect(0, 100, 384, 100);
  return c.toDataURL("image/png");
}

// ---------- Vista previa aproximada ----------
function mergeStyle(base, it) {
  const s = { ...base };
  for (const k of ["align", "font"]) if (it[k]) s[k] = it[k];
  for (const k of ["bold", "underline", "invert"]) { const v = triVal(it[k]); if (v !== undefined) s[k] = v; }
  if (it.sizeW || it.sizeH) { s.w = Number(it.sizeW || 1); s.h = Number(it.sizeH || 1); }
  return s;
}
const BASE = { align: "left", bold: false, underline: false, invert: false, font: "A", w: 1, h: 1 };
const cell = (s) => (s.font === "B" ? { cw: 9 * s.w, ch: 17 * s.h, fw: 9 } : { cw: 12 * s.w, ch: 24 * s.h, fw: 12 });

function charHtml(c, s) {
  const { cw, ch, fw } = cell(s);
  const fs = (fw / 0.6) * s.w;
  const cls = "pc" + (s.bold ? " b" : "") + (s.underline ? " u" : "") + (s.invert ? " inv" : "");
  return `<span class="${cls}" style="width:${cw}px;height:${ch}px"><i style="font-size:${fs}px;transform:translateX(-50%) scale(1,${s.h / s.w})">${h(c)}</i></span>`;
}

function fakeQr(data, size, ecc) {
  const n = 25, px = Math.max(1, Math.min(16, Number(size) || 6));
  const c = document.createElement("canvas");
  c.width = c.height = n * px;
  const g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  let seed = 7 + String(ecc).length;
  for (const ch of String(data)) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  g.fillStyle = "#000";
  const finder = (x, y) => { g.fillRect(x * px, y * px, 7 * px, 7 * px); g.fillStyle = "#fff"; g.fillRect((x + 1) * px, (y + 1) * px, 5 * px, 5 * px); g.fillStyle = "#000"; g.fillRect((x + 2) * px, (y + 2) * px, 3 * px, 3 * px); };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const inF = (x < 8 && y < 8) || (x >= n - 8 && y < 8) || (x < 8 && y >= n - 8);
    if (!inF && rnd() > 0.5) g.fillRect(x * px, y * px, px, px);
  }
  g.fillStyle = "#fff"; g.fillRect(0, 0, 8 * px, 8 * px); g.fillRect((n - 8) * px, 0, 8 * px, 8 * px); g.fillRect(0, (n - 8) * px, 8 * px, 8 * px);
  g.fillStyle = "#000"; finder(0, 0); finder(n - 7, 0); finder(0, n - 7);
  return c;
}

function renderPreview() {
  const paper = state.paper;
  const view = $("#paper-view");
  view.style.width = paper + "px";
  const out = [];
  let def = { ...BASE };
  let line = []; // [{c, s}]
  let used = 0;

  const flush = () => {
    if (!line.length) return;
    const al = line[0].s.align;
    out.push(`<div class="pl ${al}">${line.map((p) => charHtml(p.c, p.s)).join("")}</div>`);
    line = []; used = 0;
  };
  const blank = (dots) => out.push(`<div style="height:${dots}px"></div>`);
  const lineHeight = () => 24;

  for (const it of state.items) {
    if (it.type === "style") {
      def = mergeStyle(it.reset ? { ...BASE } : def, it);
    } else if (it.type === "text") {
      const s = mergeStyle(def, it);
      const parts = String(it.text || "").split("\n");
      parts.forEach((part, pi) => {
        for (const c of part) {
          const { cw } = cell(s);
          if (used + cw > paper) flush();
          line.push({ c, s }); used += cw;
        }
        const last = pi === parts.length - 1;
        if (!last || it.newline !== false) {
          if (!line.length) blank(cell(s).ch); else flush();
        }
      });
    } else if (it.type === "line") {
      flush();
      const s = def, { cw } = cell(s), n = Math.floor(paper / cw), ch = (it.char || "-")[0];
      out.push(`<div class="pl left">${Array.from({ length: n }, () => charHtml(ch, s)).join("")}</div>`);
    } else if (it.type === "feed") {
      flush();
      const n = it.lines === undefined || it.lines === "" ? 1 : Number(it.lines);
      blank(n * lineHeight());
    } else if (it.type === "image") {
      flush();
      if (!it.src) { out.push(`<div class="pblock left" style="padding:4px;color:#c62828;font:12px system-ui">[imagen sin definir]</div>`); continue; }
      let style = "";
      const w = (it.width || "").trim();
      if (/^\d+$/.test(w)) style = `width:${Math.min(Number(w), paper)}px`;
      else if (/^\d+(\.\d+)?%$/.test(w)) style = `width:${(parseFloat(w) / 100) * paper}px`;
      else style = `max-width:${paper}px`;
      const al = it.align || def.align;
      out.push(`<div class="pblock ${al}"><img src="${h(it.src)}" style="${style};${it.dither === false ? "filter:grayscale(1) contrast(100)" : "filter:grayscale(1)"}" alt=""></div>`);
    } else if (it.type === "qr") {
      flush();
      const al = it.align || def.align;
      const c = fakeQr(it.data, it.size, it.ecc || "M");
      c.style.maxWidth = paper + "px";
      out.push({ qr: c, al });
    }
  }
  flush();

  view.innerHTML = out.map((o) => (typeof o === "string" ? o : `<div class="pblock ${o.al}" data-slot></div>`)).join("");
  const slots = view.querySelectorAll("[data-slot]");
  out.filter((o) => typeof o !== "string").forEach((o, i) => slots[i].appendChild(o.qr));
  if (!state.items.length) view.innerHTML = `<div class="empty">Vacío</div>`;
  const cutLabel = state.cut || "según ajustes";
  view.insertAdjacentHTML("beforeend", `<div class="pcut">✂ corte: ${h(cutLabel)}</div>`);
}

// ---------- Ejemplos ----------
const T = (text, p) => mk("text", { text, ...p });
const PRESETS = {
  "Ticket de turno (docs)": () => ({
    items: [
      mk("image", { src: sampleLogo(), align: "center", width: "60%", dither: false }),
      T("BIENVENIDO", { align: "center", sizeW: "2", sizeH: "2", bold: "true" }),
      T("SU TURNO ES EL"),
      T("A-123", { align: "center", sizeW: "5", sizeH: "5", bold: "true" }),
      T("14:32", { align: "center", font: "B" }),
      mk("line"),
      mk("qr", { data: "https://example.com/t/A123", align: "center", size: "6" }),
    ],
  }),
  "Formatos de texto": () => ({
    items: [
      T("Normal"), T("Negrita", { bold: "true" }), T("Subrayado", { underline: "true" }),
      T(" Invertido ", { invert: "true" }), T("Fuente B", { font: "B" }),
      T("Negrita + subrayado + invertido", { bold: "true", underline: "true", invert: "true" }),
      mk("line"),
      T("Mezcla en una línea: ", { newline: false }),
      T("NEGRITA", { bold: "true", newline: false }),
      T(" y ", { newline: false }),
      T("subrayado", { underline: "true" }),
    ],
  }),
  "Tamaños 1 a 8": () => ({
    items: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => T("Tam " + n, { sizeW: String(n), sizeH: String(n) }))
      .concat([T("Ancho 3 alto 1", { sizeW: "3", sizeH: "1" }), T("Ancho 1 alto 3", { sizeW: "1", sizeH: "3" })]),
  }),
  "Alineaciones": () => ({
    items: [
      T("Izquierda", { align: "left" }), T("Centro", { align: "center" }), T("Derecha", { align: "right" }),
      mk("line", { char: "=" }),
      mk("qr", { data: "izq", align: "left", size: "4" }),
      mk("qr", { data: "centro", align: "center", size: "4" }),
      mk("qr", { data: "der", align: "right", size: "4" }),
      mk("image", { src: sampleLogo(), align: "left", width: "40%" }),
      mk("image", { src: sampleLogo(), align: "center", width: "40%" }),
      mk("image", { src: sampleLogo(), align: "right", width: "40%" }),
    ],
  }),
  "Bloque Estilo (defaults)": () => ({
    items: [
      mk("style", { align: "center", bold: "true", sizeW: "2", sizeH: "2" }),
      T("Todo centrado, negrita, x2"), T("Segunda línea igual"),
      mk("style", { reset: true }),
      T("Después del reset: normal"),
    ],
  }),
  "Acentos y símbolos": () => ({ items: [T("áéíóú ÁÉÍÓÚ ñ Ñ ü ¿ ¡ € $ % & @ #"), T("Ñandú, camión, corazón, pingüino")] }),
  "QR: tamaños, ecc y modos": () => ({
    items: [
      ...["L", "M", "Q", "H"].map((e) => [T("ecc " + e), mk("qr", { data: "https://example.com/ecc-" + e, ecc: e, size: "4", align: "center" })]).flat(),
      T("Tamaño 10, raster"), mk("qr", { data: "tamaño 10", size: "10", mode: "raster", align: "center" }),
      T("Tamaño 6, native"), mk("qr", { data: "modo native", size: "6", mode: "native", align: "center" }),
    ],
  }),
  "Imágenes: dither y anchos": () => ({
    items: [
      T("Foto con dither"), mk("image", { src: samplePhoto(), dither: true }),
      T("Foto sin dither"), mk("image", { src: samplePhoto(), dither: false }),
      T("Ancho 200 puntos"), mk("image", { src: sampleLogo(), width: "200" }),
      T("Ancho 100%"), mk("image", { src: sampleLogo(), width: "100%" }),
    ],
  }),
};
for (const name of Object.keys(PRESETS)) $("#preset").insertAdjacentHTML("beforeend", `<option>${h(name)}</option>`);
$("#preset").addEventListener("change", (e) => {
  const p = PRESETS[e.target.value];
  if (!p) return;
  state.items = p().items;
  e.target.value = "";
  renderItems();
});
$("#clearAll").addEventListener("click", () => { state.items = []; renderItems(); });

// ---------- Opciones del trabajo ----------
$("#cut").addEventListener("change", (e) => { state.cut = e.target.value; refresh(); });
$("#feed").addEventListener("input", (e) => { state.feed = e.target.value; refresh(); });
$("#paper").addEventListener("change", (e) => { state.paper = Number(e.target.value); refresh(); });

// ---------- Importar / copiar ----------
$("#btnCopy").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(JSON.stringify(buildRequest(), null, 2)); log("ok", "JSON copiado"); }
  catch (e) { log("err", "No se pudo copiar: " + e.message); }
});
$("#btnImport").addEventListener("click", () => {
  try {
    const req = JSON.parse($("#importText").value);
    if (!req || !Array.isArray(req.items)) throw new Error("falta el array items");
    state.items = req.items.map(fromRequestItem);
    state.cut = req.cut || ""; state.feed = req.feed === undefined ? "" : String(req.feed);
    $("#cut").value = state.cut; $("#feed").value = state.feed;
    renderItems();
    log("ok", "JSON cargado (" + state.items.length + " ítems)");
  } catch (e) { log("err", "JSON inválido: " + e.message); }
});

function fromRequestItem(r) {
  const it = defaults(r.type in SCHEMA ? r.type : "text");
  for (const k of ["align", "font", "text", "src", "data", "ecc", "mode", "char"]) if (r[k] !== undefined) it[k] = String(r[k]);
  for (const k of ["bold", "underline", "invert"]) if (typeof r[k] === "boolean") it[k] = String(r[k]);
  if (r.type === "qr" && r.size !== undefined) it.size = String(r.size);
  else if (r.size !== undefined && typeof r.size === "object") { it.sizeW = String(r.size.w || ""); it.sizeH = String(r.size.h || ""); }
  else if (r.size !== undefined) { it.sizeW = it.sizeH = String(r.size); }
  if (r.width !== undefined) it.width = String(r.width);
  if (r.lines !== undefined) it.lines = String(r.lines);
  if (r.newline === false) it.newline = false;
  if (r.dither === false) it.dither = false;
  if (r.reset) it.reset = true;
  return it;
}

// ---------- Impresión ----------
function log(kind, msg) {
  const d = document.createElement("div");
  d.className = kind;
  d.textContent = new Date().toLocaleTimeString() + "  " + msg;
  const box = $("#log");
  box.prepend(d);
}

function updateBadge() {
  const b = $("#apiBadge"), on = !!window.KioskPrint;
  b.textContent = on ? "KioskPrint disponible" : "KioskPrint no disponible (¿fuera de la app?)";
  b.className = "badge " + (on ? "ok" : "off");
}

$("#btnPrint").addEventListener("click", async () => {
  if (!window.KioskPrint) { log("err", "window.KioskPrint no existe. Abrí esta página dentro de la app kiosk."); return; }
  const btn = $("#btnPrint");
  btn.disabled = true;
  log("info", "Enviando " + state.items.length + " ítems…");
  try {
    await window.KioskPrint.print(buildRequest());
    log("ok", "Impreso (bytes escritos a la impresora)");
  } catch (e) {
    log("err", (e && e.code ? e.code + ": " : "") + (e && e.message ? e.message : e));
  } finally { btn.disabled = false; }
});

$("#btnStatus").addEventListener("click", async () => {
  if (!window.KioskPrint) { log("err", "window.KioskPrint no existe. Abrí esta página dentro de la app kiosk."); return; }
  try { log("ok", "status: " + JSON.stringify(await window.KioskPrint.status())); }
  catch (e) { log("err", (e && e.code ? e.code + ": " : "") + (e && e.message ? e.message : e)); }
});

window.addEventListener("kioskprintready", updateBadge);
updateBadge();
setTimeout(updateBadge, 1500);

// ---------- Arranque ----------
try {
  const saved = JSON.parse(localStorage.getItem("kp-test") || "null");
  if (saved && Array.isArray(saved.items)) {
    Object.assign(state, saved);
    uid = state.items.reduce((m, i) => Math.max(m, i.id || 0), 0);
    $("#cut").value = state.cut; $("#feed").value = state.feed; $("#paper").value = String(state.paper);
  }
} catch (e) { /* ignorar */ }
if (!state.items.length) state.items = PRESETS["Ticket de turno (docs)"]().items;
renderItems();
