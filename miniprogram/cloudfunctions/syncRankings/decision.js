'use strict';
/**
 * v2.0.1e 同步决策（纯函数）
 * current / incoming: { lastUpdated, radarRevision, hasRadar, frontierRevision, hasFrontier }
 * - 任一字段严格新于 current：上传。
 * - incoming 缺 radar/frontier 时：模型数据更新优先（lastUpdated 更新才上传），否则跳过。
 */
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
  if (incFR && (!curFR || incFR > curFR)) return true;
  if (!incHasR && curHasR) {
    return !!(incLast && incLast > curLast) || !!(incFR && (!curFR || incFR > curFR));
  }
  if (incHasR && !curHasR) return true;
  if (incLast && (!curLast || incLast > curLast)) return true;
  if (incRev && (!curRev || incRev > curRev)) return true;
  if (!incHasF && curHasF) {
    return !!(incLast && incLast > curLast);
  }
  return false;
}
module.exports = { shouldUpload: shouldUpload };
