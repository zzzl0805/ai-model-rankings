// utils/profiles.js — 随包结构化档案只读索引
// 数据由 scripts/build_profile_data.js 从 C0 profiles 生成（compact omit-null）。
// get(name) 负责把缺失字段归一化回 null；页面不得改写返回对象。
var data = require('../data/profiles.js');
var meta = require('./model-meta.js');

var ITEM_FIELDS = [
  'name', 'displayName', 'providerRaw', 'providerId', 'providerName', 'isDomestic',
  'companyId', 'companyName', 'familyId', 'familyName',
  'context', 'contextTokens', 'modalities', 'license', 'releaseDate',
  'sourceUrl', 'summary', 'asOf', 'price', 'profileId', 'level'
];
var IDENTITY_STRINGS = ['name', 'displayName', 'providerRaw', 'providerId', 'providerName', 'profileId'];
var PRICE_STRINGS = ['status', 'text', 'unit', 'currency', 'source'];

function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

function normalizePrice(price) {
  if (!price || typeof price !== 'object') return null;
  var p = {};
  p.status = has(price, 'status') && price.status !== null ? price.status : '';
  p.text = has(price, 'text') && price.text !== null ? price.text : '';
  p.unit = has(price, 'unit') && price.unit !== null ? price.unit : '';
  p.currency = has(price, 'currency') && price.currency !== null ? price.currency : '';
  p.source = has(price, 'source') && price.source !== null ? price.source : '';
  p.sourceKind = has(price, 'sourceKind') && price.sourceKind !== null ? price.sourceKind : 'unknown';
  p.visual = has(price, 'visual') ? !!price.visual : false;
  p.sourceUnverified = has(price, 'sourceUnverified') ? !!price.sourceUnverified : false;
  p.asOf = has(price, 'asOf') && price.asOf !== null ? price.asOf : null;
  return p;
}

function normalize(raw) {
  if (!raw || typeof raw !== 'object') return null;
  var p = {};
  ITEM_FIELDS.forEach(function (k) {
    p[k] = has(raw, k) ? raw[k] : null;
  });
  IDENTITY_STRINGS.forEach(function (k) {
    if (p[k] === null) p[k] = '';
  });
  if (p.isDomestic === null) p.isDomestic = false;
  if (p.level === null) p.level = '';
  p.price = normalizePrice(raw.price);
  return p;
}

var byName = {};
(data.items || []).forEach(function (item) {
  if (item && item.name) byName[item.name] = item;
});

function get(name) {
  var raw = name ? byName[name] : null;
  return raw ? normalize(raw) : null;
}

function level(name) {
  var raw = name ? byName[name] : null;
  return raw && (raw.level === 'rich' || raw.level === 'basic') ? raw.level : '';
}

// 定位文案：rich 用 catalog summary（仅 rich profile 才会带）；basic 明确“暂无详细介绍”；
// 无 profile（新模型）显示“档案建设中”。不合成模型介绍。
function basicText(profile) {
  if (!profile) return '档案建设中';
  if (profile.level === 'rich' && profile.summary) return profile.summary;
  return '暂无详细介绍';
}

module.exports = {
  tag: data.tag || '',
  priceUpdated: data.priceUpdated || null,
  total: data.total || 0,
  counts: data.counts || null,
  get: get,
  level: level,
  basicText: basicText,
};
