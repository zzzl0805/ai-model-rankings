// utils/board-data.js — 榜单落地页共用的数据组装
// 首页是「可切换的多视图」，落地页是「固定视角的静态榜单」：
// 只取一个类目 × 一个维度，输出可直接渲染的行数据。

var localRankings = require('../data/rankings.js');
var identity = require('./identity.js');
var listPrice = require('./list-price.js');

function getRankings() {
  try {
    var app = getApp();
    if (app && app.globalData && app.globalData.cloudRankings) return app.globalData.cloudRankings;
  } catch (e) {}
  return localRankings;
}

// category: 类目 id；dim: 维度 id；region: all | cn；limit: 最多行数
function buildBoard(category, dim, region, limit) {
  var rankings = getRankings();
  var rate = rankings.exchangeRate || 7.2;
  var catData = (rankings.data || {})[category] || {};
  var list = catData[dim] || [];
  if (!list.length && dim !== 'overall') {
    dim = 'overall';
    list = catData.overall || [];
  }

  var view = region === 'cn' ? 'cn' : 'all';
  var rows = list.map(function (m) {
    var v = identity.apply(m);
    var lp = listPrice.formatListPrice(m.price, category, view);
    return {
      rank: m.rank || 0,
      name: m.name,
      displayName: v.displayName,
      provider: v.provider,
      providerId: v.providerId,
      providerRaw: v.providerRaw,
      isCN: v.isCN,
      elo: m.elo ? (Math.round(m.elo * 10) / 10).toFixed(1) : '-',
      votes: m.votes || 0,
      priceText: lp.text,
      priceUnit: lp.unit,
      priceStatus: lp.status,
      priceSource: lp.source,
      priceSourceKind: lp.sourceKind,
      priceProxy: /openrouter/i.test(lp.source || ''),
    };
  });

  if (region === 'cn') {
    rows = rows.filter(function (r) { return r.isCN; });
    // 筛完重排名次，让「国产榜第 1」是页面上看到的第 1
    rows = rows.map(function (r, i) {
      var copy = {};
      for (var k in r) copy[k] = r[k];
      copy.rank = i + 1;
      return copy;
    });
  }

  var total = rows.length;
  if (limit > 0) rows = rows.slice(0, limit);

  return {
    rows: rows,
    total: total,
    updated: rankings.lastUpdated || '',
    dim: dim,
  };
}

module.exports = {
  buildBoard: buildBoard,
};
