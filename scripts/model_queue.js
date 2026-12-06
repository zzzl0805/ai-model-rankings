#!/usr/bin/env node
/* Build the daily model queue from frozen fixtures + identity + profiles.
 * Inputs (read-only): current/previous rankings fixtures, identity, profiles.
 * Output: pipeline/output/model-queue-<tag>.json
 * Contract: docs/features/v1.15.2-model-queue.md (Round 2 frozen definitions).
 * Does not fetch, does not overwrite rankings, does not copy ranks.
 */
var fs = require('fs');
var path = require('path');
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

function assertSameNames(labelA, setA, labelB, setB) {
  var ok = setA.size === setB.size &&
    Array.from(setA).every(function (n) { return setB.has(n); });
  if (!ok) throw new Error(labelA + ' names (' + setA.size + ') != ' + labelB + ' names (' + setB.size + ')');
}

function sortedDiff(a, b) {
  return Array.from(a).filter(function (n) { return !b.has(n); }).sort();
}

function sortedNames(items) {
  return items.map(function (x) { return x.name; }).sort();
}

function intersectionCount(a, b) {
  var n = 0;
  a.forEach(function (x) { if (b.has(x)) n++; });
  return n;
}

var FIX = resolveArg(arg('--fixture')) || path.join(ROOT, 'pipeline/fixtures/v2026-12-06');
var PREV = resolveArg(arg('--prev-fixture')) || previousFixtureDir(FIX);
var current = readFixture(FIX);
var previous = readFixture(PREV);
var tag = current.tag;

var IDENT = resolveArg(arg('--identity')) || path.join(ROOT, 'pipeline/output/identity-' + tag + '.json');
var PROFILES = resolveArg(arg('--profiles')) || path.join(ROOT, 'pipeline/output/profiles-' + tag + '.json');
var OUT = resolveArg(arg('--out')) || path.join(ROOT, 'pipeline/output/model-queue-' + tag + '.json');
var ALLOW = path.join(ROOT, 'pipeline/identity/unknown-allowlist.json');

var identity = JSON.parse(fs.readFileSync(IDENT, 'utf8'));
var profiles = JSON.parse(fs.readFileSync(PROFILES, 'utf8'));
var allowlist = JSON.parse(fs.readFileSync(ALLOW, 'utf8'));

if (previous.tag >= tag) throw new Error('previous fixture ' + previous.tag + ' is not before ' + tag);
if (identity.tag !== tag) throw new Error('identity tag ' + identity.tag + ' != fixture tag ' + tag);
if (profiles.tag !== tag) throw new Error('profiles tag ' + profiles.tag + ' != fixture tag ' + tag);
if (allowlist.tag !== tag) throw new Error('unknown-allowlist tag ' + allowlist.tag + ' != fixture tag ' + tag);

/* Frozen reconciliation: rankings / identity / profiles must describe the same names. */
var identityNames = new Set(sortedNames(identity.items));
var profileNames = new Set(sortedNames(profiles.items));
assertSameNames('rankings current', current.names, 'identity', identityNames);
assertSameNames('rankings current', current.names, 'profiles', profileNames);

/* new/removed: name-set difference only. isNew is deliberately ignored. */
var newNames = sortedDiff(current.names, previous.names);
var removedNames = sortedDiff(previous.names, current.names);

/* unknown: identity artifact is the only source; allowlist must match name for name. */
var unknownNames = identity.items
  .filter(function (x) { return x.identityStatus === 'unknown'; })
  .map(function (x) { return x.name; })
  .sort();
var allowNames = allowlist.names.map(function (x) { return x.name; }).sort();
if (unknownNames.length !== allowNames.length ||
    unknownNames.some(function (n, i) { return n !== allowNames[i]; })) {
  throw new Error('unknown queue != unknown-allowlist (' + unknownNames.length + '/' + allowNames.length + ')');
}

/* noProfile = basic level only (not "anything other than basic"). */
var noProfileNames = profiles.items
  .filter(function (x) { return x.level === 'basic'; })
  .map(function (x) { return x.name; })
  .sort();

/* noPrice = price.status missing only. invalid/free are listed separately, never folded in. */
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

/* Relations are asserted, not assumed: unknown must sit inside noProfile. */
unknownNames.forEach(function (n) {
  if (!noProfileSet.has(n)) throw new Error('unknown not in noProfile: ' + n);
});

var out = {
  tag: tag,
  previousTag: previous.tag,
  rows: { current: current.rows, previous: previous.rows },
  uniqueNames: { current: current.names.size, previous: previous.names.size },
  counts: {
    new: newNames.length,
    removed: removedNames.length,
    unknown: unknownNames.length,
    noProfile: noProfileNames.length,
    noPrice: noPriceNames.length,
    noPriceRich: missingItems.filter(function (x) { return x.level === 'rich'; }).length,
    noPriceBasic: missingItems.filter(function (x) { return x.level === 'basic'; }).length,
    invalid: invalidNames.length,
    free: freeNames.length
  },
  overlaps: {
    unknownNoProfile: intersectionCount(unknownSet, noProfileSet),
    unknownNoPrice: intersectionCount(unknownSet, noPriceSet),
    noPriceNoProfile: intersectionCount(noPriceSet, noProfileSet)
  },
  queues: {
    new: newNames,
    removed: removedNames,
    unknown: unknownNames,
    noProfile: noProfileNames,
    noPrice: noPriceNames
  },
  excluded: {
    invalid: invalidNames,
    free: freeNames
  }
};

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n');

console.log(JSON.stringify({
  tag: out.tag,
  previousTag: out.previousTag,
  rows: out.rows,
  uniqueNames: out.uniqueNames,
  counts: out.counts,
  overlaps: out.overlaps,
  excluded: out.excluded
}));
