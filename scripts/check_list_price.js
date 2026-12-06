#!/usr/bin/env node
/* B1 Round4 list-price check: fixture rows -> list-price / index / board / detail scope. */
var fs = require('fs');
var path = require('path');
var assert = require('assert');
var execFileSync = require('child_process').execFileSync;

var ROOT = path.resolve(__dirname, '..');
var lp = require(path.join(ROOT, 'miniprogram/utils/list-price.js'));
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
function same(a, b) {
  try { assert.deepStrictEqual(a, b); return true; } catch (e) { return false; }
}
function fmt(v) {
  v = Number(v) || 0;
  return v > 0 && v < 0.01 ? v.toFixed(3) : v.toFixed(2);
}
function expectedNumeric(p, view) {
  var cn = view === 'cn';
  var vals = cn ? [p.inputCNY, p.outputCNY] : [p.input, p.output];
  var sym = cn ? '¥' : '$';
  var pre = p.currency === (cn ? 'CNY' : 'USD') ? '' : '≈';
  var hasIn = Number(vals[0]) > 0;
  var hasOut = Number(vals[1]) > 0;
  return (hasIn ? pre + sym + fmt(vals[0]) : '—') + ' / ' + (hasOut ? pre + sym + fmt(vals[1]) : '—');
}

// 1) price-view 冻结为 8 字段，不新增 hasPrice/free
var PV_FIELDS = ['status', 'text', 'unit', 'currency', 'visual', 'source', 'sourceKind', 'sourceUnverified'].sort();
var sample = pv.priceView({ input: 1, output: 2, currency: 'USD', source: 'openai.com' }, 'text');
ok('price-view exactly 8 fields', Object.keys(sample).sort().join(',') === PV_FIELDS.join(','), Object.keys(sample).join(','));
ok('price-view has no hasPrice/free', !('hasPrice' in sample) && !('free' in sample));

function findRow(name, cat, dim) {
  var list = ((data.data[cat] || {})[dim]) || [];
  for (var i = 0; i < list.length; i++) if (list[i].name === name) return list[i];
  throw new Error('fixture row not found: ' + name + ' ' + cat + '/' + dim);
}
function expectList(label, name, cat, dim, view, expected) {
  var r = findRow(name, cat, dim);
  var got = lp.formatListPrice(r.price, cat, view);
  var pass = Object.keys(got).sort().join(',') === PV_FIELDS.join(',');
  var notes = [];
  Object.keys(expected).forEach(function (k) {
    if (got[k] !== expected[k]) { pass = false; notes.push(k + ': ' + JSON.stringify(got[k]) + ' != ' + JSON.stringify(expected[k])); }
  });
  ok(label, pass, notes.join('; ') || JSON.stringify(got));
  return got;
}

// 2) 重点行：Kimi / MiMo / Gemini / visual / free / missing / invalid
expectList('Kimi all', 'Kimi K3 (Max)', 'text', 'overall', 'all', {
  status: 'numeric', text: '≈$2.99 / ≈$14.96', unit: '/M', currency: 'CNY', visual: false,
  source: '阿里云官网', sourceKind: 'cloud', sourceUnverified: false
});
expectList('Kimi cn', 'Kimi K3 (Max)', 'text', 'overall', 'cn', {
  status: 'numeric', text: '¥20.00 / ¥100.00', unit: '/M', currency: 'CNY', visual: false,
  source: '阿里云官网', sourceKind: 'cloud', sourceUnverified: false
});
expectList('MiMo all', 'MiMo-V2.6-Pro', 'text', 'overall', 'all', {
  status: 'numeric', text: '$0.43 / $0.87', unit: '/M', currency: 'USD', visual: false,
  source: 'openrouter.ai', sourceKind: 'aggregator', sourceUnverified: false
});
expectList('MiMo cn', 'MiMo-V2.6-Pro', 'text', 'overall', 'cn', {
  status: 'numeric', text: '≈¥2.87 / ≈¥5.82', unit: '/M', currency: 'USD', visual: false,
  source: 'openrouter.ai', sourceKind: 'aggregator', sourceUnverified: false
});
expectList('Gemini all', 'Gemini 4 Carbon (High)', 'text', 'overall', 'all', {
  status: 'numeric', text: '$4.00 / $20.00', unit: '/M', currency: 'USD', visual: false,
  source: 'openrouter.ai', sourceKind: 'aggregator'
});
expectList('Gemini cn', 'Gemini 4 Carbon (High)', 'text', 'overall', 'cn', {
  status: 'numeric', text: '≈¥26.74 / ≈¥133.72', unit: '/M', currency: 'USD', visual: false
});
['all', 'cn'].forEach(function (view) {
  expectList('Qwen-Image visual ' + view, 'Qwen-Image-3.0-Pro', 'text-to-image', 'overall', view, {
    status: 'numeric', text: '计价见来源', unit: '', currency: 'CNY', visual: true,
    source: '阿里云官网', sourceKind: 'cloud', sourceUnverified: false
  });
  expectList('Kling O3 Pro visual ' + view, 'Kling O3 Pro', 'video-edit', 'overall', view, {
    status: 'numeric', text: '计价见来源', unit: '', currency: 'USD', visual: true,
    source: 'openrouter.ai', sourceKind: 'aggregator', sourceUnverified: false
  });
  expectList('GLM free ' + view, 'GLM-4.7-Flash', 'text', 'overall', view, {
    status: 'free', text: '免费（来源标注）', unit: '', currency: 'CNY', visual: false,
    source: '智谱官网(免费)', sourceKind: 'vendor', sourceUnverified: false
  });
});
expectList('ERNIE missing', 'ERNIE 5.1', 'text', 'overall', 'all', {
  status: 'missing', text: '暂无公开价', unit: '', source: '', sourceKind: 'unknown'
});
expectList('Ernie Flash missing source', 'Ernie 5.5 Flash Preview', 'webdev', 'overall', 'all', {
  status: 'missing', text: '见来源', unit: '', source: 'openrouter.ai', sourceKind: 'aggregator'
});
expectList('SD invalid', 'Stable Diffusion 3.5 Large', 'text-to-image', 'overall', 'all', {
  status: 'invalid', text: '—', unit: '', visual: true, source: 'openrouter.ai', sourceKind: 'aggregator'
});
expectList('view defaults to all', 'Kimi K3 (Max)', 'text', 'overall', undefined, {
  text: '≈$2.99 / ≈$14.96', unit: '/M'
});
(function () {
  var noCNY = lp.formatListPrice({ input: 2, output: 8, currency: 'CNY' }, 'text', 'all');
  var noUSD = lp.formatListPrice({ input: 2, output: 8, currency: 'USD' }, 'text', 'cn');
  ok('missing conversion never mixes currency (CNY->all)', noCNY.text.indexOf('¥') < 0, JSON.stringify(noCNY));
  ok('missing conversion never mixes currency (USD->cn)', noUSD.text.indexOf('$') < 0, JSON.stringify(noUSD));
})();

// 3) 全量 4282 行：分支/文案/单币种
(function () {
  var rows = 0;
  var counts = { 'numeric-text': 0, visual: 0, free: 0, missing: 0, invalid: 0 };
  var bad = [];
  for (var c in data.data) {
    for (var d in data.data[c]) {
      var list = data.data[c][d] || [];
      for (var i = 0; i < list.length; i++) {
        var r = list[i];
        var base = pv.priceView(r.price, c);
        rows++;
        if (base.status === 'numeric' && !base.visual) counts['numeric-text']++;
        else if (base.status === 'numeric') counts.visual++;
        else if (base.status === 'free') counts.free++;
        else if (base.status === 'missing') counts.missing++;
        else if (base.status === 'invalid') counts.invalid++;
        ['all', 'cn'].forEach(function (view) {
          var got = lp.formatListPrice(r.price, c, view);
          var label = c + '/' + d + ':' + r.name + ' [' + view + ']';
          if (Object.keys(got).sort().join(',') !== PV_FIELDS.join(',')) bad.push(label + ' fields');
          if (got.status !== base.status || got.currency !== base.currency || got.visual !== base.visual ||
              got.source !== base.source || got.sourceKind !== base.sourceKind ||
              got.sourceUnverified !== base.sourceUnverified) bad.push(label + ' meta');
          if (base.status === 'numeric' && !base.visual) {
            var want = expectedNumeric(r.price || {}, view);
            if (got.text !== want) bad.push(label + ' text ' + got.text + ' != ' + want);
            if (got.unit !== '/M') bad.push(label + ' unit ' + got.unit);
            if (view === 'all' && got.text.indexOf('¥') >= 0) bad.push(label + ' mixed CNY in all');
            if (view === 'cn' && got.text.indexOf('$') >= 0) bad.push(label + ' mixed USD in cn');
          } else {
            if (got.text !== base.text || got.unit !== base.unit) bad.push(label + ' non-numeric text/unit');
          }
        });
      }
    }
  }
  ok('rows 4282', rows === 4282 && rows === meta.rows, 'rows=' + rows + ' meta.rows=' + meta.rows);
  ok('counts numeric/visual/free/missing/invalid 2431/19/8/1823/1',
    JSON.stringify(counts) === JSON.stringify({ 'numeric-text': 2431, visual: 19, free: 8, missing: 1823, invalid: 1 }),
    JSON.stringify(counts));
  ok('all rows x 2 views match', bad.length === 0, bad.slice(0, 8).join('\n  '));
})();

// 4) board-data 接入：all 只 $、cn 只 ¥；visual 例外不变
(function () {
  var oldGetApp = global.getApp;
  global.getApp = function () { return { globalData: { cloudRankings: data } }; };
  var boardData;
  var all, cn, img;
  try {
    boardData = require(path.join(ROOT, 'miniprogram/utils/board-data.js'));
    all = boardData.buildBoard('text', 'overall', 'all', 0);
    cn = boardData.buildBoard('text', 'overall', 'cn', 0);
    img = boardData.buildBoard('text-to-image', 'overall', 'all', 0);
  } finally {
    if (oldGetApp) global.getApp = oldGetApp; else delete global.getApp;
  }
  function row(list, name) {
    for (var i = 0; i < list.length; i++) if (list[i].name === name) return list[i];
    return null;
  }
  var kimAll = row(all.rows, 'Kimi K3 (Max)');
  var kimCN = row(cn.rows, 'Kimi K3 (Max)');
  var miAll = row(all.rows, 'MiMo-V2.6-Pro');
  var miCN = row(cn.rows, 'MiMo-V2.6-Pro');
  var qwen = row(img.rows, 'Qwen-Image-3.0-Pro');
  ok('board all Kimi', !!kimAll && kimAll.priceText === '≈$2.99 / ≈$14.96' && kimAll.priceUnit === '/M' &&
    kimAll.priceSource === '阿里云官网' && kimAll.priceSourceKind === 'cloud', JSON.stringify(kimAll));
  ok('board cn Kimi', !!kimCN && kimCN.priceText === '¥20.00 / ¥100.00' && kimCN.priceUnit === '/M', JSON.stringify(kimCN));
  ok('board all MiMo', !!miAll && miAll.priceText === '$0.43 / $0.87' && miAll.priceUnit === '/M', JSON.stringify(miAll));
  ok('board cn MiMo', !!miCN && miCN.priceText === '≈¥2.87 / ≈¥5.82' && miCN.priceUnit === '/M', JSON.stringify(miCN));
  ok('board image visual unchanged', !!qwen && qwen.priceText === '计价见来源' && qwen.priceUnit === '', JSON.stringify(qwen));
  var mixed = [];
  all.rows.forEach(function (r) {
    if (r.priceStatus === 'numeric' && r.priceText.indexOf('¥') >= 0) mixed.push('all ' + r.name + ' ' + r.priceText);
  });
  cn.rows.forEach(function (r) {
    if (r.priceStatus === 'numeric' && r.priceText.indexOf('$') >= 0) mixed.push('cn ' + r.name + ' ' + r.priceText);
  });
  img.rows.forEach(function (r) {
    var base = pv.priceView((data.data['text-to-image'].overall.filter(function (x) { return x.name === r.name; })[0] || {}).price, 'text-to-image');
    if (r.priceText !== base.text || r.priceUnit !== base.unit) mixed.push('img ' + r.name + ' ' + r.priceText);
  });
  ok('board single-currency / visual exception', mixed.length === 0, mixed.slice(0, 5).join('; '));
  ok('board cn rows non-empty', cn.rows.length > 0 && all.rows.length > 0 && img.rows.length > 0,
    'all=' + all.rows.length + ' cn=' + cn.rows.length + ' img=' + img.rows.length);
})();

// 5) 页面接入与 detail verify-only（静态）
(function () {
  function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }
  var indexJs = read('miniprogram/pages/index/index.js');
  var boardJs = read('miniprogram/utils/board-data.js');
  var detailJs = read('miniprogram/pages/detail/detail.js');
  var detailWxml = read('miniprogram/pages/detail/detail.wxml');
  ok('index uses list-price', /require\(['"]\.\.\/\.\.\/utils\/list-price\.js['"]\)/.test(indexJs) &&
    indexJs.indexOf('formatListPrice(') >= 0);
  ok('index no direct formatPrice display', indexJs.indexOf('priceDisplay.formatPrice(') < 0);
  ok('board-data uses list-price', /require\(['"]\.\/list-price\.js['"]\)/.test(boardJs) &&
    boardJs.indexOf('formatListPrice(') >= 0);
  ok('board-data no direct formatPrice display', boardJs.indexOf('priceDisplay.formatPrice(') < 0);
  ok('detail not migrated (verify-only)', detailJs.indexOf('list-price') < 0 && detailJs.indexOf('formatListPrice(') < 0);
  ok('detail keeps native price-view', detailJs.indexOf('priceDisplay.formatPrice(') >= 0 &&
    detailWxml.indexOf('priceView.text') >= 0);

  var indexWxml = read('miniprogram/pages/index/index.wxml');
  var cnWxml = read('miniprogram/pages/board-cn/board-cn.wxml');
  var codingWxml = read('miniprogram/pages/board-coding/board-coding.wxml');
  var imageWxml = read('miniprogram/pages/board-image/board-image.wxml');
  ok('index footer unified currency', indexWxml.indexOf('列表统一按 $（全部）或 ¥（仅国产）') >= 0);
  ok('board-cn footer ¥', cnWxml.indexOf('价格统一 ¥/百万 tokens') >= 0 && cnWxml.indexOf('原生币种') < 0);
  ok('board-coding footer $', codingWxml.indexOf('价格统一 $/百万 tokens') >= 0 && codingWxml.indexOf('原生币种') < 0);
  ok('board-image footer untouched', imageWxml.indexOf('图片/视频价格按来源计价') >= 0 &&
    imageWxml.indexOf('价格统一') < 0);
})();

// 6) 范围：B1 不得改 detail/compare/recommend/budget/calculator/data/pipeline/schema/price 基础文件
(function () {
  var forbidden = [
    'miniprogram/app.json',
    'miniprogram/utils/price-display.js',
    'miniprogram/utils/price-view.js',
    'miniprogram/pages/detail/',
    'miniprogram/pages/compare/',
    'miniprogram/pages/recommend/',
    'miniprogram/pages/budget/',
    'miniprogram/pages/calculator/',
    'miniprogram/data/',
    'pipeline/',
    'cloudfunctions/'
  ];
  var out;
  try {
    out = execFileSync('git', ['-C', ROOT, 'status', '--porcelain', '--untracked-files=all'], { encoding: 'utf8' });
  } catch (e) {
    console.log('git scope SKIP (git unavailable)');
    return;
  }
  var changed = [];
  out.split('\n').filter(Boolean).forEach(function (line) {
    var p = line.slice(3);
    var arrow = p.indexOf(' -> ');
    if (arrow >= 0) p = p.slice(arrow + 4);
    if (p.charAt(0) === '"' && p.charAt(p.length - 1) === '"') p = JSON.parse(p);
    changed.push(p);
  });
  var unexpected = changed.filter(function (p) {
    return forbidden.some(function (f) { return p === f || p.indexOf(f) === 0; });
  });
  ok('scope: no forbidden files changed', unexpected.length === 0, unexpected.join('\n  '));
  console.log('changed files:', changed.sort().join(', '));
})();

if (fail) process.exit(1);
console.log('OK list-price', meta.rows, 'rows');
