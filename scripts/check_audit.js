#!/usr/bin/env node
/* Independent audit check: recomputes from frozen fixture, never trusts data-audit.json. */
var fs = require('fs');
var path = require('path');
var ROOT = path.resolve(__dirname, '..');
var meta = require(path.join(ROOT, 'miniprogram/utils/model-meta.js'));
var priceDisplay = require(path.join(ROOT, 'miniprogram/utils/price-display.js'));
function arg(n) { var i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : ''; }
var tag = arg('--tag') || 'v2026-12-06';
var dir = arg('--fixture') || path.join(ROOT, 'pipeline/fixtures', tag);
var data = JSON.parse(fs.readFileSync(path.join(dir, 'rankings.json'), 'utf8'));
var catalog = JSON.parse(fs.readFileSync(path.join(dir, 'catalog/model-catalog.json'), 'utf8'));
var aliases = catalog.aliases || {};
var names = {}; var rows = 0; var dup = {};
Object.keys(data.data || {}).forEach(function (c) {
  Object.keys(data.data[c] || {}).forEach(function (d) {
    var arr = data.data[c][d] || []; rows += arr.length;
    arr.forEach(function (m) {
      if (!m || !m.name) return;
      if (!names[m.name]) names[m.name] = { name: m.name, providers: {}, rows: [], profile: !!aliases[m.name] };
      if (m.provider) names[m.name].providers[m.provider] = 1;
      var st = priceDisplay.formatPrice(m.price || {}, c).status;
      names[m.name].rows.push({ cat: c, dim: d, rank: m.rank, provider: m.provider || '', status: st, source: (m.price && m.price.source) || '', currency: (m.price && m.price.currency) || '' });
      var k = m.name + '|' + c + '|' + d; dup[k] = (dup[k] || 0) + 1;
    });
  });
});
var list = Object.keys(names).map(function (n) {
  var x = names[n]; var p = Object.keys(x.providers)[0] || '';
  var dom = meta.isDomestic(p, n); var basis = dom ? (p ? 'provider' : 'name-fallback') : 'none';
  var statuses = {}; x.rows.forEach(function (r) { statuses[r.status] = (statuses[r.status] || 0) + 1; });
  var hasNumeric = x.rows.some(function (r) { return r.status === 'numeric'; });
  var hasFree = x.rows.some(function (r) { return r.status === 'free'; });
  return { name: n, provider: p, profile: x.profile, domestic: dom, basis: basis,
    status: hasNumeric ? 'numeric' : (hasFree ? 'free' : (statuses.invalid ? 'invalid' : 'missing')),
    statuses: statuses };
});
var counts = { numeric: 0, free: 0, missing: 0, invalid: 0 };
var rowCounts = { numeric: 0, free: 0, missing: 0, invalid: 0 };
list.forEach(function (m) { counts[m.status]++; Object.keys(m.statuses).forEach(function (k) { rowCounts[k] += m.statuses[k]; }); });
var identity = { resolved: list.filter(function (m) { return m.profile; }).length, fallback: 0, unknown: 0 };
list.forEach(function (m) { if (!m.profile) { var recognized = meta.getProviderDisplay(m.provider, m.name) !== '未知厂商'; identity[recognized ? 'fallback' : 'unknown']++; } });
var noProfile = list.filter(function (m) { return !m.profile; }).length;
var domesticAny = list.filter(function (m) { return m.domestic; }).length;
var domesticProvider = list.filter(function (m) { return m.basis === 'provider'; }).length;
var duplicates = Object.keys(dup).filter(function (k) { return dup[k] > 1; });
var audit = JSON.parse(fs.readFileSync(path.join(ROOT, 'pipeline/output/data-audit-' + data.lastUpdated + '.json'), 'utf8'));
var fail = 0; function ok(n, c) { console.log(n, c ? 'OK' : 'FAIL'); if (!c) fail++; }
ok('rows', audit.rows === rows);
ok('unique', audit.uniqueNames === list.length);
ok('price name', JSON.stringify(audit.priceNameCounts) === JSON.stringify(counts));
ok('price row', JSON.stringify(audit.priceRowCounts) === JSON.stringify(rowCounts));
ok('identity', JSON.stringify(audit.identity) === JSON.stringify(identity));
ok('noProfile', audit.noProfile === noProfile);
ok('domestic any/provider', audit.domesticAnyRow === domesticAny && audit.domesticProviderBasis === domesticProvider);
ok('duplicates', JSON.stringify(audit.duplicateRows.map(function (x) { return x.key; }).sort()) === JSON.stringify(duplicates.sort()));
ok('catalog', audit.catalogModels === Object.keys(catalog.models || {}).length && audit.catalogAliases === Object.keys(aliases).length);
ok('focus exact', ['MiniMax-M4','GLM-4.7','GLM-4 (0520)','GLM-4.7-Flash','Yi Lightning','InternLM2.5 20B Chat','ChatGLM3 6B','MiniMax-M3','Hy3'].every(function (n) { return audit.focus.some(function (f) { return f.name === n && f.found; }); }));
if (fail) process.exit(1);
console.log('OK independent audit', data.lastUpdated, rows, list.length);
