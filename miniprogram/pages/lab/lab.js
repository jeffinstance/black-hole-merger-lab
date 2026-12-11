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
    soundOn: true,
    sheetOpen: false,
    guess: '',
    guessLabel: '',
    massA: 10,
    massB: 10,
    busy: false,
    stars: 0,
    progressPercent: 0,
    recordCount: 0,
    latest: null,
    chipPop: false,
    stageBoom: false,
    stageTagText: '✨ 点下方按钮或画面开始合并',
    trophyTitle: '⭐ 探究进度：0 / 5 颗星',
    trophyDesc: '依次试试 10+10、20+20、30+30、40+40、50+50 五组，就能解锁“小小黑洞探险家”勋章！',
    presets: [
      { key: '10+10', icon: '🥉', a: 10, b: 10, cleared: false },
      { key: '20+20', icon: '🥈', a: 20, b: 20, cleared: false },
      { key: '30+30', icon: '🥇', a: 30, b: 30, cleared: false },
      { key: '40+40', icon: '👑', a: 40, b: 40, cleared: false },
      { key: '50+50', icon: '💎', a: 50, b: 50, cleared: false }
    ],
    displayRecords: []
  },

  onLoad() {
    this.records = [];
    this.clearedKeys = {};
    this.celebrated = false;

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
      elapsed: 0,
      angle: 0.4,
      massA: 10,
      massB: 10,
      result: null,
      recorded: false,
      shake: 0,
      flash: 0,
      ripples: [],
      sparks: [],
      confetti: [],
      popText: ''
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

  pickPreset(e) {
    if (this.data.busy) return;
    const a = Number(e.currentTarget.dataset.a);
    const b = Number(e.currentTarget.dataset.b);
    this.updateMasses(a, b);
  },

  stepMass(e) {
    if (this.data.busy) return;
    const target = e.currentTarget.dataset.target;
    const delta = Number(e.currentTarget.dataset.delta);
    const nextA = target === 'A' ? this.data.massA + delta : this.data.massA;
    const nextB = target === 'B' ? this.data.massB + delta : this.data.massB;
    this.updateMasses(nextA, nextB);
  },

  onSliderChange(e) {
    if (this.data.busy) return;
    const target = e.currentTarget.dataset.target;
    const val = Number(e.detail.value);
    const nextA = target === 'A' ? val : this.data.massA;
    const nextB = target === 'B' ? val : this.data.massB;
    this.updateMasses(nextA, nextB);
  },

  updateMasses(a, b) {
    const massA = Math.max(5, Math.min(300, Math.round(a)));
    const massB = Math.max(5, Math.min(300, Math.round(b)));
    this.setData({ massA, massB });

    if (this.anim.mode === 'idle' || this.anim.mode === 'done') {
      this.anim.massA = massA;
      this.anim.massB = massB;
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
    this.anim.mode = 'idle';
    this.anim.elapsed = 0;
    this.anim.massA = this.data.massA;
    this.anim.massB = this.data.massB;
    this.anim.ripples = [];
    this.anim.sparks = [];
    this.anim.flash = 0;
    this.anim.shake = 0;
    this.setData({
      busy: false,
      stageBoom: false,
      stageTagText: '✨ 点下方按钮或画面开始合并'
    });
  },

  startMerge() {
    if (this.data.busy) return;
    const res = physics.computeMerger(this.data.massA, this.data.massB);
    this.anim.mode = 'spin';
    this.anim.elapsed = 0;
    this.anim.massA = this.data.massA;
    this.anim.massB = this.data.massB;
    this.anim.result = res;
    this.anim.recorded = false;
    this.anim.ripples = [];
    this.anim.sparks = [];
    this.anim.flash = 0;
    this.anim.shake = 0;

    this.setData({
      busy: true,
      stageBoom: false,
      stageTagText: '🌀 加速旋转！黑洞正在互相靠近...'
    });
    sound.playMergerSound(this.data.soundOn);
  },

  clearRecords() {
    this.records = [];
    this.clearedKeys = {};
    this.celebrated = false;
    this.setData({
      latest: null,
      recordCount: 0,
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
      const ratio = (high.energyJ / low.energyJ).toFixed(2);

      if (this.data.guess === 'larger') {
        trophyTitle = '🏆 猜对啦！“小小黑洞探险家”勋章';
      } else if (this.data.guess === 'smaller' || this.data.guess === 'same') {
        trophyTitle = '🏆 发现新规律！“小小黑洞探险家”勋章';
      } else {
        trophyTitle = '🏆 闯关成功！“小小黑洞探险家”勋章';
      }

      trophyDesc = `总质量从 ${low.total}☀️ 增至 ${high.total}☀️，损失质量与释放能量同步扩大到 ${ratio} 倍！在 5% 模型中，黑洞总质量越大，根据 E=mc² 释放的能量越大。`;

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
    this.anim.popText = '💥 5% 质量变身超级能量！';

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

  drawCuteBlackHole(ctx, x, y, r, glowColor, label, labelAbove, mood, lookX, lookY) {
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

    if (mood === 'happy') {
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

  renderStageFrame() {
    const ctx = this.stageCtx;
    if (!ctx) return;

    const now = Date.now();
    const dt = Math.min(0.05, Math.max(0.008, (now - this.lastTime) / 1000));
    this.lastTime = now;

    const w = this.stageW;
    const h = this.stageH;
    const anim = this.anim;

    let sx = 0;
    let sy = 0;
    if (anim.shake > 0.1) {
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
    const total = anim.massA + anim.massB;

    if (anim.mode === 'idle') {
      anim.angle += dt * 0.72;
      const r1 = maxSep * (anim.massB / total);
      const r2 = maxSep * (anim.massA / total);
      const x1 = cx + Math.cos(anim.angle) * r1;
      const y1 = cy + Math.sin(anim.angle) * r1 * aspect;
      const x2 = cx - Math.cos(anim.angle) * r2;
      const y2 = cy - Math.sin(anim.angle) * r2 * aspect;

      ctx.strokeStyle = 'rgba(155, 198, 255, 0.18)';
      ctx.setLineDash([5, 6]);
      ctx.beginPath();
      ctx.ellipse(cx, cy, maxSep * 0.5, maxSep * 0.5 * aspect, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      const aAbove = y1 < y2;
      this.drawCuteBlackHole(ctx, x1, y1, bhRadius(anim.massA), '#ffb84d', `大橘 ${anim.massA}☀️`, aAbove, 'normal', x2, y2);
      this.drawCuteBlackHole(ctx, x2, y2, bhRadius(anim.massB), '#5ce8ff', `小蓝 ${anim.massB}☀️`, !aAbove, 'normal', x1, y1);
    } else if (anim.mode === 'spin') {
      anim.elapsed += dt;
      const dur = 1.25;
      const p = Math.min(1, anim.elapsed / dur);
      const ease = p * p;
      const sep = maxSep * (1 - 0.94 * ease);
      anim.angle += dt * (2 + ease * 16);

      const r1 = sep * (anim.massB / total);
      const r2 = sep * (anim.massA / total);
      const x1 = cx + Math.cos(anim.angle) * r1;
      const y1 = cy + Math.sin(anim.angle) * r1 * aspect;
      const x2 = cx - Math.cos(anim.angle) * r2;
      const y2 = cy - Math.sin(anim.angle) * r2 * aspect;

      ctx.strokeStyle = `rgba(92, 232, 255, ${(0.22 + p * 0.45).toFixed(2)})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(cx, cy, sep * 0.52, sep * 0.52 * aspect, 0, 0, Math.PI * 2);
      ctx.stroke();

      const aAbove = y1 < y2;
      this.drawCuteBlackHole(ctx, x1, y1, bhRadius(anim.massA), '#ffb84d', p < 0.5 ? `大橘 ${anim.massA}☀️` : '', aAbove, 'excited', x2, y2);
      this.drawCuteBlackHole(ctx, x2, y2, bhRadius(anim.massB), '#5ce8ff', p < 0.5 ? `小蓝 ${anim.massB}☀️` : '', !aAbove, 'excited', x1, y1);

      if (p >= 1) {
        anim.mode = 'boom';
        anim.elapsed = 0;
        this.triggerBoom(cx, cy, total);

        if (!anim.recorded && anim.result) {
          anim.recorded = true;
          this.records.push(anim.result);
          const key = `${anim.result.m1}+${anim.result.m2}`;
          if (key === '10+10' || key === '20+20' || key === '30+30' || key === '40+40' || key === '50+50') {
            this.clearedKeys[key] = true;
          }
          this.setData({
            latest: anim.result,
            chipPop: true,
            stageBoom: true,
            stageTagText: `💥 合并成功！${anim.result.rank}`
          });
          setTimeout(() => {
            this.setData({ chipPop: false });
          }, 550);
          this.refreshComparisonState();
        }
      }
    } else if (anim.mode === 'boom' || anim.mode === 'done') {
      anim.elapsed += dt;

      for (let i = anim.ripples.length - 1; i >= 0; i--) {
        const rp = anim.ripples[i];
        rp.r += rp.speed * dt;
        rp.alpha -= dt * 0.65;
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
        ctx.globalAlpha = sp.life;
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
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

      const fm = anim.result ? anim.result.finalMass : total * 0.95;
      const fmText = anim.result ? anim.result.finalMassText : physics.cleanNumber(fm);
      const bounce = anim.mode === 'done' ? 0 : Math.sin(anim.elapsed * 22) * Math.exp(-anim.elapsed * 3.8) * 4;
      this.drawCuteBlackHole(ctx, cx, cy, bhRadius(fm) + bounce, '#c98bff', `合体大黑洞 ${fmText}☀️`, false, 'happy', cx, cy);

      if (anim.popText) {
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        const tw = ctx.measureText(anim.popText).width;
        const py = cy - bhRadius(fm) - 20;
        drawRoundedRectPath(ctx, cx - tw / 2 - 10, py - 13, tw + 20, 22, 10);
        ctx.fillStyle = 'rgba(255, 208, 89, 0.22)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 208, 89, 0.78)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = '#ffe999';
        ctx.fillText(anim.popText, cx, py + 2);
      }

      if (anim.mode === 'boom' && anim.elapsed > 1.25) {
        anim.mode = 'done';
        this.setData({
          busy: false,
          stageBoom: false,
          stageTagText: '🎉 合并完成！换一组质量再玩一次'
        });
      }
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

  /* ==================== Chart Canvas 2D ==================== */

  initAndDrawChart() {
    const run = () => {
      if (this.data.tab !== 'compare' || this.data.sheetOpen) return;
      const query = wx.createSelectorQuery().in(this);
      query.select('#chartCanvas').fields({ node: true, size: true }).exec(res => {
        if (!res || !res[0] || !res[0].node) return;
        const canvas = res[0].node;
        const dpr = getPixelRatio();
        const w = Math.max(240, res[0].width || 300);
        const h = Math.max(160, res[0].height || 180);

        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);

        const ctx = canvas.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        if (this.records.length === 0) {
          ctx.fillStyle = '#9bb5e6';
          ctx.font = 'bold 13px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('完成合并后，柱子就会在这里长高哦！✨', w / 2, h / 2);
          return;
        }

        const shown = this.records.slice(-5);
        const vals = shown.map(r => r.energyUnit47);
        const maxVal = Math.max.apply(null, vals.concat([1])) * 1.24;
        const padL = 38;
        const padR = 10;
        const padT = 24;
        const padB = 38;
        const plotW = w - padL - padR;
        const plotH = h - padT - padB;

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

        const palette = [
          ['#ffd059', '#ff7b54'],
          ['#5ce8ff', '#5f7cff'],
          ['#7ef7bf', '#2ec4b6'],
          ['#ff9ae0', '#9b6dff']
        ];

        const gap = Math.max(10, Math.min(20, plotW / (shown.length * 3.5)));
        const barW = Math.min(44, (plotW - gap * (shown.length + 1)) / shown.length);
        const startX = padL + (plotW - (barW * shown.length + gap * (shown.length - 1))) / 2;

        shown.forEach((rec, i) => {
          const val = rec.energyUnit47;
          const barH = Math.max(8, (val / maxVal) * plotH);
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
          ctx.font = 'bold 11px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(val.toFixed(2), x + barW / 2, y - 6);

          ctx.fillStyle = '#e5f0ff';
          ctx.font = 'bold 10.5px sans-serif';
          ctx.fillText(`${rec.m1}+${rec.m2}`, x + barW / 2, padT + plotH + 15);
          ctx.fillStyle = '#8fa8d9';
          ctx.font = '9.5px sans-serif';
          ctx.fillText(`共${rec.total}☀️`, x + barW / 2, padT + plotH + 29);
        });
      });
    };
    if (typeof wx.nextTick === 'function') {
      wx.nextTick(run);
    } else {
      setTimeout(run, 30);
    }
  }
});
