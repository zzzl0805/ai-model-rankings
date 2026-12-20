// utils/catalog.js — 模型档案查询与格式化
// 数据由 pipeline/build_catalog.py 生成，随小程序包发布。

var catalog = require('../data/model-catalog.js');
var meta = require('./model-meta.js');

function baseName(name) {
  return String(name || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
}

// 可见对象统一去 GPT（保留 id/url/apiModelIds/rankingName 等匹配键）
function sanitizeModel(m) {
  if (!m) return null;
  var c = {};
  for (var k in m) { if (Object.prototype.hasOwnProperty.call(m, k)) c[k] = m[k]; }
  ['displayName', 'summary', 'specNote'].forEach(function (f) { if (c[f]) c[f] = meta.normalizeGPTDisplay(c[f]); });
  ['strengths', 'bestFor', 'limitations'].forEach(function (f) {
    if (Array.isArray(c[f])) c[f] = c[f].map(function (x) { return meta.normalizeGPTDisplay(x); });
  });
  if (c.company) c.company = meta.sanitizeVisible(c.company);
  if (c.family) c.family = meta.sanitizeVisible(c.family);
  return c;
}
function sanitizeCompany(c) {
  if (!c) return null;
  var o = {};
  for (var k in c) { if (Object.prototype.hasOwnProperty.call(c, k)) o[k] = c[k]; }
  ['name', 'nameZh', 'summary'].forEach(function (f) { if (o[f]) o[f] = meta.normalizeGPTDisplay(o[f]); });
  return o;
}
function sanitizeFamily(f) {
  if (!f) return null;
  var o = {};
  for (var k in f) { if (Object.prototype.hasOwnProperty.call(f, k)) o[k] = f[k]; }
  ['name', 'nameZh', 'description'].forEach(function (ff) { if (o[ff]) o[ff] = meta.normalizeGPTDisplay(o[ff]); });
  if (Array.isArray(o.categories)) o.categories = o.categories.map(function (x) { return meta.normalizeGPTDisplay(x); });
  return o;
}

function findModel(name) {
  if (!name) return null;
  var id = catalog.aliases[name] || catalog.aliases[baseName(name)];
  return id ? sanitizeModel(catalog.models[id] || null) : null;
}

function findModelById(id) {
  return id ? sanitizeModel(catalog.models[id] || null) : null;
}

function companyOf(model) {
  return model && model.companyId ? sanitizeCompany(catalog.companies[model.companyId] || null) : null;
}

function familyOf(model) {
  return model && model.familyId ? sanitizeFamily(catalog.families[model.familyId] || null) : null;
}

function familyModels(familyId) {
  var fam = familyId ? catalog.families[familyId] : null;
  if (!fam || !fam.modelIds) return [];
  return fam.modelIds.map(function (id) { return sanitizeModel(catalog.models[id]); }).filter(Boolean);
}

function eventsForModel(model) {
  var ids = {};
  if (model) ids[model.id] = 1;
  if (model && model.familyId) {
    familyModels(model.familyId).forEach(function (m) { ids[m.id] = 1; });
  }
  return (catalog.events || []).filter(function (e) { return ids[e.refId]; })
    .sort(function (a, b) { return a.date < b.date ? 1 : -1; })
    .slice(0, 8)
    .map(function (e) { return meta.sanitizeVisible(e); });
}

function formatTokens(n) {
  n = Number(n) || 0;
  if (!n) return '';
  if (n >= 1000000) {
    var m = n / 1000000;
    return (m >= 10 ? Math.round(m) : (Math.round(m * 10) / 10)) + 'M tokens';
  }
  if (n >= 1000) return Math.round(n / 1000) + 'K tokens';
  return n + ' tokens';
}

var MOD_LABELS = { text: '文本', image: '图片', audio: '音频', video: '视频', file: '文件' };

function modalityText(list) {
  return (list || []).map(function (x) { return MOD_LABELS[x] || x; }).join(' / ') || '—';
}

function parseContext(str) {
  var s = String(str || '').trim().toLowerCase();
  if (!s) return 0;
  var m = s.match(/([0-9.]+)\s*(m|k)/);
  if (m) return Math.round(parseFloat(m[1]) * (m[2] === 'm' ? 1000000 : 1000));
  var n = parseInt(s, 10);
  return n > 0 ? n : 0;
}

module.exports = {
  catalog: catalog,
  baseName: baseName,
  findModel: findModel,
  findModelById: findModelById,
  companyOf: companyOf,
  familyOf: familyOf,
  familyModels: familyModels,
  eventsForModel: eventsForModel,
  formatTokens: formatTokens,
  modalityText: modalityText,
  parseContext: parseContext,
  sanitizeModel: sanitizeModel,
  sanitizeFamily: sanitizeFamily,
  sanitizeCompany: sanitizeCompany,
};
