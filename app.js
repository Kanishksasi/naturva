"use strict";
/* Naturva web prototype. Port of the SwiftUI demo. No analytics, no accounts, no uploads.
   Photos are handled in the browser only. The camera feed is never sent anywhere. */

const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } }
};
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const $ = (s, r = document) => r.querySelector(s);
const main = $("#main");

let CONTENT = null, TRAILS = null;
const card = id => CONTENT.cards.find(c => c.id === id);
const state = {
  mode: "skin", flags: {}, example: "unknown", photo: null, tray: [], shown: false, month: new Date().getMonth(),
  stream: null, cam: null
};
const settings = () => store.get("naturva.settings", { demo: true });
const setSetting = (k, v) => { const s = settings(); s[k] = v; store.set("naturva.settings", s); renderBadge(); };

/* ---------- Triage: port of Triage.swift ---------- */
const FLAGS = [
  ["breathingTrouble", "Difficulty breathing"],
  ["throatSwelling", "Swelling of the throat or tongue"],
  ["collapse", "Loss of consciousness or collapse"],
  ["widespreadHives", "Widespread hives"],
  ["possibleSnakebite", "Possible snakebite"],
  ["possibleIngestion", "Possible plant ingestion"],
  ["fever", "Fever"],
  ["chills", "Chills"],
  ["worseningPainOrSwelling", "Pain or swelling is getting worse"],
  ["drainage", "Pus or wound drainage"],
  ["eyeOrFaceReaction", "Reaction on the eyes or face"],
  ["rapidlySpreadingReaction", "Rapidly spreading redness or rash"],
  ["mouthOrGenitalRash", "Rash involving the mouth or genital area"],
  ["widespreadRash", "Rash over a large area"],
  ["severeItching", "Severe itching (pruritus)"],
  ["unsure", "I am not sure what is happening"]
];
const TIERS = [
  { id: "information", title: "Information only", card: "seek-care" },
  { id: "medicalAdvice", title: "Get urgent medical care", card: "urgent-skin" },
  { id: "poisonControl", title: "Call Poison Control now", card: "ingestion" },
  { id: "emergencyDepartment", title: "Go to an emergency room now", card: "plant-emergency" },
  { id: "emergency", title: "Emergency: call 911", card: "emergency" }
];
function evaluate(r, mode) {
  if (r.breathingTrouble || r.throatSwelling || r.collapse || r.widespreadHives || r.possibleSnakebite) return 4;
  if (mode === "contactPlant" && (r.fever || r.eyeOrFaceReaction || r.mouthOrGenitalRash || r.widespreadRash || r.severeItching)) return 3;
  if (r.possibleIngestion) return 2;
  if (r.fever || r.chills || r.rapidlySpreadingReaction || r.worseningPainOrSwelling || r.drainage || r.eyeOrFaceReaction || r.mouthOrGenitalRash || r.widespreadRash || r.severeItching || r.unsure) return 1;
  return 0;
}
const effective = () => ({ ...state.flags, possibleIngestion: !!state.flags.possibleIngestion || state.mode === "ingestionPlant" });

/* ---------- Plant examples (scripted, not based on any photo) ---------- */
const PLANTS = {
  poison_ivy: { title: "Similar to poison ivy", name: "Poison ivy", sci: "Toxicodendron radicans", look: "Virginia creeper and box elder seedlings look similar.", rows: [["Where it is from", "Native to North America."], ["Where it grows", "Woods, trail edges, fences, and stream banks. It grows as a vine or a low shrub."], ["Health effects", "The plant oil can cause an itchy rash with blisters in many people."], ["How contact happens", "Direct skin contact. The oil also spreads on clothes, tools, and pets."]], cardId: "ivy-contact" },
  spurge: { title: "Similar to spurge", name: "Spurge", sci: "Euphorbia species", look: "Many low weeds look similar. Several kinds of spurge grow in Arkansas.", rows: [["Where it is from", "Some kinds are native. Others were brought in."], ["Where it grows", "Lawns, gardens, roadsides, and open ground."], ["Health effects", "The milky sap can irritate skin and eyes."], ["How contact happens", "Sap on the skin or in the eyes."]], cardId: "spurge" },
  unknown: { title: "Unable to identify" },
  multiple: { title: "Multiple plants" }
};

/* ---------- Helpers ---------- */
function sourcesHTML(c) {
  if (!c.sources?.length) return "";
  return `<h3>Sources</h3><ul class="tight">${c.sources.map(s => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a><br><span class="small">Source date: ${esc(s.sourceDate)}</span></li>`).join("")}</ul>`;
}
function cardHTML(c, opts = {}) {
  const draft = c.reviewStatus !== "reviewed" ? `<span class="chip draft">Draft, not clinically reviewed</span>` : `<span class="chip">Reviewed</span>`;
  const panel = c.referencePanel ? `<details class="card"><summary><b>${esc(c.referencePanel.title)}</b></summary><ul class="tight">${c.referencePanel.rows.map(r => `<li>${esc(r)}</li>`).join("")}</ul><p><b>${esc(c.referencePanel.note)}</b></p><p class="small">${esc(c.referencePanel.context)}</p></details>` : "";
  return `<article class="card">${draft}<h2 style="margin-top:8px">${esc(c.title)}</h2><p>${esc(c.summary)}</p>
  ${c.steps?.length ? `<h3>What to do</h3><ul class="tight">${c.steps.map(s => `<li>${esc(s)}</li>`).join("")}</ul>` : ""}
  ${c.warningSigns?.length ? `<h3>Warning signs</h3><ul class="tight">${c.warningSigns.map(s => `<li>${esc(s)}</li>`).join("")}</ul>` : ""}
  ${panel}${sourcesHTML(c)}
  ${opts.save === false ? "" : `<div class="row"><button class="btn secondary" data-save-card="${esc(c.id)}">Save this guide</button></div>`}</article>`;
}
const fmtDate = t => new Date(t).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
function toast(msg) { const d = $("#sheet"); d.innerHTML = `<p>${esc(msg)}</p><form method="dialog"><button class="btn block">OK</button></form>`; d.showModal(); }

/* ---------- Emergency controls ---------- */
const EM = {
  "911": { title: "Call 911", num: "911", tel: "tel:911", text: "Call 911 for trouble breathing, throat or tongue swelling, collapse, or loss of consciousness." },
  poison: { title: "Arkansas Poison Control", num: "1-800-222-1222", tel: "tel:18002221222", text: "Arkansas Poison and Drug Information Center, UAMS. Call about a possible poisoning, plant sap on skin or in the eyes, or a bite or sting." },
  web: { title: "Poison help online", num: "poison.org", url: "https://www.poison.org", text: "This opens the national Poison Control website." }
};
document.addEventListener("click", e => {
  const b = e.target.closest("[data-em]");
  if (!b) return;
  const k = EM[b.dataset.em], demo = settings().demo, d = $("#sheet");
  const action = k.tel ? `<a class="btn danger block" href="${k.tel}">Call ${esc(k.num)}</a>` : `<a class="btn block" href="${k.url}" target="_blank" rel="noopener">Open ${esc(k.num)}</a>`;
  d.innerHTML = `<h2 style="margin-top:0">${esc(k.title)}</h2><p><b>${esc(k.num)}</b></p><p>${esc(k.text)}</p>
   ${demo ? `<p class="card" style="margin:8px 0"><b>Demo Mode is on.</b> No call or website opens from here. In a real emergency, dial 911 on your phone now.</p><button class="btn secondary block" data-demo-off>Turn Demo Mode off</button>` : action}
   <form method="dialog"><button class="btn secondary block">Close</button></form>`;
  d.showModal();
});
document.addEventListener("click", e => {
  if (e.target.closest("[data-demo-off]")) { setSetting("demo", false); $("#sheet").close(); }
  if (e.target.closest("#demoBadge")) location.hash = "#/about";
});
function renderBadge() { const b = $("#demoBadge"), on = settings().demo; b.textContent = on ? "Demo Mode" : "Demo Mode off"; b.classList.toggle("off", !on); }

/* ---------- Saved ---------- */
const savedList = () => store.get("naturva.saved", []);
function saveItem(item) {
  const list = savedList(); list.unshift({ id: crypto.randomUUID?.() || String(Date.now()), date: Date.now(), ...item });
  if (!store.set("naturva.saved", list)) { list.shift(); toast("Could not save. Browser storage is full or blocked. Nothing was saved."); return false; }
  toast("Saved on this device only."); return true;
}
document.addEventListener("click", e => {
  const s = e.target.closest("[data-save-card]");
  if (s) { const c = card(s.dataset.saveCard); saveItem({ kind: "guide", title: c.title, cardId: c.id }); }
  const t = e.target.closest("[data-save-trail]");
  if (t) { const tr = TRAILS.trails.find(x => x.id === t.dataset.saveTrail); saveItem({ kind: "trail", title: tr.name, trailId: tr.id }); }
});

/* ---------- Views ---------- */
const KINDS = {
  tick: ["tick", "Potential tick bite", "Review symptoms and tick bite guidance."],
  skin: ["skin", "Skin rash or insect bite", "Review symptoms and general skin guidance."],
  plant: ["contactPlant", "Plant contact exposure", "Review symptoms and look-alike plant information."],
  swallowed: ["ingestionPlant", "Possible plant ingestion", "Review symptoms. Poison Control is one tap away."]
};
function resetFlow() { state.flags = {}; state.shown = false; state.photo = null; state.tray = []; state.example = "unknown"; }
const ICONS = {"tick": "<circle cx=\"12\" cy=\"13\" r=\"5\"/><path d=\"M12 8V5M8 9L5.5 7M16 9l2.5-2M7 14H4M17 14h3M8.5 17.5L6 20M15.5 17.5L18 20\"/>", "skin": "<path d=\"M12 3c3 4 6 6.5 6 10a6 6 0 0 1-12 0c0-3.500 3-6 6-10z\"/>", "plant": "<path d=\"M5 19c0-8 5-13 14-14 0 9-5 14-13 14M5 19c2-4 5-7 9-9\"/>", "swallow": "<path d=\"M12 4l9 16H3z\"/><path d=\"M12 10v4M12 17h.01\"/>", "plan": "<path d=\"M3 20l6-12 4 7 3-4 5 9z\"/>", "learn": "<path d=\"M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19V5M8 7h7\"/>"};
const ico = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg>`;
function viewHelp() {
  state.kind = null;
  const opts = [
    ...Object.entries(KINDS).map(([k, [m, t, d]]) => ({ href: "#/scan/" + k, i: { tick: "tick", skin: "skin", plant: "plant", swallowed: "swallow" }[k], t, d })),
    { href: "#/before/1", i: "plan", t: "Learn before you go", d: "Plan your trip, then review prevention guidance." }
  ];
  const day = new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
  main.innerHTML = `<section class="hero"><p class="eyebrow">${esc(day)}</p><h1><span>Know before you go.</span><span class="b">Outdoors, with confidence.</span></h1><p class="sub">Quick guidance for ticks, plants, and bites in Arkansas.</p></section>
  <h2 class="sec">What do you need help with?</h2>
  <div class="options">${opts.map((o, n) => `<a class="opt o${n % 3}" href="${o.href}"><span class="ic">${ico(o.i)}</span><span class="tx"><b>${esc(o.t)}</b><span class="s">${esc(o.d)}</span></span></a>`).join("")}</div>`;
}
function viewScan(kind) {
  kind = kind || state.kind; const k = KINDS[kind]; if (!k) return viewHelp();
  state.kind = kind; state.mode = k[0];
  const eff = effective(), tier = state.shown ? evaluate(eff, state.mode) : null;
  main.innerHTML = `<a class="back" href="#/scan">&#8249; Back</a><h1>${esc(k[1])}</h1>
  <h2>Any of these right now?</h2>
  <p class="small">Check anything that applies. Symptoms are checked before anything else is shown.</p>
  <div class="card">${FLAGS.filter(([k2]) => k2 !== "possibleIngestion" || state.mode !== "ingestionPlant").map(([k2, t]) => `<label class="check"><input type="checkbox" data-flag="${k2}" ${state.flags[k2] ? "checked" : ""}><span>${t}</span></label>`).join("")}
  <p class="small">No listed warning sign selected does not mean you do not need care.</p></div>
  ${state.mode === "contactPlant" ? plantPicker() : ""}
  ${state.mode !== "contactPlant" ? cameraBlock() : ""}
  <div class="row"><button class="btn" id="check">Review symptoms and show guidance</button></div>
  <div id="result">${state.shown ? resultHTML(tier) : ""}</div>`;
  bindScan();
}
function plantPicker() {
  return `<h2>Plant look-alike example</h2>
  <p class="small">A plant photo cannot explain a rash. Do not handle a plant in order to photograph it. These are scripted examples, not results from a photo.</p>
  <label class="small" for="ex">Example</label>
  <select id="ex">${Object.entries(PLANTS).map(([k, v]) => `<option value="${k}" ${state.example === k ? "selected" : ""}>${v.title}</option>`).join("")}</select>`;
}
function cameraBlock() {
  const cur = state.photo;
  return `<h2>Photo (optional)</h2>
  <div class="card">
    ${cur ? `<img class="photo" alt="Your captured photo" src="${cur}"><p class="small">Your photo stays in this browser tab and is not uploaded. The optional image check runs on this device.</p>
      <div class="row"><button class="btn secondary" id="again">Scan next</button><button class="btn secondary" id="clearPhoto">Remove photo</button></div>`
      : `<div id="camwrap"><p class="small">Open the camera to frame the area. Hold steady and it captures on its own, or press the shutter.</p>
        <div class="row"><button class="btn" id="openCam">Open camera</button><label class="btn secondary" for="file">Choose a photo</label><input id="file" type="file" accept="image/*" capture="environment" hidden></div></div>`}
    ${state.tray.length ? `<h3>This visit</h3><div class="tray">${state.tray.map((t, i) => `<img data-tray="${i}" class="${t === cur ? "sel" : ""}" alt="Capture ${i + 1}" src="${t}">`).join("")}</div>` : ""}
  </div>`;
}
function resultHTML(tier) {
  const t = TIERS[tier];
  let h = `<section class="card tier t${tier}" role="status"><h2>${esc(t.title)}</h2><p>${tier === 4 ? "Call 911 now. Do not wait for a photo or a plant label." : tier === 3 ? "Go to an emergency room now. Symptoms like these need a clinician." : tier === 2 ? "Call Arkansas Poison Control at 1-800-222-1222 now. Do not wait for a plant label." : tier === 1 ? "These symptoms need assessment by a clinician. Contact one today." : "No listed warning sign was selected. This does not decide whether you need care."}</p>
   ${tier >= 2 ? `<div class="row">${tier === 4 ? `<button class="btn" style="background:#fff;color:#B3261E" data-em="911">Call 911</button>` : ""}<button class="btn" style="background:#fff;color:#B3261E" data-em="poison">Arkansas Poison Control</button></div>` : ""}</section>`;
  h += `<p class="chip scripted">Prototype guidance. Not a clinical assessment.</p>`;
  const ids = [t.card];
  if (tier < 4) {
    if (state.mode === "tick") ids.push("tick-removal", "arkansas-ticks", "alpha-gal", "lyme");
    if (state.mode === "skin" && tier === 0) ids.push("wound-care", "tick-prevention");
    if (state.mode === "contactPlant") { const p = PLANTS[state.example]; ids.push(p.cardId || "ivy-contact"); }
    if (state.mode === "ingestionPlant") ids.push("plant-unknown");
  }
  if (state.mode === "contactPlant" && tier < 4) h += plantResult();
  if (state.photo && state.mode !== "contactPlant") h += `<div class="card"><h3>Your photo</h3>${state.mode === "skin" ? `<p>Skin photos are not analyzed. A photo cannot tell what caused a mark or how serious it is.</p>` : `<p>Optional: see a possible match for this photo. It runs on this device. It is a guess, not a diagnosis.</p><div class="row"><button class="btn secondary" id="analyze">Analyze photo</button></div><div id="mlOut" aria-live="polite"></div>`}
   <label class="check"><input type="checkbox" id="keep"><span>Keep photo with saved result</span></label></div>`;
  h += [...new Set(ids)].map(id => card(id)).filter(Boolean).map(c => cardHTML(c, { save: false })).join("");
  h += `<div class="row"><button class="btn" id="saveResult">Save this result</button></div>`;
  return h;
}
function plantResult() {
  const p = PLANTS[state.example];
  if (!p.name) return `<div class="card"><span class="chip scripted">Scripted example, not based on a photo</span><h2>${esc(p.title)}</h2>
   <p><b>Stay away from the plant until someone confirms what it is.</b></p>
   <p>Take another photo that shows the leaves, stem, flowers, fruit, and the whole plant. Do not handle the plant in order to photograph it. Do not sample plants or cut roots to identify them.</p></div>`;
  return `<div class="card"><span class="chip scripted">Scripted example, not based on a photo</span><h2>${esc(p.title)}</h2><p>Possible match, not confirmed. ${esc(p.look)}</p>
   <p class="small">${esc(p.name)} (${esc(p.sci)}). Poison ivy, poison oak, poison sumac, and irritating spurges can look like other plants. Unable to identify and multiple plants are always possible results.</p>
   <table>${p.rows.map(([a, b]) => `<tr><th>${esc(a)}</th><td>${esc(b)}</td></tr>`).join("")}</table></div>`;
}
function bindScan() {
  main.querySelectorAll("[data-mode]").forEach(b => b.onclick = () => { stopCam(); state.mode = b.dataset.mode; state.shown = false; viewScan(); });
  main.querySelectorAll("[data-flag]").forEach(i => i.onchange = () => { state.flags[i.dataset.flag] = i.checked; if (state.shown) { state.shown = false; $("#result").innerHTML = ""; } });
  $("#ex")?.addEventListener("change", e => { state.example = e.target.value; state.shown = false; $("#result").innerHTML = ""; });
  $("#check").onclick = () => { stopCam(); state.shown = true; viewScan(); $("#result").scrollIntoView({ behavior: "smooth" }); };
  $("#openCam")?.addEventListener("click", openCamera);
  $("#analyze")?.addEventListener("click", analyzePhoto);
  $("#file")?.addEventListener("change", e => { const f = e.target.files[0]; if (f) fileToPhoto(f); });
  $("#again")?.addEventListener("click", () => { state.photo = null; state.shown = false; viewScan(); openCamera(); });
  $("#clearPhoto")?.addEventListener("click", () => { state.photo = null; state.shown = false; viewScan(); });
  main.querySelectorAll("[data-tray]").forEach(i => i.onclick = () => { state.photo = state.tray[+i.dataset.tray]; viewScan(); });
  $("#saveResult")?.addEventListener("click", () => {
    const tier = evaluate(effective(), state.mode), t = TIERS[tier];
    const names = { tick: "Tick", skin: "Skin concern", contactPlant: "Plant contact", ingestionPlant: "Possible plant ingestion" };
    const keep = $("#keep")?.checked && state.photo ? thumb(state.photo) : null;
    saveItem({ kind: "scan", title: names[state.mode] + ": " + t.title, tier, mode: state.mode, example: state.mode === "contactPlant" ? state.example : null, photo: keep });
  });
}
function thumb(dataUrl) { return dataUrl; } // already downscaled at capture time

/* ---------- Live camera (Scan and Go style) ---------- */
function stopCam() { if (state.cam?.timer) clearInterval(state.cam.timer); state.stream?.getTracks().forEach(t => t.stop()); state.stream = null; state.cam = null; }
async function openCamera() {
  const wrap = $("#camwrap"); if (!wrap) return;
  if (!navigator.mediaDevices?.getUserMedia) { wrap.insertAdjacentHTML("beforeend", `<p class="small">This browser cannot open the camera. Use Choose a photo instead.</p>`); return; }
  try {
    state.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } }, audio: false });
  } catch (err) {
    wrap.insertAdjacentHTML("beforeend", `<p class="card"><b>Camera not available.</b> Allow camera access in your browser settings, or use Choose a photo. ${esc(err.name === "NotAllowedError" ? "Permission was denied." : "")}</p>`); return;
  }
  const track = state.stream.getVideoTracks()[0], caps = track.getCapabilities?.() || {};
  wrap.innerHTML = `<div class="cam"><video playsinline muted autoplay></video><div class="reticle"></div><div class="hint" id="hint">Frame the area inside the corners</div></div>
   <div class="bar"><i id="prog"></i></div>
   <div class="camctl"><label class="small"><input type="checkbox" id="auto" ${store.get("naturva.auto", true) ? "checked" : ""}> Auto-capture when steady</label>
   ${caps.torch ? `<button class="btn secondary" id="torch">Light</button>` : ""}<button class="shutter" id="shutter" aria-label="Take photo"></button><button class="btn secondary" id="closeCam">Close</button></div>`;
  const v = $("video", wrap); v.srcObject = state.stream; await v.play().catch(() => {});
  const c = document.createElement("canvas"); c.width = 32; c.height = 32; const x = c.getContext("2d", { willReadFrequently: true });
  let prev = null, steady = 0, torch = false; const need = 7; // about 1.4 s at 200 ms
  state.cam = { timer: setInterval(() => {
    if (!v.videoWidth) return;
    x.drawImage(v, 0, 0, 32, 32); const d = x.getImageData(0, 0, 32, 32).data; let sum = 0, diff = 0;
    for (let i = 0; i < d.length; i += 4) { const g = (d[i] + d[i + 1] + d[i + 2]) / 3; sum += g; if (prev) diff += Math.abs(g - prev[i / 4]); }
    const g = new Float32Array(1024); for (let i = 0; i < d.length; i += 4) g[i / 4] = (d[i] + d[i + 1] + d[i + 2]) / 3; prev = g;
    const bright = sum / 1024, move = diff / 1024, hint = $("#hint");
    if (!hint) return;
    if (bright < 45) { hint.textContent = "Too dark. Move to better light or use the light button."; steady = 0; }
    else if (bright > 225) { hint.textContent = "Too bright. Reduce glare."; steady = 0; }
    else if (move > 6) { hint.textContent = "Hold steady"; steady = 0; }
    else { steady++; hint.textContent = steady >= need ? "Capturing" : "Steady. Hold still"; }
    $("#prog").style.width = Math.min(100, steady / need * 100) + "%";
    if (steady >= need && $("#auto")?.checked) capture(v);
  }, 200) };
  $("#shutter").onclick = () => capture(v);
  $("#auto").onchange = e => store.set("naturva.auto", e.target.checked);
  $("#closeCam").onclick = () => { stopCam(); viewScan(); };
  $("#torch")?.addEventListener("click", async () => { torch = !torch; try { await track.applyConstraints({ advanced: [{ torch }] }); } catch { toast("The light is not available on this device."); } });
}
function capture(v) {
  const max = 1024, r = Math.min(1, max / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement("canvas");
  c.width = Math.round(v.videoWidth * r); c.height = Math.round(v.videoHeight * r);
  c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
  addPhoto(c.toDataURL("image/jpeg", 0.8));
}
function fileToPhoto(f) {
  const img = new Image(), url = URL.createObjectURL(f);
  img.onload = () => { const r = Math.min(1, 1024 / Math.max(img.width, img.height)), c = document.createElement("canvas"); c.width = Math.round(img.width * r); c.height = Math.round(img.height * r); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); addPhoto(c.toDataURL("image/jpeg", 0.8)); };
  img.onerror = () => toast("That file could not be read as a photo.");
  img.src = url;
}
function addPhoto(url) { stopCam(); state.photo = url; state.tray.unshift(url); state.tray = state.tray.slice(0, 8); state.shown = true; viewScan(); $("#result")?.scrollIntoView({ behavior: "smooth" }); }

/* ---------- Plan ---------- */
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
function tickBanner(m) { return m <= 2 ? "Ticks may be active during warm weather. Keep checking after outdoor activity." : m <= 8 ? "Higher tick awareness season in Arkansas." : "Tick exposure is still possible. Cooler weather does not eliminate risk."; }
/* ---------- Live weather: National Weather Service (public, no key). Only fixed trailhead reference coordinates are sent. ---------- */
const wxCache = {};
async function getWx(area) {
  const c = wxCache[area.id]; if (c && Date.now() - c.at < 600000) return c.v;
  const H = { headers: { Accept: "application/geo+json" } }, lat = area.latitude.toFixed(4), lon = area.longitude.toFixed(4);
  const p = await (await fetch(`https://api.weather.gov/points/${lat},${lon}`, H)).json();
  const [f, h, a] = await Promise.all([
    fetch(p.properties.forecast, H).then(r => r.json()),
    fetch(p.properties.forecastHourly, H).then(r => r.json()),
    fetch(`https://api.weather.gov/alerts/active?point=${lat},${lon}`, H).then(r => r.json()).catch(() => ({ features: [] }))
  ]);
  const v = { now: h.properties.periods[0], hours: h.properties.periods.slice(0, 12), days: f.properties.periods.slice(0, 6), alerts: (a.features || []).map(x => x.properties), updated: f.properties.updateTime };
  wxCache[area.id] = { at: Date.now(), v }; return v;
}
const maxNum = str => Math.max(0, ...(String(str).match(/\d+/g) || [0]).map(Number));
function wxTips(w) {
  const n = w.now, t = n.temperature, wind = maxNum(n.windSpeed), pop = Math.max(0, ...w.hours.map(x => x.probabilityOfPrecipitation?.value ?? 0));
  const txt = (w.hours.map(x => x.shortForecast).join(" ") + " " + n.shortForecast).toLowerCase(), tips = [];
  if (t >= 90) tips.push(["Heat", "Heat illness is a risk at this temperature. Start early, carry extra water, and rest in shade."]);
  else if (t >= 80) tips.push(["Warm conditions", "Drink water often and plan shade breaks, especially on exposed bluffs."]);
  else if (t <= 40) tips.push(["Cold conditions", "Dress in layers and keep clothing dry. Wet clothing near water increases the risk of hypothermia."]);
  if (pop >= 40 || /rain|shower|storm/.test(txt)) tips.push(["Wet conditions", "Rock and creek crossings can become slippery. Creek levels can rise quickly. Do not cross high water."]);
  if (/thunder/.test(txt)) tips.push(["Thunderstorms", "Avoid exposed bluffs, ridges, and open water. Delay or end the hike if storms approach."]);
  if (wind >= 20) tips.push(["Strong wind", "Stay well back from bluff edges. Falling branches are possible in wooded areas."]);
  if (t >= 40) tips.push(["Tick awareness", "Ticks can be active at this temperature. Use repellent, wear light clothing, and check your body after the hike."]);
  else tips.push(["Tick awareness", "Tick activity is lower near freezing but not zero. Check clothing and skin after the hike."]);
  return tips;
}
function wxHTML(area, w, full) {
  const n = w.now, pop = Math.max(0, ...w.hours.slice(0, 6).map(x => x.probabilityOfPrecipitation?.value ?? 0)), rh = n.relativeHumidity?.value;
  const al = w.alerts.length ? w.alerts.map(x => `<div class="alertbox"><b>${esc(x.event)}</b><br><span class="small">${esc(x.headline || "")}</span></div>`).join("") : `<p class="small okline">No active National Weather Service alerts for this area right now.</p>`;
  return `<div class="wxnow"><div class="deg">${esc(n.temperature)}&deg;</div><div><b>${esc(n.shortForecast)}</b><span class="small">Wind ${esc(n.windSpeed)} ${esc(n.windDirection)}. Rain chance ${pop}% in the next 6 hours.${rh != null ? ` Humidity ${esc(rh)}%.` : ""}</span></div></div>${al}
  ${full ? `<h3>What this means for your hike</h3><ul class="tight">${wxTips(w).map(([t, d]) => `<li><b>${esc(t)}.</b> ${esc(d)}</li>`).join("")}</ul>
  <h3>Next days</h3>${w.days.map(x => `<p class="dayrow"><b>${esc(x.name)}</b><span>${esc(x.temperature)}&deg;${esc(x.temperatureUnit)}. ${esc(x.shortForecast)}.</span></p>`).join("")}` : ""}
  <p class="small">Updated ${esc(fmtDate(w.updated))}. Regional forecast for ${esc(area.name)}. Conditions on trails can differ. Education only, not a park alert. Source: National Weather Service (weather.gov).</p>`;
}
async function fillWx(sel, area, full) {
  const box = $(sel); if (!box) return;
  box.innerHTML = `<p class="small">Loading live conditions...</p>`;
  try { const w = await getWx(area); const b2 = $(sel); if (b2) b2.innerHTML = wxHTML(area, w, full) + `<button class="btn secondary" data-refresh>Refresh</button>`; const r = $(sel + " [data-refresh]"); if (r) r.onclick = () => { delete wxCache[area.id]; fillWx(sel, area, full); }; }
  catch { const b2 = $(sel); if (b2) b2.innerHTML = `<p>Live weather did not load. Check your connection, or open <a href="https://www.weather.gov" target="_blank" rel="noopener">weather.gov</a>.</p>`; }
}
async function fillChips() {
  for (const ar of TRAILS.areas) {
    getWx(ar).then(w => document.querySelectorAll(`[data-chip="${ar.id}"]`).forEach(e => { e.textContent = `${w.now.temperature}° ${w.now.shortForecast}${w.alerts.length ? " · " + w.alerts.length + " alert" + (w.alerts.length > 1 ? "s" : "") : ""}`; e.classList.add("on"); })).catch(() => {});
  }
}
function viewPlan() {
  main.innerHTML = `<h1>Plan</h1>
  <label class="small" for="mon">Month of your trip</label>
  <select id="mon">${MONTHS.map((n, i) => `<option value="${i}" ${state.month === i ? "selected" : ""}>${n}</option>`).join("")}</select>
  <p class="card"><b>${esc(tickBanner(state.month))}</b><br><span class="small">Ticks can be active in any month. No month is tick-free.</span></p>
  <h2>Trips</h2>
  ${TRAILS.trails.map(t => `<a class="link" href="#/trail/${t.id}"><div>${esc(t.name)}<span class="s">${esc(t.summary)}</span><span class="wxchip" data-chip="${esc(t.forecastAreaID)}">Live weather loading</span></div></a>`).join("")}
  <a class="link" href="#/card/tick-prevention"><div>Tick prevention<span class="s">Before you head out</span></div></a>
  <h2>Checklist</h2>
  <div class="card"><span class="chip draft">Checked ${esc(TRAILS.checkedOn)}</span><p class="small">Written for fall hiking at Buffalo National River.</p><ul class="tight">${TRAILS.octoberChecklist.map(i => `<li>${esc(i)}</li>`).join("")}</ul>
  ${TRAILS.seasonalSources.map(s => `<p class="small"><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a> (${esc(s.sourceDate)})</p>`).join("")}</div>
  <p class="small">Park alerts are not included in this app. Check park alerts before you leave.</p>`;
  $("#mon").onchange = e => { state.month = +e.target.value; viewPlan(); };
  fillChips();
}
function viewTrail(id) {
  const t = TRAILS.trails.find(x => x.id === id); if (!t) return notFound();
  const area = TRAILS.areas.find(a => a.id === t.forecastAreaID);
  main.innerHTML = `<a class="back" href="#/plan">&#8249; Back to Plan</a><h1>${esc(t.name)}</h1><p>${esc(t.summary)}</p>
  <h2>Live weather</h2><div class="card" id="wx"></div>
  <div class="card"><table>${[["Distance", t.distance], ["Time", t.duration], ["Terrain", t.terrain], ["Pets", t.pets]].map(([a, b]) => `<tr><th>${a}</th><td>${esc(b)}</td></tr>`).join("")}</table></div>
  <h2>Prepare</h2><div class="card"><ul class="tight">${t.preparation.map(i => `<li>${esc(i)}</li>`).join("")}</ul></div>
  <h2>Fall notes</h2><div class="card"><ul class="tight">${t.octoberNotes.map(i => `<li>${esc(i)}</li>`).join("")}</ul></div>
  <div class="card"><b>${esc(tickBanner(state.month))}</b><p class="small">General awareness for this habitat. Not a park alert.</p></div>
  <a class="btn block" href="https://www.nps.gov/buff/planyourvisit/conditions.htm" target="_blank" rel="noopener">Check park alerts before you leave</a>
  <button class="btn secondary block" data-save-trail="${t.id}">Save this trip</button>
  <h3>Sources</h3><ul class="tight">${t.sources.map(s => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a><br><span class="small">${esc(s.sourceDate)}</span></li>`).join("")}</ul>
  <p class="small">Trailhead reference point: <a href="${esc(area.source.url)}" target="_blank" rel="noopener">${esc(area.source.title)}</a></p>`;
  fillWx("#wx", area, true);
}

/* ---------- Learn before you go: Plan, then Learn ---------- */
function viewBefore(step) {
  step = step === "2" ? 2 : 1;
  if (!state.trip) state.trip = TRAILS.trails[0].id;
  const t = TRAILS.trails.find(x => x.id === state.trip), area = TRAILS.areas.find(a => a.id === t.forecastAreaID);
  const bar = `<div class="steps" aria-label="Step ${step} of 2"><div class="st on"><i>1</i>Plan</div><div class="st ${step === 2 ? "on" : ""}"><i>2</i>Learn</div></div>`;
  if (step === 1) {
    main.innerHTML = `<a class="back" href="#/scan">&#8249; Back</a>${bar}<h1>Plan your trip</h1><p>Choose a month and a trip. Live conditions help you prepare.</p>
    <label class="small" for="mon">Month of your trip</label><select id="mon">${MONTHS.map((n, i) => `<option value="${i}" ${state.month === i ? "selected" : ""}>${n}</option>`).join("")}</select>
    <h2 class="sec">Trip</h2><div class="options">${TRAILS.trails.map((x, i) => `<button class="opt trip o${i % 3}" data-trip="${x.id}" aria-pressed="${x.id === state.trip}"><span class="tx"><b>${esc(x.name)}</b><span class="s">${esc(x.summary)}</span><span class="wxchip" data-chip="${esc(x.forecastAreaID)}">Live weather loading</span></span></button>`).join("")}</div>
    <h2 class="sec">Conditions</h2><div class="card" id="wx"></div>
    <a class="btn block" href="#/before/2">Next: Learn</a>`;
    $("#mon").onchange = e => { state.month = +e.target.value; viewBefore("1"); };
    main.querySelectorAll("[data-trip]").forEach(b => b.onclick = () => { state.trip = b.dataset.trip; viewBefore("1"); });
    fillWx("#wx", area, true); fillChips();
  } else {
    const pick = (topic, n) => CONTENT.cards.filter(c => c.topic === topic).slice(0, n);
    const guides = [...pick("prevention", 2), ...pick("ticks", 3), ...pick("contact-plants", 1), ...pick("hazards", 2)];
    main.innerHTML = `<a class="back" href="#/before/1">&#8249; Back to Plan</a>${bar}<h1>Learn before you go</h1>
    <div class="card"><b>${esc(t.name)}</b><p class="small">${esc(MONTHS[state.month])}. ${esc(tickBanner(state.month))}</p><div id="wx"></div></div>
    <h2 class="sec">Guides for this trip</h2>${guides.map(c => `<a class="link" href="#/card/${c.id}"><div>${esc(c.title)}<span class="s">${esc(c.summary.slice(0, 90))}${c.summary.length > 90 ? "..." : ""}</span></div></a>`).join("")}
    <a class="btn block" href="#/trail/${t.id}">Open the full trip plan</a>
    <a class="btn secondary block" href="#/learn">Browse all guides</a>`;
    fillWx("#wx", area, false);
  }
}

/* ---------- Learn ---------- */
function viewLearn() {
  main.innerHTML = `<h1>Learn</h1><p class="small">All guides are draft and have not been clinically reviewed.</p>
  ${CONTENT.topics.map(t => `<a class="link" href="#/topic/${t.id}"><div>${esc(t.title)}<span class="s">${CONTENT.cards.filter(c => c.topic === t.id).length} guides</span></div></a>`).join("")}`;
}
function viewTopic(id) {
  const t = CONTENT.topics.find(x => x.id === id); if (!t) return notFound();
  main.innerHTML = `<a class="back" href="#/learn">&#8249; Back to Learn</a><h1>${esc(t.title)}</h1>
  ${CONTENT.cards.filter(c => c.topic === id).map(c => `<a class="link" href="#/card/${c.id}"><div>${esc(c.title)}<span class="s">${esc(c.summary.slice(0, 90))}${c.summary.length > 90 ? "…" : ""}</span></div></a>`).join("")}`;
}
function viewCard(id) {
  const c = card(id); if (!c) return notFound();
  main.innerHTML = `<a class="back" href="#/topic/${c.topic}">&#8249; Back</a>${cardHTML(c)}`;
}

/* ---------- Resources ---------- */
function viewResources() {
  main.innerHTML = `<h1>Resources</h1>
  <div class="card"><h3>Arkansas Poison Control</h3><p>Call about a possible poisoning, something on the skin or in the eyes, or a bite or sting.</p><p><b>1-800-222-1222</b><br><span class="small">Arkansas Poison and Drug Information Center, UAMS</span></p>
  <button class="btn danger block" data-em="poison">Call Arkansas Poison Control</button>
  <a class="link" href="https://pharmacy.uams.edu/arkansas-poison-and-drug-information-center/" target="_blank" rel="noopener">UAMS Poison Center information</a></div>
  <div class="card"><h3>Poison help online</h3><button class="btn secondary block" data-em="web">Open national Poison Control</button><p class="small">poison.org</p></div>
  <div class="card"><h3>Emergency</h3><button class="btn danger block" data-em="911">Call 911</button></div>
  <h2>Arkansas education links</h2>
  <a class="link" href="https://healthy.arkansas.gov/programs-services/diseases-conditions/diseases-from-animals-insects/tickborne-disease/tickborne-diseases-in-arkansas/" target="_blank" rel="noopener"><div>Arkansas Department of Health tick diseases</div></a>
  <a class="link" href="https://uaex.uada.edu/media-resources/news/2026/july/07-10-2026-ark-tick-prevention.aspx" target="_blank" rel="noopener"><div>Arkansas Extension tick guidance</div></a>
  <p class="small">This prototype does not search for nearby clinics, pharmacies, or hospitals, and does not use your location. Call ahead to confirm hours and services.</p>`;
}

/* ---------- Saved ---------- */
function viewSaved() {
  const list = savedList();
  main.innerHTML = `<h1>Saved</h1><p class="small">Saved only in this browser on this device. No account, no cloud.</p>
  ${list.length ? list.map(i => `<div class="card"><h3>${esc(i.title)}</h3><p class="small">${esc(fmtDate(i.date))} · ${esc(i.kind)}</p>
    ${i.photo ? `<img class="photo" alt="Saved photo" src="${i.photo}" style="max-height:200px">` : ""}
    <div class="row">${i.cardId ? `<a class="btn secondary" href="#/card/${i.cardId}">Open</a>` : ""}${i.trailId ? `<a class="btn secondary" href="#/trail/${i.trailId}">Open</a>` : ""}${i.kind === "scan" ? `<span class="chip scripted">Prototype guidance, not an assessment</span>` : ""}<button class="btn danger" data-del="${i.id}">Delete</button></div></div>`).join("") : `<p>Nothing saved yet.</p>`}
  ${list.length ? `<button class="btn danger block" id="delAll">Delete all saved items</button>` : ""}`;
  main.querySelectorAll("[data-del]").forEach(b => b.onclick = () => { store.set("naturva.saved", savedList().filter(i => i.id !== b.dataset.del)); viewSaved(); });
  $("#delAll")?.addEventListener("click", () => { if (confirm("Delete all saved items from this device?")) { store.set("naturva.saved", []); viewSaved(); } });
}

/* ---------- About / settings ---------- */
function viewAbout() {
  const s = settings();
  main.innerHTML = `<h1>About and settings</h1>
  <div class="card"><label class="check"><input type="checkbox" id="demo" ${s.demo ? "checked" : ""}><span><b>Demo Mode</b><br><span class="small">When on, emergency buttons show a message and do not dial or open a site. Leave it on for demonstrations.</span></span></label></div>
  <div class="card"><h3>What this is</h3><p>Naturva is an Arkansas-focused outdoor health education concept built by students as a prototype. It does not diagnose conditions, identify the cause of a skin reaction, or determine whether someone needs medical care. Do not delay professional care.</p></div>
  <div class="card"><h3>What it does not do</h3><ul class="tight"><li>It does not diagnose. A photo guess can be wrong.</li><li>Plant look-alike pages are written examples, not matches from a photo.</li><li>No live health alerts or nearby clinic search.</li></ul></div>
  <div class="card"><h3>Review status</h3><p>Medical content has not yet received review by a qualified reviewer. Every guide is marked draft. Source links and dates are shown on each guide.</p></div>
  <div class="card"><h3>Privacy</h3><p>No accounts, analytics, or uploads. The camera feed and photos stay in your browser. Saved items stay on this device. The optional image check downloads its model once. Trip pages request public National Weather Service data for fixed trailhead reference points. Nothing from your device, including your location, is sent.</p></div>
  <div class="card"><h3>Emergency</h3><p>For an emergency, call 911. For a possible poisoning, call Arkansas Poison Control at 1-800-222-1222.</p></div>
  <button class="btn secondary block" id="wipe">Delete all saved items and settings</button>`;
  $("#demo").onchange = e => setSetting("demo", e.target.checked);
  $("#wipe").onclick = () => { if (confirm("Delete saved items and settings from this device?")) { localStorage.clear(); state.photo = null; state.tray = []; renderBadge(); viewAbout(); } };
}
function notFound() { main.innerHTML = `<h1>Not found</h1><p><a href="#/scan">Go to the start page</a></p>`; }

/* ---------- Router ---------- */
function route() {
  stopCam();
  const h = location.hash.replace(/^#\/?/, "") || "scan", [a, b] = h.split("/");
  const tab = { scan: "scan", before: "scan", plan: "plan", trail: "plan", learn: "learn", topic: "learn", card: "learn", resources: "resources", saved: "saved", about: "" }[a] ?? "scan";
  document.querySelectorAll(".tabs a").forEach(x => { x.classList.toggle("on", x.dataset.tab === tab); x.setAttribute("aria-current", x.dataset.tab === tab ? "page" : "false"); });
  ({ scan: () => { if (b) { if (state.kind !== b) resetFlow(); viewScan(b); } else viewHelp(); }, plan: viewPlan, before: () => viewBefore(b), learn: viewLearn, resources: viewResources, saved: viewSaved, about: viewAbout, topic: () => viewTopic(b), card: () => viewCard(b), trail: () => viewTrail(b) }[a] || viewHelp)();
  window.scrollTo(0, 0);
}
(async function init() {
  renderBadge();
  try {
    [CONTENT, TRAILS] = await Promise.all([fetch("content.json").then(r => r.json()), fetch("trails.json").then(r => r.json())]);
  } catch { main.innerHTML = `<h1>Could not load</h1><p>Check your connection and reload.</p>`; return; }
  if (!store.get("naturva.welcomed", false)) {
    const d = $("#sheet");
    d.innerHTML = `<h2 style="margin-top:0">Welcome to Naturva</h2><p>Naturva is an experimental student-built outdoor health education prototype. It does not diagnose conditions, identify the cause of a skin reaction, or determine whether you need medical care. Images and suggested similarities can be wrong. Do not delay professional care.</p><p><b>In an emergency, call 911. For a possible poisoning, call Arkansas Poison Control at 1-800-222-1222.</b></p><form method="dialog"><button class="btn block" id="ok">I understand</button></form>`;
    d.addEventListener("close", () => store.set("naturva.welcomed", true), { once: true });
    d.showModal();
  }
  window.addEventListener("hashchange", route); route();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
})();


/* ---------- Image check: MobileNetV3 trained on iNaturalist photos, runs in the browser (onnxruntime-web) ---------- */
const ML_NAMES = { american_dog_tick: "American dog tick", blacklegged_tick: "Blacklegged (deer) tick", brown_dog_tick: "Brown dog tick", gulf_coast_tick: "Gulf Coast tick", lone_star_tick: "Lone star tick",
  horsenettle: "Horsenettle", poison_ivy: "Poison ivy", poison_oak: "Poison oak", poison_sumac: "Poison sumac", pokeweed: "Pokeweed", spurge: "Spurge", virginia_creeper: "Virginia creeper", water_hemlock: "Water hemlock" };
let mlSession = null, mlLabels = null;
function loadScript(src) { return new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("script")); document.head.appendChild(s); }); }
async function loadML(out) {
  if (mlSession) return;
  out.innerHTML = `<p class="small">Loading the image model (about 17 MB the first time).</p>`;
  if (!window.ort) await loadScript("https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort.min.js");
  mlLabels = await (await fetch("model/labels.json")).json();
  const buf = await (await fetch("model/model.onnx")).arrayBuffer();
  mlSession = await ort.InferenceSession.create(buf, { executionProviders: ["wasm"] });
}
function imageEl(src) { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; }); }
/* Same steps as training: resize shorter side to 256, center crop 224, normalize with ImageNet mean and std. */
async function toTensor(src) {
  const img = await imageEl(src), sc = 256 / Math.min(img.width, img.height), w = Math.round(img.width * sc), h = Math.round(img.height * sc);
  const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(img, 0, 0, w, h);
  const d = x.getImageData(Math.round((w - 224) / 2), Math.round((h - 224) / 2), 224, 224).data, f = new Float32Array(3 * 224 * 224), mean = [0.485, 0.456, 0.406], sd = [0.229, 0.224, 0.225];
  for (let i = 0; i < 224 * 224; i++) for (let k = 0; k < 3; k++) f[k * 224 * 224 + i] = (d[i * 4 + k] / 255 - mean[k]) / sd[k];
  return new ort.Tensor("float32", f, [1, 3, 224, 224]);
}
async function analyzePhoto() {
  const out = $("#mlOut"), btn = $("#analyze"); if (!out || !state.photo) return;
  btn.disabled = true;
  try {
    await loadML(out);
    out.innerHTML = `<p class="small">Analyzing on this device...</p>`;
    const r = await mlSession.run({ image: await toTensor(state.photo) }), z = Array.from(r[Object.keys(r)[0]].data), mx = Math.max(...z);
    const e = z.map(v => Math.exp(v - mx)), sum = e.reduce((a, b) => a + b, 0), p = e.map(v => v / sum), cls = mlLabels.classes, thr = mlLabels.reject_threshold;
    const order = p.map((v, i) => i).sort((a, b) => p[b] - p[a]), top = order[0], answered = cls[top] !== "other" && p[top] >= thr;
    const shown = order.filter(i => cls[i] !== "other").slice(0, 3);
    out.innerHTML = `<div class="card"><span class="chip scripted">Experimental</span>
      <h3>${answered ? "Possible match, not confirmed" : "Unable to identify"}</h3>
      ${answered ? `<table>${shown.map(i => `<tr><th>${esc(ML_NAMES[cls[i]])}</th><td>confidence ${Math.round(p[i] * 100)}%</td></tr>`).join("")}</table>`
        : `<p>The model is not confident about this photo. Try a closer, steadier photo in good light. This does not mean anything is safe.</p>`}
      <p class="small">Confidence is how sure the model is, not the chance it is right. This is a guess, not a diagnosis. Do not handle or consume an unknown plant. Symptoms come first.</p></div>`;
  } catch (err) {
    out.innerHTML = `<p class="card"><b>The image check could not run.</b> It needs an internet connection the first time to load the model. Your symptom guidance above is not affected.</p>`;
  }
  btn.disabled = false;
}
