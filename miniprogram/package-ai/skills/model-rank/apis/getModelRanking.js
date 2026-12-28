'use strict';
var data = require('../data/skill-data.js');
var fmt = require('../utils/format.js');
var CATS = {};
var DIMS = {};
(data.categories || []).forEach(function (c) { CATS[c.id] = c; });
(data.dimensions || []).forEach(function (d) { DIMS[d.id] = d; });
function handle(args) {
  args = args && typeof args === 'object' ? args : {};
  var cat = fmt.hasOwn(args, 'category') && args.category != null ? String(args.category) : 'text';
  var dim = fmt.hasOwn(args, 'dimension') && args.dimension != null ? String(args.dimension) : 'overall';
  var limit = fmt.hasOwn(args, 'limit') && args.limit != null ? Number(args.limit) : 5;
  var region = fmt.hasOwn(args, 'region') && args.region != null ? String(args.region) : 'all';
  if (!fmt.hasOwn(CATS, cat)) {
    return fmt.out('支持的类目：' + data.categories.map(function (c) { return c.id + '（' + c.name + '）'; }).join('、') + '。请选择一个类目后继续。', { error: 'unknown_category', categories: data.categories }, false);
  }
  if (!fmt.hasOwn(DIMS, dim)) {
    return fmt.out('支持的维度：' + data.dimensions.map(function (d) { return d.id + '（' + d.name + '）'; }).join('、') + '。请选择一个维度后继续。', { error: 'unknown_dimension', dimensions: data.dimensions }, false);
  }
  if (region !== 'all' && region !== 'cn' && region !== 'global') region = 'all';
  if (!isFinite(limit)) limit = 5;
  limit = Math.max(1, Math.min(10, Math.floor(limit)));
  var avail = (data.availableDimensions && data.availableDimensions[cat]) || [];
  if (avail.indexOf(dim) < 0) {
    return fmt.out('类目「' + CATS[cat].name + '」暂无「' + DIMS[dim].name + '」维度的已收录数据；可用维度：' + avail.map(function (x) { return x + '（' + DIMS[x].name + '）'; }).join('、') + '。可以换一个可用维度或类目继续。', { error: 'dimension_unavailable', category: cat, dimension: dim, availableDimensions: avail }, false);
  }
  var reg = data.regionRanking && data.regionRanking[cat] && data.regionRanking[cat][dim];
  var rows = reg && Array.isArray(reg[region]) ? reg[region] : (data.ranking[cat] && data.ranking[cat][dim] || []);
  if (!rows.length) {
    return fmt.out('在已收录数据中没有符合「' + (region === 'cn' ? '国产' : '海外') + '」筛选的模型；可以放宽筛选条件后继续。', { category: cat, dimension: dim, region: region, models: [], updatedAt: data.meta.lastUpdated }, false);
  }
  var picked = rows.slice(0, limit).map(function (r, idx) {
    var p = r.price || {};
    var pt = fmt.priceText(p, data.meta.exchangeRate);
    return {
      rank: idx + 1, name: r.name, provider: r.provider || '未知', elo: r.elo, context: r.context || '',
      price: p, priceText: pt, priceShort: fmt.shortPriceText(pt),
      categoryName: CATS[cat].name, dimensionName: DIMS[dim].name
    };
  });
  var scope = region === 'all' ? '总榜' : (region === 'cn' ? '国产模型' : '海外模型');
  var lines = ['「' + CATS[cat].name + ' · ' + DIMS[dim].name + '」' + scope + '前 ' + picked.length + ' 名（数据快照截至 ' + data.meta.lastUpdated + '）：'];
  picked.forEach(function (m) {
    lines.push((m.rank) + '. ' + m.name + '（' + m.provider + '） Elo ' + m.elo + '，' + m.priceText + (m.context ? '，上下文 ' + m.context : ''));
  });
  lines.push('Elo 为相对分数，不可跨类目比较；点击下方卡片可查看对应榜单。');
  lines.push(fmt.dataLine(data.meta));
  lines.push(fmt.safeDisclaimers());
  var meta = {
    category: cat, categoryName: CATS[cat].name, dimension: dim, dimensionName: DIMS[dim].name,
    region: region, scope: scope, updatedAt: data.meta.lastUpdated, priceUpdated: data.meta.priceUpdated
  };
  function toRows(list) {
    return (list || []).map(function (r, idx) {
      var pt = r.priceText || '';
      return {
        rank: (r.rank === undefined || r.rank === null) ? (idx + 1) : r.rank,
        name: r.name || '', provider: r.provider || '未知', elo: r.elo,
        context: r.context || '', priceText: pt, priceShort: r.priceShort || fmt.shortPriceText(pt),
        category: meta.category, categoryName: r.categoryName || meta.categoryName,
        dimension: meta.dimension, dimensionName: r.dimensionName || meta.dimensionName
      };
    });
  }
  var handoff = function (payloadData) {
    var sc = (payloadData && payloadData.result && payloadData.result.structuredContent) || {};
    var list = Array.isArray(sc.models) ? sc.models : picked;
    var outMeta = {
      category: sc.category || meta.category,
      categoryName: sc.categoryName || meta.categoryName,
      dimension: sc.dimension || meta.dimension,
      dimensionName: sc.dimensionName || meta.dimensionName,
      region: sc.region || meta.region,
      scope: sc.scope || meta.scope,
      updatedAt: sc.updatedAt || meta.updatedAt,
      priceUpdated: sc.priceUpdated || meta.priceUpdated
    };
    var rows = toRows(list);
    var empty = rows.length === 0;
    var q = empty
      ? { from: 'agent', kind: 'ranking', empty: '1' }
      : { from: 'agent', kind: 'ranking', category: outMeta.category, dim: outMeta.dimension, region: outMeta.region === 'cn' ? 'cn' : 'all' };
    return {
      query: fmt.queryString(q),
      payload: {
        kind: 'ranking', matched: !empty, empty: empty,
        category: outMeta.category, categoryName: outMeta.categoryName,
        dimension: outMeta.dimension, dimensionName: outMeta.dimensionName,
        region: outMeta.region, scope: outMeta.scope, updatedAt: outMeta.updatedAt,
        priceUpdated: outMeta.priceUpdated, rows: rows
      }
    };
  };
  return fmt.out(lines.join('\n'), {
    category: cat, categoryName: CATS[cat].name, dimension: dim, dimensionName: DIMS[dim].name,
    region: region, scope: scope, updatedAt: data.meta.lastUpdated, priceUpdated: data.meta.priceUpdated,
    models: picked
  }, false, handoff);
}
module.exports = handle;
