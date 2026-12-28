/* Free interval ear training quiz. Tones are synthesized with Web Audio; score is kept in localStorage. */
(function (root) {
  'use strict';
  var INTERVALS = [
    { semi: 1, name: 'Minor 2nd', short: 'm2' }, { semi: 2, name: 'Major 2nd', short: 'M2' },
    { semi: 3, name: 'Minor 3rd', short: 'm3' }, { semi: 4, name: 'Major 3rd', short: 'M3' },
    { semi: 5, name: 'Perfect 4th', short: 'P4' }, { semi: 6, name: 'Tritone', short: 'TT' },
    { semi: 7, name: 'Perfect 5th', short: 'P5' }, { semi: 8, name: 'Minor 6th', short: 'm6' },
    { semi: 9, name: 'Major 6th', short: 'M6' }, { semi: 10, name: 'Minor 7th', short: 'm7' },
    { semi: 11, name: 'Major 7th', short: 'M7' }, { semi: 12, name: 'Octave', short: 'P8' }
  ];
  var MODES = ['up', 'down', 'together'];
  var LOW = 48, HIGH = 81; // C3..A5: both notes stay inside this range
  var NOTE = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];

  function byShort(s) { for (var i = 0; i < INTERVALS.length; i++) if (INTERVALS[i].semi === s) return INTERVALS[i]; return null; }
  function midiToHz(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function noteName(m) { return NOTE[m % 12] + (Math.floor(m / 12) - 1); }

  // Pick a question from the enabled intervals and modes. rand() returns [0,1).
  function makeQuestion(semis, modes, rand, prev) {
    rand = rand || Math.random;
    if (!semis.length || !modes.length) return null;
    var semi, tries = 0;
    do { semi = semis[Math.floor(rand() * semis.length)]; tries++; } while (prev && semis.length > 1 && semi === prev.semi && tries < 4);
    var mode = modes[Math.floor(rand() * modes.length)];
    var low = LOW + Math.floor(rand() * (HIGH - semi - LOW + 1));
    var high = low + semi;
    var notes = mode === 'down' ? [high, low] : [low, high];
    return { semi: semi, mode: mode, low: low, high: high, notes: notes };
  }

  function emptyStats() { return { correct: 0, total: 0, streak: 0, best: 0, per: {} }; }
  function sanitize(s) {
    var e = emptyStats();
    if (!s || typeof s !== 'object') return e;
    ['correct', 'total', 'streak', 'best'].forEach(function (k) { e[k] = Math.max(0, Math.floor(Number(s[k]) || 0)); });
    if (s.per && typeof s.per === 'object') for (var k in s.per) {
      var p = s.per[k]; if (byShort(Number(k)) && p) e.per[k] = { c: Math.max(0, Number(p.c) || 0), n: Math.max(0, Number(p.n) || 0) };
    }
    if (e.correct > e.total) e.correct = e.total;
    return e;
  }
  function record(stats, semi, ok) {
    stats.total++; if (ok) { stats.correct++; stats.streak++; if (stats.streak > stats.best) stats.best = stats.streak; } else stats.streak = 0;
    var p = stats.per[semi] || (stats.per[semi] = { c: 0, n: 0 }); p.n++; if (ok) p.c++;
    return stats;
  }

  var api = { INTERVALS: INTERVALS, MODES: MODES, LOW: LOW, HIGH: HIGH, midiToHz: midiToHz, noteName: noteName, makeQuestion: makeQuestion, emptyStats: emptyStats, sanitize: sanitize, record: record, byShort: byShort };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  root.Intervals = api;

  // ---------- audio: a simple piano-like voice (decaying harmonics through a low-pass) ----------
  var ctx = null, master = null;
  function audio() {
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
      var comp = ctx.createDynamicsCompressor(); comp.connect(ctx.destination);
      master = ctx.createGain(); master.gain.value = 0.5; master.connect(comp);
    }
    if (ctx.resume) ctx.resume();
    return ctx;
  }
  var PARTIALS = [[1, 1, 1.6], [2, 0.45, 1.1], [3, 0.25, 0.8], [4, 0.14, 0.6], [5, 0.08, 0.45], [6, 0.05, 0.35]];
  function pianoNote(midi, t, dur) {
    var f = midiToHz(midi), out = ctx.createGain(), lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(Math.min(9000, f * 9), t); lp.frequency.exponentialRampToValueAtTime(Math.max(400, f * 2.5), t + dur);
    out.gain.value = 0.32; lp.connect(out); out.connect(master);
    PARTIALS.forEach(function (p) {
      var hz = f * p[0] * (1 + 0.0004 * p[0] * p[0]); // slight stretch, like real strings
      if (hz > 16000) return;
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = hz;
      var decay = p[2] * (midi < 60 ? 1.3 : midi > 72 ? 0.75 : 1);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(p[1], t + 0.006);
      g.gain.setTargetAtTime(0.0001, t + 0.01, decay / 3);
      g.gain.setTargetAtTime(0.0001, t + dur, 0.06);
      o.connect(g); g.connect(lp); o.start(t); o.stop(t + dur + 0.4);
    });
  }
  function playQuestion(q, slow) {
    audio();
    var t = ctx.currentTime + 0.05, gap = slow ? 1.2 : 0.75;
    if (q.mode === 'together') { pianoNote(q.notes[0], t, 1.8); pianoNote(q.notes[1], t, 1.8); }
    else { pianoNote(q.notes[0], t, gap); pianoNote(q.notes[1], t + gap, 1.6); }
  }

  // ---------- UI ----------
  var $ = function (id) { return document.getElementById(id); };
  var stats = emptyStats(), q = null, answered = false, settings = { semis: [4, 7, 12], modes: ['up'] };
  try { stats = sanitize(JSON.parse(localStorage.getItem('cadenza.intervals.stats'))); } catch (e) {}
  try {
    var st = JSON.parse(localStorage.getItem('cadenza.intervals.settings'));
    if (st && st.semis && st.modes) {
      var s1 = st.semis.map(Number).filter(byShort), m1 = st.modes.filter(function (m) { return MODES.indexOf(m) >= 0; });
      if (s1.length >= 2 && m1.length) settings = { semis: s1, modes: m1 };
    }
  } catch (e) {}
  function save() {
    try { localStorage.setItem('cadenza.intervals.stats', JSON.stringify(stats)); localStorage.setItem('cadenza.intervals.settings', JSON.stringify(settings)); } catch (e) {}
  }

  var MODE_LABEL = { up: 'ascending', down: 'descending', together: 'harmonic (together)' };
  function renderScore() {
    $('score').textContent = stats.correct + ' / ' + stats.total + (stats.total ? ' (' + Math.round(100 * stats.correct / stats.total) + '%)' : '');
    $('streak').textContent = stats.streak; $('best').textContent = stats.best;
    var rows = INTERVALS.map(function (iv) {
      var p = stats.per[iv.semi]; if (!p || !p.n) return '';
      return '<tr><td>' + iv.name + '</td><td>' + p.c + ' / ' + p.n + '</td><td>' + Math.round(100 * p.c / p.n) + '%</td></tr>';
    }).join('');
    $('per').innerHTML = rows ? '<tr><th>Interval</th><th>Right</th><th>Accuracy</th></tr>' + rows : '<tr><td>Answer a few questions to see your accuracy for each interval.</td></tr>';
  }
  function renderAnswers() {
    var box = $('answers'); box.innerHTML = '';
    INTERVALS.forEach(function (iv) {
      if (settings.semis.indexOf(iv.semi) < 0) return;
      var b = document.createElement('button'); b.type = 'button'; b.textContent = iv.name; b.dataset.semi = iv.semi;
      b.addEventListener('click', function () { answer(iv.semi, b); });
      box.appendChild(b);
    });
  }
  function next() {
    q = makeQuestion(settings.semis, settings.modes, Math.random, q); answered = false;
    renderAnswers();
    $('prompt').textContent = 'Which interval is this? (' + MODE_LABEL[q.mode] + ')';
    $('feedback').textContent = ''; $('feedback').className = 'status';
    $('compare').hidden = true; $('next').hidden = true;
    playQuestion(q, $('slow').checked);
  }
  function answer(semi, btn) {
    if (!q || answered) return;
    answered = true;
    var ok = semi === q.semi;
    record(stats, q.semi, ok); save(); renderScore();
    var right = byShort(q.semi).name;
    var btns = $('answers').children;
    for (var i = 0; i < btns.length; i++) { var s = Number(btns[i].dataset.semi); if (s === q.semi) btns[i].className = 'right'; else if (btns[i] === btn) btns[i].className = 'wrong'; btns[i].disabled = true; }
    $('feedback').className = 'status ' + (ok ? 'good' : 'err');
    $('feedback').textContent = (ok ? 'Correct: ' : 'Not quite. The answer was ') + right + ', ' + noteName(q.notes[0]) + ' to ' + noteName(q.notes[1]) + '.';
    if (!ok) { $('compare').hidden = false; $('mine').dataset.semi = semi; $('mine').textContent = 'Play ' + byShort(semi).name; $('theirs').textContent = 'Play ' + right; }
    $('next').hidden = false; $('next').focus();
  }
  function playAs(semi) {
    var hi = q.low + semi; var alt = { semi: semi, mode: q.mode, low: q.low, high: hi, notes: q.mode === 'down' ? [hi, q.low] : [q.low, hi] };
    if (hi > 96) return; playQuestion(alt, $('slow').checked);
  }
  function readSettings() {
    var semis = [], modes = [];
    INTERVALS.forEach(function (iv) { if ($('iv' + iv.semi).checked) semis.push(iv.semi); });
    MODES.forEach(function (m) { if ($('mode-' + m).checked) modes.push(m); });
    if (semis.length < 2 || !modes.length) { $('setmsg').textContent = 'Pick at least two intervals and one direction.'; $('setmsg').className = 'status err'; return false; }
    $('setmsg').textContent = semis.length + ' intervals, ' + modes.map(function (m) { return MODE_LABEL[m]; }).join(' + ') + '.'; $('setmsg').className = 'status';
    settings = { semis: semis, modes: modes }; save(); return true;
  }
  function applySettingsToForm() {
    INTERVALS.forEach(function (iv) { $('iv' + iv.semi).checked = settings.semis.indexOf(iv.semi) >= 0; });
    MODES.forEach(function (m) { $('mode-' + m).checked = settings.modes.indexOf(m) >= 0; });
  }

  document.addEventListener('DOMContentLoaded', function () {
    var box = $('ivset');
    INTERVALS.forEach(function (iv) {
      var l = document.createElement('label'); l.className = 'chk';
      l.innerHTML = '<input type="checkbox" id="iv' + iv.semi + '"> ' + iv.name;
      box.appendChild(l);
    });
    applySettingsToForm(); readSettings(); renderScore();
    box.addEventListener('change', function () { if (readSettings() && q && !answered) renderAnswers(); });
    $('modes').addEventListener('change', readSettings);
    $('preset-easy').addEventListener('click', function () { settings = { semis: [4, 7, 12], modes: ['up'] }; applySettingsToForm(); readSettings(); });
    $('preset-all').addEventListener('click', function () { settings = { semis: INTERVALS.map(function (i) { return i.semi; }), modes: MODES.slice() }; applySettingsToForm(); readSettings(); });
    $('start').addEventListener('click', function () { if (readSettings()) { $('start').textContent = 'New question'; next(); } });
    $('replay').addEventListener('click', function () { if (q) playQuestion(q, $('slow').checked); });
    $('next').addEventListener('click', next);
    $('theirs').addEventListener('click', function () { if (q) playQuestion(q, $('slow').checked); });
    $('mine').addEventListener('click', function () { if (q) playAs(Number($('mine').dataset.semi)); });
    $('reset').addEventListener('click', function () { if (confirm('Reset your score and per-interval stats?')) { stats = emptyStats(); save(); renderScore(); } });
    document.addEventListener('keydown', function (e) {
      var tag = (e.target && e.target.tagName) || '';
      if (/INPUT|SELECT|TEXTAREA/.test(tag) || e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.key === 'r' || e.key === 'R') && q) playQuestion(q, $('slow').checked);
      if ((e.key === 'n' || e.key === 'N') && q && answered) next();
    });
  });
})(this);
