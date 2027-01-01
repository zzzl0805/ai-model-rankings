'use strict';
const crypto = require('crypto');
function canon(o){if(Array.isArray(o))return '['+o.map(canon).join(',')+']';if(o&&typeof o==='object')return '{'+Object.keys(o).sort().map(function(k){return JSON.stringify(k)+':'+canon(o[k]);}).join(',')+'}';return JSON.stringify(o===undefined?null:o);}
function payloadRev(p){return crypto.createHash('sha256').update(canon({schemaVersion:p.schemaVersion,observedAt:p.observedAt,items:p.items,summary:p.summary})).digest('hex');}
/**
 * v2.0.1e 同步决策（纯函数）
 * current / incoming: { lastUpdated, radarRevision, hasRadar, frontierRevision, hasFrontier }
 * - 任一字段严格新于 current：上传。
 * - incoming 缺 radar/frontier 时：模型数据更新优先（lastUpdated 更新才上传），否则跳过。
 */
function parseFrontierRevision(r) {
  var parts = String(r || '').split(':');
  var content = parts.length >= 2 ? parts[1] : '';
  var m = content.match(/^(\d{4}-\d{2}-\d{2})\.(\d+)$/);
  if (m) return { nums: true, date: m[1], seq: Number(m[2]), hash: parts[2] || '', raw: String(r || '') };
  return { nums: false, date: '', seq: NaN, hash: '', raw: String(r || '') };
}
function compareFrontierRevision(a, b) {
  var x = parseFrontierRevision(a), y = parseFrontierRevision(b);
  if (x.nums && y.nums) {
    if (x.date !== y.date) return x.date > y.date ? 1 : -1;
    if (x.seq !== y.seq) return x.seq > y.seq ? 1 : -1;
    if (x.hash !== y.hash) return x.hash > y.hash ? 1 : -1;
    return 0;
  }
  var xr = String(a || ''), yr = String(b || '');
  if (xr === yr) return 0;
  return xr > yr ? 1 : -1;
}
function isFrontierDowngrade(incoming, current) {
  if (!current) return false;
  if (!incoming) return true;
  return compareFrontierRevision(incoming, current) < 0;
}

var CAND_SOURCES = { hf:1, hn:1, github:1, news:1, cn_media:1, baidu_hot:1, openrouter:1, ranking_diff:1 };
var CAND_LABELS = { hf:1, hn:1, github:1, news:1, cn_media:1, baidu_hot:1, openrouter:1, ranking_diff:1 };
var CAND_STATUS = { new:1, rising:1, observing:1 };
var CAND_ITEM_KEYS = ['key','query','score','status','observedAt','sourceIds','sourceLabels','matched','platformMatched'];
function validFrontierCandidates(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return false;
  var ks = Object.keys(p).sort();
  var want = ['generatedAt','items','observedAt','revision','schemaVersion','summary'];
  if (ks.length !== want.length || ks.some(function (k, i) { return k !== want[i]; })) return false;
  if (p.schemaVersion !== '1.0') return false;
  if (!/^[0-9a-f]{64}$/.test(String(p.revision || ''))) return false;
  if (!/^20\d{2}-\d{2}-\d{2}/.test(String(p.observedAt || '')) || !/^20\d{2}-\d{2}-\d{2}/.test(String(p.generatedAt || ''))) return false;
  if (!Array.isArray(p.items) || p.items.length > 20) return false;
  var seen = Object.create(null);
  for (var i = 0; i < p.items.length; i++) {
    var it = p.items[i];
    if (!it || typeof it !== 'object') return false;
    var ik = Object.keys(it).sort();
    var wk = CAND_ITEM_KEYS.slice().sort();
    if (ik.length !== wk.length || ik.some(function (k, j) { return k !== wk[j]; })) return false;
    if (!/^[a-z0-9\u4e00-\u9fff]{1,60}$/.test(String(it.key || '')) || seen[it.key]) return false;
    seen[it.key] = 1;
    if (!it.query || typeof it.query !== 'string' || it.query.length > 80) return false;
    if (!(typeof it.score === 'number' && isFinite(it.score) && it.score >= 0 && it.score <= 100)) return false;
    if (!CAND_STATUS[it.status]) return false;
    if (!/^20\d{2}-\d{2}-\d{2}/.test(String(it.observedAt || '')) || String(it.observedAt).length > 40) return false;
    if (!Array.isArray(it.sourceIds) || !it.sourceIds.length || it.sourceIds.length > 3) return false;
    var uniq = {};
    for (var j = 0; j < it.sourceIds.length; j++) { if (!CAND_SOURCES[it.sourceIds[j]] || uniq[it.sourceIds[j]]) return false; uniq[it.sourceIds[j]] = 1; }
    if (!Array.isArray(it.sourceLabels) || it.sourceLabels.length !== it.sourceIds.length || it.sourceLabels.some(function (x) { return !CAND_LABELS[x] && typeof x !== 'string'; })) return false;
    if (typeof it.matched !== 'boolean' || typeof it.platformMatched !== 'boolean') return false;
    if (JSON.stringify(it).indexOf('http') >= 0) return false;
  }
  var sm = p.summary;
  if (!sm || typeof sm !== 'object' || Array.isArray(sm) || Object.keys(sm).sort().join(',') !== 'count,matched,sources') return false;
  if (sm.count !== p.items.length) return false;
  if (sm.matched !== p.items.filter(function (x) { return x.matched; }).length) return false;
  if (!Array.isArray(sm.sources) || sm.sources.some(function (id) { return !CAND_SOURCES[id]; })) return false;
  try { if (payloadRev(p) !== p.revision) return false; } catch (e) { return false; }
  return true;
}

function validObs(s){var t=String(s||'');if(t.length<10||t.length>40)return false;if(!/^20\d{2}-\d{2}-\d{2}$/.test(t.slice(0,10)))return false;var a=t.slice(0,10).split('-').map(Number);var d=new Date(Date.UTC(a[0],a[1]-1,a[2]));if(d.getUTCFullYear()!==a[0]||d.getUTCMonth()!==a[1]-1||d.getUTCDate()!==a[2])return false;if(t.length===10)return true;return !isNaN(Date.parse(t));}
function leadSignalsRev(p){return crypto.createHash('sha256').update(canon({schemaVersion:'1.0',observedAt:p.observedAt,items:p.items})).digest('hex');}
function validFrontierLeadSignals(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return false;
  var ks = Object.keys(p).sort();
  var want = ['generatedAt', 'items', 'observedAt', 'revision', 'schemaVersion'];
  if (ks.length !== want.length || ks.some(function (k, i) { return k !== want[i]; })) return false;
  if (p.schemaVersion !== '1.0') return false;
  if (!/^[0-9a-f]{64}$/.test(String(p.revision || ''))) return false;
  if (!validObs(p.observedAt) || !validObs(p.generatedAt)) return false;
  if (!p.items || typeof p.items !== 'object' || Array.isArray(p.items)) return false;
  if (JSON.stringify(p).indexOf('http') >= 0) return false;
  var keys = Object.keys(p.items);
  for (var i = 0; i < keys.length; i++) {
    var key = keys[i];
    if (!/^[a-z0-9\u4e00-\u9fff]{1,60}$/.test(key)) return false;
    var arr = p.items[key];
    if (!Array.isArray(arr) || !arr.length || arr.length > 3) return false;
    var seen = {};
    for (var j = 0; j < arr.length; j++) {
      var sg = arr[j];
      if (!sg || typeof sg !== 'object' || Array.isArray(sg)) return false;
      var sk = Object.keys(sg).sort();
      if (sk.length !== 3 || sk[0] !== 'metric' || sk[1] !== 'source' || sk[2] !== 'value') return false;
      if (!Object.prototype.hasOwnProperty.call(CAND_SOURCES, sg.source)) return false;
      if (typeof sg.metric !== 'string' || !/^[A-Za-z][A-Za-z0-9_]{1,39}$/.test(sg.metric)) return false;
      if (typeof sg.value !== 'number' || !isFinite(sg.value) || sg.value < 0) return false;
      var dk = sg.source + '|' + sg.metric + '|' + String(sg.value);
      if (seen[dk]) return false;
      seen[dk] = 1;
    }
  }
  try { if (leadSignalsRev(p) !== p.revision) return false; } catch (e) { return false; }
  return true;
}
function reconcileLeadSignals(o) {
  o = o || {};
  if (o.candRestored) return o.oldSignalsValid ? 'restore_old' : 'delete';
  if (!o.candValid) return 'delete';
  if (!o.hasIncoming) return 'delete';
  if (o.incomingValid) return 'keep';
  if (o.oldCandValid && o.oldSignalsValid) return 'restore_old_pair';
  return 'delete';
}
function shouldUpload(current, incoming) {
  current = current || {};
  incoming = incoming || {};
  var curSig = current.leadSignalsRevision || '';
  var incSig = incoming.leadSignalsRevision || '';
  if (incSig !== curSig) return true;
  var curCand = current.candidateRevision || '';
  var incCand = incoming.candidateRevision || '';
  if (incCand && incCand !== curCand) return true;
  var curLast = current.lastUpdated || '';
  var incLast = incoming.lastUpdated || '';
  var curRev = current.radarRevision || '';
  var incRev = incoming.radarRevision || '';
  var curFR = current.frontierRevision || '';
  var incFR = incoming.frontierRevision || '';
  var curHasR = !!current.hasRadar;
  var incHasR = !!incoming.hasRadar;
  var curHasF = !!current.hasFrontier;
  var incHasF = !!incoming.hasFrontier;

  if (incHasF && !curHasF) return true;
  if (incFR && (!curFR || compareFrontierRevision(incFR, curFR) > 0)) return true;
  if (!incHasR && curHasR) {
    return !!(incLast && incLast > curLast) || !!(incFR && (!curFR || compareFrontierRevision(incFR, curFR) > 0));
  }
  if (incHasR && !curHasR) return true;
  if (incLast && (!curLast || incLast > curLast)) return true;
  if (incRev && (!curRev || incRev > curRev)) return true;
  if (!incHasF && curHasF) {
    return !!(incLast && incLast > curLast);
  }
  return false;
}
module.exports = { shouldUpload: shouldUpload, compareFrontierRevision: compareFrontierRevision, isFrontierDowngrade: isFrontierDowngrade, validFrontierCandidates: validFrontierCandidates, validFrontierLeadSignals: validFrontierLeadSignals, reconcileLeadSignals: reconcileLeadSignals };
