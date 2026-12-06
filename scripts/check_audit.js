#!/usr/bin/env node
/* Independent audit check: recomputes from frozen fixture, never trusts data-audit.json. */
var fs = require('fs');
var path = require('path');
var ROOT = path.resolve(__dirname, '..');
var meta = require(path.join(ROOT, 'miniprogram/utils/model-meta.js'));
var priceDisplay = require(path.join(ROOT, 'miniprogram/utils/price-display.js'));
function arg(n) { var i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : ''; }
var tagArg = arg('--tag') || 'v2026-12-06';
var tag = tagArg.charAt(0) === 'v' ? tagArg : 'v' + tagArg;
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
var expected = JSON.parse(fs.readFileSync(path.join(dir, 'expected.json'), 'utf8'));
var sourceCounts = {}; Object.keys(names).forEach(function (n) { names[n].rows.forEach(function (r) { if (r.source) sourceCounts[r.source] = (sourceCounts[r.source] || 0) + 1; }); });
var provRecognized = list.filter(function (m) { return meta.getProviderDisplay(m.provider, m.name) !== '未知厂商'; }).length;
var textRows = (data.data.text || {}).overall || [];
var textDom = textRows.filter(function (m) { return meta.isDomestic(m.provider || '', m.name); }).length;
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
ok('expected', expected.rows === rows && expected.uniqueNames === list.length);
ok('providerRecognized', audit.providerRecognized === provRecognized);
ok('sourceCounts', JSON.stringify(audit.sourceCounts) === JSON.stringify(sourceCounts));
ok('text counts', audit.textOverall === textRows.length && audit.textDomestic === textDom);
var prevDir = path.join(ROOT, 'pipeline/fixtures/v2026-12-05');
if (fs.existsSync(prevDir)) {
  var prev = JSON.parse(fs.readFileSync(path.join(prevDir, 'rankings.json'), 'utf8')); var pnames = {}; Object.keys(prev.data || {}).forEach(function (c) { Object.keys(prev.data[c] || {}).forEach(function (d) { (prev.data[c][d] || []).forEach(function (m) { if (m.name) pnames[m.name] = 1; }); }); });
  var newNames = Object.keys(names).filter(function (n) { return !pnames[n]; }).sort(); var removedNames = Object.keys(pnames).filter(function (n) { return !names[n]; }).sort();
  ok('newModels', JSON.stringify(audit.newModels.slice().sort()) === JSON.stringify(newNames));
  ok('removedModels', JSON.stringify(audit.removedModels.slice().sort()) === JSON.stringify(removedNames));
}
var focusNames = ['MiniMax-M4','GLM-4.7','GLM-4 (0520)','GLM-4.7-Flash','Yi Lightning','InternLM2.5 20B Chat','ChatGLM3 6B','MiniMax-M3','Hy3'];
var focusOk = focusNames.every(function (n) { var a = audit.focus.filter(function (f) { return f.name === n; })[0]; var l = list.filter(function (m) { return m.name === n; })[0]; return a && l && a.found && a.identity === (l.profile ? 'resolved' : (meta.getProviderDisplay(l.provider, l.name) !== '未知厂商' ? 'fallback' : 'unknown')) && a.hasProfile === l.profile && a.priceStatus === l.status; });
ok('focus exact', focusOk);
if (fail) process.exit(1);
console.log('OK independent audit', data.lastUpdated, rows, list.length);
