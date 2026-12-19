// JRF War, website version 1.5.2. Generated from jrf-war.user.js; edit that file, not this one.

(function () {
  'use strict';

  // ===================================================================
  // 1. Fill these in once (Supabase → Project Settings → API / API Keys).
  //    Both are meant to be public. The faction lock lives on the server.
  // ===================================================================
  const CONFIG = {
    SUPABASE_URL: 'https://ttkhmnwtummseohrgyvu.supabase.co',
    SUPABASE_KEY: 'sb_publishable_tCtx3o-z7nprNcKPzPTqkA_Ho33HvUd',
    TORN_COMMENT: 'JRFWar',
    // true = runs on fake war data with no server, so you can see how it looks.
    DEMO: false,
    // true = website version (the War Room page on the JRF List site), not inside Torn.
    SITE: true,
  };

  // Torn PDA swaps this placeholder for the user's own key automatically.
  const PDA_API_KEY = '###PDA-APIKEY###';

  if (window.__jrfWarLoaded) return;
  window.__jrfWarLoaded = true;

  const DEMO = !!CONFIG.DEMO;
  const SITE = !!CONFIG.SITE;
  const CONFIGURED = DEMO || (!CONFIG.SUPABASE_URL.includes('YOUR-PROJECT') && !CONFIG.SUPABASE_KEY.includes('YOUR-'));
  const IS_ATTACK_PAGE = /sid=attack/.test(location.search);
  // Phone = touchscreen or a narrow screen (works even on pages without a mobile viewport tag).
  const IS_PHONE = (() => { try { return window.matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) <= 600; } catch (e) { return false; } })();

  // ===================================================================
  // 2. Small helpers
  // ===================================================================
  const PREFIX = DEMO ? 'jrfwar-demo.' : 'jrfwar.'; // demo never touches the real script's saved login
  const store = {
    get(k, d) {
      try { const v = localStorage.getItem(PREFIX + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; }
    },
    set(k, v) { try { localStorage.setItem(PREFIX + k, JSON.stringify(v)); } catch (e) { /* storage blocked */ } },
    del(k) { try { localStorage.removeItem(PREFIX + k); } catch (e) { /* storage blocked */ } },
  };

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const localNow = () => Date.now() / 1000;
  const tornNow = () => localNow() + state.tornOffset;
  const serverNow = () => localNow() + state.serverOffset;
  const fmtNum = (n) => (Number(n) || 0).toLocaleString('en-US');
  const isKey = (k) => /^[A-Za-z0-9]{16}$/.test(k || '');

  function fmtDur(sec) {
    sec = Math.max(0, Math.floor(sec));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    const mm = h ? String(m).padStart(2, '0') : String(m);
    return (h ? h + ':' : '') + mm + ':' + String(s).padStart(2, '0');
  }

  async function fetchJSON(url, options, timeoutMS) {
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMS || 12000) : null;
    try {
      const res = await fetch(url, Object.assign({ credentials: 'omit' }, options, ctrl ? { signal: ctrl.signal } : {}));
      const data = await res.json().catch(() => null);
      return { res, data };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  // Calls to the JRF server. Torn's pages block requests to other sites,
  // so go through Tampermonkey (GM_xmlhttpRequest) or Torn PDA's own
  // request handler when they're there, and plain fetch otherwise.
  // Which way this phone/browser can reach other sites from a Torn page.
  // Torn's pages block plain requests to other sites, so the userscript app has to make them.
  function gmRequestFn() {
    try { if (typeof GM_xmlhttpRequest === 'function') return GM_xmlhttpRequest; } catch (e) { /* not granted */ }
    try { if (typeof GM !== 'undefined' && GM && typeof GM.xmlHttpRequest === 'function') return GM.xmlHttpRequest.bind(GM); } catch (e) { /* not granted */ }
    return null;
  }
  function requestRoute() {
    if (gmRequestFn()) return 'userscript app';
    const pda = window.flutter_inappwebview;
    if (pda && typeof pda.callHandler === 'function') return 'Torn PDA';
    return 'page (blocked by Torn)';
  }
  function appName() {
    try { if (typeof GM_info !== 'undefined' && GM_info && GM_info.scriptHandler) return GM_info.scriptHandler + (GM_info.version ? ' ' + GM_info.version : ''); } catch (e) { /* unknown */ }
    try { if (typeof GM !== 'undefined' && GM && GM.info && GM.info.scriptHandler) return GM.info.scriptHandler; } catch (e) { /* unknown */ }
    return window.flutter_inappwebview ? 'Torn PDA' : 'unknown app';
  }

  function httpJSON(method, url, headers, body, timeoutMS) {
    const parse = (text) => { try { return JSON.parse(text); } catch (e) { return null; } };
    const gm = gmRequestFn();
    if (gm) {
      return new Promise((resolve, reject) => {
        const req = {
          method, url, headers: headers || {}, timeout: timeoutMS || 12000, anonymous: true,
          onload: (r) => resolve({ status: r.status, data: parse(r.responseText) }),
          onerror: () => reject(new Error('network')),
          ontimeout: () => reject(new Error('timeout')),
        };
        if (body != null) req.data = body;
        try {
          const out = gm(req);
          if (out && typeof out.catch === 'function') out.catch(() => reject(new Error('network'))); // promise-style apps
        } catch (e) { reject(new Error('network')); }
      });
    }
    const pda = window.flutter_inappwebview;
    if (pda && typeof pda.callHandler === 'function') {
      const call = method === 'POST' ? pda.callHandler('PDA_httpPost', url, headers, body) : pda.callHandler('PDA_httpGet', url);
      return call.then((r) => ({ status: Number(r && r.status) || 0, data: parse(r && r.responseText) }));
    }
    return fetchJSON(url, method === 'POST' ? { method, headers, body } : {}, timeoutMS)
      .then(({ res, data }) => ({ status: res.status, data }));
  }
  const postJSON = (url, headers, body, timeoutMS) => httpJSON('POST', url, headers, body, timeoutMS);
  // GET from another site (FF Scouter), same routes.
  const getJSON = (url, timeoutMS) => httpJSON('GET', url, null, null, timeoutMS);

  // Plain-English reason when the JRF server can't be reached.
  function serverErrorText(e) {
    const why = String((e && e.message) || '');
    if (!SITE && requestRoute() === 'page (blocked by Torn)') {
      return 'Your userscript app (' + appName() + ') can\'t connect to the JRF server from Torn. Use Tampermonkey, Violentmonkey or Torn PDA.';
    }
    if (/timeout/i.test(why)) return 'The JRF server took too long to answer. Check your internet and try again.';
    if (/network/i.test(why)) return 'Couldn\'t reach the JRF server (' + appName() + ' blocked or lost the connection). If ' + appName() + ' asked to allow supabase.co, choose Always allow.';
    return 'Couldn\'t reach the JRF server (' + (why || 'unknown error') + '). Try again in a minute.';
  }

  // ===================================================================
  // 3. State
  // ===================================================================
  const state = {
    open: false,
    tab: store.get('tab', 'enemies'),
    filter: store.get('filter', 'all'),
    search: '',
    prefs: Object.assign({ attackNewTab: SITE, side: 'left', jrfView: true, jrfTheme: true, showFF: false }, store.get('prefs', {})),
    showSettings: false,
    ff: store.get('ff', {}),       // battle stats by player id: { ff, bs, bsText, at (estimated), got (fetched), src: 'ff' | 'shared' }
    statsSince: store.get('statsSince', 0), // server time of the last shared-stats download
    ffError: '',
    travel: store.get('travel', {}), // when we saw each enemy start flying: id -> { desc, seen, exact }

    key: store.get('key', '') || (isKey(PDA_API_KEY) ? PDA_API_KEY : ''),
    token: store.get('token', ''),
    me: store.get('me', null),
    isLead: false,
    loginStatus: store.get('token', '') ? 'ok' : 'none', // none | checking | ok
    loginError: '',

    tornOffset: 0,
    serverOffset: 0,
    homeInfo: null,
    war: null,
    home: {},
    enemy: {},
    tornError: '',
    serverError: '',

    version: -1,
    versionWar: null,

    // Shared enemy feed (see shared-feed.sql): phones take turns asking Torn.
    feedOK: !DEMO,     // false if the server doesn't have the feed yet: then each phone asks Torn itself
    feedSeq: 0,
    feedTs: 0,         // Torn's timestamp of the enemy data we're showing
    sessionFaction: 0, // faction the server login belongs to
    settings: { dib_open_seconds: 900, max_dibs: 1, dib_hold_seconds: 300, message: '' },
    dibs: {},      // by target_id
    pending: {},   // target_id -> true while a request is in flight
  };

  let lastServer = 0, lastTorn = 0, serverBusy = false, tornBusy = false, autoReloginTried = false;

  // Website: one key for every page (set on the home page, stored as "apiKey").
  if (SITE) {
    const shared = (localStorage.getItem('apiKey') || '').trim();
    if (isKey(shared) && shared !== state.key) {
      state.key = shared;           // a different key: log in again with it
      state.token = '';
      store.del('token');
      state.loginStatus = 'none';
    }
  }

  // -------------------------------------------------------------------
  // When to look for a war (between wars). Ranked war enlistment is Tuesday
  // 12:00 TCT (TCT = UTC), so:
  //   no war known  -> one check at Tuesday 12:10 TCT; no war then means no war this week
  //                    (not enlisted / no match / still in a long war), so wait for next Tuesday 12:10
  //   war found     -> no checks until 48h before it starts (it switches on by itself)
  //   during a war  -> the normal ~60s checks, so the end is spotted within a minute
  // The result is shared by every Torn page, so browsing Torn costs nothing.
  // -------------------------------------------------------------------
  const HOUR = 3600 * 1000, DAY = 24 * HOUR;
  const ENLIST_DAY = 2, CHECK_HOUR_UTC = 12, CHECK_MIN = 10; // Tuesday 12:10 TCT (10 min after 12:00 enlistment)
  function nextWarCheckAt(fromMs) {
    if (state.war) {
      const switchOn = (state.war.start - WAR_LEAD_SECONDS - state.tornOffset) * 1000;
      return Math.max(fromMs, switchOn);
    }
    const t = new Date(fromMs);
    let tue = Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate(), CHECK_HOUR_UTC, CHECK_MIN) - ((t.getUTCDay() - ENLIST_DAY + 7) % 7) * DAY;
    if (tue > fromMs) tue -= 7 * DAY;            // most recent Tuesday 12:10 at or before now
    return tue + 7 * DAY;                          // the next Tuesday 12:10 after now
  }
  const warCheck = store.get('warcheck', null);
  const warCheckFresh = !!(warCheck && warCheck.next && Date.now() < warCheck.next);
  if (warCheckFresh) { state.war = warCheck.war || null; lastTorn = warCheck.at; }
  let nextWarCheck = warCheckFresh ? warCheck.next : 0;
  const reported = {};      // dib id -> time we told the server the target was hit
  const alerted = new Set(); // "leaving hospital" alerts already shown
  const endedTimers = new Set(); // timers that already hit zero (so we redraw once, not every frame)

  // ===================================================================
  // 4. Talking to Torn (with the member's own key, straight from the phone)
  // ===================================================================
  // Torn API error codes that members can actually do something about.
  const TORN_ERRORS = {
    2: 'Torn says your API key is wrong. Log out (⚙) and log in with a new Public key.',
    5: 'Yo boss, your Torn API limit is maxed (100 calls a minute across all your scripts). Resting 30s; teammates keep the list going.',
    8: 'Torn has temporarily blocked your IP for too many requests. Give it a few minutes.',
    9: "Torn’s API is down right now. It will come back by itself.",
    10: "Torn says your key’s owner is in federal jail.",
    13: 'Torn paused your API key for inactivity. Log in to Torn normally, then it works again.',
    16: 'Your API key access level is too low. Use a Public key or higher.',
    18: "Your API key is paused in Torn’s settings (Settings → API Keys).",
  };

  // Torn's rate limit was hit: rest for 30s (others' phones take the turns).
  let tornBackoffUntil = 0;
  function noteTornLimit() {
    tornBackoffUntil = Date.now() + 30000;
    scheduleRender();
  }
  const tornResting = () => Date.now() < tornBackoffUntil;

  async function torn(path) {
    if (DEMO) return demo.torn(path);
    const sep = path.includes('?') ? '&' : '?';
    // Torn caches identical requests for up to 30s; a unique timestamp gets fresh data every time.
    const url = 'https://api.torn.com/' + path + sep + 'comment=' + CONFIG.TORN_COMMENT +
      '&timestamp=' + Math.floor(Date.now() / 1000) + '&key=' + encodeURIComponent(state.key);
    const { res, data } = await fetchJSON(url, {}, 12000);
    if (!data) throw new Error('Torn API unreachable (' + res.status + ')');
    if (data.error) {
      const err = new Error(TORN_ERRORS[data.error.code] || ('Torn API: ' + (data.error.error || 'error ' + data.error.code)));
      err.code = Number(data.error.code);
      if (err.code === 5) noteTornLimit(); // too many requests
      throw err;
    }
    return data;
  }

  function normalizeMembers(members) {
    const out = {};
    const list = Array.isArray(members) ? members : Object.entries(members || {}).map(([id, m]) => Object.assign({ id }, m));
    for (const m of list) {
      const id = Number(m.id);
      if (!id) continue;
      const st = m.status || {};
      out[id] = {
        id,
        name: m.name || String(id),
        level: m.level || 0,
        position: m.position || '',
        online: (m.last_action && m.last_action.status) || 'Offline',
        lastAction: (m.last_action && m.last_action.timestamp) || 0,
        state: st.state || 'Okay',
        desc: st.description || '',
        until: Number(st.until) || 0,
      };
    }
    return out;
  }

  function findActiveWar(f) {
    const now = tornNow();
    for (const [warId, w] of Object.entries(f.ranked_wars || {})) {
      const info = w.war || {};
      if (info.winner || (info.end && info.end < now)) continue;
      const factions = w.factions || {};
      const ids = Object.keys(factions);
      const homeId = ids.find((x) => Number(x) === Number(f.ID));
      const enemyId = ids.find((x) => Number(x) !== Number(f.ID));
      if (!homeId || !enemyId) continue;
      return {
        id: Number(warId),
        start: Number(info.start) || 0,
        end: Number(info.end) || 0,
        target: Number(info.target) || 0,
        home: { id: Number(homeId), name: factions[homeId].name || f.name, score: Number(factions[homeId].score) || 0 },
        enemy: { id: Number(enemyId), name: factions[enemyId].name || 'Enemy', score: Number(factions[enemyId].score) || 0 },
      };
    }
    return null;
  }

  async function refreshTorn() {
    if (!state.key || tornBusy || tornResting()) return;
    tornBusy = true;
    lastTorn = Date.now();
    try {
      const own = await torn('faction/?selections=basic,timestamp');
      if (own.timestamp) state.tornOffset = own.timestamp - localNow();
      state.homeInfo = { id: Number(own.ID), name: own.name, tag: own.tag };
      if (state.sessionFaction && state.homeInfo.id && state.homeInfo.id !== state.sessionFaction && state.key) {
        // Moved faction since logging in: get a login for the new faction (or a "no access" message).
        state.sessionFaction = 0;
        state.token = '';
        store.del('token');
        state.dibs = {};
        state.version = -1;
        state.feedSeq = 0;
        login(state.key);
        return;
      }
      state.home = normalizeMembers(own.members);
      const oldEnemyId = state.war ? state.war.enemy.id : 0;
      state.war = findActiveWar(own);
      if (!state.war) {
        state.enemy = {};
      } else if (state.war.enemy.id !== oldEnemyId) {
        state.enemy = {};
        state.feedSeq = 0;
      }
      // The shared feed normally keeps the enemy list fresh. Only ask Torn ourselves
      // when it isn't (no feed on the server, or nobody has updated it lately).
      nextWarCheck = nextWarCheckAt(Date.now());
      store.set('warcheck', { at: Date.now(), war: state.war, next: nextWarCheck });
      // Enemy data only matters from 48h before the war.
      if (state.war && warOn() && !feedHealthy()) await fetchEnemy(true); // and share it, since the feed is behind
      state.tornError = '';
      trackTravel();
      loadFF();
      checkDibbedTargets();
      if (state.versionWar !== (state.war && state.war.id)) lastServer = 0; // war changed: fetch dibs now
    } catch (e) {
      state.tornError = e.message || 'Torn API error';
    } finally {
      tornBusy = false;
      scheduleRender();
    }
  }

  // Enemy faction straight from Torn. With share = true the result goes to the
  // JRF server so the whole faction gets it.
  let enemyBusy = false, lastEnemyFetch = 0;
  let shareNext = false;
  async function fetchEnemy(share) {
    if (tornResting()) return; // resting after Torn's rate limit: someone else takes the turn
    if (enemyBusy) { if (share) shareNext = true; return; }
    if (!state.war) return;
    enemyBusy = true;
    lastEnemyFetch = Date.now();
    const war = state.war;
    try {
      const enemy = await torn('faction/' + war.enemy.id + '?selections=basic,timestamp');
      if (enemy.timestamp) state.tornOffset = enemy.timestamp - localNow();
      if (!state.war || state.war.id !== war.id) return;
      state.enemy = normalizeMembers(enemy.members);
      state.feedTs = Number(enemy.timestamp) || Math.floor(tornNow());
      state.tornError = '';
      afterEnemyUpdate();
      if (shareNext) { share = true; shareNext = false; }
      if (share && state.feedOK && state.token) {
        const members = Object.values(state.enemy).map((m) => ({
          id: m.id, n: m.name, l: m.level, o: m.online, a: m.lastAction, s: m.state, d: m.desc.slice(0, 80), u: m.until,
        }));
        rpc('push_feed', {
          p_token: state.token, p_war_id: war.id, p_enemy_id: war.enemy.id, p_torn_ts: state.feedTs, p_members: members,
        }).catch(() => {});
      }
    } catch (e) {
      state.tornError = e.message || 'Torn API error';
    } finally {
      enemyBusy = false;
      scheduleRender();
    }
  }

  function afterEnemyUpdate() {
    trackTravel();
    loadFF();
    checkDibbedTargets();
    scheduleRender();
  }

  // The feed is "healthy" when it has given us enemy data from the last 20 seconds.
  function feedHealthy() {
    return state.feedOK && state.feedTs > 0 && tornNow() - state.feedTs < 20;
  }

  function applyFeed(f) {
    if (!f || !state.war) return;
    if (f.enemy_id && Number(f.enemy_id) !== state.war.enemy.id) return; // feed is for another war
    if (!Number(f.torn_ts)) return;                                         // nobody has uploaded yet
    if (Number(f.torn_ts) < state.feedTs) return;                           // we already have newer
    if (f.full) state.enemy = {};
    for (const d of f.members || []) {
      const id = Number(d.id);
      if (!id) continue;
      state.enemy[id] = {
        id, name: d.n || String(id), level: d.l || 0, position: '', online: d.o || 'Offline',
        lastAction: Number(d.a) || 0, state: d.s || 'Okay', desc: d.d || '', until: Number(d.u) || 0,
      };
    }
    state.feedSeq = Number(f.seq) || 0;
    if (Number(f.torn_ts) > state.feedTs) state.feedTs = Number(f.torn_ts);
    if ((f.members && f.members.length) || f.full) afterEnemyUpdate();
  }

  // ===================================================================
  // 5. Talking to the JRF server (Supabase)
  // ===================================================================
  async function rpc(fn, args) {
    if (DEMO) return demo.rpc(fn, args);
    const headers = { 'Content-Type': 'application/json', apikey: CONFIG.SUPABASE_KEY };
    if (CONFIG.SUPABASE_KEY.startsWith('eyJ')) headers.Authorization = 'Bearer ' + CONFIG.SUPABASE_KEY; // older "anon" keys
    const { status, data } = await postJSON(CONFIG.SUPABASE_URL.replace(/\/$/, '') + '/rest/v1/rpc/' + fn,
      headers, JSON.stringify(args), 15000);
    if (status < 200 || status >= 300) throw new Error((data && data.message) || 'Server error ' + status);
    if (data && data.ok === false && data.reason === 'auth') sessionEnded();
    return data || {};
  }

  const LOGIN_ERRORS = {
    bad_key: 'That doesn\'t look like a Torn API key (16 letters and numbers).',
    torn_unavailable: 'Couldn\'t reach Torn to check your key. Try again in a minute.',
    not_in_faction: 'This key belongs to someone who isn\'t in a faction.',
    not_subscribed: 'Your faction doesn\'t have access to JRF War. Contact JRF leadership to get access.',
  };

  async function login(key) {
    key = (key || '').trim();
    state.keyDraft = key;
    if (!isKey(key)) {
      state.loginError = LOGIN_ERRORS.bad_key;
      renderAll();
      return;
    }
    state.loginStatus = 'checking';
    state.loginError = '';
    renderAll();
    try {
      const r = await rpc('login', { p_key: key });
      if (!r.ok) {
        state.loginStatus = 'none';
        state.loginError = r.reason === 'torn_error'
          ? 'Torn says: ' + (r.message || 'key error')
          : (LOGIN_ERRORS[r.reason] || 'Login failed (' + r.reason + ').');
        renderAll();
        return;
      }
      state.key = key;
      state.token = r.token;
      state.me = { id: r.player.id, name: r.player.name };
      state.loginStatus = 'ok';
      state.version = -1;
      store.set('key', key);
      if (SITE) { try { localStorage.setItem('apiKey', key); } catch (e) { /* storage blocked */ } } // share with the other pages
      store.set('token', r.token);
      store.set('me', state.me);
      autoReloginTried = false;
      state.keyDraft = '';
      toast('Logged in as ' + state.me.name + '.');
      renderAll();
      pollServer();
      refreshTorn();
    } catch (e) {
      state.loginStatus = 'none';
      state.loginError = serverErrorText(e);
      renderAll();
    }
  }

  function sessionEnded() {
    state.token = '';
    state.loginStatus = 'none';
    state.dibs = {};
    state.version = -1;
    store.del('token');
    if (state.key && !autoReloginTried) {
      autoReloginTried = true;
      login(state.key);
    } else {
      state.loginError = 'You were logged out. Log in again.';
      renderAll();
    }
  }

  async function logout() {
    const token = state.token;
    state.token = '';
    state.key = '';
    state.me = null;
    state.loginStatus = 'none';
    state.loginError = '';
    state.dibs = {};
    state.home = {};
    state.enemy = {};
    state.war = null;
    store.del('token');
    store.del('key');
    if (SITE) { try { localStorage.removeItem('apiKey'); } catch (e) { /* storage blocked */ } }
    store.del('me');
    renderAll();
    if (token) rpc('logout', { p_token: token }).catch(() => {});
  }

  let lastFeedFull = 0;
  async function pollServer() {
    if (serverBusy || !state.token) return;
    serverBusy = true;
    lastServer = Date.now();
    const warId = state.war ? state.war.id : null;
    const useFeed = state.feedOK && warId != null;
    // Every 5 minutes ask for the whole enemy list, in case someone left the faction.
    // (Status changes come every 2 seconds regardless; this is only a safety check.)
    const full = !state.feedSeq || Date.now() - lastFeedFull > 5 * 60000;
    try {
      const args = { p_token: state.token, p_war_id: warId, p_since: state.versionWar === warId ? state.version : -1 };
      if (useFeed) { args.p_feed_since = full ? 0 : state.feedSeq; if (full) lastFeedFull = Date.now(); }
      let r;
      try {
        r = await rpc(useFeed ? 'sync' : 'get_state', args);
      } catch (e) {
        // Server hasn't got the shared feed yet: fall back to each phone asking Torn itself.
        if (useFeed && /sync/.test(e.message || '')) { state.feedOK = false; lastServer = 0; return; }
        throw e;
      }
      if (!r.ok) return;
      if (r.feed) {
        applyFeed(r.feed);
        if (r.feed.turn) fetchEnemy(true); // our turn to ask Torn for everyone
      }
      state.serverOffset = r.server_now - localNow();
      state.serverError = '';
      loadShared(!state.sharedLoaded);
      if (r.changed) {
        const wasLead = state.isLead;
        const oldMsg = state.settings.message;
        state.version = r.version;
        state.versionWar = warId;
        state.settings = r.settings;
        state.isLead = !!(r.me && r.me.is_lead);
        if (r.me && r.me.faction_id) state.sessionFaction = Number(r.me.faction_id);
        state.dibs = {};
        for (const d of r.dibs || []) state.dibs[d.target_id] = d;
        syncDibNotifications(true);
        if (wasLead !== state.isLead || oldMsg !== state.settings.message) renderAll();
        else scheduleRender();
      }
    } catch (e) {
      state.serverError = serverErrorText(e) + ' Retrying…';
      scheduleRender();
    } finally {
      serverBusy = false;
    }
  }

  // -------------------------------------------------------------------
  // FF Scouter battle stat estimates (ffscouter.com). Members run the FF Scouter
  // script too, so use the key it already saved on this device (it's registered
  // with FF Scouter). Falls back to the member's JRF War key. Cached for 6 hours.
  // -------------------------------------------------------------------
  let lastFF = 0, ffWait = 60000;
  function ffKey() {
    for (const name of ['ffsv3-configkey']) {
      try {
        const v = JSON.parse(localStorage.getItem(name) || 'null');
        const k = v && typeof v === 'object' ? v.value : v;
        if (isKey(k)) return k;
      } catch (e) { /* not there */ }
    }
    if (SITE) return ''; // the website never asks FF Scouter: it reads the stats JRF members shared
    return state.key;
  }

  // Your own estimated battle stats (members' stats are shared too), for the colours and FF.
  function myBS() {
    const f = state.ff[myId()];
    return f && f.bs ? f.bs : 0;
  }
  // Fair fight: FF Scouter's own number when we fetched it ourselves; otherwise
  // worked out from the stats (Torn: 1 + 8/3 x their stats / yours, at most 3).
  function ffOf(f) {
    if (!f) return null;
    if (f.ff != null) return f.ff;
    const mine = myBS();
    if (!mine || !f.bs) return null;
    return Math.min(3, 1 + (8 / 3) * (f.bs / mine));
  }
  // How big they are next to you, as colour bands (same idea as WTFight's defaults).
  const BS_BANDS = [[19, '#9ca3af', 'much weaker'], [38, '#ffffff', 'weaker'], [57, '#05df72', 'good hit'],
    [75, '#51a2ff', 'good hit'], [115, '#ff8904', 'about your size'], [Infinity, '#ef4444', 'stronger than you']];
  function bsBand(f) {
    const mine = myBS();
    if (!mine || !f || !f.bs) return null;
    const pct = (f.bs / mine) * 100;
    const b = BS_BANDS.find((x) => pct <= x[0]);
    return { pct, color: b[1], word: b[2] };
  }
  function ago(sec) {
    const d = Math.max(0, Date.now() / 1000 - sec);
    if (d < 3600) return Math.max(1, Math.round(d / 60)) + ' min';
    if (d < 86400) return Math.round(d / 3600) + ' h';
    return Math.round(d / 86400) + ' day' + (Math.round(d / 86400) === 1 ? '' : 's');
  }
  function bsInfo(m) {
    const f = state.ff[m.id];
    if (!f || !f.bs) return m.name + ': no battle stats yet. They appear once a JRF member with FF Scouter opens the war page.';
    const band = bsBand(f), ff = ffOf(f);
    return m.name + ': about ' + (f.bsText || fmtBS(f.bs)) + ' battle stats' +
      (band ? ' (' + Math.round(band.pct) + '% of yours, ' + band.word + ')' : '') +
      (ff != null ? ', FF ' + ff.toFixed(2) : '') +
      '. FF Scouter estimate' + (f.at ? ', ' + ago(f.at) + ' old' : '') +
      (f.src === 'shared' ? ', shared by JRF.' : '.');
  }

  // Share what we got from FF Scouter with the faction (the website and anyone without FF Scouter).
  function pushStats(ids) {
    if (!state.token || DEMO) return;
    const rows = ids.map((id) => state.ff[id]).map((f, i) => f && f.bs ? { id: Number(ids[i]), bs: Math.round(f.bs), t: f.bsText || '', e: Math.round(f.at || 0) } : null).filter(Boolean);
    if (rows.length) rpc('push_stats', { p_token: state.token, p_stats: rows }).catch(() => {});
  }

  // Download stats other members shared (every 2 minutes, only what's new).
  let lastShared = 0, sharedBusy = false;
  async function loadShared(force) {
    if (!state.token || DEMO || sharedBusy) return;
    if (!force && Date.now() - lastShared < 120000) return;
    sharedBusy = true;
    lastShared = Date.now();
    try {
      const first = !state.sharedLoaded;
      const r = await rpc('get_stats', { p_token: state.token, p_since: first ? 0 : state.statsSince });
      if (!r || !r.ok) { sharedFailed(); return; }
      if (first) {
        // Stats this phone got from FF Scouter earlier that the server doesn't have yet: share them now.
        const onServer = new Set((r.stats || []).map((row) => String(row.id)));
        const mine = Object.keys(state.ff).filter((id) => !onServer.has(String(id)) && state.ff[id] && state.ff[id].bs && state.ff[id].src !== 'shared');
        if (mine.length) pushStats(mine.slice(0, 500));
      }
      for (const row of r.stats || []) {
        const old = state.ff[row.id];
        if (old && (old.got || old.at || 0) >= Number(row.g) - 60) continue; // ours is as new
        state.ff[row.id] = { ff: null, bs: row.bs == null ? null : Number(row.bs), bsText: row.t || '', at: Number(row.e) || 0, got: Number(row.g) || 0, src: 'shared' };
      }
      state.statsSince = Math.max(0, Number(r.server_now) - 5);
      store.set('ff', state.ff);
      store.set('statsSince', state.statsSince);
      state.sharedLoaded = true;
      loadFF(); // fill in whatever nobody has shared yet
      scheduleRender();
    } catch (e) {
      sharedFailed();
    } finally {
      sharedBusy = false;
    }
  }
  // No shared stats from the server: try again in a minute, and meanwhile use FF Scouter ourselves.
  function sharedFailed() {
    lastShared = Date.now() - 60000;
    if (!state.sharedLoaded) { state.sharedLoaded = true; loadFF(); scheduleRender(); }
  }

  async function loadFF() {
    if (DEMO) { // made-up numbers for the demo
      for (const id of Object.keys(state.enemy)) {
        if (state.ff[id]) continue;
        const ff = 1 + ((Number(id) * 37) % 40) / 10;
        state.ff[id] = { ff, bs: Math.round(2e8 * ff * ff), bsText: '', at: Date.now() / 1000 };
      }
      return;
    }
    const key = ffKey();
    if (!key || Date.now() - lastFF < ffWait) return;
    if (state.token && !state.sharedLoaded) return; // see what the faction already has first, so FF Scouter is only asked once
    // Enemies first, then JRF members (for everyone's colours). Fresh = fetched by anyone in the last 6 hours.
    const fresh = Date.now() / 1000 - 6 * 3600;
    const stale = (id) => !state.ff[id] || (state.ff[id].got || state.ff[id].at || 0) < fresh;
    const ids = Object.keys(state.enemy).filter(stale).concat(Object.keys(state.home).filter(stale));
    if (!ids.length) return;
    lastFF = Date.now();
    try {
      const { data } = await getJSON('https://ffscouter.com/api/v1/get-stats?key=' + encodeURIComponent(key) +
        '&targets=' + ids.slice(0, 200).join(','), 15000);
      if (Array.isArray(data)) {
        const now = Date.now() / 1000;
        for (const r of data) {
          if (!r || !r.player_id) continue;
          state.ff[r.player_id] = {
            ff: r.fair_fight == null ? null : Number(r.fair_fight),
            bs: r.bs_estimate == null ? null : Number(r.bs_estimate),
            bsText: r.bs_estimate_human || '',
            at: Number(r.last_updated) || now,
            got: now,
            src: 'ff',
          };
        }
        store.set('ff', state.ff);
        pushStats(data.map((r) => r && r.player_id).filter(Boolean));
        state.ffError = '';
        ffWait = 60000;
      } else {
        state.ffError = 'unavailable'; // no message: shared stats (if any) still show
        ffWait = 5 * 60000;
      }
    } catch (e) {
      state.ffError = 'unavailable';
      ffWait = 5 * 60000;
    }
    scheduleRender();
  }

  function fmtBS(n) {
    if (!n) return '';
    const units = [[1e12, 't'], [1e9, 'b'], [1e6, 'm'], [1e3, 'k']];
    for (const [v, u] of units) if (n >= v) return (n / v).toFixed(n / v < 10 ? 1 : 0) + u;
    return String(Math.round(n));
  }

  // Travel: Torn doesn't say when a flight lands, so remember when we first saw
  // each enemy take off. Standard flight times in minutes (one way); the fastest
  // way to fly (business class) takes 30% of that.
  const FLIGHT_MIN = {
    'Mexico': 26, 'Cayman Islands': 35, 'Canada': 41, 'Hawaii': 134, 'United Kingdom': 159,
    'Argentina': 167, 'Switzerland': 175, 'Japan': 225, 'China': 242, 'UAE': 271, 'South Africa': 297,
  };
  // Short names so the Status column fits on small phones.
  const SHORT_PLACE = { 'Cayman Islands': 'Cayman', 'United Kingdom': 'UK', 'South Africa': 'S. Africa', 'Switzerland': 'Swiss' };
  const shortPlace = (p) => { p = String(p || '').replace(/^the /i, '').trim(); return SHORT_PLACE[p] || p; };

  let travelPrimed = false;
  function trackTravel() {
    const now = tornNow();
    const seen = state.travel;
    for (const m of Object.values(state.enemy)) {
      if (m.state !== 'Traveling') { delete seen[m.id]; continue; }
      if (seen[m.id] && seen[m.id].desc === m.desc) continue;
      // First look at this page: they may have left long ago, so the time is unknown.
      seen[m.id] = { desc: m.desc, seen: now, exact: travelPrimed };
    }
    for (const id of Object.keys(seen)) if (!state.enemy[id]) delete seen[id];
    travelPrimed = true;
    store.set('travel', seen);
  }

  // Flying: just the plane and where they're heading ("✈ UK", "✈ Torn").
  // Torn writes "Traveling from Torn to United Kingdom" / "Traveling from United Kingdom to Torn"
  // (older wording: "Traveling to X" / "Returning to Torn from X").
  function travelInfo(m) {
    const d = String(m.desc || '').trim();
    let dest = '', from = '';
    let x;
    if ((x = /from (.+?) to (.+)$/i.exec(d))) { from = x[1]; dest = x[2]; }
    else if ((x = /^Returning to Torn from (.+)$/i.exec(d))) { from = x[1]; dest = 'Torn'; }
    else if ((x = /to (.+)$/i.exec(d))) { dest = x[1]; from = 'Torn'; }
    dest = dest.replace(/^the /i, '').trim();
    const place = (/^torn$/i.test(dest) ? from : dest).replace(/^the /i, '').trim(); // the foreign end, for flight times
    const label = dest ? '✈ ' + (/^torn$/i.test(dest) ? 'Torn' : shortPlace(dest)) : '✈';
    const t = state.travel[m.id];
    const mins = FLIGHT_MIN[place];
    if (!t || !t.exact || !mins) return { label, landMin: 0, landMax: 0 };
    return { label, landMin: t.seen + mins * 60 * 0.3, landMax: t.seen + mins * 60 };
  }

  // ===================================================================
  // 6. Dibs
  // ===================================================================
  const myId = () => (state.me ? Number(state.me.id) : 0);
  const dibAlive = (d) => d && d.expires > serverNow();

  // True when a dibbed target has obviously been hit (back in hospital for longer) or flew off.
  function dibStale(d, m) {
    if (!m) return false;
    if (m.state === 'Traveling') return true;
    return m.state === 'Hospital' && m.until > Number(d.baseline_until) + 30;
  }

  function liveDib(targetId) {
    const d = state.dibs[targetId];
    if (!dibAlive(d)) return null;
    if (dibStale(d, state.enemy[targetId])) return null;
    return d;
  }

  function myDibs() {
    return Object.values(state.dibs).filter((d) => Number(d.player_id) === myId() && liveDib(d.target_id));
  }

  function dibButton(m) {
    const d = liveDib(m.id);
    if (state.pending[m.id]) return { kind: 'busy', label: '…' };
    if (d) {
      if (Number(d.player_id) === myId()) return { kind: 'mine', label: 'Release', dibId: d.id };
      return { kind: 'taken', label: d.player_name || 'Taken' };
    }
    if (!state.war || state.settings.max_dibs === 0) return { kind: 'none' };
    if (m.state === 'Okay' || m.state === 'Abroad') return { kind: 'open', label: 'Dib' };
    if (m.state === 'Hospital') {
      const opensAt = m.until - state.settings.dib_open_seconds;
      if (opensAt <= tornNow()) return { kind: 'open', label: 'Dib' };
      return { kind: 'wait', opensAt };
    }
    return { kind: 'none' };
  }

  async function claim(targetId) {
    const m = state.enemy[targetId];
    if (!m || !state.war || state.pending[targetId]) return;
    state.pending[targetId] = true;
    scheduleRender();
    try {
      const r = await rpc('claim_dib', {
        p_token: state.token,
        p_war_id: state.war.id,
        p_target_id: m.id,
        p_target_name: m.name,
        p_state: m.state,
        p_until: m.until || 0,
      });
      if (r.ok || (r.reason === 'taken' && Number(r.by_id) === myId())) {
        state.dibs[m.id] = r.dib;
        toast('Dibbed ' + m.name + '. Go get them.');
        vibrate(40);
      } else if (r.reason === 'taken') {
        if (r.dib) state.dibs[m.id] = r.dib;
        toast((r.by || 'Someone') + ' got ' + m.name + ' first.');
      } else if (r.reason === 'limit') {
        toast('You already have ' + r.max + ' dib' + (r.max === 1 ? '' : 's') + '. Release one first.');
      } else if (r.reason === 'not_open') {
        toast('Dibs on ' + m.name + ' open at ' + Math.round(state.settings.dib_open_seconds / 60) + ' min left.');
      } else if (r.reason === 'not_attackable') {
        toast(m.name + ' can\'t be attacked right now.');
      } else if (r.reason === 'dibs_disabled') {
        toast('Dibs are switched off by your leads.');
      } else if (r.reason !== 'auth') {
        toast('Dib failed (' + r.reason + ').');
      }
    } catch (e) {
      toast('Couldn\'t reach the JRF server.');
    } finally {
      delete state.pending[targetId];
      lastServer = 0;
      scheduleRender();
    }
  }

  async function release(targetId, dibId) {
    if (state.pending[targetId]) return;
    state.pending[targetId] = true;
    scheduleRender();
    try {
      const r = await rpc('release_dib', { p_token: state.token, p_dib_id: dibId });
      if (r.ok || r.reason === 'not_found') delete state.dibs[targetId];
    } catch (e) {
      toast('Couldn\'t reach the JRF server.');
    } finally {
      delete state.pending[targetId];
      lastServer = 0;
      scheduleRender();
    }
  }

  // Tell the server about dibbed targets that have clearly been hit, so they free up for everyone.
  function checkDibbedTargets() {
    if (!state.war || !state.token) return;
    for (const d of Object.values(state.dibs)) {
      const m = state.enemy[d.target_id];
      if (!m || !dibStale(d, m)) continue;
      if (reported[d.id] && Date.now() - reported[d.id] < 30000) continue;
      reported[d.id] = Date.now();
      rpc('report_target', {
        p_token: state.token, p_war_id: state.war.id, p_target_id: m.id, p_state: m.state, p_until: m.until || 0,
      }).then(() => { lastServer = 0; }).catch(() => {});
    }
  }

  async function saveLeadSettings(form) {
    const num = (name) => {
      const v = parseInt(form.querySelector('[name="' + name + '"]').value, 10);
      return Number.isFinite(v) ? v : null;
    };
    try {
      const r = await rpc('update_settings', {
        p_token: state.token,
        p_open_minutes: num('open'),
        p_max_dibs: num('max'),
        p_hold_minutes: num('hold'),
        p_message: form.querySelector('[name="message"]').value.trim(),
      });
      if (r.ok) toast('Faction settings saved.');
      else if (r.reason === 'bad_value') toast('One of those numbers is out of range.');
      else if (r.reason === 'not_lead') toast('Only leads can change these.');
      lastServer = 0;
    } catch (e) {
      toast('Couldn\'t reach the JRF server.');
    }
  }

  // ===================================================================
  // 7. Sorting and filtering
  // ===================================================================
  const STATE_RANK = { Okay: 0, Hospital: 1, Abroad: 2, Traveling: 3, Jail: 4 };
  const ONLINE_RANK = { Online: 0, Idle: 1, Offline: 2 };

  function compareMembers(a, b) {
    const ra = STATE_RANK[a.state] ?? 5, rb = STATE_RANK[b.state] ?? 5;
    if (ra !== rb) return ra - rb;
    if (a.state === 'Hospital' || a.state === 'Jail') return a.until - b.until;
    if (a.state === 'Okay') {
      // Okay: biggest battle stats first (unknown stats go last).
      const ba = (state.ff[a.id] && state.ff[a.id].bs) || -1, bb = (state.ff[b.id] && state.ff[b.id].bs) || -1;
      if (ba !== bb) return bb - ba;
    }
    const oa = ONLINE_RANK[a.online] ?? 3, ob = ONLINE_RANK[b.online] ?? 3;
    if (oa !== ob) return oa - ob;
    return a.name.localeCompare(b.name);
  }

  const FILTERS = {
    all: { label: 'All', test: () => true },
    hit: {
      label: 'Hittable',
      test: (m) => m.state === 'Okay' || (m.state === 'Hospital' && m.until - tornNow() <= state.settings.dib_open_seconds),
    },
    hosp: { label: 'Hospital', test: (m) => m.state === 'Hospital' },
    abroad: { label: 'Abroad', test: (m) => m.state === 'Abroad' || m.state === 'Traveling' },
    online: { label: 'Online', test: (m) => m.online === 'Online' },
    away: { label: 'Idle/Off', test: (m) => m.online !== 'Online' },
  };

  // Someone whose hospital/jail time has run out is out, even if Torn hasn't said so yet.
  function liveMember(m) {
    if ((m.state === 'Hospital' || m.state === 'Jail') && m.until && m.until <= tornNow()) {
      return Object.assign({}, m, { state: 'Okay', desc: 'Okay', until: 0 });
    }
    return m;
  }

  function visibleMembers(members, withFilter) {
    const q = state.search.trim().toLowerCase();
    const f = withFilter ? (FILTERS[state.filter] || FILTERS.all).test : () => true;
    // Your dib keeps its place in the list (it's tinted green instead of jumping to the top).
    return Object.values(members)
      .map(liveMember)
      .filter((m) => f(m) && (!q || m.name.toLowerCase().includes(q) || String(m.id) === q))
      .sort(compareMembers);
  }

  // ===================================================================
  // 8. Drawing the UI (inside a shadow root so Torn's CSS can't mess with it)
  // ===================================================================
  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .fab {
      position: fixed; bottom: 84px; z-index: 2147483000;
      width: 52px; height: 52px; border-radius: 50%; border: 2px solid #3d6b4f;
      background: #18201b; color: #9ee6b4; font: 700 13px/1 Arial, sans-serif;
      display: flex; align-items: center; justify-content: center; cursor: pointer;
      box-shadow: 0 3px 10px rgba(0,0,0,.45); -webkit-tap-highlight-color: transparent;
    }
    .fab[hidden] { display: none; }
    .fab.left { left: 12px; } .fab.right { right: 12px; }
    /* Phones: sit higher, clear of the bottom of the screen where people tap items (Xanax etc). */
    .fab.phone { bottom: 150px; }
    .badge {
      position: absolute; top: -4px; right: -4px; min-width: 20px; height: 20px; padding: 0 5px;
      border-radius: 10px; background: #e0a43a; color: #1a1408; font-size: 12px; line-height: 20px; text-align: center;
    }
    .panel {
      position: fixed; inset: 0; z-index: 2147483001; display: flex; flex-direction: column;
      background: #121417; color: #e6e9ee; font: 14px/1.4 Arial, Helvetica, sans-serif;
      -webkit-text-size-adjust: 100%;
    }
    .panel[hidden] { display: none; }
    .wrap { width: 100%; max-width: 640px; margin: 0 auto; }
    header { background: #1b1f24; border-bottom: 1px solid #2a3038; padding: 10px 12px 8px; padding-top: max(10px, env(safe-area-inset-top)); }
    .htop { display: flex; align-items: center; gap: 8px; }
    .htitle { flex: 1; min-width: 0; font-weight: 700; font-size: 15px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .vs { color: #8a929c; font-weight: 400; padding: 0 4px; }
    .close { width: 40px; height: 40px; border: 0; border-radius: 8px; background: #262c33; color: #e6e9ee; font-size: 22px; cursor: pointer; }
    .hstats { display: flex; flex-wrap: wrap; gap: 6px 14px; margin-top: 4px; color: #a6adb6; font-size: 13px; }
    .demo { color: #1a1408; background: #e0a43a; border-radius: 4px; padding: 0 6px; font-weight: 700; font-size: 11px; line-height: 18px; }
    .good { color: #6fd59a; font-weight: 700; } .bad { color: #f08d8d; font-weight: 700; }
    .msg { background: #1d2a33; color: #b7e1f7; padding: 8px 12px; font-size: 13px; border-bottom: 1px solid #2a3038; overflow-wrap: anywhere; }
    .notice { background: #3a2c1c; color: #f6c98d; padding: 6px 12px; font-size: 12px; }
    nav { display: flex; background: #1b1f24; border-bottom: 1px solid #2a3038; }
    nav button {
      flex: 1; height: 44px; border: 0; background: none; color: #8a929c; font: 600 14px Arial, sans-serif;
      border-bottom: 3px solid transparent; cursor: pointer;
    }
    nav button.on { color: #7dd3fc; border-bottom-color: #7dd3fc; }
    .tools { display: flex; flex-direction: column; gap: 8px; padding: 8px 12px; background: #15181c; border-bottom: 1px solid #2a3038; }
    .chips { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; }
    .chips::-webkit-scrollbar { display: none; }
    .chip {
      flex: 0 0 auto; height: 32px; padding: 0 12px; border-radius: 16px; border: 1px solid #39414b;
      background: #1e2329; color: #c9ced5; font: 600 13px Arial, sans-serif; cursor: pointer;
    }
    .chip.on { background: #233b49; border-color: #4e8199; color: #b7e7ff; }
    .search {
      width: 100%; height: 38px; padding: 0 12px; border-radius: 8px; border: 1px solid #39414b;
      background: #0f1215; color: #e6e9ee; font-size: 16px;
    }
    main { flex: 1; overflow-y: auto; -webkit-overflow-scrolling: touch; padding-bottom: env(safe-area-inset-bottom); }
    .row { display: flex; align-items: center; gap: 10px; padding: 8px 12px; border-bottom: 1px solid #22272e; min-height: 58px; }
    .row.mine { background: #1f2a1f; }
    .dot { flex: 0 0 10px; width: 10px; height: 10px; border-radius: 50%; background: #5b636d; }
    .dot.Online { background: #6fd59a; } .dot.Idle { background: #e8b04f; }
    .who { flex: 1; min-width: 0; }
    .name { display: block; color: #e6e9ee; text-decoration: none; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .sub { font-size: 12px; color: #8a929c; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .st.ok { color: #6fd59a; } .st.hosp { color: #f08d8d; } .st.travel { color: #7dd3fc; } .st.jail { color: #f3ad73; } .st.other { color: #a6adb6; }
    .dibbedby { color: #e8b04f; }
    .acts { display: flex; gap: 6px; flex: 0 0 auto; }
    .btn {
      min-width: 70px; height: 40px; padding: 0 10px; border-radius: 8px; border: 1px solid #4e5761;
      background: #262c33; color: #e6e9ee; font: 700 13px Arial, sans-serif; cursor: pointer;
      display: inline-flex; align-items: center; justify-content: center; text-decoration: none; white-space: nowrap;
      -webkit-tap-highlight-color: transparent;
    }
    .btn:disabled { opacity: .55; cursor: default; }
    .btn.dib { background: #233b49; border-color: #4e8199; color: #b7e7ff; }
    .btn.mine { background: #2f4a2f; border-color: #5c9a5c; color: #c8f2c8; }
    .btn.taken { background: #3a2f1c; border-color: #6b5634; color: #f1cf8f; max-width: 96px; overflow: hidden; text-overflow: ellipsis; }
    .btn.wait { color: #a6adb6; }
    .btn.atk { background: #452d2f; border-color: #805254; color: #ffc3c3; min-width: 64px; }
    .btn.primary { background: #284757; border-color: #4e8199; color: #b7e7ff; }
    .btn.danger { background: #452d2f; border-color: #805254; color: #ffc3c3; }
    .btn.getkey { display: flex; align-items: center; justify-content: center; width: 100%; margin: 10px 0 14px; text-decoration: none; background: #2f4a2f; border-color: #5c9a5c; color: #c8f2c8; }
    .empty { padding: 40px 20px; text-align: center; color: #8a929c; }
    .pad { padding: 16px 12px 40px; display: flex; flex-direction: column; gap: 18px; }
    .card { background: #1b1f24; border: 1px solid #2a3038; border-radius: 10px; padding: 14px; display: flex; flex-direction: column; gap: 10px; }
    .card h3 { margin: 0; font-size: 15px; }
    .muted { color: #8a929c; font-size: 13px; margin: 0; }
    .err { color: #f08d8d; font-size: 13px; margin: 0; }
    label.field { display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: #c9ced5; }
    .input {
      height: 42px; padding: 0 12px; border-radius: 8px; border: 1px solid #39414b;
      background: #0f1215; color: #e6e9ee; font-size: 16px; width: 100%;
    }
    .input.key { font-family: ui-monospace, Consolas, monospace; letter-spacing: 1px; }
    .line { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    .toggle { width: 52px; height: 30px; border-radius: 15px; border: 1px solid #626a72; background: #3d4247; position: relative; cursor: pointer; flex: 0 0 auto; }
    .toggle::after { content: ''; position: absolute; top: 4px; left: 4px; width: 20px; height: 20px; border-radius: 50%; background: #c1c7cd; transition: left .12s; }
    .toggle.on { background: #365b6e; border-color: #6fa5bd; }
    .toggle.on::after { left: 26px; background: #b3e7ff; }
    .toast {
      position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); z-index: 2147483002;
      max-width: calc(100% - 32px); padding: 10px 16px; border-radius: 10px; background: #2b323a; color: #e6e9ee;
      border: 1px solid #4e5761; font: 14px Arial, sans-serif; box-shadow: 0 4px 14px rgba(0,0,0,.5);
      opacity: 0; pointer-events: none; transition: opacity .2s;
    }
    .toast.show { opacity: 1; }

    /* War section that sits inside Torn's faction war page */
    .sec { font: 13px/1.35 Arial, Helvetica, sans-serif; color: #e6e9ee; background: #15181c; border: 1px solid #2a3038; border-radius: 6px; margin: 8px 0; overflow: hidden; }
    .sbar { display: flex; align-items: center; gap: 8px; padding: 8px 10px; background: #1b1f24; border-bottom: 1px solid #2a3038; flex-wrap: wrap; }
    .stitle { font-weight: 700; color: #9ee6b4; margin-right: 4px; white-space: nowrap; }
    .sbar .chips { flex: 1; min-width: 0; }
    .sbar .srow { flex: 1 0 100%; order: 5; }
    .sbar .chips.srow { display: flex; gap: 4px; overflow: visible; }
    /* Top row (title, updated, JRF view, settings) stays on one line: "updated" shrinks first. */
    .sbar .fresh { flex: 1 1 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .sbar .vbtn { margin-left: 0; flex: 0 0 auto; } .sbar .stitle { flex: 0 0 auto; } .sbar > .tbtn { flex: 0 0 auto; }
    .sbar .chips.srow .chip { flex: 1 1 auto; min-width: 0; padding: 0 3px; white-space: nowrap; text-align: center; }
    .fresh { color: #8a929c; font-size: 11px; white-space: nowrap; } .fresh.old { color: #f6c98d; }
    .fresh.limit, .sec.jrf .fresh.limit { color: #ff6b6b; font-weight: 700; }
    .thead .bsff { text-align: right; cursor: pointer; white-space: nowrap; text-decoration: underline dotted; text-underline-offset: 3px; }
    .vsw { display: inline-flex; align-items: center; gap: 6px; margin-left: auto; color: #c9ced5; font-size: 12px; font-weight: 700; white-space: nowrap; }
    .vsw .toggle { width: 44px; height: 26px; } .vsw .toggle::after { width: 18px; height: 18px; top: 3px; left: 3px; }
    .vsw .toggle.on::after { left: 21px; }
    .sbar .chip { height: 28px; padding: 0 10px; font-size: 12px; }
    .ibtn { height: 28px; min-width: 32px; padding: 0 8px; border-radius: 6px; border: 1px solid #39414b; background: #1e2329; color: #c9ced5; font: 600 12px Arial, sans-serif; cursor: pointer; }
    .ibtn.on { background: #233b49; border-color: #4e8199; color: #b7e7ff; }
    .sec .msg, .sec .notice { padding: 6px 8px; }
    .sec .notice a { color: #f6c98d; }
    .thead, .trow { display: grid; grid-template-columns: minmax(0, 1fr) 36px 64px 112px 84px 78px; align-items: center; gap: 10px; padding: 0 10px; }
    .thead { height: 26px; color: #8a929c; font-size: 11px; font-weight: 700; text-transform: uppercase; background: #181c21; border-bottom: 1px solid #2a3038; }
    .trow { min-height: 42px; border-bottom: 1px solid #22272e; }
    .trow.mine { background: #1f2a1f; }
    .tname { display: flex; align-items: center; gap: 6px; min-width: 0; }
    .tname a { color: #e6e9ee; text-decoration: none; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .tlv { color: #a6adb6; text-align: center; }
    .tbs { font-weight: 700; text-align: right; white-space: nowrap; }
    .tbs.easy { color: #6fd59a; } .tbs.mid { color: #e8b04f; } .tbs.hard { color: #f08d8d; } .tbs.none { color: #5b636d; font-weight: 400; }
    .tst { font-size: 12px; overflow: hidden; }
    .tst .land { display: block; font-size: 11px; color: #8a929c; }
    .trow .btn { min-width: 0; width: 100%; height: 32px; padding: 0 4px; font-size: 12px; }
    .trow .btn.taken { max-width: none; }
    .sec .pad { padding: 10px; gap: 10px; }
    .sec .empty { padding: 16px; }
    .sec.act .thead, .sec.act .trow { grid-template-columns: minmax(0, 1fr) 36px 64px 84px 112px 84px 78px; }
    .thead > span:nth-child(2) { text-align: center; }
    .tact { font-size: 12px; white-space: nowrap; }
    .tact.Online { color: #6fd59a; } .tact.Idle { color: #e8b04f; } .tact.Offline { color: #8a929c; }
    .tname .tact { display: none; }
    .tname .nm { display: flex; flex-direction: column; min-width: 0; }
    @media (max-width: 480px) {
      .thead, .trow, .sec.act .thead, .sec.act .trow { grid-template-columns: minmax(0, 1fr) 24px 44px 72px 56px 56px; gap: 4px; padding: 0 6px; }
      .thead .hact, .trow > .tact { display: none; }
      .tname .tact { display: block; font-size: 11px; }
    }
    /* ---------- Torn look (copied from Torn's own war list, dark mode) ---------- */
    .sec {
      background: #333; border: 0; border-radius: 0 0 5px 5px; margin: 10px 0;
      font: 12px Arial, Helvetica, sans-serif; color: #ddd;
    }
    .sbar {
      background: linear-gradient(#555, #333); border: 0; padding: 0 8px; min-height: 34px; gap: 6px;
    }
    .stitle { font: 14px "Fjalla One", Arial, sans-serif; color: #fff; text-shadow: 0 0 2px #000; font-weight: 400; }
    .fresh { font: 11px Arial, sans-serif; color: #bbb; text-shadow: 0 0 2px #000; }
    .fresh.old { color: #ffb84d; }
    .sbar .srow { padding: 0 0 6px; }
    .tbtn, .sbar .chip, .sec .btn, .card .btn {
      height: 24px; min-width: 0; padding: 0 9px; border-radius: 5px; border: 1px solid #111;
      background: linear-gradient(#111 0%, #555 25%, #333 60%, #333 78%, #111 100%);
      color: #eee; font: 12px/22px "Fjalla One", Arial, sans-serif; text-transform: uppercase; letter-spacing: .2px;
      text-shadow: 0 0 5px #000; cursor: pointer; white-space: nowrap; box-shadow: none;
    }
    .tbtn:hover, .sbar .chip:hover, .sec .btn:not(:disabled):hover { background: linear-gradient(#222 0%, #666 25%, #444 60%, #444 78%, #222 100%); }
    .tbtn.on, .sbar .chip.on { background: linear-gradient(#0d2a0d 0%, #4a7a1c 25%, #3a5f16 60%, #3a5f16 78%, #0d2a0d 100%); color: #fff; }
    .vbtn { margin-left: auto; }
    .thead {
      background: linear-gradient(#555, #333); height: 34px; border: 0;
      font: 12px "Fjalla One", Arial, sans-serif; color: #fff; text-transform: none; text-shadow: 0 0 2px #000; font-weight: 400;
    }
    .trow {
      min-height: 34px; background: #333; border: 0; border-top: 1px solid #222; box-shadow: inset 0 1px 1px #444;
    }
    .trow:nth-child(even) { background: #2e2e2e; }
    .trow.mine { background: #2f3d22; }
    .tname a, .tname .nm a { color: #74c0fc; font-weight: 400; font-size: 12px; }
    .tname a:hover { text-decoration: underline; }
    .tlv { color: #fff; }
    .tbs { font-weight: 700; }
    .tbs.easy { color: #82c91e; } .tbs.mid { color: #fcc419; } .tbs.hard { color: #ff8787; } .tbs.none { color: #777; }
    .st.ok { color: #82c91e; } .st.hosp { color: #ff8787; } .st.travel { color: #3bc9db; } .st.jail { color: #ffa94d; } .st.other { color: #ccc; }
    .tst .land { color: #999; }
    .dot { width: 8px; height: 8px; flex-basis: 8px; background: #777; }
    .dot.Online { background: #82c91e; } .dot.Idle { background: #fcc419; }
    .tact.Online { color: #82c91e; } .tact.Idle { color: #fcc419; } .tact.Offline { color: #999; }
    /* Dib buttons */
    .trow .btn { height: 24px; width: 100%; padding: 0 4px; font-size: 12px; line-height: 22px; }
    .trow .btn.mine { background: linear-gradient(#0d2a0d 0%, #4a7a1c 25%, #3a5f16 60%, #3a5f16 78%, #0d2a0d 100%); color: #fff; }
    .trow .btn.taken, .trow .btn.taken:disabled { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: center; background: #2a2a2a; border-color: #222; color: #ccc; text-transform: none; font: 12px/22px Arial, sans-serif; text-shadow: none; }
    .trow .btn.wait, .trow .btn:disabled { background: #2a2a2a; border-color: #222; color: #999; text-shadow: none; opacity: 1; cursor: default; }
    /* Attack is a plain blue link, like Torn's own list */
    .trow .btn.atk { background: none; border: 0; padding: 0; color: #74c0fc; font: 11px Arial, sans-serif; text-transform: none; text-shadow: none; }
    .trow .btn.atk:hover { text-decoration: underline; background: none; }
    .sec .msg { background: #2a2a2a; color: #ddd; border-bottom: 1px solid #222; font-size: 12px; }
    .sec .notice { background: #3d2a1a; color: #ffb84d; font-size: 12px; }
    .sec .empty { color: #999; }
    /* Login, settings */
    .card { background: #333; border: 0; border-radius: 5px; padding: 10px; gap: 8px; box-shadow: inset 0 1px 1px #444; }
    .card h3 { font: 14px "Fjalla One", Arial, sans-serif; color: #fff; font-weight: 400; }
    .muted { color: #bbb; font-size: 12px; }
    .err { color: #ff8787; font-size: 12px; }
    .input { height: 30px; border-radius: 5px; border: 1px solid #111; background: #222; color: #ddd; font-size: 14px; box-shadow: inset 0 1px 2px #000; }
    .btn.getkey, .btn.primary { height: 30px; width: 100%; line-height: 28px; }
    .btn.getkey { background: linear-gradient(#0d2a0d 0%, #4a7a1c 25%, #3a5f16 60%, #3a5f16 78%, #0d2a0d 100%); color: #fff; margin: 4px 0; }
    .btn.danger { color: #ff8787; }
    label.field { color: #ddd; font-size: 12px; }
    .toggle { background: #222; border-color: #111; } .toggle.on { background: #3a5f16; border-color: #111; }
    .toggle::after { background: #ccc; } .toggle.on::after { background: #fff; }
    .fab { background: linear-gradient(#555, #333); border: 1px solid #111; color: #fff; font: 13px "Fjalla One", Arial, sans-serif; text-shadow: 0 0 2px #000; }
    .toast { background: #333; border: 1px solid #111; color: #ddd; font: 12px Arial, sans-serif; box-shadow: 0 2px 8px rgba(0,0,0,.6); border-radius: 5px; }
    @media (max-width: 480px) {
      .tbtn, .sbar .chip { padding: 0 7px; font-size: 11px; }
      .trow .btn { font-size: 11px; }
    }
    /* ---------- JRF theme (matches the JRF Reloaded announcement) ---------- */
    .sec.jrf { background: #111; border: 2px solid #8b0000; border-radius: 0; font: 12px Arial, Helvetica, sans-serif; color: #ddd; }
    .sec.jrf .sbar { background: #111; border-bottom: 2px solid #8b0000; padding: 6px 10px; min-height: 40px; }
    .sec.jrf .stitle { font: 700 14px Arial, sans-serif; letter-spacing: 3px; text-transform: uppercase; color: #ddd; text-shadow: none; }
    .sec.jrf .stitle::before { content: ''; display: inline-block; width: 4px; height: 14px; background: #c40000; margin-right: 8px; vertical-align: -2px; }
    .sec.jrf .fresh { color: #999; text-shadow: none; letter-spacing: 1px; }
    .sec.jrf .fresh.old { color: #ff6b6b; }
    .sec.jrf .tbtn, .sec.jrf .sbar .chip {
      height: 26px; padding: 0 10px; border-radius: 0; border: 1px solid #3a0d0d; background: #202020; color: #aaa;
      font: 700 11px/24px Arial, sans-serif; letter-spacing: 1.5px; text-transform: uppercase; text-shadow: none;
    }
    .sec.jrf .tbtn:hover, .sec.jrf .sbar .chip:hover { background: #2a1515; color: #ddd; }
    .sec.jrf .tbtn.on, .sec.jrf .sbar .chip.on { background: #c40000; border-color: #e00000; color: #fff; }
    .sec.jrf .thead {
      background: #1a1a1a; height: 30px; border-bottom: 1px solid #8b0000;
      font: 700 11px Arial, sans-serif; letter-spacing: 2px; text-transform: uppercase; color: #c40000; text-shadow: none;
    }
    .sec.jrf .trow { background: #161616; border: 0; border-bottom: 1px solid #222; box-shadow: inset 3px 0 0 transparent; min-height: 38px; }
    .sec.jrf .trow:nth-child(even) { background: #1b1b1b; }
    .sec.jrf .trow.mine { background: #2a0d0d; box-shadow: inset 3px 0 0 #c40000; }
    .sec.jrf .tname a, .sec.jrf .tname .nm a { color: #ddd; font-weight: 700; }
    .sec.jrf .tname a:hover { color: #ff4d4d; text-decoration: none; }
    .sec.jrf .tlv { color: #999; }
    .sec.jrf .tbs.easy { color: #6fd59a; } .sec.jrf .tbs.mid { color: #e8b04f; } .sec.jrf .tbs.hard { color: #f08d8d; }
    .sec.jrf .st.ok { color: #6fd59a; } .sec.jrf .st.hosp { color: #f08d8d; } .sec.jrf .st.travel { color: #7dd3fc; }
    .sec.jrf .dot { background: #555; } .sec.jrf .dot.Online { background: #6fd59a; } .sec.jrf .dot.Idle { background: #e8b04f; }
    /* Dib: calm dark button with a grey outline. Attack (below) is the loud red one. */
    .sec.jrf .trow .btn {
      height: 26px; border-radius: 0; border: 1px solid #555; background: #1e1e1e; color: #cfcfcf;
      font: 700 11px/24px Arial, sans-serif; letter-spacing: 1.5px; text-transform: uppercase; text-shadow: none;
    }
    .sec.jrf .trow .btn:not(:disabled):hover { background: #2a2a2a; border-color: #888; color: #fff; }
    .sec.jrf .trow .btn.mine { background: #111; border-color: #c40000; color: #ff6b6b; }
    .sec.jrf .trow .btn.taken, .sec.jrf .trow .btn.taken:disabled { background: #202020; border-color: #3a0d0d; color: #ccc; letter-spacing: 0; text-transform: none; font: 700 12px/24px Arial, sans-serif; }
    .sec.jrf .trow .btn.wait, .sec.jrf .trow .btn:disabled { background: #1a1a1a; border-color: #2a2a2a; color: #777; }
    .sec.jrf .trow .btn.atk {
      display: flex; align-items: center; justify-content: center; box-sizing: border-box; text-decoration: none;
      background: #c40000; border: 1px solid #e00000; color: #fff; padding: 0 2px;
      font: 700 11px/24px Arial, sans-serif; letter-spacing: 1.5px; text-transform: uppercase;
    }
    .sec.jrf .trow .btn.atk:hover { background: #e00000; color: #fff; text-decoration: none; }
    .sec.jrf .msg { background: #202020; color: #ddd; border-left: 4px solid #8b0000; border-bottom: 0; }
    .sec.jrf .notice { background: #2a0d0d; color: #ff9b9b; }
    .sec.jrf .card { background: #202020; border-left: 4px solid #8b0000; border-radius: 0; box-shadow: none; }
    .sec.jrf .card h3 { font: 700 13px Arial, sans-serif; letter-spacing: 2px; text-transform: uppercase; color: #ddd; }
    .sec.jrf .input { border-radius: 0; border: 1px solid #3a0d0d; background: #111; box-shadow: none; }
    .sec.jrf .card .btn, .sec.jrf .btn.primary, .sec.jrf .btn.getkey {
      border-radius: 0; border: 1px solid #e00000; background: #c40000; color: #fff; text-shadow: none;
      font: 700 12px/28px Arial, sans-serif; letter-spacing: 2px; text-transform: uppercase;
    }
    .sec.jrf .btn.danger { background: #202020; border-color: #8b0000; color: #ff6b6b; }
    .sec.jrf .toggle { background: #111; border-color: #3a0d0d; } .sec.jrf .toggle.on { background: #c40000; border-color: #e00000; }
    .fab.jrf { background: #111; border: 2px solid #8b0000; color: #ddd; font: 700 12px Arial, sans-serif; letter-spacing: 2px; text-shadow: none; }
    .fab.jrf .badge { background: #c40000; color: #fff; }
    @media (max-width: 480px) {
      .sec.jrf .tbtn, .sec.jrf .sbar .chip { padding: 0 7px; letter-spacing: 1px; }
      .sec.jrf .sbar .chips.srow .chip, .sbar .chips.srow .chip { padding: 0 3px; font-size: 9.5px; letter-spacing: 0; }
      .sec.jrf .trow .btn { letter-spacing: .5px; }
      .sec.jrf .trow .btn.atk { letter-spacing: .5px; }
      .sec.jrf .thead { letter-spacing: .5px; font-size: 10px; }
      .sec.jrf .stitle { letter-spacing: 2px; }
      .sec.jrf .vbtn { padding: 0 6px; letter-spacing: .5px; }
    }
    /* Small phones (360px wide and under): one size smaller, tighter columns. */
    @media (max-width: 360px) {
      .thead, .trow, .sec.act .thead, .sec.act .trow { grid-template-columns: minmax(56px, 1fr) 20px 38px 58px 48px 48px; gap: 3px; padding: 0 4px; }
      .trow, .tname a, .tname .nm a, .tst, .tbs, .tlv { font-size: 11px; }
      .tname { gap: 4px; } .dot { width: 6px; height: 6px; flex-basis: 6px; }
      .trow .btn, .sec.jrf .trow .btn { font-size: 10px; letter-spacing: 0; padding: 0 2px; }
      .trow .btn.atk { font-size: 8.5px; letter-spacing: 0; } .sec.jrf .trow .btn.atk { font-size: 10px; letter-spacing: 0; }
      .thead, .sec.jrf .thead { font-size: 8.5px; letter-spacing: 0; }
      .stitle, .sec.jrf .stitle { font-size: 12px; letter-spacing: 1px; }
      .sec.jrf .sbar .chips.srow .chip, .sbar .chips.srow .chip { font-size: 8.5px; padding: 0 2px; }
      .sec.jrf .vbtn, .vbtn { font-size: 10px; padding: 0 5px; letter-spacing: 0; }
    }
    /* Out of the fight (hospital / jail / flying): striped, darker, dimmed; timer + Dib stay bright. */
    .sec .trow.out:not(.mine), .sec.jrf .trow.out:not(.mine), .sec.jrf .trow.out:not(.mine):nth-child(even), .sec .trow.out:not(.mine):nth-child(even) {
      background: repeating-linear-gradient(135deg, rgba(255,255,255,.045) 0 6px, rgba(0,0,0,0) 6px 13px), #121212;
    }
    .sec .trow.out .tname, .sec .trow.out .tlv, .sec .trow.out .tbs, .sec .trow.out .tact { opacity: .38; }
    .sec .trow.out .btn.atk { opacity: .45; }
  `;

  const host = document.createElement('div');
  host.id = 'jrf-war-host';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = '<style>' + CSS + '</style>' +
    '<div class="fab" data-act="toggle">JRF<span class="badge" hidden></span></div>' +
    '<div class="panel" hidden></div>' +
    '<div class="toast"></div>';
  const fab = root.querySelector('.fab');
  const panel = root.querySelector('.panel');
  const toastEl = root.querySelector('.toast');

  function mount() {
    if (!document.body) return setTimeout(mount, 200);
    document.body.appendChild(host);
    store.del('open'); // the old full-screen panel is gone
    renderFab();
  }

  let toastTimer = null;
  function toast(text) {
    toastEl.textContent = text;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 3200);
  }
  function vibrate(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* not supported */ } }

  let savedOverflow = '';
  function setOpen(open) {
    state.open = open;
    store.set('open', open);
    if (open) {
      savedOverflow = document.documentElement.style.overflow;
      document.documentElement.style.overflow = 'hidden';
      renderAll();
      lastServer = 0;
      lastTorn = 0;
    } else {
      document.documentElement.style.overflow = savedOverflow;
      panel.hidden = true;
    }
    renderFab();
  }

  // -------------------------------------------------------------------
  // Login box on the faction page, so members can paste their key right
  // there instead of in the full-screen panel. Gone once logged in.
  // -------------------------------------------------------------------
  const IS_FACTION_PAGE = /\/factions\.php/.test(location.pathname);
  let inlineHost = null, inlineRoot = null, inlineSig = '';

  function inlineAnchor() {
    return document.querySelector('.content-wrapper') || document.querySelector('#mainContainer') || null;
  }

  function renderInlineLogin() {
    const want = IS_FACTION_PAGE && CONFIGURED && !DEMO && state.loginStatus !== 'ok' && !secVisible();
    if (!want) {
      if (inlineHost) { inlineHost.remove(); inlineHost = null; inlineRoot = null; inlineSig = ''; }
      return;
    }
    if (!inlineHost) {
      inlineHost = document.createElement('div');
      inlineHost.id = 'jrf-war-login';
      inlineHost.style.cssText = 'display:block;margin:0 0 10px 0;';
      inlineRoot = inlineHost.attachShadow({ mode: 'open' });
      inlineRoot.addEventListener('click', (e) => {
        const el = e.target.closest && e.target.closest('[data-act="login"]');
        if (!el) return;
        const input = inlineRoot.querySelector('[data-input="key"]');
        login(input ? input.value : '');
      });
      inlineRoot.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && e.target.dataset && e.target.dataset.input === 'key') login(e.target.value);
      });
      inlineRoot.addEventListener('input', (e) => {
        if (e.target.dataset && e.target.dataset.input === 'key') state.keyDraft = e.target.value;
      });
    }
    // Torn redraws parts of its page, so put the box back if it was removed.
    if (!inlineHost.isConnected) {
      const anchor = inlineAnchor();
      if (!anchor) return;
      anchor.insertBefore(inlineHost, anchor.firstChild);
    }
    const sig = state.loginStatus + '|' + (state.loginError || '');
    if (sig !== inlineSig) {
      inlineSig = sig;
      inlineRoot.innerHTML = '<style>' + CSS + ' .wrap{max-width:none} .pad{padding:0} .card{font:14px/1.4 Arial,sans-serif;color:#e6e9ee} h3{margin:0;font-size:16px}</style>' + loginHTML();
    }
  }

  // -------------------------------------------------------------------
  // War section: replaces the member lists on Torn's ranked war page with
  // one compact enemy list (name, level, FF Scouter stats, status, dib, attack).
  // -------------------------------------------------------------------
  let secHost = null, secRoot = null, secSig = '';

  function warPageParts() {
    const wrap = document.querySelector('#faction_war_list_id li.descriptions .desc-wrap');
    if (!wrap) return null;
    const enemyTab = wrap.querySelector('.tab-menu-cont.enemy-faction');
    const lists = enemyTab ? enemyTab.closest('.desc-wrap > *') : null;
    return { wrap, lists, filter: wrap.querySelector('#rankedWarFilter') };
  }

  function secAnchor() {
    if (SITE) {
      const room = document.getElementById('jrf-war-room');
      return room ? { wrap: room, lists: null, filter: null } : null;
    }
    const parts = warPageParts();
    if (parts) return parts;
    if (DEMO) { // the demo page has no Torn war list, so give it a spot of its own
      let spot = document.getElementById('jrf-demo-spot');
      if (!spot && document.body) { spot = document.createElement('div'); spot.id = 'jrf-demo-spot'; document.body.appendChild(spot); }
      return spot ? { wrap: spot, lists: null, filter: null } : null;
    }
    return null;
  }

  function secVisible() { return !!(secHost && secHost.isConnected); }

  function renderSection() {
    const parts = CONFIGURED ? secAnchor() : null;
    if (!parts) { if (secHost) secHost.remove(); return; }
    // War more than 48h away: JRF War is asleep, so show Torn's own list instead
    // (on the website: a note saying when the War Room opens).
    const asleep = !DEMO && state.loginStatus === 'ok' && state.war && !warOn();
    if (asleep && !SITE) {
      if (secHost) secHost.remove();
      for (const el of [parts.lists, parts.filter]) if (el) el.style.display = '';
      return;
    }
    if (!secHost) {
      secHost = document.createElement('div');
      secHost.id = 'jrf-war-section';
      secHost.style.cssText = 'display:block;';
      secRoot = secHost.attachShadow({ mode: 'open' });
      wireEvents(secRoot);
      secSig = '';
    }
    // Sit right where Torn's list starts (below Torn's war info bar and its graph link).
    // Torn redraws this area, so move back into place whenever it shifts.
    const before = parts.filter || parts.lists || null;
    if (!secHost.isConnected || secHost.parentElement !== parts.wrap || (before && secHost.nextElementSibling !== before)) {
      parts.wrap.insertBefore(secHost, before);
    }
    // Hide Torn's two-column list (and the filter box over it) while JRF view is on.
    const hide = state.loginStatus === 'ok' && state.prefs.jrfView;
    for (const el of [parts.lists, parts.filter]) if (el) el.style.display = hide ? 'none' : '';

    const sig = [asleep, state.loginStatus, state.loginError, state.showSettings, state.filter, state.isLead,
      state.settings.message, state.prefs.jrfView, state.prefs.attackNewTab, state.prefs.jrfTheme, state.prefs.showFF].join('|');
    if (sig !== secSig) {
      secSig = sig;
      let body;
      const viewSwitch = '<button class="tbtn vbtn' + (state.prefs.jrfView ? ' on' : '') + '" data-act="jrfview" aria-pressed="' + state.prefs.jrfView + '" ' +
        'title="Switch between the JRF War list and Torn&#39;s own list">JRF view: ' + (state.prefs.jrfView ? 'On' : 'Off') + '</button>';
      if (state.loginStatus !== 'ok') {
        body = loginHTML();
      } else if (asleep) {
        const opens = new Date((state.war.start - WAR_LEAD_SECONDS) * 1000);
        const starts = new Date(state.war.start * 1000);
        const when = (d) => d.toUTCString().replace(':00 GMT', ' TCT');
        body = '<div class="wrap pad"><div class="card"><h3>War Room opens soon</h3>' +
          '<p class="muted">Next war: <b>' + esc(state.war.enemy.name) + '</b>, starting ' + esc(when(starts)) + '.</p>' +
          '<p class="muted">The War Room switches on 48 hours before: ' + esc(when(opens)) + '.</p></div></div>';
      } else if (!state.prefs.jrfView && !SITE) {
        body = '<div class="sbar"><span class="stitle">JRF War</span><span class="muted" style="flex:1">Off · showing Torn&#39;s list</span>' + viewSwitch + '</div>';
      } else {
        const chips = Object.entries(FILTERS).map(([k, f]) =>
          '<button class="chip' + (state.filter === k ? ' on' : '') + '" data-act="filter" data-filter="' + k + '">' + f.label + '</button>').join('');
        body = '<div class="sbar"><span class="stitle">JRF War</span><span class="fresh"></span>' + (SITE ? '' : viewSwitch) +
          '<button class="tbtn' + (state.showSettings ? ' on' : '') + '" data-act="settings" title="Settings">⚙</button>' +
          '<div class="chips srow">' + chips + '</div></div>' +
          (state.settings.message ? '<div class="msg">' + esc(state.settings.message) + '</div>' : '') +
          '<div class="notices"></div>' +
          (state.showSettings ? settingsHTML() : '') +
          '<div class="thead"><span>Enemy</span><span>Lv</span><span class="bsff" data-act="bsff" title="Tap to switch between battle stats and fair fight">' + (state.prefs.showFF ? 'FF ⇄' : 'BS ⇄') + '</span>' + (state.filter === 'away' ? '<span class="hact">Activity</span>' : '') + '<span>Status</span><span>Dib</span><span></span></div>' +
          '<div class="list"></div>';
      }
      secRoot.innerHTML = '<style>' + CSS + '</style><div class="sec' + (state.filter === 'away' ? ' act' : '') + (state.prefs.jrfTheme ? ' jrf' : '') + '">' + body + '</div>';
    }
    if (touching) return;
    const notices = secRoot.querySelector('.notices');
    if (notices) {
      const noStats = SITE && state.sharedLoaded && Object.keys(state.enemy).length && !Object.keys(state.enemy).some((id) => state.ff[id] && state.ff[id].bs);
      const msgs = [state.tornError, state.serverError,
        noStats ? 'No battle stats yet. They appear here once a JRF member with FF Scouter opens the war page in Torn.' : ''].filter(Boolean);
      notices.innerHTML = msgs.map((t) => '<div class="notice">' + esc(t) + '</div>').join('');
    }
    const list = secRoot.querySelector('.list');
    const fresh = secRoot.querySelector('.fresh');
    if (fresh) fresh.dataset.ago = state.feedTs || '';
    if (list) { list.innerHTML = secListHTML(); fillTimers(secRoot); }
  }

  function secListHTML() {
    if (state.tornError && !Object.keys(state.enemy).length) return '<div class="empty">' + esc(state.tornError) + '</div>';
    if (!state.war) return '<div class="empty">' + (state.homeInfo ? 'No ranked war right now.' : 'Loading…') + '</div>';
    const list = visibleMembers(state.enemy, true);
    if (!list.length) return '<div class="empty">' + (Object.keys(state.enemy).length ? 'Nobody matches this filter.' : 'Loading enemies…') + '</div>';
    return list.map(secRow).join('');
  }

  // "Online", "Idle 12m", "Offline 3h": how long since they last did anything.
  function activityText(m) {
    if (m.online === 'Online') return 'Online';
    const ago = m.lastAction ? Math.max(0, tornNow() - m.lastAction) : 0;
    const t = !ago ? '' : ago < 3600 ? Math.max(1, Math.floor(ago / 60)) + 'm' : ago < 172800 ? Math.floor(ago / 3600) + 'h' : Math.floor(ago / 86400) + 'd';
    return esc(m.online === 'Idle' ? 'Idle' : 'Offline') + (t ? ' ' + t : '');
  }

  function secRow(m) {
    const b = dibButton(m);
    let dib = '';
    if (b.kind === 'open') dib = '<button class="btn dib" data-act="dib" data-id="' + m.id + '">Dib</button>';
    else if (b.kind === 'mine') dib = '<button class="btn mine" data-act="release" data-id="' + m.id + '" data-dib="' + b.dibId + '">Release</button>';
    else if (b.kind === 'taken') dib = '<button class="btn taken" disabled title="Dibbed by ' + esc(b.label) + '">' + esc(b.label) + '</button>';
    else if (b.kind === 'wait') dib = '<button class="btn wait" disabled><span data-opens="' + b.opensAt + '"></span></button>';
    else if (b.kind === 'busy') dib = '<button class="btn dib" disabled>…</button>';
    else dib = '<span></span>'; // keeps the Attack button in its own column

    const f = state.ff[m.id];
    const waiting = !SITE ? !state.ffError : !state.sharedLoaded;
    let bs = '<span class="tbs none" data-act="bsinfo" data-id="' + m.id + '">' + (waiting ? '…' : '–') + '</span>';
    if (f && (f.bs || f.bsText)) {
      const ff = ffOf(f), band = bsBand(f);
      const cls = band ? '' : ff == null ? '' : ff <= 2 ? 'easy' : ff <= 2.5 ? 'mid' : 'hard';
      const shown = state.prefs.showFF ? (ff == null ? '?' : ff.toFixed(2)) : (f.bsText || fmtBS(f.bs));
      bs = '<span class="tbs ' + cls + '"' + (band ? ' style="color:' + band.color + '"' : '') +
        ' data-act="bsinfo" data-id="' + m.id + '" title="' + esc(bsInfo(m)) + '">' + esc(shown) + '</span>';
    } else if (f) {
      bs = '<span class="tbs none" data-act="bsinfo" data-id="' + m.id + '">?</span>';
    }

    let st;
    if (m.state === 'Traveling') {
      const t = travelInfo(m);
      st = '<span class="st travel">' + esc(t.label) + '</span>' +
        (t.landMax ? '<span class="land" data-landmin="' + t.landMin + '" data-landmax="' + t.landMax + '"></span>' : '');
    } else {
      st = statusHTML(m);
    }
    const target = state.prefs.attackNewTab ? ' target="_blank" rel="noopener"' : '';
    // Last activity is only shown on the Idle/Off filter.
    const act = state.filter === 'away' ? '<span class="tact ' + esc(m.online) + '">' + activityText(m) + '</span>' : '';
    // Hospital, jail or flying: can't be hit right now, so the row is greyed out (timer and Dib stay bright).
    const out = m.state === 'Hospital' || m.state === 'Jail' || m.state === 'Traveling';
    return '<div class="trow' + (b.kind === 'mine' ? ' mine' : '') + (out ? ' out' : '') + '">' +
      '<span class="tname"><span class="dot ' + esc(m.online) + '" title="' + esc(m.online) + '"></span>' +
      '<span class="nm"><a href="https://www.torn.com/profiles.php?XID=' + m.id + '">' + esc(m.name) + '</a>' + act + '</span></span>' +
      '<span class="tlv">' + m.level + '</span>' + bs + act +
      '<span class="tst">' + st + '</span>' + dib +
      '<a class="btn atk" href="https://www.torn.com/page.php?sid=attack&amp;user2ID=' + m.id + '"' + target + '>Attack</a></div>';
  }

  // A ranked war is "on" from 48 hours before it starts until it ends.
  const WAR_LEAD_SECONDS = 48 * 3600;
  function warOn() {
    return !!(state.war && state.war.start - tornNow() <= WAR_LEAD_SECONDS);
  }

  function renderFab() {
    renderSection();
    renderInlineLogin();
    fab.className = 'fab ' + (state.prefs.side === 'right' ? 'right' : 'left') + (state.prefs.jrfTheme ? ' jrf' : '') + (IS_PHONE ? ' phone' : '');
    // Hidden between wars (logged-out members still see it, so they can find the login).
    fab.hidden = SITE || state.open || secVisible() || (state.loginStatus === 'ok' && !warOn());
    const badge = fab.querySelector('.badge');
    const n = myDibs().length;
    badge.hidden = n === 0;
    badge.textContent = n;
  }

  function headerHTML() {
    const w = state.war;
    let title, stats = '';
    if (w) {
      const diff = w.home.score - w.enemy.score;
      const timer = w.start > tornNow()
        ? 'Starts in <span data-until="' + w.start + '"></span>'
        : 'Running <span data-since="' + w.start + '"></span>';
      title = esc(w.home.name) + '<span class="vs">vs</span>' + esc(w.enemy.name);
      stats = '<span class="' + (diff >= 0 ? 'good' : 'bad') + '">' + fmtNum(w.home.score) + ' – ' + fmtNum(w.enemy.score) +
        ' (' + (diff >= 0 ? '+' : '') + fmtNum(diff) + ')</span>' +
        (w.target ? '<span>Target ' + fmtNum(w.target) + '</span>' : '') +
        '<span>' + timer + '</span>';
    } else {
      title = state.homeInfo ? esc(state.homeInfo.name) : 'JRF War';
      stats = '<span>' + (state.key && state.loginStatus === 'ok' ? 'No ranked war right now' : 'Not logged in') + '</span>';
    }
    if (DEMO) stats += '<span class="demo">DEMO · fake data</span>';
    return '<div class="wrap"><div class="htop"><div class="htitle">' + title + '</div>' +
      '<button class="close" data-act="close" aria-label="Close">×</button></div>' +
      '<div class="hstats">' + stats + '</div></div>';
  }

  function statusHTML(m) {
    switch (m.state) {
      case 'Okay':
        return '<span class="st ok">Okay</span>';
      case 'Hospital': {
        // Just the countdown (red = hospital).
        return '<span class="st hosp" title="' + esc(m.desc || 'Hospital') + '"><span data-until="' + m.until + '"></span></span>';
      }
      case 'Jail':
        return '<span class="st jail">Jail <span data-until="' + m.until + '"></span></span>';
      case 'Traveling': {
        const to = /^Traveling to (.+)$/i.exec(m.desc);
        const back = /^Returning to Torn from (.+)$/i.exec(m.desc);
        const text = to ? '✈ ' + to[1] : back ? '✈ ' + back[1] + ' → Torn' : m.desc || 'Traveling';
        return '<span class="st travel">' + esc(text) + '</span>';
      }
      case 'Abroad': {
        const at = /^In (.+)$/i.exec(m.desc || '');
        return '<span class="st travel" title="' + esc(m.desc || 'Abroad') + '">' + esc(at ? shortPlace(at[1]) : (m.desc || 'Abroad')) + '</span>';
      }
      default:
        return '<span class="st other">' + esc(m.state) + '</span>';
    }
  }

  function attackLink(id) {
    const target = state.prefs.attackNewTab ? ' target="_blank" rel="noopener"' : '';
    return '<a class="btn atk" href="https://www.torn.com/page.php?sid=attack&amp;user2ID=' + id + '"' + target + '>Attack</a>';
  }

  function enemyRow(m) {
    const b = dibButton(m);
    let dib = '';
    if (b.kind === 'open') dib = '<button class="btn dib" data-act="dib" data-id="' + m.id + '">Dib</button>';
    else if (b.kind === 'mine') dib = '<button class="btn mine" data-act="release" data-id="' + m.id + '" data-dib="' + b.dibId + '">Release</button>';
    else if (b.kind === 'taken') dib = '<button class="btn taken" disabled title="Dibbed by ' + esc(b.label) + '">' + esc(b.label) + '</button>';
    else if (b.kind === 'wait') dib = '<button class="btn wait" disabled><span data-opens="' + b.opensAt + '"></span></button>';
    else if (b.kind === 'busy') dib = '<button class="btn dib" disabled>…</button>';
    const mine = b.kind === 'mine' ? ' mine' : '';
    return '<div class="row' + mine + '">' +
      '<span class="dot ' + esc(m.online) + '" title="' + esc(m.online) + '"></span>' +
      '<div class="who"><a class="name" href="https://www.torn.com/profiles.php?XID=' + m.id + '">' + esc(m.name) + '</a>' +
      '<div class="sub">Lv ' + m.level + ' · ' + statusHTML(m) + '</div></div>' +
      '<div class="acts">' + dib + attackLink(m.id) + '</div></div>';
  }

  function homeRow(m, dibsBy) {
    const held = dibsBy[m.id] || [];
    const extra = held.length ? ' · <span class="dibbedby">on ' + held.map(esc).join(', ') + '</span>' : '';
    return '<div class="row' + (m.id === myId() ? ' mine' : '') + '">' +
      '<span class="dot ' + esc(m.online) + '" title="' + esc(m.online) + '"></span>' +
      '<div class="who"><a class="name" href="https://www.torn.com/profiles.php?XID=' + m.id + '">' + esc(m.name) + '</a>' +
      '<div class="sub">Lv ' + m.level + ' · ' + statusHTML(m) + extra + '</div></div></div>';
  }

  function listHTML() {
    if (state.tornError && !Object.keys(state.home).length) {
      return '<div class="empty">' + esc(state.tornError) + '</div>';
    }
    if (state.tab === 'enemies') {
      if (!state.war) return '<div class="empty">' + (state.homeInfo ? 'No ranked war right now.' : 'Loading…') + '</div>';
      const list = visibleMembers(state.enemy, true);
      if (!list.length) return '<div class="empty">' + (Object.keys(state.enemy).length ? 'Nobody matches this filter.' : 'Loading enemies…') + '</div>';
      return list.map(enemyRow).join('');
    }
    if (state.tab === 'home') {
      const dibsBy = {};
      for (const d of Object.values(state.dibs)) {
        if (!liveDib(d.target_id)) continue;
        (dibsBy[d.player_id] = dibsBy[d.player_id] || []).push(d.target_name || String(d.target_id));
      }
      const list = visibleMembers(state.home, true);
      if (!list.length) return '<div class="empty">' + (Object.keys(state.home).length ? 'Nobody matches this filter.' : 'Loading…') + '</div>';
      return list.map((m) => homeRow(m, dibsBy)).join('');
    }
    return '';
  }

  function toolsHTML() {
    const chips = Object.entries(FILTERS).map(([k, f]) =>
      '<button class="chip' + (state.filter === k ? ' on' : '') + '" data-act="filter" data-filter="' + k + '">' + f.label + '</button>').join('');
    return '<div class="wrap tools"><div class="chips">' + chips + '</div>' +
      '<input class="search" type="search" placeholder="Search name or ID" value="' + esc(state.search) + '" data-input="search"></div>';
  }

  function loginHTML() {
    const checking = state.loginStatus === 'checking';
    return '<div class="wrap pad"><div class="card">' +
      '<h3>Log in to JRF War</h3>' +
      '<p class="muted">Use a Torn API key with <b>Public</b> access. The button below opens Torn in a new tab with a ' +
      'Public key ready to make: create it, copy it, come back here and paste it.</p>' +
      '<a class="btn getkey" href="https://www.torn.com/preferences.php#tab=api?step=addNewKey&title=JRF%20War&type=1" ' +
      'target="_blank" rel="noopener">Get my Public key ↗</a>' +
      '<input class="input key" type="text" maxlength="16" autocomplete="off" autocapitalize="none" spellcheck="false" ' +
      'placeholder="16-character API key" value="' + esc(state.keyDraft || state.key) + '" data-input="key"' + (checking ? ' disabled' : '') + '>' +
      (state.loginError ? '<p class="err">' + esc(state.loginError) + '</p>' : '') +
      '<button class="btn primary" data-act="login"' + (checking ? ' disabled' : '') + '>' + (checking ? 'Checking key…' : 'Log in') + '</button>' +
      '<p class="muted">Your key stays on this phone and is used to load war info from Torn. It\'s sent to the JRF server once, ' +
      'only to check who you are and that your faction has access. The server does not save it.</p>' +
      '</div></div>';
  }

  function settingsHTML() {
    const s = state.settings;
    const toggle = (pref, on) => '<button class="toggle' + (on ? ' on' : '') + '" data-act="pref" data-pref="' + pref + '" aria-pressed="' + on + '"></button>';
    let lead = '';
    if (state.isLead) {
      lead = '<form class="card" data-form="lead">' +
        '<h3>Faction settings (leads)</h3>' +
        '<label class="field">Dibs open at this many minutes left in hospital' +
        '<input class="input" type="number" name="open" min="0" max="60" value="' + Math.round(s.dib_open_seconds / 60) + '"></label>' +
        '<label class="field">Dibs each member can hold at once (0 = dibs off)' +
        '<input class="input" type="number" name="max" min="0" max="10" value="' + s.max_dibs + '"></label>' +
        '<label class="field">Dib lasts this many minutes once the target is out' +
        '<input class="input" type="number" name="hold" min="1" max="30" value="' + Math.round(s.dib_hold_seconds / 60) + '"></label>' +
        '<label class="field">Faction message (shown at the top for everyone)' +
        '<input class="input" type="text" name="message" maxlength="200" value="' + esc(s.message) + '"></label>' +
        '<button class="btn primary" type="submit">Save for everyone</button></form>';
    }
    return '<div class="wrap pad">' +
      '<div class="card"><h3>Account</h3>' +
      '<p class="muted">Logged in as <b>' + esc(state.me ? state.me.name : '?') + '</b> [' + esc(state.me ? state.me.id : '') + ']' +
      (state.isLead ? ' · lead' : '') + '</p>' +
      '<p class="muted">Dibs open at ' + Math.round(s.dib_open_seconds / 60) + ' min left in hospital · ' +
      s.max_dibs + ' dib' + (s.max_dibs === 1 ? '' : 's') + ' each · first tap wins.</p>' +
      '<button class="btn danger" data-act="logout">Log out and forget key</button></div>' +
      '<div class="card"><h3>This phone</h3>' +
      '<div class="line"><span>JRF colours (off = Torn style)</span>' + toggle('jrfTheme', state.prefs.jrfTheme) + '</div>' +
      '<div class="line"><span>Open attacks in a new tab</span>' + toggle('attackNewTab', state.prefs.attackNewTab) + '</div>' +
      '<div class="line"><span>Put the JRF button on the right</span>' + toggle('side', state.prefs.side === 'right') + '</div></div>' +
      lead + '</div>';
  }

  // Full rebuild: used when the tab, login state or lead access changes.
  function renderAll() {
    if (!state.open) { renderFab(); return; }
    panel.hidden = false;
    let body;
    if (!CONFIGURED) {
      body = '<div class="wrap pad"><div class="card"><h3>Not set up yet</h3><p class="muted">Add the Supabase URL and key at the top of the script.</p></div></div>';
    } else if (state.loginStatus !== 'ok') {
      body = loginHTML();
    } else {
      const tabs = [['enemies', 'Enemies'], ['home', 'JRF'], ['settings', 'Settings']]
        .map(([k, l]) => '<button class="' + (state.tab === k ? 'on' : '') + '" data-act="tab" data-tab="' + k + '">' + l + '</button>').join('');
      body = (state.settings.message ? '<div class="msg"><div class="wrap">' + esc(state.settings.message) + '</div></div>' : '') +
        '<div class="notices"></div>' +
        '<nav><div class="wrap" style="display:flex">' + tabs + '</div></nav>' +
        (state.tab === 'settings' ? '' : toolsHTML()) +
        '<main>' + (state.tab === 'settings' ? settingsHTML() : '<div class="wrap list"></div>') + '</main>';
    }
    panel.innerHTML = '<header>' + headerHTML() + '</header>' + body;
    render();
  }

  // Light update: header, list and badge. Keeps the search box and settings inputs as they are.
  let renderQueued = false, touching = false;
  function scheduleRender() {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(() => { renderQueued = false; render(); });
  }

  function render() {
    renderFab();
    if (!state.open || panel.hidden) return;
    if (touching) { setTimeout(scheduleRender, 250); return; }
    const header = panel.querySelector('header');
    if (header) header.innerHTML = headerHTML();
    const notices = panel.querySelector('.notices');
    if (notices) {
      const msgs = [state.tornError, state.serverError].filter(Boolean);
      notices.innerHTML = msgs.map((t) => '<div class="notice"><div class="wrap">' + esc(t) + '</div></div>').join('');
    }
    const list = panel.querySelector('.list');
    if (list) list.innerHTML = listHTML();
    updateCountdowns();
  }

  // Runs every second: updates timers without redrawing anything else.
  function updateCountdowns() {
    for (const r of [state.open && !panel.hidden ? root : null, secVisible() ? secRoot : null]) {
      if (r && fillTimers(r)) scheduleRender();
    }
    alertLeavingHospital();
  }

  // Writes every countdown in r. Returns true when one ran out and the list needs redrawing.
  function fillTimers(r) {
      let needsRender = false;
      for (const el of r.querySelectorAll('[data-ago]')) {
        if (tornResting()) {
          el.textContent = '⚠ Yo boss, Torn limit hit · retry in ' + Math.ceil((tornBackoffUntil - Date.now()) / 1000) + 's';
          el.className = 'fresh limit';
          continue;
        }
        const ago = el.dataset.ago ? Math.max(0, Math.round(tornNow() - Number(el.dataset.ago))) : null;
        el.textContent = ago == null ? '' : 'updated ' + ago + 's ago' + (state.feedOK ? '' : ' · solo');
        el.className = 'fresh' + (ago != null && ago > 8 ? ' old' : ''); // pulls are every 2s, so 8s+ means something's wrong
      }
      for (const el of r.querySelectorAll('[data-landmin]')) {
        const a = Number(el.dataset.landmin) - tornNow(), b = Number(el.dataset.landmax) - tornNow();
        el.textContent = b <= 0 ? 'should have landed' : a > 0 ? 'lands in ' + Math.ceil(a / 60) + '–' + Math.ceil(b / 60) + 'm' : 'lands within ' + Math.ceil(b / 60) + 'm';
      }
      for (const el of r.querySelectorAll('[data-until]')) {
        const left = Number(el.dataset.until) - tornNow();
        el.textContent = fmtDur(left);
        if (left <= 0 && !endedTimers.has(el.dataset.until)) { endedTimers.add(el.dataset.until); needsRender = true; }
      }
      for (const el of r.querySelectorAll('[data-since]')) el.textContent = fmtDur(tornNow() - Number(el.dataset.since));
      for (const el of r.querySelectorAll('[data-opens]')) {
        const left = Number(el.dataset.opens) - tornNow();
        el.textContent = left > 0 ? 'in ' + fmtDur(left) : 'Dib';
        if (left <= 0) needsRender = true;
      }
      return needsRender;
  }

  // Heads-up when the target you dibbed is about to leave hospital.
  function alertLeavingHospital() {
    for (const d of myDibs()) {
      const m = state.enemy[d.target_id];
      if (!m || m.state !== 'Hospital') continue;
      const left = m.until - tornNow();
      const key = d.id + ':' + m.until;
      if (left > 0 && left <= 20 && !alerted.has(key)) {
        alerted.add(key);
        toast(m.name + ' leaves hospital in ' + Math.ceil(left) + 's');
        vibrate([150, 80, 150]);
      }
      // Out now: the nudge.
      const outKey = 'out:' + d.id + ':' + m.until;
      if (left <= 0 && left > -15 && !alerted.has(outKey)) {
        alerted.add(outKey);
        toast('🎯 ' + m.name + ' is out. Your dib is ready!');
        ping();
        vibrate([200, 100, 200]);
      }
    }
    syncDibNotifications();
  }

  // Short "ping" sound. Phones only allow sound after a tap, so the first tap anywhere unlocks it.
  let audioCtx = null;
  function unlockAudio() {
    try {
      if (!audioCtx) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) audioCtx = new AC(); }
      if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    } catch (e) { /* no sound on this device */ }
  }
  window.addEventListener('pointerdown', unlockAudio, true);
  window.addEventListener('touchstart', unlockAudio, true);
  function ping() {
    try {
      unlockAudio();
      if (!audioCtx) return;
      const t = audioCtx.currentTime;
      [[880, 0], [1320, 0.12]].forEach(([freq, at]) => {
        const o = audioCtx.createOscillator(), g = audioCtx.createGain();
        o.type = 'sine'; o.frequency.value = freq;
        g.gain.setValueAtTime(0.0001, t + at);
        g.gain.exponentialRampToValueAtTime(0.25, t + at + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.18);
        o.connect(g); g.connect(audioCtx.destination);
        o.start(t + at); o.stop(t + at + 0.2);
      });
    } catch (e) { /* no sound */ }
  }

  // -------------------------------------------------------------------
  // Dib-ready notification on Torn PDA: booked for the moment your dibbed
  // target leaves hospital, so it fires even with PDA closed. Moved when
  // their time changes, cancelled when the dib ends or the war ends.
  // -------------------------------------------------------------------
  const pdaBridge = () => (window.flutter_inappwebview && typeof window.flutter_inappwebview.callHandler === 'function') ? window.flutter_inappwebview : null;
  const notifId = (targetId) => 5000 + (Number(targetId) % 4999);
  let booked = store.get('dibnotes', {}); // targetId -> { id, at } (at = local ms)
  let lastNoteSync = 0;
  function syncDibNotifications(force) {
    const pda = pdaBridge();
    if (!pda || DEMO) return;
    if (!force && Date.now() - lastNoteSync < 2000) return;
    // Don't touch bookings until this page has really loaded your dibs and the enemy list
    // (straight after opening a page, "no dibs yet" must not cancel a booked notification).
    if (warOn()) {
      const dibsLoaded = state.version >= 0 && state.war && state.versionWar === state.war.id;
      if (!dibsLoaded || !Object.keys(state.enemy).length) return;
    } else if (!lastTorn) {
      return; // haven't checked for a war yet on this page
    }
    lastNoteSync = Date.now();
    const want = {};
    if (warOn()) {
      for (const d of myDibs()) {
        const m = state.enemy[d.target_id];
        if (!m || m.state !== 'Hospital' || !m.until) continue;
        const at = Math.round((m.until - state.tornOffset) * 1000); // Torn time -> this phone's clock
        // New bookings need 5s of notice; one already booked stays booked right up to its time.
        if (at > Date.now() + 5000 || (booked[d.target_id] && at > Date.now() - 2000)) want[d.target_id] = { id: notifId(d.target_id), at, name: m.name };
      }
    }
    for (const [tid, w] of Object.entries(want)) {
      const b = booked[tid];
      if (b && Math.abs(b.at - w.at) < 3000) continue; // already booked for this time
      pda.callHandler('scheduleNotification', {
        title: '🎯 ' + w.name + ' is out of hospital',
        subtitle: 'Your dib is ready. Go hit them!',
        id: w.id,
        timestamp: w.at,
        overwriteID: true,
        launchNativeToast: false,
        urlCallback: 'https://www.torn.com/factions.php?step=your#/war/rank',
      }).catch(() => {});
      booked[tid] = { id: w.id, at: w.at };
    }
    for (const tid of Object.keys(booked)) {
      if (want[tid]) continue;
      // Dib released / target hit again / revived / war over: cancel it (unless it has already gone off).
      if (booked[tid].at > Date.now() + 2000) pda.callHandler('cancelNotification', { id: booked[tid].id }).catch(() => {});
      delete booked[tid];
    }
    store.set('dibnotes', booked);
  }

  // ===================================================================
  // 9. Taps and typing
  // ===================================================================
  function goToWar() {
    if (secVisible()) { secHost.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    location.href = 'https://www.torn.com/factions.php?step=your#/war/rank';
  }

  function wireEvents(r) {
  r.addEventListener('click', (e) => {
    const el = e.target.closest && e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    if (act === 'toggle') goToWar();
    else if (act === 'settings') { state.showSettings = !state.showSettings; renderAll(); }
    else if (act === 'bsinfo') { const m = state.enemy[el.dataset.id] || state.home[el.dataset.id]; if (m) toast(bsInfo(m)); }
    else if (act === 'bsff') { state.prefs.showFF = !state.prefs.showFF; store.set('prefs', state.prefs); renderAll(); }
    else if (act === 'jrfview') { state.prefs.jrfView = !state.prefs.jrfView; store.set('prefs', state.prefs); renderAll(); }
    else if (act === 'close') setOpen(false);
    else if (act === 'tab') { state.tab = el.dataset.tab; store.set('tab', state.tab); renderAll(); }
    else if (act === 'filter') { state.filter = el.dataset.filter; store.set('filter', state.filter); renderAll(); }
    else if (act === 'dib') claim(Number(el.dataset.id));
    else if (act === 'release') release(Number(el.dataset.id), Number(el.dataset.dib));
    else if (act === 'login') { const input = r.querySelector('[data-input="key"]'); login(input ? input.value : ''); }
    else if (act === 'logout') { if (confirm('Log out of JRF War on this phone?')) logout(); }
    else if (act === 'pref') {
      const p = el.dataset.pref;
      if (p === 'side') state.prefs.side = state.prefs.side === 'right' ? 'left' : 'right';
      else state.prefs[p] = !state.prefs[p];
      store.set('prefs', state.prefs);
      renderAll();
    }
  });

  r.addEventListener('submit', (e) => {
    const form = e.target.closest('[data-form="lead"]');
    if (!form) return;
    e.preventDefault();
    saveLeadSettings(form);
  });

  r.addEventListener('input', (e) => {
    if (e.target.dataset.input === 'key') state.keyDraft = e.target.value;
    if (e.target.dataset.input === 'search') {
      state.search = e.target.value;
      const list = panel.querySelector('.list');
      if (list) { list.innerHTML = listHTML(); updateCountdowns(); }
    }
  });

  r.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.dataset && e.target.dataset.input === 'key') login(e.target.value);
  });

  // Don't redraw the list while a finger is on it (stops taps landing on the wrong button).
  r.addEventListener('pointerdown', () => {
    touching = true;
    clearTimeout(touchLimit);
    touchLimit = setTimeout(() => { touching = false; scheduleRender(); }, 1200); // never freeze longer than this
  });
  r.addEventListener('pointerup', releaseTouch);
  r.addEventListener('pointercancel', releaseTouch);
  }
  let touchLimit = null;
  function releaseTouch() { clearTimeout(touchLimit); setTimeout(() => { touching = false; scheduleRender(); }, 150); }
  window.addEventListener('pointerup', () => { if (touching) releaseTouch(); }, true);
  window.addEventListener('touchend', () => { if (touching) releaseTouch(); }, true);
  window.addEventListener('touchcancel', () => { if (touching) releaseTouch(); }, true);
  wireEvents(root);

  // ===================================================================
  // 10. Demo mode: a pretend war and a pretend server, all in the phone.
  //     Only used when CONFIG.DEMO is true. Nothing is sent anywhere.
  // ===================================================================
  const demo = DEMO ? (() => {
    const t0 = Math.floor(Date.now() / 1000);
    const nowS = () => Math.floor(Date.now() / 1000);
    const ONLINE = ['Online', 'Idle', 'Offline', 'Offline'];
    // [state, description, seconds until it ends]
    const PATTERN = [
      ['Okay', 'Okay', 0], ['Hospital', 'In hospital for 9 mins', 540], ['Okay', 'Okay', 0],
      ['Hospital', 'In hospital for 38 mins', 2280], ['Traveling', 'Traveling to Mexico', 0],
      ['Abroad', 'In Switzerland', 0], ['Hospital', 'In a Swiss hospital for 4 mins', 240],
      ['Okay', 'Okay', 0], ['Jail', 'In jail for 6 mins', 360], ['Hospital', 'In hospital for 16 mins', 960],
      ['Traveling', 'Returning to Torn from Japan', 0], ['Okay', 'Okay', 0], ['Hospital', 'In hospital for 2 hrs', 7200],
      ['Hospital', 'In hospital for 13 mins', 780], ['Okay', 'Okay', 0], ['Abroad', 'In Cayman Islands', 0],
    ];
    const ENEMY = ['Bloodfang', 'Kitsune', 'Raven_99', 'Mothwing', 'Grimsby', 'Ozzy_K', 'Talon', 'Vexx', 'Juniper',
      'Crowley', 'Nyx', 'Bramble', 'Hexley', 'Saffron', 'Dregs', 'Wolfie'];
    const HOME = ['You', 'RichardCheddar', 'Breeze', 'Cinder', 'Dusk', 'Echo', 'Fable', 'Gunner', 'Halo', 'Indigo', 'Jinx', 'Kilo'];
    const makeMembers = (names, base, offset) => {
      const out = {};
      names.forEach((name, i) => {
        const [st, desc, secs] = PATTERN[(i + offset) % PATTERN.length];
        out[base + i] = {
          name, level: 15 + ((i * 7) % 85), position: 'Member',
          last_action: { status: ONLINE[(i + offset) % 4], timestamp: t0 - i * 90 },
          status: { state: st, description: desc, until: secs ? t0 + secs : 0 },
        };
      });
      return out;
    };
    const home = makeMembers(HOME, 900001, 7);
    home[900001].status = { state: 'Okay', description: 'Okay', until: 0 };
    home[900001].last_action.status = 'Online';
    const enemy = makeMembers(ENEMY, 800001, 0);
    const score = { home: 1840, enemy: 1625 };

    // Members whose timer ran out are back to Okay, like Torn would show.
    const settle = (members) => {
      for (const m of Object.values(members)) {
        if (m.status.until && m.status.until <= nowS() && ['Hospital', 'Jail'].includes(m.status.state)) {
          m.status = { state: 'Okay', description: 'Okay', until: 0 };
        }
      }
      return JSON.parse(JSON.stringify(members));
    };

    const settings = { dib_open_seconds: 900, max_dibs: 1, dib_hold_seconds: 300, message: 'Demo: hit Okay targets first, hospital timers under 15 min are open for dibs.' };
    let version = 1, nextId = 1, nextBot = t0 + 20;
    let dibs = [{ id: nextId++, target_id: 800003, target_name: 'Raven_99', player_id: 900002, player_name: 'RichardCheddar',
      baseline_state: 'Okay', baseline_until: 0, created: t0, expires: t0 + 240 }];
    const open = () => dibs.filter((d) => d.expires > nowS());
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));

    // A teammate grabs a free Okay target now and then, so you can see "taken" dibs appear.
    const botTurn = () => {
      if (nowS() < nextBot) return;
      nextBot = nowS() + 25;
      score.home += 3 + Math.floor(Math.random() * 6);
      if (Math.random() < 0.6) score.enemy += 2 + Math.floor(Math.random() * 5);
      const taken = new Set(open().map((d) => d.target_id));
      const mates = Object.entries(home).filter(([id]) => Number(id) !== 900001);
      const free = Object.entries(enemy).filter(([id, m]) => m.status.state === 'Okay' && !taken.has(Number(id)));
      if (!free.length) return;
      const [tid, t] = free[Math.floor(Math.random() * free.length)];
      const [pid, p] = mates[Math.floor(Math.random() * mates.length)];
      dibs = open();
      dibs.push({ id: nextId++, target_id: Number(tid), target_name: t.name, player_id: Number(pid), player_name: p.name,
        baseline_state: 'Okay', baseline_until: 0, created: nowS(), expires: nowS() + 120 });
      version++;
    };

    return {
      async torn(path) {
        await wait(250);
        if (path.startsWith('faction/?')) {
          return {
            ID: 111, name: 'JRF', tag: 'JRF', timestamp: nowS(), members: settle(home),
            ranked_wars: { 777: {
              factions: { 111: { name: 'JRF', score: score.home }, 222: { name: 'The Night Owls', score: score.enemy } },
              war: { start: t0 - 7380, end: 0, target: 6000, winner: 0 },
            } },
          };
        }
        return { ID: 222, name: 'The Night Owls', members: settle(enemy) };
      },
      async rpc(fn, a) {
        await wait(200);
        botTurn();
        if (fn === 'login') {
          if (!isKey(a.p_key)) return { ok: false, reason: 'bad_key' };
          return { ok: true, token: 'd'.repeat(64), player: { id: 900001, name: 'You' }, faction: { id: 111, name: 'JRF' } };
        }
        if (fn === 'logout') return { ok: true };
        if (fn === 'get_state') {
          if (a.p_since === version) return { ok: true, changed: false, version, server_now: nowS() };
          return { ok: true, changed: true, version, server_now: nowS(),
            me: { id: 900001, name: 'You', faction_id: 111, is_lead: true },
            settings: Object.assign({}, settings), dibs: a.p_war_id ? open() : [] };
        }
        if (fn === 'claim_dib') {
          const holder = open().find((d) => d.target_id === a.p_target_id);
          if (holder) return { ok: false, reason: 'taken', by_id: holder.player_id, by: holder.player_name, dib: holder };
          if (settings.max_dibs === 0) return { ok: false, reason: 'dibs_disabled' };
          if (a.p_state === 'Hospital' && a.p_until - nowS() > settings.dib_open_seconds) {
            return { ok: false, reason: 'not_open', opens_at: a.p_until - settings.dib_open_seconds };
          }
          if (!['Okay', 'Abroad', 'Hospital'].includes(a.p_state)) return { ok: false, reason: 'not_attackable' };
          if (open().filter((d) => d.player_id === 900001).length >= settings.max_dibs) {
            return { ok: false, reason: 'limit', max: settings.max_dibs };
          }
          const base = a.p_state === 'Hospital' ? a.p_until : 0;
          const d = { id: nextId++, target_id: a.p_target_id, target_name: a.p_target_name, player_id: 900001, player_name: 'You',
            baseline_state: a.p_state, baseline_until: base, created: nowS(),
            expires: Math.max(base, nowS()) + settings.dib_hold_seconds };
          dibs = open().concat(d);
          version++;
          return { ok: true, dib: d };
        }
        if (fn === 'release_dib') {
          const before = dibs.length;
          dibs = dibs.filter((d) => d.id !== a.p_dib_id);
          if (dibs.length === before) return { ok: false, reason: 'not_found' };
          version++;
          return { ok: true };
        }
        if (fn === 'report_target') return { ok: true, closed: 0 };
        if (fn === 'update_settings') {
          if (a.p_open_minutes != null) settings.dib_open_seconds = a.p_open_minutes * 60;
          if (a.p_max_dibs != null) settings.max_dibs = a.p_max_dibs;
          if (a.p_hold_minutes != null) settings.dib_hold_seconds = a.p_hold_minutes * 60;
          if (a.p_message != null) settings.message = a.p_message;
          version++;
          return { ok: true };
        }
        return { ok: false, reason: 'unknown' };
      },
    };
  })() : null;

  // ===================================================================
  // 11. The loop
  //     War list on screen: JRF server every 1s (dibs + shared enemy feed).
  //       Torn: only when it's this phone's turn to refresh the shared feed
  //       (every 2s, split across everyone online), plus our own
  //       faction once a minute. Without the feed: Torn every 15s.
  //     Anywhere else: JRF server every 20s, Torn every 60s.
  //     Tab hidden:   nothing.
  // ===================================================================
  function tick() {
    try {
      if (inlineHost && !inlineHost.isConnected) renderInlineLogin();
      // Torn builds the war list after the page loads (and rebuilds it), so keep checking for it.
      if (CONFIGURED && !secVisible() && warPageParts() && (state.loginStatus !== 'ok' || !state.war || warOn())) { renderFab(); lastServer = 0; lastTorn = 0; }
      updateCountdowns();
      if (CONFIGURED && !document.hidden && state.loginStatus === 'ok' && state.token) {
        const now = Date.now();
        if (!warOn()) {
          // No war in the next 48h: no JRF server traffic; check Torn only on the war-check schedule.
          if (now >= nextWarCheck && now - lastTorn >= 5 * 60000) refreshTorn(); // a failed check retries after 5 min
        } else {
          const active = state.open || (secVisible() && state.prefs.jrfView);
          if (now - lastServer >= (active ? 1000 : 20000)) pollServer();
          const tornEvery = !active ? 60000 : feedHealthy() ? 60000 : 15000;
          if (now - lastTorn >= tornEvery) refreshTorn();
        }
      }
    } finally {
      setTimeout(tick, 1000);
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { lastServer = 0; lastTorn = Math.min(lastTorn, Date.now() - 10000); }
  });

  // -------------------------------------------------------------------
  // Hit detection: on Torn's attack page, as soon as the fight result says
  // you won, pull fresh enemy data and share it, so the target drops into
  // hospital on everyone's list within about a second. Only reads the page.
  // -------------------------------------------------------------------
  if (IS_ATTACK_PAGE && CONFIGURED && !DEMO) {
    const targetId = Number(new URLSearchParams(location.search).get('user2ID')) || 0;
    const WON = /\bYou (hospitali[sz]ed|mugged|left)\b/;
    let fired = false, checkQueued = false;
    const pullNow = (tries) => {
      if (!state.token) return;
      if (!state.war) { if (tries > 0) setTimeout(() => pullNow(tries - 1), 500); return; }
      if (targetId && Object.keys(state.enemy).length && !state.enemy[targetId]) return; // not a war target
      fetchEnemy(true);
      setTimeout(() => fetchEnemy(true), 2500); // once more, in case Torn was a moment behind
    };
    const check = () => {
      checkQueued = false;
      if (fired || !document.body || !WON.test(document.body.innerText)) return;
      fired = true;
      obs.disconnect();
      setTimeout(() => pullNow(10), 300);
    };
    const obs = new MutationObserver(() => { if (!checkQueued) { checkQueued = true; setTimeout(check, 250); } });
    obs.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  }

  mount();
  if (DEMO && !state.token) login('demodemodemodemo');
  else if (CONFIGURED && state.token) {
    if (warCheckFresh && !warOn()) { /* between wars: no calls; the 30-minute check takes it from here */ }
    else refreshTorn().then(() => { if (warOn()) pollServer(); });
  }
  else if (CONFIGURED && SITE && isKey(state.key)) login(state.key);
  else if (CONFIGURED && state.key && isKey(PDA_API_KEY) && state.key === PDA_API_KEY) login(state.key);
  tick();
})();
