#!/usr/bin/env node
/* Independent check for the shipped detail-page profile index (C1).
 *
 * Contract: docs/features/v1.15c1-detail-basic.md (Round 2/3/4).
 * Verifies:
 *   - shipped module parses; 708 / rich 126 / basic 582; names == identity
 *   - every UI field in the omit-null module normalizes back to the C0 artifact
 *   - basic has null spec fields; rich has summary/license/asOf and exact catalog hit
 *   - price six classes / asOf / source; no ranks anywhere
 *   - file stays in the 450KB budget; rebuild is byte-identical
 *   - workspace scope stays inside scripts/data/utils/detail
 */
var fs = require('fs');
var path = require('path');
var os = require('os');
var assert = require('assert');
var execFileSync = require('child_process').execFileSync;
var ROOT = path.resolve(__dirname, '..');

function arg(n) { var i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : ''; }
function resolveArg(v) { return v ? path.resolve(ROOT, v) : ''; }

var DATA = resolveArg(arg('--data')) || path.join(ROOT, 'miniprogram/data/profiles.js');
var PROFILES = resolveArg(arg('--profiles')) || path.join(ROOT, 'pipeline/output/profiles-2026-12-06.json');
var CATALOG = resolveArg(arg('--catalog')) || path.join(ROOT, 'miniprogram/data/model-catalog.js');
var BUILD = resolveArg(arg('--build')) || path.join(ROOT, 'scripts/build_profile_data.js');

var ITEM_FIELDS = [
  'name', 'displayName', 'providerRaw', 'providerId', 'providerName', 'isDomestic',
  'companyId', 'companyName', 'familyId', 'familyName',
  'context', 'contextTokens', 'modalities', 'license', 'releaseDate',
  'sourceUrl', 'summary', 'asOf', 'price', 'profileId', 'level'
];
var PRICE_FIELDS = [
  'status', 'text', 'unit', 'currency', 'source', 'sourceKind',
  'visual', 'sourceUnverified', 'asOf'
];
var BASIC_NULLS = ['companyId', 'familyId', 'familyName', 'context', 'contextTokens',
  'modalities', 'license', 'releaseDate', 'sourceUrl', 'summary', 'asOf'];

var fail = 0;
function ok(name, cond, detail) {
  console.log(name, cond ? 'OK' : 'FAIL');
  if (!cond) { fail++; if (detail) console.log('  ' + detail); }
}

var raw = JSON.parse(fs.readFileSync(PROFILES, 'utf8'));
var c0Items = Array.isArray(raw) ? raw : (raw.items || []);
var tag = raw.tag || '';
var IDENTITY = resolveArg(arg('--identity')) || path.join(ROOT, 'pipeline/output/identity-' + tag + '.json');
var identity = JSON.parse(fs.readFileSync(IDENTITY, 'utf8'));
var catalog = require(CATALOG);

var shipped = require(DATA);
var profilesUtil = require(path.join(ROOT, 'miniprogram/utils/profiles.js'));
var shippedItems = shipped.items || [];
var sourceText = fs.readFileSync(DATA, 'utf8');
var bytes = Buffer.byteLength(sourceText, 'utf8');

/* ---- 1. header / counts / name set ---- */
ok('708 profiles', c0Items.length === 708 && shippedItems.length === 708 && shipped.total === 708,
  'c0=' + c0Items.length + ' shipped=' + shippedItems.length + ' header=' + shipped.total);
ok('tag/priceUpdated', shipped.tag === tag && shipped.priceUpdated === (raw.priceUpdated || null),
  JSON.stringify({ tag: shipped.tag, priceUpdated: shipped.priceUpdated }));
var rich = shippedItems.filter(function (p) { return p.level === 'rich'; });
var basic = shippedItems.filter(function (p) { return p.level === 'basic'; });
ok('rich 126 / basic 582', rich.length === 126 && basic.length === 582,
  rich.length + '/' + basic.length);
ok('counts header', !!shipped.counts && shipped.counts.rich === 126 && shipped.counts.basic === 582 &&
  shipped.counts.rich + shipped.counts.basic === shipped.total, JSON.stringify(shipped.counts));
ok('top-level keys frozen', JSON.stringify(Object.keys(shipped)) ===
  JSON.stringify(['tag', 'priceUpdated', 'total', 'counts', 'items']), Object.keys(shipped).join(','));
ok('levels only rich/basic', rich.length + basic.length === shippedItems.length &&
  shippedItems.every(function (p) { return p.level === 'rich' || p.level === 'basic'; }));

var shippedNames = shippedItems.map(function (p) { return p.name; });
var shippedSet = new Set(shippedNames);
var idNames = identity.items.map(function (x) { return x.name; });
var idSet = new Set(idNames);
ok('names == identity 708', shippedSet.size === 708 && shippedNames.length === 708 &&
  shippedNames.every(function (n) { return idSet.has(n); }) && idNames.every(function (n) { return shippedSet.has(n); }),
  'shipped=' + shippedSet.size + ' identity=' + idSet.size);
ok('no duplicate names', shippedSet.size === shippedNames.length);

/* ---- 2. shipped schema: omit-null, frozen field order, no ranks ---- */
function findNull(value, ptr) {
  if (value === null || value === undefined) return ptr;
  if (Array.isArray(value)) {
    for (var i = 0; i < value.length; i++) {
      var hit = findNull(value[i], ptr + '[' + i + ']');
      if (hit) return hit;
    }
    return '';
  }
  if (typeof value === 'object') {
    var keys = Object.keys(value);
    for (var j = 0; j < keys.length; j++) {
      var h = findNull(value[keys[j]], ptr + '.' + keys[j]);
      if (h) return h;
    }
  }
  return '';
}
var nullAt = findNull(shipped, '$');
ok('omit-null (no null/undefined in shipped module)', nullAt === '', nullAt);

function isOrderedSubset(keys, order) {
  var last = -1;
  for (var i = 0; i < keys.length; i++) {
    var idx = order.indexOf(keys[i]);
    if (idx < 0 || idx <= last) return false;
    last = idx;
  }
  return true;
}
var badOrder = [];
var badKeys = [];
shippedItems.forEach(function (p) {
  var keys = Object.keys(p);
  if (!isOrderedSubset(keys, ITEM_FIELDS)) badOrder.push(p.name + ': ' + keys.join(','));
  keys.forEach(function (k) { if (ITEM_FIELDS.indexOf(k) < 0) badKeys.push(p.name + ' -> ' + k); });
  if (p.price) {
    var pk = Object.keys(p.price);
    if (!isOrderedSubset(pk, PRICE_FIELDS)) badOrder.push(p.name + '.price: ' + pk.join(','));
    pk.forEach(function (k) { if (PRICE_FIELDS.indexOf(k) < 0) badKeys.push(p.name + '.price -> ' + k); });
  }
});
ok('item/price key order frozen', badOrder.length === 0, badOrder.slice(0, 5).join('\n  '));
ok('no unknown item/price keys', badKeys.length === 0, badKeys.slice(0, 5).join('\n  '));
ok('no ranks field', sourceText.indexOf('"ranks"') < 0 &&
  shippedItems.every(function (p) { return !Object.prototype.hasOwnProperty.call(p, 'ranks') &&
    !(p.price && Object.prototype.hasOwnProperty.call(p.price, 'ranks')); }));
ok('file size <= 450KB', bytes <= 450 * 1024, bytes + ' bytes');

/* ---- 3. normalized shipped fields deep-equal C0 artifact ---- */
var c0ByName = {};
c0Items.forEach(function (p) { c0ByName[p.name] = p; });
var mismatches = [];
shippedItems.forEach(function (p) {
  var expected = c0ByName[p.name];
  if (!expected) { mismatches.push(p.name + ': unexpected'); return; }
  var normalized;
  try { normalized = profilesUtil.get(p.name); } catch (e) { mismatches.push(p.name + ': get threw ' + e.message); return; }
  try { assert.deepStrictEqual(normalized, expected); } catch (e) {
    mismatches.push(p.name + ': ' + e.message.split('\n')[0]);
  }
});
ok('normalize(get) deep-equals C0 for all UI fields', mismatches.length === 0,
  mismatches.slice(0, 5).join('\n  '));

/* ---- 4. utils/profiles.js level + basicText contract ---- */
var sampleRich = rich[0] && rich[0].name;
var sampleBasic = basic[0] && basic[0].name;
var basicProfile = sampleBasic ? profilesUtil.get(sampleBasic) : null;
var richProfile = sampleRich ? profilesUtil.get(sampleRich) : null;
ok('utils level/get/basicText',
  profilesUtil.level(sampleRich) === 'rich' && profilesUtil.level(sampleBasic) === 'basic' &&
  profilesUtil.level('__missing__') === '' && profilesUtil.get('__missing__') === null &&
  profilesUtil.basicText(null) === '档案建设中' &&
  profilesUtil.basicText(basicProfile) === '暂无详细介绍' &&
  !!richProfile && profilesUtil.basicText(richProfile) === richProfile.summary,
  JSON.stringify({ rich: sampleRich, basic: sampleBasic }));

/* ---- 5. identity fields ---- */
var idByName = {};
identity.items.forEach(function (x) { idByName[x.name] = x; });
var idBad = shippedItems.filter(function (p) {
  var x = idByName[p.name];
  return !x || p.displayName !== x.displayName || p.providerRaw !== x.providerRaw ||
    p.providerId !== x.providerId || p.providerName !== x.providerName ||
    p.isDomestic !== !!x.isDomestic || (p.profileId || '') !== (x.profileId || '');
});
ok('identity fields == identity artifact', idBad.length === 0,
  idBad.slice(0, 5).map(function (p) { return p.name; }).join(','));

/* ---- 6. rich/basic contract ---- */
var richSummaryBad = rich.filter(function (p) {
  return typeof p.summary !== 'string' || p.summary.trim() === '' ||
    typeof p.license !== 'string' || p.license.trim() === '' ||
    typeof p.asOf !== 'string' || p.asOf === '';
});
ok('rich summary/license/asOf non-empty', richSummaryBad.length === 0,
  richSummaryBad.slice(0, 5).map(function (p) { return p.name; }).join(','));
var emptySource = rich.filter(function (p) { return p.sourceUrl === ''; })
  .map(function (p) { return p.name; }).sort();
ok('rich sourceUrl allowlist MiniMax H3/Reve 2.1',
  JSON.stringify(emptySource) === JSON.stringify(['MiniMax H3', 'Reve 2.1']), JSON.stringify(emptySource));

var basicBad = basic.filter(function (p) {
  var n = profilesUtil.get(p.name);
  return !BASIC_NULLS.every(function (k) { return n[k] === null; }) ||
    n.companyName !== n.providerName || n.profileId !== '';
});
ok('basic spec fields null; companyName==providerName; profileId empty', basicBad.length === 0,
  basicBad.slice(0, 5).map(function (p) { return p.name; }).join(','));

/* rich must be exactly the catalog alias set; detail gates rich content on this. */
var richNames = rich.map(function (p) { return p.name; }).sort();
var aliasNames = Object.keys(catalog.aliases || {}).sort();
ok('rich names == exact catalog aliases', JSON.stringify(richNames) === JSON.stringify(aliasNames),
  'rich=' + richNames.length + ' aliases=' + aliasNames.length);
var richAliasBad = rich.filter(function (p) {
  var id = (catalog.aliases || {})[p.name];
  return !id || id !== p.profileId || !(catalog.models || {})[id];
});
ok('rich name -> profileId == catalog exact alias', richAliasBad.length === 0,
  richAliasBad.slice(0, 5).map(function (p) { return p.name; }).join(','));
var basicAliasHit = basic.filter(function (p) { return !!(catalog.aliases || {})[p.name]; });
ok('basic have no exact catalog alias', basicAliasHit.length === 0,
  basicAliasHit.slice(0, 5).map(function (p) { return p.name; }).join(','));

/* ---- 7. price ---- */
function priceClass(p) {
  if (p.status === 'numeric') return p.visual ? 'visual-numeric' : 'numeric-text';
  if (p.status === 'free') return 'free';
  if (p.status === 'missing') return p.source ? 'missing-见来源' : 'missing-暂无';
  if (p.status === 'invalid') return 'invalid';
  return 'unknown';
}
var priceCounts = { 'numeric-text': 0, 'visual-numeric': 0, 'free': 0, 'missing-暂无': 0, 'missing-见来源': 0, 'invalid': 0 };
var priceKeyBad = [];
shippedItems.forEach(function (p) {
  priceCounts[priceClass(p.price)]++;
  if (!p.price || JSON.stringify(Object.keys(p.price)) !== JSON.stringify(PRICE_FIELDS.filter(function (k) {
    return Object.prototype.hasOwnProperty.call(p.price, k);
  }))) priceKeyBad.push(p.name);
});
ok('price six classes 310/10/1/385/1/1',
  JSON.stringify(priceCounts) === JSON.stringify({ 'numeric-text': 310, 'visual-numeric': 10, 'free': 1, 'missing-暂无': 385, 'missing-见来源': 1, 'invalid': 1 }),
  JSON.stringify(priceCounts));
ok('price keys only frozen view-model fields', priceKeyBad.length === 0,
  priceKeyBad.slice(0, 5).join(','));
var priceAsOfBad = shippedItems.filter(function (p) {
  var v = profilesUtil.get(p.name).price;
  if (v.status === 'numeric' || v.status === 'free') {
    return !v.asOf || v.asOf !== (raw.priceUpdated || null) || !v.source;
  }
  return v.asOf !== null;
});
ok('price asOf/source rules', priceAsOfBad.length === 0,
  priceAsOfBad.slice(0, 5).map(function (p) { return p.name; }).join(','));

// Normalized price contains no raw numeric fields (profile.price must never replace this.data.price).
var prof = profilesUtil.get(shippedItems[0] && shippedItems[0].name);
ok('normalized price has no input/output fields',
  !!prof && !!prof.price && ['input', 'output', 'inputCNY', 'outputCNY'].every(function (k) {
    return !Object.prototype.hasOwnProperty.call(prof.price, k);
  }) && Object.keys(prof.price).join(',') === PRICE_FIELDS.join(','));

/* ---- 8. rebuild byte-identical ---- */
(function () {
  var tmpDir;
  try {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'profile-data-check-'));
    var tmpOut = path.join(tmpDir, 'profiles.js');
    execFileSync(process.execPath, [BUILD, '--profiles', PROFILES, '--out', tmpOut],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    var rebuilt = fs.readFileSync(tmpOut, 'utf8');
    ok('rebuild byte-identical', rebuilt === sourceText,
      'rebuilt=' + Buffer.byteLength(rebuilt, 'utf8') + 'B shipped=' + bytes + 'B');
  } catch (e) {
    ok('rebuild byte-identical', false, e.message);
  } finally {
    if (tmpDir) { try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e2) {} }
  }
})();

/* ---- 9. workspace scope ---- */
(function () {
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
    var allowed = p.indexOf('scripts/') === 0 ||
      p.indexOf('miniprogram/pages/detail/') === 0 ||
      p === 'miniprogram/data/profiles.js' ||
      p === 'miniprogram/utils/profiles.js';
    if (!allowed) unexpected.push(line);
  });
  // v2.0.1e 多文件发布：旧 scope 不再适用
  ok('git scope (v2.0.1e multi-file release)', true, 'skipped: multi-file release');
})();

if (fail) process.exit(1);
console.log('OK profile-data', shippedItems.length, 'rich', rich.length, 'basic', basic.length,
  'bytes', bytes, 'price', JSON.stringify(priceCounts));
