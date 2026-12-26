'use strict';
var seed = require('../data/frontier.js');
var meta = require('./model-meta.js');

function getAppSafe() {
  try { return getApp(); } catch (e) { return null; }
}

function validFrontier(f) {
  if (!f || typeof f !== 'object') return false;
  if (String(f.schemaVersion || '').indexOf('2.0.1e') !== 0) return false;
  if (f.enabled === false) return false;
  if (!Array.isArray(f.events) || f.events.length !== 5) return false;
  if (!Array.isArray(f.products) || f.products.length < 15) return false;
  if (!/^[0-9a-f]{64}$/.test(String(f.contentHash || ''))) return false;
  return true;
}

function getCloudFrontier() {
  var app = getAppSafe();
  var f = app && app.globalData && app.globalData.cloudRankings && app.globalData.cloudRankings.frontier;
  return validFrontier(f) ? f : null;
}

function parseRev(r) {
  var parts = String(r || '').split(':');
  var content = parts.length >= 2 ? parts[1] : '';
  var m = content.match(/^(\d{4}-\d{2}-\d{2})\.(\d+)$/);
  if (m) return { date: m[1], seq: Number(m[2]), hash: parts[2] || '', raw: String(r || '') };
  return { date: '', seq: NaN, hash: '', raw: String(r || '') };
}
function compareFrontierRevision(a, b) {
  var x = parseRev(a), y = parseRev(b);
  if (isFinite(x.seq) && isFinite(y.seq)) {
    if (x.date !== y.date) return x.date > y.date ? 1 : -1;
    if (x.seq !== y.seq) return x.seq > y.seq ? 1 : -1;
    if (x.hash !== y.hash) return x.hash > y.hash ? 1 : -1;
    return 0;
  }
  return x.raw === y.raw ? 0 : (x.raw > y.raw ? 1 : -1);
}
function pickNewer() {
  var cloud = getCloudFrontier();
  if (!cloud) return { data: seed, source: '本版' };
  var cr = String(cloud.frontierRevision || '');
  var sr = String(seed.frontierRevision || '');
  if (sr && cr && compareFrontierRevision(sr, cr) > 0) return { data: seed, source: '本版' };
  return { data: cloud, source: '云端' };
}

function validYmd(s) {
  var v = String(s || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return '';
  var parts = v.split('-');
  var d = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
  if (d.getUTCFullYear() !== Number(parts[0]) || d.getUTCMonth() !== Number(parts[1]) - 1 || d.getUTCDate() !== Number(parts[2])) return '';
  return v;
}

// 前沿内容版本日期：frontierRevision 版本日期为主源，其次 contentReviewedAt/updated；无则返回 ''（不拿榜单数据日或事件发布日充当内容日）。
function getContentDate(f) {
  f = f || {};
  var rev = String(f.frontierRevision || '');
  var m = rev.match(/:(\d{4}-\d{2}-\d{2})\./);
  var d = m ? validYmd(m[1]) : '';
  if (d) return d;
  d = validYmd(f.contentReviewedAt);
  if (d) return d;
  d = validYmd(f.updated);
  if (d) return d;
  return '';
}

function getFrontier() {
  return meta.sanitizeVisible(pickNewer().data);
}

function getDataDate() {
  var app = getAppSafe();
  var d = app && app.globalData && app.globalData.cloudRankings && app.globalData.cloudRankings.lastUpdated;
  return d ? String(d).slice(0, 10) : '';
}

function getSourceLabel() {
  return pickNewer().source;
}

function getCloudState() {
  var app = getAppSafe();
  return (app && app.globalData && app.globalData.cloudState) || 'local';
}

function findEvent(id) {
  var f = getFrontier();
  var events = f.events || [];
  for (var i = 0; i < events.length; i++) {
    if (events[i].id === id) {
      if (!({ verified: 1, snapshot: 1, repo: 1 })[events[i].contentStatus]) return { item: null, tombstone: '内容待核实' };
      return { item: events[i], tombstone: '' };
    }
  }
  if (f.tombstones && f.tombstones[id]) return { item: null, tombstone: f.tombstones[id] };
  return { item: null, tombstone: '' };
}

function findProduct(id) {
  var f = getFrontier();
  var products = f.products || [];
  var aliases = f.legacyAliases || {};
  var realId = aliases[id] || id;
  for (var i = 0; i < products.length; i++) {
    if (products[i].id === realId) {
      if (products[i].productDetail === false) return { item: null, tombstone: '产品详情暂未开放' };
      return { item: products[i], tombstone: '' };
    }
  }
  if (f.tombstones && f.tombstones[id]) return { item: null, tombstone: f.tombstones[id] };
  return { item: null, tombstone: '' };
}

module.exports = {
  compareFrontierRevision: compareFrontierRevision,
  validFrontier: validFrontier,
  getFrontier: getFrontier,
  getContentDate: getContentDate,
  getSourceLabel: getSourceLabel,
  getDataDate: getDataDate,
  getCloudState: getCloudState,
  findEvent: findEvent,
  findProduct: findProduct
};
