#!/usr/bin/env node
var region = require('../miniprogram/utils/region.js');
var priced = require('../miniprogram/utils/priced-models.js');
var r = require('../miniprogram/data/rankings.js');
function fail(msg) { console.error('FAIL', msg); process.exit(1); }
var text = region.counts(r.data.text.overall);
console.log('text.overall', text);
if (text.total !== 421 || text.domestic !== 133) fail('text counts');
var seen = {}, all = [];
Object.keys(r.data).forEach(function (c) { (r.data[c].overall || []).forEach(function (m) { if (!seen[m.name]) { seen[m.name] = 1; all.push(m); } }); });
var g = region.counts(all);
console.log('all unique', g);
if (g.total !== 689 || g.domestic !== 217) fail('all counts');
var pool = priced.poolCounts();
console.log('priced pool', pool);
if (pool.total !== 313 || pool.domestic !== 101) fail('priced counts');
var cn = region.filter(r.data.text.overall, 'cn');
if (cn.some(function (m) { return !region.isDomesticModel(m); })) fail('cn contains overseas');
var names = {};
cn.forEach(function (m) { names[m.name] = 1; });
['Yi Lightning', 'InternLM2.5 20B Chat', 'Kimi K3 (Max)', 'Hy3'].forEach(function (n) { if (!names[n]) fail('missing domestic ' + n); });
console.log('cn models', cn.length, 'known included');
console.log('OK');
