// AUTO-GENERATED FILE — DO NOT EDIT DIRECTLY.
// Source: shared/physics.js
// Run `node scripts/sync.js` after editing shared/physics.js.

(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else if (root) {
    root.BHPhysics = factory();
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function () {
  'use strict';

  const SOLAR_MASS_KG = 1.989e30;
  const SPEED_OF_LIGHT = 299792458;
  const C2 = SPEED_OF_LIGHT * SPEED_OF_LIGHT;
  const FOE_J = 1e44;
  const TNT_JOULES_PER_TON = 4.184e9;
  const SOLAR_YEAR_J = 1.208e34;
  const SOLAR_LIFETIME_FOE = 1.208;
  const MASS_LOSS_RATIO = 0.05;
  const RECOIL_DURATION_MIN = 1;
  const RECOIL_DURATION_MAX = 10;
  const RECOIL_DURATION_DEFAULT = 2;

  function clampRecoilDuration(sec) {
    if (sec === null || sec === undefined || sec === '') return RECOIL_DURATION_DEFAULT;
    const n = Number(sec);
    if (!Number.isFinite(n)) return RECOIL_DURATION_DEFAULT;
    return Math.max(RECOIL_DURATION_MIN, Math.min(RECOIL_DURATION_MAX, n));
  }

  function computeRecoilDistanceKm(speedKms, durationSec) {
    const v = Number(speedKms);
    if (!Number.isFinite(v) || v <= 0) return 0;
    return Math.round(v * clampRecoilDuration(durationSec));
  }

  function formatDistanceKm(km, options) {
    const unit = options && options.compact ? 'km' : '千米';
    const val = Number(km);
    if (!Number.isFinite(val) || val <= 0) return `0 ${unit}`;
    if (val >= 1e8) return `${cleanNumber(val / 1e8)}亿 ${unit}`;
    if (val >= 1e4) return `${cleanNumber(val / 1e4)}万 ${unit}`;
    return `${cleanNumber(val)} ${unit}`;
  }

  function getRecoilVisualScale(durationSec) {
    const d = clampRecoilDuration(durationSec);
    return 0.25 + 0.75 * ((d - RECOIL_DURATION_MIN) / (RECOIL_DURATION_MAX - RECOIL_DURATION_MIN));
  }

  function getRecoilMotionProgress(p) {
    const n = Number(p);
    if (!Number.isFinite(n) || n <= 0) return 0;
    if (n >= 1) return 1;
    const a = 0.08;
    const denom = 1 - a / 2;
    if (n <= a) {
      return (n * n) / (2 * a * denom);
    }
    return (n - a / 2) / denom;
  }

  const SUPERSCRIPT_MAP = {
    '0': '⁰',
    '1': '¹',
    '2': '²',
    '3': '³',
    '4': '⁴',
    '5': '⁵',
    '6': '⁶',
    '7': '⁷',
    '8': '⁸',
    '9': '⁹',
    '-': '⁻'
  };

  const REAL_EVENTS = [
    {
      id: 'GW150914',
      name: 'GW150914',
      m1: 36,
      m2: 29,
      scale: 1,
      desc: '2015 年人类首次直接探测到引力波：36 + 29 ☀️ 合并，打开引力波天文学时代！'
    },
    {
      id: 'GW190521',
      name: 'GW190521',
      m1: 85,
      m2: 66,
      scale: 1,
      desc: '观测到中等质量黑洞诞生：85 + 66 ☀️ 剧烈并合，合体后超 140 ☀️！'
    },
    {
      id: 'SgrA',
      name: '人马座 A*',
      m1: 210,
      m2: 210,
      scale: 10000,
      desc: '210万 + 210万 ☀️ 合体后剩 399万 ☀️，接近银河系中心人马座 A*（约 400 万 ☀️）！'
    },
    {
      id: 'M87',
      name: 'M87*',
      m1: 35,
      m2: 33,
      scale: 1e8,
      desc: '35亿 + 33亿 ☀️ 合体后剩 64.6亿 ☀️，接近人类首张黑洞照片 M87*（约 65 亿 ☀️）！'
    },
    {
      id: 'TON618',
      name: 'TON 618',
      m1: 350,
      m2: 345,
      scale: 1e8,
      desc: '350亿 + 345亿 ☀️ 合体后剩 660.25亿 ☀️，接近猎犬座类星体中心巨兽 TON 618（约 660 亿 ☀️）！'
    },
    {
      id: 'PhoenixA',
      name: '凤凰座 A',
      m1: 530,
      m2: 525,
      scale: 1e8,
      desc: '530亿 + 525亿 ☀️ 合体后剩 1002.25亿 ☀️，接近凤凰座星系团中心黑洞凤凰座 A（约 1000 亿 ☀️），是目前已知最重的黑洞之一！'
    }
  ];

  function getMaxBaseMass(massScale) {
    return Number(massScale) >= 1e8 ? 600 : 300;
  }

  function toSuperscript(num) {
    return String(num)
      .split('')
      .map(ch => SUPERSCRIPT_MAP[ch] || ch)
      .join('');
  }

  function cleanNumber(n) {
    return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2)));
  }

  function formatMass(m) {
    if (m >= 1e8) return `${cleanNumber(m / 1e8)}亿`;
    if (m >= 10000) return `${cleanNumber(m / 10000)}万`;
    return cleanNumber(m);
  }

  function formatRatio(r) {
    if (r >= 1e8) return `${cleanNumber(r / 1e8)}亿`;
    if (r >= 10000) return `${cleanNumber(r / 10000)}万`;
    return r.toFixed(2);
  }

  function formatCompactSci(val, digits) {
    const parts = toScientificParts(val, typeof digits === 'number' ? digits : 1);
    if (parts.exp === '') return parts.mantissa;
    return `${parts.mantissa}×10${toSuperscript(parts.exp)}`;
  }

  function toScientificParts(val, digits) {
    const precision = typeof digits === 'number' ? digits : 2;
    if (!Number.isFinite(val) || val === 0) {
      return { mantissa: '0', exp: '' };
    }
    const rawExp = Math.floor(Math.log10(Math.abs(val)));
    let mantissa = Number((val / Math.pow(10, rawExp)).toFixed(precision));
    let exp = rawExp;
    if (mantissa >= 10) {
      mantissa = 1;
      exp += 1;
    }
    return {
      mantissa: mantissa.toFixed(precision),
      exp: String(exp)
    };
  }

  function toScientificHTML(val, digits, compact) {
    const parts = toScientificParts(val, digits);
    if (parts.exp === '') return parts.mantissa;
    const sep = compact ? '×10' : ' × 10';
    return `${parts.mantissa}${sep}<sup>${parts.exp}</sup>`;
  }

  function getEmptyChartExp(scale) {
    if (scale === 1e8) return 11;
    if (scale === 10000) return 7;
    return 3;
  }

  function getMassScaleTier(massScaleOrTotal) {
    const val = (massScaleOrTotal && typeof massScaleOrTotal === 'object')
      ? (typeof massScaleOrTotal.massScale === 'number' && massScaleOrTotal.massScale > 0
          ? massScaleOrTotal.massScale
          : Number(massScaleOrTotal.total || 0))
      : Number(massScaleOrTotal || 0);
    if (val >= 1e8) return 'yi';
    if (val >= 10000) return 'wan';
    return 'regular';
  }

  function getMassScaleTierLabel(tier) {
    if (tier === 'all') return '全部';
    if (tier === 'yi') return '亿级';
    if (tier === 'wan') return '万级';
    return '常规';
  }

  function getChartScale(records, emptyScale) {
    if (!Array.isArray(records) || records.length === 0) {
      const exp = getEmptyChartExp(emptyScale);
      return { exp, divisor: Math.pow(10, exp) };
    }
    let maxEnergy = 1e3;
    for (let i = 0; i < records.length; i++) {
      const e = records[i] && typeof records[i].energyFoe === 'number' ? records[i].energyFoe : 0;
      if (e > maxEnergy) maxEnergy = e;
    }
    const exp = maxEnergy >= 1e6 ? Math.floor(Math.log10(maxEnergy)) - 1 : 3;
    return { exp, divisor: Math.pow(10, exp) };
  }

  function getLogChartScale(energies) {
    const logs = [];
    if (Array.isArray(energies)) {
      for (let i = 0; i < energies.length; i++) {
        const item = energies[i];
        const e = (item && typeof item === 'object') ? Number(item.energyFoe) : Number(item);
        if (Number.isFinite(e) && e > 0) {
          logs.push(Math.log10(e));
        }
      }
    }

    if (logs.length === 0) {
      const ticks = [2, 3, 4, 5];
      return {
        minExp: 2,
        maxExp: 5,
        ticks,
        tickLabels: ticks.map(e => `10${toSuperscript(e)}`)
      };
    }

    const rawMin = Math.min.apply(null, logs);
    const rawMax = Math.max.apply(null, logs);
    const minExp = Math.floor(rawMin) - 1;
    let maxExp = Math.max(minExp + 2, Math.ceil(rawMax + 0.35));
    const span = maxExp - minExp;
    const step = span <= 4 ? 1 : span <= 8 ? 2 : Math.ceil(span / 4);
    maxExp = minExp + Math.ceil(span / step) * step;

    const ticks = [];
    for (let e = minExp; e <= maxExp; e += step) {
      ticks.push(e);
    }

    return {
      minExp,
      maxExp,
      ticks,
      tickLabels: ticks.map(e => `10${toSuperscript(e)}`)
    };
  }

  function formatCosmicMagnitude(val) {
    if (!Number.isFinite(val) || val <= 0) {
      return { num: '0', unit: '' };
    }
    function fmtNum(x) {
      if (x >= 100) return String(Math.round(x));
      if (x >= 10) return cleanNumber(Number(x.toFixed(1)));
      return cleanNumber(Number(x.toFixed(2)));
    }
    if (val >= 1e12) return { num: fmtNum(val / 1e12), unit: '万亿' };
    if (val >= 1e8) return { num: fmtNum(val / 1e8), unit: '亿' };
    if (val >= 1e4) return { num: fmtNum(val / 1e4), unit: '万' };
    return { num: fmtNum(val), unit: '' };
  }

  function computeCosmicEquivalents(energyFoe, energyJ) {
    const foe = Number.isFinite(energyFoe) && energyFoe > 0 ? energyFoe : 0;
    const joules = Number.isFinite(energyJ) && energyJ > 0 ? energyJ : foe * FOE_J;
    const supernovae = foe;
    const solarYears = joules / SOLAR_YEAR_J;
    const solarLifetimes = foe / SOLAR_LIFETIME_FOE;

    const snMag = formatCosmicMagnitude(supernovae);
    const slMag = formatCosmicMagnitude(solarLifetimes);

    const supernovaeText = `约 ${snMag.num} ${snMag.unit}颗超新星`;
    const solarLifetimesText = `约 ${slMag.num} ${slMag.unit}个太阳一生`;
    const solarYearsSci = toScientificParts(solarYears, 2);

    return {
      supernovae,
      solarYears,
      solarLifetimes,
      supernovaeText,
      solarLifetimesText,
      solarYearsSci,
      summaryText: `相当于 ${supernovaeText}爆发，或 ${solarLifetimesText}总辐射`
    };
  }

  function escapeCsvCell(val) {
    const str = val === null || typeof val === 'undefined' ? '' : String(val);
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function buildRecordsCSV(records, options) {
    const includeBom = !options || options.bom !== false;
    const headers = [
      '次数',
      '案例/模式',
      '黑洞组合(太阳质量)',
      '量级',
      '总质量(太阳质量)',
      '损失质量(太阳质量)',
      '合体后质量(太阳质量)',
      '释放能量(foe)',
      'TNT当量(吨)',
      '反冲速度(km/s)',
      '反冲时长(秒)',
      '反冲路程(千米)',
      '反冲类型',
      '超新星换算',
      '太阳一生换算'
    ];
    const lines = [headers.map(escapeCsvCell).join(',')];
    const list = Array.isArray(records) ? records : [];

    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      if (!r) continue;
      const tier = getMassScaleTier(r);
      const eSci = toScientificParts(r.energyFoe, 2);
      const tSci = toScientificParts(r.tntTons, 2);
      const eq = computeCosmicEquivalents(r.energyFoe, r.energyJ);
      const recoilKms = typeof r.recoilSpeedKms === 'number' ? r.recoilSpeedKms : 0;
      const recoilDur = clampRecoilDuration(r.recoilDuration);
      const recoilDistKm = typeof r.recoilDistanceKm === 'number'
        ? r.recoilDistanceKm
        : computeRecoilDistanceKm(recoilKms, recoilDur);
      const recoilType = r.isSuperkick
        ? '超级反冲(高速自旋)'
        : recoilKms > 0
          ? '普通反冲'
          : '无明显反冲';
      const row = [
        i + 1,
        r.eventLabel || (r.isTriple ? '三黑洞连环' : '双黑洞'),
        r.comboText || (r.isTriple ? `${formatMass(r.m1)}+${formatMass(r.m2)}+${formatMass(r.m3)}` : `${formatMass(r.m1)}+${formatMass(r.m2)}`),
        getMassScaleTierLabel(tier),
        r.totalText || formatMass(r.total),
        r.lossText || formatMass(r.loss),
        r.finalMassText || formatMass(r.finalMass),
        eSci.exp ? `${eSci.mantissa}×10^${eSci.exp}` : eSci.mantissa,
        tSci.exp ? `${tSci.mantissa}×10^${tSci.exp}` : tSci.mantissa,
        recoilKms,
        recoilDur,
        recoilDistKm,
        recoilType,
        eq.supernovaeText,
        eq.solarLifetimesText
      ];
      lines.push(row.map(escapeCsvCell).join(','));
    }

    return (includeBom ? '\uFEFF' : '') + lines.join('\r\n');
  }

  function computeMerger(m1, m2, m3, options) {
    const isTriple = typeof m3 === 'number' && m3 > 0;
    const longRank = Boolean(options && options.longRank);
    let total;
    let loss;
    let finalMass;
    let loss1 = null;
    let loss2 = null;
    let midMass = null;

    if (isTriple) {
      const total1 = m1 + m2;
      loss1 = total1 * MASS_LOSS_RATIO;
      midMass = total1 - loss1;
      const total2 = midMass + m3;
      loss2 = total2 * MASS_LOSS_RATIO;
      finalMass = total2 - loss2;
      total = m1 + m2 + m3;
      loss = loss1 + loss2;
    } else {
      total = m1 + m2;
      loss = total * MASS_LOSS_RATIO;
      finalMass = total - loss;
    }

    const lossKg = loss * SOLAR_MASS_KG;
    const energyJ = lossKg * C2;
    const energyFoe = energyJ / FOE_J;
    const tntTons = energyJ / TNT_JOULES_PER_TON;

    let rank = '✨ 宇宙烟花级';
    if (total >= 1e8) rank = '🪐 宇宙主宰级';
    else if (total >= 10000) rank = '🌌 宇宙巨兽级';
    else if (total >= 120) rank = longRank ? '👑 超级星系震撼级' : '👑 星系震撼级';
    else if (total >= 60) rank = '🔥 超新星风暴级';
    else if (total >= 40) rank = longRank ? '⚡ 超级能量爆发级' : '⚡ 超级爆发级';

    const energySci = toScientificParts(energyFoe, 2);
    const tntSci = toScientificParts(tntTons, 2);
    const cosmic = computeCosmicEquivalents(energyFoe, energyJ);

    return {
      m1,
      m2,
      m3: isTriple ? m3 : null,
      isTriple,
      comboText: isTriple ? `${formatMass(m1)}+${formatMass(m2)}+${formatMass(m3)}` : `${formatMass(m1)}+${formatMass(m2)}`,
      comboDisplay: isTriple ? `🟠 ${formatMass(m1)} + 🔵 ${formatMass(m2)} + 🟢 ${formatMass(m3)}` : `🟠 ${formatMass(m1)} + 🔵 ${formatMass(m2)}`,
      total,
      totalText: formatMass(total),
      midMass,
      midMassText: isTriple ? formatMass(midMass) : '',
      loss1,
      loss1Text: isTriple ? formatMass(loss1) : '',
      loss2,
      loss2Text: isTriple ? formatMass(loss2) : '',
      finalMass,
      finalMassText: formatMass(finalMass),
      loss,
      lossText: formatMass(loss),
      lossKg,
      energyJ,
      energyFoe,
      energyMantissa: energySci.mantissa,
      energyExp: energySci.exp,
      energyUnit3: energyFoe / 1e3,
      tntTons,
      tntMantissa: tntSci.mantissa,
      tntExp: tntSci.exp,
      supernovaeText: cosmic.supernovaeText,
      solarLifetimesText: cosmic.solarLifetimesText,
      rank
    };
  }

  function computeRecoil(m1, m2, highSpin) {
    const sum = Math.max(1e-9, m1 + m2);
    const asym = Math.abs(m1 - m2) / sum;
    const eta = (m1 * m2) / (sum * sum);
    const fourEta = Math.min(1, Math.max(0, 4 * eta));
    if (highSpin) {
      const speedKms = Math.round(2100 + Math.pow(fourEta, 1.35) * 2850);
      return {
        hasKick: true,
        isSuperkick: true,
        asym,
        fourEta,
        speedKms
      };
    }
    const hasKick = asym >= 0.05;
    return {
      hasKick,
      isSuperkick: false,
      asym,
      fourEta,
      speedKms: hasKick ? Math.round(180 + asym * 1650) : 0
    };
  }

  return {
    SOLAR_MASS_KG,
    SPEED_OF_LIGHT,
    FOE_J,
    TNT_JOULES_PER_TON,
    SOLAR_YEAR_J,
    SOLAR_LIFETIME_FOE,
    MASS_LOSS_RATIO,
    RECOIL_DURATION_MIN,
    RECOIL_DURATION_MAX,
    RECOIL_DURATION_DEFAULT,
    clampRecoilDuration,
    computeRecoilDistanceKm,
    formatDistanceKm,
    getRecoilVisualScale,
    getRecoilMotionProgress,
    REAL_EVENTS,
    getMaxBaseMass,
    toSuperscript,
    cleanNumber,
    formatMass,
    formatRatio,
    formatCompactSci,
    toScientificParts,
    toScientificHTML,
    getEmptyChartExp,
    getMassScaleTier,
    getMassScaleTierLabel,
    getChartScale,
    getLogChartScale,
    computeCosmicEquivalents,
    buildRecordsCSV,
    computeMerger,
    computeRecoil
  };
});
