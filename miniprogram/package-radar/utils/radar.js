// package-radar/utils/radar.js — 纯函数，不依赖 wx，可在 Node 单测
'use strict';

function formatStars(n) {
  var v = Number(n) || 0;
  if (v >= 1000) {
    var s = (v / 1000).toFixed(1);
    if (s.slice(-2) === '.0') s = s.slice(0, -2);
    return s + 'k';
  }
  return String(v);
}

function pad(n) {
  return n < 10 ? '0' + n : String(n);
}

function formatDate(iso) {
  if (!iso) return '未知';
  var s = String(iso);
  if (s.length < 10) return s;
  return s.slice(0, 10);
}

function starThresholds(items) {
  var total = (items || []).length;
  var out = [{ value: 0, label: '不限' }];
  [10000, 25000, 50000, 100000].forEach(function (t) {
    var count = 0;
    for (var i = 0; i < items.length; i++) {
      if ((Number(items[i].stars) || 0) >= t) count++;
    }
    if (count > 0 && count < total) {
      out.push({ value: t, label: formatStars(t) + '+' });
    }
  });
  return out;
}

function normalizeQuery(q) {
  return String(q || '').trim().toLowerCase();
}

function matchQuery(item, q) {
  if (!q) return true;
  var hay = [
    item.fullName,
    item.owner,
    item.name,
    item.noteZh,
  ].join(' ').toLowerCase();
  return hay.indexOf(q) >= 0;
}

function filterItems(items, opts) {
  var o = opts || {};
  var cat = o.category || 'all';
  var minStars = Number(o.minStars) || 0;
  var q = normalizeQuery(o.query);
  return (items || []).filter(function (item) {
    if (cat !== 'all' && item.category !== cat) return false;
    if ((Number(item.stars) || 0) < minStars) return false;
    return matchQuery(item, q);
  });
}

function dateValue(iso) {
  if (!iso) return 0;
  var t = Date.parse(iso);
  return isNaN(t) ? 0 : t;
}

function sortItems(items, sortKey) {
  var key = sortKey || 'stars';
  var arr = (items || []).slice();
  arr.sort(function (a, b) {
    if (key === 'created') {
      var dc = dateValue(b.createdAt) - dateValue(a.createdAt);
      if (dc) return dc;
    } else if (key === 'pushed') {
      var dp = dateValue(b.pushedAt) - dateValue(a.pushedAt);
      if (dp) return dp;
    } else {
      var ds = (Number(b.stars) || 0) - (Number(a.stars) || 0);
      if (ds) return ds;
    }
    var an = String(a.fullName || '').toLowerCase();
    var bn = String(b.fullName || '').toLowerCase();
    return an < bn ? -1 : an > bn ? 1 : 0;
  });
  return arr;
}

function apply(items, opts) {
  return sortItems(filterItems(items, opts), opts && opts.sortKey);
}

function categoryName(categories, id) {
  var list = categories || [];
  for (var i = 0; i < list.length; i++) {
    if (list[i].id === id) return list[i].name;
  }
  return id || '';
}

module.exports = {
  formatStars: formatStars,
  formatDate: formatDate,
  starThresholds: starThresholds,
  filterItems: filterItems,
  sortItems: sortItems,
  apply: apply,
  categoryName: categoryName,
};
