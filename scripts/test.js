#!/usr/bin/env node
'use strict';

const assert = require('assert');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

const ROOT_DIR = path.resolve(__dirname, '..');
const SYNC_SCRIPT = path.join(__dirname, 'sync.js');
const { checkMiniprogramPhysics } = require('./sync');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ✔ ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  ✘ ${name}`);
    console.error(`    ${err.stack || err.message}`);
  }
}

function readText(relPath) {
  return fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
}

function walkFiles(dirPath, predicate) {
  const results = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, predicate));
    } else if (!predicate || predicate(full)) {
      results.push(full);
    }
  }
  return results;
}

function extractScripts(html) {
  const scripts = [];
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = re.exec(html)) !== null) {
    const attrs = match[1] || '';
    const body = match[2] || '';
    const srcMatch = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(attrs);
    scripts.push({
      src: srcMatch ? srcMatch[1] : null,
      body
    });
  }
  return scripts;
}

function checkJsSyntax(code, filename) {
  new vm.Script(code, { filename });
}

console.log('\n1. 同步一致性检查');

test('shared/physics.js 与 miniprogram/utils/physics.js 完全同步', () => {
  const res = checkMiniprogramPhysics();
  assert.strictEqual(res.ok, true, res.reason || '同步不一致');
});

test('scripts/sync.js --check 命令行返回成功', () => {
  execFileSync(process.execPath, [SYNC_SCRIPT, '--check'], {
    cwd: ROOT_DIR,
    stdio: 'pipe'
  });
});

console.log('\n2. 语法检查（vm.Script）');

for (const rel of [
  'shared/physics.js',
  'miniprogram/utils/physics.js',
  'miniprogram/utils/sound.js',
  'miniprogram/pages/lab/lab.js'
]) {
  test(`JS 语法正确: ${rel}`, () => {
    checkJsSyntax(readText(rel), rel);
  });
}

for (const rel of ['index.html', 'mobile.html']) {
  test(`HTML 内联 <script> 语法正确: ${rel}`, () => {
    const scripts = extractScripts(readText(rel));
    const inlineScripts = scripts.filter(s => !s.src);
    assert.ok(inlineScripts.length >= 1, `${rel} 应包含至少 1 个内联脚本`);
    inlineScripts.forEach((s, idx) => {
      checkJsSyntax(s.body, `${rel}#script-${idx + 1}`);
    });
  });
}

test('shared/physics.js 在浏览器全局环境中正确挂载 window.BHPhysics', () => {
  const code = readText('shared/physics.js');
  const sandbox = { window: {} };
  vm.runInNewContext(code, sandbox, { filename: 'shared/physics.js' });
  const browserApi = sandbox.window.BHPhysics;
  const nodeApi = require(path.join(ROOT_DIR, 'shared', 'physics.js'));
  assert.ok(browserApi && typeof browserApi === 'object', 'window.BHPhysics 应挂载成功');
  assert.deepStrictEqual(
    Object.keys(browserApi).sort(),
    Object.keys(nodeApi).sort(),
    '浏览器与 CommonJS 导出键应完全一致'
  );
  assert.deepStrictEqual(
    JSON.parse(JSON.stringify(browserApi.computeMerger(10, 10))),
    nodeApi.computeMerger(10, 10)
  );
});

console.log('\n3. 防回归规则检查');

test('miniprogram/ 中无 roundRect 调用', () => {
  const mpFiles = walkFiles(path.join(ROOT_DIR, 'miniprogram'), p => p.endsWith('.js'));
  assert.ok(mpFiles.length > 0, '应扫描到小程序 JS 文件');
  for (const file of mpFiles) {
    const content = fs.readFileSync(file, 'utf8');
    assert.strictEqual(
      /\broundRect\b/.test(content),
      false,
      `${path.relative(ROOT_DIR, file)} 不应使用 roundRect`
    );
  }
});

test('index.html 与 mobile.html 正确引用 shared/physics.js 且无重复内联物理实现', () => {
  for (const rel of ['index.html', 'mobile.html']) {
    const html = readText(rel);
    const scripts = extractScripts(html);
    assert.ok(
      scripts.some(s => s.src === 'shared/physics.js'),
      `${rel} 应通过 <script src="shared/physics.js"></script> 引入共享模块`
    );
    assert.ok(html.includes('window.BHPhysics'), `${rel} 应使用 window.BHPhysics`);
    assert.strictEqual(
      /const\s+SOLAR_MASS_KG\s*=/.test(html),
      false,
      `${rel} 不应重复定义 SOLAR_MASS_KG`
    );
    assert.strictEqual(
      /function\s+computeRecoil\s*\(/.test(html),
      false,
      `${rel} 不应重复定义 computeRecoil`
    );
  }
});

test('全仓库无残留旧单位（容焦 / RONNAJOULE / energyRJ）', () => {
  const targets = [
    path.join(ROOT_DIR, 'shared', 'physics.js'),
    path.join(ROOT_DIR, 'index.html'),
    path.join(ROOT_DIR, 'mobile.html'),
    path.join(ROOT_DIR, 'README.md'),
    ...walkFiles(path.join(ROOT_DIR, 'miniprogram'), p => /\.(js|wxml|wxss|json)$/.test(p))
  ];
  const forbidden = ['容焦', 'RONNAJOULE', 'energyRJ'];
  for (const file of targets) {
    const content = fs.readFileSync(file, 'utf8');
    for (const token of forbidden) {
      assert.strictEqual(
        content.includes(token),
        false,
        `${path.relative(ROOT_DIR, file)} 不应包含旧单位标记 ${token}`
      );
    }
  }
});

console.log('\n4. 物理计算与格式化断言');

const physics = require(path.join(ROOT_DIR, 'shared', 'physics.js'));
const mpPhysics = require(path.join(ROOT_DIR, 'miniprogram', 'utils', 'physics.js'));

test('shared/physics.js 与 miniprogram/utils/physics.js 导出完全一致', () => {
  assert.deepStrictEqual(Object.keys(physics).sort(), Object.keys(mpPhysics).sort());
  assert.strictEqual(physics.SOLAR_MASS_KG, 1.989e30);
  assert.strictEqual(physics.SPEED_OF_LIGHT, 299792458);
  assert.strictEqual(physics.FOE_J, 1e44);
  assert.strictEqual(physics.TNT_JOULES_PER_TON, 4.184e9);
  assert.strictEqual(physics.MASS_LOSS_RATIO, 0.05);
});

test('cleanNumber / formatMass 覆盖常规、万级、亿级与小数', () => {
  assert.strictEqual(physics.cleanNumber(10), '10');
  assert.strictEqual(physics.cleanNumber(1.50), '1.5');
  assert.strictEqual(physics.cleanNumber(2.345), '2.35');
  assert.strictEqual(physics.formatMass(10), '10');
  assert.strictEqual(physics.formatMass(27.55), '27.55');
  assert.strictEqual(physics.formatMass(10000), '1万');
  assert.strictEqual(physics.formatMass(150000), '15万');
  assert.strictEqual(physics.formatMass(1e8), '1亿');
  assert.strictEqual(physics.formatMass(2.5e8), '2.5亿');
});

test('formatRatio 覆盖常规、万级与亿级倍数', () => {
  assert.strictEqual(physics.formatRatio(1), '1.00');
  assert.strictEqual(physics.formatRatio(5), '5.00');
  assert.strictEqual(physics.formatRatio(10000), '1万');
  assert.strictEqual(physics.formatRatio(25000), '2.5万');
  assert.strictEqual(physics.formatRatio(1e8), '1亿');
  assert.strictEqual(physics.formatRatio(3.5e8), '3.5亿');
});

test('toScientificParts 与 toScientificHTML 正确格式化与进位', () => {
  assert.deepStrictEqual(physics.toScientificParts(0, 2), { mantissa: '0', exp: '' });
  assert.deepStrictEqual(physics.toScientificParts(NaN, 2), { mantissa: '0', exp: '' });
  assert.strictEqual(physics.toScientificHTML(0, 2), '0');
  assert.deepStrictEqual(physics.toScientificParts(9.999e3, 2), { mantissa: '1.00', exp: '4' });
  assert.strictEqual(physics.toScientificHTML(1787.6, 2, false), '1.79 × 10<sup>3</sup>');
  assert.strictEqual(physics.toScientificHTML(1787.6, 2, true), '1.79×10<sup>3</sup>');
});

test('computeMerger：常规 2 黑洞（10+10 与 50+50 与评级）', () => {
  const r10 = physics.computeMerger(10, 10);
  assert.strictEqual(r10.isTriple, false);
  assert.strictEqual(r10.total, 20);
  assert.strictEqual(r10.loss, 1);
  assert.strictEqual(r10.finalMass, 19);
  assert.strictEqual(r10.comboText, '10+10');
  assert.strictEqual(r10.energyMantissa, '1.79');
  assert.strictEqual(r10.energyExp, '3');
  assert.strictEqual(r10.tntMantissa, '4.27');
  assert.strictEqual(r10.tntExp, '37');
  assert.strictEqual(r10.rank, '✨ 宇宙烟花级');

  const r50 = physics.computeMerger(50, 50);
  assert.strictEqual(r50.loss, 5);
  assert.strictEqual(r50.energyMantissa, '8.94');
  assert.strictEqual(r50.energyExp, '3');
  assert.strictEqual(r50.tntMantissa, '2.14');
  assert.strictEqual(r50.tntExp, '38');
  assert.strictEqual(r50.rank, '🔥 超新星风暴级');

  assert.strictEqual(physics.computeMerger(20, 20).rank, '⚡ 超级爆发级');
  assert.strictEqual(physics.computeMerger(20, 20, null, { longRank: true }).rank, '⚡ 超级能量爆发级');
  assert.strictEqual(physics.computeMerger(60, 60).rank, '👑 星系震撼级');
  assert.strictEqual(physics.computeMerger(60, 60, null, { longRank: true }).rank, '👑 超级星系震撼级');
});

test('computeMerger：常规 3 黑洞连环合并（10+10+10）', () => {
  const r3 = physics.computeMerger(10, 10, 10);
  assert.strictEqual(r3.isTriple, true);
  assert.strictEqual(r3.comboText, '10+10+10');
  assert.strictEqual(r3.total, 30);
  assert.strictEqual(r3.loss1, 1);
  assert.strictEqual(r3.midMass, 19);
  assert.ok(Math.abs(r3.loss2 - 1.45) < 1e-9);
  assert.ok(Math.abs(r3.loss - 2.45) < 1e-9);
  assert.ok(Math.abs(r3.finalMass - 27.55) < 1e-9);
  assert.strictEqual(r3.lossText, '2.45');
  assert.strictEqual(r3.finalMassText, '27.55');
});

test('computeMerger：万级（10万+10万）与 3 黑洞万级', () => {
  const r10k = physics.computeMerger(10 * 10000, 10 * 10000);
  assert.strictEqual(r10k.comboText, '10万+10万');
  assert.strictEqual(r10k.lossText, '1万');
  assert.strictEqual(r10k.finalMassText, '19万');
  assert.strictEqual(r10k.energyMantissa, '1.79');
  assert.strictEqual(r10k.energyExp, '7');
  assert.strictEqual(r10k.tntMantissa, '4.27');
  assert.strictEqual(r10k.tntExp, '41');
  assert.strictEqual(r10k.rank, '🌌 宇宙巨兽级');

  const r3_10k = physics.computeMerger(10 * 10000, 10 * 10000, 10 * 10000);
  assert.strictEqual(r3_10k.comboText, '10万+10万+10万');
  assert.strictEqual(r3_10k.lossText, '2.45万');
  assert.strictEqual(r3_10k.rank, '🌌 宇宙巨兽级');
});

test('computeMerger：亿级（10亿+10亿）与 3 黑洞亿级', () => {
  const r100m = physics.computeMerger(10 * 1e8, 10 * 1e8);
  assert.strictEqual(r100m.comboText, '10亿+10亿');
  assert.strictEqual(r100m.lossText, '1亿');
  assert.strictEqual(r100m.finalMassText, '19亿');
  assert.strictEqual(r100m.energyMantissa, '1.79');
  assert.strictEqual(r100m.energyExp, '11');
  assert.strictEqual(r100m.tntMantissa, '4.27');
  assert.strictEqual(r100m.tntExp, '45');
  assert.strictEqual(r100m.rank, '🪐 宇宙主宰级');

  const r3_100m = physics.computeMerger(10 * 1e8, 10 * 1e8, 10 * 1e8);
  assert.strictEqual(r3_100m.comboText, '10亿+10亿+10亿');
  assert.strictEqual(r3_100m.lossText, '2.45亿');
  assert.strictEqual(r3_100m.rank, '🪐 宇宙主宰级');
});

test('computeRecoil：普通反冲与 2000–5000 km/s 超级反冲', () => {
  const eqNormal = physics.computeRecoil(10, 10, false);
  assert.strictEqual(eqNormal.hasKick, false);
  assert.strictEqual(eqNormal.isSuperkick, false);
  assert.strictEqual(eqNormal.speedKms, 0);

  const nearEqNormal = physics.computeRecoil(100, 95, false);
  assert.strictEqual(nearEqNormal.hasKick, false);
  assert.strictEqual(nearEqNormal.speedKms, 0);

  const asymNormal = physics.computeRecoil(100, 10, false);
  assert.strictEqual(asymNormal.hasKick, true);
  assert.strictEqual(asymNormal.isSuperkick, false);
  assert.ok(asymNormal.speedKms > 1000 && asymNormal.speedKms < 2000);

  const eqSuper = physics.computeRecoil(10, 10, true);
  assert.strictEqual(eqSuper.hasKick, true);
  assert.strictEqual(eqSuper.isSuperkick, true);
  assert.strictEqual(eqSuper.fourEta, 1);
  assert.strictEqual(eqSuper.speedKms, 4950);

  const asymSuper = physics.computeRecoil(100, 10, true);
  assert.strictEqual(asymSuper.hasKick, true);
  assert.strictEqual(asymSuper.isSuperkick, true);
  assert.ok(asymSuper.speedKms >= 2000 && asymSuper.speedKms <= 5000);
  assert.ok(eqSuper.speedKms > asymSuper.speedKms, '高速自旋超级反冲应满足质量越接近速度越强');
});

test('图表空态与动态指数（getEmptyChartExp / getChartScale）', () => {
  assert.strictEqual(physics.getEmptyChartExp(1), 3);
  assert.strictEqual(physics.getEmptyChartExp(10000), 7);
  assert.strictEqual(physics.getEmptyChartExp(1e8), 11);

  assert.deepStrictEqual(physics.getChartScale([], 1), { exp: 3, divisor: 1e3 });
  assert.deepStrictEqual(physics.getChartScale([], 10000), { exp: 7, divisor: 1e7 });
  assert.deepStrictEqual(physics.getChartScale([], 1e8), { exp: 11, divisor: 1e11 });

  const reg = physics.computeMerger(10, 10);
  assert.deepStrictEqual(physics.getChartScale([reg], 1), { exp: 3, divisor: 1e3 });

  const wan = physics.computeMerger(10 * 10000, 10 * 10000);
  assert.deepStrictEqual(physics.getChartScale([wan], 10000), { exp: 6, divisor: 1e6 });

  const yi = physics.computeMerger(10 * 1e8, 10 * 1e8);
  assert.deepStrictEqual(physics.getChartScale([yi], 1e8), { exp: 10, divisor: 1e10 });
});

console.log('\n5. 独立单文件导出自测（scripts/sync.js --standalone）');

test('在临时目录（含中文路径）生成单文件 HTML 并验证语法与无外部残留', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bh-merger-lab-'));
  try {
    const outFile = path.join(tmpDir, '中文输出目录', '黑洞合并实验室_独立版.html');
    execFileSync(process.execPath, [SYNC_SCRIPT, '--standalone', outFile], {
      cwd: ROOT_DIR,
      stdio: 'pipe'
    });
    assert.ok(fs.existsSync(outFile), '独立单文件应成功写出');
    const html = fs.readFileSync(outFile, 'utf8');
    assert.strictEqual(html.includes('shared/physics.js'), false, '不应残留 shared/physics.js');
    assert.strictEqual(html.includes('mobile.html'), false, '不应残留 mobile.html');

    const scripts = extractScripts(html);
    assert.strictEqual(scripts.filter(s => s.src).length, 0, '单文件版不应包含外部 <script src>');
    assert.ok(scripts.length >= 2, '单文件版应包含内联共享物理模块与主脚本');
    scripts.forEach((s, idx) => {
      checkJsSyntax(s.body, `standalone#script-${idx + 1}`);
    });

    const sandbox = { window: {} };
    vm.runInNewContext(scripts[0].body, sandbox, { filename: 'standalone-physics.js' });
    assert.ok(sandbox.window.BHPhysics && typeof sandbox.window.BHPhysics.computeMerger === 'function');
    assert.strictEqual(sandbox.window.BHPhysics.computeMerger(10, 10).energyExp, '3');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

console.log(`\n校验汇总：${passed} 通过，${failed} 失败`);
if (failed > 0) {
  process.exit(1);
}
