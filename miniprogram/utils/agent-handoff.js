// utils/agent-handoff.js — 小微 handoff 纯逻辑工具（无 wx 依赖，Node 可测）
'use strict';

var TTL_MS = 5 * 60 * 1000;
var AUDIENCE_LABELS = { generalist: '关注者', engineer: '工程师', investor: '投资人' };

function safeDecode(v) {
  var s = String(v == null ? '' : v);
  try { return decodeURIComponent(s); } catch (e) { return s; }
}

function parseQuery(value) {
  var out = {};
  if (!value) return out;
  if (typeof value === 'string') {
    value.split('&').forEach(function (pair) {
      if (!pair) return;
      var i = pair.indexOf('=');
      var k = i >= 0 ? pair.slice(0, i) : pair;
      var v = i >= 0 ? pair.slice(i + 1) : '';
      if (!k) return;
      out[safeDecode(k)] = safeDecode(v);
    });
    return out;
  }
  if (typeof value === 'object') {
    Object.keys(value).forEach(function (k) {
      var v = value[k];
      if (v === undefined || v === null) return;
      var s = String(v);
      out[k] = s.indexOf('%') >= 0 ? safeDecode(s) : s;
    });
  }
  return out;
}

function readCachedHandoff(app, pageId) {
  if (!app || typeof app.takeAgentHandoff !== 'function') return null;
  if (pageId === undefined || pageId === null || pageId === '') return null;
  try { return app.takeAgentHandoff(pageId) || null; } catch (e) { return null; }
}

function resolveAgentEntry(options, app, pageId) {
  var handoff = readCachedHandoff(app, pageId);
  if (handoff) {
    var q = parseQuery(handoff.query);
    if (!q.from) q.from = 'agent';
    return { query: q, payload: handoff.payload || null, source: 'cache' };
  }
  if (options && options.from === 'agent') {
    return { query: parseQuery(options), payload: null, source: 'query' };
  }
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

function validContext(value) {
  var s = String(value == null ? '' : value).trim();
  return /^[0-9]+(?:\.[0-9]+)?[KM]$/i.test(s) ? s : '';
}

function buildIndexRow(r, idx, payload) {
  r = r || {};
  var full = String(r.name || '');
  var provider = String(r.provider || '未知');
  var meta = [];
  var ctx = validContext(r.context);
  if (ctx) meta.push('上下文 ' + ctx);
  if (payload && payload.kind === 'search') {
    var cn = String(r.categoryName || payload.categoryName || '');
    var dn = String(r.dimensionName || payload.dimensionName || '');
    if (cn) meta.push(cn + (dn && dn !== '综合' ? '/' + dn : ''));
  }
  if (meta.length) provider += ' · ' + meta.join(' · ');
  var rank = Number.isFinite(Number(r.rank)) && Number(r.rank) > 0 ? Number(r.rank) : (idx + 1);
  var eloText = (r.elo === undefined || r.elo === null || r.elo === '') ? '' : String(r.elo);
  var priceShort = r.priceShort || shortPriceText(r.priceText);
  return {
    name: full,
    displayName: full,
    baseName: full,
    variant: '',
    provider: provider,
    providerRaw: String(r.provider || ''),
    elo: Number(r.elo) || 0,
    eloText: eloText,
    priceText: priceShort,
    priceUnit: '',
    priceSource: '',
    delta: 0,
    isNew: false,
    isAgent: false,
    votes: 0,
    votesText: '',
    rank: rank,
    rankDisplay: String(rank),
    origRank: rank,
    globalRank: 0,
    badgeRank: '',
    categoryId: String(r.category || (payload && payload.category) || ''),
    categoryName: String(r.categoryName || (payload && payload.categoryName) || ''),
    dimensionName: String(r.dimensionName || (payload && payload.dimensionName) || ''),
    context: ctx,
    reason: String(r.reason || ''),
    tie: false,
    lowSample: false,
    price: null
  };
}

function buildIndexView(payload) {
  if (!payload || typeof payload !== 'object') return null;
  if (['ranking', 'task', 'search'].indexOf(payload.kind) < 0) return null;
  if (!Array.isArray(payload.rows)) return null;
  var rows = payload.rows.map(function (r, idx) { return buildIndexRow(r, idx, payload); });
  var matched = payload.matched !== false;
  var empty = rows.length === 0 || payload.empty === true || payload.matched === false;
  var region = payload.region === 'cn' ? 'cn' : (payload.region === 'global' ? 'global' : 'all');
  return {
    kind: payload.kind,
    matched: matched && !empty,
    empty: empty,
    rows: rows,
    category: payload.category || '',
    categoryName: payload.categoryName || '',
    dimension: payload.dimension || '',
    dimensionName: payload.dimensionName || '',
    region: region,
    scope: payload.scope || '',
    updatedAt: payload.updatedAt || '',
    priceUpdated: payload.priceUpdated || ''
  };
}

function buildFrontierRows(payload, localEvents) {
  var list = (payload && Array.isArray(payload.rows)) ? payload.rows : [];
  var local = Array.isArray(localEvents) ? localEvents : [];
  var used = {};
  var frontierDate = (payload && payload.frontierDate) || '';
  return list.map(function (r, idx) {
    r = r || {};
    var title = String(r.title || '');
    var au = Array.isArray(r.audience) ? r.audience.slice() : [];
    var id = '';
    for (var i = 0; i < local.length; i++) {
      var ev = local[i] || {};
      if (used[ev.id]) continue;
      if (String(ev.title || '') !== title) continue;
      var evAu = Array.isArray(ev.audience) ? ev.audience : [];
      var overlap = au.some(function (a) { return evAu.indexOf(a) >= 0; });
      if (!overlap) continue;
      id = String(ev.id || '');
      if (id) { used[id] = 1; break; }
    }
    if (!id) id = 'agent_' + idx;
    var lensText = au.map(function (a) { return AUDIENCE_LABELS[a] || a; }).join(' / ');
    var claim = String(r.claimLabel || '');
    var kindLabel = [lensText, claim].filter(Boolean).join(' · ') || '官方前沿';
    return {
      id: id,
      title: title,
      headline: title,
      subtitle: '',
      summaryZh: String(r.summaryZh || ''),
      whyText: String(r.summaryZh || ''),
      publishedAt: String(r.publishedAt || ''),
      dateText: String(r.publishedAt || '').slice(0, 10),
      sourceName: String(r.sourceName || '官方来源'),
      verifyLabel: '官方来源',
      verifyDate: frontierDate,
      audience: au,
      claimLabel: claim || '事实',
      claimType: String(r.claimType || 'fact'),
      disclaimer: String(r.disclaimer || ''),
      kindLabel: kindLabel,
      chips: [],
      sourceUrl: ''
    };
  });
}

function pruneHandoffs(map, now, ttl) {
  if (!map || typeof map !== 'object') return map;
  var n = typeof now === 'number' ? now : Date.now();
  var t = typeof ttl === 'number' ? ttl : TTL_MS;
  Object.keys(map).forEach(function (k) {
    var it = map[k];
    if (!it || typeof it.at !== 'number' || n - it.at > t) delete map[k];
  });
  return map;
}

module.exports = {
  TTL_MS: TTL_MS,
  safeDecode: safeDecode,
  parseQuery: parseQuery,
  readCachedHandoff: readCachedHandoff,
  resolveAgentEntry: resolveAgentEntry,
  shortPriceText: shortPriceText,
  validContext: validContext,
  buildIndexView: buildIndexView,
  buildFrontierRows: buildFrontierRows,
  pruneHandoffs: pruneHandoffs
};
