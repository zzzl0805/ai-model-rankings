#!/usr/bin/env node
/* v1.16 Round 6: costValue / budget contract check.
 *
 * Contract: docs/features/v1.16-cost-value.md §13 (overrides earlier rounds)
 *   - fixture v2026-12-06 explicit; catalog injected
 *   - 708 = 320 numeric / 1 free / 386 missing / 1 invalid
 *   - text.coding 422 = 232 numeric / 189 missing / 1 free
 *   - 国内人民币渠道 45 (44 paid + 1 free); excluded 377 = 189+164+24
 *   - anchor Kimi K3 (Max) 1537.33±7 ¥240; Top3 GLM 7.2 / DeepSeek 20 / Qwen3.7 96
 *   - minCost from final results (7.2), not global candidate min (4.4) or free 0
 *   - asOf = priceUpdated||lastUpdated (2026-12-06), never catalog.price.asOf (2026-11-21)
 *   - win rate 1/(1+10^((anchor-candidate)/400)): GLM 48.5%, free 34.0%
 *   - no text.overall fallback; deterministic; old recommend/poolCounts/getTokenPricedModels unchanged
 */
'use strict';

var fs = require('fs');
var path = require('path');

var ROOT = path.resolve(__dirname, '..');
var FIXTURE = path.join(ROOT, 'pipeline/fixtures/v2026-12-06/rankings.json');
var CATALOG_PATH = path.join(ROOT, 'miniprogram/utils/catalog.js');

var rankings = JSON.parse(fs.readFileSync(FIXTURE, 'utf8'));
var catalog = require(CATALOG_PATH);
var priced = require(path.join(ROOT, 'miniprogram/utils/priced-models.js'));
var priceView = require(path.join(ROOT, 'miniprogram/utils/price-view.js'));
var region = require(path.join(ROOT, 'miniprogram/utils/region.js'));
var scenes = require(path.join(ROOT, 'miniprogram/utils/scenes.js'));

var fail = 0;
function ok(name, cond, detail) {
  console.log(name, cond ? 'OK' : 'FAIL');
  if (!cond) {
    fail++;
    if (detail) console.log('  ' + detail);
  }
}
function eq(name, actual, expected) {
  var pass = JSON.stringify(actual) === JSON.stringify(expected);
  ok(name, pass, 'actual=' + JSON.stringify(actual) + ' expected=' + JSON.stringify(expected));
}
function near(name, actual, expected, eps) {
  var pass = Math.abs(Number(actual) - Number(expected)) <= (eps || 1e-9);
  ok(name, pass, 'actual=' + actual + ' expected=' + expected);
}
function clone(v) { return JSON.parse(JSON.stringify(v)); }

// 1) Global unique pricing classes: 708 = 320 numeric / 1 free / 386 missing / 1 invalid
(function () {
  var seen = {};
  var rows = [];
  Object.keys(rankings.data || {}).forEach(function (cat) {
    Object.keys(rankings.data[cat] || {}).forEach(function (dim) {
      (rankings.data[cat][dim] || []).forEach(function (m) {
        if (!m || !m.name || seen[m.name]) return;
        seen[m.name] = 1;
        rows.push({ m: m, cat: cat });
      });
    });
  });
  var counts = { numeric: 0, free: 0, missing: 0, invalid: 0 };
  rows.forEach(function (x) {
    var v = priceView.priceView(x.m.price || {}, x.cat);
    counts[v.status] = (counts[v.status] || 0) + 1;
  });
  eq('global unique 708', rows.length, 708);
  eq('global classes 320/1/386/1', counts, { numeric: 320, free: 1, missing: 386, invalid: 1 });
})();

// 2) text.coding rows: 422 = 232 numeric / 189 missing / 1 free
var codingRows = (rankings.data.text || {}).coding || [];
(function () {
  var counts = { numeric: 0, free: 0, missing: 0, invalid: 0 };
  codingRows.forEach(function (m) {
    var v = priceView.priceView(m.price || {}, 'text');
    counts[v.status] = (counts[v.status] || 0) + 1;
  });
  eq('text.coding 422 rows', codingRows.length, 422);
  eq('text.coding classes 232/1/189/0', counts, { numeric: 232, free: 1, missing: 189, invalid: 0 });
})();

// 3) 国内人民币渠道: 45 isDomesticCNY (44 paid + 1 free)
(function () {
  var cny = codingRows.filter(region.isDomesticCNY);
  var paid = codingRows.filter(function (m) {
    var p = m.price || {};
    return region.isDomesticCNY(m) && (Number(p.inputCNY) > 0 || Number(p.outputCNY) > 0);
  });
  var free = codingRows.filter(function (m) {
    var p = m.price || {};
    return region.isDomesticCNY(m) && !(Number(p.inputCNY) > 0 || Number(p.outputCNY) > 0) && /免费/.test(String(p.source || ''));
  });
  eq('国内人民币渠道 45', cny.length, 45);
  eq('付费候选 44', paid.length, 44);
  eq('免费 1', free.length, 1);
})();

// 4) costValue defaults: anchor + exact Top3
var res = priced.costValue(rankings, catalog);
(function () {
  eq('asOf = priceUpdated 2026-12-06', res.asOf, '2026-12-06');
  eq('catalog generatedAt is 2026-11-21 (not used)', catalog.catalog.generatedAt, '2026-11-21');
  var noPriceUpdated = clone(rankings);
  delete noPriceUpdated.priceUpdated;
  eq('asOf falls back to lastUpdated', priced.costValue(noPriceUpdated, catalog).asOf, '2026-12-06');

  ok('anchor exists', !!res.anchor);
  if (res.anchor) {
    eq('anchor name', res.anchor.name, 'Kimi K3 (Max)');
    near('anchor elo', res.anchor.elo, 1537.33);
    near('anchor margin', res.anchor.margin, 7);
    near('anchor cost CNY', res.anchor.cost, 240);
    eq('anchor rank', res.anchor.rank, 16);
    eq('anchor total', res.anchor.total, 422);
    eq('anchor overBudget at 100', res.anchor.overBudget, true);
    near('anchor budget gap', res.anchor.budgetGap, 140);
    eq('anchor priceText', res.anchor.priceText, '¥20.00 / ¥100.00/M');
  }

  eq('resultCount 3', res.resultCount, 3);
  eq('Top3 names', res.items.map(function (x) { return x.name; }), [
    'GLM-5.3-Flash',
    'DeepSeek-V4.1-Flash-20260910 (Max)',
    'Qwen3.7-Max-Preview',
  ]);
  eq('Top3 costs', res.items.map(function (x) { return x.cost; }), [7.2, 20, 96]);
  eq('Top3 elo', res.items.map(function (x) { return x.elo; }), [1526.98, 1525, 1524.3]);
  eq('Top3 margin', res.items.map(function (x) { return x.margin; }), [6, 10, 18]);
  eq('Top3 sourceKind', res.items.map(function (x) { return x.sourceKind; }), ['vendor', 'cloud', 'cloud']);
  eq('Top3 sourceKindLabel', res.items.map(function (x) { return x.sourceKindLabel; }), ['厂商官网', '云平台', '云平台']);
  eq('Top3 sources', res.items.map(function (x) { return x.source; }), ['智谱官网', '阿里云官网', '阿里云官网']);
  eq('GLM scene rank', res.items[0].rank, 30);
  eq('Qwen3.8 folded, Qwen3.7 kept', res.items.map(function (x) { return x.name; }).indexOf('Qwen3.8-Max'), -1);
  ok('GLM-5.3 (Max) not in stat band results', res.items.every(function (x) { return x.name !== 'GLM-5.3 (Max)'; }));

  near('minCost final results 7.2', res.minCost, 7.2);
  eq('minCostText', res.minCostText, '7.2');
  // 页面同路径：catalogArg=null 也必须回落到随包 catalog，family fold 不得静默失效
  var pagePath = priced.costValue(rankings, null, { budget: 300, band: 'd25', priority: 'capability' });
  ok('page path catalog fallback folds Kimi family', pagePath.items.every(function (x) { return x.name !== 'Kimi K3.1 Pro (Max)'; }));

  eq('share title', res.shareTitle, '编程 200+200 万 token/月，国内人民币渠道同档 ¥7.2/月起（2026-12-06）');

  // 页面接线：0 结果必须 hideShareMenu；分享 path 必须带 budget 并可恢复
  var budgetSrc = fs.readFileSync(path.join(ROOT, 'miniprogram/pages/budget/budget.js'), 'utf8');
  ok('budget hides share menu on zero', /hideShareMenu/.test(budgetSrc) && /resultCount\s*>\s*0/.test(budgetSrc));
  ok('share path carries budget', /budget=/.test(budgetSrc) && /q\.budget/.test(budgetSrc));

  eq('excludedCount 377', res.excludedCount, 377);
  eq('excluded breakdown', res.excluded, { missing: 189, proxy: 164, nonCny: 24 });
  eq('universe 422', res.universeCount, 422);
  eq('stat band count 5', res.bandCount, 5);
  ok('no ranks artifact', !Object.prototype.hasOwnProperty.call(res, 'ranks'));
})();

// 5) CNY cost reuses inputCNY/outputCNY via estimateCNY
(function () {
  var glm = codingRows.filter(function (m) { return m.name === 'GLM-5.3-Flash'; })[0];
  var expected = priced.estimateCNY({
    currency: 'CNY',
    inputCNY: glm.price.inputCNY,
    outputCNY: glm.price.outputCNY,
  }, res.scene, 0);
  near('GLM cost == estimateCNY(CNY)', res.items[0].cost, expected);
  near('GLM raw cost 7.2', expected, 7.2);
})();

// 6) minCost not global candidate min (4.4) and not free 0
(function () {
  var paid = codingRows.filter(function (m) {
    var p = m.price || {};
    return region.isDomesticCNY(m) && (Number(p.inputCNY) > 0 || Number(p.outputCNY) > 0);
  });
  var scene = { input: 200, output: 200 };
  var min = Math.min.apply(null, paid.map(function (m) {
    return 200 / 100 * m.price.inputCNY + 200 / 100 * m.price.outputCNY;
  }));
  near('global paid candidate min 4.4 (Qwen3.5-Flash)', min, 4.4);
  near('minCost uses final results, not 4.4', res.minCost, 7.2);
  ok('minCost not free 0', res.minCost > 0);
})();

// 7) Win rates: unique formula 1/(1+10^((anchor-candidate)/400))
(function () {
  var glm = res.items[0];
  near('GLM winRate raw', glm.winRate, 1 / (1 + Math.pow(10, (1537.33 - 1526.98) / 400)));
  eq('GLM winRate 48.5%', glm.winRateText, '48.5%');

  ok('free item exists', !!res.freeItem);
  if (res.freeItem) {
    eq('free name', res.freeItem.name, 'GLM-4.7-Flash');
    near('free elo', res.freeItem.elo, 1422.42);
    near('free margin', res.freeItem.margin, 11);
    eq('free rank 204', res.freeItem.rank, 204);
    eq('free total 422', res.freeItem.total, 422);
    near('free deltaElo 114.9', res.freeItem.deltaElo, 114.9);
    eq('free winRate 34.0%', res.freeItem.winRateText, '34.0%');
    ok('free not in paid Top3', res.items.every(function (x) { return x.name !== 'GLM-4.7-Flash'; }));
  }
})();

// 8) No fallback to text.overall: delete text.coding -> empty, not overall
(function () {
  var blank = clone(rankings);
  delete blank.data.text.coding;
  var r = priced.costValue(blank, catalog);
  eq('no coding rows -> anchor null', r.anchor, null);
  eq('no coding rows -> 0 results', r.resultCount, 0);
  eq('no coding rows -> empty items', r.items, []);
  eq('no coding rows -> no share title', r.shareTitle, '');
  ok('text.overall is non-empty (a fallback would have produced rows)',
    ((blank.data.text || {}).overall || []).length > 0);

  var noRank = clone(rankings);
  var codingNames = {};
  codingRows.forEach(function (m) { codingNames[m.name] = 1; });
  var overallOnly = ((noRank.data.text || {}).overall || []).filter(function (m) {
    return m && m.name && !codingNames[m.name];
  });
  ok('overall-only models exist for fallback probe', overallOnly.length > 0);
  var names = r.items.map(function (x) { return x.name; });
  ok('overall-only models do not appear', overallOnly.every(function (m) { return names.indexOf(m.name) < 0; }));
})();

// 9) Determinism + no input mutation
(function () {
  var before = JSON.stringify(rankings);
  var a = JSON.stringify(priced.costValue(rankings, catalog));
  var b = JSON.stringify(priced.costValue(rankings, catalog));
  eq('deterministic output', a === b, true);
  eq('input not mutated', JSON.stringify(rankings) === before, true);
})();

// 10) Budget is a hard filter; anchor/band do not depend on budget
(function () {
  var b50 = priced.costValue(rankings, catalog, { budget: 50, band: 'stat', priority: 'value' });
  var b100 = priced.costValue(rankings, catalog, { budget: 100, band: 'stat', priority: 'value' });
  var b300 = priced.costValue(rankings, catalog, { budget: 300, band: 'stat', priority: 'value' });
  var b1000 = priced.costValue(rankings, catalog, { budget: 1000, band: 'stat', priority: 'value' });
  eq('budget 50 -> 2 results', b50.resultCount, 2);
  eq('budget 100 -> 3 results', b100.resultCount, 3);
  [b50, b100, b300, b1000].forEach(function (r) {
    ok('budget ' + r.budget + ' filters every item', r.items.every(function (x) { return x.cost <= r.budget; }));
    eq('budget ' + r.budget + ' keeps anchor', r.anchor && r.anchor.name, 'Kimi K3 (Max)');
    eq('budget ' + r.budget + ' keeps bandCount', r.bandCount, 5);
  });
})();

// 11) Band chips: stat/d25/d50/d100 change band size, anchor unchanged
(function () {
  var stat = priced.costValue(rankings, catalog, { band: 'stat' });
  var d25 = priced.costValue(rankings, catalog, { band: 'd25' });
  var d50 = priced.costValue(rankings, catalog, { band: 'd50' });
  var d100 = priced.costValue(rankings, catalog, { band: 'd100' });
  eq('stat bandCount 5', stat.bandCount, 5);
  eq('d25 bandCount 9', d25.bandCount, 9);
  eq('d50 bandCount 23', d50.bandCount, 23);
  eq('d100 bandCount 33', d100.bandCount, 33);
  [d25, d50, d100].forEach(function (r) {
    eq('band ' + r.band + ' keeps anchor', r.anchor && r.anchor.name, 'Kimi K3 (Max)');
  });
  ok('larger band can change Top3', d25.items.map(function (x) { return x.name; }).join('|') !== stat.items.map(function (x) { return x.name; }).join('|'));
})();

// 12) Priority: value default (cost asc), capability sorts by Elo
(function () {
  var value = priced.costValue(rankings, catalog, { budget: 1000, priority: 'value' });
  var capability = priced.costValue(rankings, catalog, { budget: 1000, priority: 'capability' });
  eq('value first GLM', value.items[0].name, 'GLM-5.3-Flash');
  eq('capability first Kimi K3.1 Pro', capability.items[0].name, 'Kimi K3.1 Pro (Max)');
  ok('value sorted by cost asc', value.items.every(function (x, i, arr) {
    return i === 0 || arr[i - 1].cost <= x.cost;
  }));
})();

// 13) Mutation fixture: dynamic price + asOf in title
(function () {
  var mut = clone(rankings);
  var glm = (mut.data.text.coding || []).filter(function (m) { return m.name === 'GLM-5.3-Flash'; })[0];
  glm.price.inputCNY = 0.9;
  glm.price.outputCNY = 2.9;
  mut.priceUpdated = '2026-12-07';
  var r = priced.costValue(mut, catalog);
  near('mutated GLM cost 7.6', r.items[0].cost, 7.6);
  near('mutated minCost 7.6', r.minCost, 7.6);
  eq('mutated share title', r.shareTitle, '编程 200+200 万 token/月，国内人民币渠道同档 ¥7.6/月起（2026-12-07）');
  eq('mutated asOf', r.asOf, '2026-12-07');
})();

// 14) Old functions unchanged (regression inside this check)
(function () {
  var pool = priced.poolCounts();
  eq('old poolCounts 313/101', pool, { total: 313, domestic: 101 });
  var list = priced.getTokenPricedModels();
  eq('old getTokenPricedModels 313', list.length, 313);
  var coding = scenes.filter(function (s) { return s.id === 'coding'; })[0];
  var rec = priced.recommend(coding, 100, 'value', false);
  eq('old recommend returns 3', rec.items.length, 3);
  ok('old recommend shape kept', typeof rec.minCost === 'number' && typeof rec.modelCount === 'number' &&
    rec.items.every(function (x) {
      return typeof x.topPct === 'number' && typeof x.rank === 'number' && typeof x.total === 'number';
    }));
})();

if (fail) {
  console.error('FAIL check_cost_value: ' + fail + ' assertion(s)');
  process.exit(1);
}
console.log('OK check_cost_value: 708=320/1/386/1, coding 422=232/189/1, cn 45, excluded 377, anchor Kimi K3 ¥240, Top3 7.2/20/96, free 34.0%');
