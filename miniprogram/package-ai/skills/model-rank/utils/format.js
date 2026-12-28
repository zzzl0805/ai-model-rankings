'use strict';
// 独立分包工具：禁止 getApp/跨包 require；所有输出统一清洗与免责。
var BANNED_OUT = /最强|第一|唯一|最佳|最便宜|推荐|No\.1|number one|most capable|state-of-the-art|state of the art|\bSOTA\b|\bbest\b|自动监测|下载|安装|免费下载|加微信|联系方式|稳赚|https?:\/\/|www\./i;
function clean(s, n) {
  var x = String(s == null ? '' : s);
  x = x.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  x = x.replace(/ChatGPT/gi, 'OpenAI').replace(/\bGPT[-\s]?(?=[0-9A-Za-z])/gi, 'OpenAI-').replace(/\bGPT\b/gi, 'OpenAI');
  x = x.replace(/gpt|chatgpt/gi, 'OpenAI');
  return x.slice(0, n || 200);
}
function normQuery(s) {
  var x = clean(s, 80).toLowerCase();
  x = x.replace(/chatgpt|\bgpt[-\s]?/g, 'openai').replace(/[\s\-_/·.:：()（）]+/g, '');
  return x;
}
function hasOwn(obj, key) { return Object.prototype.hasOwnProperty.call(obj || {}, key); }
function priceText(p, rate) {
  if (!p || !p.known) return '暂无公开价格';
  if (p.free) return '免费（来源标注）';
  var currency = String(p.currency || '').toUpperCase();
  if (currency === 'CNY' && typeof p.inputCNY === 'number' && typeof p.outputCNY === 'number') {
    return '¥' + p.inputCNY + ' / ¥' + p.outputCNY + ' 每百万 tokens' + (p.source ? '（' + p.source + '）' : '');
  }
  if (typeof p.inputUSD === 'number' && typeof p.outputUSD === 'number') {
    return '$' + p.inputUSD + ' / $' + p.outputUSD + ' 每百万 tokens' + (p.source ? '（' + p.source + '）' : '');
  }
  if (typeof p.inputCNY === 'number' && typeof p.outputCNY === 'number') {
    return '¥' + p.inputCNY + ' / ¥' + p.outputCNY + ' 每百万 tokens' + (p.source ? '（' + p.source + '）' : '');
  }
  return '暂无公开价格';
}
function priceEffective(p, currency, rate) {
  if (!p || !p.known) return null;
  if (p.free) return 0;
  if (currency === 'CNY') {
    if (typeof p.inputCNY === 'number') return p.inputCNY;
    if (typeof p.inputUSD === 'number') return Number((p.inputUSD * (rate || 7)).toFixed(2));
    return null;
  }
  if (typeof p.inputUSD === 'number') return p.inputUSD;
  if (typeof p.inputCNY === 'number' && rate) return Number((p.inputCNY / rate).toFixed(4));
  return null;
}
function priceSortScore(p, rate) {
  if (!p || !p.known) return null;
  if (p.free) return 0;
  if (typeof p.inputUSD === 'number' && typeof p.outputUSD === 'number') return p.inputUSD + p.outputUSD;
  if (typeof p.inputCNY === 'number' && typeof p.outputCNY === 'number') return (p.inputCNY + p.outputCNY) / (rate || 7);
  return null;
}
function shortPriceText(text) {
  var s = String(text == null ? '' : text).trim();
  if (!s) return '暂无公开价格';
  s = s.replace(/\s*每百万\s*tokens.*$/i, '');
  s = s.replace(/\s*[（(][^）)]*[）)]\s*$/, '').trim();
  if (s.indexOf('免费') === 0) return '免费';
  return s || '暂无公开价格';
}
function queryString(parts) {
  return Object.keys(parts || {}).sort().map(function (k) {
    var v = parts[k];
    if (v === undefined || v === null || v === '') return '';
    return encodeURIComponent(k) + '=' + encodeURIComponent(String(v));
  }).filter(Boolean).join('&');
}
function out(content, structured, isError, handoff) {
  var c = clean(content, 3000);
  if (c.indexOf('不构成投资建议') < 0) c += '\n' + safeDisclaimers();
  var res = { isError: isError === true, content: [{ type: 'text', text: c }], structuredContent: structured || {} };
  if (typeof handoff === 'function' || (handoff && typeof handoff === 'object')) res.handoff = handoff;
  return res;
}
function dataLine(meta) {
  return '数据快照截至 ' + (meta.lastUpdated || '未知') + '（价格更新 ' + (meta.priceUpdated || '未知') + '）；非实时，价格以官方为准。';
}
function safeDisclaimers() {
  return '信息整理自公开榜单与官方来源，不构成投资建议；Elo 不可跨类目比较。';
}
module.exports = { BANNED_OUT: BANNED_OUT, clean: clean, normQuery: normQuery, hasOwn: hasOwn, priceText: priceText, priceEffective: priceEffective, priceSortScore: priceSortScore, shortPriceText: shortPriceText, queryString: queryString, out: out, dataLine: dataLine, safeDisclaimers: safeDisclaimers };
