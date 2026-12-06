// utils/list-price.js — 列表价格展示（单一币种视图）
// 纯函数：不写数据、不做运行时汇率换算；numeric 直接用数据集里的 input/output 折算值。
var pv = require('./price-view.js');

function fmt(v) {
  v = Number(v) || 0;
  // 与 price-display 一致：小于 0.01 保留 3 位，避免显示成 0.00
  return v > 0 && v < 0.01 ? v.toFixed(3) : v.toFixed(2);
}

// price: 原始 price 对象；categoryId: 类目；view: 'all' | 'cn'
// 返回 price-view 的 8 个字段；numeric 非视觉时 text/unit 按视图统一币种。
function formatListPrice(price, categoryId, view) {
  var p = price || {};
  var v = pv.priceView(p, categoryId);
  var out = {
    status: v.status,
    text: v.text,
    unit: v.unit,
    currency: v.currency,
    visual: v.visual,
    source: v.source,
    sourceKind: v.sourceKind,
    sourceUnverified: v.sourceUnverified
  };

  // visual/free/missing/invalid 保持 price-view 文案（计价见来源/免费/暂无公开价/—）
  if (v.status !== 'numeric' || v.visual) return out;

  var cn = view === 'cn';
  var vals = cn ? [p.inputCNY, p.outputCNY] : [p.input, p.output];
  var hasIn = Number(vals[0]) > 0;
  var hasOut = Number(vals[1]) > 0;
  // 防御：数值状态但当前视图缺折算值时，不能退回原生币种（会混币），标为见来源
  if (!hasIn && !hasOut) {
    out.status = 'missing';
    out.text = out.source ? '见来源' : '暂无公开价';
    out.unit = '';
    return out;
  }

  var sym = cn ? '¥' : '$';
  var target = cn ? 'CNY' : 'USD';
  var pre = p.currency === target ? '' : '≈';
  out.text = (hasIn ? pre + sym + fmt(vals[0]) : '—') + ' / ' + (hasOut ? pre + sym + fmt(vals[1]) : '—');
  out.unit = '/M';
  return out;
}

module.exports = {
  formatListPrice: formatListPrice
};
