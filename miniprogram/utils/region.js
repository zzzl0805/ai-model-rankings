// utils/region.js — 全部 / 仅国产（按厂商归属，含 USD/缺价国产）共享逻辑
var meta = require('./model-meta.js');

function normalize(v) {
  return v === 'cn' ? 'cn' : 'all';
}

function load() {
  try {
    return normalize(wx.getStorageSync('regionPref'));
  } catch (e) {
    return 'all';
  }
}

function save(v) {
  try { wx.setStorageSync('regionPref', normalize(v)); } catch (e) {}
}

function isDomesticModel(m) {
  if (!m) return false;
  if (typeof m.isCN === 'boolean') return m.isCN;
  var provider = (m.providerRaw === undefined || m.providerRaw === null) ? (m.provider || '') : m.providerRaw;
  return meta.isDomestic(provider, m.name);
}

function isDomesticCNY(m) {
  if (!m) return false;
  var p = m.price || {};
  var provider = m.providerRaw || m.provider || '';
  if (!meta.isDomestic(provider, m.name)) return false;
  if (p.currency !== 'CNY') return false;
  if (!p.source || /openrouter/i.test(p.source)) return false;
  return (Number(p.inputCNY) > 0 || Number(p.outputCNY) > 0 || /免费/.test(p.source));
}

function filter(list, region) {
  if (normalize(region) !== 'cn') return list || [];
  return (list || []).filter(isDomesticModel);
}

function counts(list) {
  var all = list || [];
  var cn = 0;
  for (var i = 0; i < all.length; i++) if (isDomesticModel(all[i])) cn++;
  return { total: all.length, domestic: cn };
}

module.exports = {
  normalize: normalize,
  load: load,
  save: save,
  isDomesticModel: isDomesticModel,
  isDomesticCNY: isDomesticCNY,
  filter: filter,
  counts: counts
};
