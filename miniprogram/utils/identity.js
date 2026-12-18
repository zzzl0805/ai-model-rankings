// utils/identity.js — 页面唯一身份 accessor
// 数据源：utils/profiles.js（随包 data/profiles.js）；无 profile 时回退 model-meta。
// displayName / isDomestic 恒取 profile；provider 按 Round 4 最终优先级：
//   1) providerId 覆盖映射（仅已知别名）
//   2) 非 raw 的 profile.providerName（非空 / 非「未知厂商」/ ≠ providerRaw）
//   3) meta.getProviderDisplay(providerRaw || row.provider, name)
//   4) 未知厂商（meta 兜底）
// 不使用 identity JSON 的 recognized 字段。

var profiles = require('./profiles.js');
var meta = require('./model-meta.js');

var PROVIDER_ID_DISPLAY = {
  'thinky': 'Thinking Machines',
  'zeroone-ai': '零一万物',
  'opengvlab': '上海AI实验室',
  'synlan': '讯飞',
  'kwaikat': '快手',
  'openbmb': '面壁智能',
  'pixverse': '爱诗'
};

function lower(v) {
  return String(v === null || v === undefined ? '' : v).trim().toLowerCase();
}

function rowProvider(row) {
  if (!row) return '';
  if (row.providerRaw !== undefined && row.providerRaw !== null) return row.providerRaw;
  if (row.provider !== undefined && row.provider !== null) return row.provider;
  return '';
}

// 一次取 profile / raw / providerId，避免每个字段重复查表
function snapshot(row) {
  row = row || {};
  var p = row.name ? profiles.get(row.name) : null;
  var raw = (p && p.providerRaw) ? p.providerRaw : rowProvider(row);
  var pid = (p && p.providerId) ? p.providerId : (row.providerId ? String(row.providerId) : 'unknown');
  return {
    profile: p,
    name: row.name || '',
    raw: raw || '',
    providerId: pid || 'unknown'
  };
}

function displayNameOf(snap) {
  var p = snap.profile;
  // profile 为权威；异常的空值/残名（- 开头）回退原逻辑，保证不出现 - 开头
  if (p && p.displayName && p.displayName.charAt(0) !== '-') return meta.normalizeGPTDisplay(p.displayName);
  var fallback = meta.getDisplayName(snap.name);
  return meta.normalizeGPTDisplay(!fallback || fallback.charAt(0) === '-' ? snap.name : fallback);
}

function providerOf(snap) {
  var p = snap.profile;
  if (p) {
    var pid = lower(p.providerId);
    var mapped = PROVIDER_ID_DISPLAY[pid];
    if (mapped) return mapped;

    var pn = String(p.providerName || '').trim();
    var pr = String(p.providerRaw || snap.raw || '').trim();
    // providerId 为空/unknown 时不用 profileName；raw 同值也回退 meta
    if (pid && pid !== 'unknown' && pn && pn !== '未知厂商' && lower(pn) !== lower(pr)) return pn;
  }
  return meta.getProviderDisplay(snap.raw, snap.name);
}

function domesticOf(snap) {
  if (snap.profile) return !!snap.profile.isDomestic;
  return meta.isDomestic(snap.raw, snap.name);
}

// 生成页面 view-model：保留原字段，覆盖 identity 字段，不原地修改入参
function apply(row) {
  row = row || {};
  var snap = snapshot(row);
  var copy = {};
  for (var k in row) {
    if (Object.prototype.hasOwnProperty.call(row, k)) copy[k] = row[k];
  }
  copy.displayName = displayNameOf(snap);
  copy.provider = providerOf(snap);
  copy.providerId = snap.providerId;
  copy.providerRaw = snap.raw;
  copy.isCN = domesticOf(snap);
  return copy;
}

function displayName(row) { return displayNameOf(snapshot(row)); }
function provider(row) { return providerOf(snapshot(row)); }
function providerId(row) { return snapshot(row).providerId; }
function rawProvider(row) { return snapshot(row).raw; }
function isDomestic(row) { return domesticOf(snapshot(row)); }

module.exports = {
  displayName: displayName,
  provider: provider,
  providerId: providerId,
  rawProvider: rawProvider,
  isDomestic: isDomestic,
  apply: apply
};
