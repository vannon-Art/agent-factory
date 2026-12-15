// Build-freie Debug-Oberflaeche: eine Datei, ein Request, kein Bundler.
// Sie gehoert NICHT zur Produkt-UI (factory/ui-dist bleibt unangetastet)
// und wird nur vom Debug-Listener auf eigenem Port ausgeliefert.
// Alles aus Event-Daten wird per textContent gerendert — Job-Texte und
// Tool-Ausgaben sind untrusted Eingaben und duerfen nie HTML werden.
export const DEBUG_PAGE = `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<title>Factory Debug</title>
<style>
  body { font-family: ui-monospace, Consolas, monospace; margin: 1rem; background: #101418; color: #d7e0ea; }
  h1 { font-size: 1.1rem; }
  nav button { margin-right: .4rem; padding: .35rem .7rem; background: #1c2530; color: #d7e0ea; border: 1px solid #35506b; border-radius: 6px; cursor: pointer; }
  nav button.active { background: #2b4a73; }
  section { margin-top: 1rem; }
  section[hidden] { display: none; }
  ol#log { list-style: none; padding: 0; overflow-y: auto; height: 55vh; border: 1px solid #2a3a4d; border-radius: 8px; }
  ol#log li { padding: .15rem .5rem; border-bottom: 1px solid #1a242f; white-space: pre-wrap; word-break: break-word; }
  pre { overflow: auto; border: 1px solid #2a3a4d; border-radius: 8px; padding: .6rem; max-height: 60vh; }
  input, select, button { background: #1c2530; color: #d7e0ea; border: 1px solid #35506b; border-radius: 6px; padding: .3rem .5rem; }
  label { margin-right: .8rem; }
</style>
</head>
<body>
<h1>Factory Debug</h1>
<nav>
  <button data-tab="live" class="active">Live-Log</button>
  <button data-tab="status">Status</button>
  <button data-tab="config">Tracking</button>
  <button data-tab="compare">Vergleich</button>
</nav>

<section id="tab-live">
  <label>Verzögerung <select id="delaySel"><option value="0">0 ms</option><option value="250">250 ms</option><option value="500" selected>500 ms</option><option value="1000">1000 ms</option></select></label>
  <label>Job-Filter <input id="jobFilter" placeholder="jobId (leer = alle)"></label>
  <label><input type="checkbox" id="pauseBox"> Pause</label>
  <button id="clearBtn">Leeren</button>
  <span id="liveState">verbinde …</span>
  <ol id="log"></ol>
</section>

<section id="tab-status" hidden>
  <button id="snapBtn">Snapshot laden</button>
  <pre id="snapshot"></pre>
</section>

<section id="tab-config" hidden>
  <div id="trackBox"></div>
  <label>Flush ms <input id="flushMs" type="number" min="0" max="60000"></label>
  <label>Live-Delay ms <input id="liveDelayMs" type="number" min="0" max="5000"></label>
  <button id="cfgSave">Übernehmen</button>
  <span id="cfgMsg"></span>
  <pre id="cfgView"></pre>
</section>

<section id="tab-compare" hidden>
  <label>Job A <input id="jobA"></label>
  <label>Job B <input id="jobB"></label>
  <button id="cmpBtn">Vergleichen</button>
  <pre id="cmpOut"></pre>
</section>

<script>
(function () {
  var tabs = document.querySelectorAll('[data-tab]');
  tabs.forEach(function (btn) {
    btn.addEventListener('click', function () {
      tabs.forEach(function (b) { b.classList.toggle('active', b === btn); });
      ['live', 'status', 'config', 'compare'].forEach(function (name) {
        document.getElementById('tab-' + name).hidden = name !== btn.getAttribute('data-tab');
      });
      if (btn.getAttribute('data-tab') === 'status') loadSnapshot();
      if (btn.getAttribute('data-tab') === 'config') loadConfig();
    });
  });

  var logEl = document.getElementById('log');
  var stateEl = document.getElementById('liveState');
  var queue = [];
  function renderItem(ev) {
    var filter = document.getElementById('jobFilter').value.trim();
    if (filter && ev.jobId !== filter) return;
    var li = document.createElement('li');
    var parts = [];
    if (ev.tsOffsetMs !== null && ev.tsOffsetMs !== undefined) parts.push(ev.tsOffsetMs + 'ms');
    parts.push(ev.type || '?');
    if (ev.jobId) parts.push('job=' + ev.jobId);
    if (ev.tool) parts.push('tool=' + ev.tool);
    if (ev.model) parts.push('model=' + ev.model);
    if (ev.durMs !== null && ev.durMs !== undefined) parts.push(ev.durMs + 'ms');
    if (ev.tokens !== null && ev.tokens !== undefined) parts.push('tokens=' + ev.tokens);
    if (ev.status) parts.push('status=' + ev.status);
    li.textContent = parts.join(' ');
    logEl.appendChild(li);
    while (logEl.children.length > 400) logEl.removeChild(logEl.firstChild);
    logEl.scrollTop = logEl.scrollHeight;
  }
  setInterval(function () {
    if (document.getElementById('pauseBox').checked) return;
    var delay = Number(document.getElementById('delaySel').value || 0);
    var now = Date.now();
    while (queue.length && queue[0].readyAt <= now) {
      renderItem(queue.shift().ev);
    }
    void delay;
  }, 50);
  var source = new EventSource('/api/debug/events');
  source.onopen = function () { stateEl.textContent = 'live'; };
  source.onerror = function () { stateEl.textContent = 'getrennt — Reconnect läuft'; };
  source.onmessage = function (event) {
    var ev;
    try { ev = JSON.parse(event.data); } catch (e) { return; }
    var delay = Number(document.getElementById('delaySel').value || 0);
    queue.push({ ev: ev, readyAt: Date.now() + delay });
    if (queue.length > 2000) queue.splice(0, queue.length - 2000);
  };
  document.getElementById('clearBtn').addEventListener('click', function () {
    logEl.textContent = '';
    queue = [];
  });

  function loadSnapshot() {
    fetch('/api/debug/snapshot').then(function (r) { return r.json(); }).then(function (data) {
      document.getElementById('snapshot').textContent = JSON.stringify(data, null, 2);
    }).catch(function (e) {
      document.getElementById('snapshot').textContent = 'Fehler: ' + e.message;
    });
  }
  document.getElementById('snapBtn').addEventListener('click', loadSnapshot);

  var DIMENSIONS = ['prompts', 'tools', 'delegations', 'skills', 'scripts', 'thinking'];
  function loadConfig() {
    fetch('/api/debug/config').then(function (r) { return r.json(); }).then(function (data) {
      var cfg = data.config || {};
      var box = document.getElementById('trackBox');
      box.textContent = '';
      DIMENSIONS.forEach(function (dim) {
        var label = document.createElement('label');
        var input = document.createElement('input');
        input.type = 'checkbox';
        input.value = dim;
        input.checked = (cfg.track || []).indexOf(dim) >= 0;
        label.appendChild(input);
        label.appendChild(document.createTextNode(' ' + dim));
        box.appendChild(label);
      });
      document.getElementById('flushMs').value = cfg.flushMs;
      document.getElementById('liveDelayMs').value = cfg.liveDelayMs;
      document.getElementById('cfgView').textContent = JSON.stringify(cfg, null, 2);
    }).catch(function (e) {
      document.getElementById('cfgMsg').textContent = 'Fehler: ' + e.message;
    });
  }
  document.getElementById('cfgSave').addEventListener('click', function () {
    var track = [];
    document.querySelectorAll('#trackBox input:checked').forEach(function (input) { track.push(input.value); });
    fetch('/api/debug/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        track: track,
        flushMs: Number(document.getElementById('flushMs').value),
        liveDelayMs: Number(document.getElementById('liveDelayMs').value),
      }),
    }).then(function (r) { return r.json(); }).then(function (data) {
      document.getElementById('cfgMsg').textContent = 'übernommen (nur Laufzeit, keine Persistenz)';
      document.getElementById('cfgView').textContent = JSON.stringify(data.config, null, 2);
    }).catch(function (e) {
      document.getElementById('cfgMsg').textContent = 'Fehler: ' + e.message;
    });
  });

  function summarize(events) {
    var dur = 0; var tokens = 0; var tools = 0;
    events.forEach(function (e) {
      if (typeof e.durMs === 'number') dur += e.durMs;
      if (typeof e.tokens === 'number') tokens += e.tokens;
      if (e.dimension === 'tools') tools += 1;
    });
    return { events: events.length, durMs: dur, tokens: tokens, toolCalls: tools };
  }
  document.getElementById('cmpBtn').addEventListener('click', function () {
    var a = document.getElementById('jobA').value.trim();
    var b = document.getElementById('jobB').value.trim();
    var out = document.getElementById('cmpOut');
    out.textContent = 'lade …';
    Promise.all([
      fetch('/api/debug/history?jobId=' + encodeURIComponent(a) + '&limit=2000').then(function (r) { return r.json(); }),
      fetch('/api/debug/history?jobId=' + encodeURIComponent(b) + '&limit=2000').then(function (r) { return r.json(); }),
    ]).then(function (results) {
      var sa = summarize(results[0].events || []);
      var sb = summarize(results[1].events || []);
      out.textContent = 'A (' + a + '): ' + JSON.stringify(sa) + '\\nB (' + b + '): ' + JSON.stringify(sb);
    }).catch(function (e) {
      out.textContent = 'Fehler: ' + e.message;
    });
  });
})();
</script>
</body>
</html>
`;
