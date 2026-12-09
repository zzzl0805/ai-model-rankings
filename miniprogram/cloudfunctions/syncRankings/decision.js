'use strict';
/**
 * v1.18 同步决策（纯函数，可被 Node 测试）
 *
 * current / incoming:
 *   { lastUpdated, radarRevision, hasRadar }
 *
 * 规则：
 * - incoming 无 radar、current 有 radar：模型数据更新优先；lastUpdated 更新才上传，
 *   否则跳过（避免无意义重传）。
 * - incoming 有 radar、current 无：上传。
 * - 任一字段严格新于 current：上传。
 * - 否则跳过。
 */
function shouldUpload(current, incoming) {
  current = current || {};
  incoming = incoming || {};
  var curLast = current.lastUpdated || '';
  var incLast = incoming.lastUpdated || '';
  var curRev = current.radarRevision || '';
  var incRev = incoming.radarRevision || '';
  var curHas = !!current.hasRadar;
  var incHas = !!incoming.hasRadar;

  if (!incHas && curHas) {
    return !!(incLast && incLast > curLast);
  }
  if (incHas && !curHas) return true;
  if (incLast && (!curLast || incLast > curLast)) return true;
  if (incRev && (!curRev || incRev > curRev)) return true;
  return false;
}

module.exports = { shouldUpload: shouldUpload };
