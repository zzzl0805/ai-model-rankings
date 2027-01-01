'use strict';
var rules = require('../../../utils/frontier-rules.js');
var SRC = {
  hf: 'Hugging Face 公开趋势信号',
  hn: 'Hacker News 公开榜',
  github: 'GitHub 公开趋势',
  news: '公开新闻源',
  cn_media: '中文媒体公开信号',
  baidu_hot: '百度热搜公开榜',
  openrouter: 'OpenRouter 公开信号',
  ranking_diff: '排行变化信号'
};
function statusLabel(s) { return s === 'new' ? '新线索' : (s === 'rising' ? '升温' : '观察'); }
var LEAD_SRC = { hf: 'Hugging Face', hn: 'Hacker News', github: 'GitHub', news: 'Google News', cn_media: '量子位', baidu_hot: '百度热搜', openrouter: 'OpenRouter', ranking_diff: '榜单变化' };
var SIG_NAME = {
  'hf:trending_new': '趋势分', 'hf:trendingScore_delta': '趋势分日增',
  'hn:stories_24h': '24h 讨论', 'github:new_repo_stars_24h': '新库 Star',
  'news:news_items_24h': '24h 提及', 'news:items_24h': '24h 提及',
  'cn_media:qbitai_items_24h': '24h 提及', 'baidu_hot:baidu_hot_rank': '热搜名次',
  'openrouter:new_model': '新上架模型', 'ranking_diff:new_model': '新进榜单',
  'ranking_diff:new_top20': '新进前20', 'ranking_diff:rising': '排名上升'
};
var EXPLAIN = {
  'hf:trending_new': 'Hugging Face 公开趋势模型 trendingScore 快照，越高越靠前；不是下载量或名次。',
  'hf:trendingScore_delta': 'Hugging Face 趋势分相较前一日的增量，不是绝对热度。',
  'hn:stories_24h': '过去 24 小时 Hacker News 相关讨论条目数。',
  'github:new_repo_stars_24h': 'GitHub 新仓库过去 24 小时获得的 Star 数。',
  'news:news_items_24h': '过去 24 小时公开新闻提及条数（不含正文）。',
  'news:items_24h': '过去 24 小时公开新闻提及条数（不含正文）。',
  'cn_media:qbitai_items_24h': '过去 24 小时量子位公开条目提及数（不含正文）。',
  'baidu_hot:baidu_hot_rank': '百度热搜公开榜采集时名次，数字越小越靠前。',
  'openrouter:new_model': 'OpenRouter 公开模型列表中新出现的模型标识。',
  'ranking_diff:new_model': '相较上一快照新进入公开排行的模型。',
  'ranking_diff:new_top20': '相较上一快照新进入前 20 的名次（采集时）。',
  'ranking_diff:rising': '相较上一快照的排名上升幅度（位）。'
};
function sigRank(s) {
  if (!s || typeof s !== 'object') return 9;
  if (s.source === 'openrouter' || (s.source === 'ranking_diff' && s.metric === 'new_model')) return 9;
  if (s.metric === 'new_top20' || s.metric === 'rising') return 2;
  return 1;
}
function formatSignals(list) {
  var arr = Array.isArray(list) ? list.slice() : [];
  arr.sort(function (a, b) { return sigRank(a) - sigRank(b); });
  var out = [];
  var seen = {};
  for (var i = 0; i < arr.length && out.length < 3; i++) {
    var s = arr[i];
    if (!s || typeof s !== 'object') continue;
    var src = String(s.source || ''), mk = String(s.metric || '');
    if (!Object.prototype.hasOwnProperty.call(LEAD_SRC, src) || !/^[A-Za-z][A-Za-z0-9_]{1,39}$/.test(mk)) continue;
    var v = s.value;
    if (typeof v !== 'number' || !isFinite(v) || v < 0) continue;
    var id = src + ':' + mk + ':' + String(v);
    if (seen[id]) continue;
    seen[id] = 1;
    var code = src + ':' + mk;
    var label = LEAD_SRC[src] + ' · ' + (Object.prototype.hasOwnProperty.call(SIG_NAME, code) ? SIG_NAME[code] : mk);
    var vt = '';
    if (mk === 'baidu_hot_rank' || mk === 'new_top20') vt = '第 ' + v + ' 位';
    else if (mk === 'rising') vt = '+' + v + ' 位';
    else if (mk === 'new_model') vt = '';
    else if (mk === 'trendingScore_delta') vt = '+' + v;
    else vt = String(v);
    out.push({ id: id, name: label, valueText: vt, explain: Object.prototype.hasOwnProperty.call(EXPLAIN, code) ? EXPLAIN[code] : '公开信号指标。' });
  }
  return out;
}
function decorateLead(it, signals) {
  var ids = it.sourceIds || [];
  var labels = it.sourceLabels || [];
  var sourceList = ids.map(function (id, i) { return { id: id, label: labels[i] || id, note: SRC[id] || '公开信号' }; });
  var obs = rules.leadObserved(it.observedAt);
  var matched = it.matched === true;
  var platformMatched = it.platformMatched === true;
  var score = Math.round(Number(it.score) || 0);
  var sl = statusLabel(it.status);
  var title = rules.leadTitle(it.query, ids);
  var org = rules.leadOrg(it.query, ids);
  var signalList = formatSignals(signals);
  var sigText = '';
  if (signalList.length) {
    sigText = '公开信号显示：' + signalList[0].name + (signalList[0].valueText ? ' ' + signalList[0].valueText : '') + (signalList.length > 1 ? '（共 ' + signalList.length + ' 条）' : '') + '；当前信号分 ' + score + '/100，状态' + sl + '；';
  }
  var tail = matched ? '已匹配官方候选条目，但尚未官方回源确认，不代表官方发布。' : '尚未匹配官方候选条目，仅作观察，等待官方回源确认。';
  return {
    key: it.key,
    query: it.query,
    title: title,
    org: org,
    orgInTitle: !!(org && title.toLowerCase().indexOf(org.toLowerCase()) === 0),
    score: score,
    status: it.status,
    statusLabel: sl,
    sources: labels.join(' · '),
    sourceList: sourceList,
    signalList: signalList,
    observedShort: obs.short,
    observedText: obs.text,
    observedLabel: obs.label,
    matched: matched,
    platformMatched: platformMatched,
    matchLabel: matched ? '匹配官方候选（未核实）' : '待核实',
    platformLabel: platformMatched ? '匹配平台候选（未核实）' : '暂无平台候选匹配',
    reason: sigText ? (sigText + tail) : ('该线索来自公开信号雷达（信号分 ' + score + '/100），当前状态为' + sl + '；' + tail)
  };
}
module.exports = { decorateLead: decorateLead, statusLabel: statusLabel };
