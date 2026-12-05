#!/usr/bin/env node
var search = require('../miniprogram/utils/search.js');
var r = require('../miniprogram/data/rankings.js');
var idx = [], seen = {};
(r.categories || []).forEach(function (cat) {
  var arr = (r.data[cat.id] && r.data[cat.id].overall) || [];
  arr.forEach(function (m) {
    if (!m || !m.name || seen[m.name]) return;
    seen[m.name] = 1;
    idx.push({ name: m.name, displayName: m.name, baseName: m.name.replace(/\s*\([^)]*\)\s*$/, ''), provider: m.provider || '', categoryName: cat.name || cat.id });
  });
});
function count(q) { return idx.filter(function (m) { return search.matchModel(q, [m.name, m.displayName, m.baseName, m.provider, m.categoryName]); }).length; }
var cases = [
  ['gpt5', 1], ['gpt 5', 1], ['opus5', 1], ['gemini4', 1], ['qwen 3.8', 1],
  ['deepseek v4', 1], ['claude4', 1]
];
var fail = 0;
cases.forEach(function (c) { var n = count(c[0]); console.log(c[0], n); if (n < c[1]) fail++; });
[['编程', 'coding'], ['写代码', 'coding'], ['长上下文', 'longcontext']].forEach(function (c) {
  var hits = search.matchScenes(c[0]).map(function (x) { return x.id; });
  console.log(c[0], hits.join(','));
  if (hits.indexOf(c[1]) < 0) fail++;
});
[['qwen99', 0], ['', 0], ['zzzznotamodel', 0]].forEach(function (c) {
  var n = count(c[0]); console.log('negative', JSON.stringify(c[0]), n);
  if (n !== c[1]) fail++;
});
if (fail) { console.error('FAIL', fail); process.exit(1); }
console.log('OK');
