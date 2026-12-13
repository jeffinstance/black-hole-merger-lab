#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const SHARED_PHYSICS_PATH = path.join(ROOT_DIR, 'shared', 'physics.js');
const MP_PHYSICS_PATH = path.join(ROOT_DIR, 'miniprogram', 'utils', 'physics.js');
const INDEX_HTML_PATH = path.join(ROOT_DIR, 'index.html');

const HEADER_LINES = [
  '// AUTO-GENERATED FILE — DO NOT EDIT DIRECTLY.',
  '// Source: shared/physics.js',
  '// Run `node scripts/sync.js` after editing shared/physics.js.'
];

function normalizeEol(text) {
  return text.replace(/\r\n/g, '\n');
}

function buildMiniprogramPhysics(sharedContent) {
  const eol = sharedContent.includes('\r\n') ? '\r\n' : '\n';
  return HEADER_LINES.join(eol) + eol + eol + sharedContent;
}

function syncMiniprogramPhysics() {
  const sharedContent = fs.readFileSync(SHARED_PHYSICS_PATH, 'utf8');
  const generated = buildMiniprogramPhysics(sharedContent);
  fs.mkdirSync(path.dirname(MP_PHYSICS_PATH), { recursive: true });
  fs.writeFileSync(MP_PHYSICS_PATH, generated, 'utf8');
  return { source: SHARED_PHYSICS_PATH, target: MP_PHYSICS_PATH };
}

function checkMiniprogramPhysics() {
  const sharedContent = fs.readFileSync(SHARED_PHYSICS_PATH, 'utf8');
  const expected = buildMiniprogramPhysics(sharedContent);
  if (!fs.existsSync(MP_PHYSICS_PATH)) {
    return { ok: false, reason: 'miniprogram/utils/physics.js 不存在' };
  }
  const actual = fs.readFileSync(MP_PHYSICS_PATH, 'utf8');
  if (normalizeEol(actual) !== normalizeEol(expected)) {
    return {
      ok: false,
      reason: 'miniprogram/utils/physics.js 与 shared/physics.js 不同步，请运行 `node scripts/sync.js`'
    };
  }
  return { ok: true };
}

function buildStandaloneHtml(indexHtml, sharedPhysicsContent) {
  const eol = indexHtml.includes('\r\n') ? '\r\n' : '\n';
  let output = indexHtml;

  // 1. Remove mobile auto-redirect <script> in <head>
  const redirectRe = /^[ \t]*<script>\r?\n[\s\S]*?window\.location\.replace\(['"]mobile\.html['"][\s\S]*?<\/script>\r?\n/m;
  if (!redirectRe.test(output)) {
    throw new Error('未能在 index.html 中找到移动端自动跳转脚本');
  }
  output = output.replace(redirectRe, '');

  // 2. Remove mobile.html switch link
  const mobileLinkRe = /^[ \t]*<a\b[^>]*href=["']mobile\.html["'][^>]*>[\s\S]*?<\/a>\r?\n/m;
  if (!mobileLinkRe.test(output)) {
    throw new Error('未能在 index.html 中找到 mobile.html 切换链接');
  }
  output = output.replace(mobileLinkRe, '');

  // 3. Inline <script src="shared/physics.js"></script>
  const sharedScriptRe = /^([ \t]*)<script\s+src=["']shared\/physics\.js["']><\/script>/m;
  if (!sharedScriptRe.test(output)) {
    throw new Error('未能在 index.html 中找到 <script src="shared/physics.js"></script>');
  }
  const normalizedPhysics = normalizeEol(sharedPhysicsContent).trimEnd().replace(/\n/g, eol);
  output = output.replace(
    sharedScriptRe,
    (_, indent) => `${indent}<script>${eol}${normalizedPhysics}${eol}${indent}</script>`
  );

  if (output.includes('shared/physics.js')) {
    throw new Error('单文件输出中仍残留 shared/physics.js 引用');
  }
  if (output.includes('mobile.html')) {
    throw new Error('单文件输出中仍残留 mobile.html 引用');
  }

  return output;
}

function writeStandaloneHtml(outputPath) {
  if (!outputPath || typeof outputPath !== 'string') {
    throw new Error('请为 --standalone 提供输出文件路径');
  }
  const resolved = path.resolve(outputPath);
  const indexHtml = fs.readFileSync(INDEX_HTML_PATH, 'utf8');
  const sharedContent = fs.readFileSync(SHARED_PHYSICS_PATH, 'utf8');
  const standaloneHtml = buildStandaloneHtml(indexHtml, sharedContent);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  fs.writeFileSync(resolved, standaloneHtml, 'utf8');
  return resolved;
}

function parseArgs(argv) {
  const opts = {
    check: false,
    sync: false,
    standalonePath: null
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--check') {
      opts.check = true;
    } else if (arg === '--sync') {
      opts.sync = true;
    } else if (arg === '--standalone') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        throw new Error('参数 --standalone 缺少输出路径，例如：node scripts/sync.js --standalone dist/黑洞合并实验室.html');
      }
      opts.standalonePath = next;
      i += 1;
    } else if (arg.startsWith('--standalone=')) {
      const val = arg.slice('--standalone='.length);
      if (!val) {
        throw new Error('参数 --standalone= 缺少输出路径');
      }
      opts.standalonePath = val;
    } else if (arg === '-h' || arg === '--help') {
      opts.help = true;
    } else {
      throw new Error(`未知参数: ${arg}`);
    }
  }

  if (!opts.check && !opts.standalonePath) {
    opts.sync = true;
  }

  return opts;
}

function main() {
  try {
    const opts = parseArgs(process.argv.slice(2));
    if (opts.help) {
      console.log('用法:');
      console.log('  node scripts/sync.js                         同步 shared/physics.js 到 miniprogram/utils/physics.js');
      console.log('  node scripts/sync.js --check                 仅校验同步一致性');
      console.log('  node scripts/sync.js --standalone <输出路径>  生成完全独立的单文件 HTML');
      process.exit(0);
    }

    if (opts.sync) {
      syncMiniprogramPhysics();
      console.log('✔ 已同步 shared/physics.js -> miniprogram/utils/physics.js');
    }

    if (opts.check) {
      const res = checkMiniprogramPhysics();
      if (!res.ok) {
        console.error(`✘ ${res.reason}`);
        process.exit(1);
      }
      console.log('✔ 校验通过：miniprogram/utils/physics.js 与 shared/physics.js 保持同步');
    }

    if (opts.standalonePath) {
      const written = writeStandaloneHtml(opts.standalonePath);
      console.log(`✔ 已生成独立单文件 HTML：${written}`);
    }
  } catch (err) {
    console.error(`✘ ${err.message}`);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  HEADER_LINES,
  buildMiniprogramPhysics,
  syncMiniprogramPhysics,
  checkMiniprogramPhysics,
  buildStandaloneHtml,
  writeStandaloneHtml
};
