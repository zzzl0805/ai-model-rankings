#!/usr/bin/env node
/* Build structured profiles for every ranking name.
 * Inputs: fixture rankings + frozen identity + model catalog.
 * Output: pipeline/output/profiles-<tag>.json
 * Contract: docs/features/v1.15c0-profiles.md (Round 2 fields, Round 3 price asOf).
 * Does not copy ranks; does not invent summary/license/source.
 */
var fs = require('fs');
var path = require('path');
var ROOT = path.resolve(__dirname, '..');
function sanitizeGpt(v) {
  if (typeof v !== 'string') return v;
  return v.replace(/OpenAI\s*GPT-/g, 'OpenAI-').replace(/ChatGPT/g, 'OpenAI').replace(/GPT/g, 'OpenAI').replace(/OpenAI\s+OpenAI/g, 'OpenAI');
}
var pv = require(path.join(ROOT, 'miniprogram/utils/price-view.js'));
var catalogUtil = require(path.join(ROOT, 'miniprogram/utils/catalog.js'));

function arg(n) { var i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : ''; }
function resolveArg(v) { return v ? path.resolve(ROOT, v) : ''; }

var FIX = resolveArg(arg('--fixture')) || path.join(ROOT, 'pipeline/fixtures/v2026-12-06');
var CAT = resolveArg(arg('--catalog')) || path.join(FIX, 'catalog/model-catalog.json');

var data = JSON.parse(fs.readFileSync(path.join(FIX, 'rankings.json'), 'utf8'));
var tag = data.lastUpdated;
var IDENT = resolveArg(arg('--identity')) || path.join(ROOT, 'pipeline/output/identity-' + tag + '.json');
var OUT = resolveArg(arg('--out')) || path.join(ROOT, 'pipeline/output/profiles-' + tag + '.json');

var identity = JSON.parse(fs.readFileSync(IDENT, 'utf8'));
var catalog = JSON.parse(fs.readFileSync(CAT, 'utf8'));
var companies = catalog.companies || {};
var families = catalog.families || {};
var models = catalog.models || {};

/* Representative price row: text/overall first; otherwise the lexicographically
 * first category containing the name, first dimension in fixture order. */
var catIds = Object.keys(data.data).sort();
var repByName = {};
(function () {
  var textOverall = ((data.data.text || {}).overall) || [];
  for (var i = 0; i < textOverall.length; i++) {
    var r = textOverall[i];
    if (!repByName[r.name]) repByName[r.name] = { row: r, cat: 'text' };
  }
  for (var ci = 0; ci < catIds.length; ci++) {
    var c = catIds[ci];
    var dims = Object.keys(data.data[c] || {});
    for (var di = 0; di < dims.length; di++) {
      var list = (data.data[c] || {})[dims[di]] || [];
      for (var ri = 0; ri < list.length; ri++) {
        var row = list[ri];
        if (!repByName[row.name]) repByName[row.name] = { row: row, cat: c };
      }
    }
  }
})();

function buildPrice(rep, model, rich) {
  var view = pv.priceView(rep.row.price, rep.cat);
  var fromFixture = true;
  // Catalog only fills a missing rich price (0 rows for this fixture).
  if (rich && model && model.price && view.status === 'missing') {
    view = pv.priceView(model.price, rep.cat);
    fromFixture = false;
  }
  var priced = view.status === 'numeric' || view.status === 'free';
  var asOf;
  if (fromFixture) {
    asOf = priced ? (data.priceUpdated || null) : null;
  } else {
    asOf = priced ? ((model.price && model.price.asOf) || null) : null;
  }
  return {
    status: view.status,
    text: view.text,
    unit: view.unit,
    currency: view.currency,
    source: view.source,
    sourceKind: view.sourceKind,
    visual: view.visual,
    sourceUnverified: view.sourceUnverified,
    asOf: asOf
  };
}

var items = identity.items.map(function (x) {
  var profileId = x.profileId || '';
  var model = profileId ? (models[profileId] || null) : null;
  if (profileId && !model) throw new Error('catalog profile missing for ' + x.name + ': ' + profileId);
  var rich = !!model;
  var rep = repByName[x.name];
  if (!rep) throw new Error('no fixture row for ' + x.name);

  var item = {
    name: x.name,
    displayName: x.displayName,
    providerRaw: x.providerRaw,
    providerId: x.providerId,
    providerName: x.providerName,
    isDomestic: !!x.isDomestic,
    companyId: null,
    companyName: x.providerName,
    familyId: null,
    familyName: null,
    context: null,
    contextTokens: null,
    modalities: null,
    license: null,
    releaseDate: null,
    sourceUrl: null,
    summary: null,
    asOf: null,
    price: buildPrice(rep, model, rich),
    profileId: profileId,
    level: rich ? 'rich' : 'basic'
  };

  if (rich) {
    var company = model.companyId ? companies[model.companyId] : null;
    if (!company) {
      item.companyId = null;
    } else {
      item.companyId = model.companyId;
      item.companyName = company.nameZh || company.name;
    }
    var family = model.familyId ? families[model.familyId] : null;
    if (family) {
      item.familyId = model.familyId;
      item.familyName = family.nameZh || family.name;
    }
    item.contextTokens = Number(model.contextTokens) || 0;
    item.context = catalogUtil.formatTokens(item.contextTokens) || null;
    item.modalities = model.modalities || null;
    item.license = model.license || null;
    item.releaseDate = model.releaseDate || null;
    item.sourceUrl = (model.sources && model.sources[0]) || model.docsUrl || '';
    item.summary = model.summary || null;
    item.asOf = model.verifiedAt || null;
  }
  return item;
});

var rich = items.filter(function (p) { return p.level === 'rich'; });
var out = {
  tag: tag,
  priceUpdated: data.priceUpdated || null,
  total: items.length,
  counts: { rich: rich.length, basic: items.length - rich.length },
  allowlists: {
    'rich-sourceurl-empty': rich.filter(function (p) { return p.sourceUrl === ''; })
      .map(function (p) { return p.name; }).sort()
  },
  items: items
};

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n');

var priceCounts = { 'numeric-text': 0, 'visual-numeric': 0, 'free': 0, 'missing-暂无': 0, 'missing-见来源': 0, 'invalid': 0 };
items.forEach(function (p) {
  var v = p.price;
  if (v.status === 'numeric') priceCounts[v.visual ? 'visual-numeric' : 'numeric-text']++;
  else if (v.status === 'free') priceCounts.free++;
  else if (v.status === 'missing') priceCounts[v.source ? 'missing-见来源' : 'missing-暂无']++;
  else if (v.status === 'invalid') priceCounts.invalid++;
});
console.log(JSON.stringify({ tag: tag, total: out.total, counts: out.counts, price: priceCounts, richSourceUrlEmpty: out.allowlists['rich-sourceurl-empty'] }));
