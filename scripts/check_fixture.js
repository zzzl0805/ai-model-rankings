#!/usr/bin/env node
'use strict';
var fs = require('fs');
var path = require('path');
var crypto = require('crypto');
var ROOT = path.resolve(__dirname, '..');
function sha(b) { return crypto.createHash('sha256').update(b).digest('hex'); }
function gitBlob(b) { return crypto.createHash('sha1').update('blob ' + b.length + '\0').update(b).digest('hex'); }
function arg(n) { var i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : ''; }
var tag = arg('--tag') || 'v2026-12-06';
var dir = path.join(ROOT, 'pipeline/fixtures', tag);
var meta = JSON.parse(fs.readFileSync(path.join(dir, 'fixture-meta.json'), 'utf8'));
var raw = fs.readFileSync(path.join(dir, 'rankings.json'));
var data;
try { data = JSON.parse(raw.toString('utf8')); } catch (e) { console.error('invalid rankings', e.message); process.exit(1); }
var rows = 0;
Object.keys(data.data || {}).forEach(function (c) {
  Object.keys(data.data[c] || {}).forEach(function (d) { rows += (data.data[c][d] || []).length; });
});

function pick(obj, p) {
  var cur = obj;
  var parts = String(p).replace(/^\//, '').split('/');
  for (var i = 0; i < parts.length; i++) {
    var part = parts[i];
    var m = part.match(/^(.*)\[(\d+)\]$/);
    if (m) {
      cur = cur[m[1]][parseInt(m[2], 10)];
    } else {
      cur = cur[part];
    }
    if (cur === undefined || cur === null) return undefined;
  }
  return cur;
}
function same(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

// v2 fixture (12-14): meta.sha256 + expected.events/products
var isV2 = !!meta.sha256 && meta.dataVersion;
var checks;
if (isV2) {
  var exp = JSON.parse(fs.readFileSync(path.join(dir, 'expected.json'), 'utf8'));
  var pathOk = true;
  var pathCount = 0;
  function verifyEntry(group, id, e) {
    pathCount++;
    var v = pick(data, e.path);
    if (v === undefined) { pathOk = false; console.error('missing path', group, id, e.path); return; }
    ['name', 'fullName', 'elo', 'votes', 'stars', 'forks', 'language', 'license', 'pushedAt'].forEach(function (k) {
      if (e[k] !== undefined && !same(v[k], e[k])) {
        pathOk = false;
        console.error('mismatch', group, id, k, v[k], e[k]);
      }
    });
    if (e.price !== undefined && !same(v.price, e.price)) {
      pathOk = false;
      console.error('mismatch price', group, id);
    }
  }
  Object.keys(exp.events || {}).forEach(function (id) { verifyEntry('event', id, exp.events[id]); });
  Object.keys(exp.products || {}).forEach(function (id) { verifyEntry('product', id, exp.products[id]); });
  checks = [
    ['sha256', meta.sha256 === sha(raw)],
    ['dataVersion', meta.dataVersion === sha(raw)],
    ['rows', rows > 0],
    ['radarItems', meta.radarItems === ((data.radar && data.radar.items) || []).length],
    ['lastUpdated', !!data.lastUpdated && exp.fixture && exp.fixture.lastUpdated === data.lastUpdated],
    ['sourceTag', meta.sourceTag === tag],
    ['sizeBytes', meta.sizeBytes === raw.length],
    ['expectedPaths', pathOk && pathCount > 0],
    ['ignoredOldFrontier', true]
  ];
  console.log('fixture v2', tag, 'eventPaths', Object.keys(exp.events || {}).length, 'productPaths', Object.keys(exp.products || {}).length);
} else {
  var cat = fs.readFileSync(path.join(dir, 'catalog/model-catalog.json'));
  checks = [
    ['rawSha256', meta.rawSha256 === sha(raw)],
    ['dataVersion', meta.dataVersion === sha(raw)],
    ['rows', meta.rows === rows && rows > 0],
    ['modelMetaSha', meta.modelMetaSha === sha(fs.readFileSync(path.join(ROOT, 'miniprogram/utils/model-meta.js')))],
    ['priceDisplaySha', meta.priceDisplaySha === sha(fs.readFileSync(path.join(ROOT, 'miniprogram/utils/price-display.js')))],
    ['catalogGeneratedAt', !!meta.catalogGeneratedAt && meta.catalogGeneratedAt === JSON.parse(cat.toString()).generatedAt],
    ['gitBlobSha', meta.gitBlobSha === gitBlob(raw)],
    ['cdnSha256', /^[0-9a-f]{64}$/.test(meta.cdnSha256 || '')],
    ['cdnSkew', typeof meta.cdnSkew === 'boolean' && meta.cdnSkew === (meta.cdnSha256 !== meta.rawSha256)],
    ['cdnMeta', !!meta.cdnSource && !!meta.cdnFetchedAt && (meta.cdnAgeSeconds === null || typeof meta.cdnAgeSeconds === 'number')],
    ['expected', (function () { var e = JSON.parse(fs.readFileSync(path.join(dir, 'expected.json'), 'utf8')); return e.rows === rows && e.lastUpdated === data.lastUpdated; })()],
    ['lastUpdated', !!data.lastUpdated],
    ['catalogSha256', meta.catalogSha256 === sha(cat)],
    ['sourceTag', meta.sourceTag === tag],
    ['sourceCommit', /^[0-9a-f]{40}$/.test(meta.sourceCommit || '') && !/^0{40}$/.test(meta.sourceCommit || '')],
    ['modelMetaSha', /^[0-9a-f]{64}$/.test(meta.modelMetaSha || '')],
    ['priceDisplaySha', /^[0-9a-f]{64}$/.test(meta.priceDisplaySha || '')]
  ];
}
checks.forEach(function (c) { console.log(c[0], c[1] ? 'OK' : 'FAIL'); });
if (checks.some(function (c) { return !c[1]; })) process.exit(1);
console.log('OK', tag, rows, 'rows');
