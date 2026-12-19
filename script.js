// JRF Shit List: shows every player in data.js with their live Torn status.
// The Torn key comes from the account bar (site.js), so there's no key box here.
// Loads by itself, refreshes statuses every 2 minutes, REFRESH asks again now.

const AUTO_REFRESH_MS = 2 * 60 * 1000;
const REFRESH_COOLDOWN_S = 30;

let players = [];       // rows from data.js + live { state, until, desc }
let lastLoaded = 0;
let loading = false;
let cooldownUntil = 0;

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nowS = () => Date.now() / 1000;

// ---------------------------------------------------------------- lists
function loadListNames() {
  const names = Object.keys(typeof LIST_DATA === "object" ? LIST_DATA : {});
  const select = $("list-select");
  select.innerHTML = names.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join("");
  const saved = localStorage.getItem("jrfList");
  select.value = saved && names.includes(saved) ? saved : names[names.length - 1] || ""; // newest list unless you picked one
  select.classList.toggle("hidden", names.length < 2); // only worth showing with 2+ lists
  select.onchange = () => {
    localStorage.setItem("jrfList", select.value);
    setTitle();
    fetchData(false);
  };
  setTitle();
}

function setTitle() {
  $("list-title").textContent = $("list-select").value || "SHIT LIST";
}

// ---------------------------------------------------------------- loading
async function fetchData(quiet) {
  const key = window.JRF ? JRF.getKey() : "";
  if (!window.JRF || !JRF.isKey(key) || loading) return;
  const listName = $("list-select").value;
  const rows = (LIST_DATA && LIST_DATA[listName]) || [];
  if (!rows.length) {
    $("data-table").classList.remove("hidden");
    $("no-data-message").classList.remove("hidden");
    $("table-body").innerHTML = "";
    return;
  }

  loading = true;
  cooldownUntil = nowS() + REFRESH_COOLDOWN_S;
  updateButton();
  showError("");
  if (!quiet || !players.length) {
    $("loading-indicator").classList.remove("hidden");
    $("data-table").classList.add("hidden");
  }

  let problem = "";
  const ffPromise = liveStats(key, rows.map((r) => r.id));
  const results = await Promise.all(
    rows.map(async (row) => {
      try {
        const res = await fetch(`https://api.torn.com/user/${encodeURIComponent(row.id)}?selections=basic&comment=JRFList&key=${encodeURIComponent(key)}`);
        const u = await res.json();
        if (u.error) {
          if (!problem) problem = tornProblem(u.error);
          return { ...row, state: "Unknown", until: 0, desc: "Couldn't load" };
        }
        const s = u.status || {};
        return { ...row, lvl: u.level || row.lvl, state: s.state || "Unknown", until: Number(s.until) || 0, desc: s.description || s.state || "" };
      } catch (e) {
        if (!problem) problem = "Couldn't reach Torn. Check your internet and press REFRESH.";
        return { ...row, state: "Unknown", until: 0, desc: "Couldn't load" };
      }
    })
  );

  const ff = await ffPromise;
  for (const p of results) {
    const f = ff[p.id];
    if (f && f.bs_estimate_human) { p.est = f.bs_estimate_human; p.estLive = true; }
  }
  players = results;
  lastLoaded = Date.now();
  loading = false;
  $("loading-indicator").classList.add("hidden");
  showError(problem);
  render();
  updateButton();
  maybeHalloweenHello();
}

// Fresh battle stat estimates from FF Scouter. Only works if this key is registered
// on ffscouter.com; otherwise (or if FF Scouter is down) the numbers in data.js are shown.
// Asked at most every 30 minutes.
let ffCache = {}, ffAt = 0;
async function liveStats(key, ids) {
  if (Date.now() - ffAt < 30 * 60 * 1000 && ids.every((id) => ffCache[id])) return ffCache;
  try {
    const res = await fetch("https://ffscouter.com/api/v1/get-stats?key=" + encodeURIComponent(key) + "&targets=" + ids.slice(0, 200).join(","));
    const data = await res.json();
    if (Array.isArray(data)) {
      for (const r of data) if (r && r.player_id) ffCache[r.player_id] = r;
      ffAt = Date.now();
    }
  } catch (e) { /* keep data.js numbers */ }
  return ffCache;
}

function tornProblem(err) {
  if (err.code === 2) return "Your saved key doesn't work (Torn says: Incorrect key). Use CHANGE KEY at the top.";
  if (err.code === 5) return "Torn's request limit was reached. Statuses will load again in a minute.";
  if (err.code === 13 || err.code === 18) return "Your key is paused or turned off in Torn. Use CHANGE KEY at the top.";
  return `Torn says: ${err.error} (some players couldn't be loaded).`;
}

function showError(text) {
  $("list-error").textContent = text;
  $("list-error").classList.toggle("hidden", !text);
}

// ---------------------------------------------------------------- statuses
// "Okay" once a hospital/jail timer has run out.
function liveState(p) {
  if ((p.state === "Hospital" || p.state === "Jail") && p.until && p.until <= nowS()) return "Okay";
  return p.state;
}

function timer(sec) {
  sec = Math.max(0, Math.ceil(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return (h ? h + "h " : "") + m + "m " + String(s).padStart(2, "0") + "s";
}

function statusHTML(p) {
  const st = liveState(p);
  if (st === "Okay") return '<span class="status-okay">Okay</span>';
  if (st === "Hospital") return `<span class="status-hosp">Hospital <span data-until="${p.until}">${timer(p.until - nowS())}</span></span>`;
  if (st === "Jail") return `<span class="status-other">Jail <span data-until="${p.until}">${timer(p.until - nowS())}</span></span>`;
  return `<span class="status-other">${esc(p.desc || st)}</span>`;
}

// "7.69k" -> 7690, "1.6b" -> 1600000000. Unknown/blank sorts last.
function parseStats(est) {
  const m = String(est || "").trim().match(/^([\d.]+)\s*([kmbt]?)/i);
  if (!m) return Infinity;
  return parseFloat(m[1]) * { "": 1, k: 1e3, m: 1e6, b: 1e9, t: 1e12 }[m[2].toLowerCase()];
}

// Attackable first (weakest first), then hospital/jail (shortest timer first), then the rest (weakest first).
function sortPlayers(list) {
  const rank = (p) => { const s = liveState(p); return s === "Okay" ? 0 : s === "Hospital" || s === "Jail" ? 1 : 2; };
  return list.slice().sort((a, b) => {
    const r = rank(a) - rank(b);
    if (r) return r;
    if (rank(a) === 1) return a.until - b.until;
    return parseStats(a.est) - parseStats(b.est);
  });
}

function attackHTML(p) {
  const ok = liveState(p) === "Okay";
  const href = `https://www.torn.com/page.php?sid=attack&user2ID=${encodeURIComponent(p.id)}`;
  return ok
    ? `<a target="_blank" rel="noopener" href="${href}" class="btn attack" onclick="highlightRow(this)">ATTACK</a>`
    : `<span class="btn attack disabled" title="Not attackable right now">ATTACK</span>`;
}

function render() {
  const sorted = sortPlayers(players);
  const selectedId = (document.querySelector("#table-body tr.selected") || {}).dataset?.id;
  $("table-body").innerHTML = sorted
    .map((p) => {
      const ok = liveState(p) === "Okay";
      return `
      <tr data-id="${esc(p.id)}" data-ok="${ok ? 1 : 0}" class="${ok ? "" : "away"}${String(p.id) === selectedId ? " selected" : ""}">
        <td class="player">
          <a href="https://www.torn.com/profiles.php?XID=${encodeURIComponent(p.id)}" target="_blank" rel="noopener">${esc(p.name)}<span class="pid">[${esc(p.id)}]</span></a>
          <div class="mobile-meta">Lv ${esc(p.lvl)} &middot; Est. ${esc(p.est)}</div>
        </td>
        <td class="col-lvl">${esc(p.lvl)}</td>
        <td class="col-est" title="${p.estLive ? "Live FF Scouter estimate" : "Saved estimate from data.js"}">${esc(p.est)}</td>
        <td class="col-status">${statusHTML(p)}</td>
        <td class="attack-cell">${attackHTML(p)}</td>
      </tr>`;
    })
    .join("");
  $("no-data-message").classList.toggle("hidden", sorted.length > 0);
  $("data-table").classList.remove("hidden");
  const okCount = sorted.filter((p) => liveState(p) === "Okay").length;
  $("list-count").innerHTML = `<b>${okCount}</b> of ${sorted.length} attackable`;
}

function highlightRow(el) {
  document.querySelectorAll("#table-body tr.selected").forEach((r) => r.classList.remove("selected"));
  const row = el.closest("tr");
  if (row) row.classList.add("selected");
}

// Every second: count timers down, and re-sort when someone leaves hospital.
function tick() {
  let changed = false;
  document.querySelectorAll("#table-body tr").forEach((row) => {
    const p = players.find((x) => String(x.id) === row.dataset.id);
    if (!p) return;
    const ok = liveState(p) === "Okay";
    if (ok !== (row.dataset.ok === "1")) { changed = true; return; }
    const t = row.querySelector("[data-until]");
    if (t) t.textContent = timer(Number(t.dataset.until) - nowS());
  });
  if (changed) render();

  if (lastLoaded) {
    const ago = Math.round((Date.now() - lastLoaded) / 1000);
    $("list-updated").textContent = "updated " + (ago < 60 ? ago + "s" : Math.floor(ago / 60) + "m") + " ago";
  }
  updateButton();
  if (lastLoaded && !loading && Date.now() - lastLoaded >= AUTO_REFRESH_MS && document.visibilityState === "visible") fetchData(true);
}

function updateButton() {
  const b = $("fetch-button");
  const left = Math.ceil(cooldownUntil - nowS());
  b.disabled = loading || left > 0;
  b.textContent = loading ? "LOADING…" : left > 0 ? `REFRESH (${left}s)` : "REFRESH";
}

// ---------------------------------------------------------------- Halloween hello (October only, once)
function maybeHalloweenHello() {
  if (new Date().getMonth() !== 9) return;
  const year = String(new Date().getFullYear());
  if (localStorage.getItem("jrfHalloweenHello") === year) return;
  let me = null;
  try { me = JSON.parse(localStorage.getItem("jrfMe") || "null"); } catch (e) { /* ignore */ }
  if (!me || !me.name) return;
  localStorage.setItem("jrfHalloweenHello", year);
  showCustomPopup(`Happy Halloween ${me.name}! Go get 'em.`);
}

function showCustomPopup(message) {
  const overlay = $("custom-popup-overlay");
  $("custom-popup-message").textContent = message;
  overlay.classList.remove("hidden");
  $("custom-popup-close").onclick = () => overlay.classList.add("hidden");
  overlay.onclick = (e) => { if (e.target === overlay) overlay.classList.add("hidden"); };
}

// ---------------------------------------------------------------- start
document.addEventListener("DOMContentLoaded", () => {
  loadListNames();
  $("fetch-button").onclick = () => fetchData(false);
  if (window.JRF && JRF.isKey(JRF.getKey())) fetchData(false);
  setInterval(tick, 1000);
});
