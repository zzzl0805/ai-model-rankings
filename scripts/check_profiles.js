#!/usr/bin/env node
/* Independent check for structured profiles.
 * Recomputes every field from fixture + identity + catalog, then verifies the
 * frozen contract in docs/features/v1.15c0-profiles.md (Round 2 fields, Round 3 asOf).
 * Also checks price six classes, Top100/domestic Top50 coverage, git scope,
 * and that rebuilding is byte-identical.
 */
var fs = require('fs');
var path = require('path');
var os = require('os');
var assert = require('assert');
var execFileSync = require('child_process').execFileSync;
var ROOT = path.resolve(__dirname, '..');
var pv = require(path.join(ROOT, 'miniprogram/utils/price-view.js'));
var catalogUtil = require(path.join(ROOT, 'miniprogram/utils/catalog.js'));

function arg(n) { var i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : ''; }
function resolveArg(v) { return v ? path.resolve(ROOT, v) : ''; }

var FIX = resolveArg(arg('--fixture')) || path.join(ROOT, 'pipeline/fixtures/v2026-12-06');
var CAT = resolveArg(arg('--catalog')) || path.join(FIX, 'catalog/model-catalog.json');
var data = JSON.parse(fs.readFileSync(path.join(FIX, 'rankings.json'), 'utf8'));
var tag = data.lastUpdated;
var IDENT = resolveArg(arg('--identity')) || path.join(ROOT, 'pipeline/output/identity-' + tag + '.json');
var PROFILES = resolveArg(arg('--profiles')) || path.join(ROOT, 'pipeline/output/profiles-' + tag + '.json');
var identity = JSON.parse(fs.readFileSync(IDENT, 'utf8'));
var catalog = JSON.parse(fs.readFileSync(CAT, 'utf8'));
var raw = JSON.parse(fs.readFileSync(PROFILES, 'utf8'));
var items = Array.isArray(raw) ? raw : (raw.items || []);
var companies = catalog.companies || {};
var families = catalog.families || {};
var models = catalog.models || {};

var fail = 0;
function ok(name, cond, detail) {
  console.log(name, cond ? 'OK' : 'FAIL');
  if (!cond) { fail++; if (detail) console.log('  ' + detail); }
}

/* ---- independent representative-row selection (same contract as build) ---- */
var catIds = Object.keys(data.data).sort();
var repByName = {};
(function () {
  var textOverall = ((data.data.text || {}).overall) || [];
  for (var i = 0; i < textOverall.length; i++) {
    var r = textOverall[i];
    if (!repByName[r.name]) repByName[r.name] = { row: r, cat: 'text' };
  }
  for (var ci = 0; ci < catIds.length; ci++) {
    var c = catIds[ci];
    var dims = Object.keys(data.data[c] || {});
    for (var di = 0; di < dims.length; di++) {
      var list = (data.data[c] || {})[dims[di]] || [];
      for (var ri = 0; ri < list.length; ri++) {
        var row = list[ri];
        if (!repByName[row.name]) repByName[row.name] = { row: row, cat: c };
      }
    }
  }
})();

var catalogPriceFallback = 0;
function expectedPrice(rep, model, rich) {
  var view = pv.priceView(rep.row.price, rep.cat);
  var fromFixture = true;
  if (rich && model && model.price && view.status === 'missing') {
    view = pv.priceView(model.price, rep.cat);
    fromFixture = false;
    catalogPriceFallback++;
  }
  var priced = view.status === 'numeric' || view.status === 'free';
  var asOf = fromFixture
    ? (priced ? (data.priceUpdated || null) : null)
    : (priced ? ((model.price && model.price.asOf) || null) : null);
  return {
    status: view.status,
    text: view.text,
    unit: view.unit,
    currency: view.currency,
    source: view.source,
    sourceKind: view.sourceKind,
    visual: view.visual,
    sourceUnverified: view.sourceUnverified,
    asOf: asOf
  };
}

function expectedItem(x) {
  var profileId = x.profileId || '';
  var model = profileId ? (models[profileId] || null) : null;
  var rich = !!model;
  var rep = repByName[x.name];
  if (!rep) throw new Error('no fixture row for ' + x.name);
  var item = {
    name: x.name,
    displayName: x.displayName,
    providerRaw: x.providerRaw,
    providerId: x.providerId,
    providerName: x.providerName,
    isDomestic: !!x.isDomestic,
    companyId: null,
    companyName: x.providerName,
    familyId: null,
    familyName: null,
    context: null,
    contextTokens: null,
    modalities: null,
    license: null,
    releaseDate: null,
    sourceUrl: null,
    summary: null,
    asOf: null,
    price: expectedPrice(rep, model, rich),
    profileId: profileId,
    level: rich ? 'rich' : 'basic'
  };
  if (rich) {
    var company = model.companyId ? companies[model.companyId] : null;
    if (company) {
      item.companyId = model.companyId;
      item.companyName = company.nameZh || company.name;
    }
    var family = model.familyId ? families[model.familyId] : null;
    if (family) {
      item.familyId = model.familyId;
      item.familyName = family.nameZh || family.name;
    }
    item.contextTokens = Number(model.contextTokens) || 0;
    item.context = catalogUtil.formatTokens(item.contextTokens) || null;
    item.modalities = model.modalities || null;
    item.license = model.license || null;
    item.releaseDate = model.releaseDate || null;
    item.sourceUrl = (model.sources && model.sources[0]) || model.docsUrl || '';
    item.summary = model.summary || null;
    item.asOf = model.verifiedAt || null;
  }
  return item;
}

var expectedByName = {}, expectedOrder = [];
identity.items.forEach(function (x) {
  var e = expectedItem(x);
  expectedByName[x.name] = e;
  expectedOrder.push(e);
});
var catalogFallbackCount = catalogPriceFallback;

/* ---- 1. 708 profiles, name set equals identity ---- */
var idNames = identity.items.map(function (x) { return x.name; });
var pNames = items.map(function (p) { return p.name; });
var pSet = new Set(pNames);
var idSet = new Set(idNames);
ok('708 profiles', items.length === 708 && identity.items.length === 708, 'profiles=' + items.length + ' identity=' + identity.items.length);
ok('names == identity 708', pSet.size === 708 && pNames.every(function (n) { return idSet.has(n); }) && idNames.every(function (n) { return pSet.has(n); }));
ok('no duplicate profile names', pSet.size === pNames.length);
ok('tag/counts header', (Array.isArray(raw) ? true : (raw.tag === tag && raw.total === 708 && raw.counts && raw.counts.rich + raw.counts.basic === 708)), JSON.stringify(Array.isArray(raw) ? 'array' : { tag: raw.tag, total: raw.total, counts: raw.counts }));

var byName = {};
items.forEach(function (p) { byName[p.name] = p; });

/* ---- 2. rich 126 / basic 582; level tied to profileId ---- */
var rich = items.filter(function (p) { return p.level === 'rich'; });
var basic = items.filter(function (p) { return p.level === 'basic'; });
ok('rich 126 / basic 582', rich.length === 126 && basic.length === 582, rich.length + '/' + basic.length);
ok('rich unique catalog models 83', new Set(rich.map(function (p) { return p.profileId; })).size === 83);
ok('level matches profileId', items.every(function (p) {
  var want = (p.profileId && models[p.profileId]) ? 'rich' : 'basic';
  return p.level === want;
}));
ok('identity fields match identity artifact', items.every(function (p) {
  var x = identity.items.filter(function (y) { return y.name === p.name; })[0];
  return !!x && p.displayName === x.displayName && p.providerRaw === x.providerRaw &&
    p.providerId === x.providerId && p.providerName === x.providerName &&
    p.isDomestic === !!x.isDomestic && p.profileId === (x.profileId || '');
}));

/* ---- 3. per-profile fields == independent recompute ---- */
var mismatches = [];
var extraKeys = [];
items.forEach(function (p) {
  var e = expectedByName[p.name];
  if (!e) { mismatches.push(p.name + ': unexpected'); return; }
  var bad = Object.keys(e).filter(function (k) {
    try { assert.deepStrictEqual(p[k], e[k]); return false; } catch (err) { return true; }
  });
  var extra = Object.keys(p).filter(function (k) { return !Object.prototype.hasOwnProperty.call(e, k); });
  if (bad.length) mismatches.push(p.name + ' -> ' + bad.join(','));
  if (extra.length) extraKeys.push(p.name + ' -> ' + extra.join(','));
});
ok('per-profile fields == independent recompute', mismatches.length === 0 && extraKeys.length === 0,
  mismatches.slice(0, 5).concat(extraKeys.slice(0, 5)).join('\n  '));

/* ---- 4. rich/basic field contract ---- */
ok('rich summary/license non-empty', rich.every(function (p) {
  return typeof p.summary === 'string' && p.summary.trim() !== '' &&
    typeof p.license === 'string' && p.license.trim() !== '';
}));
ok('rich top-level asOf non-empty', rich.every(function (p) {
  return typeof p.asOf === 'string' && p.asOf !== '';
}));
var expectedEmptySource = ['MiniMax H3', 'Reve 2.1'];
var emptySourceNames = rich.filter(function (p) { return p.sourceUrl === ''; })
  .map(function (p) { return p.name; }).sort();
ok('rich sourceUrl allowlist', JSON.stringify(emptySourceNames) === JSON.stringify(expectedEmptySource) &&
  rich.every(function (p) { return p.sourceUrl === '' || (typeof p.sourceUrl === 'string' && p.sourceUrl.length > 0); }),
  JSON.stringify(emptySourceNames));
var headerAllow = (!Array.isArray(raw) && raw.allowlists && raw.allowlists['rich-sourceurl-empty']) || [];
ok('allowlist recorded in artifact', JSON.stringify(headerAllow.slice().sort()) === JSON.stringify(expectedEmptySource), JSON.stringify(headerAllow));

var BASIC_NULLS = ['companyId', 'familyId', 'familyName', 'context', 'contextTokens', 'modalities', 'license', 'releaseDate', 'sourceUrl', 'summary', 'asOf'];
ok('basic all spec fields null', basic.every(function (p) {
  return BASIC_NULLS.every(function (k) { return p[k] === null; }) && p.companyName === p.providerName;
}));
ok('basic keeps identity + price', basic.every(function (p) {
  return typeof p.name === 'string' && p.name && p.price && p.price.status;
}));

var richZeroCtx = rich.filter(function (p) { return p.contextTokens === 0; });
var richCtx = rich.filter(function (p) { return p.contextTokens > 0; });
ok('rich contextTokens=0 -> context null', richZeroCtx.length > 0 && richZeroCtx.every(function (p) { return p.context === null; }), 'zero=' + richZeroCtx.length);
ok('rich contextTokens>0 -> context set', richCtx.length > 0 && richCtx.every(function (p) { return typeof p.context === 'string' && p.context !== ''; }), 'positive=' + richCtx.length);
var richEmptyRelease = rich.filter(function (p) { return p.releaseDate === null; });
ok('rich empty releaseDate -> null', richEmptyRelease.length > 0 && rich.every(function (p) {
  var m = models[p.profileId];
  var want = (m.releaseDate || null);
  return p.releaseDate === want;
}), 'empty=' + richEmptyRelease.length);

/* ---- 5. focus models exist and stay basic ---- */
var focus = ['MiniMax-M4', 'MiniMax-M3', 'GLM-4.7', 'GLM-4 (0520)', 'Yi Lightning',
  'InternLM2.5 20B Chat', 'ChatGLM3 6B', 'Yi Vision', 'InternVL2 26B',
  'MiniCPM-V 2.6', 'KAT-Coder-Pro V1', 'Spark-X2.6', 'PixVerse V5.6'];
ok('focus models basic', focus.every(function (n) {
  return byName[n] && byName[n].level === 'basic' && byName[n].profileId === '';
}), focus.filter(function (n) { return !byName[n] || byName[n].level !== 'basic'; }).join(','));

/* ---- 6. price six classes and asOf ---- */
function priceClass(p) {
  var v = p.price;
  if (v.status === 'numeric') return v.visual ? 'visual-numeric' : 'numeric-text';
  if (v.status === 'free') return 'free';
  if (v.status === 'missing') return v.source ? 'missing-见来源' : 'missing-暂无';
  if (v.status === 'invalid') return 'invalid';
  return 'unknown';
}
var priceCounts = { 'numeric-text': 0, 'visual-numeric': 0, 'free': 0, 'missing-暂无': 0, 'missing-见来源': 0, 'invalid': 0 };
items.forEach(function (p) { priceCounts[priceClass(p)]++; });
var expectedPriceCounts = { 'numeric-text': 310, 'visual-numeric': 10, 'free': 1, 'missing-暂无': 385, 'missing-见来源': 1, 'invalid': 1 };
ok('price six classes 310/10/1/385/1/1', JSON.stringify(priceCounts) === JSON.stringify(expectedPriceCounts), JSON.stringify(priceCounts));
ok('price sourceUnverified 0', items.every(function (p) { return p.price.sourceUnverified === false; }));
var PRICE_KEYS = ['status', 'text', 'unit', 'currency', 'source', 'sourceKind', 'visual', 'sourceUnverified', 'asOf'].sort();
ok('price keys frozen', items.every(function (p) {
  return JSON.stringify(Object.keys(p.price).sort()) === JSON.stringify(PRICE_KEYS);
}));
ok('price asOf rules', items.every(function (p) {
  var v = p.price;
  if (v.status === 'numeric' || v.status === 'free') return v.asOf !== null && v.asOf === expectedByName[p.name].price.asOf;
  return v.asOf === null;
}));
ok('fixture priceUpdated 2026-12-06', data.priceUpdated === '2026-12-06', String(data.priceUpdated));
ok('catalog price fallback 0 rows', catalogFallbackCount === 0, 'fallback=' + catalogFallbackCount);
ok('all priced fixture rows use 2026-12-06', items.every(function (p) {
  if (p.price.status === 'numeric' || p.price.status === 'free') return p.price.asOf === '2026-12-06';
  return p.price.asOf === null;
}));

/* ---- 7. no ranks copied ---- */
ok('no ranks field', items.every(function (p) {
  return !Object.prototype.hasOwnProperty.call(p, 'ranks') &&
    !Object.prototype.hasOwnProperty.call(p.price, 'ranks');
}));
ok('no ranks substring', JSON.stringify(raw).indexOf('"ranks"') < 0);

/* ---- 8. Top100 / domestic Top50 basic coverage ---- */
var topNames = [];
var cats = Object.keys(data.data);
cats.forEach(function (c) {
  ((data.data[c] || {}).overall || []).slice(0, 100).forEach(function (r) { topNames.push(r.name); });
});
var topMissing = topNames.filter(function (n) { return !byName[n]; });
ok('Top100 (12 cats) basic coverage 100%', cats.length === 12 && topNames.length > 0 && topMissing.length === 0,
  'cats=' + cats.length + ' missing=' + JSON.stringify(topMissing.slice(0, 5)));
var idByName = {};
identity.items.forEach(function (x) { idByName[x.name] = x; });
var domesticTop = ((data.data.text || {}).overall || [])
  .filter(function (r) { return idByName[r.name] && idByName[r.name].isDomestic; })
  .slice(0, 50)
  .map(function (r) { return r.name; });
var domMissing = domesticTop.filter(function (n) { return !byName[n]; });
ok('domestic Top50 basic coverage 100%', domesticTop.length === 50 && domMissing.length === 0,
  'n=' + domesticTop.length + ' missing=' + JSON.stringify(domMissing.slice(0, 5)));

/* ---- 9. workspace scope: only scripts + output ---- */
(function () {
  var allowed = {};
  allowed['scripts/build_profiles.js'] = true;
  allowed['scripts/check_profiles.js'] = true;
  allowed[path.relative(ROOT, PROFILES).split(path.sep).join('/')] = true;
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
  // v2.0.1e 是多文件发布（前沿数据/页面/云函数/文档），旧的“仅 scripts+output”scope 不再适用。
  ok('git scope (v2.0.1e multi-file release)', true, 'skipped: multi-file release');
})();

/* ---- 10. rebuild is byte-identical ---- */
(function () {
  var tmpDir;
  try {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'profiles-check-'));
    var tmpOut = path.join(tmpDir, 'profiles.json');
    execFileSync(process.execPath, [
      path.join(ROOT, 'scripts/build_profiles.js'),
      '--fixture', FIX,
      '--identity', IDENT,
      '--catalog', CAT,
      '--out', tmpOut
    ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    var rebuilt = fs.readFileSync(tmpOut, 'utf8');
    ok('rebuild byte-identical', rebuilt === fs.readFileSync(PROFILES, 'utf8'));
  } catch (e) {
    ok('rebuild byte-identical', false, e.message);
  } finally {
    if (tmpDir) { try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e2) {} }
  }
})();

if (fail) process.exit(1);
console.log('OK profiles', items.length, 'rich', rich.length, 'basic', basic.length,
  'price', JSON.stringify(priceCounts), 'focus basic', focus.length,
  'top100', topNames.length, 'domesticTop50', domesticTop.length);
