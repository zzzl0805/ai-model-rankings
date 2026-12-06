#!/usr/bin/env node
var fs = require('fs');
var path = require('path');
var ROOT = path.resolve(__dirname, '..');
function arg(n) { var i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : ''; }
var tag = arg('--tag') || '2026-12-06';
var p = path.join(ROOT, 'pipeline/output/data-audit-' + tag + '.json');
var a = JSON.parse(fs.readFileSync(p, 'utf8'));
var fail = 0;
function ok(name, cond) { console.log(name, cond ? 'OK' : 'FAIL'); if (!cond) fail++; }
ok('identity sum', a.identity.resolved + a.identity.fallback + a.identity.unknown === a.uniqueNames);
ok('noProfile = fallback+unknown', a.noProfile === a.identity.fallback + a.identity.unknown);
ok('profileHits=resolved', a.profileHits === a.identity.resolved);
ok('price name sum', a.priceNameCounts.numeric + a.priceNameCounts.free + a.priceNameCounts.missing + a.priceNameCounts.invalid === a.uniqueNames);
ok('price row sum', a.priceRowCounts.numeric + a.priceRowCounts.free + a.priceRowCounts.missing + a.priceRowCounts.invalid === a.rows);
ok('domestic <= unique', a.domesticAnyRow <= a.uniqueNames && a.domesticProviderBasis <= a.domesticAnyRow);
ok('focus count', a.focus.length >= 8 && a.focus.every(function (f) { return f.found; }));
ok('duplicate known', a.duplicateRows.length === 1 && a.duplicateRows[0].key === 'GPT-5.3-Codex (Codex Harness)|webdev|overall' && a.duplicateRows[0].count === 2);
ok('catalog', a.catalogModels === 83 && a.catalogAliases === 126);
ok('rows/unique', a.rows > 0 && a.uniqueNames > 0);
if (fail) process.exit(1);
console.log('OK audit', tag, a.rows, a.uniqueNames);
