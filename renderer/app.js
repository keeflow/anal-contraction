/* ===================== Web Audio 音效引擎 ===================== */
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.volume = 0.6;
  }
  ensure() {
    if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }
  apply(s) { this.enabled = s.soundEnabled; this.volume = s.volume; }

  tone(freq, start, dur, { type = 'sine', vol = 0.3, slideTo = null } = {}) {
    if (!this.enabled) return;
    this.ensure();
    const t0 = this.ctx.currentTime + start;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    const v = Math.max(0.0001, vol * this.volume);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(v, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  // 收紧：上行音 + 清脆点击，提示"向上收紧"
  contract() {
    this.tone(420, 0, 0.28, { type: 'sine', vol: 0.35, slideTo: 720 });
    this.tone(880, 0.01, 0.12, { type: 'triangle', vol: 0.12 });
  }
  // 放松：下行柔音
  relax() {
    this.tone(560, 0, 0.34, { type: 'sine', vol: 0.22, slideTo: 320 });
  }
  // 节拍滴答
  tick() { this.tone(1000, 0, 0.04, { type: 'square', vol: 0.05 }); }
  // 关卡切换：三音琶音
  stage() {
    [523.25, 659.25, 783.99].forEach((f, i) => this.tone(f, i * 0.1, 0.3, { type: 'triangle', vol: 0.25 }));
  }
  // 完成：欢快四音
  complete() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
      this.tone(f, i * 0.13, 0.55, { type: 'sine', vol: 0.3 }));
    this.tone(1046.5, 0.6, 0.9, { type: 'sine', vol: 0.2 });
  }
  // 开始
  start() {
    this.tone(392, 0, 0.18, { type: 'triangle', vol: 0.22 });
    this.tone(587.33, 0.12, 0.28, { type: 'triangle', vol: 0.25 });
  }
  // 提醒（系统通知时）
  reminder() {
    [659.25, 523.25].forEach((f, i) => this.tone(f, i * 0.18, 0.35, { type: 'sine', vol: 0.28 }));
  }
}
const sound = new SoundEngine();

/* ===================== 卡点背景音乐引擎 ===================== */
// 事件驱动： percussion 直接由锻炼的「收紧/放松」节拍触发，保证严格卡点。
// 另有一条持续 pad 铺底 + 贝斯律动，随关卡换调（C → D → F）。
class MusicEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.padGain = null;
    this.enabled = true;
    this.volume = 0.35;
    this.playing = false;
    this.stage = 0;
    this.padOscs = [];
    this.beatCount = 0;
  }
  ensure() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.0001;
      this.master.connect(this.ctx.destination);
      this.padGain = this.ctx.createGain();
      this.padGain.gain.value = 0.0001;
      this.padGain.connect(this.master);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }
  apply(s) { this.enabled = s.musicEnabled; this.volume = s.volume * 0.55; }
  roots() { return [65.41, 73.42, 87.31]; } // C2 / D2 / F2

  kick(t) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(160, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.14);
    g.gain.setValueAtTime(0.85, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.22);
  }
  hat(t, open = false) {
    const len = Math.floor(this.ctx.sampleRate * (open ? 0.11 : 0.045));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const hp = this.ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7200;
    const g = this.ctx.createGain(); g.gain.value = open ? 0.14 : 0.085;
    src.connect(hp).connect(g).connect(this.master); src.start(t);
  }
  bass(t, freq, dur) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = 'sawtooth'; o.frequency.value = freq;
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(lp).connect(g).connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }
  // 持续 pad 铺底，按关卡换音高
  rebuildPad() {
    if (!this.playing) return;
    this.padOscs.forEach(o => { try { o.stop(); } catch (e) {} });
    this.padOscs = [];
    const root = this.roots()[this.stage] || this.roots()[0];
    const t = this.ctx.currentTime;
    [root * 4, root * 6, root * 8].forEach((f, i) => {
      const o = this.ctx.createOscillator();
      o.type = i === 0 ? 'sine' : 'triangle';
      o.frequency.value = f;
      const det = this.ctx.createOscillator();
      det.type = 'triangle'; det.frequency.value = f * 1.005;
      o.connect(this.padGain); det.connect(this.padGain);
      o.start(t); det.start(t);
      this.padOscs.push(o, det);
    });
    this.padGain.gain.cancelScheduledValues(t);
    this.padGain.gain.setValueAtTime(this.padGain.gain.value, t);
    this.padGain.gain.linearRampToValueAtTime(0.16, t + 0.8);
  }
  // 每个「收紧」拍：底鼓 + 贝斯重音
  onContract() {
    if (!this.playing || !this.enabled) return;
    const t = this.ctx.currentTime;
    this.kick(t);
    const root = this.roots()[this.stage] || this.roots()[0];
    this.bass(t, this.beatCount % 4 === 0 ? root : root * 1.5, 0.22);
    this.beatCount++;
  }
  // 每个「放松」拍：踩镲（第2关起加开镲）
  onRelax() {
    if (!this.playing || !this.enabled) return;
    const t = this.ctx.currentTime;
    this.hat(t, this.stage >= 1 && this.beatCount % 4 === 0);
  }
  start(stage) {
    if (!this.enabled) return;
    this.ensure();
    this.stop();
    this.stage = stage;
    this.playing = true;
    this.beatCount = 0;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setValueAtTime(0.0001, t);
    this.master.gain.linearRampToValueAtTime(this.volume, t + 0.6);
    this.rebuildPad();
  }
  changeStage(i) {
    if (!this.playing) return;
    this.stage = i;
    this.rebuildPad();
  }
  stop() {
    this.playing = false;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.padGain.gain.cancelScheduledValues(t);
    this.padGain.gain.setValueAtTime(this.padGain.gain.value, t);
    this.padGain.gain.linearRampToValueAtTime(0.0001, t + 0.25);
    this.padOscs.forEach(o => { try { o.stop(t + 0.3); } catch (e) {} });
    this.padOscs = [];
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setValueAtTime(this.master.gain.value, t);
    this.master.gain.linearRampToValueAtTime(0.0001, t + 0.3);
  }
}
const music = new MusicEngine();

/* ===================== 锻炼流程定义 ===================== */
// 3 关共 50 次：每"次"= 收紧拍 + 放松拍
// 节奏参考原视频：第1关慢(收1.4s/放0.9s)，第2关快(收0.7s/放0.7s)，第3关长保持(收2.2s/放1.0s)
// 时长匹配原视频约 58s：第1关 15×(0.8+0.4)=18s，第2关 25×(0.4+0.4)=20s，第3关 10×(1.4+0.6)=20s
const STAGES = [
  { badge: '第1关 · 慢收蓄力', hint: '节奏：第1拍收紧保持 · 第2拍放松', contract: 800, relax: 400, count: 15, action: '向上收紧 · 保持住 ↑', relaxAction: '自然放松 · 顺畅呼吸 ↓' },
  { badge: '第2关 · 节奏快提', hint: '节奏：每拍干脆一收一放', contract: 400, relax: 400, count: 25, action: '向上收紧 · 快速提 ↑', relaxAction: '自然放松 · 顺畅呼吸 ↓' },
  { badge: '第3关 · 强效巩固', hint: '节奏：深收保持1拍 · 第2拍呼气放松', contract: 1400, relax: 600, count: 10, action: '深收保持 · 别憋气 ↑', relaxAction: '缓慢呼气 · 彻底放松 ↓' }
];

/* ===================== 应用状态 ===================== */
let settings = null;
let stats = null;
let running = false;
let timers = [];
let repGlobal = 0;
let stageIndex = -1;
let stageDone = [false, false, false];
let startTime = 0;
let clockTimer = null;

const $ = (id) => document.getElementById(id);
const screens = { idle: $('screenIdle'), session: $('screenSession'), complete: $('screenComplete') };

function showScreen(name) {
  Object.values(screens).forEach(s => s.classList.remove('active'));
  screens[name].classList.add('active');
}

function clearTimers() { timers.forEach(clearTimeout); timers = []; }
function later(fn, ms) { const t = setTimeout(fn, ms); timers.push(t); return t; }

/* ===================== 粒子背景 ===================== */
(function particles() {
  const canvas = $('particles');
  const ctx = canvas.getContext('2d');
  let w, h, pts = [];
  function resize() {
    w = canvas.width = window.innerWidth * devicePixelRatio;
    h = canvas.height = window.innerHeight * devicePixelRatio;
    pts = Array.from({ length: 46 }, () => ({
      x: Math.random() * w, y: Math.random() * h,
      r: (Math.random() * 1.6 + 0.4) * devicePixelRatio,
      vy: -(Math.random() * 0.12 + 0.04) * devicePixelRatio,
      o: Math.random() * 0.5 + 0.1
    }));
  }
  resize();
  window.addEventListener('resize', resize);
  const accent = () => getComputedStyle(document.body).getPropertyValue('--accent-rgb').trim();
  function loop() {
    ctx.clearRect(0, 0, w, h);
    const rgb = accent();
    for (const p of pts) {
      p.y += p.vy;
      if (p.y < -10) { p.y = h + 10; p.x = Math.random() * w; }
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${rgb},${p.o})`;
      ctx.fill();
    }
    requestAnimationFrame(loop);
  }
  loop();
})();

/* ===================== 界面逻辑 ===================== */
function updateClock() {
  if (running) {
    const el = Math.min(58, Math.floor((Date.now() - startTime) / 1000));
    $('clock').textContent = `00:${String(el).padStart(2, '0')} / 00:58`;
  } else {
    const now = new Date();
    $('clock').textContent = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  }
}

function renderStats() {
  if (!stats) return;
  const today = new Date().toISOString().slice(0, 10);
  const t = stats.dayStamp === today ? stats.today : 0;
  $('idleStats').textContent = `今日已练 ${t} 次 · 累计 ${stats.total} 次`;
}

function setStage(i) {
  stageIndex = i;
  document.body.dataset.stage = i;
  $('stageBadge').textContent = STAGES[i].badge;
  $('rhythmHint').textContent = STAGES[i].hint;
  music.changeStage(i);
  document.querySelectorAll('.stage-tab').forEach((tab, idx) => {
    tab.classList.toggle('active', idx === i);
    tab.classList.toggle('done', idx < i);
  });
}

function animateBlockFill(dur) {
  const fill = $('blockFill');
  fill.style.transition = 'none';
  fill.style.width = '0%';
  void fill.offsetWidth;
  fill.style.transition = `width ${dur}ms linear`;
  fill.style.width = '100%';
}

let stageProgressTimer = null;
function animateStageProgress() {
  const stage = STAGES[stageIndex];
  const bar = document.querySelector(`.stage-tab[data-tab="${stageIndex}"] i`);
  const fill = document.createElement('span');
  fill.className = 'tab-fill';
  bar.innerHTML = '';
  bar.appendChild(fill);
  const total = stage.count * (stage.contract + stage.relax);
  fill.style.transition = `width ${total}ms linear`;
  requestAnimationFrame(() => { fill.style.width = '100%'; });
}

function doContract() {
  document.body.classList.remove('phase-relax');
  document.body.classList.add('phase-contract');
  $('blockText').textContent = '收紧 · 保持';
  $('instruction').textContent = STAGES[stageIndex].action;
  $('figureHint').textContent = '盆底收紧上提 ↑';
  $('btnPause').textContent = STAGES[stageIndex].action;
  sound.contract();
  music.onContract();
  animateBlockFill(STAGES[stageIndex].contract);
}

function doRelax() {
  document.body.classList.remove('phase-contract');
  document.body.classList.add('phase-relax');
  $('blockText').textContent = '放松 · 吸气';
  $('instruction').textContent = STAGES[stageIndex].relaxAction;
  $('figureHint').textContent = '自然呼气放松 ↓';
  $('btnPause').textContent = STAGES[stageIndex].relaxAction;
  sound.relax();
  music.onRelax();
  animateBlockFill(STAGES[stageIndex].relax);
}

function runStage(i) {
  if (i >= STAGES.length) { finishSession(); return; }
  setStage(i);
  sound.stage();
  animateStageProgress(i);
  let done = 0;
  const stage = STAGES[i];

  function nextRep() {
    if (!running) return;
    if (done >= stage.count) {
      stageDone[i] = true;
      later(() => runStage(i + 1), 600);
      return;
    }
    repGlobal++;
    $('counterNum').textContent = String(repGlobal).padStart(2, '0');
    doContract();
    later(() => {
      if (!running) return;
      doRelax();
      later(() => { done++; nextRep(); }, stage.relax);
    }, stage.contract);
  }
  // 关卡切换留一点缓冲
  later(nextRep, i === 0 ? 200 : 500);
}

function startSession() {
  if (running) return;
  clearTimers();
  running = true;
  repGlobal = 0;
  stageIndex = -1;
  stageDone = [false, false, false];
  startTime = Date.now();
  sound.ensure();
  sound.start();
  music.apply(settings);
  music.start(0);
  document.body.classList.remove('phase-contract', 'phase-relax');
  showScreen('session');
  $('counterNum').textContent = '01';
  runStage(0);
}

function finishSession() {
  if (!running) return;
  running = false;
  clearTimers();
  music.stop();
  document.body.classList.remove('phase-contract', 'phase-relax');
  sound.complete();
  if (window.__bridge) {
    window.__bridge.recordSession().then(s => { stats = s; renderCompleteStats(); });
  }
  renderStats();
  showScreen('complete');
  const ring = document.querySelector('.complete-ring');
  ring.classList.remove('done');
  void ring.offsetWidth;
  ring.classList.add('done');
  renderCompleteStats();
}

function renderCompleteStats() {
  if (!$('completeStats')) return;
  const today = new Date().toISOString().slice(0, 10);
  const t = stats && stats.dayStamp === today ? stats.today : 0;
  $('completeStats').innerHTML = `
    <div class="cstat"><div class="cstat-num">50</div><div class="cstat-label">本次次数</div></div>
    <div class="cstat"><div class="cstat-num">${t}</div><div class="cstat-label">今日累计</div></div>
    <div class="cstat"><div class="cstat-num">${stats ? stats.total : '-'}</div><div class="cstat-label">历史累计</div></div>`;
}

function stopSession() {
  running = false;
  clearTimers();
  music.stop();
  document.body.classList.remove('phase-contract', 'phase-relax');
  showScreen('idle');
}

/* ===================== 设置面板 ===================== */
function openSettings() {
  $('setReminder').checked = settings.reminderEnabled;
  $('setInterval').value = String(settings.reminderIntervalMin);
  $('setSound').checked = settings.soundEnabled;
  $('setMusic').checked = settings.musicEnabled;
  $('setVolume').value = String(Math.round(settings.volume * 100));
  $('setDock').checked = !!settings.dockIcon;
  $('setLaunch').checked = settings.launchAtLogin;
  $('settingsOverlay').classList.add('open');
}
function closeSettings() { $('settingsOverlay').classList.remove('open'); }

async function saveSettings() {
  const next = {
    reminderEnabled: $('setReminder').checked,
    reminderIntervalMin: Number($('setInterval').value),
    soundEnabled: $('setSound').checked,
    musicEnabled: $('setMusic').checked,
    volume: Number($('setVolume').value) / 100,
    dockIcon: $('setDock').checked,
    launchAtLogin: $('setLaunch').checked
  };
  settings = await window.__bridge.setSettings(next);
  sound.apply(settings);
  music.apply(settings);
  closeSettings();
}

/* ===================== 桥接 / 事件 ===================== */
function initBridge() {
  if (!window.bridge) return;
  window.__bridge = {
    setSettings: window.bridge.setSettings,
    recordSession: window.bridge.recordSession
  };
  window.bridge.getSettings().then(s => {
    settings = s;
    stats = s.stats;
    sound.apply(s);
    music.apply(s);
    renderStats();
  });
  window.bridge.on('settings:changed', (s) => {
    settings = s; stats = s.stats; sound.apply(s); music.apply(s); renderStats();
  });
  window.bridge.on('stats:changed', (st) => { stats = st; renderStats(); });
  window.bridge.on('reminder:fire', () => { sound.reminder(); });
  window.bridge.on('external:start', () => { startSession(); });
  window.bridge.on('fullscreen:change', (state) => {
    document.body.classList.toggle('is-fullscreen', state);
  });
  $('btnMin').onclick = () => window.bridge.minimize();
  $('btnClose').onclick = () => window.bridge.hide();
  $('btnZoom').onclick = () => window.bridge.zoom();
}

function wireUI() {
  $('btnStart').onclick = startSession;
  $('btnAgain').onclick = startSession;
  $('btnBackIdle').onclick = () => showScreen('idle');
  $('btnQuitSession').onclick = stopSession;
  $('btnPause').onclick = () => sound.tick();
  $('btnOpenSettingsIdle').onclick = openSettings;
  $('btnCloseSettings').onclick = closeSettings;
  $('btnSaveSettings').onclick = saveSettings;
  $('settingsOverlay').addEventListener('click', (e) => {
    if (e.target === $('settingsOverlay')) closeSettings();
  });
  $('btnTestNotify').onclick = () => { sound.reminder(); window.bridge?.testNotify(); };
}

updateClock();
setInterval(updateClock, 1000);
initBridge();
wireUI();
