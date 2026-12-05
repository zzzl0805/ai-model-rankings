// utils/price-display.js — 价格展示唯一口径（view-model，不写入数据）
var VISUAL_CATS = {
  'text-to-image': true,
  'image-edit': true,
  'text-to-video': true,
  'image-to-video': true,
  'video-edit': true
};

function isVisual(categoryId) {
  return !!VISUAL_CATS[categoryId];
}

function fmt(v) {
  v = Number(v) || 0;
  return v > 0 && v < 0.01 ? v.toFixed(3) : v.toFixed(2);
}

function invalid(price) {
  var p = price || {};
  return Number(p.input) < 0 || Number(p.output) < 0 ||
    Number(p.inputCNY) < 0 || Number(p.outputCNY) < 0;
}

function nativeValues(price) {
  var p = price || {};
  var cur = p.currency;
  if (cur === 'CNY') return { currency: 'CNY', input: Number(p.inputCNY) || 0, output: Number(p.outputCNY) || 0 };
  if (cur === 'USD') return { currency: 'USD', input: Number(p.input) || 0, output: Number(p.output) || 0 };
  return { currency: '', input: 0, output: 0 };
}

function formatPrice(price, categoryId) {
  var p = price || {};
  if (invalid(p)) return { status: 'invalid', text: '—', unit: '' };

  var nv = nativeValues(p);
  var hasIn = nv.input > 0;
  var hasOut = nv.output > 0;

  if (!hasIn && !hasOut) {
    var source = String(p.source || '');
    if (source.indexOf('免费') >= 0) return { status: 'free', text: '免费（来源标注）', unit: '' };
    if (!source) return { status: 'missing', text: '暂无公开价', unit: '' };
    return { status: 'missing', text: '见来源', unit: '' };
  }

  if (isVisual(categoryId)) return { status: 'numeric', text: '计价见来源', unit: '' };
  if (!nv.currency) return { status: 'missing', text: '见来源', unit: '' };

  var sym = nv.currency === 'CNY' ? '¥' : '$';
  var text = (hasIn ? sym + fmt(nv.input) : '—') + ' / ' + (hasOut ? sym + fmt(nv.output) : '—');
  return { status: 'numeric', text: text, unit: '/M' };
}

module.exports = {
  VISUAL_CATS: VISUAL_CATS,
  isVisual: isVisual,
  formatPrice: formatPrice,
  nativeValues: nativeValues
};
