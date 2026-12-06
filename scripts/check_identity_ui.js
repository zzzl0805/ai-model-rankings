#!/usr/bin/env node
/* v1.15.1 Round4 identity UI check.
 *
 * Contract: docs/features/v1.15.1-identity-ui.md (Round 2/3/4)
 *   - utils/identity.js provider priority:
 *       providerId map > non-raw profile.providerName > meta > 未知厂商
 *   - displayName / isDomestic always from profile (fallback model-meta)
 *   - index / recommend / board-data / mine view-models use the accessor
 *   - v2026-12-06 fixture: 708 unique / domestic 229 / provider 221 / name 8,
 *     text 133; recommend overall text133 vision41 agent25 document5 text-to-image24
 *
 * Usage: node scripts/check_identity_ui.js [--fixture pipeline/fixtures/v2026-12-06]
 */
'use strict';

var fs = require('fs');
var path = require('path');
var execFileSync = require('child_process').execFileSync;

var ROOT = path.resolve(__dirname, '..');

function arg(n) { var i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : ''; }
function resolveArg(v) { return v ? path.resolve(ROOT, v) : ''; }

var FIX = resolveArg(arg('--fixture')) || path.join(ROOT, 'pipeline/fixtures/v2026-12-06');
var fixture = JSON.parse(fs.readFileSync(path.join(FIX, 'rankings.json'), 'utf8'));
var fixtureMeta = JSON.parse(fs.readFileSync(path.join(FIX, 'fixture-meta.json'), 'utf8'));
var frozenTag = path.basename(FIX) === 'v2026-12-06';

var identity = require(path.join(ROOT, 'miniprogram/utils/identity.js'));
var meta = require(path.join(ROOT, 'miniprogram/utils/model-meta.js'));

var fail = 0;
function ok(name, cond, detail) {
  console.log(name, cond ? 'OK' : 'FAIL');
  if (!cond) { fail++; if (detail) console.log('  ' + detail); }
}
function eq(name, a, b) {
  ok(name, JSON.stringify(a) === JSON.stringify(b), JSON.stringify(a) + ' != ' + JSON.stringify(b));
}
function byName(list, name) {
  for (var i = 0; i < (list || []).length; i++) if (list[i].name === name) return list[i];
  return null;
}

/* ---------------- 1) accessor unit ---------------- */
var providerFocus = {
  'Inkling': 'Thinking Machines',
  'Yi Vision': '零一万物',
  'InternVL2 26B': '上海AI实验室',
  'InternVL2 4B': '上海AI实验室',
  'Spark-X2.6': '讯飞',
  'KAT-Coder-Pro V1': '快手',
  'MiniCPM-V 2.6': '面壁智能',
  'PixVerse V5.6': '爱诗',
  'ChatGLM3 6B': '智谱',
  'gemini-3.5-flash': 'Google',
  'Gemma 2 9B IT SimPO': 'Google',
  'Reka Core (20240904)': 'Reka',
  'Reka Flash (20240904)': 'Reka',
  'Reka Flash 21B (Online, 20240226)': 'Reka',
  'Reka Flash 21B (20240226)': 'Reka',
  'OpenHermes 2.5 Mistral 7B': 'Mistral',
  'Nous Hermes 2 Mixtral 8x7B DPO': 'Mistral',
  'Dolphin 2.2.1 Mistral 7B': 'Mistral',
  'GPT4All 13B Snoozy': 'OpenAI'
};
var badProvider = Object.keys(providerFocus).filter(function (n) {
  return identity.provider({ name: n }) !== providerFocus[n];
});
ok('provider priority focus', badProvider.length === 0, badProvider.map(function (n) {
  return n + ': ' + identity.provider({ name: n }) + ' != ' + providerFocus[n];
}).join('; '));
ok('displayName from profile (MiniMax-M4)', identity.displayName({ name: 'MiniMax-M4' }) === 'MiniMax M4',
  identity.displayName({ name: 'MiniMax-M4' }));
ok('displayName keeps GLM-4 (0520)', identity.displayName({ name: 'GLM-4 (0520)' }) === 'GLM-4 (0520)',
  identity.displayName({ name: 'GLM-4 (0520)' }));
ok('isDomestic always profile (Spark-X2.6)',
  identity.isDomestic({ name: 'Spark-X2.6' }) === true && meta.isDomestic('Synlan', 'Spark-X2.6') === false);
ok('unknown model stays overseas', identity.isDomestic({ name: 'gemini-3.5-flash' }) === false);

var noProfile = identity.apply({ name: 'Future Model XL', provider: 'Google' });
eq('no-profile fallback', [noProfile.displayName, noProfile.provider, noProfile.providerId, noProfile.isCN],
  ['Future Model XL', 'Google', 'unknown', false]);
ok('no-profile unknown provider -> 未知厂商',
  identity.provider({ name: 'Future Model XL', provider: 'Mystery Lab' }) === '未知厂商');

/* ---------------- 2) fixture-wide identity ---------------- */
var uniq = {};
var names = [];
for (var c in fixture.data) {
  for (var d in fixture.data[c]) {
    (fixture.data[c][d] || []).forEach(function (m) {
      if (!uniq[m.name]) { uniq[m.name] = 1; names.push(m.name); }
    });
  }
}
var domestic = names.filter(function (n) { return identity.isDomestic({ name: n }); });
var providerBasis = domestic.filter(function (n) { return !!identity.rawProvider({ name: n }); });
var nameBasis = domestic.filter(function (n) { return !identity.rawProvider({ name: n }); });
if (frozenTag) {
  eq('fixture 708/229/221/8', [names.length, domestic.length, providerBasis.length, nameBasis.length], [708, 229, 221, 8]);
  eq('fixture meta uniqueNames', names.length, fixtureMeta.uniqueNames);
}
var badDisplay = names.filter(function (n) {
  var s = identity.displayName({ name: n });
  return !s || s.charAt(0) === '-';
});
ok('displayName never empty / hyphen', badDisplay.length === 0, badDisplay.slice(0, 5).join(', '));
var cnUnknown = domestic.filter(function (n) { return identity.provider({ name: n }) === '未知厂商'; });
ok('domestic view 0 unknown provider', cnUnknown.length === 0, cnUnknown.slice(0, 5).join(', '));

var allowPath = path.join(ROOT, 'pipeline/identity/unknown-allowlist.json');
if (fs.existsSync(allowPath)) {
  var allow = JSON.parse(fs.readFileSync(allowPath, 'utf8')).names;
  ok('unknown allowlist all non-domestic', allow.every(function (a) { return !identity.isDomestic({ name: a.name }); }),
    'domestic=' + allow.filter(function (a) { return identity.isDomestic({ name: a.name }); }).length);
  var recognized = allow.filter(function (a) { return identity.provider({ name: a.name }) !== '未知厂商'; });
  ok('meta-recognized unknowns stay Google/Reka/Mistral/OpenAI', recognized.every(function (a) {
    return ['Google', 'Reka', 'Mistral', 'OpenAI'].indexOf(identity.provider({ name: a.name })) >= 0;
  }), recognized.map(function (a) { return a.name + '=' + identity.provider({ name: a.name }); }).join('; '));
}

var categoryDomestic = {};
['text', 'vision', 'agent', 'document', 'text-to-image'].forEach(function (cat) {
  categoryDomestic[cat] = ((fixture.data[cat] || {}).overall || []).filter(function (m) {
    return identity.isDomestic(m);
  }).length;
});
if (frozenTag) {
  eq('category overall domestic text/vision/agent/document/image',
    categoryDomestic, { text: 133, vision: 41, agent: 25, document: 5, 'text-to-image': 24 });
}

/* ---------------- 3) page harness ---------------- */
var storage = {};
function resetGlobals() {
  global.wx = {
    getStorageSync: function (k) { return storage[k] === undefined ? '' : storage[k]; },
    setStorageSync: function (k, v) { storage[k] = v; },
    getSystemInfoSync: function () { return { statusBarHeight: 44, windowWidth: 375 }; },
    getMenuButtonBoundingClientRect: function () { return { left: 280 }; },
    stopPullDownRefresh: function () {},
    navigateTo: function () {},
    switchTab: function () {},
    showToast: function () {},
    showModal: function () {}
  };
  global.getApp = function () { return { globalData: { cloudRankings: fixture } }; };
}
function loadPage(rel) {
  resetGlobals();
  var captured = null;
  global.Page = function (def) { captured = def; };
  var abs = path.join(ROOT, rel);
  delete require.cache[require.resolve(abs)];
  require(abs);
  var def = captured;
  var ctx = { data: JSON.parse(JSON.stringify(def.data || {})) };
  ctx.setData = function (patch) { Object.keys(patch).forEach(function (k) { ctx.data[k] = patch[k]; }); };
  Object.keys(def).forEach(function (k) { if (typeof def[k] === 'function') ctx[k] = def[k]; });
  return { def: def, ctx: ctx };
}

// index
var index = loadPage('miniprogram/pages/index/index.js');
index.def.onLoad.call(index.ctx, {});
var searchIndex = index.ctx.data.searchIndex || [];
var allDisplay = index.ctx.data.allDisplayModels || [];
eq('index searchIndex total', searchIndex.length, names.length);
eq('index searchIndex domestic', searchIndex.filter(function (r) { return r.isCN; }).length, domestic.length);
if (frozenTag) {
  eq('index searchIndex provider/name basis', [
    searchIndex.filter(function (r) { return r.isCN && r.providerRaw; }).length,
    searchIndex.filter(function (r) { return r.isCN && !r.providerRaw; }).length
  ], [221, 8]);
  eq('index text all/cn', [allDisplay.length, allDisplay.filter(function (r) { return r.isCN; }).length], [427, 133]);
}
var indexBad = allDisplay.filter(function (r) {
  var hit = byName(searchIndex, r.name);
  return !hit || hit.displayName !== r.displayName || hit.provider !== r.provider ||
    hit.providerId !== r.providerId || hit.isCN !== r.isCN;
});
ok('index searchIndex/allDisplayModels consistent', indexBad.length === 0,
  indexBad.slice(0, 5).map(function (r) { return r.name; }).join(', '));
var indexFocusBad = Object.keys(providerFocus).filter(function (n) {
  var row = byName(searchIndex, n);
  return row && row.provider !== providerFocus[n];
});
ok('index focus provider rows', indexFocusBad.length === 0, indexFocusBad.join(', '));
index.ctx.data.region = 'cn';
index.def.applyFilter.call(index.ctx);
eq('index cn text rows', index.ctx.data.filteredModels.length, categoryDomestic.text);
ok('index cn rows all isCN', index.ctx.data.filteredModels.every(function (r) { return r.isCN; }));

// board-data
resetGlobals();
var boardData = require(path.join(ROOT, 'miniprogram/utils/board-data.js'));
var boardAll = boardData.buildBoard('text', 'overall', 'all', 0);
var boardCN = boardData.buildBoard('text', 'overall', 'cn', 0);
eq('board text all/cn', [boardAll.rows.length, boardCN.rows.length], [427, categoryDomestic.text]);
ok('board cn rows all isCN + provider known', boardCN.rows.every(function (r) {
  return r.isCN && r.provider !== '未知厂商';
}));
var boardBad = boardAll.rows.filter(function (r) {
  var hit = byName(searchIndex, r.name);
  return !hit || hit.displayName !== r.displayName || hit.provider !== r.provider ||
    hit.providerId !== r.providerId || hit.isCN !== r.isCN;
});
ok('board rows match index view-model', boardBad.length === 0, boardBad.slice(0, 5).map(function (r) { return r.name; }).join(', '));

// recommend
var recommend = loadPage('miniprogram/pages/recommend/recommend.js');
recommend.def.onLoad.call(recommend.ctx);
var recommendScenes = (recommend.ctx.data.scenes || []).filter(function (s) { return s.dimension === 'overall'; });
recommendScenes.push({ id: 'image', name: '画图', category: 'text-to-image', dimension: 'overall' });
recommendScenes.forEach(function (scene) {
  var expected = categoryDomestic[scene.category];
  if (expected === undefined) return;
  recommend.ctx.data.region = 'cn';
  recommend.def.renderScene.call(recommend.ctx, scene, 1000);
  var rows = recommend.ctx.data.recommendedModels;
  eq('recommend ' + scene.category + ' cn rows', rows.length, expected);
  ok('recommend ' + scene.category + ' rows identity', rows.every(function (r) {
    return r.isCN && r.provider !== '未知厂商' && r.displayName && r.providerId && r.providerRaw !== undefined;
  }));
});
recommend.ctx.data.region = 'all';
recommend.def.renderScene.call(recommend.ctx, recommendScenes[0], 1000);
var recRows = recommend.ctx.data.recommendedModels;
var recBad = recRows.filter(function (r) {
  var hit = byName(searchIndex, r.name);
  return !hit || hit.displayName !== r.displayName || hit.provider !== r.provider ||
    hit.providerId !== r.providerId || hit.isCN !== r.isCN;
});
ok('recommend rows match index view-model', recBad.length === 0,
  recBad.slice(0, 5).map(function (r) { return r.name; }).join(', '));
ok('recommend does not mutate fixture rows',
  fixture.data.text.overall.every(function (m) { return m.isCN === undefined && m.displayName === undefined; }));

// mine
storage = {
  favorites: ['MiniMax-M4', 'Yi Vision', 'Spark-X2.6', 'gemini-3.5-flash', 'InternVL2 26B', 'ChatGLM3 6B'],
  favoriteSnapshots: {},
  compareGroups: [{ id: 'g1', name: '组1', models: ['Kimi K3 (Max)', 'Yi Lightning'], savedAt: Date.now() }],
  calcHistory: [
    { model: 'MiniMax-M4', displayName: '旧快照名', inputTokens: 1000, outputTokens: 2000, costCNY: 1, at: Date.now() },
    { model: 'Yi Vision', inputTokens: 1, outputTokens: 2, costCNY: 0.1, at: Date.now() }
  ]
};
var mine = loadPage('miniprogram/pages/mine/mine.js');
mine.def.onLoad.call(mine.ctx);
mine.def.refresh.call(mine.ctx);
var favorites = mine.ctx.data.favorites || [];
var favByName = {};
favorites.forEach(function (f) { favByName[f.name] = f; });
var mineExpected = {
  'MiniMax-M4': ['MiniMax M4', 'MiniMax'],
  'Yi Vision': ['Yi Vision', '零一万物'],
  'Spark-X2.6': ['Spark-X2.6', '讯飞'],
  'gemini-3.5-flash': ['Gemini 3.5 Flash', 'Google'],
  'InternVL2 26B': ['InternVL2 26B', '上海AI实验室'],
  'ChatGLM3 6B': ['ChatGLM3 6B', '智谱']
};
var mineBad = Object.keys(mineExpected).filter(function (n) {
  var f = favByName[n];
  return !f || f.displayName !== mineExpected[n][0] || f.provider !== mineExpected[n][1];
});
ok('mine favorites identity', mineBad.length === 0, mineBad.join(', '));
var group = (mine.ctx.data.groups || [])[0] || {};
ok('mine group modelNames canonical', group.modelNames === 'Kimi K3 (Max) vs Yi Lightning', group.modelNames);
var calcSnap = (mine.ctx.data.calcHistory || []).filter(function (r) { return r.model === 'MiniMax-M4'; })[0] || {};
var calcFallback = (mine.ctx.data.calcHistory || []).filter(function (r) { return r.model === 'Yi Vision'; })[0] || {};
eq('mine calc snapshot kept / new fallback',
  [calcSnap.displayName, calcFallback.displayName], ['旧快照名', 'Yi Vision']);

/* ---------------- 4) static scope ---------------- */
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }
var scoped = [
  'miniprogram/pages/index/index.js',
  'miniprogram/pages/recommend/recommend.js',
  'miniprogram/pages/mine/mine.js',
  'miniprogram/utils/board-data.js'
];
var missingRequire = scoped.filter(function (rel) {
  return read(rel).indexOf('identity.js') < 0;
});
ok('scope files require identity', missingRequire.length === 0, missingRequire.join(', '));
var directMeta = scoped.filter(function (rel) {
  var s = read(rel);
  return s.indexOf('meta.getDisplayName(') >= 0 || s.indexOf('meta.getProviderDisplay(') >= 0 || s.indexOf('meta.isDomestic(') >= 0;
});
ok('scope files no direct meta identity', directMeta.length === 0, directMeta.join(', '));
var identityJs = read('miniprogram/utils/identity.js');
var mapKeys = ['thinky', 'zeroone-ai', 'opengvlab', 'synlan', 'kwaikat', 'openbmb', 'pixverse'];
ok('identity providerId map complete', mapKeys.every(function (k) {
  return new RegExp("['\"]" + k + "['\"]\\s*:").test(identityJs);
}));
ok('no bundled identity JSON', !fs.existsSync(path.join(ROOT, 'miniprogram/data/identity.json')) &&
  !fs.existsSync(path.join(ROOT, 'miniprogram/data/identity.js')));

(function scopeDiff() {
  var out;
  try {
    out = execFileSync('git', ['-C', ROOT, 'status', '--porcelain', '--untracked-files=all'], { encoding: 'utf8' });
  } catch (e) {
    console.log('scope git SKIP (git unavailable)');
    return;
  }
  var forbidden = [
    'miniprogram/app.json',
    'miniprogram/data/',
    'miniprogram/utils/price-display.js',
    'miniprogram/utils/price-view.js',
    'miniprogram/pages/detail/',
    'miniprogram/pages/compare/',
    'miniprogram/pages/budget/',
    'miniprogram/pages/calculator/',
    'pipeline/',
    'cloudfunctions/'
  ];
  var changed = out.split('\n').filter(Boolean).map(function (line) {
    var p = line.slice(3);
    var arrow = p.indexOf(' -> ');
    if (arrow >= 0) p = p.slice(arrow + 4);
    if (p.charAt(0) === '"' && p.charAt(p.length - 1) === '"') p = JSON.parse(p);
    return p;
  });
  var unexpected = changed.filter(function (p) {
    return forbidden.some(function (f) { return p === f || p.indexOf(f) === 0; });
  });
  ok('scope: no forbidden files changed', unexpected.length === 0, unexpected.join('\n  '));
  console.log('changed files:', changed.sort().join(', '));
})();

if (fail) process.exit(1);
console.log('OK identity-ui', names.length, 'names /', domestic.length, 'domestic');
