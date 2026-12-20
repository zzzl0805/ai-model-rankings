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

function pickNewer() {
  var cloud = getCloudFrontier();
  if (!cloud) return { data: seed, source: '本版' };
  var cr = String(cloud.frontierRevision || '');
  var sr = String(seed.frontierRevision || '');
  if (sr && cr && sr > cr) return { data: seed, source: '本版' };
  return { data: cloud, source: '云端' };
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
  validFrontier: validFrontier,
  getFrontier: getFrontier,
  getSourceLabel: getSourceLabel,
  getDataDate: getDataDate,
  getCloudState: getCloudState,
  findEvent: findEvent,
  findProduct: findProduct
};
