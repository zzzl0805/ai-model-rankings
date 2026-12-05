#!/usr/bin/env node
var priced = require('../miniprogram/utils/priced-models.js');
var r = require('../miniprogram/data/rankings.js');
var list = priced.getTokenPricedModels(r);
var cats = {};
list.forEach(function (x) { cats[x.categoryId] = 1; });
var visual = ['text-to-image', 'image-edit', 'text-to-video', 'image-to-video', 'video-edit'];
var fail = 0;
visual.forEach(function (c) { if (cats[c]) { console.error('visual leaked', c); fail++; } });
['text', 'webdev', 'vision', 'document', 'search', 'agent', 'image-to-webdev'].forEach(function (c) {
  var has = !!cats[c] || ((r.data[c] || {}).overall || []).some(function (m) { var p = m.price || {}; return p.input > 0 || p.output > 0 || p.inputCNY > 0 || p.outputCNY > 0; });
  if (!has) { console.error('missing token cat', c); fail++; }
});
console.log('count', list.length, 'cats', Object.keys(cats).sort().join(','));
if (list.length !== 312) { console.error('count != 312'); fail++; }
if (fail) process.exit(1);
console.log('OK');
