'use strict';
var data = require('../data/skill-data.js');
var fmt = require('../utils/format.js');
var CATS = {};
(data.categories || []).forEach(function (c) { CATS[c.id] = c; });
function hasDim(cat, dim) {
  var a = (data.availableDimensions && data.availableDimensions[cat]) || [];
  return a.indexOf(dim) >= 0;
}
function routeTask(task, preference, explicitCat) {
  var t = String(task || '').toLowerCase();
  if (explicitCat && fmt.hasOwn(CATS, explicitCat)) {
    if (hasDim(explicitCat, 'overall')) return { cat: explicitCat, dim: 'overall' };
    return { cat: explicitCat, dim: 'overall', note: '该类目仅有综合维度' };
  }
  if (/coding|code|编程|代码|开发/.test(t) && hasDim('text', 'coding')) return { cat: 'text', dim: 'coding' };
  if (/writing|write|写作|文案/.test(t) && hasDim('text', 'writing')) return { cat: 'text', dim: 'writing' };
  if (/math|数学/.test(t) && hasDim('text', 'math')) return { cat: 'text', dim: 'math' };
  if (/image|画图|生图|图片生成/.test(t)) return { cat: 'text-to-image', dim: 'overall' };
  if (/video|视频/.test(t)) return { cat: 'text-to-video', dim: 'overall' };
  if (/vision|视觉|看图|图像理解/.test(t)) return { cat: 'vision', dim: 'overall' };
  if (/agent|智能体|工具调用/.test(t)) return { cat: 'agent', dim: 'overall' };
  if (/web|前端|网页/.test(t)) return { cat: 'webdev', dim: 'overall' };
  if (preference === 'chinese' || /国产|中文|国内/.test(t)) return { cat: 'text', dim: 'overall' };
  return { cat: 'text', dim: 'overall' };
}
function handle(args) {
  args = args && typeof args === 'object' ? args : {};
  var task = fmt.hasOwn(args, 'task') && args.task != null ? String(args.task).slice(0, 80) : '';
  var pref = fmt.hasOwn(args, 'preference') && args.preference != null ? String(args.preference) : '';
  var explicitCat = fmt.hasOwn(args, 'category') && args.category != null ? String(args.category) : '';
  var taskOut = fmt.clean(task, 80).replace(/https?:\/\/\S+|www\.\S+/gi, '').replace(new RegExp(fmt.BANNED_OUT.source, 'gi'), '').trim();
  if (explicitCat && !fmt.hasOwn(CATS, explicitCat)) {
    return fmt.out('未知类目；支持的类目：' + data.categories.map(function (c) { return c.id + '（' + c.name + '）'; }).join('、') + '。', { error: 'unknown_category', categories: data.categories }, false);
  }
  var budget = null, currency = 'USD';
  if (fmt.hasOwn(args, 'budget') && args.budget != null && args.budget !== '') {
    if (typeof args.budget === 'string') {
      if (/[¥￥元]|cny|rmb/i.test(args.budget)) currency = 'CNY';
      var m = String(args.budget).replace(/[^0-9.]/g, '');
      budget = Number(m);
    } else {
      budget = Number(args.budget);
    }
    if (!isFinite(budget) || budget < 0 || budget > 100000) {
      return fmt.out('预算需要是非负数字（按输入单价，每百万 tokens 计；可在输入中标注 USD 或人民币元）。请调整预算后重试。', { error: 'invalid_budget' }, true);
    }
    if (fmt.hasOwn(args, 'currency') && /cny|rmb|元/i.test(String(args.currency))) currency = 'CNY';
  }
  if (pref && ['cheap', 'chinese', 'global', 'balanced'].indexOf(pref) < 0) pref = '';
  var region = pref === 'chinese' ? 'cn' : (pref === 'global' ? 'global' : 'all');
  var route = routeTask(task, pref, explicitCat);
  if (region === 'all' && /chinese|国产|国内|中文/.test(task.toLowerCase())) region = 'cn';
  var cat = route.cat, dim = route.dim;
  if (!fmt.hasOwn(CATS, cat)) cat = 'text';
  if (!hasDim(cat, dim)) dim = 'overall';
  var reg = data.regionRanking && data.regionRanking[cat] && data.regionRanking[cat][dim];
  var rows = ((reg && Array.isArray(reg[region]) ? reg[region] : ((data.ranking[cat] && data.ranking[cat][dim]) || [])) || []).slice();
  if (budget != null) {
    var kept = [];
    rows.forEach(function (r) {
      var pe = fmt.priceEffective(r.price, currency, data.meta.exchangeRate);
      if (pe != null && pe <= budget) kept.push(r);
    });
    rows = kept;
  }
  var dimName = (data.dimensions.filter(function (d) { return d.id === dim; })[0] || {}).name || dim;
  if (!rows.length) {
    var emptyMeta = {
      matched: false, task: taskOut, category: cat, categoryName: CATS[cat].name, dimension: dim, dimensionName: dimName,
      region: region, budget: budget, currency: currency, updatedAt: data.meta.lastUpdated, priceUpdated: data.meta.priceUpdated,
      candidates: []
    };
    var emptyHandoff = function (payloadData) {
      var sc = (payloadData && payloadData.result && payloadData.result.structuredContent) || {};
      var list = Array.isArray(sc.candidates) ? sc.candidates : [];
      return {
        query: fmt.queryString({ from: 'agent', kind: 'task', empty: '1' }),
        payload: {
          kind: 'task', matched: false, empty: true,
          category: sc.category || cat, categoryName: sc.categoryName || CATS[cat].name,
          dimension: sc.dimension || dim, dimensionName: sc.dimensionName || dimName,
          region: sc.region || region, budget: sc.budget !== undefined ? sc.budget : budget,
          currency: sc.currency || currency, updatedAt: sc.updatedAt || data.meta.lastUpdated,
          priceUpdated: sc.priceUpdated || data.meta.priceUpdated, rows: []
        }
      };
    };
    return fmt.out('在当前已收录快照中，没有同时满足该用途/地区/预算（' + (budget != null ? (currency === 'CNY' ? '¥' : '$') + budget + ' 以内，按每百万 tokens 输入单价' : '无预算限制') + '）且有公开价格的模型。可以放宽预算、去掉地区限制或换一个用途后重试。', emptyMeta, false, emptyHandoff);
  }
  if (pref === 'cheap' || /cheap|便宜|性价比|省钱/.test(task.toLowerCase())) {
    rows.sort(function (a, b) {
      var sa = fmt.priceSortScore(a.price, data.meta.exchangeRate);
      var sb = fmt.priceSortScore(b.price, data.meta.exchangeRate);
      if (sa == null && sb == null) return a.rank - b.rank;
      if (sa == null) return 1;
      if (sb == null) return -1;
      return sa - sb;
    });
  }
  var picked = rows.slice(0, 3).map(function (r) {
    var p = r.price || {};
    var pe = fmt.priceEffective(p, currency, data.meta.exchangeRate);
    var pt = fmt.priceText(p, data.meta.exchangeRate);
    return {
      rank: r.rank, name: r.name, provider: r.provider || '未知', elo: r.elo, context: r.context || '',
      category: cat, categoryName: CATS[cat].name, dimension: dim, dimensionName: dimName,
      price: p, priceText: pt, priceShort: fmt.shortPriceText(pt),
      effectiveInputPrice: pe == null ? null : pe, currency: currency,
      reason: '在「' + CATS[cat].name + '/' + dimName + '」中排名第 ' + r.rank + '，' + pt
    };
  });
  var lines = ['按用途/偏好匹配到 ' + picked.length + ' 个候选（数据快照截至 ' + data.meta.lastUpdated + '，非实时）：'];
  picked.forEach(function (m, i) {
    lines.push((i + 1) + '. ' + m.name + '（' + m.provider + '）· 匹配依据：' + m.reason + '；Elo ' + m.elo);
  });
  lines.push('预算口径：按每百万 tokens 输入单价（' + (budget != null ? currency : '未设置预算') + '）；无公开价格的模型不参与预算匹配。');
  lines.push('点击下方卡片可查看匹配候选。');
  lines.push(fmt.dataLine(data.meta));
  lines.push(fmt.safeDisclaimers());
  var meta = {
    matched: true, task: taskOut, preference: pref || '', category: cat, categoryName: CATS[cat].name,
    dimension: dim, dimensionName: dimName, region: region, budget: budget, currency: currency,
    updatedAt: data.meta.lastUpdated, priceUpdated: data.meta.priceUpdated
  };
  function toRows(list) {
    return (list || []).map(function (r, idx) {
      var pt = r.priceText || '';
      return {
        rank: (r.rank === undefined || r.rank === null) ? (idx + 1) : r.rank,
        name: r.name || '', provider: r.provider || '未知', elo: r.elo,
        context: r.context || '', priceText: pt, priceShort: r.priceShort || fmt.shortPriceText(pt),
        category: r.category || meta.category, categoryName: r.categoryName || meta.categoryName,
        dimension: r.dimension || meta.dimension, dimensionName: r.dimensionName || meta.dimensionName,
        reason: r.reason || ''
      };
    });
  }
  var handoff = function (payloadData) {
    var sc = (payloadData && payloadData.result && payloadData.result.structuredContent) || {};
    var list = Array.isArray(sc.candidates) ? sc.candidates : picked;
    var empty = list.length === 0 || sc.matched === false;
    var outMeta = {
      category: sc.category || meta.category, categoryName: sc.categoryName || meta.categoryName,
      dimension: sc.dimension || meta.dimension, dimensionName: sc.dimensionName || meta.dimensionName,
      region: sc.region || meta.region
    };
    var q = empty
      ? { from: 'agent', kind: 'task', empty: '1' }
      : { from: 'agent', kind: 'task', category: outMeta.category, dim: outMeta.dimension, region: outMeta.region === 'cn' ? 'cn' : 'all' };
    return {
      query: fmt.queryString(q),
      payload: {
        kind: 'task', matched: !empty, empty: empty,
        category: outMeta.category, categoryName: outMeta.categoryName,
        dimension: outMeta.dimension, dimensionName: outMeta.dimensionName,
        region: outMeta.region, budget: sc.budget !== undefined ? sc.budget : budget,
        currency: sc.currency || currency, updatedAt: sc.updatedAt || meta.updatedAt,
        priceUpdated: sc.priceUpdated || meta.priceUpdated, rows: toRows(list)
      }
    };
  };
  return fmt.out(lines.join('\n'), {
    matched: true, task: taskOut, preference: pref || '', category: cat, categoryName: CATS[cat].name,
    dimension: dim, dimensionName: dimName, region: region, budget: budget, currency: currency,
    updatedAt: data.meta.lastUpdated, priceUpdated: data.meta.priceUpdated, candidates: picked
  }, false, handoff);
}
module.exports = handle;
