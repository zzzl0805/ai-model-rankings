#!/usr/bin/env node
/* Independent model-queue check.
 * Recomputes every queue from fixtures + identity + profiles (never trusts the
 * artifact), verifies the frozen 12-05 -> 12-06 contract, injects +1 new and
 * +1 removed to prove detection, checks byte-identical rebuild and git scope.
 * Usage: node scripts/check_model_queue.js [--fixture path] [--prev-fixture path]
 *        [--identity path] [--profiles path] [--out path]
 * Contract: docs/features/v1.15.2-model-queue.md (Round 2 frozen definitions).
 */
var fs = require('fs');
var path = require('path');
var os = require('os');
var assert = require('assert');
var execFileSync = require('child_process').execFileSync;
var ROOT = path.resolve(__dirname, '..');

function arg(n) { var i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : ''; }
function resolveArg(v) { return v ? path.resolve(ROOT, v) : ''; }

function readFixture(dir) {
  var data = JSON.parse(fs.readFileSync(path.join(dir, 'rankings.json'), 'utf8'));
  var names = new Set();
  var rows = 0;
  Object.keys(data.data).forEach(function (c) {
    Object.keys(data.data[c]).forEach(function (d) {
      (data.data[c][d] || []).forEach(function (r) {
        names.add(r.name);
        rows++;
      });
    });
  });
  return { tag: data.lastUpdated, names: names, rows: rows };
}

function previousFixtureDir(fixDir) {
  var root = path.join(ROOT, 'pipeline/fixtures');
  var cur = path.basename(fixDir);
  var dirs = fs.readdirSync(root, { withFileTypes: true })
    .filter(function (e) { return e.isDirectory() && /^v\d{4}-\d{2}-\d{2}$/.test(e.name); })
    .map(function (e) { return e.name; })
    .sort();
  var i = dirs.indexOf(cur);
  if (i <= 0) throw new Error('no previous fixture before ' + cur + ' (pass --prev-fixture)');
  return path.join(root, dirs[i - 1]);
}

function diffNames(a, b) {
  return Array.from(a).filter(function (n) { return !b.has(n); }).sort();
}
function sortedNames(items) {
  return items.map(function (x) { return x.name; }).sort();
}
function sameSet(a, b) {
  return a.size === b.size && Array.from(a).every(function (n) { return b.has(n); });
}
function intersectionCount(a, b) {
  var n = 0;
  a.forEach(function (x) { if (b.has(x)) n++; });
  return n;
}
function jsonEqual(a, b) {
  try { assert.deepStrictEqual(a, b); return true; } catch (e) { return false; }
}
function brief(v) {
  var s = JSON.stringify(v);
  return s && s.length > 180 ? s.slice(0, 180) + '...' : String(s);
}
function sameKeys(obj, keys) {
  return !!obj && typeof obj === 'object' && !Array.isArray(obj) &&
    JSON.stringify(Object.keys(obj).sort()) === JSON.stringify(keys.slice().sort());
}
function hasKeyDeep(v, key) {
  if (Array.isArray(v)) return v.some(function (x) { return hasKeyDeep(x, key); });
  if (v && typeof v === 'object') {
    return Object.keys(v).some(function (k) { return k === key || hasKeyDeep(v[k], key); });
  }
  return false;
}
function sortedUnique(v) {
  return Array.isArray(v) &&
    JSON.stringify(v) === JSON.stringify(v.slice().sort()) &&
    new Set(v).size === v.length;
}

var FIX = resolveArg(arg('--fixture')) || path.join(ROOT, 'pipeline/fixtures/v2026-12-06');
var PREV = resolveArg(arg('--prev-fixture')) || previousFixtureDir(FIX);
var current = readFixture(FIX);
var previous = readFixture(PREV);
var tag = current.tag;

var IDENT = resolveArg(arg('--identity')) || path.join(ROOT, 'pipeline/output/identity-' + tag + '.json');
var PROFILES = resolveArg(arg('--profiles')) || path.join(ROOT, 'pipeline/output/profiles-' + tag + '.json');
var ARTIFACT = resolveArg(arg('--out')) || path.join(ROOT, 'pipeline/output/model-queue-' + tag + '.json');

var identity = JSON.parse(fs.readFileSync(IDENT, 'utf8'));
var profiles = JSON.parse(fs.readFileSync(PROFILES, 'utf8'));
var allowlist = JSON.parse(fs.readFileSync(path.join(ROOT, 'pipeline/identity/unknown-allowlist.json'), 'utf8'));
var artifact = JSON.parse(fs.readFileSync(ARTIFACT, 'utf8'));

var fail = 0;
function ok(name, cond, detail) {
  console.log(name, cond ? 'OK' : 'FAIL');
  if (!cond) { fail++; if (detail) console.log('  ' + detail); }
}

ok('identity/profiles/allowlist tags match 2026-12-06',
  identity.tag === tag && profiles.tag === tag && allowlist.tag === tag &&
  previous.tag < tag,
  identity.tag + '/' + profiles.tag + '/' + allowlist.tag + '/' + previous.tag + ' tag=' + tag);

/* ---------------- independent recompute ---------------- */
var currentNames = current.names;
var previousNames = previous.names;
var identityNames = new Set(sortedNames(identity.items));
var profileNames = new Set(sortedNames(profiles.items));

var newNames = diffNames(currentNames, previousNames);
var removedNames = diffNames(previousNames, currentNames);

var unknownNames = identity.items
  .filter(function (x) { return x.identityStatus === 'unknown'; })
  .map(function (x) { return x.name; })
  .sort();
var allowNames = allowlist.names.map(function (x) { return x.name; }).sort();

var noProfileNames = profiles.items
  .filter(function (x) { return x.level === 'basic'; })
  .map(function (x) { return x.name; })
  .sort();

var missingItems = profiles.items.filter(function (x) { return x.price && x.price.status === 'missing'; });
var noPriceNames = sortedNames(missingItems);
var invalidNames = profiles.items
  .filter(function (x) { return x.price && x.price.status === 'invalid'; })
  .map(function (x) { return x.name; })
  .sort();
var freeNames = profiles.items
  .filter(function (x) { return x.price && x.price.status === 'free'; })
  .map(function (x) { return x.name; })
  .sort();

var unknownSet = new Set(unknownNames);
var noProfileSet = new Set(noProfileNames);
var noPriceSet = new Set(noPriceNames);

var expectedRows = { current: current.rows, previous: previous.rows };
var expectedUniqueNames = { current: currentNames.size, previous: previousNames.size };
var expectedCounts = {
  new: newNames.length,
  removed: removedNames.length,
  unknown: unknownNames.length,
  noProfile: noProfileNames.length,
  noPrice: noPriceNames.length,
  noPriceRich: missingItems.filter(function (x) { return x.level === 'rich'; }).length,
  noPriceBasic: missingItems.filter(function (x) { return x.level === 'basic'; }).length,
  invalid: invalidNames.length,
  free: freeNames.length
};
var expectedOverlaps = {
  unknownNoProfile: intersectionCount(unknownSet, noProfileSet),
  unknownNoPrice: intersectionCount(unknownSet, noPriceSet),
  noPriceNoProfile: intersectionCount(noPriceSet, noProfileSet)
};
var expectedQueues = {
  new: newNames,
  removed: removedNames,
  unknown: unknownNames,
  noProfile: noProfileNames,
  noPrice: noPriceNames
};
var expectedExcluded = { invalid: invalidNames, free: freeNames };

/* ---------------- artifact validation (also used by tamper tests) ---------------- */
function validationChecks(c) {
  var checks = [];
  function add(name, cond, detail) { checks.push({ name: name, cond: !!cond, detail: detail || '' }); }
  var q = c.queues || {};
  var counts = c.counts || {};
  var overlaps = c.overlaps || {};
  var excluded = c.excluded || {};

  add('schema keys frozen',
    sameKeys(c, ['tag', 'previousTag', 'rows', 'uniqueNames', 'counts', 'overlaps', 'queues', 'excluded']) &&
    sameKeys(c.rows, ['current', 'previous']) &&
    sameKeys(c.uniqueNames, ['current', 'previous']) &&
    sameKeys(counts, ['new', 'removed', 'unknown', 'noProfile', 'noPrice', 'noPriceRich', 'noPriceBasic', 'invalid', 'free']) &&
    sameKeys(overlaps, ['unknownNoProfile', 'unknownNoPrice', 'noPriceNoProfile']) &&
    sameKeys(q, ['new', 'removed', 'unknown', 'noProfile', 'noPrice']) &&
    sameKeys(excluded, ['invalid', 'free']),
    'top=' + brief(Object.keys(c)));

  add('tag/previousTag', c.tag === tag && c.previousTag === previous.tag,
    c.tag + '/' + c.previousTag + ' want ' + tag + '/' + previous.tag);
  add('rows 4282/4282', jsonEqual(c.rows, expectedRows), brief(c.rows));
  add('uniqueNames 708/708', jsonEqual(c.uniqueNames, expectedUniqueNames), brief(c.uniqueNames));
  add('name sets 708 equal (previous/current/identity/profiles)',
    previousNames.size === 708 && currentNames.size === 708 &&
    identityNames.size === 708 && profileNames.size === 708 &&
    sameSet(previousNames, currentNames) && sameSet(currentNames, identityNames) &&
    sameSet(currentNames, profileNames),
    previousNames.size + '/' + currentNames.size + '/' + identityNames.size + '/' + profileNames.size);

  add('new=0 removed=0 (12-05 -> 12-06)',
    newNames.length === 0 && removedNames.length === 0,
    'new=' + newNames.length + ' removed=' + removedNames.length);
  add('queues.new exact', jsonEqual(q.new, expectedQueues.new), brief(q.new));
  add('queues.removed exact', jsonEqual(q.removed, expectedQueues.removed), brief(q.removed));

  add('queues.unknown exact', jsonEqual(q.unknown, expectedQueues.unknown), brief(q.unknown));
  add('unknown = allowlist 49 name-for-name',
    q.unknown && q.unknown.length === 49 && jsonEqual(q.unknown.slice().sort(), allowNames),
    'unknown=' + brief(q.unknown));
  add('queues.noProfile exact', jsonEqual(q.noProfile, expectedQueues.noProfile), brief(q.noProfile));
  add('queues.noPrice exact', jsonEqual(q.noPrice, expectedQueues.noPrice), brief(q.noPrice));
  add('noPrice rich19 / basic367', counts.noPriceRich === 19 && counts.noPriceBasic === 367,
    'rich=' + counts.noPriceRich + ' basic=' + counts.noPriceBasic);

  add('invalid/free listed separately',
    jsonEqual(excluded, expectedExcluded) &&
    counts.invalid === 1 && counts.free === 1 &&
    Array.isArray(q.noPrice) && q.noPrice.indexOf('Stable Diffusion 3.5 Large') < 0 &&
    q.noPrice.indexOf('GLM-4.7-Flash') < 0,
    brief(excluded));

  add('overlaps exact', jsonEqual(c.overlaps, expectedOverlaps), brief(c.overlaps));
  add('unknown subset noProfile',
    Array.isArray(q.unknown) && Array.isArray(q.noProfile) &&
    q.unknown.every(function (n) { return q.noProfile.indexOf(n) >= 0; }),
    'unknown=' + (q.unknown || []).length);
  add('queues overlap, not summable',
    Array.isArray(q.unknown) && Array.isArray(q.noProfile) && Array.isArray(q.noPrice) &&
    q.unknown.length + q.noProfile.length + q.noPrice.length > currentNames.size &&
    overlaps.unknownNoPrice === 46 && overlaps.noPriceNoProfile === 367,
    'sum=' + ((q.unknown || []).length + (q.noProfile || []).length + (q.noPrice || []).length));

  add('counts exact', jsonEqual(c.counts, expectedCounts), brief(c.counts));

  var queueArrays = ['new', 'removed', 'unknown', 'noProfile', 'noPrice'];
  add('queues sorted unique', queueArrays.every(function (k) { return sortedUnique(q[k]); }),
    queueArrays.filter(function (k) { return !sortedUnique(q[k]); }).join(','));

  add('no ranks', !hasKeyDeep(c, 'ranks') && JSON.stringify(c).indexOf('"ranks"') < 0);

  return checks;
}

validationChecks(artifact).forEach(function (chk) {
  ok(chk.name, chk.cond, chk.detail);
});

/* ---------------- tamper tests: shared validator must detect ---------------- */
function failingChecks(mutator) {
  var copy = JSON.parse(JSON.stringify(artifact));
  mutator(copy);
  return validationChecks(copy).filter(function (x) { return !x.cond; }).map(function (x) { return x.name; });
}

(function () {
  var names = failingChecks(function (c) {
    c.queues.new.push('Injected New Model');
    c.counts.new += 1;
    c.queues.removed.push('Injected Removed Model');
    c.counts.removed += 1;
  });
  ok('tamper +1 new detected', names.indexOf('queues.new exact') >= 0, names.join(', '));
  ok('tamper +1 removed detected', names.indexOf('queues.removed exact') >= 0, names.join(', '));

  var priceNames = failingChecks(function (c) {
    c.queues.noPrice.push('Stable Diffusion 3.5 Large');
    c.counts.noPrice += 1;
  });
  ok('tamper invalid folded into noPrice detected', priceNames.indexOf('queues.noPrice exact') >= 0, priceNames.join(', '));
})();

/* ---------------- rebuild is byte-identical ---------------- */
(function () {
  var tmpDir;
  try {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'model-queue-check-'));
    var tmpOut = path.join(tmpDir, 'model-queue.json');
    execFileSync(process.execPath, [
      path.join(ROOT, 'scripts/model_queue.js'),
      '--fixture', FIX,
      '--prev-fixture', PREV,
      '--identity', IDENT,
      '--profiles', PROFILES,
      '--out', tmpOut
    ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    ok('rebuild byte-identical', fs.readFileSync(tmpOut, 'utf8') === fs.readFileSync(ARTIFACT, 'utf8'));
  } catch (e) {
    ok('rebuild byte-identical', false, e.message);
  } finally {
    if (tmpDir) { try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e2) {} }
  }
})();

/* ---------------- workspace scope: whitelist only ---------------- */
(function () {
  var allowed = {};
  allowed['scripts/model_queue.js'] = true;
  allowed['scripts/check_model_queue.js'] = true;
  allowed['docs/features/v1.15.2-model-queue.md'] = true;
  allowed[path.relative(ROOT, ARTIFACT).split(path.sep).join('/')] = true;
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
  ok('git scope (model_queue + queue output + feature doc only)', unexpected.length === 0, unexpected.join('\n  '));
})();

if (fail) process.exit(1);
console.log('OK model-queue', tag, 'vs', previous.tag,
  'new', newNames.length, 'removed', removedNames.length,
  'unknown', unknownNames.length, 'noProfile', noProfileNames.length,
  'noPrice', noPriceNames.length, '(rich', expectedCounts.noPriceRich, '/ basic', expectedCounts.noPriceBasic + ')',
  'overlaps', JSON.stringify(expectedOverlaps),
  'excluded invalid', invalidNames.length, 'free', freeNames.length);
