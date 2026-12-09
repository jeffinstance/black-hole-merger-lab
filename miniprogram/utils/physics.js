const SOLAR_MASS_KG = 1.989e30;
const SPEED_OF_LIGHT = 299792458;
const C2 = SPEED_OF_LIGHT * SPEED_OF_LIGHT;
const TNT_JOULES_PER_TON = 4.184e9;
const MASS_LOSS_RATIO = 0.05;

function cleanNumber(n) {
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2)));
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

function computeMerger(m1, m2) {
  const total = m1 + m2;
  const loss = total * MASS_LOSS_RATIO;
  const finalMass = total - loss;
  const lossKg = loss * SOLAR_MASS_KG;
  const energyJ = lossKg * C2;
  const tntTons = energyJ / TNT_JOULES_PER_TON;

  let rank = '✨ 宇宙烟花级';
  if (total >= 120) rank = '👑 星系震撼级';
  else if (total >= 60) rank = '🔥 超新星风暴级';
  else if (total >= 40) rank = '⚡ 超级爆发级';

  const energySci = toScientificParts(energyJ, 2);
  const tntSci = toScientificParts(tntTons, 2);

  return {
    m1,
    m2,
    total,
    finalMass,
    finalMassText: cleanNumber(finalMass),
    loss,
    lossText: cleanNumber(loss),
    lossKg,
    energyJ,
    energyMantissa: energySci.mantissa,
    energyExp: energySci.exp,
    energyUnit47: energyJ / 1e47,
    tntTons,
    tntMantissa: tntSci.mantissa,
    tntExp: tntSci.exp,
    rank
  };
}

module.exports = {
  SOLAR_MASS_KG,
  SPEED_OF_LIGHT,
  TNT_JOULES_PER_TON,
  MASS_LOSS_RATIO,
  cleanNumber,
  toScientificParts,
  computeMerger
};
