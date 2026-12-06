// utils/price-view.js — 价格展示 view-model（price-display 薄包装，不写入数据）
// 口径：status/text/unit 一律取 price-display.formatPrice，本文件不复制 fmt/nativeValues/invalid。
var pd = require('./price-display.js');

var SOURCE_KIND = {
  'openrouter.ai': 'aggregator',
  '阿里云官网': 'cloud',
  'openai.com': 'vendor',
  '智谱官网': 'vendor',
  '智谱官网(免费)': 'vendor',
  'deepseek.com': 'vendor',
  '小米官网': 'vendor',
  'MiniMax官网': 'vendor',
  '百度官网': 'vendor'
};

function sourceKind(source) {
  return Object.prototype.hasOwnProperty.call(SOURCE_KIND, source) ? SOURCE_KIND[source] : 'unknown';
}

function priceView(price, categoryId) {
  var p = price || {};
  var f = pd.formatPrice(p, categoryId);
  var source = p.source || '';
  var visual = pd.isVisual(categoryId);
  var sourceUnverified = f.status === 'numeric' && !source;
  var text = f.text;
  // visual numeric 的“计价见来源”不再追加后缀，避免“计价见来源（来源未核验）”。
  if (sourceUnverified && !visual) text = text + '（来源未核验）';

  return {
    status: f.status,
    text: text,
    unit: f.unit,
    currency: p.currency || '',
    visual: visual,
    source: source,
    sourceKind: sourceKind(source),
    sourceUnverified: sourceUnverified
  };
}

module.exports = {
  priceView: priceView
};
