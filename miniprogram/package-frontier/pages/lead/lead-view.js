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
function decorateLead(it) {
  var ids = it.sourceIds || [];
  var labels = it.sourceLabels || [];
  var sourceList = ids.map(function (id, i) { return { id: id, label: labels[i] || id, note: SRC[id] || '公开信号' }; });
  var obs = rules.leadObserved(it.observedAt);
  var matched = it.matched === true;
  var platformMatched = it.platformMatched === true;
  var score = Math.round(Number(it.score) || 0);
  var sl = statusLabel(it.status);
  return {
    key: it.key,
    query: it.query,
    title: rules.leadTitle(it.query, ids),
    org: rules.leadOrg(it.query, ids),
    score: score,
    status: it.status,
    statusLabel: sl,
    sources: labels.join(' · '),
    sourceList: sourceList,
    observedShort: obs.short,
    observedText: obs.text,
    observedLabel: obs.label,
    matched: matched,
    platformMatched: platformMatched,
    matchLabel: matched ? '匹配官方候选（未核实）' : '待核实',
    platformLabel: platformMatched ? '匹配平台候选（未核实）' : '暂无平台候选匹配',
    reason: '该线索来自公开信号雷达（信号分 ' + score + '/100），当前状态为' + sl + '；' + (matched ? '已匹配官方候选条目，但尚未官方回源确认，不代表官方发布。' : '尚未匹配官方候选条目，仅作观察，等待官方回源确认。')
  };
}
module.exports = { decorateLead: decorateLead, statusLabel: statusLabel };
