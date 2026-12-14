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

test('精简冗余元素防回归（无 #modeHint、无常驻重置按钮、猜想栏保留）', () => {
  const desktop = readText('index.html');
  const mobile = readText('mobile.html');
  const mpWxml = readText('miniprogram/pages/lab/lab.wxml');
  const mpWxss = readText('miniprogram/pages/lab/lab.wxss');

  for (const [label, content] of [['index.html', desktop], ['mobile.html', mobile]]) {
    assert.strictEqual(/id=["']modeHint["']/.test(content), false, `${label} 不应保留 #modeHint`);
    assert.strictEqual(/id=["']resetBtn["']/.test(content), false, `${label} 不应保留常驻 #resetBtn`);
    assert.strictEqual(/id=["']exportPngBtn["']/.test(content), false, `${label} 不应保留 #exportPngBtn`);
    assert.strictEqual(/id=["']exportCsvBtn["']/.test(content), false, `${label} 不应保留 #exportCsvBtn`);
    assert.strictEqual(content.includes('buildRecordsCSV'), false, `${label} 不应保留 buildRecordsCSV`);
    assert.ok(content.includes('再合并一次'), `${label} 完成后应支持“再合并一次”`);
    assert.ok(content.includes('REAL_EVENTS'), `${label} 应接入真实天文事件预设`);
    assert.ok(content.includes('getLogChartScale'), `${label} 应接入对数刻度图`);
    assert.ok(content.includes('clampRecoilDuration'), `${label} 应接入 1–10 秒反冲时长`);
    assert.ok(content.includes('getMaxBaseMass'), `${label} 应接入 getMaxBaseMass 动态上限`);
  }

  assert.ok(mobile.includes('data-event="TON618"'), 'mobile.html 应包含 TON 618 按钮');
  assert.ok(mobile.includes('data-event="PhoenixA"'), 'mobile.html 应包含凤凰座 A 按钮');

  assert.strictEqual(desktop.includes('mission-btn'), false, 'index.html 不应保留关卡按钮 .mission-btn');
  assert.strictEqual(desktop.includes('clearedMissions'), false, 'index.html 不应保留 clearedMissions');
  assert.strictEqual(mobile.includes('level-row'), false, 'mobile.html 不应保留关卡栏 .level-row');
  assert.strictEqual(mobile.includes('lvl-btn'), false, 'mobile.html 不应保留关卡按钮 .lvl-btn');
  assert.strictEqual(mobile.includes('clearedLevels'), false, 'mobile.html 不应保留 clearedLevels');
  assert.strictEqual(mpWxml.includes('level-row'), false, 'lab.wxml 不应保留关卡栏 .level-row');
  assert.strictEqual(mpWxml.includes('pickPreset'), false, 'lab.wxml 不应保留 pickPreset');
  assert.strictEqual(mpWxss.includes('.level-row'), false, 'lab.wxss 不应保留 .level-row 样式');
  assert.strictEqual(mpWxss.includes('.lvl-btn'), false, 'lab.wxss 不应保留 .lvl-btn 样式');

  assert.strictEqual(mpWxml.includes('btn-reset'), false, 'lab.wxml 不应保留常驻 .btn-reset');
  assert.strictEqual(mpWxss.includes('.btn-reset'), false, 'lab.wxss 不应保留 .btn-reset 样式');
  assert.ok(mpWxml.includes('max="{{maxMass}}"'), 'lab.wxml 滑块应绑定动态上限 maxMass');
  assert.ok(mpWxml.includes('guess-card'), '小程序顶部猜想栏应常驻保留');
  assert.ok(desktop.includes('guess-row'), '桌面版顶部猜想栏应常驻保留');
  assert.ok(mobile.includes('guess-card'), '移动版顶部猜想栏应常驻保留');

  assert.strictEqual(mpWxml.includes('reportCanvas'), false, 'lab.wxml 不应保留 #reportCanvas');
  assert.strictEqual(mpWxml.includes('exportReportImage'), false, 'lab.wxml 不应保留 exportReportImage');
  assert.strictEqual(mpWxml.includes('copyRecordsCSV'), false, 'lab.wxml 不应保留 copyRecordsCSV');
  assert.strictEqual(mpWxss.includes('.export-row'), false, 'lab.wxss 不应保留 .export-row 样式');
  assert.strictEqual(mpWxss.includes('.report-canvas-hidden'), false, 'lab.wxss 不应保留 .report-canvas-hidden 样式');

  const mpJs = readText('miniprogram/pages/lab/lab.js');
  assert.strictEqual(mpJs.includes('pickPreset'), false, 'lab.js 不应保留 pickPreset');
  assert.strictEqual(mpJs.includes('clearedKeys'), false, 'lab.js 不应保留 clearedKeys');
  assert.strictEqual(mpJs.includes('exportReportImage'), false, 'lab.js 不应保留 exportReportImage');
  assert.strictEqual(mpJs.includes('copyRecordsCSV'), false, 'lab.js 不应保留 copyRecordsCSV');
  assert.strictEqual(mpJs.includes('buildRecordsCSV'), false, 'lab.js 不应保留 buildRecordsCSV');
  assert.ok(mpJs.includes('REAL_EVENTS'), '小程序应接入 REAL_EVENTS');
  assert.ok(mpJs.includes('getMaxBaseMass'), '小程序应接入 getMaxBaseMass');
  assert.ok(mpJs.includes('getLogChartScale'), '小程序应接入 getLogChartScale');
  assert.ok(mpJs.includes('clampRecoilDuration'), '小程序应接入 clampRecoilDuration');
  assert.ok(mpJs.includes('再合并一次'), '小程序完成后应切换主按钮为“再合并一次”');
});

test('三端功能一致性校验（桌面版 / 移动版 / 微信小程序）', () => {
  const desktop = readText('index.html');
  const mobile = readText('mobile.html');
  const mpWxml = readText('miniprogram/pages/lab/lab.wxml');
  const mpJs = readText('miniprogram/pages/lab/lab.js');
  const mpAll = `${mpWxml}\n${mpJs}`;

  // 1. 6 个真实天文案例（桌面/小程序由 REAL_EVENTS 渲染，移动版含全部 6 个 data-event 按钮）
  assert.ok(desktop.includes('REAL_EVENTS'), '桌面版应接入 REAL_EVENTS');
  assert.ok(mobile.includes('REAL_EVENTS') && mobile.includes('🔭 真实案例'), '移动版应接入 REAL_EVENTS 与 🔭 真实案例 标签');
  for (const id of ['GW150914', 'GW190521', 'SgrA', 'M87', 'TON618', 'PhoenixA']) {
    assert.ok(mobile.includes(`data-event="${id}"`), `移动版缺少真实案例按钮 ${id}`);
  }
  assert.ok(mpJs.includes('REAL_EVENTS') && mpWxml.includes('🔭 真实案例'), '小程序应接入 REAL_EVENTS 与 🔭 真实案例 标签');

  // 2. 三端共用能力检查
  const sharedTokens = [
    ['getMaxBaseMass', '亿级 600 动态上限'],
    ['clampRecoilDuration', '1–10 秒反冲时长'],
    ['getRecoilMotionProgress', '匀速滑行反冲缓动'],
    ['computeRecoilDistanceKm', '反冲路程计算'],
    ['formatDistanceKm', '反冲路程格式化'],
    ['computeCosmicEquivalents', '超新星与太阳一生换算'],
    ['formatRatio', '对比第 1 次实验倍率'],
    ['对比第 1 次', '趣味换算栏对比第 1 次实验倍率文案'],
    ['评级：', '首次合并趣味换算栏评级文案'],
    ['getLogChartScale', '对比图对数刻度'],
    ['getMassScaleTier', '对比图量级筛选'],
    ['0.5×', '0.5× 慢放控制'],
    ['暂停', '暂停/继续控制'],
    ['旋进', '四阶段进度条-旋进'],
    ['并合', '四阶段进度条-并合'],
    ['振铃', '四阶段进度条-振铃'],
    ['反冲', '四阶段进度条-反冲'],
    ['超级反冲', '超级反冲（高速自旋）'],
    ['万级', '万级量级切换'],
    ['亿级', '亿级量级切换'],
    ['3 个黑洞', '三黑洞连环合并模式'],
    ['600 亿', '科学小卡片亿级上限 600 亿说明'],
    ['s = v × t', '科学小卡片反冲路程公式说明'],
    ['TON 618', '科学小卡片 TON 618 说明'],
    ['凤凰座 A', '科学小卡片凤凰座 A 说明']
  ];
  for (const [label, content] of [['index.html', desktop], ['mobile.html', mobile], ['miniprogram', mpAll]]) {
    for (const [token, desc] of sharedTokens) {
      assert.ok(content.includes(token), `${label} 缺少三端一致能力：${desc}（${token}）`);
    }
  }

  // 3. 对比图三端统一最多展示最近 6 组
  assert.ok(desktop.includes('maxBars || 6') && desktop.includes('maxBars: 6'), '桌面版对比图应展示最近 6 组');
  assert.ok(mobile.includes('filtered.slice(-6)'), '移动版对比图应展示最近 6 组');
  assert.ok(mpJs.includes('opts.maxBars || 6'), '小程序对比图应展示最近 6 组');

  // 4. 三黑洞结果副文案与小程序极简喂恒星徽章
  assert.ok(mobile.includes('两步连环 · 剩'), '移动版三黑洞损失质量卡应标注连环信息');
  assert.ok(mpWxml.includes('两步连环 · 剩'), '小程序三黑洞损失质量卡应标注连环信息');
  assert.ok(mpJs.includes("stageTagText: '☀️ 投喂中'"), '小程序喂恒星徽章应极简为 ☀️ 投喂中');
  assert.strictEqual(mpJs.includes('黑洞准备吞噬'), false, '小程序不应保留长句子喂恒星徽章');
  assert.strictEqual(mpJs.includes('roundRect'), false, '小程序不应使用 ctx.roundRect');

  // 5. 桌面版空图表提示同步更新
  assert.ok(desktop.includes('试试调节质量滑块或点击 🔭 真实案例'), '桌面版空图表副提示应同步更新');

  // 6. 移动版与微信小程序顶部 Tab + 底部单层操作栏 + 自动滚回舞台
  const mpWxss = readText('miniprogram/pages/lab/lab.wxss');
  assert.ok(mobile.includes('class="top-tabs"'), 'mobile.html 应使用顶部紧凑 .top-tabs');
  assert.ok(mobile.includes('id="actionDock" class="action-dock"'), 'mobile.html 应包含底部单层 #actionDock.action-dock');
  assert.ok(mobile.includes('function scrollStageIntoView'), 'mobile.html 应实现 scrollStageIntoView()');
  assert.strictEqual(mobile.includes('bottom-nav'), false, 'mobile.html 不应残留废弃的 .bottom-nav');

  assert.ok(mpWxml.includes('class="top-sticky"'), 'lab.wxml 应使用统一吸顶容器 .top-sticky');
  assert.ok(mpWxml.includes('class="top-tabs"'), 'lab.wxml 应使用顶部紧凑 .top-tabs');
  assert.ok(mpWxml.includes('bindtap="switchTab"'), 'lab.wxml 顶部 Tab 应绑定 bindtap="switchTab"');
  assert.ok(mpWxml.includes('wx:if="{{tab === \'lab\'}}" class="action-dock"'), 'lab.wxml 应在实验室页展示单层 .action-dock');
  assert.ok(mpWxml.includes("has-dock"), 'lab.wxml .shell 应按 tab 动态绑定 has-dock');
  assert.ok(mpJs.includes('scrollStageIntoView()'), 'lab.js 应实现 scrollStageIntoView()');
  assert.ok(mpJs.includes('switchTab(e)'), 'lab.js 应实现 switchTab(e)');
  assert.strictEqual(mpWxml.includes('bottom-nav'), false, 'lab.wxml 不应残留废弃的 .bottom-nav');
  assert.strictEqual(mpWxss.includes('.bottom-nav'), false, 'lab.wxss 不应残留废弃的 .bottom-nav');
  assert.ok(mobile.includes('🟠🔵 2黑洞') && mobile.includes('🟠🔵🟢 3黑洞'), 'mobile.html 应使用 🟠🔵 2黑洞 / 🟠🔵🟢 3黑洞 按钮文案');
  assert.ok(mpWxml.includes('🟠🔵 2黑洞') && mpWxml.includes('🟠🔵🟢 3黑洞'), 'lab.wxml 应使用 🟠🔵 2黑洞 / 🟠🔵🟢 3黑洞 按钮文案');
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

test('getMaxBaseMass 与 REAL_EVENTS：6 个真实天文事件 presets 与滑块区间校验', () => {
  assert.strictEqual(physics.getMaxBaseMass(1), 300);
  assert.strictEqual(physics.getMaxBaseMass(10000), 300);
  assert.strictEqual(physics.getMaxBaseMass(1e8), 600);

  assert.ok(Array.isArray(physics.REAL_EVENTS), 'REAL_EVENTS 应为数组');
  assert.strictEqual(physics.REAL_EVENTS.length, 6, '应包含 6 个真实案例');
  const names = physics.REAL_EVENTS.map(e => e.name);
  assert.deepStrictEqual(names, ['GW150914', 'GW190521', '人马座 A*', 'M87*', 'TON 618', '凤凰座 A']);

  for (const ev of physics.REAL_EVENTS) {
    const minM = ev.scale > 1 ? 1 : 5;
    const maxM = physics.getMaxBaseMass(ev.scale);
    assert.ok(ev.m1 >= minM && ev.m1 <= maxM, `${ev.name} m1 应在滑块范围内 [${minM}, ${maxM}]`);
    assert.ok(ev.m2 >= minM && ev.m2 <= maxM, `${ev.name} m2 应在滑块范围内 [${minM}, ${maxM}]`);
    assert.ok(typeof ev.desc === 'string' && ev.desc.length > 0, `${ev.name} 应含科普简介`);
  }

  const sgrA = physics.REAL_EVENTS.find(e => e.name === '人马座 A*');
  const sgrRes = physics.computeMerger(sgrA.m1 * sgrA.scale, sgrA.m2 * sgrA.scale);
  assert.strictEqual(sgrRes.finalMassText, '399万');

  const m87 = physics.REAL_EVENTS.find(e => e.name === 'M87*');
  const m87Res = physics.computeMerger(m87.m1 * m87.scale, m87.m2 * m87.scale);
  assert.strictEqual(m87Res.finalMassText, '64.6亿');

  const ton618 = physics.REAL_EVENTS.find(e => e.id === 'TON618');
  assert.strictEqual(ton618.m1, 350);
  assert.strictEqual(ton618.m2, 345);
  assert.strictEqual(ton618.scale, 1e8);
  const tonRes = physics.computeMerger(ton618.m1 * ton618.scale, ton618.m2 * ton618.scale);
  assert.strictEqual(tonRes.finalMassText, '660.25亿');

  const phoenixA = physics.REAL_EVENTS.find(e => e.id === 'PhoenixA');
  assert.strictEqual(phoenixA.m1, 530);
  assert.strictEqual(phoenixA.m2, 525);
  assert.strictEqual(phoenixA.scale, 1e8);
  const phxRes = physics.computeMerger(phoenixA.m1 * phoenixA.scale, phoenixA.m2 * phoenixA.scale);
  assert.strictEqual(phxRes.finalMassText, '1002.25亿');
});

test('RECOIL_DURATION_* 与 clampRecoilDuration（严格限定 1–10 秒）', () => {
  assert.strictEqual(physics.RECOIL_DURATION_MIN, 1);
  assert.strictEqual(physics.RECOIL_DURATION_MAX, 10);
  assert.strictEqual(physics.RECOIL_DURATION_DEFAULT, 2);
  assert.strictEqual(physics.clampRecoilDuration(2), 2);
  assert.strictEqual(physics.clampRecoilDuration(1), 1);
  assert.strictEqual(physics.clampRecoilDuration(10), 10);
  assert.strictEqual(physics.clampRecoilDuration(0), 1);
  assert.strictEqual(physics.clampRecoilDuration(-5), 1);
  assert.strictEqual(physics.clampRecoilDuration(11), 10);
  assert.strictEqual(physics.clampRecoilDuration(999), 10);
  assert.strictEqual(physics.clampRecoilDuration(NaN), 2);
  assert.strictEqual(physics.clampRecoilDuration(undefined), 2);
  assert.strictEqual(physics.clampRecoilDuration(null), 2);
  assert.strictEqual(physics.clampRecoilDuration('7'), 7);
});

test('computeRecoilDistanceKm / formatDistanceKm / getRecoilVisualScale（时间越长路程越远）', () => {
  assert.strictEqual(physics.computeRecoilDistanceKm(0, 5), 0);
  assert.strictEqual(physics.computeRecoilDistanceKm(-10, 5), 0);
  assert.strictEqual(physics.computeRecoilDistanceKm(4950, 1), 4950);
  assert.strictEqual(physics.computeRecoilDistanceKm(4950, 2), 9900);
  assert.strictEqual(physics.computeRecoilDistanceKm(4950, 10), 49500);
  assert.strictEqual(physics.computeRecoilDistanceKm(4950, 99), 49500);
  assert.strictEqual(physics.computeRecoilDistanceKm(4950, 0), 4950);

  assert.strictEqual(physics.formatDistanceKm(0), '0 千米');
  assert.strictEqual(physics.formatDistanceKm(4950), '4950 千米');
  assert.strictEqual(physics.formatDistanceKm(49500), '4.95万 千米');
  assert.strictEqual(physics.formatDistanceKm(49500, { compact: true }), '4.95万 km');
  assert.strictEqual(physics.formatDistanceKm(1.2e8), '1.2亿 千米');

  assert.ok(Math.abs(physics.getRecoilVisualScale(1) - 0.25) < 1e-9);
  assert.ok(Math.abs(physics.getRecoilVisualScale(10) - 1.0) < 1e-9);
  assert.strictEqual(physics.getRecoilVisualScale(0), physics.getRecoilVisualScale(1));
  assert.strictEqual(physics.getRecoilVisualScale(99), physics.getRecoilVisualScale(10));

  for (let sec = 2; sec <= 10; sec++) {
    assert.ok(
      physics.getRecoilVisualScale(sec) > physics.getRecoilVisualScale(sec - 1),
      `getRecoilVisualScale(${sec}) 应严格大于 getRecoilVisualScale(${sec - 1})`
    );
    assert.ok(
      physics.computeRecoilDistanceKm(1000, sec) > physics.computeRecoilDistanceKm(1000, sec - 1),
      `computeRecoilDistanceKm(1000, ${sec}) 应严格大于 (${sec - 1})`
    );
  }
});

test('getRecoilMotionProgress：极短加速 + 真空匀速滑行（尾段不卡顿）', () => {
  assert.strictEqual(physics.getRecoilMotionProgress(-0.5), 0);
  assert.strictEqual(physics.getRecoilMotionProgress(0), 0);
  assert.strictEqual(physics.getRecoilMotionProgress(NaN), 0);
  assert.strictEqual(physics.getRecoilMotionProgress(1), 1);
  assert.strictEqual(physics.getRecoilMotionProgress(1.5), 1);

  const samples = [0, 0.04, 0.08, 0.2, 0.5, 0.7, 0.8, 0.9, 1];
  for (let i = 1; i < samples.length; i++) {
    assert.ok(
      physics.getRecoilMotionProgress(samples[i]) > physics.getRecoilMotionProgress(samples[i - 1]),
      `getRecoilMotionProgress(${samples[i]}) 应严格大于 (${samples[i - 1]})`
    );
  }

  // 验证匀速段斜率恒定与尾段 [0.7, 1.0] 仍有约 31.25% 位移（而非旧三次缓动的 2.7%）
  const dMid = physics.getRecoilMotionProgress(0.5) - physics.getRecoilMotionProgress(0.2);
  const dTail = physics.getRecoilMotionProgress(1.0) - physics.getRecoilMotionProgress(0.7);
  assert.ok(Math.abs(dMid - dTail) < 1e-9, '匀速段 [0.2, 0.5] 与 [0.7, 1.0] 位移增量应完全相等');
  assert.ok(dTail > 0.30 && dTail < 0.33, `后段 [0.7, 1.0] 位移应约 31.25%，实得 ${dTail}`);
});

test('getMassScaleTier / getMassScaleTierLabel 与 getLogChartScale', () => {
  assert.strictEqual(physics.getMassScaleTier(1), 'regular');
  assert.strictEqual(physics.getMassScaleTier(10000), 'wan');
  assert.strictEqual(physics.getMassScaleTier(1e8), 'yi');
  assert.strictEqual(physics.getMassScaleTier(120), 'regular');
  assert.strictEqual(physics.getMassScaleTier(4.2e6), 'wan');
  assert.strictEqual(physics.getMassScaleTier(6.8e9), 'yi');
  assert.strictEqual(physics.getMassScaleTierLabel('all'), '全部');
  assert.strictEqual(physics.getMassScaleTierLabel('regular'), '常规');
  assert.strictEqual(physics.getMassScaleTierLabel('wan'), '万级');
  assert.strictEqual(physics.getMassScaleTierLabel('yi'), '亿级');

  const logScale = physics.getLogChartScale([1.79e3, 1.79e7, 1.79e11]);
  assert.ok(logScale.minExp <= 3, '对数下界应不高于最小指数');
  assert.ok(logScale.maxExp >= 12, '对数上界应覆盖最大指数');
  assert.ok(logScale.ticks.length >= 3, '应生成多个对数刻度');
  assert.strictEqual(logScale.ticks.length, logScale.tickLabels.length);
  assert.ok(logScale.tickLabels.every(lbl => lbl.startsWith('10')), '刻度标签应以 10^N 格式呈现');
});

test('computeCosmicEquivalents：超新星与太阳寿命趣味换算', () => {
  const r10 = physics.computeMerger(10, 10);
  const eq10 = physics.computeCosmicEquivalents(r10.energyFoe, r10.energyJ);
  assert.ok(eq10.supernovae > 1700 && eq10.supernovae < 1850);
  assert.ok(eq10.supernovaeText.includes('超新星'));
  assert.ok(eq10.solarLifetimes > 1400 && eq10.solarLifetimes < 1600);
  assert.ok(eq10.solarLifetimesText.includes('太阳一生'));
  assert.ok(eq10.summaryText.includes('超新星') && eq10.summaryText.includes('太阳'));

  const r10k = physics.computeMerger(10 * 10000, 10 * 10000);
  const eq10k = physics.computeCosmicEquivalents(r10k.energyFoe, r10k.energyJ);
  assert.ok(eq10k.supernovaeText.includes('万颗超新星'));

  const r100m = physics.computeMerger(10 * 1e8, 10 * 1e8);
  const eq100m = physics.computeCosmicEquivalents(r100m.energyFoe, r100m.energyJ);
  assert.ok(eq100m.supernovaeText.includes('亿颗超新星'));

  const eqZero = physics.computeCosmicEquivalents(0, 0);
  assert.strictEqual(eqZero.supernovae, 0);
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
