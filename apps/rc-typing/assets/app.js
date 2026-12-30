// rc-typing Standalone HTML Client Application Logic

let engine = null;
let currentSession = null;
let currentPassage = null;
let keyEvents = [];
let typedChars = [];
let isTestActive = false;
let isSubmitting = false;
let startTime = null;
let liveInterval = null;
let latestCertificate = null;
let lastScrolledTargetY = null;
let lastScrollTriggerTime = 0;
let charElements = [];
let cachedDockHeight = 0;
const reducedMotionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
let cachedPrefersReducedMotion = Boolean(reducedMotionQuery && reducedMotionQuery.matches);

if (reducedMotionQuery) {
  const onMotionChange = (e) => { cachedPrefersReducedMotion = Boolean(e.matches); };
  if (typeof reducedMotionQuery.addEventListener === 'function') {
    reducedMotionQuery.addEventListener('change', onMotionChange);
  } else if (typeof reducedMotionQuery.addListener === 'function') {
    reducedMotionQuery.addListener(onMotionChange);
  }
}

function updateCachedDockHeight() {
  const dock = document.getElementById('test-stats-dock');
  cachedDockHeight = dock && !dock.hidden ? dock.getBoundingClientRect().height : 0;
}

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// DOM Elements
const fileExplorerSidebar = document.getElementById('file-explorer-sidebar');
const categoryDropdown = document.getElementById('category-dropdown');
const categoryDropdownBtn = document.getElementById('category-dropdown-btn');
const categoryDropdownLabel = document.getElementById('category-dropdown-label');
const categoryDropdownPanel = document.getElementById('category-dropdown-panel');
const categorySearchInput = document.getElementById('category-search-input');
const categoryDropdownList = document.getElementById('category-dropdown-list');
const categoryDropdownEmpty = document.getElementById('category-dropdown-empty');
const newPassageBtn = document.getElementById('new-passage-btn');
const typingViewport = document.getElementById('typing-viewport');
const passageContainer = document.getElementById('passage-container');
const typingInput = document.getElementById('typing-mobile-input');
const passageTitle = document.getElementById('passage-title');
const passageLicense = document.getElementById('passage-license');
const focusHint = document.getElementById('focus-hint');
const liveWpm = document.getElementById('live-wpm');
const liveAcc = document.getElementById('live-accuracy');
const liveTime = document.getElementById('live-time');

const CATEGORY_OPTIONS = [
  { category: 'conversational', language: null, label: 'Conversation', keywords: 'chat dialogue' },
  { category: 'reading', language: null, label: 'Encyclopedia', keywords: 'reading articles wiki' },
  { category: 'formal', language: null, label: 'Legal', keywords: 'formal law contract' },
  { category: 'prose', language: null, label: 'Literature', keywords: 'prose fiction novel' },
  { category: 'code', language: 'python', label: 'Programming · Python', keywords: 'code py' },
  { category: 'code', language: 'powershell', label: 'Programming · PowerShell', keywords: 'code ps1 shell' },
  { category: 'code', language: 'cpp', label: 'Programming · C++', keywords: 'code cpp' },
  { category: 'code', language: 'csharp', label: 'Programming · C#', keywords: 'code csharp cs dotnet' },
  { category: 'code', language: 'javascript', label: 'Programming · JavaScript', keywords: 'code js' },
  { category: 'code', language: 'typescript', label: 'Programming · TypeScript', keywords: 'code ts' },
  { category: 'code', language: 'sql', label: 'Programming · SQL', keywords: 'code database query' },
  { category: 'technical', language: null, label: 'Scientific', keywords: 'technical stem science' }
];

let selectedCategory = 'prose';
let selectedLanguage = 'python';
let isCategoryDropdownOpen = false;
let filteredCategoryOptions = CATEGORY_OPTIONS.slice();

function isSelectedCategoryOption(opt) {
  if (opt.category !== selectedCategory) return false;
  return opt.category === 'code' ? opt.language === selectedLanguage : true;
}

function getSelectedCategoryLabel() {
  const match = CATEGORY_OPTIONS.find(isSelectedCategoryOption);
  return match ? match.label : 'Literature';
}

function renderCategoryOptions(query = '') {
  if (!categoryDropdownList || !categoryDropdownEmpty) return;
  const q = String(query || '').trim().toLowerCase();
  filteredCategoryOptions = CATEGORY_OPTIONS.filter((opt) => {
    if (!q) return true;
    return opt.label.toLowerCase().includes(q)
      || opt.category.toLowerCase().includes(q)
      || (opt.language && opt.language.toLowerCase().includes(q))
      || (opt.keywords && opt.keywords.toLowerCase().includes(q));
  });

  categoryDropdownList.innerHTML = '';
  categoryDropdownEmpty.hidden = filteredCategoryOptions.length > 0;

  filteredCategoryOptions.forEach((opt) => {
    const li = document.createElement('li');
    const active = isSelectedCategoryOption(opt);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'category-dropdown-option' + (active ? ' active' : '');
    btn.setAttribute('role', 'option');
    btn.setAttribute('aria-selected', String(active));
    btn.textContent = opt.label;
    btn.addEventListener('click', () => selectCategoryOption(opt));
    li.appendChild(btn);
    categoryDropdownList.appendChild(li);
  });
}

function syncCategoryMenuUI() {
  if (categoryDropdownLabel) {
    categoryDropdownLabel.textContent = getSelectedCategoryLabel();
  }
  if (categoryDropdownBtn) {
    categoryDropdownBtn.setAttribute('aria-expanded', String(isCategoryDropdownOpen));
  }
  if (categoryDropdownPanel) {
    categoryDropdownPanel.hidden = !isCategoryDropdownOpen;
  }
}

function openCategoryDropdown() {
  isCategoryDropdownOpen = true;
  if (categorySearchInput) categorySearchInput.value = '';
  renderCategoryOptions('');
  syncCategoryMenuUI();
  if (categorySearchInput) categorySearchInput.focus();
}

function closeCategoryDropdown() {
  if (!isCategoryDropdownOpen) return;
  isCategoryDropdownOpen = false;
  syncCategoryMenuUI();
}

const _corpusCatLoads = new Map();
function ensureCorpusCategory(category) {
  const cat = String(category || 'prose').toLowerCase();
  if (window.RC_TYPING_CORPUS_BY_CAT && window.RC_TYPING_CORPUS_BY_CAT[cat]) {
    if (engine && typeof engine.addPassages === 'function') {
      engine.addPassages(window.RC_TYPING_CORPUS_BY_CAT[cat]);
    }
    return Promise.resolve();
  }
  if (_corpusCatLoads.has(cat)) return _corpusCatLoads.get(cat);
  const p = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = `./assets/corpus-${encodeURIComponent(cat)}.js`;
    s.async = true;
    s.onload = () => {
      const items = window.RC_TYPING_CORPUS_BY_CAT && window.RC_TYPING_CORPUS_BY_CAT[cat];
      if (items && engine && typeof engine.addPassages === 'function') {
        engine.addPassages(items);
      }
      resolve();
    };
    s.onerror = () => {
      _corpusCatLoads.delete(cat);
      reject(new Error(`Failed to load corpus category '${cat}'`));
    };
    document.head.appendChild(s);
  });
  _corpusCatLoads.set(cat, p);
  return p;
}

function selectCategoryOption(opt) {
  selectedCategory = opt.category;
  if (opt.category === 'code' && opt.language) {
    selectedLanguage = opt.language;
  }
  closeCategoryDropdown();
  syncCategoryMenuUI();
  ensureCorpusCategory(selectedCategory)
    .then(() => { loadNewPassage(); })
    .catch((err) => {
      passageTitle.innerText = 'Error loading passage category';
      console.error(err);
    });
}

// Modal Elements
const certModal = document.getElementById('cert-modal');
const closeModalBtn = document.getElementById('close-modal-btn');
const downloadCertBtn = document.getElementById('download-cert-btn');
const viewInVerifierBtn = document.getElementById('view-in-verifier-btn');

// --- Initialization ---
document.addEventListener('DOMContentLoaded', () => {
  engine = new window.RCEngine.RCTypingEngine({
    passages: Array.isArray(window.RC_TYPING_CORPUS) ? window.RC_TYPING_CORPUS : []
  });

  setupTabs();
  setupSettings();
  loadSettings();
  setupTypingThoughts();
  renderCategoryOptions('');
  syncCategoryMenuUI();
  loadNewPassage();

  if (categoryDropdownBtn) {
    categoryDropdownBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (isCategoryDropdownOpen) closeCategoryDropdown();
      else openCategoryDropdown();
    });
  }

  if (categorySearchInput) {
    categorySearchInput.addEventListener('input', () => {
      renderCategoryOptions(categorySearchInput.value);
    });
    categorySearchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeCategoryDropdown();
        categoryDropdownBtn?.focus();
      } else if (e.key === 'Enter' && filteredCategoryOptions.length > 0) {
        e.preventDefault();
        selectCategoryOption(filteredCategoryOptions[0]);
      }
    });
  }

  document.addEventListener('click', (e) => {
    if (isCategoryDropdownOpen && categoryDropdown && !categoryDropdown.contains(e.target)) {
      closeCategoryDropdown();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isCategoryDropdownOpen) {
      closeCategoryDropdown();
      categoryDropdownBtn?.focus();
    }
  });

  newPassageBtn.addEventListener('click', loadNewPassage);

  if (typingInput) {
    passageContainer?.addEventListener('click', () => { focusTypingInput(); });
    typingInput.addEventListener('keydown', handleKeyDown);
    typingInput.addEventListener('keyup', handleKeyUp);
    typingInput.addEventListener('input', handleMobileInput);
    typingInput.addEventListener('compositionend', (e) => {
      if (!currentPassage || isSubmitting) { typingInput.value = '\u200B'; return; }
      const committed = String(e.data || typingInput.value || '').replace(/\u200B/g, '');
      for (const ch of committed) {
        processTypedKey(ch === '\n' ? 'Enter' : ch, e.isTrusted);
      }
      typingInput.value = '\u200B';
    });
    typingInput.addEventListener('focus', () => {
      if (!typingInput.value) typingInput.value = '\u200B';
      focusHint.innerText = 'Listening for keystrokes...';
    });
    typingInput.addEventListener('blur', () => { if (!isTestActive) focusHint.innerText = 'Click inside or start typing to begin test'; });
    typingViewport.addEventListener('focus', () => { focusTypingInput(); });
  } else {
    passageContainer?.addEventListener('click', () => { focusTypingInput(); });
    typingViewport.addEventListener('click', () => { focusTypingInput(); });
    typingViewport.addEventListener('keydown', handleKeyDown);
    typingViewport.addEventListener('keyup', handleKeyUp);
    typingViewport.addEventListener('focus', () => { focusHint.innerText = 'Listening for keystrokes...'; });
    typingViewport.addEventListener('blur', () => { if (!isTestActive) focusHint.innerText = 'Click inside or start typing to begin test'; });
  }

  closeModalBtn.addEventListener('click', () => certModal.classList.remove('open'));
  downloadCertBtn.addEventListener('click', downloadCurrentCertificate);
  viewInVerifierBtn.addEventListener('click', openCurrentInVerifier);

  document.addEventListener('keydown', (e) => {
    const testTabActive = document.getElementById('tab-test')?.classList.contains('active');
    if (!testTabActive) return;
    if (handleNewPassageShortcut(e)) return;
    if (typingViewport.contains(e.target)) return;
    if (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(e.target?.tagName)) return;
    if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'Backspace' || e.key === 'Enter' || e.key === 'Tab' || e.key.length === 1)) {
      focusTypingInput();
      handleKeyDown(e);
    }
  });

  updateCachedDockHeight();
  window.addEventListener('resize', updateCachedDockHeight);

  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => {
      updateCachedDockHeight();
      if (isTestActive && !isSubmitting) scrollToCurrentUnderline();
    });
  }

  setupVerifierTab();
});

// --- Tab Navigation ---
function switchTab(targetTab) {
  resetTestState();
  if (currentPassage) {
    renderPassageText(currentPassage.text);
    focusHint.innerText = 'Click inside or start typing to begin test';
  }
  resetThoughtComposerTimer();

  document.querySelectorAll('.toolbar-icon-btn[data-tab]').forEach(b => {
    const isActive = b.dataset.tab === targetTab;
    b.classList.toggle('active', isActive);
    b.setAttribute('aria-pressed', String(isActive));
    if (isActive) {
      b.setAttribute('aria-current', 'page');
    } else {
      b.removeAttribute('aria-current');
    }
  });
  document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));

  document.getElementById(`tab-${targetTab}`)?.classList.add('active');

  const isTest = targetTab === 'test';
  if (!isTest) closeCategoryDropdown();
  if (categoryDropdown) categoryDropdown.hidden = !isTest;
  const newTestWrap = document.getElementById('new-test-wrap');
  if (newTestWrap) newTestWrap.hidden = !isTest;

  const testDock = document.getElementById('test-stats-dock');
  if (testDock) {
    testDock.classList.toggle('active', isTest);
    testDock.hidden = !isTest;
  }
  updateCachedDockHeight();
  document.documentElement.classList.toggle('test-tab-active', isTest);
  document.body.classList.toggle('test-tab-active', isTest);

  const isThoughts = targetTab === 'thoughts';
  if (fileExplorerSidebar) {
    fileExplorerSidebar.hidden = !isThoughts;
  }
  const thoughtsDock = document.getElementById('thoughts-stats-dock');
  if (thoughtsDock) {
    thoughtsDock.classList.toggle('active', isThoughts);
    thoughtsDock.hidden = !isThoughts;
  }
  document.documentElement.classList.toggle('thoughts-tab-active', isThoughts);
  document.body.classList.toggle('thoughts-tab-active', isThoughts);

  if (isThoughts) {
    loadFiles();
    const vaultStatus = engine.getDataVaultStatus();
    if (vaultStatus.unlocked) {
      document.getElementById('thought-input')?.focus();
    } else {
      document.getElementById('file-vault-passphrase')?.focus();
    }
  }
  if (targetTab === 'settings') {
    loadSettings();
    loadStats();
  }
}

function setupTabs() {
  document.querySelectorAll('.toolbar-icon-btn[data-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      const nextTab = btn.classList.contains('active') ? 'test' : btn.dataset.tab;
      switchTab(nextTab);
    });
  });
}

// --- Session & Passage Loading ---
function focusTypingInput() {
  const target = typingInput || typingViewport;
  if (!target) return;
  target.focus({ preventScroll: true });
}

async function loadNewPassage() {
  resetTestState();
  const category = selectedCategory;
  const language = category === 'code' ? selectedLanguage : null;

  try {
    await ensureCorpusCategory(category);
    const data = engine.startSession(category, language);
    currentSession = data.session_id;
    currentPassage = data.passage;

    passageTitle.innerText = `${currentPassage.title} (${currentPassage.difficulty})`;
    passageLicense.innerText = `License: ${currentPassage.license} | ${currentPassage.source}`;

    renderPassageText(currentPassage.text);
    if (window.self === window.top || document.hasFocus()) {
      focusTypingInput();
    }
  } catch (err) {
    currentSession = null;
    currentPassage = null;
    passageTitle.innerText = 'Error loading passage';
    console.error(err);
  }
}

function handleNewPassageShortcut(e) {
  const hasModifier = (e.ctrlKey && !e.metaKey) || (e.metaKey && !e.ctrlKey);
  const isEnter = e.key === 'Enter' || e.code === 'Enter' || e.code === 'NumpadEnter';
  if (hasModifier && !e.altKey && !e.shiftKey && isEnter) {
    e.preventDefault();
    if (e.stopPropagation) e.stopPropagation();
    certModal.classList.remove('open');
    loadNewPassage();
    return true;
  }
  return false;
}

function resetTestState() {
  isTestActive = false;
  isSubmitting = false;
  startTime = null;
  keyEvents = [];
  typedChars = [];
  if (liveInterval) {
    clearInterval(liveInterval);
    liveInterval = null;
  }
  liveWpm.innerText = '0';
  liveAcc.innerText = '100%';
  liveTime.innerText = '0.0s';
  if (typingInput) typingInput.value = '';
  lastScrolledTargetY = null;
  lastScrollTriggerTime = 0;
}

function renderPassageText(text) {
  typingViewport.innerHTML = '';
  charElements = new Array(text.length);
  const frag = document.createDocumentFragment();
  for (let i = 0; i < text.length; i++) {
    const span = document.createElement('span');
    span.className = i === 0 ? 'char current' : 'char';
    span.textContent = text[i];
    charElements[i] = span;
    frag.appendChild(span);
  }
  typingViewport.appendChild(frag);
}

function scrollToCurrentUnderline() {
  if (!isTestActive || isSubmitting || !currentPassage) return;
  if (typedChars.length === 0 || typedChars.length >= currentPassage.text.length) return;

  const currentChar = charElements[typedChars.length];
  if (!currentChar) return;

  const rect = currentChar.getBoundingClientRect();
  const viewportHeight = window.visualViewport ? window.visualViewport.height : window.innerHeight;
  const usableHeight = Math.max(120, viewportHeight - cachedDockHeight);

  const charCenterDocY = window.scrollY + rect.top + rect.height / 2;
  const maxScrollY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  const desiredScrollY = Math.max(0, Math.min(maxScrollY, charCenterDocY - usableHeight / 2));

  if (Math.abs(desiredScrollY - window.scrollY) < 4) return;
  const now = performance.now();
  if (lastScrolledTargetY !== null && Math.abs(desiredScrollY - lastScrolledTargetY) < 4 && (now - lastScrollTriggerTime) < 500) {
    return;
  }

  lastScrolledTargetY = desiredScrollY;
  lastScrollTriggerTime = now;
  window.scrollTo({
    top: desiredScrollY,
    behavior: cachedPrefersReducedMotion ? 'auto' : 'smooth'
  });
}

// --- Keystroke Handling ---
function processTypedKey(key, isTrusted) {
  if (!currentPassage || isSubmitting) return;

  const now = performance.now();
  if (!isTestActive) {
    isTestActive = true;
    startTime = now;
    liveInterval = setInterval(updateLiveStats, 100);
    if (currentSession) {
      engine.markSessionStarted(currentSession);
    }
  }

  const offsetMs = Math.round(now - startTime);
  keyEvents.push({
    t_ms: offsetMs,
    key: key,
    type: 'keydown',
    is_trusted: isTrusted
  });

  const targetText = currentPassage.text;

  if (key === 'Backspace') {
    if (typedChars.length > 0) {
      const idx = typedChars.length - 1;
      typedChars.pop();
      charElements[idx].className = 'char current';
      if (idx + 1 < charElements.length) charElements[idx + 1].classList.remove('current');
      scrollToCurrentUnderline();
    }
    return;
  }

  // Handle character entry
  let charToAdd = null;
  if (key === 'Enter') {
    charToAdd = '\n';
  } else if (key === 'Tab') {
    charToAdd = '    ';
  } else if (key.length === 1) {
    charToAdd = key;
  }

  if (charToAdd !== null) {
    for (let c of charToAdd) {
      const idx = typedChars.length;
      if (idx < targetText.length) {
        typedChars.push(c);
        charElements[idx].classList.remove('current');
        if (c === targetText[idx]) {
          charElements[idx].classList.add('correct');
        } else {
          charElements[idx].classList.add('incorrect');
        }
        if (idx + 1 < charElements.length) {
          charElements[idx + 1].classList.add('current');
        }
      }
    }
    if (typedChars.length < targetText.length) {
      scrollToCurrentUnderline();
    }
  }

  // Check completion
  if (typedChars.length >= targetText.length) {
    finishTest();
  }
}

function handleKeyDown(e) {
  // Shortcut Ctrl/Control/Cmd + Enter for new passage (works even right after submitting)
  if (handleNewPassageShortcut(e)) {
    return;
  }
  if (!currentPassage || isSubmitting) return;

  // Ignore browser/OS modifier shortcuts or modifier-only keys
  if (e.ctrlKey || e.metaKey || e.altKey) {
    return;
  }
  if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(e.key)) {
    return;
  }

  // Defer IME composition / mobile virtual keyboard events to the input handler
  if (e.isComposing || e.key === 'Unidentified' || e.key === 'Process' || e.keyCode === 229) {
    return;
  }

  if (e.key === 'Backspace' || e.key === 'Enter' || e.key === 'Tab' || e.key.length === 1) {
    e.preventDefault();
    processTypedKey(e.key, e.isTrusted);
  }
}

function handleMobileInput(e) {
  if (!typingInput) return;
  if (e.isComposing) return;
  if (!currentPassage || isSubmitting) {
    typingInput.value = '\u200B';
    return;
  }

  const stripped = String(typingInput.value || '').replace(/\u200B/g, '');
  if (e.inputType === 'deleteContentBackward' || (!typingInput.value && !e.data)) {
    processTypedKey('Backspace', e.isTrusted);
  } else if (e.inputType === 'insertLineBreak' || e.inputType === 'insertParagraph') {
    processTypedKey('Enter', e.isTrusted);
  } else {
    const raw = stripped || String(e.data || '').replace(/\u200B/g, '');
    for (const ch of raw) {
      processTypedKey(ch === '\n' ? 'Enter' : ch, e.isTrusted);
    }
  }

  typingInput.value = '\u200B';
}

function handleKeyUp(e) {
  if (!isTestActive || isSubmitting) return;
  if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(e.key)) return;
  const now = performance.now();
  const offsetMs = Math.round(now - startTime);
  keyEvents.push({
    t_ms: offsetMs,
    key: e.key,
    type: 'keyup',
    is_trusted: e.isTrusted
  });
}

function updateLiveStats() {
  if (!startTime || !currentPassage) return;
  const elapsedMs = performance.now() - startTime;
  const elapsedSec = Math.max(0, elapsedMs) / 1000;
  liveTime.innerText = `${elapsedSec.toFixed(1)}s`;

  let correct = 0;
  for (let i = 0; i < typedChars.length; i++) {
    if (typedChars[i] === currentPassage.text[i]) correct++;
  }

  const wpm = elapsedMs > 0 ? Math.round((correct / 5) / (elapsedMs / 60000)) : 0;
  const accuracy = typedChars.length > 0 ? Math.round((correct / typedChars.length) * 100) : 100;

  liveWpm.innerText = wpm;
  liveAcc.innerText = `${accuracy}%`;
}

// --- Finish Test & Issue Certificate ---
function finishTest() {
  if (isSubmitting) return;
  isSubmitting = true;
  updateLiveStats();
  if (liveInterval) {
    clearInterval(liveInterval);
    liveInterval = null;
  }
  isTestActive = false;

  focusHint.innerText = 'Signing keystroke log with Ed25519...';

  try {
    const rawSubjectName = document.getElementById('setting-default-name')?.value?.trim();
    const result = engine.finishSession(currentSession, {
      events: keyEvents,
      subject_name: rawSubjectName || 'Anonymous'
    });

    liveWpm.innerText = Math.round(result.metrics.net_wpm);
    try {
      if (window.parent && window.parent !== window) {
        const targetOrigin = (!window.location.origin || window.location.origin === 'null') ? '*' : window.location.origin;
        window.parent.postMessage({ type: 'carnsi:achievement-event', app: 'rc-typing', event: 'wpm', value: Math.round(result.metrics.net_wpm) }, targetOrigin);
      }
    } catch (_err) { /* ignore */ }
    liveAcc.innerText = `${(result.metrics.accuracy * 100).toFixed(1)}%`;
    liveTime.innerText = `${(result.metrics.duration_ms / 1000).toFixed(1)}s`;
    latestCertificate = result.certificate;
    focusHint.innerText = 'Certificate issued! Press Ctrl + Enter for a new passage.';
    showCertificateModal(result);
  } catch (err) {
    isSubmitting = false;
    focusHint.innerText = `Error issuing certificate: ${err.message}`;
    console.error(err);
  }
}

function showCertificateModal(result) {
  const p = result.certificate.payload;
  document.getElementById('cert-val-subject').innerText = p.subject;
  document.getElementById('cert-val-cat').innerText = p.language ? `${p.category} (${p.language})` : p.category;
  document.getElementById('cert-val-netwpm').innerText = `${p.metrics.net_wpm} WPM`;
  document.getElementById('cert-val-acc').innerText = `${(p.metrics.accuracy * 100).toFixed(1)}%`;
  document.getElementById('cert-val-consistency').innerText = `${Math.round(p.metrics.consistency * 100)}%`;
  document.getElementById('cert-val-duration').innerText = `${(p.metrics.duration_ms / 1000).toFixed(1)}s`;
  document.getElementById('cert-val-id').innerText = p.cert_id;
  document.getElementById('cert-val-issuer').innerText = p.issuer_id;

  const badgeBox = document.getElementById('modal-status-badge');
  badgeBox.innerHTML = `
    <span class="status-badge ${p.integrity === 'clean' ? 'badge-clean' : 'badge-flagged'}">
      Integrity: ${escapeHtml(String(p.integrity || '').toUpperCase())}
    </span>
    <span class="status-badge badge-published badge-ml">
      Registry: ${escapeHtml(String(result.registry_status || '').toUpperCase())}
    </span>
  `;

  certModal.classList.add('open');
}

function downloadCurrentCertificate() {
  if (!latestCertificate) return;
  const str = JSON.stringify(latestCertificate, null, 2);
  const blob = new Blob([str], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `rc-certificate-${latestCertificate.payload.cert_id}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function openCurrentInVerifier() {
  if (!latestCertificate) return;
  certModal.classList.remove('open');
  document.querySelector('[data-tab="settings"]')?.click();
  document.getElementById('cert-json-input').value = JSON.stringify(latestCertificate, null, 2);
  document.getElementById('run-verify-btn').click();
  document.getElementById('verify-certificate-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// --- Verifier Tab ---
const MAX_CERT_FILE_BYTES = 1024 * 1024; // 1 MB

function readCertificateFile(file, textarea) {
  if (!file) return;
  if (file.size > MAX_CERT_FILE_BYTES) {
    window.RCDialog.alert('Certificate file is too large (maximum 1 MB).', { title: 'Certificate Too Large' });
    return;
  }
  const reader = new FileReader();
  reader.onload = (ev) => { textarea.value = ev.target.result; };
  reader.readAsText(file);
}

function setupVerifierTab() {
  const fileInput = document.getElementById('cert-file-input');
  const uploadBtn = document.getElementById('upload-cert-btn');
  const verifyBtn = document.getElementById('run-verify-btn');
  const textarea = document.getElementById('cert-json-input');
  const trustedKeyInput = document.getElementById('cert-trusted-key-input');

  uploadBtn.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    readCertificateFile(file, textarea);
    fileInput.value = '';
  });

  // Support drag-and-drop of .json certificate files onto textarea
  textarea.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  });
  textarea.addEventListener('drop', (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      e.preventDefault();
      readCertificateFile(file, textarea);
    }
  });

  verifyBtn.addEventListener('click', () => {
    const raw = textarea.value.trim();
    if (!raw) return;
    if (raw.length > MAX_CERT_FILE_BYTES) {
      window.RCDialog.alert('Certificate JSON is too large (maximum 1 MB).', { title: 'Certificate Too Large' });
      return;
    }

    let envelope;
    try {
      envelope = JSON.parse(raw);
    } catch (err) {
      window.RCDialog.alert('Invalid JSON: ' + err.message, { title: 'Invalid JSON' });
      return;
    }

    const trustedKey = trustedKeyInput ? trustedKeyInput.value.trim() : '';
    try {
      const data = engine.verifyCertificate(envelope, {
        trustedPublicKeys: trustedKey ? [trustedKey] : []
      });
      displayVerificationReport(data, envelope);
    } catch (err) {
      window.RCDialog.alert('Verification error: ' + err.message, { title: 'Verification Error' });
    }
  });
}

function displayVerificationReport(report, envelope) {
  const container = document.getElementById('verify-results');
  const badge = document.getElementById('verify-badge-container');
  const tbody = document.querySelector('#verify-details-table tbody');

  container.hidden = false;
  if (!report.valid) {
    badge.innerHTML = `<span class="status-badge badge-invalid badge-lg">&#10008; INVALID OR UNTRUSTED CERTIFICATE</span>`;
  } else if (report.trust_tier === 'trusted') {
    badge.innerHTML = `<span class="status-badge badge-clean badge-lg">&#10004; VALID &amp; TRUSTED ISSUER SIGNATURE</span>`;
  } else if (report.trust_tier === 'local_self_signed') {
    badge.innerHTML = `<span class="status-badge badge-published badge-lg">&#10004; VALID (LOCAL SELF-SIGNED KEY + LOG)</span>`;
  } else {
    badge.innerHTML = `<span class="status-badge badge-flagged badge-lg">&#9888; MATHEMATICALLY VALID &mdash; UNTRUSTED / SELF-SIGNED ISSUER</span>`;
  }

  const p = (envelope && typeof envelope === 'object' && envelope.payload && typeof envelope.payload === 'object') ? envelope.payload : {};
  const m = (p.metrics && typeof p.metrics === 'object') ? p.metrics : {};

  tbody.innerHTML = `
    <tr><td><strong>Status</strong></td><td>${escapeHtml(report.status)}</td></tr>
    <tr><td><strong>Trust Tier</strong></td><td><code>${escapeHtml(report.trust_tier || 'unverified')}</code></td></tr>
    <tr><td><strong>Subject Name</strong></td><td>${escapeHtml(p.subject || '-')} <em>(self-asserted)</em></td></tr>
    <tr><td><strong>Category</strong></td><td>${escapeHtml(p.category || '-')} ${p.language ? `(${escapeHtml(p.language)})` : ''}</td></tr>
    <tr><td><strong>Net Speed</strong></td><td><strong>${escapeHtml(m.net_wpm ?? '-')} WPM</strong></td></tr>
    <tr><td><strong>Accuracy</strong></td><td>${m.accuracy != null ? escapeHtml((Number(m.accuracy) * 100).toFixed(1) + '%') : '-'}</td></tr>
    <tr><td><strong>Consistency</strong></td><td>${m.consistency != null ? escapeHtml(Math.round(Number(m.consistency) * 100) + '%') : '-'}</td></tr>
    <tr><td><strong>Duration</strong></td><td>${m.duration_ms != null ? escapeHtml((Number(m.duration_ms) / 1000).toFixed(1) + 's') : '-'}</td></tr>
    <tr><td><strong>Integrity Heuristic</strong></td><td>${escapeHtml(p.integrity || '-')}</td></tr>
    <tr><td><strong>Certificate ID</strong></td><td><code>${escapeHtml(p.cert_id || '-')}</code></td></tr>
    <tr><td><strong>Issuer Key ID</strong></td><td><code>${escapeHtml(p.issuer_id || '-')}</code></td></tr>
    <tr><td><strong>Details</strong></td><td>${escapeHtml(report.details)}</td></tr>
    <tr><td><strong>Trust Notice</strong></td><td>${escapeHtml(report.disclaimer || '')}</td></tr>
  `;
}

// --- Stats Tab ---
function loadStats() {
  const container = document.getElementById('stats-container');
  try {
    const data = engine.getStats();

    if (data.total_certificates === 0) {
      container.innerHTML = '<p class="text-muted">No completed tests yet. Take your first test in the Typing Test tab!</p>';
      return;
    }

    let rows = '';
    for (let [, s] of Object.entries(data.by_category)) {
      const catLabel = s.language ? `${s.category} / ${s.language}` : s.category;
      rows += `
        <tr>
          <td><strong>${escapeHtml(catLabel)}</strong></td>
          <td data-label="Tests">${escapeHtml(s.tests_completed)}</td>
          <td data-label="Personal Best"><span class="stats-best-wpm">${escapeHtml(s.best_net_wpm)} WPM</span></td>
          <td data-label="Avg Speed">${escapeHtml(s.avg_net_wpm)} WPM</td>
          <td data-label="Avg Accuracy">${escapeHtml((s.avg_accuracy * 100).toFixed(1))}%</td>
        </tr>
      `;
    }

    container.innerHTML = `
      <div class="mb-md"><strong>Total Verified Certificates:</strong> ${escapeHtml(data.total_certificates)}</div>
      <table class="stats-table">
        <thead>
          <tr>
            <th>Category of Thought</th>
            <th>Tests</th>
            <th>Personal Best</th>
            <th>Avg Speed</th>
            <th>Avg Accuracy</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    `;
  } catch (err) {
    container.innerHTML = `<p class="text-error">Error loading stats: ${escapeHtml(err.message)}</p>`;
  }
}

// --- Settings Tab ---
function loadSettings() {
  try {
    const data = engine.getSettings();
    document.getElementById('setting-auto-publish').checked = Boolean(data.publish_to_registry);
    document.getElementById('setting-default-name').value = data.default_cert_name || 'Anonymous';
  } catch (err) {
    console.error('Error loading settings', err);
  }
}

function setupSettings() {
  const saveBtn = document.getElementById('save-settings-btn');
  const statusLbl = document.getElementById('settings-status');

  saveBtn.addEventListener('click', () => {
    const publish = document.getElementById('setting-auto-publish').checked;
    const name = document.getElementById('setting-default-name').value;

    try {
      engine.updateSettings({
        publish_to_registry: publish,
        default_cert_name: name
      });
      statusLbl.style.color = 'var(--correct)';
      statusLbl.innerText = 'Settings saved successfully!';
      setTimeout(() => { statusLbl.innerText = ''; }, 3000);
    } catch (err) {
      statusLbl.style.color = 'var(--error)';
      statusLbl.innerText = `Failed to save settings: ${err.message}`;
    }
  });
}

// --- Typing Thoughts & File Explorer ---
let thoughtStartTime = null;
let thoughtInterval = null;
let activeFolderId = null; // null = root
let fileState = { folders: [], thoughts: [], encryption: null };
const collapsedFolders = new Set();
let draggedThoughtId = null;

function setupTypingThoughts() {
  const input = document.getElementById('thought-input');
  const pushBtn = document.getElementById('push-thought-btn');
  const createFolderBtn = document.getElementById('create-folder-btn');
  const newFolderInput = document.getElementById('new-folder-input');
  const exportZipBtn = document.getElementById('export-files-zip-btn');
  const lockVaultBtn = document.getElementById('lock-vault-btn');
  const vaultPassInput = document.getElementById('file-vault-passphrase');
  const vaultConfirmInput = document.getElementById('file-vault-confirm');
  const vaultSubmitBtn = document.getElementById('file-vault-submit-btn');
  if (!input || !pushBtn) return;

  const submitVaultForm = async () => {
    const statusEl = document.getElementById('file-vault-status');
    const status = engine.getDataVaultStatus();
    const pass = vaultPassInput ? vaultPassInput.value : '';
    const confirmPass = vaultConfirmInput ? vaultConfirmInput.value : '';

    if (vaultSubmitBtn) vaultSubmitBtn.disabled = true;
    if (statusEl) statusEl.innerText = 'Logging in...';
    try {
      if (!status.configured) {
        if (pass.length < 8) {
          throw new Error('Passphrase must be at least 8 characters long.');
        }
        if (pass !== confirmPass) {
          throw new Error('Passphrases do not match.');
        }
        await engine.setupDataVaultAsync(pass);
      } else {
        await engine.unlockDataVaultAsync(pass);
      }
      if (vaultPassInput) vaultPassInput.value = '';
      if (vaultConfirmInput) vaultConfirmInput.value = '';
      if (statusEl) statusEl.innerText = '';
      loadFiles();
      input.focus();
    } catch (err) {
      if (statusEl) statusEl.innerText = err.message;
    } finally {
      if (vaultSubmitBtn) vaultSubmitBtn.disabled = false;
    }
  };

  vaultSubmitBtn?.addEventListener('click', submitVaultForm);
  vaultPassInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submitVaultForm();
    }
  });
  vaultConfirmInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submitVaultForm();
    }
  });

  lockVaultBtn?.addEventListener('click', () => {
    engine.lockDataVault();
    fileState = { folders: [], thoughts: [], encryption: null };
    activeFolderId = null;
    resetThoughtComposerTimer();
    if (input) input.value = '';
    syncFileVaultUI();
  });

  input.addEventListener('keydown', (e) => {
    if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Tab'].includes(e.key)) {
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      pushCurrentThought();
      return;
    }
    if (!thoughtStartTime && (e.key.length === 1 || e.key === 'Backspace')) {
      startThoughtTimer();
    }
  });

  input.addEventListener('input', () => {
    if (!input.value.trim()) {
      resetThoughtComposerTimer();
    } else if (!thoughtStartTime) {
      startThoughtTimer();
    }
    updateThoughtLiveTelemetry();
  });

  pushBtn.addEventListener('click', pushCurrentThought);

  createFolderBtn?.addEventListener('click', createFolder);
  newFolderInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      createFolder();
    }
  });

  exportZipBtn?.addEventListener('click', () => {
    try {
      const zipBytes = engine.exportFilesZip();
      const blob = new Blob([zipBytes], { type: 'application/zip' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'typing-thoughts-files.zip';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      window.RCDialog.alert('Error exporting Files zip: ' + err.message, { title: 'Export Error' });
    }
  });
}

function startThoughtTimer() {
  thoughtStartTime = performance.now();
  if (thoughtInterval) clearInterval(thoughtInterval);
  thoughtInterval = setInterval(updateThoughtLiveTelemetry, 100);
  const hint = document.getElementById('thought-status-hint');
  if (hint) hint.innerText = 'Measuring typing speed... Press Enter to push thought';
}

function resetThoughtComposerTimer() {
  thoughtStartTime = null;
  if (thoughtInterval) {
    clearInterval(thoughtInterval);
    thoughtInterval = null;
  }
  const wpmEl = document.getElementById('thought-live-wpm');
  const timeEl = document.getElementById('thought-live-time');
  const charsEl = document.getElementById('thought-live-chars');
  if (wpmEl) wpmEl.innerText = '0';
  if (timeEl) timeEl.innerText = '0.0s';
  if (charsEl) charsEl.innerText = '0';
}

function updateThoughtLiveTelemetry() {
  const input = document.getElementById('thought-input');
  if (!input) return;
  const text = input.value;
  const charsEl = document.getElementById('thought-live-chars');
  const wpmEl = document.getElementById('thought-live-wpm');
  const timeEl = document.getElementById('thought-live-time');

  if (charsEl) charsEl.innerText = String(text.length);
  if (!thoughtStartTime) return;

  const elapsedMs = Math.max(1, performance.now() - thoughtStartTime);
  const elapsedSec = elapsedMs / 1000;
  const minutes = elapsedMs / 60000;
  const wpm = Math.round((text.length / 5) / minutes);

  if (wpmEl) wpmEl.innerText = String(wpm);
  if (timeEl) timeEl.innerText = `${elapsedSec.toFixed(1)}s`;
}

function pushCurrentThought() {
  const input = document.getElementById('thought-input');
  const filenameInput = document.getElementById('thought-filename-input');
  const hint = document.getElementById('thought-status-hint');
  if (!input) return;

  const content = input.value.trim();
  if (!content) {
    if (hint) hint.innerText = 'Type a thought before pushing.';
    return;
  }

  const durationMs = thoughtStartTime ? Math.max(1, Math.round(performance.now() - thoughtStartTime)) : 500;
  const minutes = durationMs / 60000;
  const wpm = durationMs < 250 ? 0 : Math.round(((content.length / 5) / minutes) * 10) / 10;
  const customFilename = filenameInput ? filenameInput.value.trim() : '';

  try {
    const created = engine.pushThought({
      content,
      duration_ms: durationMs,
      wpm,
      folder_id: activeFolderId,
      filename: customFilename || null
    });

    input.value = '';
    if (filenameInput) filenameInput.value = '';
    resetThoughtComposerTimer();
    if (hint) {
      hint.innerText = `Pushed ${created.filename} (${created.wpm} WPM in ${created.total_time}) - encrypted locally.`;
    }
    loadFiles();
    input.focus();
  } catch (err) {
    if (hint) hint.innerText = `Error saving thought: ${err.message}`;
    console.error(err);
  }
}

function syncFileVaultUI() {
  const status = engine.getDataVaultStatus();
  const vaultPanel = document.getElementById('file-vault-panel');
  const composerCard = document.getElementById('thought-composer-card');
  const filesSection = document.getElementById('files-section');
  const lockVaultBtn = document.getElementById('lock-vault-btn');
  const heading = document.getElementById('file-vault-heading');
  const desc = document.getElementById('file-vault-desc');
  const confirmInput = document.getElementById('file-vault-confirm');
  const submitBtn = document.getElementById('file-vault-submit-btn');
  const tree = document.getElementById('files-explorer-tree');
  const listEl = document.getElementById('files-thoughts-list');

  if (vaultPanel) vaultPanel.hidden = status.unlocked;
  if (composerCard) composerCard.hidden = !status.unlocked;
  if (filesSection) filesSection.hidden = !status.unlocked;
  if (lockVaultBtn) lockVaultBtn.hidden = !status.unlocked;
  const newFolderInput = document.getElementById('new-folder-input');
  const createFolderBtn = document.getElementById('create-folder-btn');
  const exportZipBtn = document.getElementById('export-files-zip-btn');
  if (newFolderInput) newFolderInput.disabled = !status.unlocked;
  if (createFolderBtn) createFolderBtn.disabled = !status.unlocked;
  if (exportZipBtn) exportZipBtn.disabled = !status.unlocked;

  if (!status.unlocked) {
    if (!status.configured) {
      if (heading) heading.innerText = status.has_legacy_data
        ? 'Upgrade & Protect Your File Vault'
        : 'Create Encrypted Vault';
      if (desc) {
        desc.hidden = false;
        desc.innerText = status.has_legacy_data
          ? 'Choose a passphrase (at least 8 characters) to re-encrypt your existing thoughts with an Argon2id-derived AES-256-GCM key and remove the legacy key from browser storage.'
          : 'Choose a password to derive the encryption key.';
      }
      if (confirmInput) confirmInput.hidden = false;
      if (submitBtn) submitBtn.innerText = 'Create & Unlock Vault';
    } else {
      if (heading) heading.innerText = 'Unlock Encrypted Files';
      if (desc) {
        desc.innerText = '';
        desc.hidden = true;
      }
      if (confirmInput) confirmInput.hidden = true;
      if (submitBtn) submitBtn.innerText = 'Unlock Files';
    }
    if (tree) {
      const treeMessage = status.configured
        ? 'Files locked. Enter your password to view files.'
        : 'Vault missing. Type in a password to create a new vault.';
      tree.innerHTML = '';
      const msgEl = document.createElement('p');
      msgEl.className = 'muted-note note-sm';
      msgEl.textContent = treeMessage;
      tree.appendChild(msgEl);
    }
    if (listEl) listEl.innerHTML = '';
  }

  return status;
}

function loadFiles() {
  try {
    const status = syncFileVaultUI();
    if (!status.unlocked) return;

    fileState = engine.getFiles();

    if (activeFolderId && !fileState.folders.some(f => f.id === activeFolderId)) {
      activeFolderId = null;
    }

    renderFileExplorer();
    renderFileThoughts();
  } catch (err) {
    console.error('Failed to load files', err);
  }
}

function createFolder() {
  const input = document.getElementById('new-folder-input');
  if (!input) return;
  const name = input.value.trim();
  if (!name) return;

  try {
    const created = engine.createFolder({
      name,
      parent_id: activeFolderId
    });
    input.value = '';
    activeFolderId = created.id;
    loadFiles();
  } catch (err) {
    window.RCDialog.alert('Could not create folder: ' + err.message, { title: 'Folder Error' });
  }
}

function deleteFolder(folderId) {
  try {
    engine.deleteFolder(folderId);
    if (activeFolderId === folderId) activeFolderId = null;
    loadFiles();
  } catch (err) {
    window.RCDialog.alert('Error deleting folder: ' + err.message, { title: 'Delete Error' });
  }
}

function moveThoughtToFolder(thoughtId, targetFolderId) {
  try {
    const payload = targetFolderId ? { folder_id: targetFolderId } : { move_to_root: true };
    engine.updateThought(thoughtId, payload);
    loadFiles();
  } catch (err) {
    window.RCDialog.alert('Error moving thought: ' + err.message, { title: 'Move Error' });
  }
}

function deleteThought(thoughtId) {
  try {
    engine.deleteThought(thoughtId);
    loadFiles();
  } catch (err) {
    window.RCDialog.alert('Error deleting thought: ' + err.message, { title: 'Delete Error' });
  }
}

function attachFolderDropHandlers(rowEl, folderId) {
  rowEl.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    rowEl.classList.add('drag-over');
  });
  rowEl.addEventListener('dragleave', () => {
    rowEl.classList.remove('drag-over');
  });
  rowEl.addEventListener('drop', (e) => {
    e.preventDefault();
    rowEl.classList.remove('drag-over');
    const droppedId = e.dataTransfer.getData('text/plain') || draggedThoughtId;
    if (droppedId) {
      moveThoughtToFolder(droppedId, folderId);
      draggedThoughtId = null;
    }
  });
}

function attachThoughtDragHandlers(el, thoughtId) {
  el.setAttribute('draggable', 'true');
  el.addEventListener('dragstart', (e) => {
    draggedThoughtId = thoughtId;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', thoughtId);
    el.classList.add('dragging');
  });
  el.addEventListener('dragend', () => {
    draggedThoughtId = null;
    el.classList.remove('dragging');
    document.querySelectorAll('.drag-over').forEach(node => node.classList.remove('drag-over'));
  });
}

function renderFileExplorer() {
  const tree = document.getElementById('files-explorer-tree');
  const activeLabel = document.getElementById('thought-active-folder-label');
  if (!tree) return;
  tree.innerHTML = '';

  const activeFolder = fileState.folders.find(f => f.id === activeFolderId);
  if (activeLabel) {
    activeLabel.innerText = activeFolder ? `./${activeFolder.path}` : './';
  }

  // Root node
  const rootRow = document.createElement('div');
  rootRow.className = `tree-folder-row${activeFolderId === null ? ' active' : ''}`;
  rootRow.dataset.folderId = 'root';
  rootRow.innerHTML = `<span class="tree-folder-label"><span>&#128193;</span><span class="tree-folder-name">/ (Root)</span></span>`;
  rootRow.addEventListener('click', () => {
    activeFolderId = null;
    renderFileExplorer();
    renderFileThoughts();
  });
  attachFolderDropHandlers(rootRow, null);
  tree.appendChild(rootRow);

  const rootChildrenWrap = document.createElement('div');
  rootChildrenWrap.className = 'tree-children';
  renderFolderBranch(null, rootChildrenWrap);
  tree.appendChild(rootChildrenWrap);
}

function renderFolderBranch(parentId, container) {
  const childFolders = fileState.folders.filter(f => (f.parent_id || null) === parentId);
  for (const folder of childFolders) {
    const isCollapsed = collapsedFolders.has(folder.id);
    const row = document.createElement('div');
    row.className = `tree-folder-row${activeFolderId === folder.id ? ' active' : ''}`;
    row.dataset.folderId = folder.id;

    const label = document.createElement('span');
    label.className = 'tree-folder-label';

    const toggle = document.createElement('span');
    toggle.innerText = isCollapsed ? '▸' : '▾';
    toggle.style.cursor = 'pointer';
    toggle.addEventListener('click', (e) => {
      e.stopPropagation();
      if (isCollapsed) collapsedFolders.delete(folder.id);
      else collapsedFolders.add(folder.id);
      renderFileExplorer();
    });

    const icon = document.createElement('span');
    icon.innerHTML = '&#128193;';

    const nameSpan = document.createElement('span');
    nameSpan.className = 'tree-folder-name';
    nameSpan.innerText = folder.name;

    label.append(toggle, icon, nameSpan);

    const delBtn = document.createElement('button');
    delBtn.className = 'tree-folder-delete';
    delBtn.title = 'Delete folder (thoughts move to parent)';
    delBtn.innerHTML = '&times;';
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteFolder(folder.id);
    });

    row.append(label, delBtn);
    row.addEventListener('click', () => {
      activeFolderId = folder.id;
      renderFileExplorer();
      renderFileThoughts();
    });
    attachFolderDropHandlers(row, folder.id);
    container.appendChild(row);

    if (!isCollapsed) {
      const branch = document.createElement('div');
      branch.className = 'tree-children';
      renderFolderBranch(folder.id, branch);
      container.appendChild(branch);
    }
  }

  // Render .md files directly inside parentId in explorer tree
  const folderThoughts = fileState.thoughts.filter(t => (t.folder_id || null) === parentId);
  for (const thought of folderThoughts) {
    const fileEl = document.createElement('div');
    fileEl.className = 'tree-file-item';
    fileEl.title = `${thought.filename} (${thought.wpm} WPM, ${thought.total_time})`;
    fileEl.innerHTML = `<span>&#128196;</span><span class="tree-folder-name"></span>`;
    fileEl.querySelector('.tree-folder-name').innerText = thought.filename;
    attachThoughtDragHandlers(fileEl, thought.id);
    container.appendChild(fileEl);
  }
}

function renderFileThoughts() {
  const listEl = document.getElementById('files-thoughts-list');
  const headingEl = document.getElementById('files-current-path-heading');
  const countEl = document.getElementById('files-thought-count');
  if (!listEl) return;

  const activeFolder = fileState.folders.find(f => f.id === activeFolderId);
  const visibleThoughts = activeFolderId === null
    ? fileState.thoughts
    : fileState.thoughts.filter(t => t.folder_id === activeFolderId);

  if (headingEl) {
    headingEl.innerText = activeFolder ? `/${activeFolder.path}` : 'All Thoughts';
  }
  if (countEl) {
    countEl.innerText = `${visibleThoughts.length} thought${visibleThoughts.length === 1 ? '' : 's'}`;
  }

  listEl.innerHTML = '';
  if (visibleThoughts.length === 0) {
    listEl.innerHTML = '<p class="muted-note-md">No thoughts in this folder yet. Type above and press Enter to push one!</p>';
    return;
  }

  for (const t of visibleThoughts) {
    const card = document.createElement('div');
    card.className = 'thought-card';
    attachThoughtDragHandlers(card, t.id);

    const top = document.createElement('div');
    top.className = 'thought-card-top';

    const nameEl = document.createElement('div');
    nameEl.className = 'thought-filename';
    nameEl.innerText = t.filename;

    const metrics = document.createElement('div');
    metrics.className = 'thought-metrics';
    const wpmPill = document.createElement('span');
    wpmPill.className = 'thought-pill';
    wpmPill.innerText = `${t.wpm} WPM`;
    const timePill = document.createElement('span');
    timePill.className = 'thought-pill';
    timePill.innerText = t.total_time;
    const pathPill = document.createElement('span');
    pathPill.className = 'thought-pill';
    pathPill.innerText = `/${t.folder_path || ''}`;
    metrics.append(wpmPill, timePill, pathPill);
    top.append(nameEl, metrics);

    const body = document.createElement('div');
    body.className = 'thought-body';
    body.innerText = t.content;

    const actions = document.createElement('div');
    actions.className = 'thought-card-actions';

    const moveLabel = document.createElement('label');
    moveLabel.style.display = 'flex';
    moveLabel.style.alignItems = 'center';
    moveLabel.style.gap = '0.4rem';
    moveLabel.innerText = 'Folder:';

    const moveSelect = document.createElement('select');
    moveSelect.className = 'thought-move-select';
    const rootOpt = document.createElement('option');
    rootOpt.value = '';
    rootOpt.innerText = '/ (Root)';
    if (!t.folder_id) rootOpt.selected = true;
    moveSelect.appendChild(rootOpt);

    for (const f of fileState.folders) {
      const opt = document.createElement('option');
      opt.value = f.id;
      opt.innerText = f.path;
      if (t.folder_id === f.id) opt.selected = true;
      moveSelect.appendChild(opt);
    }
    moveSelect.addEventListener('change', () => moveThoughtToFolder(t.id, moveSelect.value || null));
    moveLabel.appendChild(moveSelect);

    const btnGroup = document.createElement('div');
    btnGroup.style.display = 'flex';
    btnGroup.style.gap = '0.4rem';

    const dlBtn = document.createElement('button');
    dlBtn.className = 'btn btn-secondary btn-xs';
    dlBtn.innerText = 'Download .md';
    dlBtn.addEventListener('click', () => {
      const blob = new Blob([t.markdown], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = t.filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });

    const delBtn = document.createElement('button');
    delBtn.className = 'btn btn-danger btn-xs';
    delBtn.innerText = 'Delete';
    delBtn.addEventListener('click', () => deleteThought(t.id));

    btnGroup.append(dlBtn, delBtn);
    actions.append(moveLabel, btnGroup);

    card.append(top, body, actions);
    listEl.appendChild(card);
  }
}

window.addEventListener('carnsi:auth-changed', function (ev) {
  const authed = Boolean(ev && ev.detail && ev.detail.authenticated);
  if (!authed) {
    try { if (typeof engine !== 'undefined' && engine && typeof engine.lockDataVault === 'function') engine.lockDataVault(); } catch (_e) { /* ignore */ }
  }
  try { if (typeof refreshAll === 'function') refreshAll(); } catch (_e) { /* ignore */ }
  try { if (typeof updateVaultUI === 'function') updateVaultUI(); } catch (_e) { /* ignore */ }
  try { if (typeof renderThoughts === 'function') renderThoughts(); } catch (_e) { /* ignore */ }
  try { if (typeof renderHistory === 'function') renderHistory(); } catch (_e) { /* ignore */ }
});
