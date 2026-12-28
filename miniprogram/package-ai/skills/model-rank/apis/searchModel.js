'use strict';
var data = require('../data/skill-data.js');
var fmt = require('../utils/format.js');
function handle(args) {
  args = args && typeof args === 'object' ? args : {};
  var q = fmt.hasOwn(args, 'query') && args.query != null ? String(args.query) : '';
  if (!q.trim()) {
    return fmt.out('请提供想查询的模型名称或厂商名称（例如模型系列名或厂商名），我会返回已收录的排名与价格快照。', { error: 'empty_query', models: [] }, false);
  }
  if (q.length > 80) q = q.slice(0, 80);
  var nq = fmt.normQuery(q);
  if (!nq) {
    return fmt.out('查询词过短或无有效字符，请补充模型名称或厂商名称后重试。', { error: 'invalid_query', models: [] }, false);
  }
  var found = {};
  var cats = data.categories || [];
  for (var ci = 0; ci < cats.length; ci++) {
    var cid = cats[ci].id;
    var dims = data.ranking[cid] || {};
    for (var did in dims) {
      if (!fmt.hasOwn(dims, did)) continue;
      var rows = dims[did] || [];
      for (var ri = 0; ri < rows.length; ri++) {
        var r = rows[ri];
        var nn = fmt.normQuery(r.name);
        var pn = fmt.normQuery(r.provider);
        if (nn.indexOf(nq) < 0 && pn.indexOf(nq) < 0 && nq.indexOf(nn) < 0) continue;
        var key = nn + '|' + (r.provider || '');
        var prev = found[key];
        if (!prev || (did === 'overall' && prev.dimension !== 'overall') || (did === prev.dimension && r.rank < prev.rank)) {
          var pt = fmt.priceText(r.price || {}, data.meta.exchangeRate);
          found[key] = { name: r.name, provider: r.provider || '未知', category: cid, categoryName: cats[ci].name, dimension: did, dimensionName: (data.dimensions.filter(function (d) { return d.id === did; })[0] || {}).name || did, rank: r.rank, elo: r.elo, context: r.context || '', price: r.price || {}, priceText: pt, priceShort: fmt.shortPriceText(pt) };
        }
      }
    }
  }
  var items = Object.keys(found).map(function (k) { return found[k]; }).sort(function (a, b) {
    if (a.category !== b.category) return a.category === 'text' ? -1 : 1;
    if (a.dimension !== b.dimension) return a.dimension === 'overall' ? -1 : 1;
    return a.rank - b.rank;
  }).slice(0, 5);
  if (!items.length) {
    var emptyHandoff = function () {
      return {
        query: fmt.queryString({ from: 'agent', kind: 'search', empty: '1' }),
        payload: { kind: 'search', matched: false, empty: true, updatedAt: data.meta.lastUpdated, priceUpdated: data.meta.priceUpdated, rows: [] }
      };
    };
    return fmt.out('在已收录的榜单快照中没有找到匹配的模型或厂商。可以换一个模型名/厂商名，或直接查看各类目排行。', { models: [], updatedAt: data.meta.lastUpdated, priceUpdated: data.meta.priceUpdated }, false, emptyHandoff);
  }
  var lines = ['在已收录快照中找到 ' + items.length + ' 个匹配项（数据快照截至 ' + data.meta.lastUpdated + '）：'];
  items.forEach(function (m) {
    lines.push('- ' + m.name + '（' + m.provider + '）· ' + m.categoryName + '/' + m.dimensionName + ' 第 ' + m.rank + ' 名，Elo ' + m.elo + '，' + m.priceText);
  });
  lines.push('点击下方卡片可查看匹配模型的榜单信息。');
  lines.push(fmt.dataLine(data.meta));
  lines.push(fmt.safeDisclaimers());
  var handoff = function (payloadData) {
    var sc = (payloadData && payloadData.result && payloadData.result.structuredContent) || {};
    var list = Array.isArray(sc.models) ? sc.models : items;
    var rows = list.map(function (m, idx) {
      var pt = m.priceText || '';
      return {
        rank: (m.rank === undefined || m.rank === null) ? (idx + 1) : m.rank,
        name: m.name || '', provider: m.provider || '未知', elo: m.elo,
        context: m.context || '', priceText: pt, priceShort: m.priceShort || fmt.shortPriceText(pt),
        category: m.category || '', categoryName: m.categoryName || '',
        dimension: m.dimension || '', dimensionName: m.dimensionName || ''
      };
    });
    var empty = rows.length === 0;
    return {
      query: fmt.queryString(empty ? { from: 'agent', kind: 'search', empty: '1' } : { from: 'agent', kind: 'search' }),
      payload: {
        kind: 'search', matched: !empty, empty: empty,
        updatedAt: sc.updatedAt || data.meta.lastUpdated, priceUpdated: sc.priceUpdated || data.meta.priceUpdated,
        rows: rows
      }
    };
  };
  return fmt.out(lines.join('\n'), { updatedAt: data.meta.lastUpdated, priceUpdated: data.meta.priceUpdated, models: items }, false, handoff);
}
module.exports = handle;
