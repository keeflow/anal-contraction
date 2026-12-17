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
// 事件驱动编曲：每个「收紧/放松」phase 到来时，用 AudioContext 精确时钟在
// 该时间窗内铺满一串 16 分音符（底鼓/拍手/踩镲/贝斯/和弦 stab/琶音），
// 因此律动丰富又与锻炼节拍严格对齐，绝不漂移。三关逐级升能量。
class MusicEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.comp = null;
    this.noise = null;
    this.enabled = true;
    this.volume = 0.35;
    this.playing = false;
    this.stage = 0;
    this.contractCount = 0;
  }
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.comp = this.ctx.createDynamicsCompressor();
      this.comp.threshold.value = -14; this.comp.knee.value = 14;
      this.comp.ratio.value = 6; this.comp.attack.value = 0.003; this.comp.release.value = 0.2;
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.0001;
      this.master.connect(this.comp).connect(this.ctx.destination);
      const len = Math.floor(this.ctx.sampleRate * 2);
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }
  apply(s) { this.enabled = !!s.musicEnabled; this.volume = (s.volume ?? 0.6) * 0.72; }
  mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  /* ---------- 音色合成 ---------- */
  kick(t, v = 1) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(170, t);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.1);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.95 * v, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.3);
    const click = c.createBufferSource(); click.buffer = this.noise;
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2200;
    const cg = c.createGain(); cg.gain.setValueAtTime(0.22 * v, t); cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.02);
    click.connect(hp).connect(cg).connect(this.master); click.start(t); click.stop(t + 0.03);
  }
  clap(t, v = 1) {
    const c = this.ctx;
    [0, 0.012, 0.024].forEach((off, i) => {
      const s = c.createBufferSource(); s.buffer = this.noise;
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 0.8;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t + off);
      g.gain.exponentialRampToValueAtTime((0.5 - i * 0.1) * v, t + off + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, t + off + 0.05);
      s.connect(bp).connect(g).connect(this.master); s.start(t + off); s.stop(t + off + 0.06);
    });
  }
  hat(t, open = false, v = 1) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noise;
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7600;
    const g = c.createGain(), dur = open ? 0.17 : 0.045;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime((open ? 0.15 : 0.09) * v, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(hp).connect(g).connect(this.master); s.start(t); s.stop(t + dur + 0.02);
  }
  bass(t, freq, dur, v = 1) {
    const c = this.ctx, o = c.createOscillator(), o2 = c.createOscillator();
    const g = c.createGain(), lp = c.createBiquadFilter();
    o.type = 'sawtooth'; o2.type = 'square';
    o.frequency.value = freq; o2.frequency.value = freq / 2;
    o.detune.value = -6; o2.detune.value = 6;
    lp.type = 'lowpass'; lp.Q.value = 6;
    lp.frequency.setValueAtTime(1300, t);
    lp.frequency.exponentialRampToValueAtTime(320, t + Math.min(dur, 0.25));
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.3 * v, t + 0.012);
    g.gain.setValueAtTime(0.3 * v, t + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp); o2.connect(lp); lp.connect(g).connect(this.master);
    o.start(t); o2.start(t); o.stop(t + dur + 0.02); o2.stop(t + dur + 0.02);
  }
  stab(t, notes, dur, v = 1) {
    const c = this.ctx;
    notes.forEach((m, i) => {
      const o = c.createOscillator(), g = c.createGain(), lp = c.createBiquadFilter();
      o.type = 'sawtooth'; o.frequency.value = this.mtof(m); o.detune.value = i % 2 ? 8 : -8;
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(3000, t);
      lp.frequency.exponentialRampToValueAtTime(900, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.11 * v, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(lp).connect(g).connect(this.master); o.start(t); o.stop(t + dur + 0.02);
    });
  }
  arp(t, m, dur, v = 1) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), lp = c.createBiquadFilter();
    o.type = 'square'; o.frequency.value = this.mtof(m);
    lp.type = 'lowpass'; lp.frequency.value = 2600;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.07 * v, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp).connect(g).connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }
  riser(t, dur) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noise;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(300, t);
    bp.frequency.exponentialRampToValueAtTime(6500, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + dur * 0.82);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.05);
    s.connect(bp).connect(g).connect(this.master); s.start(t); s.stop(t + dur + 0.08);
  }

  // 三关和弦进行（MIDI 音高）：Am→F→G→Em / Dm→Bb→C→Am / F→C→G→Dm
  chords() {
    return [
      [[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 55, 59]],
      [[50, 53, 57], [46, 50, 53], [48, 52, 55], [57, 60, 64]],
      [[53, 57, 60], [48, 52, 55], [55, 59, 62], [50, 53, 57]]
    ][this.stage];
  }

  // 在一个 phase 的时间窗里按 16 分网格铺满编曲
  schedulePhase(kind, durMs) {
    if (!this.playing || !this.enabled || !this.ctx) return;
    const t0 = this.ctx.currentTime + 0.015;
    const dur = Math.max(0.12, (durMs || 600) / 1000);
    const targetStep = [0.115, 0.095, 0.125][this.stage] || 0.11;
    const steps = Math.max(2, Math.min(24, Math.round(dur / targetStep)));
    const st = dur / steps;
    const prog = this.chords() || [[57, 60, 64]];
    const chord = prog[this.contractCount % prog.length];
    const energy = [0.85, 1.0, 1.08][this.stage] || 1;
    const rootBass = this.mtof(chord[0] - 12);

    if (kind === 'contract') {
      this.kick(t0, energy);
      this.stab(t0, chord, Math.min(0.5, dur * 0.85), energy);
      this.bass(t0, rootBass, Math.min(0.3, st * 1.6), energy);
      for (let i = 1; i < steps; i++) {
        const t = t0 + i * st;
        if (i % 2 === 0) this.hat(t, false, 0.85 * energy);
        if (i % 4 === 0) this.bass(t, rootBass, Math.min(0.24, st * 1.5), 0.8 * energy);
        else if (i % 4 === 2) this.bass(t, this.mtof(chord[0] - 12 + 7), Math.min(0.2, st * 1.2), 0.6 * energy);
      }
      if (dur > 0.9) this.kick(t0 + steps * st * 0.5, 0.8 * energy);
      this.contractCount++;
    } else {
      this.clap(t0, energy);
      this.hat(t0, this.stage > 0, energy);
      const arpNotes = [chord[0] + 12, chord[1] + 12, chord[2] + 12, chord[1] + 24];
      const arpEvery = Math.max(1, Math.floor(steps / 4));
      this.bass(t0, this.mtof(chord[0] - 12), Math.min(0.25, dur * 0.5), 0.5 * energy);
      for (let i = 0; i < steps; i++) {
        const t = t0 + i * st;
        if (i % 2 === 1) this.hat(t, false, 0.6 * energy);
        if (this.stage > 0 && i % arpEvery === 0) {
          this.arp(t, arpNotes[(i + this.contractCount) % arpNotes.length], Math.min(0.18, st * 1.4), energy);
        }
      }
    }
  }

  onContract(durMs) { this.schedulePhase('contract', durMs || 800); }
  onRelax(durMs) { this.schedulePhase('relax', durMs || 400); }

  start(stage) {
    if (!this.enabled) return;
    this.ensure();
    if (this.playing) this.stop(true);
    this.stage = stage || 0;
    this.contractCount = 0;
    this.playing = true;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setValueAtTime(0.0001, t);
    this.master.gain.linearRampToValueAtTime(this.volume, t + 0.5);
    this.riser(t, 0.9);
  }
  changeStage(i) {
    if (!this.playing) return;
    this.stage = i;
    this.contractCount = 0;
    if (this.enabled) this.riser(this.ctx.currentTime, 0.8);
  }
  stop(fast) {
    this.playing = false;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setValueAtTime(Math.max(0.0001, this.master.gain.value), t);
    this.master.gain.exponentialRampToValueAtTime(0.0001, t + (fast ? 0.08 : 0.3));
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
  music.onContract(STAGES[stageIndex].contract);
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
  music.onRelax(STAGES[stageIndex].relax);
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
