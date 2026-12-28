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
          found[key] = { name: r.name, provider: r.provider || '未知', category: cid, categoryName: cats[ci].name, dimension: did, dimensionName: (data.dimensions.filter(function (d) { return d.id === did; })[0] || {}).name || did, rank: r.rank, elo: r.elo, context: r.context || '', price: r.price || {}, priceText: fmt.priceText(r.price || {}, data.meta.exchangeRate) };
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
    return fmt.out('在已收录的榜单快照中没有找到匹配的模型或厂商。可以换一个模型名/厂商名，或直接查看各类目排行。', { models: [], updatedAt: data.meta.lastUpdated }, false);
  }
  var lines = ['在已收录快照中找到 ' + items.length + ' 个匹配项（数据快照截至 ' + data.meta.lastUpdated + '）：'];
  items.forEach(function (m) {
    lines.push('- ' + m.name + '（' + m.provider + '）· ' + m.categoryName + '/' + m.dimensionName + ' 第 ' + m.rank + ' 名，Elo ' + m.elo + '，' + m.priceText);
  });
  lines.push('完整信息可在小程序首页或模型详情页查看。');
  lines.push(fmt.dataLine(data.meta));
  lines.push(fmt.safeDisclaimers());
  return fmt.out(lines.join('\n'), { updatedAt: data.meta.lastUpdated, priceUpdated: data.meta.priceUpdated, models: items }, false);
}
module.exports = handle;
