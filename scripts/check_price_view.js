#!/usr/bin/env node
/* Independent price-view check: fixture rows vs price-display + frozen six classes. */
var fs = require('fs');
var path = require('path');
var crypto = require('crypto');
var assert = require('assert');
var execFileSync = require('child_process').execFileSync;

var ROOT = path.resolve(__dirname, '..');
var pd = require(path.join(ROOT, 'miniprogram/utils/price-display.js'));
var pv = require(path.join(ROOT, 'miniprogram/utils/price-view.js'));

function arg(n) { var i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : ''; }
var fixtureArg = arg('--fixture');
var FIX = fixtureArg ? path.resolve(ROOT, fixtureArg) : path.join(ROOT, 'pipeline/fixtures/v2026-12-06');
var meta = JSON.parse(fs.readFileSync(path.join(FIX, 'fixture-meta.json'), 'utf8'));
var data = JSON.parse(fs.readFileSync(path.join(FIX, 'rankings.json'), 'utf8'));

var fail = 0;
function ok(name, cond, detail) {
  console.log(name, cond ? 'OK' : 'FAIL');
  if (!cond) { fail++; if (detail) console.log('  ' + detail); }
}
function sha256(file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }

// 1) price-display 冻结哈希
ok('price-display sha256', sha256(path.join(ROOT, 'miniprogram/utils/price-display.js')) === meta.priceDisplaySha, meta.priceDisplaySha);

// 2) 逐行：status/text/unit 必须与 price-display 严格相等
var counts = { 'numeric-text': 0, 'visual-numeric': 0, 'free': 0, 'missing-暂无': 0, 'missing-见来源': 0, 'invalid': 0 };
var rows = 0, mismatches = [], unverified = 0, badStatus = 0;
for (var c in data.data) {
  for (var d in data.data[c]) {
    var list = data.data[c][d] || [];
    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      var base = pd.formatPrice(r.price, c);
      var view = pv.priceView(r.price, c);
      rows++;
      if (base.status !== view.status || base.text !== view.text || base.unit !== view.unit) {
        mismatches.push(c + '/' + d + ':' + r.name + ' price-display=' + JSON.stringify(base) + ' price-view=' + JSON.stringify(view));
      }
      if (view.sourceUnverified) unverified++;
      if (view.status === 'numeric') counts[view.visual ? 'visual-numeric' : 'numeric-text']++;
      else if (view.status === 'free') counts.free++;
      else if (view.status === 'missing') counts[view.source ? 'missing-见来源' : 'missing-暂无']++;
      else if (view.status === 'invalid') counts.invalid++;
      else badStatus++;
    }
  }
}
ok('rows 4282', rows === 4282 && rows === meta.rows, 'rows=' + rows + ' meta.rows=' + meta.rows);
ok('per-row status/text/unit == price-display', mismatches.length === 0, mismatches.slice(0, 5).join('\n  '));
ok('sourceUnverified fixture 0', unverified === 0, 'count=' + unverified);
ok('status set numeric/free/missing/invalid', badStatus === 0, 'unknown=' + badStatus);

var expectedCounts = { 'numeric-text': 2431, 'visual-numeric': 19, 'free': 8, 'missing-暂无': 1822, 'missing-见来源': 1, 'invalid': 1 };
ok('six-class counts 2431/19/8/1822/1/1', JSON.stringify(counts) === JSON.stringify(expectedCounts), JSON.stringify(counts));

// 3) 重点 7 条全字段
function findRow(name, cat, dim) {
  var list = ((data.data[cat] || {})[dim]) || [];
  for (var i = 0; i < list.length; i++) if (list[i].name === name) return list[i];
  throw new Error('fixture row not found: ' + name + ' ' + cat + '/' + dim);
}
function expectView(name, cat, dim, expected) {
  var r = findRow(name, cat, dim);
  var got = pv.priceView(r.price, cat);
  try {
    assert.deepStrictEqual(got, expected);
    return true;
  } catch (e) {
    console.log('  ' + name + ': got ' + JSON.stringify(got));
    return false;
  }
}
ok('Kimi K3 (Max)', expectView('Kimi K3 (Max)', 'text', 'overall', {
  status: 'numeric', text: '¥20.00 / ¥100.00', unit: '/M', currency: 'CNY', visual: false,
  source: '阿里云官网', sourceKind: 'cloud', sourceUnverified: false
}));
ok('Gemini 4 Carbon (High)', expectView('Gemini 4 Carbon (High)', 'text', 'overall', {
  status: 'numeric', text: '$4.00 / $20.00', unit: '/M', currency: 'USD', visual: false,
  source: 'openrouter.ai', sourceKind: 'aggregator', sourceUnverified: false
}));
ok('GLM-4.7-Flash', expectView('GLM-4.7-Flash', 'text', 'overall', {
  status: 'free', text: '免费（来源标注）', unit: '', currency: 'CNY', visual: false,
  source: '智谱官网(免费)', sourceKind: 'vendor', sourceUnverified: false
}));
ok('Stable Diffusion 3.5 Large', expectView('Stable Diffusion 3.5 Large', 'text-to-image', 'overall', {
  status: 'invalid', text: '—', unit: '', currency: 'USD', visual: true,
  source: 'openrouter.ai', sourceKind: 'aggregator', sourceUnverified: false
}));
ok('ERNIE 5.1', expectView('ERNIE 5.1', 'text', 'overall', {
  status: 'missing', text: '暂无公开价', unit: '', currency: 'USD', visual: false,
  source: '', sourceKind: 'unknown', sourceUnverified: false
}));
ok('Qwen-Image-3.0-Pro', expectView('Qwen-Image-3.0-Pro', 'text-to-image', 'overall', {
  status: 'numeric', text: '计价见来源', unit: '', currency: 'CNY', visual: true,
  source: '阿里云官网', sourceKind: 'cloud', sourceUnverified: false
}));
ok('Ernie 5.5 Flash Preview', expectView('Ernie 5.5 Flash Preview', 'webdev', 'overall', {
  status: 'missing', text: '见来源', unit: '', currency: 'USD', visual: false,
  source: 'openrouter.ai', sourceKind: 'aggregator', sourceUnverified: false
}));

// 4) 合成用例：有正价但无 source → 来源未核验（不计入 4282）
(function () {
  var got = pv.priceView({ input: 2, output: 8, currency: 'USD', source: '' }, 'text');
  var expected = {
    status: 'numeric', text: '$2.00 / $8.00（来源未核验）', unit: '/M', currency: 'USD', visual: false,
    source: '', sourceKind: 'unknown', sourceUnverified: true
  };
  var pass = true;
  try { assert.deepStrictEqual(got, expected); } catch (e) { pass = false; }
  ok('synthetic empty source -> 来源未核验', pass, JSON.stringify(got));
})();

// 5) 合成用例：全 0 + openrouter source → missing 见来源，不得 free
(function () {
  var got = pv.priceView({ input: 0, output: 0, inputCNY: 0, outputCNY: 0, currency: 'USD', source: 'openrouter.ai' }, 'text');
  var expected = {
    status: 'missing', text: '见来源', unit: '', currency: 'USD', visual: false,
    source: 'openrouter.ai', sourceKind: 'aggregator', sourceUnverified: false
  };
  var pass = true;
  try { assert.deepStrictEqual(got, expected); } catch (e) { pass = false; }
  ok('all-zero openrouter -> missing 见来源 (not free)', pass && got.status !== 'free', JSON.stringify(got));
})();

// 6) 工作区范围：只允许新增 price-view/check 两个文件
(function () {
  var allowed = {};
  allowed[path.join('miniprogram/utils/price-view.js')] = true;
  allowed[path.join('scripts/check_price_view.js')] = true;
  var out;
  try {
    out = execFileSync('git', ['-C', ROOT, 'status', '--porcelain', '--untracked-files=all'], { encoding: 'utf8' });
  } catch (e) {
    console.log('git scope SKIP (git unavailable)');
    return;
  }
  var unexpected = [];
  out.split('\n').filter(Boolean).forEach(function (line) {
    var p = line.slice(3);
    var arrow = p.indexOf(' -> ');
    if (arrow >= 0) p = p.slice(arrow + 4);
    if (p.charAt(0) === '"' && p.charAt(p.length - 1) === '"') p = JSON.parse(p);
    if (!allowed[p]) unexpected.push(line);
  });
  ok('git scope (only price-view/check)', unexpected.length === 0, unexpected.join('\n  '));
})();

if (fail) process.exit(1);
console.log('OK price-view', rows, 'rows', JSON.stringify(counts));
