(function () {
  "use strict";

  const CUSTOM_KEY = "cbnet_custom_mcqs_v1";
  const HIDDEN_KEY = "cbnet_hidden_builtin_v1";
  const LETTERS = ["A", "B", "C", "D"];

  let BUILTIN_BANK = [];
  let CUSTOM_BANK = [];
  let FULL_BANK = [];
  let SUBTOPIC_BANK = [];

  const subtopicGroups = new Map(); // key -> { key, subject, topic, subtopic, items: [] }
  const subtopicCounts = new Map(); // key -> selected integer count (persists across filters/search)

  let exam = null;
  let timerInterval = null;
  let clockInterval = null;
  let toastTimer = null;

  const $ = (id) => document.getElementById(id);

  function getHiddenBuiltins() {
    try {
      const raw = localStorage.getItem(HIDDEN_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveHiddenBuiltins(list) {
    localStorage.setItem(HIDDEN_KEY, JSON.stringify([...new Set(list)]));
  }

  function qKey(q) {
    return `${q.subject}|||${q.topic}|||${q.question}`;
  }

  function subtopicKey(q) {
    return `${q.subject}|||${q.topic}|||${q.subtopic}`;
  }

  function normalizeItem(obj, idx) {
    if (!obj || typeof obj.question !== "string" || !Array.isArray(obj.options) || obj.options.length < 2) return null;
    const ans = Number(obj.answer);
    if (!Number.isInteger(ans) || ans < 0 || ans >= obj.options.length) return null;
    const diff = ["Easy", "Medium", "Hard"].includes(obj.difficulty) ? obj.difficulty : "Medium";
    return {
      id: String(obj.id || `q_${Date.now()}_${idx}`),
      subject: obj.subject === "Physics" ? "Physics" : "Mathematics",
      topic: String(obj.topic || "General").trim() || "General",
      subtopic: obj.subtopic ? String(obj.subtopic).trim() : "",
      difficulty: diff,
      question: obj.question.trim(),
      options: obj.options.slice(0, 4).map(String),
      answer: ans
    };
  }

  function rebuildSubtopicGroups() {
    subtopicGroups.clear();
    SUBTOPIC_BANK.forEach((q) => {
      const key = subtopicKey(q);
      if (!subtopicGroups.has(key)) {
        subtopicGroups.set(key, {
          key,
          subject: q.subject,
          topic: q.topic,
          subtopic: q.subtopic,
          items: []
        });
      }
      subtopicGroups.get(key).items.push(q);
      if (!subtopicCounts.has(key)) {
        subtopicCounts.set(key, 0);
      }
    });

    for (const [key, val] of [...subtopicCounts.entries()]) {
      const grp = subtopicGroups.get(key);
      if (!grp) subtopicCounts.delete(key);
      else if (val > grp.items.length) subtopicCounts.set(key, grp.items.length);
    }
  }

  function loadBanks() {
    const hiddenSet = new Set(getHiddenBuiltins());
    BUILTIN_BANK = Array.isArray(window.CBNET_DATA)
      ? window.CBNET_DATA.map(normalizeItem).filter(Boolean).filter((q) => !hiddenSet.has(qKey(q)))
      : [];
    try {
      const raw = localStorage.getItem(CUSTOM_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      CUSTOM_BANK = Array.isArray(parsed) ? parsed.map(normalizeItem).filter(Boolean) : [];
    } catch {
      CUSTOM_BANK = [];
    }
    FULL_BANK = [...BUILTIN_BANK, ...CUSTOM_BANK];

    const rawSub = Array.isArray(window.CBNET_SUBTOPICS)
      ? window.CBNET_SUBTOPICS
      : Array.isArray(window.SUBTOPIC_BANK)
        ? window.SUBTOPIC_BANK
        : [];
    SUBTOPIC_BANK = rawSub.map(normalizeItem).filter((q) => q && q.subtopic);
    rebuildSubtopicGroups();
  }

  function saveCustomBank() {
    try {
      localStorage.setItem(CUSTOM_KEY, JSON.stringify(CUSTOM_BANK));
      return true;
    } catch {
      alert("Browser storage limit reached! Use 'Download as GitHub .js File' instead and commit it to data/.");
      return false;
    }
  }

  function showView(viewId) {
    document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
    $(viewId).classList.add("active");
    window.scrollTo(0, 0);
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /* ==================== MAIN MENU ==================== */
  function getFilteredPoolForMenu() {
    const subj = $("selectSubject").value;
    const topic = $("selectTopic").value;
    return FULL_BANK.filter((q) => {
      if (subj !== "Both" && q.subject !== subj) return false;
      if (topic !== "ALL" && q.topic !== topic) return false;
      return true;
    });
  }

  function refreshTopicDropdown() {
    const subj = $("selectSubject").value;
    const prev = $("selectTopic").value;
    const topics = [...new Set(FULL_BANK.filter((q) => subj === "Both" || q.subject === subj).map((q) => q.topic))].sort();
    const sel = $("selectTopic");
    sel.innerHTML = `<option value="ALL">All Topics</option>`;
    topics.forEach((t) => {
      const cnt = FULL_BANK.filter((q) => (subj === "Both" || q.subject === subj) && q.topic === t).length;
      const opt = document.createElement("option");
      opt.value = t;
      opt.textContent = `${t} (${cnt})`;
      sel.appendChild(opt);
    });
    if (topics.includes(prev)) sel.value = prev;
    refreshDifficultyCounts();
    renderTopicMixList();
  }

  function refreshDifficultyCounts() {
    const pool = getFilteredPoolForMenu();
    const cE = pool.filter((q) => q.difficulty === "Easy").length;
    const cM = pool.filter((q) => q.difficulty === "Medium").length;
    const cH = pool.filter((q) => q.difficulty === "Hard").length;

    $("availEasy").textContent = cE;
    $("availMedium").textContent = cM;
    $("availHard").textContent = cH;

    $("countEasy").max = cE;
    $("countMedium").max = cM;
    $("countHard").max = cH;

    clampInput("countEasy", cE);
    clampInput("countMedium", cM);
    clampInput("countHard", cH);
    updateSelectedTotal();
  }

  function clampInput(id, maxVal) {
    const el = $(id);
    let v = parseInt(el.value, 10);
    if (isNaN(v) || v < 0) v = 0;
    if (v > maxVal) v = maxVal;
    el.value = v;
  }

  function clampInputEl(el) {
    const mx = parseInt(el.max, 10) || 0;
    let v = parseInt(el.value, 10);
    if (isNaN(v) || v < 0) v = 0;
    if (v > mx) v = mx;
    el.value = v;
  }

  function updateSelectedTotal() {
    const total =
      (parseInt($("countEasy").value, 10) || 0) +
      (parseInt($("countMedium").value, 10) || 0) +
      (parseInt($("countHard").value, 10) || 0);
    $("selectedTotalCount").textContent = total;
  }

  function renderTopicMixList() {
    const subj = $("selectSubject").value;
    const list = $("topicMixList");
    const groups = {};
    FULL_BANK.filter((q) => subj === "Both" || q.subject === subj).forEach((q) => {
      const key = `${q.subject}|||${q.topic}`;
      if (!groups[key]) groups[key] = { subject: q.subject, topic: q.topic, count: 0 };
      groups[key].count++;
    });

    list.innerHTML = "";
    Object.values(groups)
      .sort((a, b) => a.subject.localeCompare(b.subject) || a.topic.localeCompare(b.topic))
      .forEach((g) => {
        const div = document.createElement("div");
        div.className = "topic-mix-item";
        div.innerHTML = `
          <span><strong>${escapeHtml(g.topic)}</strong><small>${escapeHtml(g.subject)} &middot; ${g.count} available</small></span>
          <input type="number" class="cbnet-num topic-count-input" data-subject="${escapeHtml(g.subject)}" data-topic="${escapeHtml(g.topic)}" min="0" max="${g.count}" value="0" />
        `;
        list.appendChild(div);
      });

    list.querySelectorAll(".topic-count-input").forEach((inp) => {
      inp.addEventListener("input", () => {
        clampInputEl(inp);
        updateTopicMixTotal();
      });
    });
    updateTopicMixTotal();
  }

  function updateTopicMixTotal() {
    let sum = 0;
    document.querySelectorAll(".topic-count-input").forEach((el) => {
      sum += parseInt(el.value, 10) || 0;
    });
    $("topicMixTotal").textContent = sum;
  }

  /* ==================== SUBTOPIC MIX BUILDER ==================== */
  function refreshSubtopicChapterFilter() {
    const sel = $("subtopicChapterFilter");
    const subj = $("selectSubject").value;
    const prev = sel.value;

    const chapterMap = new Map();
    subtopicGroups.forEach((g) => {
      if (subj !== "Both" && g.subject !== subj) return;
      const ck = `${g.subject}|||${g.topic}`;
      if (!chapterMap.has(ck)) chapterMap.set(ck, { subject: g.subject, topic: g.topic });
    });

    sel.innerHTML = "";
    const allOpt = document.createElement("option");
    allOpt.value = "ALL";
    allOpt.textContent = "All Chapters";
    sel.appendChild(allOpt);

    [...chapterMap.values()]
      .sort((a, b) => a.subject.localeCompare(b.subject) || a.topic.localeCompare(b.topic))
      .forEach((c) => {
        const ck = `${c.subject}|||${c.topic}`;
        const opt = document.createElement("option");
        opt.value = ck;
        opt.textContent = subj === "Both" ? `${c.topic} (${c.subject})` : c.topic;
        sel.appendChild(opt);
      });

    if ([...sel.options].some((o) => o.value === prev)) sel.value = prev;
    else sel.value = "ALL";

    renderSubtopicMixList();
  }

  function getVisibleSubtopicGroups() {
    const subj = $("selectSubject").value;
    const chapterFilter = $("subtopicChapterFilter").value;
    const term = $("subtopicSearch").value.trim().toLowerCase();

    return [...subtopicGroups.values()].filter((g) => {
      if (subj !== "Both" && g.subject !== subj) return false;
      if (chapterFilter !== "ALL" && `${g.subject}|||${g.topic}` !== chapterFilter) return false;
      if (term && !g.subtopic.toLowerCase().includes(term) && !g.topic.toLowerCase().includes(term)) return false;
      return true;
    });
  }

  function updateSubtopicMixTotal() {
    let sum = 0;
    subtopicCounts.forEach((val) => {
      sum += val;
    });
    $("subtopicMixTotal").textContent = sum;
  }

  function renderSubtopicMixList() {
    const container = $("subtopicMixList");
    container.textContent = "";

    if (subtopicGroups.size === 0) {
      const msg = document.createElement("div");
      msg.className = "small-note";
      msg.style.padding = "6px 2px";
      msg.textContent = "No subtopic MCQs loaded yet. Add questions with a \"subtopic\" field in data/subtopics.js.";
      container.appendChild(msg);
      updateSubtopicMixTotal();
      return;
    }

    const visible = getVisibleSubtopicGroups();
    if (visible.length === 0) {
      const msg = document.createElement("div");
      msg.className = "small-note";
      msg.style.padding = "6px 2px";
      msg.textContent = "No subtopics match your current subject, chapter, or search filter.";
      container.appendChild(msg);
      updateSubtopicMixTotal();
      return;
    }

    const byChapter = new Map();
    visible.forEach((g) => {
      const ck = `${g.subject}|||${g.topic}`;
      if (!byChapter.has(ck)) byChapter.set(ck, { subject: g.subject, topic: g.topic, entries: [] });
      byChapter.get(ck).entries.push(g);
    });

    [...byChapter.values()]
      .sort((a, b) => a.subject.localeCompare(b.subject) || a.topic.localeCompare(b.topic))
      .forEach((ch) => {
        const chWrap = document.createElement("div");
        chWrap.style.marginBottom = "10px";

        const chTotal = ch.entries.reduce((acc, e) => acc + e.items.length, 0);
        const header = document.createElement("div");
        header.textContent = `${ch.topic} (${ch.subject} · ${chTotal} available)`;
        header.style.cssText =
          "background:#e9f1fc;color:#003399;font-weight:bold;font-size:12px;padding:4px 8px;border:1px solid #c5d6f0;margin-bottom:6px;";
        chWrap.appendChild(header);

        const grid = document.createElement("div");
        grid.className = "topic-mix-list";

        ch.entries
          .sort((a, b) => a.subtopic.localeCompare(b.subtopic))
          .forEach((g) => {
            const div = document.createElement("div");
            div.className = "topic-mix-item";

            const span = document.createElement("span");
            const strong = document.createElement("strong");
            strong.textContent = g.subtopic;
            const small = document.createElement("small");
            small.textContent = `${g.items.length} available`;
            span.appendChild(strong);
            span.appendChild(small);

            const inp = document.createElement("input");
            inp.type = "number";
            inp.className = "cbnet-num subtopic-count-input";
            inp.min = "0";
            inp.max = String(g.items.length);
            inp.value = String(subtopicCounts.get(g.key) || 0);
            inp.addEventListener("input", () => {
              clampInputEl(inp);
              subtopicCounts.set(g.key, parseInt(inp.value, 10) || 0);
              updateSubtopicMixTotal();
            });

            div.appendChild(span);
            div.appendChild(inp);
            grid.appendChild(div);
          });

        chWrap.appendChild(grid);
        container.appendChild(chWrap);
      });

    updateSubtopicMixTotal();
  }

  function refreshBankNote() {
    $("totalBankCount").textContent = FULL_BANK.length;
    $("subtopicBankCount").textContent = SUBTOPIC_BANK.length;
    const metas = Array.isArray(window.CBNET_FILES_META) ? window.CBNET_FILES_META : [];
    const parts = metas.map((m) => `${m.count} ${m.label}`);
    if (CUSTOM_BANK.length) parts.push(`${CUSTOM_BANK.length} browser-imported`);
    if (SUBTOPIC_BANK.length) parts.push(`${SUBTOPIC_BANK.length} subtopic-tagged`);
  }

  function refreshHeaderSubject(subjText) {
    $("hdrSubject").textContent = subjText || "Physics";
  }

  function initMenu() {
    loadBanks();
    refreshBankNote();
    refreshTopicDropdown();
    refreshSubtopicChapterFilter();
    const subj = $("selectSubject").value;
    refreshHeaderSubject(subj === "Mathematics" ? "Mathematics" : "Physics");
  }

  /* ==================== EXAM LAUNCH ==================== */
  function buildExamQuestions() {
    const useSubtopicMix = $("toggleSubtopicMix").checked;
    const useTopicMix = $("toggleTopicMix").checked;
    let selected = [];

    if (useSubtopicMix) {
      subtopicCounts.forEach((cnt, key) => {
        if (cnt <= 0) return;
        const grp = subtopicGroups.get(key);
        if (!grp) return;
        selected.push(...shuffle(grp.items).slice(0, cnt));
      });
    } else if (useTopicMix) {
      document.querySelectorAll(".topic-count-input").forEach((inp) => {
        const cnt = parseInt(inp.value, 10) || 0;
        if (cnt <= 0) return;
        const s = inp.dataset.subject;
        const t = inp.dataset.topic;
        const pool = shuffle(FULL_BANK.filter((q) => q.subject === s && q.topic === t));
        selected.push(...pool.slice(0, cnt));
      });
    } else {
      const pool = getFilteredPoolForMenu();
      const nE = parseInt($("countEasy").value, 10) || 0;
      const nM = parseInt($("countMedium").value, 10) || 0;
      const nH = parseInt($("countHard").value, 10) || 0;
      selected = [
        ...shuffle(pool.filter((q) => q.difficulty === "Easy")).slice(0, nE),
        ...shuffle(pool.filter((q) => q.difficulty === "Medium")).slice(0, nM),
        ...shuffle(pool.filter((q) => q.difficulty === "Hard")).slice(0, nH)
      ];
    }

    const physicsQs = shuffle(selected.filter((q) => q.subject === "Physics"));
    const mathQs = shuffle(selected.filter((q) => q.subject === "Mathematics"));
    return [...physicsQs, ...mathQs];
  }

  function startExam() {
    const err = $("menuError");
    err.classList.add("hidden");
    const questions = buildExamQuestions();
    if (!questions.length) {
      err.textContent = "Please select at least 1 MCQ before starting.";
      err.classList.remove("hidden");
      return;
    }

    const mode = document.querySelector('input[name="testMode"]:checked').value;
    const durationMin = Math.max(1, Math.min(300, parseInt($("inputDuration").value, 10) || 30));
    const startTs = Date.now();

    exam = {
      mode,
      questions,
      currentIndex: 0,
      durationSec: durationMin * 60,
      remainingSec: durationMin * 60,
      startTs,
      endTs: null,
      states: questions.map(() => ({
        selectedOption: null,
        savedAnswer: null,
        markedForReview: false,
        checked: false
      }))
    };

    $("lblStartTime").textContent = formatClockTime(new Date(startTs));
    startTimers();
    showView("viewExam");
    renderCurrentQuestion();
  }

  /* ==================== TIMER & CLOCK ==================== */
  function formatClockTime(d) {
    let h = d.getHours();
    const m = String(d.getMinutes()).padStart(2, "0");
    const ampm = h >= 12 ? "PM" : "AM";
    h = h % 12 || 12;
    return `${h}:${m} ${ampm}`;
  }

  function buildClockTicks() {
    const g = $("clockTicks");
    if (!g) return;
    g.innerHTML = "";
    for (let i = 0; i < 12; i++) {
      const a = (i * 30 * Math.PI) / 180;
      const r1 = i % 3 === 0 ? 21 : 23;
      const r2 = 25.5;
      const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
      line.setAttribute("x1", (30 + r1 * Math.sin(a)).toFixed(1));
      line.setAttribute("y1", (30 - r1 * Math.cos(a)).toFixed(1));
      line.setAttribute("x2", (30 + r2 * Math.sin(a)).toFixed(1));
      line.setAttribute("y2", (30 - r2 * Math.cos(a)).toFixed(1));
      line.setAttribute("stroke", "#333");
      line.setAttribute("stroke-width", i % 3 === 0 ? "1.6" : "0.9");
      g.appendChild(line);
    }
  }

  function setHand(id, deg, len) {
    const el = $(id);
    if (!el) return;
    const rad = (deg * Math.PI) / 180;
    el.setAttribute("x2", (30 + len * Math.sin(rad)).toFixed(1));
    el.setAttribute("y2", (30 - len * Math.cos(rad)).toFixed(1));
  }

  function updateAnalogClock() {
    const now = new Date();
    const sec = now.getSeconds();
    const min = now.getMinutes() + sec / 60;
    const hr = (now.getHours() % 12) + min / 60;
    setHand("clockSec", sec * 6, 21);
    setHand("clockMin", min * 6, 19);
    setHand("clockHour", hr * 30, 13);
  }

  function updateTimerDisplay() {
    const box = $("timerBox");
    if (!exam) return;
    if (exam.mode === "practice") {
      box.className = "timer-remaining practice";
      $("lblTimeRemaining").textContent = "∞";
      $("lblTimeUnit").textContent = "";
      $("lblTimeCaption").textContent = "Practice";
      return;
    }
    box.className = exam.remainingSec <= 300 ? "timer-remaining urgent" : "timer-remaining";
    if (exam.remainingSec < 60) {
      $("lblTimeRemaining").textContent = Math.max(0, exam.remainingSec);
      $("lblTimeUnit").textContent = "sec";
    } else {
      $("lblTimeRemaining").textContent = Math.ceil(exam.remainingSec / 60);
      $("lblTimeUnit").textContent = "min";
    }
    $("lblTimeCaption").textContent = "Remaining";
  }

  function startTimers() {
    stopTimers();
    updateAnalogClock();
    updateTimerDisplay();
    clockInterval = setInterval(updateAnalogClock, 1000);
    if (exam.mode === "test") {
      timerInterval = setInterval(() => {
        if (!exam) return;
        exam.remainingSec--;
        updateTimerDisplay();
        if (exam.remainingSec <= 0) {
          stopTimers();
          finishExam(true);
        }
      }, 1000);
    }
  }

  function stopTimers() {
    if (timerInterval) clearInterval(timerInterval);
    if (clockInterval) clearInterval(clockInterval);
    timerInterval = null;
    clockInterval = null;
  }

  /* ==================== EXAM RENDER (STRICT SAVE -> REVIEW) ==================== */
  function showToast(msg) {
    const el = $("examToast");
    el.textContent = msg;
    el.classList.remove("hidden");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("hidden"), 2600);
  }

  function renderCurrentQuestion() {
    if (!exam) return;
    const idx = exam.currentIndex;
    const q = exam.questions[idx];
    const st = exam.states[idx];

    refreshHeaderSubject(q.subject);
    $("examQNum").textContent = `${idx + 1} of ${exam.questions.length}`;
    const topicLabel = q.subtopic ? `${q.topic} — ${q.subtopic}` : q.topic;
    $("badgeTopic").textContent = `${topicLabel} (${q.difficulty})`;
    $("examQuestionText").textContent = q.question;

    const isSavedClean = st.savedAnswer !== null && st.selectedOption === st.savedAnswer;
    const isDirty = st.selectedOption !== null && st.selectedOption !== st.savedAnswer;

    const saveBadge = $("badgeSaveState");
    if (isSavedClean) {
      saveBadge.className = "badge-save saved";
      saveBadge.textContent = `Saved (${LETTERS[st.savedAnswer]})`;
    } else if (isDirty) {
      saveBadge.className = "badge-save dirty";
      saveBadge.textContent = st.savedAnswer !== null ? "Unsaved change" : "Not saved";
    } else {
      saveBadge.className = "badge-save unsaved";
      saveBadge.textContent = "Not saved";
    }

    $("badgeReview").classList.toggle("hidden", !(st.markedForReview && isSavedClean));
    $("practiceCheckWrap").classList.toggle("hidden", exam.mode !== "practice");

    const wrap = $("optionsWrap");
    wrap.innerHTML = "";
    q.options.forEach((optText, i) => {
      const row = document.createElement("label");
      row.className = "option-row";
      if (st.selectedOption === i) row.classList.add("selected");
      if (exam.mode === "practice" && st.checked) {
        if (i === q.answer) row.classList.add("is-correct");
        else if (st.selectedOption === i) row.classList.add("is-wrong");
      }

      const radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "cbnetOpt";
      radio.value = i;
      radio.checked = st.selectedOption === i;
      radio.addEventListener("change", () => selectOption(i));

      const box = document.createElement("div");
      box.className = "mono-box option-box";
      box.textContent = optText;

      row.appendChild(radio);
      row.appendChild(box);
      wrap.appendChild(row);
    });

    const fb = $("practiceFeedback");
    if (exam.mode === "practice" && st.checked) {
      const picked = st.selectedOption;
      if (picked === q.answer) {
        fb.className = "practice-feedback ok";
        fb.textContent = `Correct! Answer: (${LETTERS[q.answer]}) ${q.options[q.answer]}`;
      } else {
        fb.className = "practice-feedback bad";
        fb.textContent = picked === null
          ? `Answer: (${LETTERS[q.answer]}) ${q.options[q.answer]}`
          : `Incorrect (You picked ${LETTERS[picked]}). Correct Answer: (${LETTERS[q.answer]}) ${q.options[q.answer]}`;
      }
      fb.classList.remove("hidden");
    } else {
      fb.classList.add("hidden");
    }

    const saveBtn = $("tbSave");
    saveBtn.disabled = st.selectedOption === null;
    saveBtn.classList.toggle("needs-save", isDirty);

    const revBtn = $("tbReview");
    revBtn.disabled = !isSavedClean;
    revBtn.classList.toggle("ready", isSavedClean && !st.markedForReview);
    revBtn.classList.toggle("active", isSavedClean && st.markedForReview);
    revBtn.title = !isSavedClean
      ? "Click Save first to enable Review for this MCQ"
      : st.markedForReview
        ? "Click to unmark this MCQ from Review"
        : "Mark this saved MCQ for Review";

    $("tbPrev").disabled = idx === 0;
    $("tbFirst").disabled = idx === 0;
    $("tbNext").disabled = idx === exam.questions.length - 1;
    $("tbLast").disabled = idx === exam.questions.length - 1;

    const curSubj = q.subject;
    $("tbNextSec").disabled = !exam.questions.slice(idx + 1).some((x) => x.subject !== curSubj);
    $("tbPrevSec").disabled = !exam.questions.slice(0, idx).some((x) => x.subject !== curSubj);
  }

  function selectOption(optIdx) {
    if (!exam) return;
    const st = exam.states[exam.currentIndex];
    st.selectedOption = optIdx;
    if (st.savedAnswer !== null && st.selectedOption !== st.savedAnswer) {
      st.markedForReview = false;
    }
    renderCurrentQuestion();
  }

  function saveCurrentAnswer() {
    if (!exam) return;
    const st = exam.states[exam.currentIndex];
    if (st.selectedOption === null) {
      showToast("Please select an option before clicking Save.");
      return;
    }
    st.savedAnswer = st.selectedOption;
    renderCurrentQuestion();
    showToast(`Question ${exam.currentIndex + 1} saved (${LETTERS[st.savedAnswer]}). Review button is now enabled.`);
  }

  function toggleReviewCurrent() {
    if (!exam) return;
    const st = exam.states[exam.currentIndex];
    const isSavedClean = st.savedAnswer !== null && st.selectedOption === st.savedAnswer;
    if (!isSavedClean) {
      showToast("Save this MCQ first before marking it for Review.");
      return;
    }
    st.markedForReview = !st.markedForReview;
    renderCurrentQuestion();
    showToast(st.markedForReview ? "Marked this MCQ for Review." : "Removed Review mark for this MCQ.");
  }

  function jumpToSection(dir) {
    if (!exam) return;
    const idx = exam.currentIndex;
    const curSubj = exam.questions[idx].subject;
    if (dir > 0) {
      const target = exam.questions.findIndex((q, i) => i > idx && q.subject !== curSubj);
      if (target !== -1) { exam.currentIndex = target; renderCurrentQuestion(); }
    } else {
      let prevEnd = -1;
      for (let i = idx - 1; i >= 0; i--) {
        if (exam.questions[i].subject !== curSubj) { prevEnd = i; break; }
      }
      if (prevEnd !== -1) {
        const targetSubj = exam.questions[prevEnd].subject;
        let firstOfTarget = prevEnd;
        while (firstOfTarget > 0 && exam.questions[firstOfTarget - 1].subject === targetSubj) firstOfTarget--;
        exam.currentIndex = firstOfTarget;
        renderCurrentQuestion();
      }
    }
  }

  /* ==================== NAVIGATOR POPUP ==================== */
  function openNavPopup() {
    if (!exam) return;
    let savedCnt = 0, revCnt = 0, unsavedCnt = 0;
    const groups = {};

    exam.questions.forEach((q, i) => {
      const st = exam.states[i];
      const clean = st.savedAnswer !== null && st.selectedOption === st.savedAnswer;
      if (clean && st.markedForReview) revCnt++;
      else if (clean) savedCnt++;
      else unsavedCnt++;

      if (!groups[q.subject]) groups[q.subject] = [];
      groups[q.subject].push({ idx: i, clean, review: st.markedForReview && clean });
    });

    $("legSaved").textContent = savedCnt;
    $("legReview").textContent = revCnt;
    $("legUnsaved").textContent = unsavedCnt;

    const container = $("navGridContainer");
    container.innerHTML = "";
    Object.entries(groups).forEach(([subj, items]) => {
      const title = document.createElement("div");
      title.className = "nav-sec-title";
      title.textContent = `${subj} (${items.length})`;
      container.appendChild(title);

      const grid = document.createElement("div");
      grid.className = "nav-grid";
      items.forEach((it) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "nav-q-btn";
        if (it.review) b.classList.add("review");
        else if (it.clean) b.classList.add("saved");
        if (it.idx === exam.currentIndex) b.classList.add("current");
        b.textContent = it.idx + 1;
        b.addEventListener("click", () => {
          exam.currentIndex = it.idx;
          closeModal("modalNav");
          renderCurrentQuestion();
        });
        grid.appendChild(b);
      });
      container.appendChild(grid);
    });

    openModal("modalNav");
  }

  /* ==================== FINISH & RESULTS ==================== */
  function finishExam(timedOut = false) {
    if (!exam) return;
    if (!timedOut) {
      const unsavedCount = exam.states.filter((s) => s.selectedOption !== null && s.selectedOption !== s.savedAnswer).length;
      const msg = unsavedCount > 0
        ? `You have ${unsavedCount} MCQ(s) with unsaved selections. Unsaved choices are NOT graded.\nFinish test now?`
        : "Are you sure you want to FINISH your test?";
      if (!confirm(msg)) return;
    }

    stopTimers();
    exam.endTs = Date.now();
    const elapsedSec = Math.max(0, Math.round((exam.endTs - exam.startTs) / 1000));
    $("resTimeTaken").textContent = `${Math.floor(elapsedSec / 60)}m ${elapsedSec % 60}s`;

    let correct = 0, wrong = 0, unanswered = 0, marked = 0;
    const breakdown = {};

    exam.questions.forEach((q, i) => {
      const st = exam.states[i];
      const gradedAns = exam.mode === "practice" ? (st.savedAnswer !== null ? st.savedAnswer : st.selectedOption) : st.savedAnswer;
      const isReview = st.savedAnswer !== null && st.selectedOption === st.savedAnswer && st.markedForReview;
      if (isReview) marked++;

      const labelTopic = q.subtopic ? `${q.topic} — ${q.subtopic}` : q.topic;
      const key = `${q.subject}|||${labelTopic}`;
      if (!breakdown[key]) breakdown[key] = { subject: q.subject, topic: labelTopic, total: 0, correct: 0, wrong: 0, unanswered: 0 };
      breakdown[key].total++;

      if (gradedAns === null) { unanswered++; breakdown[key].unanswered++; }
      else if (gradedAns === q.answer) { correct++; breakdown[key].correct++; }
      else { wrong++; breakdown[key].wrong++; }
    });

    const total = exam.questions.length;
    const attempted = correct + wrong;
    $("resScore").textContent = `${correct} / ${total}`;
    $("resPercent").textContent = `${total ? Math.round((correct / total) * 100) : 0}%`;
    $("resAccuracy").textContent = `${attempted ? Math.round((correct / attempted) * 100) : 0}%`;
    $("resCorrect").textContent = correct;
    $("resWrong").textContent = wrong;
    $("resUnanswered").textContent = unanswered;
    $("resMarked").textContent = marked;

    const tbody = $("resBreakdownTable").querySelector("tbody");
    tbody.innerHTML = "";
    Object.values(breakdown).forEach((row) => {
      const att = row.correct + row.wrong;
      const acc = att ? `${Math.round((row.correct / att) * 100)}%` : "—";
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${escapeHtml(row.subject)}</td>
        <td>${escapeHtml(row.topic)}</td>
        <td>${row.total}</td>
        <td class="green-txt"><strong>${row.correct}</strong></td>
        <td class="red-txt"><strong>${row.wrong}</strong></td>
        <td>${row.unanswered}</td>
        <td>${acc}</td>
      `;
      tbody.appendChild(tr);
    });

    document.querySelectorAll(".filter-pills .pill").forEach((p) => p.classList.remove("active"));
    document.querySelector('.filter-pills .pill[data-filter="all"]').classList.add("active");
    renderResultReview("all");
    showView("viewResults");
  }

  function renderResultReview(filter) {
    if (!exam) return;
    const container = $("resReviewList");
    container.innerHTML = "";
    let shown = 0;

    exam.questions.forEach((q, i) => {
      const st = exam.states[i];
      const gradedAns = exam.mode === "practice" ? (st.savedAnswer !== null ? st.savedAnswer : st.selectedOption) : st.savedAnswer;
      const isReview = st.savedAnswer !== null && st.selectedOption === st.savedAnswer && st.markedForReview;
      const status = gradedAns === null ? "unanswered" : gradedAns === q.answer ? "correct" : "wrong";

      if (filter === "review" && !isReview) return;
      if (filter === "correct" && status !== "correct") return;
      if (filter === "wrong" && status !== "wrong") return;
      if (filter === "unanswered" && status !== "unanswered") return;

      shown++;
      const labelTopic = q.subtopic ? `${q.topic} — ${q.subtopic}` : q.topic;
      const div = document.createElement("div");
      div.className = `res-review-item ${status === "correct" ? "ok" : status === "wrong" ? "bad" : "skip"}`;
      div.innerHTML = `
        <div class="res-q-meta">
          <strong>Q${i + 1}</strong>
          <span>${escapeHtml(q.subject)} &middot; ${escapeHtml(labelTopic)} (${q.difficulty})</span>
          ${isReview ? '<span class="badge-review" style="margin:0;">MARKED FOR REVIEW</span>' : ""}
        </div>
        <div class="res-q-text">${escapeHtml(q.question)}</div>
        <div class="res-q-ans">
          Your saved answer: <strong>${gradedAns !== null ? `(${LETTERS[gradedAns]}) ${escapeHtml(q.options[gradedAns])}` : "Unanswered"}</strong><br/>
          Correct answer: <strong class="green-txt">(${LETTERS[q.answer]}) ${escapeHtml(q.options[q.answer])}</strong>
        </div>
      `;
      container.appendChild(div);
    });

    if (!shown) container.innerHTML = `<p class="small-note">No questions match this filter.</p>`;
  }

  /* ==================== MODALS & SETTINGS ==================== */
  function openModal(id) { $(id).classList.remove("hidden"); }
  function closeModal(id) { $(id).classList.add("hidden"); }

  function openAdminModal() {
    renderManageSummary();
    openModal("modalAdmin");
  }

  function parseImportPayload(rawText) {
    const defSubj = $("impSubject").value;
    const defTopic = $("impTopic").value.trim() || "Imported Topic";
    const defDiff = $("impDiff").value;

    const parsed = JSON.parse(rawText);
    const arr = Array.isArray(parsed) ? parsed : [parsed];
    const items = [];
    arr.forEach((raw, idx) => {
      if (!raw || typeof raw !== "object") return;
      const merged = {
        id: raw.id || `imp_${Date.now()}_${idx}`,
        subject: raw.subject === "Physics" || raw.subject === "Mathematics" ? raw.subject : defSubj,
        topic: raw.topic || defTopic,
        subtopic: raw.subtopic ? String(raw.subtopic).trim() : "",
        difficulty: ["Easy", "Medium", "Hard"].includes(raw.difficulty) ? raw.difficulty : defDiff,
        question: raw.question,
        options: raw.options,
        answer: raw.answer
      };
      const norm = normalizeItem(merged, idx);
      if (norm) items.push(norm);
    });
    return items;
  }

  function makeDataJsContent(label, subject, items) {
    const meta = { file: "data/exported-bank.js", label, subject, count: items.length, kind: "uploaded" };
    return (
      `/* CBNET Data File: ${label} */\n` +
      `window.CBNET_DATA = window.CBNET_DATA || [];\n` +
      `window.CBNET_FILES_META = window.CBNET_FILES_META || [];\n` +
      `window.CBNET_FILES_META.push(${JSON.stringify(meta)});\n` +
      `window.CBNET_DATA.push(\n` +
      items.map((x) => "  " + JSON.stringify(x)).join(",\n") +
      `\n);\n`
    );
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function renderManageSummary() {
    const prevFilterEl = $("manageFilter");
    const prevFilter = prevFilterEl ? prevFilterEl.value : "";
    const prevWrap = $("manageListWrap");
    const prevScroll = prevWrap ? prevWrap.scrollTop : 0;

    const counts = {};
    FULL_BANK.forEach((q) => {
      const k = `${q.subject}|||${q.topic}`;
      if (!counts[k]) counts[k] = { subject: q.subject, topic: q.topic, easy: 0, med: 0, hard: 0, total: 0 };
      counts[k].total++;
      if (q.difficulty === "Easy") counts[k].easy++;
      else if (q.difficulty === "Hard") counts[k].hard++;
      else counts[k].med++;
    });

    const hiddenCount = getHiddenBuiltins().length;

    let html = `<p class="small-note"><strong>Built-in (data/*.js):</strong> ${BUILTIN_BANK.length} MCQs &nbsp;|&nbsp; <strong>Browser-Imported (localStorage):</strong> ${CUSTOM_BANK.length} MCQs &nbsp;|&nbsp; <strong>Subtopic Script:</strong> ${SUBTOPIC_BANK.length} MCQs &nbsp;|&nbsp; <strong>Main Total:</strong> ${FULL_BANK.length}`;
    if (hiddenCount > 0) {
      html += ` &nbsp;|&nbsp; <strong>Hidden Built-ins:</strong> ${hiddenCount} <button type="button" id="btnRestoreHidden" class="bevel-btn" style="padding:1px 6px; font-size:11px; margin-left:4px;">Restore</button>`;
    }
    html += `</p>`;

    html += `<table class="cbnet-table"><thead><tr><th>Subject</th><th>Topic</th><th>Easy</th><th>Medium</th><th>Hard</th><th>Total</th></tr></thead><tbody>`;
    Object.values(counts)
      .sort((a, b) => a.subject.localeCompare(b.subject) || a.topic.localeCompare(b.topic))
      .forEach((r) => {
        html += `<tr><td>${escapeHtml(r.subject)}</td><td>${escapeHtml(r.topic)}</td><td>${r.easy}</td><td>${r.med}</td><td>${r.hard}</td><td><strong>${r.total}</strong></td></tr>`;
      });
    html += `</tbody></table>`;

    const allItems = [
      ...CUSTOM_BANK.map((q, cIdx) => ({ q, isCustom: true, cIdx })),
      ...BUILTIN_BANK.map((q) => ({ q, isCustom: false, cIdx: -1 }))
    ].sort((a, b) =>
      (a.isCustom === b.isCustom ? 0 : a.isCustom ? -1 : 1) ||
      a.q.subject.localeCompare(b.q.subject) ||
      a.q.topic.localeCompare(b.q.topic)
    );

    html += `<div style="margin-top:10px;">`;
    html += `<input type="text" id="manageFilter" placeholder="Filter MCQs by subject, topic, difficulty, or question text..." value="${escapeHtml(prevFilter)}" style="width:100%; box-sizing:border-box; margin-bottom:6px; padding:4px 6px;">`;
    html += `<div id="manageListWrap" style="max-height:240px; overflow-y:auto; border:1px solid #999;">`;
    html += `<table class="cbnet-table" style="margin:0;"><thead><tr><th>Source</th><th>Topic</th><th>Diff</th><th>Question</th><th style="text-align:center;">Remove</th></tr></thead><tbody>`;
    allItems.forEach((it, itemIdx) => {
      const text = it.q.question.length > 90 ? it.q.question.slice(0, 90) + "..." : it.q.question;
      const searchTxt = `${it.q.subject} ${it.q.topic} ${it.q.difficulty} ${it.q.question}`.toLowerCase();
      html += `<tr data-search="${escapeHtml(searchTxt)}"><td>${it.isCustom ? "Custom" : "Built-in"}</td><td>${escapeHtml(it.q.topic)}</td><td>${escapeHtml(it.q.difficulty)}</td><td title="${escapeHtml(it.q.question)}">${escapeHtml(text)}</td><td style="text-align:center;"><button type="button" class="btn-del-item" data-item-idx="${itemIdx}" title="Remove this MCQ" style="cursor:pointer; color:#a00; font-weight:bold; padding:0 6px;">&times;</button></td></tr>`;
    });
    html += `</tbody></table></div></div>`;

    $("manageSummary").innerHTML = html;

    const newWrap = $("manageListWrap");
    if (newWrap && prevScroll > 0) newWrap.scrollTop = prevScroll;

    const filterInput = $("manageFilter");
    if (filterInput) {
      const applyFilter = () => {
        const term = filterInput.value.trim().toLowerCase();
        $("manageSummary").querySelectorAll("tr[data-search]").forEach((tr) => {
          tr.style.display = !term || tr.dataset.search.includes(term) ? "" : "none";
        });
      };
      filterInput.addEventListener("input", applyFilter);
      if (prevFilter) applyFilter();
    }

    const restoreBtn = $("btnRestoreHidden");
    if (restoreBtn) {
      restoreBtn.addEventListener("click", () => {
        if (!confirm(`Restore all ${hiddenCount} hidden built-in MCQ(s)?`)) return;
        localStorage.removeItem(HIDDEN_KEY);
        loadBanks();
        if (typeof initMenu === "function") initMenu();
        renderManageSummary();
      });
    }

    $("manageSummary").querySelectorAll(".btn-del-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        const it = allItems[Number(btn.dataset.itemIdx)];
        if (!it) return;
        if (it.isCustom) {
          if (!confirm(`Delete this browser-imported MCQ?\n\n"${it.q.question.slice(0, 120)}"`)) return;
          CUSTOM_BANK.splice(it.cIdx, 1);
          localStorage.setItem(CUSTOM_KEY, JSON.stringify(CUSTOM_BANK));
        } else {
          if (!confirm(`Hide this built-in MCQ in this browser?\n(To remove it permanently from GitHub/disk, click Export Full Bank or delete it in data/*.js.)\n\n"${it.q.question.slice(0, 120)}"`)) return;
          saveHiddenBuiltins([...getHiddenBuiltins(), qKey(it.q)]);
        }
        loadBanks();
        if (typeof initMenu === "function") initMenu();
        renderManageSummary();
      });
    });
  }

  function bindEvents() {
    document.querySelectorAll('input[name="testMode"]').forEach((r) => {
      r.addEventListener("change", () => {
        $("inputDuration").disabled = !(r.value === "test" && r.checked);
      });
    });

    $("selectSubject").addEventListener("change", () => {
      refreshHeaderSubject($("selectSubject").value === "Mathematics" ? "Mathematics" : "Physics");
      refreshTopicDropdown();
      refreshSubtopicChapterFilter();
    });

    $("selectTopic").addEventListener("change", refreshDifficultyCounts);

    ["countEasy", "countMedium", "countHard"].forEach((id) => {
      $(id).addEventListener("input", () => {
        const pool = getFilteredPoolForMenu();
        const map = { countEasy: "Easy", countMedium: "Medium", countHard: "Hard" };
        clampInput(id, pool.filter((q) => q.difficulty === map[id]).length);
        updateSelectedTotal();
      });
    });

    $("btnSelectAll").addEventListener("click", () => {
      $("toggleTopicMix").checked = false;
      $("topicMixPanel").classList.add("hidden");
      $("toggleSubtopicMix").checked = false;
      $("subtopicMixPanel").classList.add("hidden");
      const pool = getFilteredPoolForMenu();
      $("countEasy").value = pool.filter((q) => q.difficulty === "Easy").length;
      $("countMedium").value = pool.filter((q) => q.difficulty === "Medium").length;
      $("countHard").value = pool.filter((q) => q.difficulty === "Hard").length;
      updateSelectedTotal();
    });

    $("btnQuick25").addEventListener("click", () => {
      $("toggleTopicMix").checked = false;
      $("topicMixPanel").classList.add("hidden");
      $("toggleSubtopicMix").checked = false;
      $("subtopicMixPanel").classList.add("hidden");
      const pool = getFilteredPoolForMenu();
      $("countEasy").value = Math.min(10, pool.filter((q) => q.difficulty === "Easy").length);
      $("countMedium").value = Math.min(10, pool.filter((q) => q.difficulty === "Medium").length);
      $("countHard").value = Math.min(5, pool.filter((q) => q.difficulty === "Hard").length);
      updateSelectedTotal();
    });

    /* Topic Mix Toggle & Buttons */
    $("toggleTopicMix").addEventListener("change", (e) => {
      if (e.target.checked) {
        $("toggleSubtopicMix").checked = false;
        $("subtopicMixPanel").classList.add("hidden");
      }
      $("topicMixPanel").classList.toggle("hidden", !e.target.checked);
      if (e.target.checked) renderTopicMixList();
    });

    $("btnTopicZero").addEventListener("click", () => {
      document.querySelectorAll(".topic-count-input").forEach((el) => (el.value = 0));
      updateTopicMixTotal();
    });
    $("btnTopicFive").addEventListener("click", () => {
      document.querySelectorAll(".topic-count-input").forEach((el) => { el.value = Math.min(5, parseInt(el.max, 10) || 0); });
      updateTopicMixTotal();
    });
    $("btnTopicMax").addEventListener("click", () => {
      document.querySelectorAll(".topic-count-input").forEach((el) => (el.value = el.max));
      updateTopicMixTotal();
    });

    /* Subtopic Mix Toggle, Filters & Buttons */
    $("toggleSubtopicMix").addEventListener("change", (e) => {
      if (e.target.checked) {
        $("toggleTopicMix").checked = false;
        $("topicMixPanel").classList.add("hidden");
      }
      $("subtopicMixPanel").classList.toggle("hidden", !e.target.checked);
      if (e.target.checked) refreshSubtopicChapterFilter();
    });

    $("subtopicChapterFilter").addEventListener("change", renderSubtopicMixList);
    $("subtopicSearch").addEventListener("input", renderSubtopicMixList);

    $("btnSubtopicZero").addEventListener("click", () => {
      subtopicCounts.forEach((_, key) => subtopicCounts.set(key, 0));
      renderSubtopicMixList();
    });
    $("btnSubtopicFive").addEventListener("click", () => {
      getVisibleSubtopicGroups().forEach((g) => {
        subtopicCounts.set(g.key, Math.min(5, g.items.length));
      });
      renderSubtopicMixList();
    });
    $("btnSubtopicMax").addEventListener("click", () => {
      getVisibleSubtopicGroups().forEach((g) => {
        subtopicCounts.set(g.key, g.items.length);
      });
      renderSubtopicMixList();
    });

    $("btnStart").addEventListener("click", startExam);
    $("btnNavPopup").addEventListener("click", openNavPopup);
    $("btnCheckAnswer").addEventListener("click", () => {
      if (!exam || exam.mode !== "practice") return;
      exam.states[exam.currentIndex].checked = true;
      renderCurrentQuestion();
    });

    $("tbSave").addEventListener("click", saveCurrentAnswer);
    $("tbNext").addEventListener("click", () => { if (exam && exam.currentIndex < exam.questions.length - 1) { exam.currentIndex++; renderCurrentQuestion(); } });
    $("tbPrev").addEventListener("click", () => { if (exam && exam.currentIndex > 0) { exam.currentIndex--; renderCurrentQuestion(); } });
    $("tbReview").addEventListener("click", toggleReviewCurrent);
    $("tbNextSec").addEventListener("click", () => jumpToSection(1));
    $("tbPrevSec").addEventListener("click", () => jumpToSection(-1));
    $("tbFirst").addEventListener("click", () => { if (exam) { exam.currentIndex = 0; renderCurrentQuestion(); } });
    $("tbLast").addEventListener("click", () => { if (exam) { exam.currentIndex = exam.questions.length - 1; renderCurrentQuestion(); } });
    $("tbHelp").addEventListener("click", () => openModal("modalHelp"));
    $("linkFinishTest").addEventListener("click", (e) => { e.preventDefault(); finishExam(false); });

    document.querySelectorAll(".filter-pills .pill").forEach((p) => {
      p.addEventListener("click", () => {
        document.querySelectorAll(".filter-pills .pill").forEach((x) => x.classList.remove("active"));
        p.classList.add("active");
        renderResultReview(p.dataset.filter);
      });
    });
    $("btnPrintResults").addEventListener("click", () => window.print());
    $("btnBackToMenu").addEventListener("click", () => { stopTimers(); exam = null; initMenu(); showView("viewMenu"); });

    $("linkGoMain").addEventListener("click", (e) => {
      e.preventDefault();
      if (exam && $("viewExam").classList.contains("active") && !confirm("Leave the active test and return to Main Menu?")) return;
      stopTimers(); exam = null; initMenu(); showView("viewMenu");
    });
    $("linkAdmin").addEventListener("click", (e) => { e.preventDefault(); openAdminModal(); });

    document.querySelectorAll("[data-close]").forEach((btn) => btn.addEventListener("click", () => closeModal(btn.dataset.close)));
    document.querySelectorAll(".modal-overlay").forEach((ov) => ov.addEventListener("click", (e) => { if (e.target === ov) ov.classList.add("hidden"); }));

    document.querySelectorAll(".tab-btn").forEach((tb) => {
      tb.addEventListener("click", () => {
        document.querySelectorAll(".tab-btn").forEach((x) => x.classList.remove("active"));
        document.querySelectorAll(".tab-pane").forEach((x) => x.classList.remove("active"));
        tb.classList.add("active");
        $(tb.dataset.tab).classList.add("active");
        if (tb.dataset.tab === "tabManage") renderManageSummary();
      });
    });

    $("impFile").addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => { $("impJsonText").value = reader.result; };
      reader.readAsText(file);
    });

    $("btnDoImport").addEventListener("click", () => {
      const status = $("impStatus");
      try {
        const items = parseImportPayload($("impJsonText").value);
        if (!items.length) { status.textContent = "No valid MCQs found in JSON."; return; }
        CUSTOM_BANK.push(...items);
        if (saveCustomBank()) {
          FULL_BANK = [...BUILTIN_BANK, ...CUSTOM_BANK];
          initMenu();
          renderManageSummary();
          status.textContent = `Imported ${items.length} MCQs into browser storage!`;
        }
      } catch (err) {
        status.textContent = `Invalid JSON: ${err.message}`;
      }
    });

    $("btnDownloadJs").addEventListener("click", () => {
      const status = $("impStatus");
      try {
        const items = parseImportPayload($("impJsonText").value);
        if (!items.length) { status.textContent = "Paste or upload valid JSON first."; return; }
        const label = $("impTopic").value.trim() || "Imported Topic";
        const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "topic";
        const subjPrefix = $("impSubject").value === "Physics" ? "physics" : "math";
        downloadFile(`${subjPrefix}-${slug}.js`, makeDataJsContent(label, $("impSubject").value, items), "application/javascript");
        status.textContent = `Downloaded ${subjPrefix}-${slug}.js (${items.length} MCQs). Drop it into data/ and add a <script> tag in index.html.`;
      } catch (err) {
        status.textContent = `Invalid JSON: ${err.message}`;
      }
    });

    $("btnAddSingle").addEventListener("click", () => {
      const q = $("sQuestion").value.trim();
      const opts = [$("sOpt0").value.trim(), $("sOpt1").value.trim(), $("sOpt2").value.trim(), $("sOpt3").value.trim()];
      const status = $("singleStatus");
      if (!q || opts.some((o) => !o)) { status.textContent = "Fill question text and all 4 options."; return; }
      const item = normalizeItem({
        id: `single_${Date.now()}`,
        subject: $("sSubject").value,
        topic: $("sTopic").value.trim() || "General",
        difficulty: $("sDiff").value,
        question: q,
        options: opts,
        answer: parseInt($("sAnswer").value, 10)
      }, 0);
      CUSTOM_BANK.push(item);
      if (saveCustomBank()) {
        FULL_BANK = [...BUILTIN_BANK, ...CUSTOM_BANK];
        initMenu();
        renderManageSummary();
        $("sQuestion").value = "";
        ["sOpt0", "sOpt1", "sOpt2", "sOpt3"].forEach((id) => ($(id).value = ""));
        status.textContent = "Saved MCQ to browser bank!";
      }
    });

    $("btnExportJson").addEventListener("click", () => {
      downloadFile("cbnet-full-bank.json", JSON.stringify(FULL_BANK, null, 2), "application/json");
    });
    $("btnExportFullJs").addEventListener("click", () => {
      downloadFile("cbnet-full-bank.js", makeDataJsContent("Full Exported Bank", "Both", FULL_BANK), "application/javascript");
    });
    $("btnClearCustom").addEventListener("click", () => {
      if (!confirm("Remove all browser-imported MCQs? Built-in data/*.js files will remain.")) return;
      CUSTOM_BANK = [];
      localStorage.removeItem(CUSTOM_KEY);
      FULL_BANK = [...BUILTIN_BANK];
      initMenu();
      renderManageSummary();
    });

    document.addEventListener("keydown", (e) => {
      if (["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;
      if (e.key === "Escape") { document.querySelectorAll(".modal-overlay").forEach((m) => m.classList.add("hidden")); return; }
      if (!$("viewExam").classList.contains("active") || !exam) return;
      if (!$("modalNav").classList.contains("hidden") || !$("modalHelp").classList.contains("hidden") || !$("modalAdmin").classList.contains("hidden")) return;
      const k = e.key.toLowerCase();
      if (["1", "2", "3", "4"].includes(k)) selectOption(parseInt(k, 10) - 1);
      else if (["a", "b", "c", "d"].includes(k)) selectOption(k.charCodeAt(0) - 97);
      else if (k === "s") saveCurrentAnswer();
      else if (k === "r") toggleReviewCurrent();
      else if (e.key === "ArrowRight") $("tbNext").click();
      else if (e.key === "ArrowLeft") $("tbPrev").click();
    });
  }

  buildClockTicks();
  bindEvents();
  initMenu();
})();
