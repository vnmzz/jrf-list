// Shared by every JRF page: one Torn key for the whole site, the account bar
// ("Logged in as … · CHANGE KEY · LOG OUT"), and remembering the last page you used.
//
// Key storage (all in this browser only):
//   apiKey        - the Torn key (Shit List + War Room)
//   jrfwar.key    - the same key, in the War Room's own format
//   jrfMe         - { id, name } of the key's owner, so we don't ask Torn on every page
(function () {
  const isKey = (k) => /^[A-Za-z0-9]{16}$/.test(k || "");
  const getKey = () => (localStorage.getItem("apiKey") || "").trim();

  // A key passed in the link (?apiKey=…) is saved like a typed one.
  const fromLink = new URLSearchParams(location.search).get("apiKey");
  if (isKey(fromLink) && fromLink !== getKey()) saveKey(fromLink);

  // Remember this page, so jrf-list/ opens where you were last time.
  const page = location.pathname.split("/").pop();
  if (page === "shitlist.html" || page === "war.html") localStorage.setItem("jrfLastPage", page);

  // No key yet: pages hide what needs one (CSS: html.nokey ...).
  document.documentElement.classList.toggle("nokey", !isKey(getKey()));

  function saveKey(k) {
    const old = getKey();
    localStorage.setItem("apiKey", k);
    localStorage.setItem("jrfwar.key", JSON.stringify(k));
    if (old !== k) {
      // A different key: the War Room logs in again with it, and we look up the new name.
      ["jrfwar.token", "jrfwar.me", "jrfMe", "userName", "userLevel", "userInfoTimestamp"].forEach((x) => localStorage.removeItem(x));
    }
  }

  function logOut() {
    ["apiKey", "jrfwar.key", "jrfwar.token", "jrfwar.me", "jrfwar.ffkey", "jrfMe", "userName", "userLevel", "userInfoTimestamp", "welcomeMessageShown"]
      .forEach((x) => localStorage.removeItem(x));
    location.reload();
  }

  async function tornMe(key) {
    const res = await fetch("https://api.torn.com/user/?selections=basic&comment=JRFList&key=" + encodeURIComponent(key));
    return res.json();
  }

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function keyBoxHTML(changing) {
    return (
      '<div class="keybox">' +
      "<h2>" + (changing ? "CHANGE YOUR TORN KEY" : "ENTER YOUR TORN KEY") + "</h2>" +
      "<p>One key works for the Shit List and the War Room. " +
      '<a href="https://www.torn.com/preferences.php#tab=api?step=addNewKey&title=JRF&type=1" target="_blank" rel="noopener">Make a Public key here</a>' +
      " if you don't have one. It stays in your browser.</p>" +
      '<form class="row" id="jrf-keyform">' +
      '<input id="jrf-keyinput" type="text" maxlength="16" placeholder="16-CHARACTER API KEY" autocomplete="off" spellcheck="false" />' +
      '<button class="btn" type="submit" id="jrf-keysave">SAVE</button>' +
      (changing ? '<button class="btn ghost" type="button" id="jrf-keycancel">CANCEL</button>' : "") +
      "</form>" +
      '<p class="err hidden" id="jrf-keyerr"></p>' +
      "</div>"
    );
  }

  function render(el, changing) {
    const key = getKey();
    if (!isKey(key) || changing) {
      el.innerHTML = keyBoxHTML(changing && isKey(key));
      const form = el.querySelector("#jrf-keyform");
      const input = el.querySelector("#jrf-keyinput");
      const err = el.querySelector("#jrf-keyerr");
      const save = el.querySelector("#jrf-keysave");
      const cancel = el.querySelector("#jrf-keycancel");
      if (cancel) cancel.onclick = () => render(el, false);
      if (changing) input.focus();
      form.onsubmit = async (e) => {
        e.preventDefault();
        const k = input.value.trim();
        const fail = (t) => { err.textContent = t; err.classList.remove("hidden"); };
        if (!isKey(k)) return fail("That doesn't look like a Torn API key (16 letters and numbers).");
        save.disabled = true;
        try {
          const u = await tornMe(k);
          if (u.error) return fail("Torn says: " + (u.error.error || "key error"));
          saveKey(k);
          localStorage.setItem("jrfMe", JSON.stringify({ id: u.player_id, name: u.name }));
          location.reload();
        } catch (x) {
          fail("Couldn't reach Torn. Try again in a minute.");
        } finally {
          save.disabled = false;
        }
      };
      return;
    }

    const bar = (who) => {
      el.innerHTML =
        '<div class="account"><span class="who">' + who + '</span>' +
        '<span class="acts"><span class="sep">|</span><button class="link" type="button" data-k="change">CHANGE KEY</button>' +
        '<span class="sep">|</span><button class="link" type="button" data-k="out">LOG OUT</button></span></div>';
      el.querySelector('[data-k="change"]').onclick = () => render(el, true);
      el.querySelector('[data-k="out"]').onclick = logOut;
    };

    let me = null;
    try { me = JSON.parse(localStorage.getItem("jrfMe") || "null"); } catch (x) { /* ignore */ }
    if (me && me.name) {
      bar("Logged in as <b>" + esc(me.name) + "</b> [" + esc(me.id) + "]");
      return;
    }
    bar("Checking your key…");
    tornMe(key)
      .then((u) => {
        if (u.error) {
          bar('<span class="bad">Your saved key doesn\'t work (Torn says: ' + esc(u.error.error || "key error") + ")</span>");
        } else {
          localStorage.setItem("jrfMe", JSON.stringify({ id: u.player_id, name: u.name }));
          bar("Logged in as <b>" + esc(u.name) + "</b> [" + esc(u.player_id) + "]");
        }
      })
      .catch(() => bar("Couldn't reach Torn to check your key."));
  }

  window.JRF = { getKey, isKey };
  document.addEventListener("DOMContentLoaded", () => {
    const el = document.getElementById("site-account");
    if (el) render(el, false);
  });
})();
