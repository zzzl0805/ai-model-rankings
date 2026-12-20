// utils/priced-models.js — 预算选型：只统计有公开 API 价格的文本模型
var local = require('../data/rankings.js');
var catalog = require('./catalog.js');
var meta = require('./model-meta.js');
var priceDisplay = require('./price-display.js');
var priceView = require('./price-view.js');
var regionUtil = require('./region.js');
var VISUAL_CATS = { 'text-to-image':1, 'image-edit':1, 'text-to-video':1, 'image-to-video':1, 'video-edit':1 };

// v1.16 costValue：只做编程场景 + 国内人民币渠道（见 docs/features/v1.16-cost-value.md §13）
var COST_VALUE_SCENE = { id: 'coding', name: '编程', input: 200, output: 200, rankCat: 'text', rankDim: 'coding' };
var COST_VALUE_BANDS = {
  stat: { id: 'stat', label: '统计同档', delta: null },
  d25: { id: 'd25', label: 'Δ25', delta: 25 },
  d50: { id: 'd50', label: 'Δ50', delta: 50 },
  d100: { id: 'd100', label: 'Δ100', delta: 100 },
};
var SOURCE_KIND_LABELS = { vendor: '厂商官网', cloud: '云平台', aggregator: '代理', unknown: '来源未知' };

function getRankings() {
  try {
    var app = getApp();
    if (app && app.globalData && app.globalData.cloudRankings) return app.globalData.cloudRankings;
  } catch (e) {}
  return local;
}

function fmt(v) {
  v = Number(v) || 0;
  return v > 0 && v < 0.01 ? v.toFixed(3) : v.toFixed(2);
}

function build() {
  var r = getRankings();
  var data = r.data || {};
  var rate = r.exchangeRate || 7.2;
  var catNames = {};
  (r.categories || []).forEach(function (c) { catNames[c.id] = c.name; });

  // 榜单名次索引
  var rankIndex = {};
  Object.keys(data).forEach(function (catId) {
    Object.keys(data[catId] || {}).forEach(function (dimId) {
      var arr = data[catId][dimId] || [];
      arr.forEach(function (m, i) {
        if (!m || !m.name) return;
        var key = catId + '.' + dimId;
        if (!rankIndex[key]) rankIndex[key] = {};
        rankIndex[key][m.name] = { rank: m.rank || (i + 1), total: arr.length };
      });
    });
  });

  var models = [];
  var seen = {};
  Object.keys(data).forEach(function (catId) {
    if (VISUAL_CATS[catId]) return;
    var arr = ((data[catId] || {}).overall) || [];
    arr.forEach(function (m) {
      if (!m || !m.name || seen[m.name]) return;
      var p = m.price || {};
      if (!(p.input > 0 || p.output > 0 || p.inputCNY > 0 || p.outputCNY > 0 || /免费/.test(p.source || ''))) return;
      seen[m.name] = 1;
      var cm = catalog.findModel(m.name);
      models.push({
        name: m.name,
        displayName: meta.normalizeGPTDisplay(cm ? cm.displayName : m.name),
        provider: meta.getProviderDisplay(m.provider, m.name),
        inputPrice: p.input || 0,
        outputPrice: p.output || 0,
        inputCNY: p.inputCNY || 0,
        outputCNY: p.outputCNY || 0,
        currency: p.currency || 'USD',
        elo: m.elo || 0,
        context: cm && cm.contextTokens ? catalog.formatTokens(cm.contextTokens) : (m.context || ''),
        strengths: (cm && cm.strengths) || [],
        catId: catId,
        categoryId: catId,
        providerRaw: m.provider || '',
        source: p.source || '',
        price: p,
      });
    });
  });

  return { models: models, rankIndex: rankIndex, rate: rate, catNames: catNames, updated: r.lastUpdated || '' };
}

function estimateCNY(m, scene, rate) {
  if (m.currency === 'CNY') return (scene.input / 100 * (m.inputCNY || 0) + scene.output / 100 * (m.outputCNY || 0));
  return (scene.input / 100 * m.inputPrice + scene.output / 100 * m.outputPrice) * rate;
}

function rankFor(m, scene, idx) {
  var key = scene.rankCat + '.' + scene.rankDim;
  var hit = (idx[key] || {})[m.name];
  if (hit) return hit;
  var ov = (idx['text.overall'] || {})[m.name];
  return ov || null;
}

function poolCounts() {
  var idx = build();
  return { total: idx.models.length, domestic: idx.models.filter(regionUtil.isDomesticModel).length };
}

function recommend(scene, budget, priority, domesticOnly) {
  var idx = build();
  var basePool = domesticOnly ? idx.models.filter(regionUtil.isDomesticCNY) : idx.models;
  var rows = basePool.map(function (m) {
    var cost = estimateCNY(m, scene, idx.rate);
    var rk = rankFor(m, scene, idx.rankIndex);
    var rank = rk ? rk.rank : 0;
    var total = rk ? rk.total : 0;
    var pct = total ? (1 - (rank - 1) / total) : 0;
    return { m: m, cost: cost, rank: rank, total: total, pct: pct };
  }).filter(function (x) { return x.rank > 0; });

  var within = rows.filter(function (x) { return x.cost <= budget; });
  var overBudget = within.length === 0;
  var pool = overBudget ? rows.slice().sort(function (a, b) { return a.cost - b.cost; }).slice(0, 3) : within;

  if (!overBudget) {
    if (priority === 'value') {
      // 先限制在能力前 50%，再按质量/成本排序
      var capable = pool.filter(function (x) { return x.pct >= 0.5; });
      if (capable.length >= 3) pool = capable;
      pool.sort(function (a, b) {
        var va = a.pct / Math.max(a.cost, 1);
        var vb = b.pct / Math.max(b.cost, 1);
        return vb - va;
      });
    } else {
      pool.sort(function (a, b) { return (b.pct - a.pct) || (a.cost - b.cost); });
    }
  }

  // 厂商去重，避免 3 个同厂版本
  var picked = [];
  var used = {};
  pool.forEach(function (x) {
    var key = String(x.m.provider || '').toLowerCase();
    if (key && used[key] && picked.length < 3) return;
    used[key] = 1;
    picked.push(x);
  });
  if (picked.length < 3) {
    pool.forEach(function (x) {
      if (picked.length >= 3) return;
      if (picked.indexOf(x) < 0) picked.push(x);
    });
  }

  return {
    items: picked.slice(0, 3).map(function (x) {
      var left = Math.round(budget - x.cost);
      return {
        name: x.m.name,
        displayName: x.m.displayName,
        provider: x.m.provider,
        cost: Math.round(x.cost * 100) / 100,
        costText: '¥' + Math.round(x.cost * 100) / 100,
        rank: x.rank,
        total: x.total,
        topPct: Math.round(x.rank / x.total * 1000) / 10,
        context: x.m.context || '—',
        source: x.m.source || '',
        priceText: (function(){var pd=priceDisplay.formatPrice(x.m.price||{currency:x.m.currency,input:x.m.inputPrice,output:x.m.outputPrice,inputCNY:x.m.inputCNY,outputCNY:x.m.outputCNY,source:x.m.source}, x.m.categoryId);return pd.text + (pd.unit||'');})(),
        strengths: (x.m.strengths || []).slice(0, 2),
        reason: overBudget ? ('超出预算 ¥' + Math.abs(left)) : ('预算剩余 ¥' + left),
      };
    }),
    overBudget: overBudget,
    minCost: rows.length ? Math.round(rows.reduce(function (a, b) { return a.cost < b.cost ? a : b; }).cost) : 0,
    updated: idx.updated,
    modelCount: basePool.length,
  };
}


function getTokenPricedModels(rankingsData) {
  var r = rankingsData || getRankings();
  var data = r.data || {};
  var out = [];
  var seen = {};
  Object.keys(data).forEach(function (catId) {
    if (VISUAL_CATS[catId]) return;
    var arr = ((data[catId] || {}).overall) || [];
    arr.forEach(function (m) {
      if (!m || !m.name || seen[m.name]) return;
      var p = m.price || {};
      if (!(p.input > 0 || p.output > 0 || p.inputCNY > 0 || p.outputCNY > 0 || /免费/.test(p.source || ''))) return;
      seen[m.name] = 1;
      out.push({ name: m.name, price: p, categoryId: catId });
    });
  });
  return out;
}

// ---------------------------------------------------------------------------
// v1.16 costValue — 同档最省 / AI 月账单（编程 + 国内人民币渠道）
// 合约：docs/features/v1.16-cost-value.md §13
// 旧 recommend/poolCounts/getTokenPricedModels 行为不变；本函数不复用 rankFor，
// 只从 text.coding 行取 elo/margin/rank，缺行即 null，禁止回落 text.overall。
// ---------------------------------------------------------------------------

function roundCost(v) {
  return Math.round((Number(v) + (Number(v) >= 0 ? 1e-9 : -1e-9)) * 100) / 100;
}

function round1(v) {
  return Math.round((Number(v) + (Number(v) >= 0 ? 1e-9 : -1e-9)) * 10) / 10;
}

function costNumberText(v) {
  var n = roundCost(v);
  return String(n);
}

function compareName(a, b) {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function winRate(anchorElo, candidateElo) {
  return 1 / (1 + Math.pow(10, (Number(anchorElo) - Number(candidateElo)) / 400));
}

function findCatalogModel(catalogArg, name) {
  // budget 页面按 costValue(null, null) 调用；catalog 缺省必须回落到随包 catalog，
  // 否则 familyId 全为空，family fold 在生产路径静默失效。
  catalogArg = catalogArg || catalog;
  if (catalogArg && typeof catalogArg.findModel === 'function') return catalogArg.findModel(name);
  if (catalogArg && catalogArg.models) {
    var aliases = catalogArg.aliases || {};
    var base = String(name || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
    var id = aliases[name] || aliases[base];
    return id ? (catalogArg.models[id] || null) : null;
  }
  return null;
}

function isPaidCNYRow(m) {
  var p = (m && m.price) || {};
  if (!regionUtil.isDomesticCNY(m)) return false;
  return (Number(p.inputCNY) > 0 || Number(p.outputCNY) > 0);
}

function isFreeCNYRow(m) {
  var p = (m && m.price) || {};
  if (!regionUtil.isDomesticCNY(m)) return false;
  if (Number(p.inputCNY) > 0 || Number(p.outputCNY) > 0) return false;
  return /免费/.test(String(p.source || ''));
}

function costValueItem(row, index, total, anchorElo, catalogArg, scene) {
  var p = row.price || {};
  var cm = findCatalogModel(catalogArg, row.name);
  var view = priceView.priceView(p, 'text');
  var sourceKind = view.sourceKind || 'unknown';
  var cost = estimateCNY({
    currency: 'CNY',
    inputCNY: Number(p.inputCNY) || 0,
    outputCNY: Number(p.outputCNY) || 0,
  }, scene, 0);
  var elo = Number(row.elo) || 0;
  var margin = Number(row.margin) || 0;
  var wr = anchorElo === null ? null : winRate(anchorElo, elo);
  return {
    name: row.name,
    displayName: meta.normalizeGPTDisplay((cm && cm.displayName) || row.name),
    provider: row.provider || '',
    familyId: (cm && cm.familyId) || '',
    elo: elo,
    margin: margin,
    cost: roundCost(cost),
    costText: '¥' + costNumberText(cost) + '/月',
    rank: Number(row.rank) || (index + 1),
    total: total,
    priceText: view.text + (view.unit || ''),
    source: p.source || '',
    sourceKind: sourceKind,
    sourceKindLabel: SOURCE_KIND_LABELS[sourceKind] || SOURCE_KIND_LABELS.unknown,
    winRate: wr,
    winRatePct: wr === null ? null : round1(wr * 100),
    winRateText: wr === null ? '' : (Math.round(wr * 1000) / 10).toFixed(1) + '%',
    deltaElo: anchorElo === null ? null : round1(anchorElo - elo),
  };
}

function betterWithinFamily(a, b) {
  if (!b) return true;
  if (a.cost !== b.cost) return a.cost < b.cost;
  if (a.elo !== b.elo) return a.elo > b.elo;
  if (a.margin !== b.margin) return a.margin > b.margin;
  return compareName(a.name, b.name) < 0;
}

function sortForPriority(items, priority) {
  return items.sort(function (a, b) {
    if (priority === 'capability') {
      if (b.elo !== a.elo) return b.elo - a.elo;
      if (b.margin !== a.margin) return b.margin - a.margin;
      if (a.cost !== b.cost) return a.cost - b.cost;
      return compareName(a.name, b.name);
    }
    if (a.cost !== b.cost) return a.cost - b.cost;
    if (b.elo !== a.elo) return b.elo - a.elo;
    if (b.margin !== a.margin) return b.margin - a.margin;
    return compareName(a.name, b.name);
  });
}

/**
 * costValue(rankingsData, catalog, options)
 * - rankingsData/catalog 可注入（check 用 fixture + catalog 模块）；缺省取 live/bundled。
 * - options: { budget, band, priority }；默认 budget=100、band='stat'、priority='value'。
 * - 不读 catalog.price.asOf：asOf = rankingsData.priceUpdated || rankingsData.lastUpdated。
 */
function costValue(rankingsData, catalogArg, options) {
  var r = rankingsData || getRankings();
  var opts = options || {};
  var scene = COST_VALUE_SCENE;
  var budget = Number(opts.budget);
  if (!(budget > 0)) budget = 100;
  var bandId = COST_VALUE_BANDS[opts.band] ? opts.band : 'stat';
  var band = COST_VALUE_BANDS[bandId];
  var priority = opts.priority === 'capability' ? 'capability' : 'value';
  var asOf = r.priceUpdated || r.lastUpdated || '';
  var rows = ((r.data || {}).text || {}).coding || [];
  var total = rows.length;

  var candidates = [];
  var free = null;
  var excluded = { missing: 0, proxy: 0, nonCny: 0 };

  rows.forEach(function (m, i) {
    if (!m || !m.name) return;
    if (isFreeCNYRow(m)) {
      if (!free) free = m;
      return;
    }
    if (isPaidCNYRow(m)) {
      candidates.push(m);
      return;
    }
    var p = m.price || {};
    if (/openrouter/i.test(String(p.source || ''))) {
      excluded.proxy++;
      return;
    }
    var view = priceView.priceView(p, 'text');
    if (view.status !== 'numeric') {
      excluded.missing++;
      return;
    }
    excluded.nonCny++;
  });

  // anchor：当前池最高 Elo，预算不参与；只用于展示/胜率，不参与 family fold。
  var anchorRow = candidates.slice().sort(function (a, b) {
    var ea = Number(a.elo) || 0;
    var eb = Number(b.elo) || 0;
    if (eb !== ea) return eb - ea;
    var ma = Number(a.margin) || 0;
    var mb = Number(b.margin) || 0;
    if (mb !== ma) return mb - ma;
    return compareName(a.name, b.name);
  })[0] || null;

  var anchor = null;
  var anchorElo = null;
  if (anchorRow) {
    anchor = costValueItem(anchorRow, rows.indexOf(anchorRow), total, null, catalogArg, scene);
    anchorElo = anchor.elo;
    anchor.overBudget = anchor.cost > budget;
    anchor.budgetGap = roundCost(anchor.cost - budget);
    delete anchor.winRate;
    delete anchor.winRatePct;
    delete anchor.deltaElo;
  }

  var freeItem = null;
  if (free) {
    var fi = costValueItem(free, rows.indexOf(free), total, anchorElo, catalogArg, scene);
    freeItem = fi;
  }

  var bandItems = [];
  if (anchor) {
    candidates.forEach(function (m) {
      if (m === anchorRow || m.name === anchorRow.name) return;
      var elo = Number(m.elo) || 0;
      var margin = Number(m.margin) || 0;
      var inBand = band.delta === null
        ? (elo + margin >= anchor.elo - anchor.margin)
        : (anchor.elo - elo <= band.delta);
      if (inBand) bandItems.push(costValueItem(m, rows.indexOf(m), total, anchorElo, catalogArg, scene));
    });
  }

  var bandCount = bandItems.length;
  var withinBudget = bandItems.filter(function (x) { return x.cost <= budget; });

  // family fold：同 family 只保留带内（且预算内）成本最低的合格变体；familyId 空用唯一 key。
  var folded = [];
  var famIndex = {};
  withinBudget.forEach(function (x) {
    var key = x.familyId || ('__unique__' + x.name);
    if (!Object.prototype.hasOwnProperty.call(famIndex, key) || betterWithinFamily(x, famIndex[key])) {
      famIndex[key] = x;
    }
  });
  Object.keys(famIndex).forEach(function (k) { folded.push(famIndex[k]); });

  sortForPriority(folded, priority);
  var items = folded.slice(0, 3);

  var minCost = items.length ? Math.min.apply(null, items.map(function (x) { return x.cost; })) : 0;
  minCost = roundCost(minCost);
  items.forEach(function (x) {
    x.isMin = items.length > 0 && x.cost === minCost;
  });
  var minCostText = costNumberText(minCost);
  var shareTitle = items.length
    ? (scene.name + ' ' + scene.input + '+' + scene.output + ' 万 token/月，国内人民币渠道同档 ¥' + minCostText + '/月起（' + asOf + '）')
    : '';

  return {
    scene: scene,
    sceneId: scene.id,
    sceneName: scene.name,
    usage: scene.input + '+' + scene.output,
    usageText: '每月 ' + scene.input + ' 万输入 + ' + scene.output + ' 万输出',
    asOf: asOf,
    budget: budget,
    band: bandId,
    bandLabel: band.label,
    priority: priority,
    anchor: anchor,
    items: items,
    resultCount: items.length,
    freeItem: freeItem,
    minCost: minCost,
    minCostText: minCostText,
    shareTitle: shareTitle,
    bandCount: bandCount,
    universeCount: total,
    excludedCount: excluded.missing + excluded.proxy + excluded.nonCny,
    excluded: excluded,
    updated: asOf,
  };
}

module.exports = {
  poolCounts: poolCounts,
  getTokenPricedModels: getTokenPricedModels,
  recommend: recommend,
  estimateCNY: estimateCNY,
  costValue: costValue,
  COST_VALUE_BANDS: COST_VALUE_BANDS,
  COST_VALUE_SCENE: COST_VALUE_SCENE,
};
