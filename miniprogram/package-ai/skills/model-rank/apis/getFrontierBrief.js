'use strict';
var data = require('../data/skill-data.js');
var fmt = require('../utils/format.js');
function handle(args) {
  args = args && typeof args === 'object' ? args : {};
  var limit = fmt.hasOwn(args, 'limit') && args.limit != null ? Number(args.limit) : 5;
  if (!isFinite(limit)) limit = 5;
  limit = Math.max(1, Math.min(5, Math.floor(limit)));
  var src = data.frontier || [];
  var picked = src.slice(0, limit).map(function (e) {
    var audience = e.audience || [];
    var isInv = audience.indexOf('investor') >= 0;
    var item = {
      title: fmt.clean(e.title, 120), summaryZh: fmt.clean(e.summaryZh, 240),
      publishedAt: e.publishedAt || '', sourceName: fmt.clean(e.sourceName || '官方来源', 60),
      audience: audience, claimType: e.claimType || 'fact', claimLabel: e.claimLabel || '事实',
      snapshotAt: e.snapshotAt || ''
    };
    if (isInv) item.disclaimer = '市场信号，不构成投资建议';
    return item;
  });
  if (!picked.length) {
    var emptyHandoff = function (payloadData) {
      var sc = (payloadData && payloadData.result && payloadData.result.structuredContent) || {};
      return {
        query: fmt.queryString({ from: 'agent', kind: 'frontier', empty: '1' }),
        payload: { kind: 'frontier', frontierDate: sc.frontierDate || data.meta.frontierDate || '', frontierRevision: sc.frontierRevision || data.meta.frontierRevision || '', limit: 0, rows: [] }
      };
    };
    return fmt.out('暂无可用的官方前沿快照；可稍后在小程序前沿页查看。', { events: [], frontierRevision: data.meta.frontierRevision || '', frontierDate: data.meta.frontierDate || '' }, false, emptyHandoff);
  }
  var lines = ['最新官方前沿（' + picked.length + ' 条，快照截至 ' + (data.meta.frontierDate || '未知') + '）：'];
  picked.forEach(function (e, i) {
    var tag = e.audience.indexOf('investor') >= 0 ? '【市场信号 · 推断】' : (e.audience.indexOf('engineer') >= 0 ? '【工程师】' : '【关注者】');
    lines.push((i + 1) + '. ' + tag + e.title + ' — ' + e.summaryZh + '（' + e.sourceName + '，' + e.publishedAt + '）' + (e.disclaimer ? '；' + e.disclaimer : ''));
  });
  lines.push('点击下方卡片可查看前沿事件列表。');
  lines.push('内容来自官方来源整理的数据快照，未独立实测；投资人视角仅展示市场信号，不构成投资建议。');
  var handoff = function (payloadData) {
    var sc = (payloadData && payloadData.result && payloadData.result.structuredContent) || {};
    var list = Array.isArray(sc.events) ? sc.events : picked;
    var rows = list.map(function (e) {
      return {
        title: e.title || '', summaryZh: e.summaryZh || '', publishedAt: e.publishedAt || '',
        sourceName: e.sourceName || '官方来源', audience: Array.isArray(e.audience) ? e.audience : [],
        claimType: e.claimType || 'fact', claimLabel: e.claimLabel || '事实', disclaimer: e.disclaimer || ''
      };
    });
    var q = rows.length ? { from: 'agent', kind: 'frontier', limit: String(rows.length) } : { from: 'agent', kind: 'frontier', empty: '1' };
    return {
      query: fmt.queryString(q),
      payload: {
        kind: 'frontier', frontierDate: sc.frontierDate || data.meta.frontierDate || '',
        frontierRevision: sc.frontierRevision || data.meta.frontierRevision || '',
        limit: rows.length, rows: rows
      }
    };
  };
  return fmt.out(lines.join('\n'), {
    frontierRevision: data.meta.frontierRevision || '', frontierDate: data.meta.frontierDate || '',
    events: picked
  }, false, handoff);
}
module.exports = handle;
