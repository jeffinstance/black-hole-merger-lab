const physics = require('../../utils/physics');
const sound = require('../../utils/sound');

const GUESS_LABELS = {
  larger: '能量更大',
  smaller: '能量更小',
  same: '能量一样大'
};

function getPixelRatio() {
  try {
    if (typeof wx.getWindowInfo === 'function') {
      return Math.min(wx.getWindowInfo().pixelRatio || 2, 2);
    }
    return Math.min(wx.getSystemInfoSync().pixelRatio || 2, 2);
  } catch (e) {
    return 2;
  }
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function bhRadius(mass) {
  return Math.min(46, 11 + Math.pow(mass, 0.35) * 4.4);
}

Page({
  data: {
    tab: 'lab',
    bhCount: 2,
    massScale: 1,
    highSpin: false,
    recoilDuration: physics.RECOIL_DURATION_DEFAULT || 2,
    playbackRate: 1,
    paused: false,
    stageStep: 0,
    scaleUnit: '',
    minMass: 5,
    maxMass: 300,
    soundOn: true,
    sheetOpen: false,
    guess: '',
    guessLabel: '',
    massA: 10,
    massB: 10,
    massC: 10,
    massAText: '10',
    massBText: '10',
    massCText: '10',
    initTotalText: '20',
    chartUnitExp: '3',
    chartScaleMode: 'linear',
    chartTierFilter: 'all',
    busy: false,
    launchText: '💥 开始合并！',
    stars: 0,
    progressPercent: 0,
    recordCount: 0,
    latest: null,
    funCompareText: '💡 点「开始合并」，查看释放能量相当于多少颗超新星与多少个太阳一生的能量！',
    chipPop: false,
    stageBoom: false,
    stageRing: false,
    stageRecoil: false,
    stageSuperkick: false,
    stageTagText: '✨ 待命',
    trophyTitle: '⭐ 探究进度：0 / 5 颗星',
    trophyDesc: '依次试试 10+10、20+20、30+30、40+40、50+50 五组，就能解锁“小小黑洞探险家”勋章！',
    presets: [
      { key: '10+10', icon: '🥉', a: 10, b: 10, cleared: false },
      { key: '20+20', icon: '🥈', a: 20, b: 20, cleared: false },
      { key: '30+30', icon: '🥇', a: 30, b: 30, cleared: false },
      { key: '40+40', icon: '👑', a: 40, b: 40, cleared: false },
      { key: '50+50', icon: '💎', a: 50, b: 50, cleared: false }
    ],
    realEvents: physics.REAL_EVENTS || [],
    activeEventId: '',
    activeEventDesc: '',
    displayRecords: []
  },

  onLoad() {
    this.records = [];
    this.clearedKeys = {};
    this.celebrated = false;
    this.feedToggle = 0;

    this.stageCanvas = null;
    this.stageCtx = null;
    this.stageW = 320;
    this.stageH = 220;
    this.rafId = null;
    this.lastTime = Date.now();

    this.starsBg = [];
    for (let i = 0; i < 60; i++) {
      this.starsBg.push({
        x: Math.random(),
        y: Math.random(),
        r: Math.random() * 1.5 + 0.5,
        phase: Math.random() * Math.PI * 2,
        speed: Math.random() * 1.4 + 0.6
      });
    }

    this.anim = {
      mode: 'idle',
      isTriple: false,
      scale: 1,
      highSpin: false,
      spinPhase: 0,
      elapsed: 0,
      angle: 0.4,
      angleC: 0.2,
      massA: 10,
      massB: 10,
      massC: 10,
      result: null,
      recorded: false,
      shake: 0,
      flash: 0,
      lensRing: 0,
      ripples: [],
      sparks: [],
      trailA: [],
      trailB: [],
      confetti: [],
      feedingStars: [],
      floatTexts: [],
      eatPulseA: 0,
      eatPulseB: 0,
      eatPulseC: 0,
      eatPulseMerged: 0,
      mergedExtraMass: 0,
      ringWaveTimer: 0,
      recoilX: 0,
      recoilY: 0,
      recoilTargetX: 0,
      recoilTargetY: 0,
      recoilDir: 1,
      recoilAsym: 0,
      recoilHasKick: false,
      recoilSuper: false,
      recoilSpeedKms: 0,
      recoilDuration: physics.RECOIL_DURATION_DEFAULT || 2,
      recoilArcTimer: 0,
      recoilArcs: [],
      recoilTrail: [],
      popText: '',
      popTimer: 0,
      popAlpha: 0
    };
  },

  onReady() {
    this.initStageCanvas();
  },

  onShow() {
    if (this.data.tab === 'lab' && !this.data.sheetOpen && !this.rafId) {
      this.initStageCanvas();
    }
  },

  onHide() {
    this.stopStageLoop();
  },

  onUnload() {
    this.stopStageLoop();
  },

  onResize() {
    if (this.data.sheetOpen) return;
    if (this.data.tab === 'lab') {
      this.initStageCanvas();
    } else {
      this.initAndDrawChart();
    }
  },

  onShareAppMessage() {
    return {
      title: '🌌 黑洞合并实验室：测测两个黑洞合体释放多大能量！',
      path: '/pages/lab/lab'
    };
  },

  onShareTimeline() {
    return {
      title: '🌌 黑洞合并实验室 · 青少年天文科普模拟'
    };
  },

  noop() {},

  toggleSound() {
    this.setData({ soundOn: !this.data.soundOn });
  },

  openSheet() {
    this.stopStageLoop();
    this.setData({ sheetOpen: true });
  },

  closeSheet() {
    this.setData({ sheetOpen: false }, () => {
      if (this.data.tab === 'lab') {
        this.initStageCanvas();
      } else {
        this.initAndDrawChart();
      }
    });
  },

  switchToLab() {
    if (this.data.tab === 'lab') return;
    this.setData({ tab: 'lab' }, () => {
      if (typeof wx.pageScrollTo === 'function') {
        wx.pageScrollTo({ scrollTop: 0, duration: 0 });
      }
      this.initStageCanvas();
    });
  },

  switchToCompare() {
    if (this.data.tab === 'compare') return;
    this.stopStageLoop();
    this.setData({ tab: 'compare' }, () => {
      if (typeof wx.pageScrollTo === 'function') {
        wx.pageScrollTo({ scrollTop: 0, duration: 0 });
      }
      this.initAndDrawChart();
    });
  },

  pickGuess(e) {
    const val = e.currentTarget.dataset.guess;
    this.setData({
      guess: val,
      guessLabel: GUESS_LABELS[val] || ''
    }, () => {
      this.refreshComparisonState();
    });
  },

  resetGuess() {
    this.setData({ guess: '', guessLabel: '' });
  },

  buildMassTexts(massA, massB, massC, bhCount, massScale) {
    const sc = massScale || 1;
    const tot = bhCount === 3 ? (massA + massB + massC) * sc : (massA + massB) * sc;
    return {
      massAText: physics.formatMass(massA * sc),
      massBText: physics.formatMass(massB * sc),
      massCText: physics.formatMass(massC * sc),
      initTotalText: physics.formatMass(tot)
    };
  },

  setPopText(text) {
    this.anim.popText = text || '';
    this.anim.popTimer = text ? 1.8 : 0;
    this.anim.popAlpha = text ? 1 : 0;
  },

  togglePlaybackRate() {
    const next = this.data.playbackRate < 1 ? 1 : 0.5;
    this.setData({ playbackRate: next });
  },

  togglePause() {
    if (!this.data.busy) return;
    const next = !this.data.paused;
    if (next) {
      this._prePauseTag = this.data.stageTagText;
      this.setData({ paused: true, stageTagText: '⏸ 已暂停' });
    } else {
      this.setData({ paused: false, stageTagText: this._prePauseTag || this.data.stageTagText });
    }
  },

  stepRecoilDuration(e) {
    if (this.data.busy) return;
    const delta = Number(e.currentTarget.dataset.delta);
    const next = physics.clampRecoilDuration(this.data.recoilDuration + delta);
    this.anim.recoilDuration = next;
    this.setData({ recoilDuration: next });
  },

  pickRealEvent(e) {
    if (this.data.busy) return;
    const id = e.currentTarget.dataset.id;
    const list = physics.REAL_EVENTS || [];
    const ev = list.find(item => item.id === id);
    if (!ev) return;

    const scale = ev.scale;
    const minMass = scale > 1 ? 1 : 5;
    const maxMass = physics.getMaxBaseMass(scale);
    const scaleUnit = scale === 1e8 ? '亿' : (scale === 10000 ? '万' : '');
    const massA = Math.max(minMass, Math.min(maxMass, ev.m1));
    const massB = Math.max(minMass, Math.min(maxMass, ev.m2));
    const massC = Math.max(minMass, Math.min(maxMass, this.data.massC));
    const texts = this.buildMassTexts(massA, massB, massC, 2, scale);

    const nextData = {
      bhCount: 2,
      massScale: scale,
      scaleUnit,
      minMass,
      maxMass,
      massA,
      massB,
      massC,
      ...texts,
      activeEventId: ev.id,
      activeEventDesc: `${ev.name}：${ev.desc}`
    };
    if (this.records.length === 0) {
      nextData.chartUnitExp = String(physics.getEmptyChartExp(scale));
    }
    this.setData(nextData, () => {
      this.resetStage();
    });
  },

  setChartScaleMode(e) {
    const mode = e.currentTarget.dataset.mode;
    if (mode !== 'linear' && mode !== 'log') return;
    if (mode === this.data.chartScaleMode) return;
    this.setData({ chartScaleMode: mode }, () => {
      this.initAndDrawChart();
    });
  },

  setChartTierFilter(e) {
    const tier = e.currentTarget.dataset.tier;
    if (tier !== 'all' && tier !== 'regular' && tier !== 'wan' && tier !== 'yi') return;
    if (tier === this.data.chartTierFilter) return;
    this.setData({ chartTierFilter: tier }, () => {
      this.initAndDrawChart();
    });
  },

  getFilteredChartRecords() {
    const tier = this.data.chartTierFilter || 'all';
    if (tier === 'all') return this.records.slice();
    return this.records.filter(r => physics.getMassScaleTier(r.massScale || r.total) === tier);
  },

  copyRecordsCSV() {
    if (this.records.length === 0) {
      wx.showToast({ title: '请先完成至少一次合并', icon: 'none' });
      return;
    }
    const csv = physics.buildRecordsCSV(this.records, { bom: false });
    wx.setClipboardData({
      data: csv,
      success: () => {
        wx.showToast({ title: '已复制 CSV，可粘贴到表格', icon: 'success' });
      }
    });
  },

  switchMode(e) {
    if (this.data.busy) return;
    const count = Number(e.currentTarget.dataset.count);
    if (count !== 2 && count !== 3) return;
    if (count === this.data.bhCount) return;
    const texts = this.buildMassTexts(this.data.massA, this.data.massB, this.data.massC, count, this.data.massScale);
    this.setData({ bhCount: count, activeEventId: '', activeEventDesc: '', ...texts }, () => {
      this.resetStage();
    });
  },

  switchScale(e) {
    if (this.data.busy) return;
    const scale = Number(e.currentTarget.dataset.scale);
    if (scale !== 1 && scale !== 10000 && scale !== 1e8) return;
    if (scale === this.data.massScale) return;
    const minMass = scale > 1 ? 1 : 5;
    const maxMass = physics.getMaxBaseMass(scale);
    const scaleUnit = scale === 1e8 ? '亿' : (scale === 10000 ? '万' : '');
    const massA = Math.max(minMass, Math.min(maxMass, this.data.massA));
    const massB = Math.max(minMass, Math.min(maxMass, this.data.massB));
    const massC = Math.max(minMass, Math.min(maxMass, this.data.massC));
    const texts = this.buildMassTexts(massA, massB, massC, this.data.bhCount, scale);

    const nextData = {
      massScale: scale,
      scaleUnit,
      minMass,
      maxMass,
      massA,
      massB,
      massC,
      activeEventId: '',
      activeEventDesc: '',
      ...texts,
      stageBoom: false,
      stageRing: false,
      stageRecoil: false,
      stageSuperkick: false,
      stageTagText: '✨ 待命'
    };
    if (this.records.length === 0) {
      nextData.chartUnitExp = String(physics.getEmptyChartExp(scale));
    }
    this.setData(nextData);

    if (this.anim.mode === 'idle') {
      this.anim.scale = scale;
      this.anim.massA = massA;
      this.anim.massB = massB;
      this.anim.massC = massC;
    } else if (this.anim.mode === 'done') {
      this.resetStage();
    }
  },

  toggleHighSpin() {
    if (this.data.busy) return;
    const next = !this.data.highSpin;
    this.anim.highSpin = next;
    this.setData({
      highSpin: next,
      stageBoom: false,
      stageRing: false,
      stageRecoil: false,
      stageSuperkick: false,
      stageTagText: '✨ 待命'
    });
    if (this.anim.mode === 'done') {
      this.resetStage();
    }
  },

  pickPreset(e) {
    if (this.data.busy) return;
    const a = Number(e.currentTarget.dataset.a);
    const b = Number(e.currentTarget.dataset.b);
    const c = this.data.bhCount === 3 ? a : this.data.massC;
    this.updateMasses(a, b, c);
  },

  stepMass(e) {
    if (this.data.busy) return;
    const target = e.currentTarget.dataset.target;
    const delta = Number(e.currentTarget.dataset.delta);
    const nextA = target === 'A' ? this.data.massA + delta : this.data.massA;
    const nextB = target === 'B' ? this.data.massB + delta : this.data.massB;
    const nextC = target === 'C' ? this.data.massC + delta : this.data.massC;
    this.updateMasses(nextA, nextB, nextC);
  },

  onSliderChange(e) {
    if (this.data.busy) return;
    const target = e.currentTarget.dataset.target;
    const val = Number(e.detail.value);
    const nextA = target === 'A' ? val : this.data.massA;
    const nextB = target === 'B' ? val : this.data.massB;
    const nextC = target === 'C' ? val : this.data.massC;
    this.updateMasses(nextA, nextB, nextC);
  },

  updateMasses(a, b, c) {
    const minM = this.data.massScale > 1 ? 1 : 5;
    const maxM = physics.getMaxBaseMass(this.data.massScale);
    const massA = Math.max(minM, Math.min(maxM, Math.round(a)));
    const massB = Math.max(minM, Math.min(maxM, Math.round(b)));
    const massC = Math.max(minM, Math.min(maxM, Math.round(typeof c === 'number' ? c : this.data.massC)));
    const texts = this.buildMassTexts(massA, massB, massC, this.data.bhCount, this.data.massScale);
    this.setData({ massA, massB, massC, activeEventId: '', activeEventDesc: '', ...texts });

    if (this.anim.mode === 'idle' || this.anim.mode === 'done') {
      this.anim.isTriple = this.data.bhCount === 3;
      this.anim.scale = this.data.massScale;
      this.anim.massA = massA;
      this.anim.massB = massB;
      this.anim.massC = massC;
      if (this.anim.mode === 'done') {
        this.resetStage();
      }
    }
  },

  onStageTap() {
    if (!this.data.busy && (this.anim.mode === 'idle' || this.anim.mode === 'done')) {
      this.startMerge();
    }
  },

  resetStage() {
    const isTriple = this.data.bhCount === 3;
    this.anim.mode = 'idle';
    this.anim.isTriple = isTriple;
    this.anim.scale = this.data.massScale;
    this.anim.elapsed = 0;
    this.anim.massA = this.data.massA;
    this.anim.massB = this.data.massB;
    this.anim.massC = this.data.massC;
    this.anim.ripples = [];
    this.anim.sparks = [];
    this.anim.trailA = [];
    this.anim.trailB = [];
    this.anim.feedingStars = [];
    this.anim.floatTexts = [];
    this.anim.eatPulseA = 0;
    this.anim.eatPulseB = 0;
    this.anim.eatPulseC = 0;
    this.anim.eatPulseMerged = 0;
    this.anim.mergedExtraMass = 0;
    this.anim.ringWaveTimer = 0;
    this.anim.lensRing = 0;
    this.anim.recoilX = 0;
    this.anim.recoilY = 0;
    this.anim.recoilTargetX = 0;
    this.anim.recoilTargetY = 0;
    this.anim.recoilAsym = 0;
    this.anim.recoilHasKick = false;
    this.anim.recoilSuper = false;
    this.anim.recoilSpeedKms = 0;
    this.anim.recoilDuration = physics.clampRecoilDuration(this.data.recoilDuration);
    this.anim.recoilArcTimer = 0;
    this.anim.recoilArcs = [];
    this.anim.recoilTrail = [];
    this.anim.highSpin = this.data.highSpin;
    this.anim.flash = 0;
    this.anim.shake = 0;
    this.setPopText('');
    this.setData({
      busy: false,
      paused: false,
      stageStep: 0,
      launchText: isTriple ? '💥 连环合并！' : '💥 开始合并！',
      stageBoom: false,
      stageRing: false,
      stageRecoil: false,
      stageSuperkick: false,
      stageTagText: '✨ 待命'
    });
  },

  feedStar() {
    if (this.data.busy) return;
    const w = this.stageW || 320;
    const h = this.stageH || 220;

    let target = 'merged';
    if (this.anim.mode === 'idle') {
      const maxM = physics.getMaxBaseMass(this.data.massScale);
      const candidates = [];
      if (this.data.massA < maxM) candidates.push('A');
      if (this.data.massB < maxM) candidates.push('B');
      if (this.data.bhCount === 3 && this.data.massC < maxM) candidates.push('C');
      if (candidates.length === 0) {
        this.setData({
          stageBoom: false,
          stageRing: false,
          stageTagText: `🌟 黑洞们都吃饱啦（上限 ${physics.formatMass(maxM * this.data.massScale)} ☀️）`
        });
        return;
      }
      target = candidates[this.feedToggle % candidates.length];
      this.feedToggle += 1;
    } else if (this.anim.mode === 'done') {
      const sc = this.anim.scale || 1;
      const maxM = physics.getMaxBaseMass(sc);
      const baseFm = this.anim.result ? this.anim.result.finalMass : (this.anim.massA + this.anim.massB) * sc * 0.95;
      if ((baseFm + this.anim.mergedExtraMass) / sc >= maxM * 4) {
        this.setData({
          stageBoom: false,
          stageRing: false,
          stageTagText: '🌟 合体大黑洞已经超大啦！'
        });
        return;
      }
      target = 'merged';
    }

    const fromLeft = target === 'A' ? true : (target === 'B' || target === 'C') ? false : (this.feedToggle++ % 2 === 0);
    const startX = fromLeft ? 18 : w - 18;
    const startY = 36 + Math.random() * Math.max(60, h - 80);

    this.anim.feedingStars.push({
      target,
      mass: 5,
      startX,
      startY,
      x: startX,
      y: startY,
      curve: (Math.random() > 0.5 ? 1 : -1) * (24 + Math.random() * 18),
      progress: 0,
      dur: 0.7,
      spin: Math.random() * Math.PI * 2
    });

    this.setData({
      stageBoom: false,
      stageRing: false,
      stageTagText: target === 'A'
        ? '☀️ 恒星飞向大橘！黑洞准备吞噬...'
        : target === 'B'
          ? '☀️ 恒星飞向小蓝！黑洞准备吞噬...'
          : target === 'C'
            ? '☀️ 恒星飞向小绿！黑洞准备吞噬...'
            : '☀️ 恒星飞向合体大黑洞！'
    });
  },

  startMerge() {
    if (this.data.busy) return;
    const isTriple = this.data.bhCount === 3;
    const sc = this.data.massScale;
    const res = physics.computeMerger(
      this.data.massA * sc,
      this.data.massB * sc,
      isTriple ? this.data.massC * sc : null
    );
    const recM1 = isTriple ? (res.midMass / sc) : this.data.massA;
    const recM2 = isTriple ? this.data.massC : this.data.massB;
    const rec = physics.computeRecoil(recM1, recM2, this.data.highSpin);
    const activeEv = (physics.REAL_EVENTS || []).find(item => item.id === this.data.activeEventId);
    const eq = physics.computeCosmicEquivalents(res.energyFoe, res.energyJ);

    const recDur = physics.clampRecoilDuration(this.data.recoilDuration);
    const recDistKm = physics.computeRecoilDistanceKm(rec.speedKms, recDur);
    const distFull = physics.formatDistanceKm(recDistKm);
    const distCompact = physics.formatDistanceKm(recDistKm, { compact: true });
    res.recoilSpeedKms = rec.speedKms;
    res.recoilDuration = recDur;
    res.recoilDistanceKm = recDistKm;
    res.isSuperkick = rec.isSuperkick;
    res.hasKick = rec.hasKick;
    res.highSpin = this.data.highSpin;
    res.massScale = sc;
    res.eventLabel = activeEv ? activeEv.name : '';
    res.recoilDisplay = rec.isSuperkick
      ? `⚡ ${rec.speedKms} km/s`
      : `${rec.speedKms} km/s`;
    res.recoilRecordText = rec.speedKms > 0
      ? `${res.recoilDisplay} (${recDur}秒·${distCompact})`
      : res.recoilDisplay;
    res.recoilTag = rec.isSuperkick
      ? `超级反冲 · ${recDur}秒 · 飞出 ${distFull}`
      : rec.hasKick
        ? `${recDur}秒 · 飞出 ${distFull}`
        : '质量对称 · 无反冲';
    res.cosmicSummary = eq.summaryText;

    this.anim.mode = 'spin';
    this.anim.isTriple = isTriple;
    this.anim.scale = sc;
    this.anim.highSpin = this.data.highSpin;
    this.anim.recoilDuration = recDur;
    this.anim.recoilDistanceKm = recDistKm;
    this.anim.recoilArcTimer = 0;
    this.anim.elapsed = 0;
    this.anim.massA = this.data.massA;
    this.anim.massB = this.data.massB;
    this.anim.massC = this.data.massC;
    this.anim.result = res;
    this.anim.recorded = false;
    this.anim.ripples = [];
    this.anim.sparks = [];
    this.anim.trailA = [];
    this.anim.trailB = [];
    this.anim.feedingStars = [];
    this.anim.eatPulseA = 0;
    this.anim.eatPulseB = 0;
    this.anim.eatPulseC = 0;
    this.anim.eatPulseMerged = 0;
    this.anim.mergedExtraMass = 0;
    this.anim.ringWaveTimer = 0;
    this.anim.lensRing = 0;
    this.anim.recoilX = 0;
    this.anim.recoilY = 0;
    this.anim.recoilTargetX = 0;
    this.anim.recoilTargetY = 0;
    this.anim.recoilAsym = 0;
    this.anim.recoilHasKick = false;
    this.anim.recoilSuper = false;
    this.anim.recoilSpeedKms = 0;
    this.anim.recoilArcs = [];
    this.anim.recoilTrail = [];
    this.anim.flash = 0;
    this.anim.shake = 0;
    this.setPopText('');

    this.setData({
      busy: true,
      paused: false,
      stageStep: 1,
      launchText: isTriple ? '🌀 第 1 步合并中...' : '🌀 旋进合并中...',
      stageBoom: false,
      stageRing: false,
      stageRecoil: false,
      stageSuperkick: false,
      stageTagText: '1/4 🌀 旋进'
    });
    sound.playMergerSound(this.data.soundOn);
  },

  clearRecords() {
    this.records = [];
    this.clearedKeys = {};
    this.celebrated = false;
    this.setData({
      latest: null,
      funCompareText: '💡 点「开始合并」，查看释放能量相当于多少颗超新星与多少个太阳一生的能量！',
      recordCount: 0,
      chartUnitExp: String(physics.getEmptyChartExp(this.data.massScale)),
      displayRecords: [],
      presets: this.data.presets.map(p => ({ ...p, cleared: false }))
    });
    this.refreshComparisonState();
    this.resetStage();
    if (this.data.tab === 'compare') {
      this.initAndDrawChart();
    }
  },

  refreshComparisonState() {
    const totals = {};
    for (let i = 0; i < this.records.length; i++) {
      totals[this.records[i].total] = true;
    }
    const uniqueCount = Object.keys(totals).length;
    const stars = Math.min(5, uniqueCount);
    const progressPercent = Math.round((stars / 5) * 100);

    let trophyTitle = `⭐ 探究进度：${stars} / 5 颗星`;
    let trophyDesc = `还差 ${5 - stars} 组不同总质量的模拟！推荐测试 10+10、20+20、30+30、40+40、50+50。`;

    if (uniqueCount >= 5) {
      const sorted = this.records.slice().sort((a, b) => a.total - b.total);
      const low = sorted[0];
      const high = sorted[sorted.length - 1];
      const ratio = physics.formatRatio(high.energyJ / low.energyJ);

      if (this.data.guess === 'larger') {
        trophyTitle = '🏆 猜对啦！“小小黑洞探险家”勋章';
      } else if (this.data.guess === 'smaller' || this.data.guess === 'same') {
        trophyTitle = '🏆 发现新规律！“小小黑洞探险家”勋章';
      } else {
        trophyTitle = '🏆 闯关成功！“小小黑洞探险家”勋章';
      }

      trophyDesc = `总质量从 ${low.totalText}☀️ 增至 ${high.totalText}☀️，损失质量与释放能量同步扩大到 ${ratio} 倍！在 5% 模型中，黑洞总质量越大，根据 E=mc² 释放的能量越大。`;

      if (!this.celebrated) {
        this.celebrated = true;
        this.spawnConfetti();
        sound.playVictoryChime(this.data.soundOn);
      }
    }

    const displayRecords = this.records
      .map((r, idx) => ({ ...r, seq: idx + 1 }))
      .reverse();

    const presets = this.data.presets.map(p => ({
      ...p,
      cleared: !!this.clearedKeys[p.key]
    }));

    this.setData({
      stars,
      progressPercent,
      recordCount: this.records.length,
      trophyTitle,
      trophyDesc,
      displayRecords,
      presets
    });
  },

  /* ==================== Stage Canvas 2D ==================== */

  stopStageLoop() {
    if (this.rafId && this.stageCanvas && typeof this.stageCanvas.cancelAnimationFrame === 'function') {
      this.stageCanvas.cancelAnimationFrame(this.rafId);
    }
    this.rafId = null;
  },

  initStageCanvas() {
    this.stopStageLoop();
    const run = () => {
      if (this.data.tab !== 'lab' || this.data.sheetOpen) return;
      const query = wx.createSelectorQuery().in(this);
      query.select('#stageCanvas').fields({ node: true, size: true }).exec(res => {
        if (!res || !res[0] || !res[0].node) return;
        const canvas = res[0].node;
        const dpr = getPixelRatio();
        const w = Math.max(240, res[0].width || 320);
        const h = Math.max(160, res[0].height || 220);

        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);

        const ctx = canvas.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        this.stageCanvas = canvas;
        this.stageCtx = ctx;
        this.stageW = w;
        this.stageH = h;
        this.lastTime = Date.now();

        const tick = () => {
          if (this.data.tab !== 'lab' || this.data.sheetOpen) {
            this.rafId = null;
            return;
          }
          this.renderStageFrame();
          this.rafId = canvas.requestAnimationFrame(tick);
        };
        this.rafId = canvas.requestAnimationFrame(tick);
      });
    };
    if (typeof wx.nextTick === 'function') {
      wx.nextTick(run);
    } else {
      setTimeout(run, 30);
    }
  },

  triggerBoom(cx, cy, total) {
    const power = Math.min(1, total / 120);
    this.anim.shake = 6 + power * 9;
    this.anim.flash = 0.72 + power * 0.24;
    this.anim.lensRing = 1;
    this.setPopText('💥 5% 质量变身超级能量！');

    try {
      wx.vibrateShort({ type: 'medium' });
    } catch (e) {}

    const colors = ['#ffe066', '#5ce8ff', '#ff79c6', '#7ef7bf'];
    const rippleCount = 5 + Math.round(power * 3);
    for (let i = 0; i < rippleCount; i++) {
      this.anim.ripples.push({
        r: 14 + i * 9,
        speed: 140 + i * 24 + power * 50,
        alpha: 0.94 - i * 0.09,
        width: 3.5 + power * 3,
        color: colors[i % colors.length]
      });
    }

    const sparkCount = 26 + Math.round(power * 24);
    for (let i = 0; i < sparkCount; i++) {
      const ang = (Math.PI * 2 * i) / sparkCount + Math.random() * 0.3;
      const spd = 70 + Math.random() * (130 + power * 100);
      this.anim.sparks.push({
        x: cx,
        y: cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 1,
        size: Math.random() * 2.6 + 1.4,
        color: colors[i % colors.length]
      });
    }
  },

  spawnConfetti() {
    const colors = ['#ffd059', '#5ce8ff', '#ff79c6', '#52f0a8', '#ff8a3d'];
    const w = this.stageW || 320;
    for (let i = 0; i < 32; i++) {
      this.anim.confetti.push({
        x: Math.random() * w,
        y: -10 - Math.random() * 50,
        vx: (Math.random() - 0.5) * 60,
        vy: 75 + Math.random() * 95,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 8,
        size: 5 + Math.random() * 5,
        color: colors[i % colors.length],
        life: 1
      });
    }
  },

  drawHighSpinVortex(ctx, x, y, r, phase, dir) {
    const spinDir = dir || 1;
    ctx.save();
    ctx.translate(x, y);

    // Inner frame-dragging dashed ring
    ctx.save();
    ctx.rotate(phase * spinDir * 1.25);
    ctx.strokeStyle = 'rgba(255, 224, 118, 0.72)';
    ctx.lineWidth = Math.max(1.5, r * 0.08);
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.28, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // 4 glowing spiral vortex filaments
    const arms = 4;
    for (let k = 0; k < arms; k++) {
      const baseA = phase * spinDir + (k * Math.PI * 2) / arms;
      ctx.strokeStyle = k % 2 === 0 ? 'rgba(255, 121, 198, 0.88)' : 'rgba(255, 214, 98, 0.88)';
      ctx.lineWidth = Math.max(1.6, r * 0.09);
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let s = 0; s <= 10; s++) {
        const t = s / 10;
        const rad = r * (1.06 + t * 0.96);
        const ang = baseA + spinDir * t * 1.55;
        const px = Math.cos(ang) * rad;
        const py = Math.sin(ang) * rad;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      const tipA = baseA + spinDir * 1.55;
      const tipR = r * 2.02;
      ctx.fillStyle = k % 2 === 0 ? '#ffd059' : '#ff9ee0';
      ctx.beginPath();
      ctx.arc(Math.cos(tipA) * tipR, Math.sin(tipA) * tipR, Math.max(1.7, r * 0.08), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  },

  drawCuteBlackHole(ctx, x, y, r, glowColor, label, labelAbove, mood, lookX, lookY, wobble, spinPhase, spinDir) {
    ctx.save();
    if (wobble) {
      ctx.translate(x, y);
      ctx.rotate(wobble.rot);
      ctx.scale(wobble.sx, wobble.sy);
      ctx.rotate(-wobble.rot);
      ctx.translate(-x, -y);
    }

    if (typeof spinPhase === 'number') {
      this.drawHighSpinVortex(ctx, x, y, r, spinPhase, spinDir);
    }

    const aura = ctx.createRadialGradient(x, y, r * 0.8, x, y, r * 2.3);
    aura.addColorStop(0, glowColor + 'dd');
    aura.addColorStop(0.38, glowColor + '55');
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(x, y, r * 2.3, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.24);
    ctx.strokeStyle = glowColor + 'cc';
    ctx.lineWidth = Math.max(2.2, r * 0.14);
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.62, r * 0.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#070914';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(x, y, r + 1, 0, Math.PI * 2);
    ctx.stroke();

    const eyeSep = r * 0.36;
    const eyeY = y - r * 0.05;
    const dx = lookX - x;
    const dy = lookY - y;
    const dist = Math.sqrt(dx * dx + dy * dy) || 1;
    const px = (dx / dist) * Math.min(2, r * 0.08);
    const py = (dy / dist) * Math.min(2, r * 0.08);

    if (mood === 'recoil') {
      const eyeR = r * 0.21;
      [-eyeSep, eyeSep].forEach(ox => {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(x + ox, eyeY, eyeR, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0c1330';
        ctx.beginPath();
        ctx.arc(x + ox + px * 1.4, eyeY + py * 1.4, eyeR * 0.44, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.strokeStyle = '#52f0a8';
      ctx.lineWidth = Math.max(1.8, r * 0.085);
      ctx.beginPath();
      ctx.arc(x, eyeY + r * 0.28, r * 0.14, 0, Math.PI * 2);
      ctx.stroke();
    } else if (mood === 'ringdown') {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(2, r * 0.09);
      ctx.lineCap = 'round';
      const s = r * 0.14;
      ctx.beginPath();
      ctx.moveTo(x - eyeSep - s, eyeY - s * 0.7);
      ctx.lineTo(x - eyeSep + s * 0.6, eyeY);
      ctx.lineTo(x - eyeSep - s, eyeY + s * 0.7);
      ctx.moveTo(x + eyeSep + s, eyeY - s * 0.7);
      ctx.lineTo(x + eyeSep - s * 0.6, eyeY);
      ctx.lineTo(x + eyeSep + s, eyeY + s * 0.7);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x - r * 0.16, eyeY + r * 0.25);
      ctx.quadraticCurveTo(x - r * 0.06, eyeY + r * 0.18, x, eyeY + r * 0.25);
      ctx.quadraticCurveTo(x + r * 0.06, eyeY + r * 0.32, x + r * 0.16, eyeY + r * 0.25);
      ctx.stroke();
    } else if (mood === 'happy') {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(2, r * 0.09);
      ctx.lineCap = 'round';
      [-eyeSep, eyeSep].forEach(ox => {
        ctx.beginPath();
        ctx.arc(x + ox, eyeY + 2, r * 0.16, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
      });
      ctx.beginPath();
      ctx.arc(x, eyeY + r * 0.16, r * 0.16, 0.18 * Math.PI, 0.82 * Math.PI);
      ctx.stroke();
    } else {
      const eyeR = mood === 'excited' ? r * 0.2 : r * 0.16;
      [-eyeSep, eyeSep].forEach(ox => {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(x + ox, eyeY, eyeR, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0c1330';
        ctx.beginPath();
        ctx.arc(x + ox + px, eyeY + py, eyeR * 0.48, 0, Math.PI * 2);
        ctx.fill();
      });
      if (mood === 'excited') {
        ctx.fillStyle = '#ffd059';
        ctx.beginPath();
        ctx.arc(x, eyeY + r * 0.3, r * 0.11, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    if (label) {
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      const tw = ctx.measureText(label).width;
      const ly = labelAbove ? y - r - 12 : y + r + 19;
      ctx.fillStyle = 'rgba(7, 12, 34, 0.78)';
      ctx.fillRect(x - tw / 2 - 6, ly - 11, tw + 12, 16);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(label, x, ly);
    }
  },

  drawFeedingStar(ctx, x, y, r, spin, stretch, stretchAngle, massLabel) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(stretchAngle);
    ctx.scale(1 + stretch, Math.max(0.55, 1 - stretch * 0.45));
    ctx.rotate(-stretchAngle);

    const glow = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 2.4);
    glow.addColorStop(0, 'rgba(255, 248, 175, 0.96)');
    glow.addColorStop(0.45, 'rgba(255, 184, 58, 0.52)');
    glow.addColorStop(1, 'rgba(255, 120, 40, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, r * 2.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 232, 120, 0.9)';
    ctx.lineWidth = 1.8;
    for (let i = 0; i < 8; i++) {
      const a = spin + (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * (r + 1.5), Math.sin(a) * (r + 1.5));
      ctx.lineTo(Math.cos(a) * (r + 5), Math.sin(a) * (r + 5));
      ctx.stroke();
    }

    const core = ctx.createRadialGradient(-r * 0.25, -r * 0.25, 1, 0, 0, r);
    core.addColorStop(0, '#fffbe0');
    core.addColorStop(0.55, '#ffd44d');
    core.addColorStop(1, '#ff8d2c');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#5a2400';
    ctx.beginPath();
    ctx.arc(-r * 0.3, -r * 0.1, 1.5, 0, Math.PI * 2);
    ctx.arc(r * 0.3, -r * 0.1, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe999';
    ctx.fillText(`+${massLabel || '5'}☀️`, x, y - r - 6);
  },

  drawOrbitTrail(ctx, pts, color) {
    if (pts.length < 2) return;
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 1; i < pts.length; i++) {
      const frac = i / pts.length;
      ctx.strokeStyle = color;
      ctx.globalAlpha = frac * 0.56;
      ctx.lineWidth = 1.4 + frac * 4.2;
      ctx.beginPath();
      ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
      ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();
    }
    ctx.restore();
  },

  drawTidalBridge(ctx, x1, y1, x2, y2, strength) {
    if (strength <= 0) return;
    ctx.save();
    const grad = ctx.createLinearGradient(x1, y1, x2, y2);
    grad.addColorStop(0, `rgba(255, 198, 92, ${(strength * 0.82).toFixed(2)})`);
    grad.addColorStop(0.5, `rgba(255, 250, 220, ${(strength * 0.95).toFixed(2)})`);
    grad.addColorStop(1, `rgba(92, 232, 255, ${(strength * 0.82).toFixed(2)})`);
    ctx.strokeStyle = grad;
    ctx.lineWidth = 2 + strength * 5.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
  },

  drawMergerWave(ctx, w, h, mode, stageProgress) {
    const bw = 148;
    const bh = 42;
    const bx = 8;
    const by = h - bh - 8;

    let waveFrac = 0;
    let title = '🌀 旋进啁啾波';
    let borderCol = 'rgba(92, 232, 255, 0.72)';
    let titleCol = '#9eefff';
    if (mode === 'spin' || mode === 'spin2') {
      waveFrac = 0.04 + stageProgress * 0.46;
    } else if (mode === 'boom' || mode === 'boom1') {
      waveFrac = 0.5 + stageProgress * 0.14;
      title = '💥 并合峰值波';
      borderCol = 'rgba(255, 208, 89, 0.88)';
      titleCol = '#ffe58f';
    } else if (mode === 'ringdown') {
      waveFrac = 0.64 + stageProgress * 0.36;
      title = '🔔 振铃衰减波';
      borderCol = 'rgba(201, 139, 255, 0.86)';
      titleCol = '#ebd6ff';
    } else if (mode === 'recoil') {
      waveFrac = 1;
      if (this.anim && this.anim.recoilSuper) {
        title = '⚡ 超级引力波反冲';
        borderCol = 'rgba(255, 208, 89, 0.92)';
        titleCol = '#ffe999';
      } else {
        title = '🚀 引力波反冲';
        borderCol = 'rgba(82, 240, 168, 0.86)';
        titleCol = '#b8ffde';
      }
    } else {
      waveFrac = 1;
      title = '✨ 完整波形已记录';
      borderCol = 'rgba(145, 186, 255, 0.42)';
      titleCol = '#a8c2f0';
    }

    const gwAt = t => {
      if (t < 0.52) {
        const u = t / 0.52;
        const amp = 1.5 + Math.pow(u, 2.2) * 8.5;
        const phase = u * 9.5 + u * u * 16;
        return Math.sin(phase) * amp;
      }
      if (t < 0.64) {
        const u = (t - 0.52) / 0.12;
        return Math.sin(25.5 + u * 8.2) * (10.2 - u * 1.1);
      }
      const u = (t - 0.64) / 0.36;
      return Math.sin(33.7 + u * 18) * 9.1 * Math.exp(-3.5 * u);
    };

    ctx.save();
    drawRoundedRectPath(ctx, bx, by, bw, bh, 9);
    ctx.fillStyle = 'rgba(11, 16, 46, 0.86)';
    ctx.fill();
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = titleCol;
    ctx.font = 'bold 9.5px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(title, bx + 7, by + 13);

    const x0 = bx + 8;
    const y0 = by + 28;
    const waveW = bw - 16;
    const maxDraw = Math.max(0.04, Math.min(1, waveFrac)) * waveW;

    ctx.strokeStyle = 'rgba(145, 186, 255, 0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0 + waveW, y0);
    ctx.stroke();

    const grad = ctx.createLinearGradient(x0, 0, x0 + waveW, 0);
    grad.addColorStop(0, '#5ce8ff');
    grad.addColorStop(0.55, '#ffd059');
    grad.addColorStop(0.85, '#c98bff');
    grad.addColorStop(1, '#52f0a8');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    for (let px = 0; px <= maxDraw; px += 1.5) {
      const t = px / waveW;
      const wy = y0 - gwAt(t);
      if (px === 0) ctx.moveTo(x0 + px, wy);
      else ctx.lineTo(x0 + px, wy);
    }
    ctx.stroke();

    if (mode !== 'done' && mode !== 'recoil') {
      const t = Math.min(1, waveFrac);
      const dotX = x0 + maxDraw;
      const dotY = y0 - gwAt(t);
      ctx.fillStyle = '#ffe066';
      ctx.beginPath();
      ctx.arc(dotX, dotY, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  },

  renderStageFrame() {
    const ctx = this.stageCtx;
    if (!ctx) return;

    const now = Date.now();
    const rawDt = Math.min(0.05, Math.max(0.008, (now - this.lastTime) / 1000));
    this.lastTime = now;
    const dt = (this.data.paused && this.data.busy)
      ? 0
      : rawDt * (this.data.busy ? this.data.playbackRate : 1);

    const w = this.stageW;
    const h = this.stageH;
    const anim = this.anim;

    if (anim.popTimer > 0 && dt > 0) {
      anim.popTimer = Math.max(0, anim.popTimer - dt);
      anim.popAlpha = anim.popTimer >= 0.5 ? 1 : (anim.popTimer / 0.5);
      if (anim.popTimer === 0) {
        anim.popText = '';
      }
    }

    let sx = 0;
    let sy = 0;
    if (anim.shake > 0.1 && dt > 0) {
      sx = (Math.random() - 0.5) * anim.shake;
      sy = (Math.random() - 0.5) * anim.shake;
      anim.shake *= Math.pow(0.08, dt);
    }

    ctx.save();
    ctx.translate(sx, sy);

    const cx = w / 2;
    const cy = h / 2 + 8;

    const bg = ctx.createRadialGradient(cx, cy, 10, cx, cy, Math.max(w, h) * 0.72);
    bg.addColorStop(0, '#18245c');
    bg.addColorStop(0.55, '#0b1132');
    bg.addColorStop(1, '#040717');
    ctx.fillStyle = bg;
    ctx.fillRect(-20, -20, w + 40, h + 40);

    for (let i = 0; i < this.starsBg.length; i++) {
      const s = this.starsBg[i];
      const a = 0.3 + 0.65 * Math.abs(Math.sin(now * 0.0016 * s.speed + s.phase));
      ctx.fillStyle = `rgba(235, 244, 255, ${a.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(s.x * w, s.y * h, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    const maxSep = Math.min(w * 0.54, 180);
    const aspect = Math.min(0.54, ((h - 86) * 0.5) / Math.max(maxSep * 0.5, 1));
    const pairTotal = anim.massA + anim.massB;
    const total = anim.isTriple ? pairTotal + anim.massC : pairTotal;
    const sc = anim.scale || 1;
    const fmt = physics.formatMass;
    const spinActive = anim.mode === 'idle' ? this.data.highSpin : anim.highSpin;
    anim.spinPhase += dt * (anim.mode === 'spin' || anim.mode === 'spin2' ? 14 : 7.5);
    const spinArg = spinActive ? anim.spinPhase : null;

    if (anim.eatPulseA > 0) anim.eatPulseA = Math.max(0, anim.eatPulseA - dt * 2.2);
    if (anim.eatPulseB > 0) anim.eatPulseB = Math.max(0, anim.eatPulseB - dt * 2.2);
    if (anim.eatPulseC > 0) anim.eatPulseC = Math.max(0, anim.eatPulseC - dt * 2.2);
    if (anim.eatPulseMerged > 0) anim.eatPulseMerged = Math.max(0, anim.eatPulseMerged - dt * 2.2);

    let posA = { x: cx - 55, y: cy };
    let posB = { x: cx + 55, y: cy };
    let posC = { x: cx + 90, y: cy };

    if (anim.mode === 'idle') {
      anim.angle += dt * 0.72;
      anim.angleC += dt * 0.34;
      const pairCx = anim.isTriple ? cx - Math.min(w * 0.14, 46) : cx;
      const pairSep = anim.isTriple ? Math.min(w * 0.36, 118) : maxSep;
      const r1 = pairSep * (anim.massB / pairTotal);
      const r2 = pairSep * (anim.massA / pairTotal);
      const x1 = pairCx + Math.cos(anim.angle) * r1;
      const y1 = cy + Math.sin(anim.angle) * r1 * aspect;
      const x2 = pairCx - Math.cos(anim.angle) * r2;
      const y2 = cy - Math.sin(anim.angle) * r2 * aspect;
      posA = { x: x1, y: y1 };
      posB = { x: x2, y: y2 };

      ctx.strokeStyle = 'rgba(155, 198, 255, 0.18)';
      ctx.setLineDash([5, 6]);
      ctx.beginPath();
      ctx.ellipse(pairCx, cy, pairSep * 0.5, pairSep * 0.5 * aspect, 0, 0, Math.PI * 2);
      ctx.stroke();

      if (anim.isTriple) {
        const cX = cx + Math.min(w * 0.3, 104) + Math.cos(anim.angleC) * 11;
        const cY = cy + Math.sin(anim.angleC) * 18;
        posC = { x: cX, y: cY };
        ctx.strokeStyle = 'rgba(82, 240, 168, 0.18)';
        ctx.beginPath();
        ctx.ellipse(cx, cy, Math.min(w * 0.4, 142), Math.min(h * 0.32, 68), 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      const aAbove = y1 < y2;
      const pulseA = anim.eatPulseA > 0 ? Math.sin(anim.eatPulseA * Math.PI) * 6 : 0;
      const pulseB = anim.eatPulseB > 0 ? Math.sin(anim.eatPulseB * Math.PI) * 6 : 0;
      const pulseC = anim.eatPulseC > 0 ? Math.sin(anim.eatPulseC * Math.PI) * 6 : 0;
      this.drawCuteBlackHole(ctx, x1, y1, bhRadius(anim.massA) + pulseA, '#ffb84d', `大橘 ${fmt(anim.massA * sc)}☀️`, aAbove, anim.eatPulseA > 0.2 ? 'happy' : 'normal', x2, y2, null, spinArg, 1);
      this.drawCuteBlackHole(ctx, x2, y2, bhRadius(anim.massB) + pulseB, '#5ce8ff', `小蓝 ${fmt(anim.massB * sc)}☀️`, !aAbove, anim.eatPulseB > 0.2 ? 'happy' : 'normal', x1, y1, null, spinArg, -1);
      if (anim.isTriple) {
        this.drawCuteBlackHole(ctx, posC.x, posC.y, bhRadius(anim.massC) + pulseC, '#52f0a8', `小绿 ${fmt(anim.massC * sc)}☀️`, posC.y < cy, anim.eatPulseC > 0.2 ? 'happy' : 'normal', pairCx, cy, null, spinArg, 1);
      }
    } else if (anim.mode === 'spin') {
      anim.elapsed += dt;
      const dur = anim.isTriple ? 1.1 : 1.25;
      const p = Math.min(1, anim.elapsed / dur);
      const ease = p * p;
      const pairCx = anim.isTriple ? cx - Math.min(w * 0.14, 46) : cx;
      const pairSep = anim.isTriple ? Math.min(w * 0.36, 118) : maxSep;
      const sep = pairSep * (1 - 0.94 * ease);
      anim.angle += dt * (2 + ease * 16);

      const r1 = sep * (anim.massB / pairTotal);
      const r2 = sep * (anim.massA / pairTotal);
      const x1 = pairCx + Math.cos(anim.angle) * r1;
      const y1 = cy + Math.sin(anim.angle) * r1 * aspect;
      const x2 = pairCx - Math.cos(anim.angle) * r2;
      const y2 = cy - Math.sin(anim.angle) * r2 * aspect;

      if (dt > 0) {
        anim.trailA.push({ x: x1, y: y1 });
        anim.trailB.push({ x: x2, y: y2 });
        if (anim.trailA.length > 16) anim.trailA.shift();
        if (anim.trailB.length > 16) anim.trailB.shift();
      }

      ctx.strokeStyle = `rgba(92, 232, 255, ${(0.22 + p * 0.45).toFixed(2)})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(pairCx, cy, sep * 0.52, sep * 0.52 * aspect, 0, 0, Math.PI * 2);
      ctx.stroke();

      this.drawOrbitTrail(ctx, anim.trailA, '#ffb84d');
      this.drawOrbitTrail(ctx, anim.trailB, '#5ce8ff');
      if (p > 0.52) {
        this.drawTidalBridge(ctx, x1, y1, x2, y2, (p - 0.52) / 0.48);
      }

      const aAbove = y1 < y2;
      this.drawCuteBlackHole(ctx, x1, y1, bhRadius(anim.massA), '#ffb84d', p < 0.5 ? `大橘 ${fmt(anim.massA * sc)}☀️` : '', aAbove, 'excited', x2, y2, null, spinArg, 1);
      this.drawCuteBlackHole(ctx, x2, y2, bhRadius(anim.massB), '#5ce8ff', p < 0.5 ? `小蓝 ${fmt(anim.massB * sc)}☀️` : '', !aAbove, 'excited', x1, y1, null, spinArg, -1);

      if (anim.isTriple) {
        const cX = cx + Math.min(w * 0.3, 104);
        const cY = cy + Math.sin(anim.elapsed * 3.5) * 10;
        this.drawCuteBlackHole(ctx, cX, cY, bhRadius(anim.massC), '#52f0a8', `小绿 ${fmt(anim.massC * sc)}☀️`, false, 'excited', pairCx, cy, null, spinArg, 1);
      }
      this.drawMergerWave(ctx, w, h, 'spin', p);

      if (p >= 1) {
        if (anim.isTriple) {
          anim.mode = 'boom1';
          anim.elapsed = 0;
          this.triggerBoom(pairCx, cy, pairTotal);
          this.setPopText(`💥 第 1 次合体！损 ${anim.result.loss1Text}☀️`);
          this.setData({
            stageStep: 2,
            stageBoom: true,
            stageRing: false,
            stageTagText: '2/4 💥 并合'
          });
        } else {
          anim.mode = 'boom';
          anim.elapsed = 0;
          this.triggerBoom(cx, cy, total);

          if (!anim.recorded && anim.result) {
            anim.recorded = true;
            this.records.push(anim.result);
            const key = `${anim.massA}+${anim.massB}`;
            if (key === '10+10' || key === '20+20' || key === '30+30' || key === '40+40' || key === '50+50') {
              this.clearedKeys[key] = true;
            }
            this.setData({
              latest: anim.result,
              funCompareText: anim.result.cosmicSummary || '',
              chipPop: true,
              stageStep: 2,
              stageBoom: true,
              stageRing: false,
              stageTagText: '2/4 💥 并合'
            });
            setTimeout(() => {
              this.setData({ chipPop: false });
            }, 550);
            this.refreshComparisonState();
          }
        }
      }
    } else if (anim.mode === 'boom1') {
      anim.elapsed += dt;
      const pairCx = cx - Math.min(w * 0.14, 46);
      const midMass = anim.result ? anim.result.midMass : pairTotal * sc * 0.95;
      const midBase = midMass / sc;

      for (let i = anim.ripples.length - 1; i >= 0; i--) {
        const rp = anim.ripples[i];
        rp.r += rp.speed * dt;
        rp.alpha -= dt * 0.72;
        if (rp.alpha <= 0) {
          anim.ripples.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = rp.alpha;
        ctx.strokeStyle = rp.color;
        ctx.lineWidth = rp.width;
        ctx.beginPath();
        ctx.arc(pairCx, cy, rp.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (anim.flash > 0) {
        const fg = ctx.createRadialGradient(pairCx, cy, 4, pairCx, cy, 125);
        fg.addColorStop(0, `rgba(255, 248, 210, ${anim.flash.toFixed(2)})`);
        fg.addColorStop(0.45, `rgba(92, 232, 255, ${(anim.flash * 0.45).toFixed(2)})`);
        fg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(pairCx, cy, 125, 0, Math.PI * 2);
        ctx.fill();
        anim.flash = Math.max(0, anim.flash - dt * 1.8);
      }

      const bounce = Math.sin(anim.elapsed * 22) * Math.exp(-anim.elapsed * 3.5) * 4;
      const cX = cx + Math.min(w * 0.3, 104) - anim.elapsed * 16;
      this.drawCuteBlackHole(ctx, pairCx, cy, bhRadius(midBase) + bounce, '#c98bff', `合体1号 ${fmt(midMass)}☀️`, false, 'happy', cX, cy, null, spinArg, 1);
      this.drawCuteBlackHole(ctx, cX, cy, bhRadius(anim.massC), '#52f0a8', `小绿 ${fmt(anim.massC * sc)}☀️`, true, 'excited', pairCx, cy, null, spinArg, -1);

      if (anim.elapsed > 0.9) {
        anim.mode = 'spin2';
        anim.elapsed = 0;
        anim.angle = Math.PI;
        anim.ripples = [];
        anim.trailA = [];
        anim.trailB = [];
        this.setData({
          stageStep: 1,
          launchText: '🌀 第 2 步合并中...',
          stageBoom: false,
          stageRing: false,
          stageRecoil: false,
          stageTagText: '1/4 🌀 旋进'
        });
        sound.playMergerSound(this.data.soundOn);
      }
      this.drawMergerWave(ctx, w, h, 'boom1', Math.min(1, anim.elapsed / 0.9));
    } else if (anim.mode === 'spin2') {
      anim.elapsed += dt;
      const dur = 1.15;
      const p = Math.min(1, anim.elapsed / dur);
      const ease = p * p;
      const sep = maxSep * (1 - 0.94 * ease);
      anim.angle += dt * (2.2 + ease * 16.5);

      const midMass = anim.result ? anim.result.midMass : pairTotal * sc * 0.95;
      const midBase = midMass / sc;
      const tot2 = midBase + anim.massC;
      const r1 = sep * (anim.massC / tot2);
      const r2 = sep * (midBase / tot2);
      const x1 = cx + Math.cos(anim.angle) * r1;
      const y1 = cy + Math.sin(anim.angle) * r1 * aspect;
      const x2 = cx - Math.cos(anim.angle) * r2;
      const y2 = cy - Math.sin(anim.angle) * r2 * aspect;

      if (dt > 0) {
        anim.trailA.push({ x: x1, y: y1 });
        anim.trailB.push({ x: x2, y: y2 });
        if (anim.trailA.length > 16) anim.trailA.shift();
        if (anim.trailB.length > 16) anim.trailB.shift();
      }

      ctx.strokeStyle = `rgba(201, 139, 255, ${(0.25 + p * 0.5).toFixed(2)})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(cx, cy, sep * 0.52, sep * 0.52 * aspect, 0, 0, Math.PI * 2);
      ctx.stroke();

      this.drawOrbitTrail(ctx, anim.trailA, '#c98bff');
      this.drawOrbitTrail(ctx, anim.trailB, '#52f0a8');
      if (p > 0.52) {
        this.drawTidalBridge(ctx, x1, y1, x2, y2, (p - 0.52) / 0.48);
      }

      const mAbove = y1 < y2;
      this.drawCuteBlackHole(ctx, x1, y1, bhRadius(midBase), '#c98bff', p < 0.5 ? `合体1号 ${fmt(midMass)}☀️` : '', mAbove, 'excited', x2, y2, null, spinArg, 1);
      this.drawCuteBlackHole(ctx, x2, y2, bhRadius(anim.massC), '#52f0a8', p < 0.5 ? `小绿 ${fmt(anim.massC * sc)}☀️` : '', !mAbove, 'excited', x1, y1, null, spinArg, -1);
      this.drawMergerWave(ctx, w, h, 'spin2', p);

      if (p >= 1) {
        anim.mode = 'boom';
        anim.elapsed = 0;
        this.triggerBoom(cx, cy, total * 1.25);
        this.setPopText(`💥 二次连环爆发！共损 ${anim.result.lossText}☀️`);

        if (!anim.recorded && anim.result) {
          anim.recorded = true;
          this.records.push(anim.result);
          this.setData({
            latest: anim.result,
            funCompareText: anim.result.cosmicSummary || '',
            chipPop: true,
            stageStep: 2,
            stageBoom: true,
            stageRing: false,
            stageRecoil: false,
            stageTagText: '2/4 💥 并合'
          });
          setTimeout(() => {
            this.setData({ chipPop: false });
          }, 550);
          this.refreshComparisonState();
        }
      }
    } else if (anim.mode === 'boom' || anim.mode === 'ringdown' || anim.mode === 'recoil' || anim.mode === 'done') {
      anim.elapsed += dt;

      if (anim.mode === 'ringdown') {
        anim.ringWaveTimer += dt;
        if (anim.ringWaveTimer >= 0.28 && anim.elapsed < 1.55) {
          anim.ringWaveTimer = 0;
          const decay = Math.exp(-anim.elapsed * 1.45);
          anim.ripples.push({
            r: bhRadius((anim.result ? anim.result.finalMass : total * sc * 0.95) / sc) + 5,
            speed: 120,
            alpha: 0.7 * decay,
            width: Math.max(1.2, 3.2 * decay),
            color: anim.elapsed < 0.75 ? '#c98bff' : '#5ce8ff'
          });
        }
      }

      if (anim.mode === 'recoil') {
        const recDur = physics.clampRecoilDuration(anim.recoilDuration);
        const p = Math.min(1, anim.elapsed / recDur);
        const ease = 1 - Math.pow(1 - p, 3);
        if (anim.recoilHasKick) {
          anim.recoilX = anim.recoilTargetX * ease;
          anim.recoilY = anim.recoilTargetY * ease;
          if (dt > 0) {
            anim.recoilTrail.push({ x: cx + anim.recoilX, y: cy + anim.recoilY });
            const maxTrail = Math.min(60, Math.round((anim.recoilSuper ? 26 : 20) * (recDur / 2)));
            if (anim.recoilTrail.length > maxTrail) anim.recoilTrail.shift();

            anim.recoilArcTimer += dt;
            const arcInterval = anim.recoilSuper ? 0.34 : 0.48;
            if (p < 0.85 && anim.recoilArcTimer >= arcInterval) {
              anim.recoilArcTimer = 0;
              const jetAngle = anim.recoilDir > 0 ? Math.PI : 0;
              const jetColors = anim.recoilSuper ? ['#ffd059', '#ff79c6', '#52f0a8', '#5ce8ff'] : ['#52f0a8', '#ffd059'];
              anim.recoilArcs.push({
                r: 18,
                speed: anim.recoilSuper ? 165 : 132,
                alpha: anim.recoilSuper ? 0.86 : 0.72,
                width: anim.recoilSuper ? 3.8 : 3.0,
                a0: jetAngle - (anim.recoilSuper ? 0.72 : 0.58),
                a1: jetAngle + (anim.recoilSuper ? 0.72 : 0.58),
                color: jetColors[Math.floor(Math.random() * jetColors.length)]
              });
            }

            const sparkProb = anim.recoilSuper ? 0.92 : 0.55;
            if (p < (anim.recoilSuper ? 0.85 : 0.7) && Math.random() < sparkProb) {
              const count = anim.recoilSuper ? 2 : 1;
              for (let s = 0; s < count; s++) {
                const rnd = Math.random();
                anim.sparks.push({
                  x: cx + anim.recoilX - anim.recoilDir * 14,
                  y: cy + anim.recoilY + (Math.random() - 0.5) * (anim.recoilSuper ? 20 : 14),
                  vx: -anim.recoilDir * ((anim.recoilSuper ? 120 : 80) + Math.random() * (anim.recoilSuper ? 120 : 80)),
                  vy: (Math.random() - 0.5) * (anim.recoilSuper ? 56 : 38),
                  life: anim.recoilSuper ? 0.68 : 0.55,
                  size: Math.random() * (anim.recoilSuper ? 2.8 : 2.2) + 1.3,
                  color: anim.recoilSuper
                    ? (rnd < 0.35 ? '#ffd059' : rnd < 0.7 ? '#ff79c6' : '#52f0a8')
                    : (rnd > 0.5 ? '#52f0a8' : '#5ce8ff')
                });
              }
            }
          }
        } else {
          const normT = p * 1.45;
          anim.recoilX = Math.sin(normT * 16) * Math.exp(-normT * 3.2) * 4;
          anim.recoilY = 0;
        }
      }

      const bhX = cx + anim.recoilX;
      const bhY = cy + anim.recoilY;

      for (let i = anim.ripples.length - 1; i >= 0; i--) {
        const rp = anim.ripples[i];
        rp.r += rp.speed * dt;
        rp.alpha -= dt * 0.6;
        if (rp.alpha <= 0) {
          anim.ripples.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = rp.alpha;
        ctx.strokeStyle = rp.color;
        ctx.lineWidth = rp.width;
        ctx.beginPath();
        ctx.arc(cx, cy, rp.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      for (let i = anim.recoilArcs.length - 1; i >= 0; i--) {
        const arc = anim.recoilArcs[i];
        arc.r += arc.speed * dt;
        arc.alpha -= dt * 0.68;
        if (arc.alpha <= 0) {
          anim.recoilArcs.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = Math.max(0, arc.alpha);
        ctx.strokeStyle = arc.color;
        ctx.lineWidth = arc.width;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(cx, cy, arc.r, arc.a0, arc.a1);
        ctx.stroke();
        ctx.restore();
      }

      if (anim.lensRing > 0) {
        const lr = (1 - anim.lensRing) * 150 + 14;
        ctx.save();
        ctx.globalAlpha = anim.lensRing * 0.88;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3.8 * anim.lensRing;
        ctx.beginPath();
        ctx.arc(cx, cy, lr, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#5ce8ff';
        ctx.lineWidth = 7.5 * anim.lensRing;
        ctx.globalAlpha = anim.lensRing * 0.34;
        ctx.beginPath();
        ctx.arc(cx, cy, lr + 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        anim.lensRing = Math.max(0, anim.lensRing - dt * 1.45);
      }

      if (anim.flash > 0) {
        const fg = ctx.createRadialGradient(cx, cy, 4, cx, cy, 145);
        fg.addColorStop(0, `rgba(255, 248, 210, ${anim.flash.toFixed(2)})`);
        fg.addColorStop(0.45, `rgba(92, 232, 255, ${(anim.flash * 0.45).toFixed(2)})`);
        fg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(cx, cy, 145, 0, Math.PI * 2);
        ctx.fill();
        anim.flash = Math.max(0, anim.flash - dt * 1.65);
      }

      if (anim.recoilTrail.length > 1) {
        if (anim.recoilSuper) {
          this.drawOrbitTrail(ctx, anim.recoilTrail, '#ff79c6');
          this.drawOrbitTrail(ctx, anim.recoilTrail, '#ffd059');
        } else {
          this.drawOrbitTrail(ctx, anim.recoilTrail, '#52f0a8');
        }
        if (anim.recoilHasKick && Math.sqrt(anim.recoilX * anim.recoilX + anim.recoilY * anim.recoilY) > 12) {
          ctx.save();
          ctx.strokeStyle = 'rgba(145, 186, 255, 0.45)';
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.arc(cx, cy, 8, 0, Math.PI * 2);
          ctx.stroke();

          // Dashed line from origin to merged BH
          ctx.strokeStyle = anim.recoilSuper ? 'rgba(255, 208, 89, 0.82)' : 'rgba(126, 247, 191, 0.78)';
          ctx.lineWidth = 1.6;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(bhX, bhY);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.fillStyle = 'rgba(182, 208, 255, 0.78)';
          ctx.font = 'bold 9.5px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('原合体点', cx, cy + 18);

          // Midpoint distance pill (use drawRoundedRectPath for WeChat Canvas 2D compatibility)
          const curRecDur = physics.clampRecoilDuration(anim.recoilDuration);
          const curDistKm = anim.mode === 'recoil'
            ? Math.round((anim.recoilSpeedKms || 0) * Math.min(curRecDur, anim.elapsed))
            : (anim.recoilDistanceKm || physics.computeRecoilDistanceKm(anim.recoilSpeedKms, curRecDur));
          const distLbl = `${anim.recoilSuper ? '⚡' : '🚀'} ${physics.formatDistanceKm(curDistKm, { compact: true })}`;
          const midX = (cx + bhX) * 0.5;
          const midY = (cy + bhY) * 0.5 + 20;
          ctx.font = 'bold 10px sans-serif';
          const tw = ctx.measureText(distLbl).width;
          drawRoundedRectPath(ctx, midX - tw / 2 - 7, midY - 10, tw + 14, 18, 9);
          ctx.fillStyle = 'rgba(8, 13, 36, 0.82)';
          ctx.fill();
          ctx.strokeStyle = anim.recoilSuper ? 'rgba(255, 208, 89, 0.8)' : 'rgba(82, 240, 168, 0.75)';
          ctx.lineWidth = 1.1;
          ctx.stroke();
          ctx.fillStyle = anim.recoilSuper ? '#ffe896' : '#b8ffde';
          ctx.fillText(distLbl, midX, midY + 3);
          ctx.restore();
        }
      }

      const baseFm = anim.result ? anim.result.finalMass : total * sc * 0.95;
      const displayFm = baseFm + anim.mergedExtraMass;
      const displayBaseFm = displayFm / sc;
      const fmText = fmt(displayFm);
      let wobble = null;
      let mood = 'happy';
      let extraR = 0;

      if (anim.mode === 'boom') {
        extraR = Math.sin(anim.elapsed * 24) * Math.exp(-anim.elapsed * 3.5) * 4;
        mood = 'excited';
      } else if (anim.mode === 'ringdown') {
        const decay = Math.exp(-anim.elapsed * 1.65);
        const osc = Math.sin(anim.elapsed * 21) * 0.24 * decay;
        wobble = { sx: 1 + osc, sy: 1 - osc, rot: anim.elapsed * 2.1 };
        mood = 'ringdown';

        const qR = bhRadius(displayBaseFm) * (1.82 + 0.42 * decay);
        ctx.save();
        ctx.translate(bhX, bhY);
        ctx.rotate(anim.elapsed * 2.1);
        ctx.strokeStyle = `rgba(201, 139, 255, ${(0.55 * decay).toFixed(2)})`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(0, 0, qR * (1 + 0.28 * decay), qR * (1 - 0.2 * decay), 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (anim.mode === 'recoil') {
        mood = anim.recoilHasKick ? 'recoil' : 'happy';
      } else if (anim.eatPulseMerged > 0) {
        extraR = Math.sin(anim.eatPulseMerged * Math.PI) * 6;
      }

      const bhGlow = anim.mode === 'recoil' && anim.recoilHasKick
        ? (anim.recoilSuper ? '#ffd059' : '#52f0a8')
        : '#c98bff';
      this.drawCuteBlackHole(
        ctx,
        bhX,
        bhY,
        bhRadius(displayBaseFm) + extraR,
        bhGlow,
        `合体大黑洞 ${fmText}☀️`,
        false,
        mood,
        bhX + anim.recoilDir * 40,
        bhY,
        wobble,
        anim.mode === 'recoil' && anim.recoilSuper ? anim.spinPhase : null,
        anim.recoilDir
      );

      if (anim.popText && anim.popAlpha > 0.01) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, anim.popAlpha));
        ctx.font = 'bold 11.5px sans-serif';
        ctx.textAlign = 'center';
        const tw = ctx.measureText(anim.popText).width;
        const px = Math.max(tw / 2 + 14, Math.min(w - tw / 2 - 14, bhX));
        const py = Math.max(46, bhY - bhRadius(displayBaseFm) - 20);
        const isRing = anim.mode === 'ringdown';
        const isRec = anim.mode === 'recoil';
        const isSup = isRec && anim.recoilSuper;
        drawRoundedRectPath(ctx, px - tw / 2 - 10, py - 13, tw + 20, 22, 10);
        ctx.fillStyle = isSup ? 'rgba(132, 32, 84, 0.85)' : isRec ? 'rgba(20, 128, 92, 0.28)' : isRing ? 'rgba(179, 128, 255, 0.25)' : 'rgba(255, 208, 89, 0.22)';
        ctx.fill();
        ctx.strokeStyle = isSup ? '#ffd059' : isRec ? 'rgba(82, 240, 168, 0.85)' : isRing ? 'rgba(201, 139, 255, 0.85)' : 'rgba(255, 208, 89, 0.78)';
        ctx.lineWidth = isSup ? 1.5 : 1.2;
        ctx.stroke();
        ctx.fillStyle = isSup ? '#fff2b2' : isRec ? '#c6ffe4' : isRing ? '#f2dcff' : '#ffe999';
        ctx.fillText(anim.popText, px, py + 2);
        ctx.restore();
      }

      const stageProg = anim.mode === 'boom' ? anim.elapsed / 0.85 : anim.mode === 'ringdown' ? anim.elapsed / 1.85 : 1;
      this.drawMergerWave(ctx, w, h, anim.mode, stageProg);

      if (anim.mode === 'boom' && anim.elapsed > 0.85) {
        anim.mode = 'ringdown';
        anim.elapsed = 0;
        anim.ringWaveTimer = 0.2;
        this.setPopText('🔔 振铃阶段：余波逐渐衰减！');
        this.setData({
          stageStep: 3,
          launchText: '🔔 振铃衰减中...',
          stageBoom: false,
          stageRing: true,
          stageRecoil: false,
          stageSuperkick: false,
          stageTagText: '3/4 🔔 振铃'
        });
        sound.playRingdownSound(this.data.soundOn);
      } else if (anim.mode === 'ringdown' && anim.elapsed > 1.85) {
        anim.mode = 'recoil';
        anim.elapsed = 0;
        const recDurStart = physics.clampRecoilDuration(this.data.recoilDuration);
        anim.recoilDuration = recDurStart;
        const visScale = physics.getRecoilVisualScale(recDurStart);
        anim.recoilArcTimer = 0;
        anim.recoilTrail = [{ x: cx, y: cy }];
        const midBaseR = anim.result ? anim.result.midMass / sc : pairTotal * 0.95;
        const m1 = anim.isTriple ? midBaseR : anim.massA;
        const m2 = anim.isTriple ? anim.massC : anim.massB;
        const rec = physics.computeRecoil(m1, m2, anim.highSpin);
        const dir = anim.isTriple ? 1 : (anim.massA >= anim.massB ? 1 : -1);
        anim.recoilAsym = rec.asym;
        anim.recoilHasKick = rec.hasKick;
        anim.recoilSuper = rec.isSuperkick;
        anim.recoilDir = dir;
        anim.recoilSpeedKms = rec.speedKms;
        anim.recoilDistanceKm = physics.computeRecoilDistanceKm(rec.speedKms, recDurStart);

        const mergedR = bhRadius(displayBaseFm);
        const maxSafeX = Math.max(24, w * 0.5 - mergedR - 20);
        const maxSafeY = Math.max(12, Math.min(cy - mergedR - 46, h - cy - mergedR - 28));

        if (rec.isSuperkick) {
          const speedFrac = Math.min(1, Math.max(0, (rec.speedKms - 2000) / 3000));
          const baseKickMag = Math.min(maxSafeX, maxSafeX * (0.76 + 0.24 * speedFrac));
          const kickMag = Math.min(maxSafeX, baseKickMag * visScale);
          anim.recoilTargetX = dir * kickMag;
          anim.recoilTargetY = -Math.min(maxSafeY, kickMag * 0.18);
          anim.shake = 9;
          anim.flash = 0.42;
          const jetAngle = dir > 0 ? Math.PI : 0;
          const jetColors = ['#ffd059', '#ff79c6', '#52f0a8', '#5ce8ff'];
          for (let k = 0; k < 8; k++) {
            anim.recoilArcs.push({
              r: 14 + k * 11,
              speed: 155 + k * 24,
              alpha: 0.96 - k * 0.08,
              width: 4.8 - k * 0.32,
              a0: jetAngle - 0.78,
              a1: jetAngle + 0.78,
              color: jetColors[k % jetColors.length]
            });
          }
          this.setPopText(`⚡ 超级反冲！${anim.recoilSpeedKms} km/s · ${recDurStart}秒飞出 ${physics.formatDistanceKm(anim.recoilDistanceKm, { compact: true })}`);
        } else if (rec.hasKick) {
          const baseKickMag = Math.min(maxSafeX * 0.92, 44 + rec.asym * w * 0.28);
          const kickMag = Math.min(maxSafeX, baseKickMag * visScale);
          anim.recoilTargetX = dir * kickMag;
          anim.recoilTargetY = -Math.min(maxSafeY, kickMag * 0.14);
          const jetAngle = dir > 0 ? Math.PI : 0;
          for (let k = 0; k < 5; k++) {
            anim.recoilArcs.push({
              r: 18 + k * 12,
              speed: 128 + k * 20,
              alpha: 0.9 - k * 0.1,
              width: 4 - k * 0.35,
              a0: jetAngle - 0.65,
              a1: jetAngle + 0.65,
              color: k % 2 === 0 ? '#52f0a8' : '#ffd059'
            });
          }
          this.setPopText(`🚀 反冲踢飞！${anim.recoilSpeedKms} km/s · ${recDurStart}秒飞出 ${physics.formatDistanceKm(anim.recoilDistanceKm, { compact: true })}`);
        } else {
          anim.recoilTargetX = 0;
          anim.recoilTargetY = 0;
          for (let k = 0; k < 2; k++) {
            const aCenter = k === 0 ? 0 : Math.PI;
            anim.recoilArcs.push({
              r: 20,
              speed: 105,
              alpha: 0.72,
              width: 2.6,
              a0: aCenter - 0.55,
              a1: aCenter + 0.55,
              color: '#5ce8ff'
            });
          }
          this.setPopText('🚀 质量对称，稳稳留在原地！');
        }
        this.setData({
          stageStep: 4,
          launchText: rec.isSuperkick ? '⚡ 超级反冲中...' : '🚀 引力波反冲中...',
          stageBoom: false,
          stageRing: false,
          stageRecoil: !rec.isSuperkick,
          stageSuperkick: rec.isSuperkick,
          stageTagText: rec.isSuperkick ? '4/4 ⚡ 超级反冲' : '4/4 🚀 反冲'
        });
        sound.playRecoilSound(this.data.soundOn, rec.hasKick, rec.isSuperkick);
      } else if (anim.mode === 'recoil' && anim.elapsed >= physics.clampRecoilDuration(anim.recoilDuration)) {
        anim.mode = 'done';
        this.setPopText(
          anim.recoilSuper
            ? `⚡ 超级反冲 ${anim.recoilSpeedKms} km/s · 飞出星系！`
            : anim.recoilHasKick
              ? `✨ 反冲 ${anim.recoilSpeedKms} km/s 完成！`
              : '✨ 四阶段合并完成！'
        );
        this.setData({
          busy: false,
          paused: false,
          stageStep: 5,
          launchText: '🔄 再合并一次',
          stageBoom: false,
          stageRing: false,
          stageRecoil: false,
          stageSuperkick: false,
          stageTagText: '🎉 完成'
        });
      }
    }

    // Update & draw feeding stars
    for (let i = anim.feedingStars.length - 1; i >= 0; i--) {
      const fs = anim.feedingStars[i];
      fs.progress += dt / fs.dur;
      fs.spin += dt * 7;

      const tgt = fs.target === 'A' ? posA : fs.target === 'B' ? posB : fs.target === 'C' ? posC : { x: cx + anim.recoilX, y: cy + anim.recoilY };
      const p = Math.min(1, fs.progress);
      const ease = p * p;
      const midX = (fs.startX + tgt.x) * 0.5;
      const midY = (fs.startY + tgt.y) * 0.5 + fs.curve;
      const inv = 1 - ease;
      const nx = inv * inv * fs.startX + 2 * inv * ease * midX + ease * ease * tgt.x;
      const ny = inv * inv * fs.startY + 2 * inv * ease * midY + ease * ease * tgt.y;
      fs.x = nx;
      fs.y = ny;

      if (dt > 0 && Math.random() < 0.7) {
        anim.sparks.push({
          x: nx + (Math.random() - 0.5) * 5,
          y: ny + (Math.random() - 0.5) * 5,
          vx: (tgt.x - nx) * 1.4 + (Math.random() - 0.5) * 16,
          vy: (tgt.y - ny) * 1.4 + (Math.random() - 0.5) * 16,
          life: 0.42,
          size: Math.random() * 2 + 1,
          color: Math.random() > 0.4 ? '#ffe066' : '#ff9b3d'
        });
      }

      if (p >= 1) {
        anim.feedingStars.splice(i, 1);
        sound.playEatStarSound(this.data.soundOn);
        for (let k = 0; k < 12; k++) {
          const a = (Math.PI * 2 * k) / 12;
          const spd = 45 + Math.random() * 75;
          anim.sparks.push({
            x: tgt.x,
            y: tgt.y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            life: 0.72,
            size: Math.random() * 2.4 + 1.2,
            color: k % 2 === 0 ? '#ffe066' : '#ff9b3d'
          });
        }

        const maxM = physics.getMaxBaseMass(this.data.massScale);
        if (fs.target === 'A' && anim.mode === 'idle') {
          const nextA = Math.min(maxM, this.data.massA + fs.mass);
          const texts = this.buildMassTexts(nextA, this.data.massB, this.data.massC, this.data.bhCount, this.data.massScale);
          anim.eatPulseA = 1;
          anim.massA = nextA;
          anim.floatTexts.push({ x: tgt.x, y: tgt.y - 22, text: `😋 大橘 +${fmt(fs.mass * sc)}☀️`, color: '#ffd059', life: 1 });
          this.setData({
            massA: nextA,
            ...texts,
            stageTagText: `☀️ 大橘吞掉恒星！质量增至 ${fmt(nextA * sc)} ☀️`
          });
        } else if (fs.target === 'B' && anim.mode === 'idle') {
          const nextB = Math.min(maxM, this.data.massB + fs.mass);
          const texts = this.buildMassTexts(this.data.massA, nextB, this.data.massC, this.data.bhCount, this.data.massScale);
          anim.eatPulseB = 1;
          anim.massB = nextB;
          anim.floatTexts.push({ x: tgt.x, y: tgt.y - 22, text: `😋 小蓝 +${fmt(fs.mass * sc)}☀️`, color: '#8af1ff', life: 1 });
          this.setData({
            massB: nextB,
            ...texts,
            stageTagText: `☀️ 小蓝吞掉恒星！质量增至 ${fmt(nextB * sc)} ☀️`
          });
        } else if (fs.target === 'C' && anim.mode === 'idle') {
          const nextC = Math.min(maxM, this.data.massC + fs.mass);
          const texts = this.buildMassTexts(this.data.massA, this.data.massB, nextC, this.data.bhCount, this.data.massScale);
          anim.eatPulseC = 1;
          anim.massC = nextC;
          anim.floatTexts.push({ x: tgt.x, y: tgt.y - 22, text: `😋 小绿 +${fmt(fs.mass * sc)}☀️`, color: '#6ef7b8', life: 1 });
          this.setData({
            massC: nextC,
            ...texts,
            stageTagText: `☀️ 小绿吞掉恒星！质量增至 ${fmt(nextC * sc)} ☀️`
          });
        } else if (fs.target === 'merged' && anim.mode === 'done') {
          anim.mergedExtraMass += fs.mass * sc;
          anim.eatPulseMerged = 1;
          const baseFm = anim.result ? anim.result.finalMass : total * sc * 0.95;
          anim.floatTexts.push({ x: cx + anim.recoilX, y: cy + anim.recoilY - 26, text: `😋 合体 +${fmt(fs.mass * sc)}☀️`, color: '#e5b8ff', life: 1 });
          this.setData({
            stageTagText: `☀️ 合体黑洞吞恒星！当前 ${fmt(baseFm + anim.mergedExtraMass)} ☀️`
          });
        }
      } else {
        const stretch = p > 0.45 ? (p - 0.45) * 1.15 : 0;
        const stretchAngle = Math.atan2(tgt.y - ny, tgt.x - nx);
        const starR = Math.max(4.5, 9.5 * (1 - p * 0.35));
        this.drawFeedingStar(ctx, nx, ny, starR, fs.spin, stretch, stretchAngle, fmt(fs.mass * sc));
      }
    }

    for (let i = anim.sparks.length - 1; i >= 0; i--) {
      const sp = anim.sparks[i];
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.vx *= 0.96;
      sp.vy *= 0.96;
      sp.life -= dt * 0.94;
      if (sp.life <= 0) {
        anim.sparks.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = Math.max(0, sp.life);
      ctx.fillStyle = sp.color;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (let i = anim.floatTexts.length - 1; i >= 0; i--) {
      const ft = anim.floatTexts[i];
      ft.y -= dt * 32;
      ft.life -= dt * 0.85;
      if (ft.life <= 0) {
        anim.floatTexts.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = Math.min(1, ft.life * 1.5);
      ctx.font = 'bold 12.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }

    for (let i = anim.confetti.length - 1; i >= 0; i--) {
      const cf = anim.confetti[i];
      cf.x += cf.vx * dt;
      cf.y += cf.vy * dt;
      cf.rot += cf.vr * dt;
      cf.life -= dt * 0.38;
      if (cf.life <= 0 || cf.y > h + 20) {
        anim.confetti.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.translate(cf.x, cf.y);
      ctx.rotate(cf.rot);
      ctx.globalAlpha = Math.min(1, cf.life * 2);
      ctx.fillStyle = cf.color;
      ctx.fillRect(-cf.size / 2, -cf.size / 2, cf.size, cf.size * 0.6);
      ctx.restore();
    }

    ctx.restore();
  },

  /* ==================== Chart Canvas 2D & Report Export ==================== */

  drawChartOnCtx(ctx, w, h, filteredRecords, scaleMode, options) {
    const opts = options || {};
    const maxBars = opts.maxBars || 5;
    const shown = filteredRecords.slice(-maxBars);

    if (shown.length === 0) {
      if (!opts.skipUnitSync) {
        const emptyExp = String(physics.getEmptyChartExp(this.data.massScale));
        if (emptyExp !== this.data.chartUnitExp) {
          this.setData({ chartUnitExp: emptyExp });
        }
      }
      ctx.fillStyle = '#9bb5e6';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      const emptyMsg = this.records.length === 0
        ? '完成合并后，柱子就会在这里长高哦！✨'
        : `当前「${physics.getMassScaleTierLabel(this.data.chartTierFilter)}」筛选下暂无记录`;
      ctx.fillText(emptyMsg, w / 2, h / 2);
      return;
    }

    const isLog = scaleMode === 'log';
    const padL = isLog ? 42 : 38;
    const padR = 12;
    const padT = 24;
    const padB = 38;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    const palette = [
      ['#ffd059', '#ff7b54'],
      ['#5ce8ff', '#5f7cff'],
      ['#7ef7bf', '#2ec4b6'],
      ['#ff9ae0', '#9b6dff']
    ];

    let logScale = null;
    let chartDiv = 1e3;
    let maxVal = 1;

    if (isLog) {
      logScale = physics.getLogChartScale(shown.map(r => r.energyFoe));
      const span = Math.max(1, logScale.maxExp - logScale.minExp);
      ctx.strokeStyle = 'rgba(145, 186, 255, 0.16)';
      ctx.fillStyle = '#8ea7d8';
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'right';
      logScale.ticks.forEach((tk, idx) => {
        const frac = (tk - logScale.minExp) / span;
        const y = padT + plotH - frac * plotH;
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(w - padR, y);
        ctx.stroke();
        ctx.fillText(logScale.tickLabels[idx], padL - 5, y + 3);
      });
    } else {
      const scObj = physics.getChartScale(shown, this.data.massScale);
      chartDiv = scObj.divisor;
      if (!opts.skipUnitSync && String(scObj.exp) !== this.data.chartUnitExp) {
        this.setData({ chartUnitExp: String(scObj.exp) });
      }
      const vals = shown.map(r => r.energyFoe / chartDiv);
      maxVal = Math.max.apply(null, vals.concat([1])) * 1.24;

      ctx.strokeStyle = 'rgba(145, 186, 255, 0.16)';
      ctx.fillStyle = '#8ea7d8';
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'right';
      for (let i = 0; i <= 3; i++) {
        const y = padT + plotH - (plotH * i) / 3;
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(w - padR, y);
        ctx.stroke();
        ctx.fillText(((maxVal * i) / 3).toFixed(1), padL - 5, y + 3);
      }
    }

    const gap = Math.max(10, Math.min(20, plotW / (shown.length * 3.5)));
    const barW = Math.min(48, (plotW - gap * (shown.length + 1)) / shown.length);
    const startX = padL + (plotW - (barW * shown.length + gap * (shown.length - 1))) / 2;

    shown.forEach((rec, i) => {
      let barH = 8;
      let valLabel = '';
      if (isLog) {
        const span = Math.max(1, logScale.maxExp - logScale.minExp);
        const lv = Math.log10(Math.max(1e-6, rec.energyFoe));
        const frac = Math.max(0.05, Math.min(1, (lv - logScale.minExp) / span));
        barH = Math.max(8, frac * plotH);
        valLabel = physics.formatCompactSci(rec.energyFoe, 1);
      } else {
        const val = rec.energyFoe / chartDiv;
        barH = Math.max(8, (val / maxVal) * plotH);
        valLabel = val >= 0.01 ? val.toFixed(2) : '<0.01';
      }

      const x = startX + i * (barW + gap);
      const y = padT + plotH - barH;
      const colors = palette[i % palette.length];
      const grad = ctx.createLinearGradient(0, y, 0, padT + plotH);
      grad.addColorStop(0, colors[0]);
      grad.addColorStop(1, colors[1]);

      ctx.fillStyle = grad;
      const rad = Math.min(8, barW / 2.5, barH / 2);
      ctx.beginPath();
      ctx.moveTo(x, padT + plotH);
      ctx.lineTo(x, y + rad);
      ctx.quadraticCurveTo(x, y, x + rad, y);
      ctx.lineTo(x + barW - rad, y);
      ctx.quadraticCurveTo(x + barW, y, x + barW, y + rad);
      ctx.lineTo(x + barW, padT + plotH);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#fff5cf';
      ctx.font = 'bold 10.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(valLabel, x + barW / 2, y - 6);

      ctx.fillStyle = '#e5f0ff';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText(rec.eventLabel || rec.comboText || `${rec.m1}+${rec.m2}`, x + barW / 2, padT + plotH + 15);
      ctx.fillStyle = '#8fa8d9';
      ctx.font = '9.5px sans-serif';
      ctx.fillText(`共${rec.totalText || rec.total}☀️`, x + barW / 2, padT + plotH + 29);
    });
  },

  initAndDrawChart() {
    const run = () => {
      if (this.data.tab !== 'compare' || this.data.sheetOpen) return;
      const query = wx.createSelectorQuery().in(this);
      query.select('#chartCanvas').fields({ node: true, size: true }).exec(res => {
        if (!res || !res[0] || !res[0].node) return;
        const canvas = res[0].node;
        const dpr = getPixelRatio();
        const w = Math.max(240, res[0].width || 300);
        const h = Math.max(160, res[0].height || 195);

        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);

        const ctx = canvas.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        const filtered = this.getFilteredChartRecords();
        this.drawChartOnCtx(ctx, w, h, filtered, this.data.chartScaleMode);
      });
    };
    if (typeof wx.nextTick === 'function') {
      wx.nextTick(run);
    } else {
      setTimeout(run, 30);
    }
  },

  exportReportImage() {
    if (this.records.length === 0) {
      wx.showToast({ title: '请先完成至少一次合并', icon: 'none' });
      return;
    }
    const query = wx.createSelectorQuery().in(this);
    query.select('#reportCanvas').fields({ node: true }).exec(res => {
      if (!res || !res[0] || !res[0].node) {
        wx.showToast({ title: '画布初始化中，请重试', icon: 'none' });
        return;
      }
      const canvas = res[0].node;
      const rows = this.records.slice(-10);
      const W = 860;
      const rowH = 34;
      const chartH = 260;
      const tableY = 130 + chartH + 26;
      const H = Math.max(660, tableY + 56 + rows.length * rowH + 64);

      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      ctx.setTransform(1, 0, 0, 1, 0, 0);

      // Background
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#0a1030');
      bg.addColorStop(1, '#151242');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Header
      ctx.fillStyle = '#ffe588';
      ctx.font = 'bold 28px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('🌌 黑洞合并实验室 · 科学探究报告', 32, 50);

      ctx.fillStyle = '#b9d0f8';
      ctx.font = '15px sans-serif';
      const guessTxt = this.data.guessLabel ? `我的猜想：黑洞更重时${this.data.guessLabel}` : '我的猜想：未选择';
      const tierTxt = physics.getMassScaleTierLabel(this.data.chartTierFilter);
      const modeTxt = this.data.chartScaleMode === 'log' ? '对数刻度' : '线性刻度';
      ctx.fillText(`${guessTxt}   |   探究进度：${this.data.stars}/5 颗星   |   图表：${modeTxt} · ${tierTxt}`, 32, 82);

      ctx.fillStyle = '#8fa9db';
      ctx.font = '13px sans-serif';
      ctx.fillText(`共记录 ${this.records.length} 组模拟（模型假设：合并质量损失固定 5%，E = mc²，1 foe = 10⁴⁴ J）`, 32, 108);

      // Chart card
      drawRoundedRectPath(ctx, 28, 124, W - 56, chartH, 16);
      ctx.fillStyle = 'rgba(20, 30, 72, 0.94)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(145, 186, 255, 0.36)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.save();
      ctx.translate(40, 134);
      const filtered = this.getFilteredChartRecords();
      this.drawChartOnCtx(ctx, W - 80, chartH - 20, filtered.length ? filtered : this.records, this.data.chartScaleMode, {
        maxBars: 8,
        skipUnitSync: true
      });
      ctx.restore();

      // Table card
      const tableH = 50 + rows.length * rowH + 14;
      drawRoundedRectPath(ctx, 28, tableY, W - 56, tableH, 16);
      ctx.fillStyle = 'rgba(20, 30, 72, 0.94)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(145, 186, 255, 0.36)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const cols = [44, 96, 270, 385, 515, 650];
      const headers = ['#', '黑洞组合 (☀️)', '损失质量', '释放能量 (foe)', '反冲速度', '超新星换算'];
      ctx.fillStyle = '#82eeff';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'left';
      headers.forEach((hd, idx) => {
        ctx.fillText(hd, cols[idx], tableY + 32);
      });

      ctx.strokeStyle = 'rgba(145, 186, 255, 0.25)';
      ctx.beginPath();
      ctx.moveTo(40, tableY + 44);
      ctx.lineTo(W - 40, tableY + 44);
      ctx.stroke();

      rows.forEach((r, idx) => {
        const ry = tableY + 70 + idx * rowH;
        const seq = this.records.length - rows.length + idx + 1;
        const eq = physics.computeCosmicEquivalents(r.energyFoe, r.energyJ);
        ctx.fillStyle = idx % 2 === 0 ? '#eef5ff' : '#cfe2ff';
        ctx.font = '13.5px sans-serif';
        ctx.fillText(String(seq), cols[0], ry);
        const combo = r.eventLabel ? `${r.eventLabel} (${r.comboText})` : r.comboText;
        ctx.fillText(combo.slice(0, 18), cols[1], ry);
        ctx.fillText(`${r.lossText} ☀️`, cols[2], ry);
        ctx.fillText(`${r.energyMantissa}×10${physics.toSuperscript(r.energyExp)}`, cols[3], ry);
        ctx.fillStyle = r.isSuperkick ? '#ff9ae0' : '#7ef7bf';
        ctx.fillText(r.recoilDisplay || `${r.recoilSpeedKms || 0} km/s`, cols[4], ry);
        ctx.fillStyle = '#ffe599';
        ctx.fillText(eq.supernovaeText, cols[5], ry);
      });

      // Footer
      ctx.fillStyle = '#8fa9db';
      ctx.font = '12.5px sans-serif';
      ctx.fillText('💡 科普示意模型 · 长按预览图即可保存到相册分享', 32, H - 22);

      wx.canvasToTempFilePath({
        canvas,
        fileType: 'png',
        quality: 1,
        success: out => {
          wx.previewImage({
            urls: [out.tempFilePath],
            current: out.tempFilePath
          });
        },
        fail: () => {
          wx.showToast({ title: '生成报告图失败，请重试', icon: 'none' });
        }
      });
    });
  }
});
