// Build-freie Debug-Oberflaeche: eine Datei, ein Request, kein Bundler.
// Sie gehoert NICHT zur Produkt-UI (factory/ui-dist bleibt unangetastet)
// und wird nur vom Debug-Listener auf eigenem Port ausgeliefert.
// Alles aus Event-Daten wird per textContent gerendert — Job-Texte und
// Tool-Ausgaben sind untrusted Eingaben und duerfen nie HTML werden.
export const DEBUG_PAGE = `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<link rel="icon" href="data:,">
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
  .dash { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: .8rem; }
  .panel { border: 1px solid #2a3a4d; border-radius: 8px; padding: .6rem; }
  .panel h2 { font-size: .95rem; margin: .1rem 0 .5rem; }
  .panel pre { max-height: 38vh; }
</style>
</head>
<body>
<h1>Factory Debug</h1>
<nav>
  <button data-tab="dashboard" class="active">Dashboard</button>
  <button data-tab="live">Live-Log</button>
  <button data-tab="status">Status</button>
  <button data-tab="config">Tracking</button>
  <button data-tab="compare">Vergleich</button>
  <button data-tab="benchmark">Benchmark</button>
  <button data-tab="eval">Auswertung</button>
</nav>

<section id="tab-dashboard">
  <div class="dash">
    <div class="panel"><h2>Zustand</h2><pre id="dashState">lade …</pre></div>
    <div class="panel"><h2>Live-Log (letzte 25)</h2><pre id="dashLog">lade …</pre></div>
    <div class="panel"><h2>Auswertung</h2><pre id="dashEval">lade …</pre></div>
    <div class="panel"><h2>Plausibilität (logisch falsch trotz technisch grün)</h2><pre id="dashFlags">lade …</pre></div>
    <div class="panel"><h2>Benchmark</h2><pre id="dashBench">lade …</pre></div>
    <div class="panel"><h2>Ziel / Wirkung isolieren</h2>
      <label>Job <input id="scopeJob" placeholder="jobId (leer = System)"></label>
      <label>Dimension <select id="scopeDim"><option value="">alle</option><option value="core">core</option><option value="prompts">prompts</option><option value="tools">tools</option><option value="delegations">delegations</option><option value="skills">skills</option><option value="scripts">scripts</option><option value="thinking">thinking</option></select></label>
      <label>ab Seq <input id="scopeSince" type="number" min="0" placeholder="0"></label>
      <pre id="scopeOut">keine Isolation aktiv</pre>
    </div>
  </div>
</section>

<section id="tab-live" hidden>
  <label>Verzögerung <select id="delaySel"><option value="0">0 ms</option><option value="250">250 ms</option><option value="500" selected>500 ms</option><option value="1000">1000 ms</option></select></label>
  <label>Job-Filter <input id="jobFilter" placeholder="jobId (leer = alle)"></label>
  <label>Sortierung <select id="sortSel"><option value="asc" selected>Chronologisch ↑ (alt → neu)</option><option value="desc">Neueste zuerst ↓</option></select></label>
  <label>Dimension <select id="dimSel"><option value="">alle</option><option value="core">core</option><option value="prompts">prompts</option><option value="tools">tools</option><option value="delegations">delegations</option><option value="skills">skills</option><option value="scripts">scripts</option><option value="thinking">thinking</option></select></label>
  <label><input type="checkbox" id="pauseBox"> Pause</label>
  <button id="clearBtn">Leeren</button>
  <button id="historyBtn">Verlauf laden</button>
  <span id="histState"></span>
  <span id="liveState">verbinde …</span>
  <ol id="log"></ol>
  <pre id="eventDetail">Event-Details: Zeile anklicken.</pre>
  <label>Aufgabe <input id="jobInfoId" placeholder="jobId"></label>
  <button id="jobInfoBtn">Aufgabe laden</button>
  <pre id="jobInfo"></pre>
  <label>Neue Aufgabe</label>
  <input id="editorRole" value="editor" size="14">
  <input id="editorWorkspace" placeholder="workspace (optional)" size="18">
  <input id="editorModel" placeholder="model (optional)" size="24">
  <input id="editorMission" placeholder="missionId (optional, für Schreibrecht)" size="20">
  <input id="editorRevision" type="number" min="1" placeholder="Revision" size="8">
  <button id="editorCreateBtn">Aufgabe anlegen</button>
  <button id="editorSaveBtn">Task-Text speichern</button>
  <span id="editorState"></span>
  <textarea id="editorTask" rows="4" cols="72" placeholder="Aufgabe formulieren …"></textarea>
  <pre id="editorOut"></pre>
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
  <label>Modus <select id="cmpMode"><option value="zaehler" selected>Zähler-Vergleich</option><option value="eventdiff">Event-Diff</option></select></label>
  <label>Quelle B <select id="cmpSourceB"><option value="history" selected>History (Job B)</option><option value="benchmark">Benchmark-Factory (letzter Lauf)</option></select></label>
  <button id="cmpBtn">Vergleichen</button>
  <pre id="cmpOut"></pre>
</section>

<section id="tab-benchmark" hidden>
  <label>Issue-Link <input id="issueUrl" size="54" placeholder="https://github.com/vercel/ms/issues/284"></label>
  <button id="benchmarkBtn">Benchmark starten</button>
  <label><input type="checkbox" id="benchmarkRerun"> Factory erneut laufen lassen</label>
  <span id="benchmarkState">kein Lauf</span>
  <pre id="benchmarkOut"></pre>
</section>

<section id="tab-eval" hidden>
  <button id="evalBtn">Auswertung laden</button>
  <span id="evalState">kein Stand</span>
  <pre id="evalOut"></pre>
</section>

<script>
(function () {
  var tabs = document.querySelectorAll('[data-tab]');
  tabs.forEach(function (btn) {
    btn.addEventListener('click', function () {
      tabs.forEach(function (b) { b.classList.toggle('active', b === btn); });
      ['dashboard', 'live', 'status', 'config', 'compare', 'benchmark', 'eval'].forEach(function (name) {
        document.getElementById('tab-' + name).hidden = name !== btn.getAttribute('data-tab');
      });
      if (btn.getAttribute('data-tab') === 'status') loadSnapshot();
      if (btn.getAttribute('data-tab') === 'config') loadConfig();
      if (btn.getAttribute('data-tab') === 'benchmark') { pollBenchmark(); startBenchPolling(); }
      if (btn.getAttribute('data-tab') === 'eval') { loadEvaluation(); startEvalPolling(); }
      if (btn.getAttribute('data-tab') === 'dashboard') loadDashboard();
    });
  });

  var logEl = document.getElementById('log');
  var stateEl = document.getElementById('liveState');
  function pollingPaused(sectionId) {
    var pause = document.getElementById('pauseBox');
    var section = sectionId ? document.getElementById(sectionId) : null;
    return Boolean(document.hidden || (pause && pause.checked) || (section && section.hidden));
  }
  var queue = [];
  var seenSeq = new Set();
  function enqueue(ev, immediate) {
    var seq = Number(ev.seq) || 0;
    if (seq > 0) {
      if (seenSeq.has(seq)) return false;
      seenSeq.add(seq);
    }
    var delay = immediate ? 0 : Number(document.getElementById('delaySel').value || 0);
    queue.push({ ev: ev, readyAt: Date.now() + delay });
    if (queue.length > 2000) queue.splice(0, queue.length - 2000);
    return true;
  }
  function loadHistory() {
    fetch('/api/debug/history?limit=500').then(function (r) { return r.json(); }).then(function (data) {
      var events = data.events || [];
      var added = 0;
      events.forEach(function (ev) { if (enqueue(ev, true)) added++; });
      document.getElementById('histState').textContent = 'Verlauf: ' + added + ' Events geladen';
    }).catch(function (e) {
      document.getElementById('histState').textContent = 'Verlauf-Fehler: ' + e.message;
    });
  }
  var logEvents = [];
  function compareEv(a, b) {
    var sa = Number(a.seq) || 0; var sb = Number(b.seq) || 0;
    if (sa !== sb) return sa - sb;
    var oa = Number(a.tsOffsetMs) || 0; var ob = Number(b.tsOffsetMs) || 0;
    if (oa !== ob) return oa - ob;
    return String(a.ts || '').localeCompare(String(b.ts || ''));
  }
  function outcomeOf(ev) {
    var text = (String(ev.type || '') + ' ' + String(ev.status || '')).toLowerCase();
    if (/fehler|error|deny|violations|failed|blocked/.test(text)) return 'failed';
    if (ev.exit !== null && ev.exit !== undefined && Number(ev.exit) !== 0) return 'failed';
    if (/routing\.done|tool\.call/.test(String(ev.type || ''))) return 'ok';
    if (ev.type === 'job.end') return 'ok';
    return 'info';
  }
  function formatClock(ts) {
    var d = new Date(ts || '');
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('de-DE', { hour12: false });
  }
  function makeRow(ev) {
    var li = document.createElement('li');
    var parts = [];
    if (ev.seq) parts.push('#' + ev.seq);
    var clock = formatClock(ev.ts);
    if (clock) parts.push(clock);
    else if (ev.tsOffsetMs !== null && ev.tsOffsetMs !== undefined) parts.push('+' + (Number(ev.tsOffsetMs) / 1000).toFixed(1) + 's');
    var oc = outcomeOf(ev);
    parts.push(oc === 'failed' ? '✗' : oc === 'ok' ? '✓' : '•');
    parts.push(ev.type || '?');
    if (ev.dimension || ev.phase) parts.push('[' + (ev.dimension || '?') + ':' + (ev.phase || '?') + ']');
    if (ev.jobId) parts.push('job=' + ev.jobId);
    if (ev.role) parts.push('role=' + ev.role);
    if (ev.tool) parts.push('tool=' + ev.tool);
    if (ev.provider) parts.push('provider=' + ev.provider);
    if (ev.model) parts.push('model=' + ev.model);
    if (ev.durMs !== null && ev.durMs !== undefined) parts.push(ev.durMs + 'ms');
    if (ev.tokens !== null && ev.tokens !== undefined) parts.push('tokens=' + ev.tokens);
    if (ev.status !== null && ev.status !== undefined && ev.status !== '') parts.push('status=' + ev.status);
    if (ev.exit !== null && ev.exit !== undefined) parts.push('exit=' + ev.exit);
    li.textContent = parts.join(' ');
    return li;
  }
  function renderLog() {
    var filter = document.getElementById('jobFilter').value.trim();
    var dim = document.getElementById('dimSel').value;
    var dir = document.getElementById('sortSel').value === 'desc' ? -1 : 1;
    var items = logEvents.filter(function (ev) {
      if (filter && ev.jobId !== filter) return false;
      if (dim && ev.dimension !== dim) return false;
      return true;
    }).slice().sort(function (a, b) { return dir * compareEv(a, b); });
    logEl.textContent = '';
    items.forEach(function (ev) {
      var row = makeRow(ev);
      row.addEventListener('click', function () {
        document.getElementById('eventDetail').textContent = JSON.stringify(ev, null, 2);
      });
      logEl.appendChild(row);
    });
    logEl.scrollTop = dir > 0 ? logEl.scrollHeight : 0;
  }
  function renderItem(ev) {
    logEvents.push(ev);
    logEvents.sort(compareEv);
    while (logEvents.length > 400) logEvents.shift();
    renderLog();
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
    enqueue(ev, false);
  };
  document.getElementById('clearBtn').addEventListener('click', function () {
    logEl.textContent = '';
    queue = [];
    logEvents = [];
    seenSeq.clear();
  });
  document.getElementById('historyBtn').addEventListener('click', loadHistory);
  loadHistory();
  document.getElementById('jobFilter').addEventListener('input', renderLog);
  document.getElementById('sortSel').addEventListener('change', renderLog);
  document.getElementById('dimSel').addEventListener('change', renderLog);
  document.getElementById('jobInfoBtn').addEventListener('click', function () {
    var id = document.getElementById('jobInfoId').value.trim();
    var out = document.getElementById('jobInfo');
    if (!id) { out.textContent = 'jobId fehlt.'; return; }
    fetch('/api/debug/job?id=' + encodeURIComponent(id)).then(function (r) { return r.json(); }).then(function (data) {
      out.textContent = data.job ? JSON.stringify(data.job, null, 2) : ('Fehler: ' + (data.error || 'unbekannt'));
    }).catch(function (e) { out.textContent = 'Fehler: ' + e.message; });
    document.getElementById('jobFilter').value = id;
    renderLog();
  });
  document.getElementById('editorCreateBtn').addEventListener('click', function () {
    var out = document.getElementById('editorOut');
    var state = document.getElementById('editorState');
    var body = {
      role: document.getElementById('editorRole').value.trim() || 'editor',
      workspace: document.getElementById('editorWorkspace').value.trim(),
      model: document.getElementById('editorModel').value.trim(),
      missionId: document.getElementById('editorMission').value.trim(),
      revision: document.getElementById('editorRevision').value.trim(),
      task: document.getElementById('editorTask').value.trim(),
    };
    state.textContent = 'legt an …';
    fetch('/api/debug/job', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-factory-debug': '1' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        out.textContent = data.job ? JSON.stringify(data.job, null, 2) : ('Fehler: ' + (data.error || 'unbekannt'));
        state.textContent = data.job ? 'angelegt' : 'Fehler';
        if (data.job && data.job.id) {
          document.getElementById('jobInfoId').value = data.job.id;
          document.getElementById('jobFilter').value = data.job.id;
          renderLog();
        }
      })
      .catch(function (e) { state.textContent = 'Fehler: ' + e.message; });
  });
  document.getElementById('editorSaveBtn').addEventListener('click', function () {
    var out = document.getElementById('editorOut');
    var state = document.getElementById('editorState');
    var id = document.getElementById('jobInfoId').value.trim();
    var task = document.getElementById('editorTask').value.trim();
    if (!id) { out.textContent = 'Erst Job laden/anlegen — Job-ID fehlt.'; return; }
    state.textContent = 'prüft Status …';
    fetch('/api/debug/job?id=' + encodeURIComponent(id))
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (!data.job) { out.textContent = 'Fehler: ' + (data.error || 'Job nicht gefunden'); state.textContent = 'Fehler'; return null; }
        if (data.job.state !== 'queued' && data.job.state !== 'waiting') {
          out.textContent = 'Job ist schon ' + data.job.state + ' — Task-Text wird nicht mehr geändert (laufender Vertrag).';
          state.textContent = 'gesperrt (' + data.job.state + ')';
          return null;
        }
        state.textContent = 'speichert …';
        return fetch('/api/debug/job/task', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-factory-debug': '1' }, body: JSON.stringify({ id: id, task: task }) })
          .then(function (r) { return r.json(); })
          .then(function (data2) {
            out.textContent = data2.result ? JSON.stringify(data2.result, null, 2) : ('Fehler: ' + (data2.error || 'unbekannt'));
            state.textContent = data2.result ? 'gespeichert' : 'Fehler';
          });
      })
      .catch(function (e) { state.textContent = 'Fehler: ' + e.message; });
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
      headers: { 'Content-Type': 'application/json', 'x-factory-debug': '1' },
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
  function sigOf(e) {
    return [e.type || '?', e.dimension || '?', e.phase || '?', e.tool || '', e.model || '', e.provider || ''].join('|');
  }
  function lcsUnmatched(aSigs, bSigs) {
    var n = aSigs.length; var m = bSigs.length;
    if (n > 700 || m > 700) return null;
    var dp = [];
    for (var i = 0; i <= n; i++) { dp.push(new Array(m + 1).fill(0)); }
    for (var i2 = 1; i2 <= n; i2++) {
      for (var j2 = 1; j2 <= m; j2++) {
        dp[i2][j2] = aSigs[i2 - 1] === bSigs[j2 - 1] ? dp[i2 - 1][j2 - 1] + 1 : Math.max(dp[i2 - 1][j2], dp[i2][j2 - 1]);
      }
    }
    var onlyA = []; var onlyB = [];
    var x = n; var y = m;
    while (x > 0 || y > 0) {
      if (x > 0 && y > 0 && aSigs[x - 1] === bSigs[y - 1]) { x--; y--; }
      else if (y > 0 && (x === 0 || dp[x][y - 1] >= dp[x - 1][y])) { onlyB.push(y - 1); y--; }
      else { onlyA.push(x - 1); x--; }
    }
    onlyA.reverse(); onlyB.reverse();
    return { onlyA: onlyA, onlyB: onlyB };
  }
  function buildEventDiff(eventsA, eventsB, labelA, labelB) {
    var lf = String.fromCharCode(10);
    var lines = [];
    var sumA = summarize(eventsA);
    var sumB = summarize(eventsB);
    lines.push('Event-Diff ' + labelA + ' vs ' + labelB);
    lines.push('Events ' + eventsA.length + ' vs ' + eventsB.length + ' · Dauer-Summe ' + sumA.durMs + 'ms vs ' + sumB.durMs + 'ms · Tokens ' + sumA.tokens + ' vs ' + sumB.tokens + ' · Tool-Calls ' + sumA.toolCalls + ' vs ' + sumB.toolCalls);
    var aSigs = eventsA.map(sigOf);
    var bSigs = eventsB.map(sigOf);
    var align = lcsUnmatched(aSigs, bSigs);
    function fmtEv(e) { return (formatClock(e.ts) || '?') + ' ' + sigOf(e) + ' seq=' + e.seq; }
    if (align) {
      lines.push('Nur in A (LCS-aligniert, ' + align.onlyA.length + ' Events):');
      align.onlyA.slice(0, 20).forEach(function (idx) { lines.push('  + ' + fmtEv(eventsA[idx])); });
      if (!align.onlyA.length) lines.push('  -');
      lines.push('Nur in B (LCS-aligniert, ' + align.onlyB.length + ' Events):');
      align.onlyB.slice(0, 20).forEach(function (idx) { lines.push('  + ' + fmtEv(eventsB[idx])); });
      if (!align.onlyB.length) lines.push('  -');
      var firstA = align.onlyA.length ? eventsA[align.onlyA[0]] : null;
      var firstB = align.onlyB.length ? eventsB[align.onlyB[0]] : null;
      if (!firstA && !firstB) {
        lines.push('Keine Divergenz — beide Läufe signaturgleich.');
      } else {
        lines.push('Erste Divergenz (Alignment):');
        lines.push('  A: ' + (firstA ? fmtEv(firstA) : 'Ende'));
        lines.push('  B: ' + (firstB ? fmtEv(firstB) : 'Ende'));
      }
    } else {
      lines.push('Zu gross für LCS (je max. 700) — Signatur-Multiset statt Alignment.');
      var mapA = {}; var mapB = {};
      eventsA.forEach(function (e) { var s = sigOf(e); mapA[s] = (mapA[s] || 0) + 1; });
      eventsB.forEach(function (e) { var s = sigOf(e); mapB[s] = (mapB[s] || 0) + 1; });
      function onlyIn(mapX, mapY) {
        var out = [];
        Object.keys(mapX).sort().forEach(function (s) {
          var d = mapX[s] - (mapY[s] || 0);
          if (d > 0) out.push('  +' + d + 'x ' + s);
        });
        return out;
      }
      var onlyA2 = onlyIn(mapA, mapB);
      var onlyB2 = onlyIn(mapB, mapA);
      lines.push('Nur in A (' + onlyA2.length + ' Signaturen):');
      onlyA2.slice(0, 20).forEach(function (l) { lines.push(l); });
      if (!onlyA2.length) lines.push('  -');
      lines.push('Nur in B (' + onlyB2.length + ' Signaturen):');
      onlyB2.slice(0, 20).forEach(function (l) { lines.push(l); });
      if (!onlyB2.length) lines.push('  -');
    }
    return lines.join(lf);
  }
  document.getElementById('cmpBtn').addEventListener('click', function () {
    var a = document.getElementById('jobA').value.trim();
    var b = document.getElementById('jobB').value.trim();
    var out = document.getElementById('cmpOut');
    out.textContent = 'lade …';
    var useBenchB = document.getElementById('cmpSourceB').value === 'benchmark';
    var fetchB = useBenchB
      ? fetch('/api/debug/benchmark').then(function (r) { return r.json(); }).then(function (d) {
          var run = (d.runs || [])[0];
          var timeline = run && run.metrics && run.metrics.factory ? run.metrics.factory.timeline || [] : [];
          return { events: timeline };
        })
      : fetch('/api/debug/history?jobId=' + encodeURIComponent(b) + '&limit=2000').then(function (r) { return r.json(); });
    Promise.all([
      fetch('/api/debug/history?jobId=' + encodeURIComponent(a) + '&limit=2000').then(function (r) { return r.json(); }),
      fetchB,
    ]).then(function (results) {
      var eventsA = results[0].events || [];
      var eventsB = results[1].events || [];
      if (document.getElementById('cmpMode').value === 'eventdiff') {
        out.textContent = buildEventDiff(eventsA, eventsB, a, useBenchB ? 'Benchmark-Factory' : b);
      } else {
        var sa = summarize(eventsA);
        var sb = summarize(eventsB);
        out.textContent = 'A (' + a + '): ' + JSON.stringify(sa) + '\\nB (' + b + '): ' + JSON.stringify(sb);
      }
    }).catch(function (e) {
      out.textContent = 'Fehler: ' + e.message;
    });
  });

  var evalTimer = null;
  function countBy(events, keyFn) {
    var m = {};
    events.forEach(function (ev) { var k = keyFn(ev); if (k) m[k] = (m[k] || 0) + 1; });
    return m;
  }
  function linesOf(obj) {
    return Object.keys(obj).sort().map(function (k) { return k + '=' + obj[k]; }).join(' ');
  }
  function clockOf(ev) {
    var c = formatClock(ev && ev.ts);
    if (c) return c;
    if (ev && ev.tsOffsetMs !== null && ev.tsOffsetMs !== undefined) return '+' + (Number(ev.tsOffsetMs) / 1000).toFixed(1) + 's';
    return '?';
  }
  function buildEvaluationLines(events, stats) {
    var lines = [];
    lines.push('Live-Zustand (Recorder): ' + (stats ? ('empfangen ' + stats.received + ' · gefiltert ' + stats.filtered + ' · gesendet ' + stats.sent + ' · Puffer ' + (stats.buffer ? stats.buffer.size + '/' + stats.buffer.max : '?') + ' · Konsumenten ' + stats.subscribers) : 'Stats fehlen'));
    lines.push('Bausteine nach Dimension: ' + (linesOf(countBy(events, function (e) { return e.dimension; })) || '-'));
    lines.push('Bausteine nach Phase: ' + (linesOf(countBy(events, function (e) { return e.phase; })) || '-'));
    var assign = {};
    events.forEach(function (ev) {
      if (!ev.jobId && !ev.role) return;
      // Nach jobId gruppieren, nicht nach jobId|role: Events ohne
      // Rollenfeld (System-Events) zerreißen sonst jede Zeile in zwei
      // (role=editor plus role=-) und faelschen die Zuweisungen.
      var key = ev.jobId ? 'job:' + ev.jobId : 'role:' + ev.role;
      var cur = assign[key] || { jobId: ev.jobId || '-', role: ev.role || '-', first: ev, last: ev, count: 0, outcome: 'info', tokens: 0, durMs: 0, errors: 0, tools: 0, persisted: 0, discarded: 0 };
      if (cur.role === '-' && ev.role) cur.role = ev.role;
      cur.count += 1;
      if (typeof ev.tokens === 'number') cur.tokens += ev.tokens;
      if (typeof ev.durMs === 'number') cur.durMs += ev.durMs;
      if (ev.type === 'tool.call') cur.tools += 1;
      if (ev.type === 'job.contract' || ev.type === 'job.end') cur.persisted += 1;
      if (/overflow|compression|trim|truncate/.test(String(ev.type || '')) || (ev.data && ev.data.trimmed === true)) cur.discarded += 1;
      if (compareEv(ev, cur.first) < 0) cur.first = ev;
      if (compareEv(ev, cur.last) > 0) cur.last = ev;
      var oc = outcomeOf(ev);
      if (oc === 'failed') { cur.outcome = 'failed'; cur.errors = (cur.errors || 0) + 1; }
      else if (oc === 'ok' && cur.outcome !== 'failed') cur.outcome = 'ok';
      assign[key] = cur;
    });
    var assignList = Object.keys(assign).map(function (k) { return assign[k]; }).sort(function (a, b) { return compareEv(a.first, b.first); });
    // Nur echte Laeufe in die Zuweisungen: Ein Job, dessen Events im
    // Fenster nur Sweep-/Verwaltungszeilen sind (kein Token, kein Tool,
    // kein Contract, keine Latenz), hat in diesem Fenster nicht gearbeitet.
    // Solche Zeilen als "Zuweisung" zu zeigen erzeugt Phantom-Jobs mit
    // identischen Zeitfenstern — sie werden als eine ehrliche ZahlSumme
    // genannt statt als falsche Einzelzeilen.
    var realList = assignList.filter(function (a) { return a.tokens > 0 || a.tools > 0 || a.persisted > 0 || a.durMs > 0; });
    var managedOnly = assignList.length - realList.length;
    lines.push('Zuweisungen (welcher Agent, welche Aufgabe, wann):');
    if (!realList.length) lines.push('  - keine echten Laeufe in den geladenen Events' + (managedOnly ? ' (nur Verwaltung/Sweep)' : ''));
    realList.slice(0, 40).forEach(function (a) {
      // Latenz 0 wuerde "sofort fertig" behaupten; ohne Modell-Call im
      // Fenster (nur System-/Sweep-Events) ehrlich "kein Call" zeigen
      // und Summen runden (stage.timing liefert Float-ms).
      var latText = a.durMs > 0 ? Math.round(a.durMs) + 'ms' : '– kein Call';
      lines.push('  ' + a.jobId + ' role=' + a.role + ' · ' + clockOf(a.first) + ' → ' + clockOf(a.last) + ' · ' + a.count + ' Events · ' + a.outcome + ' · Tokens ' + (a.tokens || 0) + ' · Latenz ' + latText + ' · Fehler ' + (a.errors || 0) + ' · Tools ' + (a.tools || 0) + ' · contract/end ' + (a.persisted || 0) + ' · verworfen ' + (a.discarded || 0));
    });
    if (managedOnly) lines.push('  (+ ' + managedOnly + ' Jobs nur verwaltet/Sweep im Fenster, kein Lauf)');
    var skills = events.filter(function (ev) { return ev.dimension === 'skills' || String(ev.type || '').indexOf('skill.') === 0; });
    lines.push('Skills (' + skills.length + '):');
    skills.slice(-30).forEach(function (ev) {
      var name = (ev.data && (ev.data.skill || ev.data.skillKey || ev.data.name)) || ev.tool || ev.type;
      lines.push('  ' + clockOf(ev) + ' ' + ev.type + ' ' + name + (ev.jobId ? ' job=' + ev.jobId : ''));
    });
    var learnings = events.filter(function (ev) {
      var hay = String(ev.type || '') + ' ' + JSON.stringify(ev.data || {});
      return /learn|memory|merk|erkenntnis/i.test(hay);
    });
    lines.push('Learnings/Memory (' + learnings.length + '):');
    learnings.slice(-30).forEach(function (ev) {
      var d = ev.data || {};
      var cat = d.category || d.kind || d.scope || '?';
      lines.push('  ' + clockOf(ev) + ' ' + ev.type + ' kategorie=' + cat + ' ' + JSON.stringify(d).slice(0, 160));
    });
    var tokens = 0; var dur = 0; var durLat = 0;
    var stages = [];
    var flowFinalize = 0; var flowContracts = 0; var flowEnds = 0; var flowDiscarded = 0; var flowEmptyTools = 0;
    events.forEach(function (ev) {
      if (typeof ev.tokens === 'number') tokens += ev.tokens;
      if (typeof ev.durMs === 'number') dur += ev.durMs;
      if ((ev.type === 'routing.done' || ev.type === 'stage.timing') && typeof ev.durMs === 'number') durLat += ev.durMs;
      if (ev.type === 'stage.timing') stages.push(ev);
      if (ev.type === 'llm.finalize') flowFinalize += 1;
      if (ev.type === 'job.contract') flowContracts += 1;
      if (ev.type === 'job.end') flowEnds += 1;
      if (/overflow|compression|trim|truncate/.test(String(ev.type || '')) || (ev.data && ev.data.trimmed === true)) flowDiscarded += 1;
      if (ev.type === 'tool.call') { var res = ev.data && ev.data.result !== undefined ? ev.data.result : (ev.data && ev.data.output); if (typeof res === 'string' && res.trim() === '') flowEmptyTools += 1; }
    });
    lines.push('Messwerte: Events ' + events.length + ' · Tokens ' + tokens + ' · Dauer-Summe ' + dur + 'ms (Latenz)');
    var firstTsMs = events.length ? Date.parse(events[0].ts || '') : NaN;
    var lastTsMs = events.length ? Date.parse(events[events.length - 1].ts || '') : NaN;
    var wallMs = Number.isFinite(firstTsMs) && Number.isFinite(lastTsMs) ? lastTsMs - firstTsMs : (events.length && typeof events[0].tsOffsetMs === 'number' && typeof events[events.length - 1].tsOffsetMs === 'number' ? events[events.length - 1].tsOffsetMs - events[0].tsOffsetMs : null);
    lines.push('Fluss & Budget:');
    lines.push('  Fluss: LLM-Abschlüsse ' + flowFinalize + ' · Contracts ' + flowContracts + ' · Job-Enden ' + flowEnds + ' · verworfen/gestutzt (Overflow/Kompression) ' + flowDiscarded + ' · leere Tool-Ergebnisse ' + flowEmptyTools);
    lines.push('  Budget: Latenz-Summe (routing.done+stage.timing) ' + durLat + 'ms · Wall (geladenes Fenster, t-Delta) ' + (wallMs !== null ? wallMs + 'ms' : '?') + ' · Auslastung ' + (wallMs ? Math.round(100 * durLat / wallMs) + '%' : '?') + ' (Latenz/Wall)');
    var promptEvents = events.filter(function (ev) { return /^(context\.|session\.context|session\.digest)/.test(String(ev.type || '')); });
    lines.push('Prompt-Herkunft & Kontext-Ladung (Laderegel: geladen wenn system+prompt+resume+inbox+lastRun <= Limit, sonst Overflow + Routen-Freigabe):');
    if (!promptEvents.length) lines.push('  - keine Prompt-/Kontext-Events in den geladenen Daten');
    promptEvents.slice(-30).forEach(function (ev) {
      var d = ev.data || {};
      var facts = [];
      ['bytes', 'systemBytes', 'totalBytes', 'limit', 'sessionBytes', 'resumeBytes', 'inboxBytes', 'lastRunBytes', 'trimmed', 'budget', 'notes', 'dropped'].forEach(function (k) { if (d[k] !== undefined) facts.push(k + '=' + d[k]); });
      if (!facts.length) facts = Object.keys(d).slice(0, 8).map(function (k) { return k + '=' + d[k]; });
      lines.push('  ' + clockOf(ev) + ' seq=' + ev.seq + ' ' + ev.type + (ev.jobId ? ' job=' + ev.jobId : '') + ' · ' + facts.join(' '));
    });
    var compEvents = events.filter(function (ev) { return String(ev.type || '').indexOf('compression.') === 0; });
    lines.push('Kompression vorher → nachher (' + compEvents.length + '):');
    if (!compEvents.length) lines.push('  - keine Kompressions-Events in den geladenen Daten');
    compEvents.slice(-20).forEach(function (ev) {
      var d = ev.data || {};
      if (ev.type === 'compression.applied') {
        lines.push('  ' + clockOf(ev) + ' seq=' + ev.seq + ' ' + (ev.jobId || '-') + ': ' + (d.beforeBytes !== undefined ? d.beforeBytes : '?') + 'B → ' + (d.afterBytes !== undefined ? d.afterBytes : '?') + 'B (gespart ' + (d.savedBytes !== undefined ? d.savedBytes : '?') + 'B, Budget ' + (d.budgetBytes !== undefined ? d.budgetBytes : '?') + 'B, Methode ' + (d.method || '?') + ', verworfen ' + (d.droppedMessages !== undefined ? d.droppedMessages : '?') + ' Nachrichten, behalten ' + (d.keptRecent !== undefined ? d.keptRecent : '?') + ', Grund: ' + (d.reason || '-'));
      } else {
        lines.push('  ' + clockOf(ev) + ' seq=' + ev.seq + ' ' + ev.type + ' ' + (ev.jobId || '-') + (d.reason ? ' Grund: ' + d.reason : '') + (d.status !== undefined ? ' Status ' + d.status : ''));
      }
    });
    lines.push('Modell-Lifecycle (aktiv gehalten vs. persistiert/freigegeben):');
    var life = {};
    events.forEach(function (ev) {
      if (!ev.jobId) return;
      var cur = life[ev.jobId] || { jobId: ev.jobId, ctx: null, picks: 0, dones: 0, overflows: 0, comps: 0, end: null, tokens: 0, latMs: 0 };
      if ((ev.type === 'context.prompt' || ev.type === 'session.context') && !cur.ctx) cur.ctx = ev;
      if (ev.type === 'routing.pick') cur.picks += 1;
      if (ev.type === 'routing.done') { cur.dones += 1; if (typeof ev.tokens === 'number') cur.tokens += ev.tokens; if (typeof ev.durMs === 'number') cur.latMs += ev.durMs; }
      if (ev.type === 'context.overflow') cur.overflows += 1;
      if (ev.type === 'compression.applied') cur.comps += 1;
      if (ev.type === 'job.end') cur.end = ev;
      life[ev.jobId] = cur;
    });
    var lifeList = Object.keys(life).map(function (k) { return life[k]; }).filter(function (c) { return c.ctx || c.picks || c.dones; });
    if (!lifeList.length) lines.push('  - keine Modell-Lifecycle-Daten in den geladenen Events');
    lifeList.slice(0, 40).forEach(function (c) {
      lines.push('  ' + c.jobId + ' · Kontext geladen ' + (c.ctx ? clockOf(c.ctx) : '-') + ' · Modell-Calls ' + c.picks + ' Picks/' + c.dones + ' Done · Overflow-Freigaben ' + c.overflows + ' · Kompressionen ' + c.comps + ' · Ende ' + (c.end ? clockOf(c.end) : '-') + ' · Tokens ' + c.tokens + ' · Done-Latenz ' + c.latMs + 'ms');
    });
    lines.push('  Persistiert: Trace-Events (SQLite) + Job-Zeile (Contract/Ergebnis); Modell-Route wird nach der Schleife freigegeben, bei Overflow sofort.');
    var decisionEvents = events.filter(function (ev) { return /^(routing\.|capability\.|hook\.)/.test(String(ev.type || '')); });
    lines.push('Runtime-Entscheidungen (worauf gestützt):');
    if (!decisionEvents.length) lines.push('  - keine Routing-/Capability-/Hook-Entscheidungen in den geladenen Daten');
    decisionEvents.slice(-30).forEach(function (ev) {
      var d = ev.data || {};
      var basis = [];
      ['provider', 'model', 'reason', 'grund', 'basis', 'level', 'method', 'skillKey', 'skillName'].forEach(function (k) { if (d[k] !== undefined) basis.push(k + '=' + d[k]); });
      if (!basis.length) basis = Object.keys(d).slice(0, 6).map(function (k) { return k + '=' + d[k]; });
      lines.push('  ' + clockOf(ev) + ' seq=' + ev.seq + ' ' + ev.type + (ev.jobId ? ' job=' + ev.jobId : '') + ' · ' + (basis.join(' ') || '-'));
    });
    var latEvents = events.filter(function (ev) { return typeof ev.durMs === 'number' || (ev.data && typeof ev.data.ms === 'number'); });
    latEvents.sort(function (a, b) { var am = typeof a.durMs === 'number' ? a.durMs : a.data.ms; var bm = typeof b.durMs === 'number' ? b.durMs : b.data.ms; return bm - am; });
    lines.push('Ausreißer (Top-Latenzen):');
    if (!latEvents.length) lines.push('  - keine Latenz-Events in den geladenen Daten');
    latEvents.slice(0, 10).forEach(function (ev) {
      var ms = typeof ev.durMs === 'number' ? ev.durMs : ev.data.ms;
      lines.push('  ' + clockOf(ev) + ' ' + ev.type + (ev.jobId ? ' job=' + ev.jobId : '') + ' · ' + ms + 'ms');
    });
    var skillByJob = countBy(skills, function (e) { return e.jobId; });
    var learnByJob = countBy(learnings, function (e) { return e.jobId; });
    var knowledgeJobs = Object.keys(Object.assign({}, skillByJob, learnByJob));
    lines.push('Wissenswirkung (Events je Job):');
    if (!knowledgeJobs.length) lines.push('  - keine Skill-/Learning-Events in den geladenen Daten');
    knowledgeJobs.slice(0, 20).forEach(function (jobId) {
      lines.push('  ' + jobId + ' · Skill-Events ' + (skillByJob[jobId] || 0) + ' · Learning-Events ' + (learnByJob[jobId] || 0));
    });
    lines.push('Stage-Timings (Latenz je Phase):');
    stages.slice(-40).forEach(function (ev) {
      var stage = (ev.data && ev.data.stage) || ev.stage || '?';
      var ms = ev.durMs !== null && ev.durMs !== undefined ? ev.durMs : (ev.data && (ev.data.ms || ev.data.dauerMs));
      lines.push('  ' + clockOf(ev) + ' ' + stage + ' ' + (ms !== null && ms !== undefined ? ms + 'ms' : '?'));
    });
    return lines;
  }
  function renderEvaluation(events, stats) {
    document.getElementById('evalOut').textContent = buildEvaluationLines(events, stats).join(String.fromCharCode(10));
  }
  function loadEvaluation() {
    if (pollingPaused('tab-eval')) return;
    var state = document.getElementById('evalState');
    Promise.all([
      fetch('/api/debug/stats').then(function (r) { return r.json(); }).catch(function () { return {}; }),
      fetch('/api/debug/history?limit=2000').then(function (r) { return r.json(); }).catch(function () { return {}; }),
    ]).then(function (results) {
      renderEvaluation((results[1] && results[1].events) || [], (results[0] && results[0].stats) || null);
      state.textContent = 'Stand ' + formatClock(new Date().toISOString());
    }).catch(function (e) { state.textContent = 'Fehler: ' + e.message; });
  }
  function startEvalPolling() {
    if (evalTimer) return;
    evalTimer = setInterval(loadEvaluation, 500);
  }
  document.getElementById('evalBtn').addEventListener('click', loadEvaluation);

  function buildFlags(events) {
    var flags = [];
    var jobEnds = {};
    events.forEach(function (ev) { if (ev.type === 'job.end') jobEnds[ev.jobId || '-'] = ev; });
    events.forEach(function (ev) {
      var d = ev.data || {};
      if (ev.type === 'job.end') {
        var failedExit = ev.exit !== null && ev.exit !== undefined && Number(ev.exit) !== 0;
        if (d.contractOk === true && (String(ev.status || '') === 'blocked' || failedExit)) {
          flags.push(clockOf(ev) + ' ✗ seq=' + ev.seq + ' ' + (ev.jobId || '-') + ': Vertrag grün (contractOk=true), Ergebnis aber ' + (ev.status || '?') + '/exit=' + (ev.exit !== null && ev.exit !== undefined ? ev.exit : '?') + ' — erfüllt den Contract, nicht die Aufgabe');
        } else if (failedExit && d.contractOk !== false) {
          flags.push(clockOf(ev) + ' ✗ seq=' + ev.seq + ' ' + (ev.jobId || '-') + ': Exit ' + ev.exit + ' ohne Contract-Fehler');
        }
      }
      if (ev.type === 'tool.call') {
        var res = d.result !== undefined ? d.result : d.output;
        if (typeof res === 'string' && res.trim() === '') flags.push(clockOf(ev) + ' ⚠ seq=' + ev.seq + ' Tool-Aufruf mit leerem Ergebnis' + (ev.jobId ? ' job=' + ev.jobId : ''));
      }
      if (ev.type === 'job.contract' && Array.isArray(d.evidence) && d.evidence.length === 0) {
        flags.push(clockOf(ev) + ' ⚠ seq=' + ev.seq + ' Contract ohne Evidence' + (ev.jobId ? ' job=' + ev.jobId : ''));
      }
      if (ev.type === 'skill.violations') {
        var end = jobEnds[ev.jobId || '-'];
        if (end && end.status === 'done') flags.push(clockOf(ev) + ' ⚠ seq=' + ev.seq + ' Skill-Verletzungen (' + (d.count !== undefined ? d.count : '?') + '), Job aber done: ' + ev.jobId);
      }
    });
    var fallbacks = events.filter(function (e) { return e.type === 'routing.fallback'; }).length;
    var dones = events.filter(function (e) { return e.type === 'routing.done'; }).length;
    if (fallbacks > 0 && dones === 0) flags.push('⚠ ' + fallbacks + 'x routing.fallback ohne ein routing.done in den geladenen Events');
    return flags;
  }
  function applyScope(events) {
    var job = document.getElementById('scopeJob').value.trim();
    var dim = document.getElementById('scopeDim').value;
    var since = Number(document.getElementById('scopeSince').value || 0) || 0;
    return events.filter(function (ev) {
      if (job && ev.jobId !== job) return false;
      if (dim && ev.dimension !== dim) return false;
      if (since && (Number(ev.seq) || 0) < since) return false;
      return true;
    });
  }
  function loadDashboard() {
    if (pollingPaused('tab-dashboard')) return;
    Promise.all([
      fetch('/api/debug/stats').then(function (r) { return r.json(); }).catch(function () { return {}; }),
      fetch('/api/debug/history?limit=500').then(function (r) { return r.json(); }).catch(function () { return {}; }),
      fetch('/api/debug/benchmark').then(function (r) { return r.json(); }).catch(function () { return {}; }),
    ]).then(function (results) {
      var stats = results[0] && results[0].stats;
      var events = (results[1] && results[1].events) || [];
      var runs = (results[2] && results[2].runs) || [];
      var run = runs[0] || null;
      var lf = String.fromCharCode(10);
      var stateLines = [];
      stateLines.push('Stand ' + formatClock(new Date().toISOString()) + ' · Recorder: ' + (stats ? ('empfangen ' + stats.received + ' · gefiltert ' + stats.filtered + ' · gesendet ' + stats.sent + ' · Puffer ' + (stats.buffer ? stats.buffer.size + '/' + stats.buffer.max : '?')) : 'Stats fehlen'));
      stateLines.push('Tracking: ' + (stats && stats.track ? stats.track.join(', ') : '-'));
      stateLines.push('Verlauf-Events: ' + events.length);
      document.getElementById('dashState').textContent = stateLines.join(lf);
      var sorted = events.slice().sort(compareEv);
      document.getElementById('dashLog').textContent = sorted.slice(-25).map(function (ev) { return makeRow(ev).textContent; }).join(lf) || '-';
      document.getElementById('dashEval').textContent = buildEvaluationLines(events, stats).slice(0, 14).join(lf);
      var flags = buildFlags(events);
      if (run && run.metrics && run.metrics.factory) {
        var benchEvents = (run.metrics.factory.timeline || []).map(function (t) { return { seq: t.seq, ts: t.ts, tsOffsetMs: t.tsOffsetMs, type: t.type, jobId: t.jobId, status: t.status, exit: t.exit, data: { contractOk: t.contractOk } }; });
        buildFlags(benchEvents).forEach(function (f) { flags.push('Benchmark ' + run.id + ': ' + f); });
      }
      document.getElementById('dashFlags').textContent = flags.length ? flags.join(lf) : 'keine Plausibilitäts-Auffälligkeiten in den geladenen Events';
      if (run) {
        var bf = (run.metrics && run.metrics.factory) || {};
        var bc = bf.counts || {};
        document.getElementById('dashBench').textContent = [
          run.id + ' · ' + (run.issue ? run.issue.key : '?') + ' · ' + run.state,
          'Solo: ' + JSON.stringify((run.metrics || {}).solo || {}),
          'Factory: Events ' + (bf.total || 0) + ' · Picks ' + (bc.providerPicks || 0) + ' · Fehler ' + (bc.llmErrors || 0) + ' · Tokens ' + (bc.tokens || 0) + ' · Ergebnis ' + JSON.stringify(bf.outcome || null),
        ].join(lf);
      } else {
        document.getElementById('dashBench').textContent = 'kein Lauf — im Benchmark-Tab Link einfügen und starten';
      }
      var scoped = applyScope(events);
      var scopedTokens = 0; var scopedErrors = 0;
      scoped.forEach(function (ev) {
        if (typeof ev.tokens === 'number') scopedTokens += ev.tokens;
        if (outcomeOf(ev) === 'failed') scopedErrors += 1;
      });
      var scopeActive = document.getElementById('scopeJob').value.trim() || document.getElementById('scopeDim').value || Number(document.getElementById('scopeSince').value || 0);
      document.getElementById('scopeOut').textContent = 'Isoliert: ' + scoped.length + ' von ' + events.length + ' Events · Tokens ' + scopedTokens + ' · Fehler ' + scopedErrors + ' · ' + (scoped.length ? clockOf(scoped[0]) + ' → ' + clockOf(scoped[scoped.length - 1]) : 'Zeitraum -') + (scopeActive ? ' (Ziel aktiv)' : ' (kein Ziel = ganzes System)');
    }).catch(function () {});
  }
  setInterval(loadDashboard, 500);
  loadDashboard();

  var benchTimer = null;
  function renderBenchmark(run) {
    var out = document.getElementById('benchmarkOut');
    var stateEl2 = document.getElementById('benchmarkState');
    if (!run) { out.textContent = 'Kein Benchmark-Lauf. Issue-Link pasten und starten.'; stateEl2.textContent = 'kein Lauf'; return; }
    var m = run.metrics || {};
    var f = m.factory || {};
    var c = f.counts || {};
    var lines = [];
    lines.push('Lauf ' + run.id + ' · ' + (run.issue ? run.issue.key : '?') + ' · Status: ' + run.state + ' · Ticks: ' + run.ticks + ' · aktualisiert: ' + (formatClock(run.updatedAt) || run.updatedAt));
    if (run.message) lines.push('Hinweis: ' + run.message);
    lines.push('Solo (Modell allein, Quelle: ' + ((m.solo && m.solo.source) ? m.solo.source : 'kein Beleg') + '): ' + JSON.stringify(m.solo || {}));
    lines.push('Factory: Events ' + (f.total || 0) + ' · Picks ' + (c.providerPicks || 0) + ' · Done ' + (c.providerDone || 0) + ' · Fallbacks ' + (c.fallbacks || 0) + ' · LLM-Fehler ' + (c.llmErrors || 0) + ' · Tool-Calls ' + (c.toolCalls || 0) + ' · Hook-Denies ' + (c.hookDenies || 0) + ' · Skill-Verletzungen ' + (c.skillViolations || 0) + ' · Tokens ' + (c.tokens || 0) + ' · Dauer-Summe ' + (c.durationMs || 0) + 'ms');
    lines.push('Factory-Ergebnis: ' + JSON.stringify(f.outcome || null) + ' · Wall ' + (f.wallMs !== null && f.wallMs !== undefined ? f.wallMs + 'ms' : '?'));
    var failed = (f.timeline || []).filter(function (t) { return t.outcome === 'failed'; });
    lines.push('Fehler-Zeitstrahl (' + failed.length + '):');
    failed.forEach(function (t) { lines.push('  ' + (formatClock(t.ts) || (t.tsOffsetMs !== null && t.tsOffsetMs !== undefined ? '+' + (Number(t.tsOffsetMs) / 1000).toFixed(1) + 's' : '?')) + ' ✗ ' + t.type + ' seq=' + t.seq + (t.status !== null && t.status !== undefined ? ' status=' + t.status : '') + (t.exit !== null && t.exit !== undefined ? ' exit=' + t.exit : '')); });
    out.textContent = lines.join('\\n');
    stateEl2.textContent = run.state;
  }
  function pollBenchmark() {
    if (pollingPaused('tab-benchmark')) return;
    fetch('/api/debug/benchmark').then(function (r) { return r.json(); }).then(function (data) {
      var runs = data.runs || [];
      renderBenchmark(runs[0] || null);
    }).catch(function (e) {
      document.getElementById('benchmarkState').textContent = 'Fehler: ' + e.message;
    });
  }
  function startBenchPolling() {
    if (benchTimer) return;
    benchTimer = setInterval(pollBenchmark, 500);
  }
  document.getElementById('benchmarkBtn').addEventListener('click', function () {
    var issueUrl = document.getElementById('issueUrl').value.trim();
    var rerun = document.getElementById('benchmarkRerun').checked;
    document.getElementById('benchmarkState').textContent = 'startet …';
    fetch('/api/debug/benchmark', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-factory-debug': '1' },
      body: JSON.stringify({ issueUrl: issueUrl, rerun: rerun }),
    }).then(function (r) { return r.json(); }).then(function (data) {
      if (data.run) renderBenchmark(data.run);
      else document.getElementById('benchmarkOut').textContent = 'Fehler: ' + (data.error || 'unbekannt');
      startBenchPolling();
      pollBenchmark();
    }).catch(function (e) {
      document.getElementById('benchmarkState').textContent = 'Fehler: ' + e.message;
    });
  });
})();
</script>
</body>
</html>
`;
