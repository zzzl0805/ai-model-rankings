#!/usr/bin/env node
/* Freeze a data tag into pipeline/fixtures/<tag>. Does not modify rankings schema. */
var fs = require('fs');
var path = require('path');
var crypto = require('crypto');
var https = require('https');
var cp = require('child_process');

var TAG = arg('--tag');
var COMMIT = arg('--commit');
var SOURCE = arg('--source') || 'git';
var FORCE = process.argv.indexOf('--force') >= 0;
if (!TAG) { console.error('usage: node scripts/freeze_fixture.js --tag v2026-12-06 [--commit sha] [--source git|path] [--prev tag] [--force]'); process.exit(1); }
var ROOT = path.resolve(__dirname, '..');
var DIR = path.join(ROOT, 'pipeline/fixtures', TAG);
var META = path.join(DIR, 'fixture-meta.json');

function arg(name) { var i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : ''; }
function sha(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }
function gitBlobSha(buf) { return crypto.createHash('sha1').update('blob ' + buf.length + '\0').update(buf).digest('hex'); }
function run(cmd) { return cp.execSync(cmd, { cwd: ROOT, encoding: 'utf8' }).trim(); }
function httpsGet(url) {
  return new Promise(function (resolve, reject) {
    https.get(url, { headers: { 'User-Agent': 'freeze-fixture/1.0' } }, function (res) {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) return resolve(httpsGet(res.headers.location));
      if (res.statusCode !== 200) return reject(new Error('HTTP ' + res.statusCode));
      var chunks = []; res.on('data', function (c) { chunks.push(c); }); res.on('end', function () { var age = parseInt(res.headers.age, 10); resolve({ body: Buffer.concat(chunks), age: isNaN(age) ? null : age }); });
    }).on('error', reject);
  });
}
function fetch(url) {
  return new Promise(function (resolve, reject) {
    https.get(url, { headers: { 'User-Agent': 'freeze-fixture/1.0' } }, function (res) {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) return resolve(fetch(res.headers.location));
      if (res.statusCode !== 200) return reject(new Error('HTTP ' + res.statusCode + ' ' + url));
      var chunks = []; res.on('data', function (c) { chunks.push(c); }); res.on('end', function () { resolve(Buffer.concat(chunks)); });
    }).on('error', reject);
  });
}
(async function () {
  if (fs.existsSync(META) && !FORCE) { console.error('fixture exists; use --force to overwrite', META); process.exit(1); }
  fs.mkdirSync(DIR, { recursive: true }); fs.mkdirSync(path.join(DIR, 'catalog'), { recursive: true });
  if (!COMMIT && SOURCE === 'git') {
    var ref = run('git ls-remote --tags origin refs/tags/' + TAG).split(/\s+/)[0];
    if (!ref) { console.error('tag not found', TAG); process.exit(1); }
    COMMIT = ref;
  }
  var raw;
  if (SOURCE === 'path') {
    var input = arg('--input'); if (!input) { console.error('--source path requires --input'); process.exit(1); }
    raw = fs.readFileSync(path.resolve(input));
  } else {
    if (!COMMIT) { console.error('no commit'); process.exit(1); }
    raw = (await httpsGet('https://raw.githubusercontent.com/zzzl0805/ai-model-rankings/' + COMMIT + '/rankings.json')).body;
  }
  var data;
  try { data = JSON.parse(raw.toString('utf8')); } catch (e) { console.error('invalid JSON', e.message); process.exit(1); }
  var rows = 0; var uniq = {}; Object.keys(data.data || {}).forEach(function (c) { Object.keys(data.data[c] || {}).forEach(function (d) { (data.data[c][d] || []).forEach(function (m) { rows++; if (m && m.name) uniq[m.name] = 1; }); }); });
  fs.writeFileSync(path.join(DIR, 'rankings.json'), raw);
  var catSrc = path.join(ROOT, 'pipeline/output/model-catalog.json');
  var catBuf = fs.readFileSync(catSrc);
  fs.writeFileSync(path.join(DIR, 'catalog/model-catalog.json'), catBuf);
  var cdnSha = '', cdnAge = null, cdnSkew = false, cdnFetchedAt = '';
  try {
    var cdnUrl = 'https://cdn.jsdelivr.net/gh/zzzl0805/ai-model-rankings@' + TAG + '/rankings.json';
    var cdnRes = await httpsGet(cdnUrl);
    cdnSha = sha(cdnRes.body); cdnAge = cdnRes.age; cdnSkew = cdnSha !== sha(raw); cdnFetchedAt = new Date().toISOString();
  } catch (e) { console.error('cdn unavailable:', e.message); }
  var meta = {
    sourceTag: TAG, sourceCommit: COMMIT, source: SOURCE,
    rawSha256: sha(raw), gitBlobSha: gitBlobSha(raw), cdnSha256: cdnSha, cdnAgeSeconds: cdnAge, cdnSkew: cdnSkew, cdnSource: 'jsdelivr@' + TAG, cdnFetchedAt: cdnFetchedAt, dataVersion: sha(raw),
    lastUpdated: data.lastUpdated || '', fetchedAt: new Date().toISOString(),
    rows: rows, uniqueNames: Object.keys(uniq).length, catalogGeneratedAt: JSON.parse(catBuf.toString()).generatedAt || '',
    catalogSha256: sha(catBuf),
    codeCommit: run('git rev-parse HEAD'),
    modelMetaSha: sha(fs.readFileSync(path.join(ROOT, 'miniprogram/utils/model-meta.js'))),
    priceDisplaySha: sha(fs.readFileSync(path.join(ROOT, 'miniprogram/utils/price-display.js')))
  };
  fs.writeFileSync(META, JSON.stringify(meta, null, 2) + '\n');
  fs.writeFileSync(path.join(DIR, 'expected.json'), JSON.stringify({ rows: rows, uniqueNames: Object.keys(uniq).length, lastUpdated: data.lastUpdated || '' }, null, 2) + '\n');
  console.log(JSON.stringify(meta));
})().catch(function (e) { console.error(e.message); process.exit(1); });
