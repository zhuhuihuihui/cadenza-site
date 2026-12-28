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


  // ---------- strings: English default, translations keyed by <html lang> ----------
  var L10N = {
    de: { iv: ['Kleine Sekunde', 'Große Sekunde', 'Kleine Terz', 'Große Terz', 'Reine Quarte', 'Tritonus', 'Reine Quinte', 'Kleine Sexte', 'Große Sexte', 'Kleine Septime', 'Große Septime', 'Oktave'],
      mode: { up: 'aufwärts', down: 'abwärts', together: 'harmonisch (zusammen)' }, th: ['Intervall', 'Richtig', 'Trefferquote'],
      empty: 'Beantworte ein paar Fragen, um deine Trefferquote für jedes Intervall zu sehen.', prompt: 'Welches Intervall ist das? ({m})',
      ok: 'Richtig: {iv}, {a} bis {b}.', bad: 'Nicht ganz. Richtig war {iv}, {a} bis {b}.', play: '{iv} abspielen',
      pick: 'Wähle mindestens zwei Intervalle und eine Richtung.', set: '{n} Intervalle, {m}.', newq: 'Neue Frage', reset: 'Punktestand und Statistik pro Intervall zurücksetzen?' },
    es: { iv: ['Segunda menor', 'Segunda mayor', 'Tercera menor', 'Tercera mayor', 'Cuarta justa', 'Tritono', 'Quinta justa', 'Sexta menor', 'Sexta mayor', 'Séptima menor', 'Séptima mayor', 'Octava'],
      mode: { up: 'ascendente', down: 'descendente', together: 'armónico (a la vez)' }, th: ['Intervalo', 'Aciertos', 'Precisión'],
      empty: 'Responde unas preguntas para ver tu precisión en cada intervalo.', prompt: '¿Qué intervalo es? ({m})',
      ok: 'Correcto: {iv}, de {a} a {b}.', bad: 'Casi. Era {iv}, de {a} a {b}.', play: 'Tocar {iv}',
      pick: 'Elige al menos dos intervalos y una dirección.', set: '{n} intervalos, {m}.', newq: 'Nueva pregunta', reset: '¿Reiniciar tu puntuación y las estadísticas por intervalo?' },
    fr: { iv: ['Seconde mineure', 'Seconde majeure', 'Tierce mineure', 'Tierce majeure', 'Quarte juste', 'Triton', 'Quinte juste', 'Sixte mineure', 'Sixte majeure', 'Septième mineure', 'Septième majeure', 'Octave'],
      mode: { up: 'ascendant', down: 'descendant', together: 'harmonique (ensemble)' }, th: ['Intervalle', 'Justes', 'Précision'],
      empty: 'Répondez à quelques questions pour voir votre précision pour chaque intervalle.', prompt: 'Quel est cet intervalle ? ({m})',
      ok: 'Exact : {iv}, de {a} à {b}.', bad: 'Pas tout à fait. C’était {iv}, de {a} à {b}.', play: 'Jouer {iv}',
      pick: 'Choisissez au moins deux intervalles et une direction.', set: '{n} intervalles, {m}.', newq: 'Nouvelle question', reset: 'Réinitialiser votre score et les statistiques par intervalle ?' },
    ja: { iv: ['短2度', '長2度', '短3度', '長3度', '完全4度', '増4度（三全音）', '完全5度', '短6度', '長6度', '短7度', '長7度', 'オクターブ'],
      mode: { up: '上行', down: '下行', together: '和声音程（同時）' }, th: ['音程', '正解', '正答率'],
      empty: '何問か答えると、音程ごとの正答率が表示されます。', prompt: 'この音程は？（{m}）',
      ok: '正解：{iv}（{a} → {b}）', bad: '惜しい。正解は {iv}（{a} → {b}）', play: '{iv}を鳴らす',
      pick: '音程を2つ以上、方向を1つ以上選んでください。', set: '{n}種類の音程、{m}', newq: '次の問題', reset: 'スコアと音程ごとの記録をリセットしますか？' },
    ko: { iv: ['단2도', '장2도', '단3도', '장3도', '완전4도', '트라이톤', '완전5도', '단6도', '장6도', '단7도', '장7도', '옥타브'],
      mode: { up: '상행', down: '하행', together: '화성 음정(동시)' }, th: ['음정', '정답', '정답률'],
      empty: '몇 문제를 풀면 음정별 정답률이 표시됩니다.', prompt: '이 음정은 무엇일까요? ({m})',
      ok: '정답: {iv}, {a} → {b}', bad: '아쉬워요. 정답은 {iv}, {a} → {b}', play: '{iv} 재생',
      pick: '음정을 두 개 이상, 방향을 하나 이상 고르세요.', set: '음정 {n}개, {m}', newq: '새 문제', reset: '점수와 음정별 기록을 초기화할까요?' },
    'zh-Hans': { iv: ['小二度', '大二度', '小三度', '大三度', '纯四度', '三全音', '纯五度', '小六度', '大六度', '小七度', '大七度', '八度'],
      mode: { up: '上行', down: '下行', together: '和声音程（同时）' }, th: ['音程', '答对', '正确率'],
      empty: '答几道题后，这里会显示每个音程的正确率。', prompt: '这是什么音程？（{m}）',
      ok: '答对了：{iv}，{a} 到 {b}。', bad: '差一点。正确答案是{iv}，{a} 到 {b}。', play: '播放{iv}',
      pick: '请至少选择两个音程和一个方向。', set: '{n} 个音程，{m}。', newq: '下一题', reset: '要重置分数和各音程的统计吗？' },
    'zh-Hant': { iv: ['小二度', '大二度', '小三度', '大三度', '完全四度', '三全音', '完全五度', '小六度', '大六度', '小七度', '大七度', '八度'],
      mode: { up: '上行', down: '下行', together: '和聲音程（同時）' }, th: ['音程', '答對', '正確率'],
      empty: '答幾題後，這裡會顯示每個音程的正確率。', prompt: '這是什麼音程？（{m}）',
      ok: '答對了：{iv}，{a} 到 {b}。', bad: '差一點。正確答案是{iv}，{a} 到 {b}。', play: '播放{iv}',
      pick: '請至少選擇兩個音程和一個方向。', set: '{n} 個音程，{m}。', newq: '下一題', reset: '要重設分數和各音程的統計嗎？' }
  };
  var EN = { mode: { up: 'ascending', down: 'descending', together: 'harmonic (together)' }, th: ['Interval', 'Right', 'Accuracy'],
    empty: 'Answer a few questions to see your accuracy for each interval.', prompt: 'Which interval is this? ({m})',
    ok: 'Correct: {iv}, {a} to {b}.', bad: 'Not quite. The answer was {iv}, {a} to {b}.', play: 'Play {iv}',
    pick: 'Pick at least two intervals and one direction.', set: '{n} intervals, {m}.', newq: 'New question', reset: 'Reset your score and per-interval stats?' };
  var T = L10N[document.documentElement.lang] || EN;
  function fmt(s, o) { return s.replace(/\{(\w+)\}/g, function (_, k) { return o[k]; }); }
  function ivName(semi) { return T.iv ? T.iv[semi - 1] : byShort(semi).name; }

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

  var MODE_LABEL = T.mode;
  function renderScore() {
    $('score').textContent = stats.correct + ' / ' + stats.total + (stats.total ? ' (' + Math.round(100 * stats.correct / stats.total) + '%)' : '');
    $('streak').textContent = stats.streak; $('best').textContent = stats.best;
    var rows = INTERVALS.map(function (iv) {
      var p = stats.per[iv.semi]; if (!p || !p.n) return '';
      return '<tr><td>' + ivName(iv.semi) + '</td><td>' + p.c + ' / ' + p.n + '</td><td>' + Math.round(100 * p.c / p.n) + '%</td></tr>';
    }).join('');
    $('per').innerHTML = rows ? '<tr><th>' + T.th.join('</th><th>') + '</th></tr>' + rows : '<tr><td>' + T.empty + '</td></tr>';
  }
  function renderAnswers() {
    var box = $('answers'); box.innerHTML = '';
    INTERVALS.forEach(function (iv) {
      if (settings.semis.indexOf(iv.semi) < 0) return;
      var b = document.createElement('button'); b.type = 'button'; b.textContent = ivName(iv.semi); b.dataset.semi = iv.semi;
      b.addEventListener('click', function () { answer(iv.semi, b); });
      box.appendChild(b);
    });
  }
  function next() {
    q = makeQuestion(settings.semis, settings.modes, Math.random, q); answered = false;
    renderAnswers();
    $('prompt').textContent = fmt(T.prompt, { m: MODE_LABEL[q.mode] });
    $('feedback').textContent = ''; $('feedback').className = 'status';
    $('compare').hidden = true; $('next').hidden = true;
    playQuestion(q, $('slow').checked);
  }
  function answer(semi, btn) {
    if (!q || answered) return;
    answered = true;
    var ok = semi === q.semi;
    record(stats, q.semi, ok); save(); renderScore();
    var right = ivName(q.semi);
    var btns = $('answers').children;
    for (var i = 0; i < btns.length; i++) { var s = Number(btns[i].dataset.semi); if (s === q.semi) btns[i].className = 'right'; else if (btns[i] === btn) btns[i].className = 'wrong'; btns[i].disabled = true; }
    $('feedback').className = 'status ' + (ok ? 'good' : 'err');
    $('feedback').textContent = fmt(ok ? T.ok : T.bad, { iv: right, a: noteName(q.notes[0]), b: noteName(q.notes[1]) });
    if (!ok) { $('compare').hidden = false; $('mine').dataset.semi = semi; $('mine').textContent = fmt(T.play, { iv: ivName(semi) }); $('theirs').textContent = fmt(T.play, { iv: right }); }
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
    if (semis.length < 2 || !modes.length) { $('setmsg').textContent = T.pick; $('setmsg').className = 'status err'; return false; }
    $('setmsg').textContent = fmt(T.set, { n: semis.length, m: modes.map(function (m) { return MODE_LABEL[m]; }).join(' + ') }); $('setmsg').className = 'status';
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
      l.innerHTML = '<input type="checkbox" id="iv' + iv.semi + '"> ' + ivName(iv.semi);
      box.appendChild(l);
    });
    applySettingsToForm(); readSettings(); renderScore();
    box.addEventListener('change', function () { if (readSettings() && q && !answered) renderAnswers(); });
    $('modes').addEventListener('change', readSettings);
    $('preset-easy').addEventListener('click', function () { settings = { semis: [4, 7, 12], modes: ['up'] }; applySettingsToForm(); readSettings(); });
    $('preset-all').addEventListener('click', function () { settings = { semis: INTERVALS.map(function (i) { return i.semi; }), modes: MODES.slice() }; applySettingsToForm(); readSettings(); });
    $('start').addEventListener('click', function () { if (readSettings()) { $('start').textContent = T.newq; next(); } });
    $('replay').addEventListener('click', function () { if (q) playQuestion(q, $('slow').checked); });
    $('next').addEventListener('click', next);
    $('theirs').addEventListener('click', function () { if (q) playQuestion(q, $('slow').checked); });
    $('mine').addEventListener('click', function () { if (q) playAs(Number($('mine').dataset.semi)); });
    $('reset').addEventListener('click', function () { if (confirm(T.reset)) { stats = emptyStats(); save(); renderScore(); } });
    document.addEventListener('keydown', function (e) {
      var tag = (e.target && e.target.tagName) || '';
      if (/INPUT|SELECT|TEXTAREA/.test(tag) || e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.key === 'r' || e.key === 'R') && q) playQuestion(q, $('slow').checked);
      if ((e.key === 'n' || e.key === 'N') && q && answered) next();
    });
  });
})(this);
