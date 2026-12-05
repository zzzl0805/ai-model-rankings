#!/usr/bin/env node
var pd = require('../miniprogram/utils/price-display.js');
var r = require('../miniprogram/data/rankings.js');
function find(n) {
  for (var c in r.data) for (var d in r.data[c]) { var a = r.data[c][d] || []; for (var i = 0; i < a.length; i++) if (a[i].name === n) return { cat: c, price: a[i].price }; }
  return null;
}
function assert(n, cat, text, status) {
  var h = find(n); if (!h) { console.error('missing', n); process.exit(1); }
  var x = pd.formatPrice(h.price, cat || h.cat);
  console.log(n, JSON.stringify(x));
  if (text && x.text.indexOf(text) < 0) { console.error('text mismatch', n, x.text); process.exit(1); }
  if (status && x.status !== status) { console.error('status mismatch', n, x.status); process.exit(1); }
}
assert('Kimi K3 (Max)', 'text', '¥20.00 / ¥100.00', 'numeric');
assert('GLM-5.3 (Max)', 'text', '¥8.00 / ¥28.00', 'numeric');
assert('GLM-4.7-Flash', 'text', '免费（来源标注）', 'free');
assert('Stable Diffusion 3.5 Large', 'text-to-image', '—', 'invalid');
assert('ERNIE 5.1', 'text', '暂无公开价', 'missing');
assert('Qwen-Image-3.0-Pro', 'text-to-image', '计价见来源', 'numeric');
assert('Gemini 4 Carbon (High)', 'text', '$2.00 / $10.00', 'numeric');
console.log('OK');
