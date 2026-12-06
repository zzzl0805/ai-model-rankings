#!/usr/bin/env node
/* Read-only data audit. Inputs are frozen fixture + catalog; no rankings schema changes. */
var fs = require('fs');
var path = require('path');
var ROOT = path.resolve(__dirname, '..');
var meta = require(path.join(ROOT, 'miniprogram/utils/model-meta.js'));
var priceDisplay = require(path.join(ROOT, 'miniprogram/utils/price-display.js'));
function arg(n) { var i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : ''; }
var FIX = arg('--fixture'); var PREV = arg('--prev'); var CAT = arg('--catalog');
if (!FIX) { console.error('usage: node scripts/data_audit.js --fixture pipeline/fixtures/v2026-12-06 [--prev ...] [--catalog ...]'); process.exit(1); }
var data = JSON.parse(fs.readFileSync(path.join(FIX, 'rankings.json'), 'utf8'));
var catalog = JSON.parse(fs.readFileSync(CAT || path.join(FIX, 'catalog/model-catalog.json'), 'utf8'));
var aliases = catalog.aliases || {};
function base(n) { return String(n || '').replace(/\s*\([^)]*\)\s*$/, '').trim(); }
var names = {}; var rows = 0; var duplicates = {};
Object.keys(data.data || {}).forEach(function (cat) {
  Object.keys(data.data[cat] || {}).forEach(function (dim) {
    var arr = data.data[cat][dim] || [];
    rows += arr.length;
    arr.forEach(function (m) {
      if (!m || !m.name) return;
      if (!names[m.name]) names[m.name] = { name: m.name, rows: [], providers: {}, cats: [], profileId: aliases[m.name] || '', price: {} };
      names[m.name].rows.push({ cat: cat, dim: dim, rank: m.rank, name: m.name, provider: m.provider || '', price: m.price || {} });
      if (m.provider) names[m.name].providers[m.provider] = 1;
      names[m.name].cats.push({ cat: cat, dim: dim, rank: m.rank });
      var key = m.name + '|' + cat + '|' + dim;
      duplicates[key] = (duplicates[key] || 0) + 1;
    });
  });
});
var focusNames = ['MiniMax-M4','GLM-4.7','GLM-4 (0520)','GLM-4.7-Flash','Yi Lightning','InternLM2.5 20B Chat','ChatGLM3 6B','MiniMax-M3','Hy3'];
var models = Object.keys(names).map(function (name) {
  var x = names[name];
  var providers = Object.keys(x.providers);
  var providerRaw = providers.length ? providers[0] : '';
  var domestic = meta.isDomestic(providerRaw, name);
  var domesticBasis = domestic ? (providerRaw ? 'provider' : 'name-fallback') : 'none';
  var hasProfile = !!(x.profileId);
  var recognized = meta.getProviderDisplay(providerRaw, name) !== '未知厂商';
  var identity = hasProfile ? 'resolved' : (recognized ? 'fallback' : 'unknown');
  var rowStatus = {}; var nameStatus = {};
  x.rows.forEach(function (r) {
    var st = priceDisplay.formatPrice(r.price, r.cat).status;
    r.priceStatus = st; r.currency = r.price.currency || ''; r.source = r.price.source || '';
    rowStatus[st] = (rowStatus[st] || 0) + 1;
    if (st === 'numeric' || st === 'free') nameStatus[st] = true;
  });
  var hasPrice = !!(nameStatus.numeric || nameStatus.free);
  var hasSource = x.rows.some(function (r) { return !!r.source; });
  var priceStatus = nameStatus.numeric ? 'numeric' : (nameStatus.free ? 'free' : (rowStatus.invalid ? 'invalid' : 'missing'));
  return { name: name, providerRaw: providerRaw, providerVariants: providers, providerRecognized: recognized,
    identity: identity, hasProfile: hasProfile, profileId: x.profileId, isDomestic: domestic, domesticBasis: domesticBasis,
    priceStatus: priceStatus, priceRowStatus: rowStatus, hasPrice: hasPrice, hasSource: hasSource,
    categories: x.cats, rows: x.rows };
});
var counts = { numeric: 0, free: 0, missing: 0, invalid: 0 };
models.forEach(function (m) { counts[m.priceStatus] = (counts[m.priceStatus] || 0) + 1; });
var rowCounts = { numeric: 0, free: 0, missing: 0, invalid: 0 };
models.forEach(function (m) { Object.keys(m.priceRowStatus).forEach(function (k) { rowCounts[k] = (rowCounts[k] || 0) + m.priceRowStatus[k]; }); });
var duplicateRows = Object.keys(duplicates).filter(function (k) { return duplicates[k] > 1; }).map(function (k) { return { key: k, count: duplicates[k] }; });
var noProfile = models.filter(function (m) { return !m.hasProfile; });
var unknown = models.filter(function (m) { return m.identity === 'unknown'; });
var fallback = models.filter(function (m) { return m.identity === 'fallback'; });
var domesticAny = models.filter(function (m) { return m.isDomestic; });
var domesticProvider = models.filter(function (m) { return m.domesticBasis === 'provider'; });
var sourceCounts = {};
models.forEach(function (m) { m.rows.forEach(function (r) { if (r.source) sourceCounts[r.source] = (sourceCounts[r.source] || 0) + 1; }); });
var newModels = [], removedModels = [];
if (PREV) {
  var prev = JSON.parse(fs.readFileSync(path.join(PREV, 'rankings.json'), 'utf8'));
  var prevNames = {}; Object.keys(prev.data || {}).forEach(function (c) { Object.keys(prev.data[c] || {}).forEach(function (d) { (prev.data[c][d] || []).forEach(function (m) { if (m.name) prevNames[m.name] = 1; }); }); });
  newModels = Object.keys(names).filter(function (n) { return !prevNames[n]; });
  removedModels = Object.keys(prevNames).filter(function (n) { return !names[n]; });
}
var out = {
  tag: data.lastUpdated, dataVersion: JSON.parse(fs.readFileSync(path.join(FIX, 'fixture-meta.json'))).dataVersion,
  rows: rows, uniqueNames: models.length,
  priced: models.filter(function (m) { return m.priceStatus === 'numeric'; }).length,
  priceNameCounts: counts, priceRowCounts: rowCounts,
  domesticAnyRow: domesticAny.length, domesticProviderBasis: domesticProvider.length,
  textOverall: ((data.data.text || {}).overall || []).length, textDomestic: ((data.data.text || {}).overall || []).filter(function (m) { return meta.isDomestic(m.provider || '', m.name); }).length,
  catalogModels: Object.keys(catalog.models || {}).length, catalogAliases: Object.keys(aliases).length,
  profileHits: models.filter(function (m) { return m.hasProfile; }).length, noProfile: noProfile.length,
  emptyProviderRows: 0, emptyProviderNames: 0, allEmptyProviderNames: 0,
  providerRecognized: models.filter(function (m) { return m.providerRecognized; }).length,
  identity: { resolved: models.filter(function (m) { return m.identity === 'resolved'; }).length, fallback: fallback.length, unknown: unknown.length },
  unknownModels: unknown.map(function (m) { return m.name; }), fallbackModels: fallback.map(function (m) { return m.name; }),
  noProfileModels: noProfile.map(function (m) { return m.name; }),
  duplicateRows: duplicateRows, newModels: newModels, removedModels: removedModels,
  sourceCounts: sourceCounts, models: models
};
out.emptyProviderRows = models.reduce(function (s, m) { return s + m.rows.filter(function (r) { return !r.provider; }).length; }, 0);
out.emptyProviderNames = models.filter(function (m) { return m.rows.some(function (r) { return !r.provider; }); }).length;
out.allEmptyProviderNames = models.filter(function (m) { return m.rows.every(function (r) { return !r.provider; }); }).length;
out.focus = focusNames.map(function (n) { var m = models.filter(function (x) { return x.name === n; })[0]; return { name: n, found: !!m, identity: m && m.identity, hasProfile: m && m.hasProfile, hasPrice: m && m.hasPrice, priceStatus: m && m.priceStatus, providerRaw: m && m.providerRaw, categories: m && m.categories }; });
fs.mkdirSync(path.join(ROOT, 'pipeline/output'), { recursive: true });
var tag = data.lastUpdated || 'unknown';
fs.writeFileSync(path.join(ROOT, 'pipeline/output/data-audit-' + tag + '.json'), JSON.stringify(out, null, 2) + '\n');
var md = '# 数据审计 ' + tag + '\n\n- rows: ' + rows + ' | unique: ' + models.length + ' | priced(numeric): ' + out.priced + '\n- domestic any/provider: ' + out.domesticAnyRow + '/' + out.domesticProviderBasis + ' | text overall/domestic: ' + out.textOverall + '/' + out.textDomestic + '\n- price name: ' + JSON.stringify(counts) + ' | row: ' + JSON.stringify(rowCounts) + '\n- catalog: ' + out.catalogModels + ' models, ' + out.catalogAliases + ' aliases, profileHits: ' + out.profileHits + ', noProfile: ' + out.noProfile + '\n- identity: ' + JSON.stringify(out.identity) + '\n- empty provider rows/names/all: ' + out.emptyProviderRows + '/' + out.emptyProviderNames + '/' + out.allEmptyProviderNames + '\n- duplicate rows: ' + JSON.stringify(duplicateRows) + '\n- new/removed: ' + newModels.length + '/' + removedModels.length + '\n\n## 重点模型\n\n';
out.focus.forEach(function (f) { md += '- ' + f.name + ': ' + (f.found ? 'identity=' + f.identity + ', profile=' + f.hasProfile + ', price=' + f.priceStatus + ', provider=' + f.providerRaw : 'NOT FOUND') + '\n'; });
fs.mkdirSync(path.join(ROOT, 'docs/data'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'docs/data/audit-' + tag + '.md'), md);
console.log(JSON.stringify({ tag: tag, rows: rows, unique: models.length, domesticAny: out.domesticAnyRow, domesticProvider: out.domesticProviderBasis, priced: out.priced, profileHits: out.profileHits, noProfile: out.noProfile, identity: out.identity, duplicates: duplicateRows.length }));
