/* ==========================================================================
   DEATH STRANDING 1 & 2 — ЕГЭ ENGINE (INTERACTIVE KIM, SCORING, CERTIFICATE)
   ========================================================================== */
(function () {
  'use strict';

  const QUESTIONS = window.DS_EGE_QUESTIONS;
  const SCALE = window.DS_EGE_SCALE;
  const MAX_PRIMARY = QUESTIONS.reduce((s, q) => s + q.maxPoints, 0); // 50
  const EXAM_DURATION_SEC = 45 * 60;
  const STORAGE_KEY = 'ds_ege_session_v1';
  const BEST_KEY = 'ds_ege_best_v1';

  // ---------------------- State ----------------------
  let state = {
    screen: 'landing', // 'landing' | 'exam' | 'results'
    mode: 'exam',      // 'exam' | 'practice'
    porterName: '',
    currentIndex: 0,
    answers: {},       // q.id -> answer payload
    flagged: {},       // q.id -> boolean
    checkedPractice: {}, // q.id -> boolean (in practice mode)
    remainingSec: EXAM_DURATION_SEC,
    startedAt: null,
    finishedElapsedSec: 0,
    soundEnabled: true,
    activeClozeSlot: 0,
    activeDiagramNode: 'A',
    reviewFilter: 'all'
  };

  let timerHandle = null;
  let audioCtx = null;

  // ---------------------- DOM Refs ----------------------
  const $ = (id) => document.getElementById(id);
  const elLanding = $('screen-landing');
  const elExam = $('screen-exam');
  const elResults = $('screen-results');
  const elHudMeta = $('hud-exam-meta');
  const elHudMode = $('hud-mode-badge');
  const elHudTimer = $('hud-timer');
  const elTimerDisp = $('timer-display');
  const elHudProg = $('hud-progress');
  const elNavDrawerBtn = $('btn-nav-drawer');
  const elSidebar = $('kim-sidebar');
  const elBackdrop = $('drawer-backdrop');
  const elOdradek = $('odradek-hud');
  const elQContainer = $('question-container');
  const elFeedback = $('practice-feedback');

  // ---------------------- Sound FX (Odradek WebAudio) ----------------------
  function playTone(type) {
    if (!state.soundEnabled) return;
    try {
      if (!audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        audioCtx = new AC();
      }
      if (audioCtx.state === 'suspended') audioCtx.resume();

      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);

      if (type === 'click') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(640, now);
        osc.frequency.exponentialRampToValueAtTime(920, now + 0.045);
        gain.gain.setValueAtTime(0.035, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
        osc.start(now);
        osc.stop(now + 0.06);
      } else if (type === 'scan') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.setValueAtTime(780, now + 0.05);
        osc.frequency.setValueAtTime(1040, now + 0.1);
        gain.gain.setValueAtTime(0.045, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        osc.start(now);
        osc.stop(now + 0.19);
      } else if (type === 'error') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.linearRampToValueAtTime(150, now + 0.16);
        gain.gain.setValueAtTime(0.04, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        osc.start(now);
        osc.stop(now + 0.19);
      }
    } catch (_) { /* ignore audio restrictions */ }
  }

  function pulseOdradek(mood) {
    elOdradek.classList.remove('spin', 'alert', 'danger');
    void elOdradek.offsetWidth;
    elOdradek.classList.add('spin');
    if (mood === 'alert') elOdradek.classList.add('alert');
    if (mood === 'danger') elOdradek.classList.add('danger');
    setTimeout(() => elOdradek.classList.remove('spin'), 700);
  }

  // ---------------------- Background Chiral Strand Canvas ----------------------
  function initChiralCanvas() {
    const canvas = $('chiral-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let w = 0, h = 0;
    const strands = [];
    const drops = [];

    function resize() {
      w = canvas.width = window.innerWidth;
      h = canvas.height = window.innerHeight;
    }
    resize();
    window.addEventListener('resize', resize);

    for (let i = 0; i < 16; i++) {
      strands.push({
        x: Math.random(),
        len: 0.25 + Math.random() * 0.55,
        speed: 0.0004 + Math.random() * 0.0009,
        phase: Math.random() * Math.PI * 2,
        gold: i % 4 === 0
      });
    }
    for (let i = 0; i < 32; i++) {
      drops.push({
        x: Math.random(),
        y: Math.random(),
        vy: 0.0012 + Math.random() * 0.0022,
        r: 1 + Math.random() * 1.4
      });
    }

    let t = 0;
    function frame() {
      t += 0.015;
      ctx.clearRect(0, 0, w, h);

      // Subtle floating inverted strands from top
      for (const s of strands) {
        const px = s.x * w + Math.sin(t + s.phase) * 8;
        const grad = ctx.createLinearGradient(px, 0, px, h * s.len);
        if (s.gold) {
          grad.addColorStop(0, 'rgba(245, 166, 35, 0.24)');
          grad.addColorStop(1, 'rgba(245, 166, 35, 0)');
        } else {
          grad.addColorStop(0, 'rgba(0, 212, 255, 0.16)');
          grad.addColorStop(1, 'rgba(0, 212, 255, 0)');
        }
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(px, 0);
        ctx.lineTo(px + Math.sin(t * 0.7 + s.phase) * 5, h * s.len);
        ctx.stroke();
      }

      // Chiral particles drifting gently upward
      for (const d of drops) {
        d.y -= d.vy * 0.55;
        if (d.y < -0.02) {
          d.y = 1.02;
          d.x = Math.random();
        }
        ctx.fillStyle = 'rgba(245, 166, 35, 0.25)';
        ctx.beginPath();
        ctx.arc(d.x * w, d.y * h, d.r, 0, Math.PI * 2);
        ctx.fill();
      }

      requestAnimationFrame(frame);
    }
    frame();
  }

  // ---------------------- Persistence ----------------------
  function saveSession() {
    if (state.screen !== 'exam') return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        mode: state.mode,
        porterName: state.porterName,
        currentIndex: state.currentIndex,
        answers: state.answers,
        flagged: state.flagged,
        checkedPractice: state.checkedPractice,
        remainingSec: state.remainingSec,
        startedAt: state.startedAt
      }));
    } catch (_) { /* ignore */ }
  }

  function clearSession() {
    try { localStorage.removeItem(STORAGE_KEY); } catch (_) { /* ignore */ }
  }

  function loadSavedMeta() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        if (saved && saved.answers) {
          const cnt = Object.keys(saved.answers).filter((id) => isAnswered(getQ(+id), saved.answers[id])).length;
          $('resume-info').textContent = `${saved.mode === 'exam' ? 'Режим ЕГЭ' : 'Тренировка'} · отвечено ${cnt} из ${QUESTIONS.length}`;
          $('resume-banner').hidden = false;
        }
      }
      const bestRaw = localStorage.getItem(BEST_KEY);
      if (bestRaw) {
        const best = JSON.parse(bestRaw);
        const bar = $('best-score-bar');
        bar.textContent = `★ Лучший результат на этом устройстве: ${best.testScore}/100 ЕГЭ (${best.primary}/${MAX_PRIMARY} перв.) — «${best.rank}»`;
        bar.hidden = false;
      }
    } catch (_) { /* ignore */ }
  }

  // ---------------------- Utilities ----------------------
  function getQ(id) {
    return QUESTIONS.find((q) => q.id === id);
  }

  function normText(s) {
    return String(s || '')
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[^a-zа-я0-9\-\s/]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function isAnswered(q, ans) {
    if (!q || ans === undefined || ans === null) return false;
    switch (q.type) {
      case 'single':
        return typeof ans === 'number';
      case 'multi':
        return Array.isArray(ans) && ans.length > 0;
      case 'text':
        return String(ans).trim().length > 0;
      case 'match':
        return typeof ans === 'object' && Object.keys(ans).length > 0;
      case 'order':
        return Array.isArray(ans) && ans.length === q.items.length;
      case 'dossier':
        return Array.isArray(ans) && ans.length > 0;
      case 'cloze':
        return Array.isArray(ans) && ans.some((v) => v !== null && v !== '');
      case 'diagram':
        return typeof ans === 'object' && Object.values(ans).some((v) => v !== '' && v !== null && v !== undefined);
      case 'classify':
        return typeof ans === 'object' && Object.keys(ans).length > 0;
      case 'criteria':
        return typeof ans === 'object' && Object.keys(ans).length > 0;
      default:
        return false;
    }
  }

  // ---------------------- Scoring Engine (Authentic ФИПИ Rules) ----------------------
  function gradeQuestion(q, ans) {
    const max = q.maxPoints;
    if (!isAnswered(q, ans)) return { pts: 0, max, userText: 'Нет ответа', canonicalText: formatCanonical(q) };

    let pts = 0;

    if (q.type === 'single') {
      pts = ans === q.correct ? max : 0;
    } else if (q.type === 'multi') {
      const userSet = new Set(ans);
      const corrSet = new Set(q.correct);
      let errs = 0;
      for (const x of corrSet) if (!userSet.has(x)) errs++;
      for (const x of userSet) if (!corrSet.has(x)) errs++;
      if (errs === 0) pts = max;
      else if (errs === 1) pts = Math.max(0, max - 1);
      else pts = 0;
    } else if (q.type === 'text') {
      const n = normText(ans);
      const compact = n.replace(/\s+/g, '');
      const exact = q.accepted.some((a) => normText(a) === n || normText(a).replace(/\s+/g, '') === compact);
      if (exact) {
        pts = max;
      } else if (q.partialAccepted && q.partialAccepted.some((p) => n.includes(normText(p)))) {
        pts = 1;
      } else {
        pts = 0;
      }
    } else if (q.type === 'match') {
      const keys = q.left.map((x) => x.key);
      let hits = 0;
      for (const k of keys) {
        if (Number(ans[k]) === Number(q.correct[k])) hits++;
      }
      const total = keys.length;
      if (hits === total) pts = max;
      else if (hits === total - 1) pts = 2;
      else if (hits >= Math.ceil(total / 2)) pts = 1;
      else pts = 0;
    } else if (q.type === 'order') {
      let hits = 0;
      for (let i = 0; i < q.correctOrder.length; i++) {
        if (ans[i] === q.correctOrder[i]) hits++;
      }
      if (hits === q.correctOrder.length) pts = max;
      else if (hits >= 4) pts = 2;
      else if (hits >= 2) pts = 1;
      else pts = 0;
    } else if (q.type === 'dossier') {
      const corr = new Set(q.sentences.filter((s) => s.isError).map((s) => s.idx));
      const user = new Set(ans);
      let errs = 0;
      for (const x of corr) if (!user.has(x)) errs++;
      for (const x of user) if (!corr.has(x)) errs++;
      if (errs === 0) pts = max;
      else if (errs === 1) pts = 2;
      else if (errs === 2) pts = 1;
      else pts = 0;
    } else if (q.type === 'cloze') {
      let hits = 0;
      for (let i = 0; i < q.correct.length; i++) {
        if (ans[i] === q.correct[i]) hits++;
      }
      if (hits === q.correct.length) pts = max;
      else if (hits === q.correct.length - 1) pts = 2;
      else if (hits === q.correct.length - 2) pts = 1;
      else pts = 0;
    } else if (q.type === 'diagram') {
      const keys = Object.keys(q.correct);
      let hits = 0;
      for (const k of keys) {
        if (ans[k] !== '' && ans[k] !== undefined && Number(ans[k]) === Number(q.correct[k])) hits++;
      }
      if (hits === keys.length) pts = max;
      else if (hits === keys.length - 1) pts = 2;
      else if (hits === keys.length - 2) pts = 1;
      else pts = 0;
    } else if (q.type === 'classify') {
      let hits = 0;
      for (const row of q.rows) {
        if (ans[row.id] === row.correct) hits++;
      }
      if (hits === q.rows.length) pts = max;
      else if (hits === q.rows.length - 1) pts = 2;
      else if (hits === q.rows.length - 2) pts = 1;
      else pts = 0;
    } else if (q.type === 'criteria') {
      let hits = 0;
      q.criteria.forEach((c, idx) => {
        if (ans[idx] === c.correct) hits++;
      });
      pts = hits;
    }

    return {
      pts,
      max,
      userText: formatUserAnswer(q, ans),
      canonicalText: formatCanonical(q)
    };
  }

  function formatUserAnswer(q, ans) {
    if (!isAnswered(q, ans)) return 'Нет ответа';
    switch (q.type) {
      case 'single':
        return `Вариант ${ans + 1}: ${q.options[ans].slice(0, 75)}${q.options[ans].length > 75 ? '…' : ''}`;
      case 'multi':
        return `Выбраны №: ${[...ans].sort((a, b) => a - b).map((x) => x + 1).join(', ')}`;
      case 'text':
        return String(ans).trim();
      case 'match':
        return q.left.map((l) => `${l.key}→${ans[l.key] || '—'}`).join(' · ');
      case 'order':
        return ans.map((id, i) => `${i + 1}) ${shortOrderLabel(q, id)}`).join(' → ');
      case 'dossier':
        return `Помечены ошибки: № ${[...ans].sort((a, b) => a - b).join(', ')}`;
      case 'cloze':
        return ans.map((v, i) => `[${i + 1}] ${v || '—'}`).join(' · ');
      case 'diagram':
        return q.nodes.map((n) => `${n.id}→${ans[n.id] !== '' && ans[n.id] !== undefined ? Number(ans[n.id]) + 1 : '—'}`).join(' · ');
      case 'classify': {
        const map = { ds1: 'DS1', ds2: 'DS2', both: 'Обе' };
        return q.rows.map((r, i) => `${i + 1}:${map[ans[r.id]] || '—'}`).join(' · ');
      }
      case 'criteria':
        return q.criteria.map((c, i) => `${c.code}:${ans[i] !== undefined ? ans[i] + 1 : '—'}`).join(' · ');
      default:
        return '';
    }
  }

  function shortOrderLabel(q, id) {
    const map = {
      manhattan: 'Манхэттен',
      cliff: 'Клифф/Сэм',
      lucy: 'Люси/Нил',
      middle: 'Срединный узел',
      plate: 'Врата плит',
      apas: 'APAS 4000'
    };
    return map[id] || id;
  }

  function formatCanonical(q) {
    switch (q.type) {
      case 'single':
        return `Вариант ${q.correct + 1}: ${q.options[q.correct].slice(0, 80)}${q.options[q.correct].length > 80 ? '…' : ''}`;
      case 'multi':
        return `Верные №: ${q.correct.map((x) => x + 1).join(', ')}`;
      case 'text':
        return q.canonicalDisplay;
      case 'match':
        return q.left.map((l) => `${l.key}→${q.correct[l.key]}`).join(' · ');
      case 'order':
        return q.correctOrder.map((id, i) => `${i + 1}) ${shortOrderLabel(q, id)}`).join(' → ');
      case 'dossier':
        return `Ошибки в строках: № ${q.sentences.filter((s) => s.isError).map((s) => s.idx).join(', ')}`;
      case 'cloze':
        return q.correct.map((v, i) => `[${i + 1}] ${v}`).join(' · ');
      case 'diagram':
        return q.nodes.map((n) => `${n.id}→${q.correct[n.id] + 1}`).join(' · ');
      case 'classify': {
        const map = { ds1: 'DS1', ds2: 'DS2', both: 'Обе' };
        return q.rows.map((r, i) => `${i + 1}:${map[r.correct]}`).join(' · ');
      }
      case 'criteria':
        return q.criteria.map((c) => `${c.code}:${c.correct + 1}`).join(' · ');
      default:
        return '';
    }
  }

  function getRank(testScore) {
    if (testScore >= 95) {
      return {
        title: 'ЛЕГЕНДА ЛЕГЕНД ЛЕГЕНД (LoLoL)',
        desc: 'Абсолютный хиральный синхронизм. Вы знаете лор обеих частей лучше самого Хартмэна и Дайхардмэна вместе взятых. APAS 4000 бессильна перед вами.',
        stamp: 'ВЫСШИЙ БАЛЛ · 5+ ★'
      };
    }
    if (testScore >= 80) {
      return {
        title: 'ВЕТЕРАН DRAWBRIDGE / STAR PORTER',
        desc: 'Высокобалльный результат ЕГЭ! Вы уверенно ориентируетесь в физике Q-pid, сюжетных поворотах Мексики и Австралии и почти не попались в ловушки.',
        stamp: 'ВЫСОКИЙ УРОВЕНЬ'
      };
    }
    if (testScore >= 60) {
      return {
        title: 'СЕРТИФИЦИРОВАННЫЙ КУРЬЕР BRIDGES',
        desc: 'Крепкое знание вселенной Death Stranding 1 & 2. Пара мелких хиральных помех в Части 2, но хиральная сеть стабильна.',
        stamp: 'ЭКЗАМЕН СДАН'
      };
    }
    if (testScore >= 36) {
      return {
        title: 'СТАЖЁР ПОРОВОЙ СЕТИ (ПОРОГ ПРОЙДЕН)',
        desc: 'Минимальный порог ЕГЭ (36 баллов) преодолен! Самое время изучить подробный разбор ошибок ниже и перепройти вариант на 85+.',
        stamp: 'ПОРОГ ПРОЙДЕН'
      };
    }
    return {
      title: 'ВЫПЛЕСК ПУСТОТЫ (НЕЗАЧЁТ)',
      desc: 'Ниже минимального порога 36 баллов — похоже, Твари утащили ваши конспекты в смолу. Изучите разбор бланка и совершите репатриацию!',
      stamp: 'ПОРОГ НЕ ПРОЙДЕН'
    };
  }

  // ---------------------- Screen Switching ----------------------
  function showScreen(name) {
    state.screen = name;
    elLanding.hidden = name !== 'landing';
    elExam.hidden = name !== 'exam';
    elResults.hidden = name !== 'results';

    const inExam = name === 'exam';
    elHudMeta.hidden = !inExam;
    elNavDrawerBtn.hidden = !inExam;

    if (!inExam) {
      stopTimer();
      closeDrawer();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ---------------------- Timer ----------------------
  function startTimer() {
    stopTimer();
    if (state.mode !== 'exam') {
      elHudTimer.hidden = true;
      return;
    }
    elHudTimer.hidden = false;
    updateTimerUI();
    timerHandle = setInterval(() => {
      state.remainingSec--;
      updateTimerUI();
      if (state.remainingSec % 10 === 0) saveSession();
      if (state.remainingSec <= 0) {
        stopTimer();
        finishExam(true);
      }
    }, 1000);
  }

  function stopTimer() {
    if (timerHandle) {
      clearInterval(timerHandle);
      timerHandle = null;
    }
  }

  function updateTimerUI() {
    elTimerDisp.textContent = formatTime(state.remainingSec);
    elHudTimer.classList.toggle('urgent', state.remainingSec <= 300);
  }

  // ---------------------- Start / Resume ----------------------
  function startNew(mode) {
    state.mode = mode;
    state.porterName = $('porter-name').value.trim();
    state.currentIndex = 0;
    state.answers = {};
    state.flagged = {};
    state.checkedPractice = {};
    state.remainingSec = EXAM_DURATION_SEC;
    state.startedAt = Date.now();
    state.activeClozeSlot = 0;
    state.activeDiagramNode = 'A';

    // Initialize default shuffled order for chronology Q4 so moving any item updates cleanly
    const qOrder = QUESTIONS.find((q) => q.type === 'order');
    if (qOrder) {
      // Do NOT mark answered until user touches it? Actually let's store initial order only once they interact,
      // OR display initial items and save when interacted! That way "answered count" reflects real user effort.
    }

    elHudMode.textContent = mode === 'exam' ? 'РЕЖИМ ЕГЭ' : 'ТРЕНИРОВКА';
    playTone('scan');
    pulseOdradek();
    showScreen('exam');
    buildSidebarGrid();
    renderCurrentQuestion();
    startTimer();
    saveSession();
  }

  function resumeSaved() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (!saved) return;
      state.mode = saved.mode || 'exam';
      state.porterName = saved.porterName || '';
      state.currentIndex = Math.min(QUESTIONS.length - 1, Math.max(0, saved.currentIndex || 0));
      state.answers = saved.answers || {};
      state.flagged = saved.flagged || {};
      state.checkedPractice = saved.checkedPractice || {};
      state.remainingSec = typeof saved.remainingSec === 'number' ? saved.remainingSec : EXAM_DURATION_SEC;
      state.startedAt = saved.startedAt || Date.now();

      elHudMode.textContent = state.mode === 'exam' ? 'РЕЖИМ ЕГЭ' : 'ТРЕНИРОВКА';
      playTone('scan');
      showScreen('exam');
      buildSidebarGrid();
      renderCurrentQuestion();
      startTimer();
    } catch (_) {
      clearSession();
    }
  }

  // ---------------------- Sidebar KIM Navigation ----------------------
  function buildSidebarGrid() {
    const g1 = $('q-grid-part1');
    const g2 = $('q-grid-part2');
    g1.innerHTML = '';
    g2.innerHTML = '';

    QUESTIONS.forEach((q, idx) => {
      const btn = document.createElement('button');
      btn.className = 'q-num-btn';
      btn.textContent = q.id;
      btn.dataset.idx = idx;
      btn.addEventListener('click', () => {
        state.currentIndex = idx;
        state.activeClozeSlot = 0;
        state.activeDiagramNode = 'A';
        playTone('click');
        renderCurrentQuestion();
        closeDrawer();
        saveSession();
      });
      (q.part === 1 ? g1 : g2).appendChild(btn);
    });
    refreshSidebarState();
  }

  function refreshSidebarState() {
    let answeredCount = 0;
    document.querySelectorAll('.q-num-btn').forEach((btn) => {
      const idx = Number(btn.dataset.idx);
      const q = QUESTIONS[idx];
      const ans = state.answers[q.id];
      const done = isAnswered(q, ans);
      if (done) answeredCount++;

      btn.classList.toggle('current', idx === state.currentIndex);
      btn.classList.toggle('answered', done);
      btn.classList.toggle('flagged', Boolean(state.flagged[q.id]));

      btn.classList.remove('checked-full', 'checked-partial', 'checked-zero');
      if (state.mode === 'practice' && state.checkedPractice[q.id]) {
        const res = gradeQuestion(q, ans);
        if (res.pts === res.max) btn.classList.add('checked-full');
        else if (res.pts > 0) btn.classList.add('checked-partial');
        else btn.classList.add('checked-zero');
      }
    });

    elHudProg.textContent = `${answeredCount} / ${QUESTIONS.length}`;
    const pct = Math.round((answeredCount / QUESTIONS.length) * 100);
    $('sidebar-pct').textContent = `${pct}%`;
    $('sidebar-bar-fill').style.width = `${pct}%`;
  }

  function openDrawer() {
    elSidebar.classList.add('open');
    elBackdrop.hidden = false;
  }
  function closeDrawer() {
    elSidebar.classList.remove('open');
    elBackdrop.hidden = true;
  }

  // ---------------------- Render Question ----------------------
  function renderCurrentQuestion() {
    const q = QUESTIONS[state.currentIndex];
    elQContainer.innerHTML = '';

    // Header meta
    const gameClass = q.game === 'DS1' ? 'badge-game-ds1' : q.game === 'DS2' ? 'badge-game-ds2' : 'badge-game-both';
    const metaHtml = `
      <div class="q-meta-bar">
        <div class="q-badges">
          <span class="badge badge-num">ЗАДАНИЕ ${q.id} / ${QUESTIONS.length}</span>
          ${q.part === 2 ? '<span class="badge badge-part2">ЧАСТЬ 2</span>' : ''}
          <span class="badge ${gameClass}">${q.game}</span>
          <span class="badge badge-type">${q.typeLabel}</span>
        </div>
        <span class="badge-pts">Макс. ${q.maxPoints} ${pluralBal(q.maxPoints)}</span>
      </div>
      <h2 class="q-title">${q.title}</h2>
      <div class="q-prompt">${q.prompt}</div>
      ${q.hint ? `<div class="q-hint">💡 ${q.hint}</div>` : ''}
    `;
    elQContainer.insertAdjacentHTML('beforeend', metaHtml);

    // Optional Images Gallery
    if (q.images && q.images.length) {
      const gal = document.createElement('div');
      gal.className = `q-gallery cols-${q.images.length === 1 ? 1 : 2}`;
      q.images.forEach((im) => {
        const fig = document.createElement('figure');
        fig.className = 'media-figure';
        fig.innerHTML = `
          <img src="${im.src}" alt="${im.caption}" loading="lazy" />
          <span class="media-badge">${im.badge}</span>
          <span class="media-zoom-tip">🔍 Увеличить</span>
          <figcaption>${im.caption}</figcaption>
        `;
        fig.addEventListener('click', () => openLightbox(im.src, im.caption));
        gal.appendChild(fig);
      });
      elQContainer.appendChild(gal);
    }

    // Body by interactive type
    const bodyWrap = document.createElement('div');
    bodyWrap.className = 'q-interactive-body';
    elQContainer.appendChild(bodyWrap);

    if (q.type === 'single') renderSingle(q, bodyWrap);
    else if (q.type === 'multi') renderMulti(q, bodyWrap);
    else if (q.type === 'text') renderText(q, bodyWrap);
    else if (q.type === 'match') renderMatch(q, bodyWrap);
    else if (q.type === 'order') renderOrder(q, bodyWrap);
    else if (q.type === 'dossier') renderDossier(q, bodyWrap);
    else if (q.type === 'cloze') renderCloze(q, bodyWrap);
    else if (q.type === 'diagram') renderDiagram(q, bodyWrap);
    else if (q.type === 'classify') renderClassify(q, bodyWrap);
    else if (q.type === 'criteria') renderCriteria(q, bodyWrap);

    // Practice feedback state
    const btnCheck = $('btn-check-one');
    btnCheck.hidden = state.mode !== 'practice';
    if (state.mode === 'practice' && state.checkedPractice[q.id]) {
      renderPracticeFeedback(q);
    } else {
      elFeedback.hidden = true;
    }

    // Nav buttons
    $('btn-prev').disabled = state.currentIndex === 0;
    const btnNext = $('btn-next');
    if (state.currentIndex === QUESTIONS.length - 1) {
      btnNext.textContent = 'Сдать бланк ✓';
    } else {
      btnNext.textContent = 'Следующее →';
    }

    const btnFlag = $('btn-flag');
    btnFlag.classList.toggle('flagged', Boolean(state.flagged[q.id]));

    refreshSidebarState();
  }

  function pluralBal(n) {
    if (n === 1) return 'балл';
    if (n >= 2 && n <= 4) return 'балла';
    return 'баллов';
  }

  // --- 1. Single Choice ---
  function renderSingle(q, root) {
    const list = document.createElement('div');
    list.className = 'options-list';
    const cur = state.answers[q.id];

    q.options.forEach((opt, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'option-btn' + (cur === i ? ' selected' : '');
      btn.innerHTML = `
        <span class="opt-marker radio">${i + 1}</span>
        <span>${opt}</span>
      `;
      btn.addEventListener('click', () => {
        state.answers[q.id] = i;
        playTone('click');
        renderCurrentQuestion();
        saveSession();
      });
      list.appendChild(btn);
    });
    root.appendChild(list);
  }

  // --- 2. Multi Choice ---
  function renderMulti(q, root) {
    const cur = Array.isArray(state.answers[q.id]) ? state.answers[q.id] : [];
    if (q.exactCount) {
      const counter = document.createElement('div');
      counter.className = 'match-col-title';
      counter.textContent = `ВЫБРАНО УТВЕРЖДЕНИЙ: ${cur.length} / ${q.exactCount}`;
      root.appendChild(counter);
    }

    const list = document.createElement('div');
    list.className = 'options-list';
    q.options.forEach((opt, i) => {
      const isSel = cur.includes(i);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'option-btn' + (isSel ? ' selected' : '');
      btn.innerHTML = `
        <span class="opt-marker">${isSel ? '✓' : i + 1}</span>
        <span>${opt}</span>
      `;
      btn.addEventListener('click', () => {
        const next = new Set(cur);
        if (next.has(i)) next.delete(i);
        else next.add(i);
        state.answers[q.id] = Array.from(next).sort((a, b) => a - b);
        playTone('click');
        renderCurrentQuestion();
        saveSession();
      });
      list.appendChild(btn);
    });
    root.appendChild(list);
  }

  // --- 3. Short Text / Numeric Blank ---
  function renderText(q, root) {
    const val = state.answers[q.id] || '';
    const wrap = document.createElement('div');
    wrap.className = 'ege-input-wrap';

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'ege-text-input';
    input.placeholder = q.placeholder || 'Введите ответ...';
    input.value = val;
    input.autocomplete = 'off';

    const cellsTitle = document.createElement('div');
    cellsTitle.className = 'match-col-title';
    cellsTitle.textContent = 'ПРЕДПРОСМОТР БЛАНКА ОТВЕТОВ №1:';

    const cells = document.createElement('div');
    cells.className = 'blank-cells-preview';

    function drawCells(txt) {
      cells.innerHTML = '';
      const chars = txt.toUpperCase().slice(0, 17).split('');
      const total = Math.max(12, chars.length);
      for (let i = 0; i < total; i++) {
        const c = document.createElement('span');
        c.className = 'blank-cell' + (chars[i] ? ' filled' : '');
        c.textContent = chars[i] === ' ' ? '␣' : (chars[i] || '');
        cells.appendChild(c);
      }
    }
    drawCells(val);

    input.addEventListener('input', () => {
      state.answers[q.id] = input.value;
      drawCells(input.value);
      refreshSidebarState();
      saveSession();
    });

    wrap.appendChild(input);
    wrap.appendChild(cellsTitle);
    wrap.appendChild(cells);
    root.appendChild(wrap);
  }

  // --- 4. Matching (Pairs & Q-pid) ---
  function renderMatch(q, root) {
    const cur = (state.answers[q.id] && typeof state.answers[q.id] === 'object') ? { ...state.answers[q.id] } : {};
    const layout = document.createElement('div');
    layout.className = 'match-layout';

    const leftCol = document.createElement('div');
    leftCol.innerHTML = `<div class="match-col-title">${q.isQpid ? 'ЖЕТОНЫ Q-PID (А–Г)' : 'ПОЗИЦИИ (А–' + q.left[q.left.length - 1].key + ')'}</div>`;
    const leftList = document.createElement('div');
    leftList.className = 'match-left-list';

    q.left.forEach((item) => {
      const card = document.createElement('div');
      card.className = 'match-item-card' + (cur[item.key] ? ' assigned' : '');

      const top = document.createElement('div');
      top.className = 'match-item-top';
      top.innerHTML = `
        <span class="match-letter">${item.key}</span>
        <div class="${q.isQpid ? 'qpid-formula' : ''}">${item.label}</div>
      `;

      const drow = document.createElement('div');
      drow.className = 'match-digit-row';
      const lbl = document.createElement('span');
      lbl.className = 'match-digit-lbl';
      lbl.textContent = 'Ответ:';
      drow.appendChild(lbl);

      q.right.forEach((r) => {
        const dbtn = document.createElement('button');
        dbtn.type = 'button';
        dbtn.className = 'digit-btn' + (cur[item.key] === r.num ? ' active' : '');
        dbtn.textContent = r.num;
        dbtn.addEventListener('click', () => {
          if (cur[item.key] === r.num) {
            delete cur[item.key];
          } else {
            cur[item.key] = r.num;
          }
          state.answers[q.id] = cur;
          playTone('click');
          renderCurrentQuestion();
          saveSession();
        });
        drow.appendChild(dbtn);
      });

      card.appendChild(top);
      card.appendChild(drow);
      leftList.appendChild(card);
    });
    leftCol.appendChild(leftList);

    const rightCol = document.createElement('div');
    rightCol.innerHTML = `<div class="match-col-title">ВАРИАНТЫ СООТВЕТСТВИЯ (1–${q.right.length})</div>`;
    const rightList = document.createElement('div');
    rightList.className = 'match-right-list';

    const usedNums = new Set(Object.values(cur));
    q.right.forEach((r) => {
      const rcard = document.createElement('div');
      rcard.className = 'match-right-card' + (usedNums.has(r.num) ? ' used' : '');
      rcard.innerHTML = `
        <span class="match-num-pill">${r.num}</span>
        <span>${r.text}</span>
      `;
      rightList.appendChild(rcard);
    });
    rightCol.appendChild(rightList);

    layout.appendChild(leftCol);
    layout.appendChild(rightCol);
    root.appendChild(layout);
  }

  // --- 5. Chronology Order (Drag & Drop + Buttons) ---
  function renderOrder(q, root) {
    const orderIds = Array.isArray(state.answers[q.id])
      ? [...state.answers[q.id]]
      : q.items.map((x) => x.id);

    const list = document.createElement('div');
    list.className = 'order-list';
    let dragSrcIdx = null;

    function commitOrder(newIds) {
      state.answers[q.id] = newIds;
      playTone('click');
      renderCurrentQuestion();
      saveSession();
    }

    orderIds.forEach((id, idx) => {
      const item = q.items.find((x) => x.id === id);
      const card = document.createElement('div');
      card.className = 'order-card';
      card.draggable = true;
      card.innerHTML = `
        <span class="order-pos">${idx + 1}</span>
        <span class="order-handle" title="Перетащите">⋮⋮</span>
        <span class="order-text">${item.text}</span>
        <div class="order-arrows">
          <button type="button" class="arrow-btn" data-dir="-1" ${idx === 0 ? 'disabled' : ''} title="Выше">▲</button>
          <button type="button" class="arrow-btn" data-dir="1" ${idx === orderIds.length - 1 ? 'disabled' : ''} title="Ниже">▼</button>
        </div>
      `;

      card.querySelectorAll('.arrow-btn').forEach((ab) => {
        ab.addEventListener('click', (e) => {
          e.stopPropagation();
          const dir = Number(ab.dataset.dir);
          const swap = idx + dir;
          if (swap < 0 || swap >= orderIds.length) return;
          const copy = [...orderIds];
          [copy[idx], copy[swap]] = [copy[swap], copy[idx]];
          commitOrder(copy);
        });
      });

      card.addEventListener('dragstart', (e) => {
        dragSrcIdx = idx;
        card.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
      });
      card.addEventListener('dragend', () => {
        card.classList.remove('dragging');
        list.querySelectorAll('.order-card').forEach((c) => c.classList.remove('drag-over'));
      });
      card.addEventListener('dragover', (e) => {
        e.preventDefault();
        card.classList.add('drag-over');
      });
      card.addEventListener('dragleave', () => card.classList.remove('drag-over'));
      card.addEventListener('drop', (e) => {
        e.preventDefault();
        card.classList.remove('drag-over');
        if (dragSrcIdx === null || dragSrcIdx === idx) return;
        const copy = [...orderIds];
        const [moved] = copy.splice(dragSrcIdx, 1);
        copy.splice(idx, 0, moved);
        commitOrder(copy);
      });

      list.appendChild(card);
    });

    const confirmBtnWrap = document.createElement('div');
    confirmBtnWrap.style.marginTop = '12px';
    if (!Array.isArray(state.answers[q.id])) {
      const hintBtn = document.createElement('button');
      hintBtn.type = 'button';
      hintBtn.className = 'btn btn-ghost btn-sm';
      hintBtn.textContent = '✓ Подтвердить текущий порядок';
      hintBtn.addEventListener('click', () => commitOrder(orderIds));
      confirmBtnWrap.appendChild(hintBtn);
    }

    root.appendChild(list);
    root.appendChild(confirmBtnWrap);
  }

  // --- 6. Dossier Error Detector (Odradek Lie Scanner) ---
  function renderDossier(q, root) {
    const flagged = Array.isArray(state.answers[q.id]) ? state.answers[q.id] : [];
    const shell = document.createElement('div');
    shell.className = 'dossier-shell';

    shell.innerHTML = `
      <div class="dossier-head">
        <span>${q.docId}</span>
        <span>ПОМЕЧЕНО ИСКАЖЕНИЙ: ${flagged.length} / 3</span>
      </div>
    `;

    const wrap = document.createElement('div');
    wrap.className = 'dossier-sentences';

    q.sentences.forEach((s) => {
      const isFlagged = flagged.includes(s.idx);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dossier-line' + (isFlagged ? ' flagged-err' : '');
      btn.innerHTML = `
        <span class="dossier-idx">[0${s.idx}]</span>
        <span>${s.text}</span>
        <span class="dossier-tag">${isFlagged ? 'ОШИБКА APAS' : 'ВЕРНО'}</span>
      `;
      btn.addEventListener('click', () => {
        const next = new Set(flagged);
        if (next.has(s.idx)) next.delete(s.idx);
        else next.add(s.idx);
        state.answers[q.id] = Array.from(next).sort((a, b) => a - b);
        playTone('click');
        pulseOdradek(next.has(s.idx) ? 'alert' : undefined);
        renderCurrentQuestion();
        saveSession();
      });
      wrap.appendChild(btn);
    });

    shell.appendChild(wrap);
    root.appendChild(shell);
  }

  // --- 7. Cloze Passage with Term Bank ---
  function renderCloze(q, root) {
    const blankCount = q.correct.length;
    const cur = Array.isArray(state.answers[q.id]) ? [...state.answers[q.id]] : Array(blankCount).fill(null);

    const passage = document.createElement('div');
    passage.className = 'cloze-passage';

    q.segments.forEach((seg) => {
      if (typeof seg === 'string') {
        passage.appendChild(document.createTextNode(seg));
      } else {
        const idx = seg.blank;
        const val = cur[idx];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cloze-slot'
          + (state.activeClozeSlot === idx ? ' active' : '')
          + (val ? ' filled' : '');
        btn.textContent = val ? `${idx + 1}: ${val} ×` : `[ пропуск ${idx + 1} ]`;
        btn.addEventListener('click', () => {
          if (val) {
            cur[idx] = null;
            state.answers[q.id] = cur;
            state.activeClozeSlot = idx;
          } else {
            state.activeClozeSlot = idx;
          }
          playTone('click');
          renderCurrentQuestion();
          saveSession();
        });
        passage.appendChild(btn);
      }
    });

    const bankTitle = document.createElement('div');
    bankTitle.className = 'cloze-bank-title';
    bankTitle.textContent = `БАНК ТЕРМИНОВ (АКТИВЕН ПРОПУСК №${state.activeClozeSlot + 1}):`;

    const bank = document.createElement('div');
    bank.className = 'cloze-bank';
    const usedTerms = new Set(cur.filter(Boolean));

    q.bank.forEach((term) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'term-chip';
      chip.textContent = term;
      chip.disabled = usedTerms.has(term);
      chip.addEventListener('click', () => {
        let target = state.activeClozeSlot;
        if (cur[target]) {
          const nextEmpty = cur.findIndex((v) => !v);
          if (nextEmpty !== -1) target = nextEmpty;
        }
        cur[target] = term;
        state.answers[q.id] = cur;
        const nextEmpty = cur.findIndex((v) => !v);
        if (nextEmpty !== -1) state.activeClozeSlot = nextEmpty;
        playTone('click');
        renderCurrentQuestion();
        saveSession();
      });
      bank.appendChild(chip);
    });

    root.appendChild(passage);
    root.appendChild(bankTitle);
    root.appendChild(bank);
  }

  // --- 8. Interactive SVG Schematic (Q17) ---
  function renderDiagram(q, root) {
    const cur = (state.answers[q.id] && typeof state.answers[q.id] === 'object') ? { ...state.answers[q.id] } : {};

    const diagWrap = document.createElement('div');
    diagWrap.className = 'diagram-wrap';

    const tagText = (k) => (cur[k] !== undefined && cur[k] !== '' ? `Выбрано #${Number(cur[k]) + 1}` : 'Кликни узел');

    diagWrap.innerHTML = `
      <svg class="diagram-svg" viewBox="0 0 780 310" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="gLive" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#0D2238"/><stop offset="100%" stop-color="#102C46"/>
          </linearGradient>
          <linearGradient id="gBeach" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#1E142D"/><stop offset="100%" stop-color="#2D1528"/>
          </linearGradient>
          <marker id="arrCyan" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#00D4FF"/>
          </marker>
          <marker id="arrGold" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#F5A623"/>
          </marker>
        </defs>

        <!-- Background Zones -->
        <rect x="14" y="14" width="230" height="282" rx="14" fill="url(#gLive)" stroke="#1E3F63" stroke-width="1.5"/>
        <text x="30" y="40" fill="#7CDFFF" font-family="JetBrains Mono" font-size="11" font-weight="700">МИР ЖИВЫХ (ХА / МАТЕРИЯ)</text>

        <rect x="276" y="14" width="212" height="282" rx="14" fill="#0B1526" stroke="#29466E" stroke-dasharray="5 4" stroke-width="1.5"/>
        <text x="292" y="40" fill="#9EB8DA" font-family="JetBrains Mono" font-size="11" font-weight="700">ПОГРАНИЧЬЕ</text>

        <rect x="520" y="14" width="246" height="282" rx="14" fill="url(#gBeach)" stroke="#5A2844" stroke-width="1.5"/>
        <text x="536" y="40" fill="#FF98AE" font-family="JetBrains Mono" font-size="11" font-weight="700">БЕРЕГ (КА / ВНЕ ВРЕМЕНИ)</text>

        <!-- Connection Strands -->
        <path d="M 220 112 L 296 112" stroke="#00D4FF" stroke-width="2" stroke-dasharray="5 4" marker-end="url(#arrCyan)"/>
        <path d="M 468 112 L 542 112" stroke="#00D4FF" stroke-width="2" stroke-dasharray="5 4" marker-end="url(#arrCyan)"/>
        <path d="M 542 218 L 468 218" stroke="#F5A623" stroke-width="2" marker-end="url(#arrGold)"/>
        <path d="M 296 218 L 220 218" stroke="#F5A623" stroke-width="2" marker-end="url(#arrGold)"/>
        <path d="M 128 152 L 128 182" stroke="#FF3B5C" stroke-width="2" stroke-dasharray="4 3"/>

        <!-- Static Reference Box: Live Human / BT -->
        <rect x="34" y="68" width="186" height="82" rx="10" fill="#0B1829" stroke="#2D527A"/>
        <text x="127" y="96" text-anchor="middle" fill="#EEF4FF" font-family="Inter" font-size="13" font-weight="700">Курьер / Живой человек</text>
        <text x="127" y="117" text-anchor="middle" fill="#8EA8CE" font-family="JetBrains Mono" font-size="10.5">UCA / Drawbridge (Материя)</text>
        <text x="127" y="136" text-anchor="middle" fill="#00D4FF" font-family="JetBrains Mono" font-size="10">Тело = Ха · Душа = Ка</text>

        <!-- Node C: Annihilation / Voidout -->
        <g class="svg-node" data-node="C">
          <rect x="34" y="184" width="186" height="86" rx="10"
            fill="${state.activeDiagramNode === 'C' ? '#2A121D' : '#160E18'}"
            stroke="${state.activeDiagramNode === 'C' ? '#F5A623' : '#FF3B5C'}" stroke-width="${state.activeDiagramNode === 'C' ? 2.5 : 1.6}"/>
          <text x="127" y="210" text-anchor="middle" fill="#FF6B85" font-family="JetBrains Mono" font-size="12" font-weight="700">УЗЕЛ [ C ]</text>
          <text x="127" y="231" text-anchor="middle" fill="#EEF4FF" font-family="Inter" font-size="12">Контакт с Тварью → Кратер</text>
          <text x="127" y="253" text-anchor="middle" fill="#F5A623" font-family="JetBrains Mono" font-size="10.5">${tagText('C')}</text>
        </g>

        <!-- Node A: The Seam -->
        <g class="svg-node" data-node="A">
          <rect x="298" y="68" width="170" height="86" rx="10"
            fill="${state.activeDiagramNode === 'A' ? '#102944' : '#0E1C33'}"
            stroke="${state.activeDiagramNode === 'A' ? '#F5A623' : '#00D4FF'}" stroke-width="${state.activeDiagramNode === 'A' ? 2.5 : 1.6}"/>
          <text x="383" y="94" text-anchor="middle" fill="#00D4FF" font-family="JetBrains Mono" font-size="12" font-weight="700">УЗЕЛ [ A ]</text>
          <text x="383" y="115" text-anchor="middle" fill="#EEF4FF" font-family="Inter" font-size="12">Подводный буфер</text>
          <text x="383" y="137" text-anchor="middle" fill="#F5A623" font-family="JetBrains Mono" font-size="10.5">${tagText('A')}</text>
        </g>

        <!-- Node B: Chiral Network -->
        <g class="svg-node" data-node="B">
          <rect x="298" y="184" width="170" height="86" rx="10"
            fill="${state.activeDiagramNode === 'B' ? '#1E2514' : '#121D2D'}"
            stroke="${state.activeDiagramNode === 'B' ? '#F5A623' : '#00E5A0'}" stroke-width="${state.activeDiagramNode === 'B' ? 2.5 : 1.6}"/>
          <text x="383" y="210" text-anchor="middle" fill="#00E5A0" font-family="JetBrains Mono" font-size="12" font-weight="700">УЗЕЛ [ B ]</text>
          <text x="383" y="231" text-anchor="middle" fill="#EEF4FF" font-family="Inter" font-size="12">Мгновенная сеть данных</text>
          <text x="383" y="253" text-anchor="middle" fill="#F5A623" font-family="JetBrains Mono" font-size="10.5">${tagText('B')}</text>
        </g>

        <!-- Static Beach box -->
        <rect x="544" y="68" width="202" height="82" rx="10" fill="#23122A" stroke="#7A3C6B"/>
        <text x="645" y="96" text-anchor="middle" fill="#EEF4FF" font-family="Inter" font-size="13" font-weight="700">Индивидуальные Берега</text>
        <text x="645" y="117" text-anchor="middle" fill="#D5A6CC" font-family="JetBrains Mono" font-size="10.5">Берег Амелии (Вымирание)</text>
        <text x="645" y="136" text-anchor="middle" fill="#FF98AE" font-family="JetBrains Mono" font-size="10">Нет линейного времени</text>

        <!-- Node D: APAS 4000 -->
        <g class="svg-node" data-node="D">
          <rect x="544" y="184" width="202" height="86" rx="10"
            fill="${state.activeDiagramNode === 'D' ? '#2F1916' : '#1E1122'}"
            stroke="${state.activeDiagramNode === 'D' ? '#F5A623' : '#9B72FF'}" stroke-width="${state.activeDiagramNode === 'D' ? 2.5 : 1.6}"/>
          <text x="645" y="210" text-anchor="middle" fill="#C7ACFF" font-family="JetBrains Mono" font-size="12" font-weight="700">УЗЕЛ [ D ] · DS2</text>
          <text x="645" y="231" text-anchor="middle" fill="#EEF4FF" font-family="Inter" font-size="12">4000 душ + ИИ-серверы</text>
          <text x="645" y="253" text-anchor="middle" fill="#F5A623" font-family="JetBrains Mono" font-size="10.5">${tagText('D')}</text>
        </g>
      </svg>
    `;

    diagWrap.querySelectorAll('.svg-node').forEach((g) => {
      g.addEventListener('click', () => {
        state.activeDiagramNode = g.dataset.node;
        playTone('click');
        renderCurrentQuestion();
      });
    });

    const controls = document.createElement('div');
    controls.className = 'diagram-controls';

    q.nodes.forEach((n) => {
      const box = document.createElement('div');
      box.className = 'diag-select-card' + (state.activeDiagramNode === n.id ? ' highlight' : '');
      const lbl = document.createElement('label');
      lbl.textContent = n.label;

      const sel = document.createElement('select');
      const optEmpty = document.createElement('option');
      optEmpty.value = '';
      optEmpty.textContent = '— Выберите механизм —';
      sel.appendChild(optEmpty);

      q.choices.forEach((ch, i) => {
        const o = document.createElement('option');
        o.value = String(i);
        o.textContent = `${i + 1}. ${ch}`;
        if (cur[n.id] !== undefined && cur[n.id] !== '' && Number(cur[n.id]) === i) {
          o.selected = true;
        }
        sel.appendChild(o);
      });

      sel.addEventListener('change', () => {
        if (sel.value === '') delete cur[n.id];
        else cur[n.id] = Number(sel.value);
        state.answers[q.id] = cur;
        state.activeDiagramNode = n.id;
        playTone('click');
        renderCurrentQuestion();
        saveSession();
      });

      box.appendChild(lbl);
      box.appendChild(sel);
      controls.appendChild(box);
    });

    root.appendChild(diagWrap);
    root.appendChild(controls);
  }

  // --- 9. Classify Matrix (DS1 / DS2 / Both) ---
  function renderClassify(q, root) {
    const cur = (state.answers[q.id] && typeof state.answers[q.id] === 'object') ? { ...state.answers[q.id] } : {};
    const list = document.createElement('div');
    list.className = 'classify-list';

    const opts = [
      { key: 'ds1', label: 'Только DS1' },
      { key: 'ds2', label: 'Только DS2' },
      { key: 'both', label: 'Обе части' }
    ];

    q.rows.forEach((row, idx) => {
      const r = document.createElement('div');
      r.className = 'classify-row';

      const txt = document.createElement('div');
      txt.className = 'classify-text';
      txt.innerHTML = `<strong class="text-gold">${idx + 1}.</strong> ${row.text}`;

      const grp = document.createElement('div');
      grp.className = 'seg-group';

      opts.forEach((o) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'seg-btn' + (cur[row.id] === o.key ? ` active-${o.key}` : '');
        b.textContent = o.label;
        b.addEventListener('click', () => {
          cur[row.id] = o.key;
          state.answers[q.id] = cur;
          playTone('click');
          renderCurrentQuestion();
          saveSession();
        });
        grp.appendChild(b);
      });

      r.appendChild(txt);
      r.appendChild(grp);
      list.appendChild(r);
    });

    root.appendChild(list);
  }

  // --- 10. Criteria Boss (Q20 — К1..К4) ---
  function renderCriteria(q, root) {
    const cur = (state.answers[q.id] && typeof state.answers[q.id] === 'object') ? { ...state.answers[q.id] } : {};
    const stack = document.createElement('div');
    stack.className = 'criteria-stack';

    q.criteria.forEach((crit, cIdx) => {
      const box = document.createElement('div');
      box.className = 'criterion-box';
      box.innerHTML = `
        <div class="criterion-head">
          <span class="crit-badge">${crit.code} · 1 балл</span>
          <span class="crit-title">${crit.title}</span>
        </div>
      `;

      const list = document.createElement('div');
      list.className = 'options-list';
      crit.options.forEach((opt, oIdx) => {
        const isSel = cur[cIdx] === oIdx;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'option-btn' + (isSel ? ' selected' : '');
        btn.innerHTML = `
          <span class="opt-marker radio">${oIdx + 1}</span>
          <span>${opt}</span>
        `;
        btn.addEventListener('click', () => {
          cur[cIdx] = oIdx;
          state.answers[q.id] = cur;
          playTone('click');
          renderCurrentQuestion();
          saveSession();
        });
        list.appendChild(btn);
      });

      box.appendChild(list);
      stack.appendChild(box);
    });

    root.appendChild(stack);
  }

  // ---------------------- Practice Instant Check ----------------------
  function checkCurrentPractice() {
    const q = QUESTIONS[state.currentIndex];
    state.checkedPractice[q.id] = true;
    const res = gradeQuestion(q, state.answers[q.id]);
    if (res.pts === res.max) {
      playTone('scan');
      pulseOdradek();
    } else if (res.pts > 0) {
      playTone('click');
      pulseOdradek('alert');
    } else {
      playTone('error');
      pulseOdradek('danger');
    }
    renderPracticeFeedback(q);
    refreshSidebarState();
    saveSession();
  }

  function renderPracticeFeedback(q) {
    const res = gradeQuestion(q, state.answers[q.id]);
    elFeedback.hidden = false;
    elFeedback.className = 'feedback-card ' + (res.pts === res.max ? 'fb-full' : res.pts > 0 ? 'fb-partial' : 'fb-zero');
    const verdict = res.pts === res.max
      ? '✓ ИДЕАЛЬНО · МАКСИМАЛЬНЫЙ БАЛЛ'
      : res.pts > 0
        ? '◐ ЧАСТИЧНО ВЕРНО'
        : '✕ ОШИБКА · ВЫПЛЕСК ПУСТОТЫ';

    elFeedback.innerHTML = `
      <div class="fb-header">
        <span>${verdict}</span>
        <span>${res.pts} / ${res.max} ${pluralBal(res.max)}</span>
      </div>
      <div class="fb-body">${q.explanation}</div>
      <div class="fb-canonical">Эталонный ответ: ${res.canonicalText}</div>
    `;
  }

  // ---------------------- Finish Exam & Results ----------------------
  function promptFinishExam() {
    const unanswered = QUESTIONS.filter((q) => !isAnswered(q, state.answers[q.id])).length;
    $('modal-title').textContent = unanswered === 0 ? 'Все 20 заданий заполнены!' : 'Завершить экзамен сейчас?';
    $('modal-body').textContent = unanswered === 0
      ? 'Вы ответили на все 20 заданий КИМ №06-28. Готовы отправить бланк на проверку и получить баллы ЕГЭ?'
      : `Осталось незаполненных заданий: ${unanswered} из ${QUESTIONS.length}. Вы уверены, что хотите сдать бланк досрочно?`;
    $('confirm-modal').hidden = false;
  }

  function finishExam(autoTimeout) {
    $('confirm-modal').hidden = true;
    stopTimer();
    clearSession();

    const elapsedSec = state.mode === 'exam'
      ? Math.max(1, EXAM_DURATION_SEC - Math.max(0, state.remainingSec))
      : Math.max(1, Math.round((Date.now() - (state.startedAt || Date.now())) / 1000));
    state.finishedElapsedSec = elapsedSec;

    const graded = QUESTIONS.map((q) => ({ q, res: gradeQuestion(q, state.answers[q.id]) }));
    const totalPrimary = graded.reduce((s, x) => s + x.res.pts, 0);
    const testScore = SCALE[Math.min(MAX_PRIMARY, Math.max(0, totalPrimary))];
    const perfectCount = graded.filter((x) => x.res.pts === x.res.max).length;
    const rank = getRank(testScore);

    // Save best score
    try {
      const prev = JSON.parse(localStorage.getItem(BEST_KEY) || 'null');
      if (!prev || testScore >= prev.testScore) {
        localStorage.setItem(BEST_KEY, JSON.stringify({
          testScore,
          primary: totalPrimary,
          rank: rank.title,
          date: new Date().toLocaleDateString('ru-RU')
        }));
      }
    } catch (_) { /* ignore */ }

    showScreen('results');
    playTone(testScore >= 36 ? 'scan' : 'error');

    // Animate score gauge
    $('res-test-score').textContent = testScore;
    $('res-primary').textContent = `${totalPrimary} / ${MAX_PRIMARY}`;
    $('res-pass').innerHTML = testScore >= 36
      ? '<span class="text-emerald">СДАНО ✓</span>'
      : '<span class="text-crimson">НЕ СДАНО ✕</span>';
    $('res-time').textContent = autoTimeout ? '45:00 (время вышло)' : formatTime(elapsedSec);
    $('res-perfect').textContent = `${perfectCount} / ${QUESTIONS.length}`;
    $('res-rank-title').textContent = rank.title;
    $('res-rank-desc').textContent = rank.desc;
    $('res-verdict-stamp').textContent = rank.stamp;

    const ring = $('score-ring-fg');
    const circumference = 2 * Math.PI * 76;
    ring.style.strokeDasharray = circumference;
    ring.style.strokeDashoffset = circumference;
    ring.style.stroke = testScore >= 80 ? '#00E5A0' : testScore >= 36 ? '#F5A623' : '#FF3B5C';
    requestAnimationFrame(() => {
      ring.style.strokeDashoffset = circumference * (1 - testScore / 100);
    });

    // Analytics by DS1 / DS2 / Cross-Lore
    const groups = [
      { key: 'DS1', label: 'Death Stranding 1 (UCA)', color: '#00D4FF' },
      { key: 'DS2', label: 'Death Stranding 2 (Австралия)', color: '#F5A623' },
      { key: 'DS1+DS2', label: 'Кросс-лор DS1 × DS2', color: '#9B72FF' }
    ];
    const anRoot = $('res-analytics');
    anRoot.innerHTML = '';
    groups.forEach((g) => {
      const items = graded.filter((x) => x.q.game === g.key);
      const got = items.reduce((s, x) => s + x.res.pts, 0);
      const max = items.reduce((s, x) => s + x.res.max, 0);
      const pct = max ? Math.round((got / max) * 100) : 0;
      const card = document.createElement('div');
      card.className = 'an-card';
      card.innerHTML = `
        <div class="an-head">
          <span>${g.label}</span>
          <strong>${got}/${max} (${pct}%)</strong>
        </div>
        <div class="an-bar">
          <div class="an-bar-fill" style="width:${pct}%; background:${g.color};"></div>
        </div>
      `;
      anRoot.appendChild(card);
    });

    // Blank Matrix
    const matrix = $('blank-matrix');
    matrix.innerHTML = '';
    graded.forEach(({ q, res }) => {
      const cls = res.pts === res.max ? 'full' : res.pts > 0 ? 'partial' : 'zero';
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = `bm-cell ${cls}`;
      cell.innerHTML = `
        <div class="bm-q">№${q.id}</div>
        <div class="bm-s">${res.pts}/${res.max}</div>
      `;
      cell.addEventListener('click', () => {
        const el = document.getElementById(`rev-q-${q.id}`);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
      matrix.appendChild(cell);
    });

    // Store last graded for filtering & certificate
    state._lastGraded = graded;
    state._lastStats = { totalPrimary, testScore, perfectCount, rank, elapsedSec };
    state.reviewFilter = 'all';
    renderReviewList();
  }

  function renderReviewList() {
    const list = $('review-list');
    list.innerHTML = '';
    const graded = state._lastGraded || [];

    const filtered = graded.filter(({ res }) => {
      if (state.reviewFilter === 'wrong') return res.pts < res.max;
      if (state.reviewFilter === 'perfect') return res.pts === res.max;
      return true;
    });

    if (filtered.length === 0) {
      list.innerHTML = '<p style="color:var(--text-dim); text-align:center; padding:24px;">В этой категории заданий нет.</p>';
      return;
    }

    filtered.forEach(({ q, res }) => {
      const cls = res.pts === res.max ? 'full' : res.pts > 0 ? 'partial' : 'zero';
      const item = document.createElement('article');
      item.id = `rev-q-${q.id}`;
      item.className = `review-item ${cls}`;
      item.innerHTML = `
        <div class="rev-head">
          <span class="rev-title">Задание ${q.id}. ${q.title} <small style="color:var(--text-muted); font-family:var(--font-mono);">[${q.game}]</small></span>
          <span class="rev-score ${cls === 'full' ? 'text-emerald' : cls === 'partial' ? 'text-gold' : 'text-crimson'}">
            ${res.pts} / ${res.max} ${pluralBal(res.max)}
          </span>
        </div>
        <div class="rev-answers">
          <div class="rev-ans-box">
            <small>ВАШ ОТВЕТ</small>
            <div>${res.userText}</div>
          </div>
          <div class="rev-ans-box">
            <small>ЭТАЛОН ФИПИ</small>
            <div style="color:var(--cyan);">${res.canonicalText}</div>
          </div>
        </div>
        <div class="rev-explain">${q.explanation}</div>
      `;
      list.appendChild(item);
    });
  }

  // ---------------------- PNG Certificate Generator ----------------------
  function downloadCertificate() {
    const stats = state._lastStats;
    if (!stats) return;

    const canvas = $('cert-canvas');
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;

    // Background gradient
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#070B12');
    bg.addColorStop(0.55, '#0F1829');
    bg.addColorStop(1, '#1A1320');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Subtle chiral vertical strands
    for (let i = 0; i < 18; i++) {
      const x = 60 + i * 65;
      const g = ctx.createLinearGradient(x, 0, x, 320);
      g.addColorStop(0, i % 3 === 0 ? 'rgba(245,166,35,0.28)' : 'rgba(0,212,255,0.18)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.strokeStyle = g;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 260 + (i % 4) * 45);
      ctx.stroke();
    }

    // Outer tactical frame
    ctx.strokeStyle = '#2B3E60';
    ctx.lineWidth = 3;
    ctx.strokeRect(28, 28, W - 56, H - 56);
    ctx.strokeStyle = 'rgba(245,166,35,0.55)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(42, 42, W - 84, H - 84);

    // Header tags
    ctx.fillStyle = '#00D4FF';
    ctx.font = '700 18px "JetBrains Mono", monospace';
    ctx.fillText('UCA × DRAWBRIDGE × ФИПИ // СВИДЕТЕЛЬСТВО ЕГЭ-2026', 78, 102);

    ctx.fillStyle = '#F5A623';
    ctx.font = '700 16px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText('КИМ № 06-28 · HARDCORE EDITION', W - 78, 102);
    ctx.textAlign = 'left';

    // Title
    ctx.fillStyle = '#EEF4FF';
    ctx.font = '800 44px "Inter", sans-serif';
    ctx.fillText('ЕГЭ ПО DEATH STRANDING 1 & 2', 78, 174);

    ctx.fillStyle = '#93A7C7';
    ctx.font = '500 22px "Inter", sans-serif';
    const porter = state.porterName || 'Безымянный курьер Drawbridge';
    ctx.fillText(`Позывной участника: ${porter}`, 78, 224);

    // Big Score Box
    ctx.fillStyle = 'rgba(12, 18, 30, 0.9)';
    ctx.fillRect(78, 266, 360, 235);
    ctx.strokeStyle = stats.testScore >= 80 ? '#00E5A0' : stats.testScore >= 36 ? '#F5A623' : '#FF3B5C';
    ctx.lineWidth = 3;
    ctx.strokeRect(78, 266, 360, 235);

    ctx.fillStyle = ctx.strokeStyle;
    ctx.font = '800 116px "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(stats.testScore), 258, 398);

    ctx.fillStyle = '#93A7C7';
    ctx.font = '700 19px "JetBrains Mono", monospace';
    ctx.fillText('ИЗ 100 ТЕСТОВЫХ БАЛЛОВ ЕГЭ', 258, 444);
    ctx.fillStyle = '#EEF4FF';
    ctx.font = '600 17px "JetBrains Mono", monospace';
    ctx.fillText(`Первичные: ${stats.totalPrimary} / ${MAX_PRIMARY}`, 258, 478);

    // Right info panel
    ctx.textAlign = 'left';
    ctx.fillStyle = '#F5A623';
    ctx.font = '700 16px "JetBrains Mono", monospace';
    ctx.fillText('ПРИСВОЕННОЕ ЗВАНИЕ КУРЬЕРА:', 478, 300);

    ctx.fillStyle = '#EEF4FF';
    ctx.font = '800 30px "Inter", sans-serif';
    ctx.fillText(stats.rank.title, 478, 344);

    ctx.fillStyle = '#C7D7F0';
    ctx.font = '400 19px "Inter", sans-serif';
    wrapCanvasText(ctx, stats.rank.desc, 478, 386, 630, 28);

    // Mini stats strip
    ctx.fillStyle = '#93A7C7';
    ctx.font = '600 17px "JetBrains Mono", monospace';
    const passStr = stats.testScore >= 36 ? 'ПОРОГ 36 БАЛЛОВ ПРОЙДЕН' : 'ПОРОГ НЕ ПРОЙДЕН';
    ctx.fillText(`• Статус: ${passStr}`, 478, 496);
    ctx.fillText(`• Идеальных заданий: ${stats.perfectCount} / ${QUESTIONS.length}`, 478, 530);
    ctx.fillText(`• Время прохождения: ${formatTime(stats.elapsedSec)}`, 478, 564);

    // Footer
    ctx.strokeStyle = '#23314D';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(78, 636);
    ctx.lineTo(W - 78, 636);
    ctx.stroke();

    ctx.fillStyle = '#647799';
    ctx.font = '500 16px "JetBrains Mono", monospace';
    ctx.fillText(`Дата выдачи: ${new Date().toLocaleDateString('ru-RU')} · Keep on keeping on!`, 78, 680);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#00D4FF';
    ctx.fillText('meshock67.github.io/death-stranding-ege', W - 78, 680);

    const a = document.createElement('a');
    a.download = `Death-Stranding-EGE-${stats.testScore}.png`;
    a.href = canvas.toDataURL('image/png');
    a.click();
    playTone('scan');
  }

  function wrapCanvasText(ctx, text, x, y, maxW, lineH) {
    const words = text.split(' ');
    let line = '';
    let curY = y;
    for (let i = 0; i < words.length; i++) {
      const test = line + words[i] + ' ';
      if (ctx.measureText(test).width > maxW && i > 0) {
        ctx.fillText(line.trim(), x, curY);
        line = words[i] + ' ';
        curY += lineH;
      } else {
        line = test;
      }
    }
    ctx.fillText(line.trim(), x, curY);
  }

  // ---------------------- Lightbox ----------------------
  function openLightbox(src, caption) {
    $('lightbox-img').src = src;
    $('lightbox-caption').textContent = caption;
    $('lightbox').hidden = false;
  }
  function closeLightbox() {
    $('lightbox').hidden = true;
  }

  // ---------------------- Event Wiring ----------------------
  function bindEvents() {
    $('btn-start-exam').addEventListener('click', () => startNew('exam'));
    $('btn-start-practice').addEventListener('click', () => startNew('practice'));
    $('btn-resume').addEventListener('click', resumeSaved);
    $('btn-discard-save').addEventListener('click', () => {
      clearSession();
      $('resume-banner').hidden = true;
    });

    $('btn-home').addEventListener('click', () => {
      if (state.screen === 'exam') saveSession();
      loadSavedMeta();
      showScreen('landing');
    });

    $('btn-sound').addEventListener('click', () => {
      state.soundEnabled = !state.soundEnabled;
      $('sound-icon').textContent = state.soundEnabled ? '🔊' : '🔇';
      $('btn-sound').setAttribute('aria-pressed', String(state.soundEnabled));
    });

    $('btn-nav-drawer').addEventListener('click', openDrawer);
    $('btn-close-drawer').addEventListener('click', closeDrawer);
    elBackdrop.addEventListener('click', closeDrawer);

    $('btn-prev').addEventListener('click', () => {
      if (state.currentIndex > 0) {
        state.currentIndex--;
        state.activeClozeSlot = 0;
        state.activeDiagramNode = 'A';
        playTone('click');
        renderCurrentQuestion();
        saveSession();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });

    $('btn-next').addEventListener('click', () => {
      if (state.currentIndex < QUESTIONS.length - 1) {
        state.currentIndex++;
        state.activeClozeSlot = 0;
        state.activeDiagramNode = 'A';
        playTone('click');
        renderCurrentQuestion();
        saveSession();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        promptFinishExam();
      }
    });

    $('btn-flag').addEventListener('click', () => {
      const q = QUESTIONS[state.currentIndex];
      state.flagged[q.id] = !state.flagged[q.id];
      playTone('click');
      renderCurrentQuestion();
      saveSession();
    });

    $('btn-check-one').addEventListener('click', checkCurrentPractice);
    $('btn-finish-exam').addEventListener('click', promptFinishExam);

    $('modal-cancel').addEventListener('click', () => { $('confirm-modal').hidden = true; });
    $('modal-confirm').addEventListener('click', () => finishExam(false));

    $('btn-download-cert').addEventListener('click', downloadCertificate);
    $('btn-retry').addEventListener('click', () => startNew(state.mode));
    $('btn-back-home').addEventListener('click', () => {
      loadSavedMeta();
      showScreen('landing');
    });

    $('review-filters').addEventListener('click', (e) => {
      const pill = e.target.closest('.filter-pill');
      if (!pill) return;
      state.reviewFilter = pill.dataset.filter;
      document.querySelectorAll('#review-filters .filter-pill').forEach((p) => {
        p.classList.toggle('active', p === pill);
      });
      renderReviewList();
    });

    $('lightbox-close').addEventListener('click', closeLightbox);
    $('lightbox').addEventListener('click', (e) => {
      if (e.target === $('lightbox')) closeLightbox();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeLightbox();
        $('confirm-modal').hidden = true;
        closeDrawer();
      }
    });
  }

  // ---------------------- Boot ----------------------
  initChiralCanvas();
  bindEvents();
  loadSavedMeta();
})();
