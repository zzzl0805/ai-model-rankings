'use strict';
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

function shouldUpload(current, incoming) {
  current = current || {};
  incoming = incoming || {};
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
module.exports = { shouldUpload: shouldUpload, compareFrontierRevision: compareFrontierRevision, isFrontierDowngrade: isFrontierDowngrade };
