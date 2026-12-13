const SOLAR_MASS_KG = 1.989e30;
const SPEED_OF_LIGHT = 299792458;
const C2 = SPEED_OF_LIGHT * SPEED_OF_LIGHT;
const FOE_J = 1e44;
const TNT_JOULES_PER_TON = 4.184e9;
const MASS_LOSS_RATIO = 0.05;

function cleanNumber(n) {
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2)));
}

function formatMass(m) {
  if (m >= 1e8) return `${cleanNumber(m / 1e8)}亿`;
  if (m >= 10000) return `${cleanNumber(m / 10000)}万`;
  return cleanNumber(m);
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

function computeMerger(m1, m2, m3) {
  const isTriple = typeof m3 === 'number' && m3 > 0;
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
  else if (total >= 120) rank = '👑 星系震撼级';
  else if (total >= 60) rank = '🔥 超新星风暴级';
  else if (total >= 40) rank = '⚡ 超级爆发级';

  const energySci = toScientificParts(energyFoe, 2);
  const tntSci = toScientificParts(tntTons, 2);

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

module.exports = {
  SOLAR_MASS_KG,
  SPEED_OF_LIGHT,
  FOE_J,
  TNT_JOULES_PER_TON,
  MASS_LOSS_RATIO,
  cleanNumber,
  formatMass,
  toScientificParts,
  computeMerger,
  computeRecoil
};
