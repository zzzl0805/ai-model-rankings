'use strict';
// 订阅邮件模板（纯函数，兼容邮件客户端：浅色背景 + 深色正文，不依赖深色背景/rgba）
function escHtml(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function buildUpdateEmail(opts) {
  opts = opts || {};
  var kind = opts.kind || 'frontier';
  var isRanking = kind === 'ranking';
  var title = String(opts.title || (isRanking ? 'AI榜单今日更新，谁变了？' : '前沿雷达已更新'));
  var summary = String(opts.summary || (isRanking ? '排名/价格/选型，点开看' : '4条新前沿，点开看能力/价格'));
  var date = String(opts.date || '');
  var items = Array.isArray(opts.items) ? opts.items.slice(0, 5) : [];
  var frontierItems = Array.isArray(opts.frontierItems) ? opts.frontierItems.slice(0, 5) : [];
  var kicker = isRanking ? 'MODEL RANKINGS' : 'FRONTIER RADAR';
  var cta = isRanking
    ? '今日榜单与价格数据已更新。打开小程序「AI模型排行」查看最新排名、价格与选型。'
    : '打开小程序「AI模型排行」查看完整内容。';
  var footer = '你收到这封邮件，是因为你在 AI模型排行 订阅了' + (isRanking ? '排行/价格变化' : '前沿更新') + '。如需取消，请在「我的 → 订阅设置」中关闭邮箱渠道。';
  var intro = isRanking ? '今日 AI 模型榜单与价格数据已刷新，覆盖文本、WebDev、视觉、Agent 等 12 类榜单。' : '';
  var renderItems = function (list) { return list.length ? list.map(function (it, i) {
    var n = (i + 1) < 10 ? '0' + (i + 1) : String(i + 1);
    return '<tr><td width="36" valign="top" style="padding:0 12px 16px 0;font:600 12px Arial,sans-serif;color:#64748b;">' + n + '</td>' +
      '<td valign="top" style="padding:0 0 16px 0;border-bottom:1px solid #e5eaf2;">' +
      '<div style="font:600 15px/1.5 Arial,sans-serif;color:#0f172a;">' + escHtml(it.title || '') + '</div>' +
      (it.subtitle ? '<div style="margin-top:4px;font:400 13px/1.6 Arial,sans-serif;color:#475569;">' + escHtml(it.subtitle) + '</div>' : '') +
      '</td></tr>';
  }).join('') : ''; };
  var itemsHtml = renderItems(items);
  var frontierHtml = renderItems(frontierItems);
  var sectionTitle = function (t) { return '<div style="margin-top:18px;font-size:12px;font-weight:700;letter-spacing:.6px;color:#64748b;">' + escHtml(t) + '</div>'; };
  var listHtml = (itemsHtml ? sectionTitle(isRanking ? '今日榜单 Top' : '本期前沿') + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;margin-top:10px;">' + itemsHtml + '</table>' : '') +
    (frontierHtml ? sectionTitle('本期前沿') + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;margin-top:10px;">' + frontierHtml + '</table>' : '');
  var html = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>' +
    '<body style="margin:0;padding:0;background-color:#f4f6fa;">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f4f6fa"><tr><td align="center" style="padding:24px 12px;">' +
    '<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%;max-width:600px;background-color:#ffffff;border:1px solid #e5eaf2;border-radius:12px;">' +
    '<tr><td style="padding:24px 24px 8px 24px;font-family:Arial,-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;color:#0f172a;">' +
    '<div style="font-size:11px;letter-spacing:1.2px;color:#2563eb;font-weight:600;">' + kicker + '</div>' +
    '<div style="margin-top:8px;font-size:22px;line-height:1.35;color:#0f172a;font-weight:700;">' + escHtml(title) + '</div>' +
    '<div style="margin-top:8px;font-size:13px;line-height:1.6;color:#475569;">' + escHtml(summary) + (date ? '<span style="margin-left:8px;color:#64748b;">' + escHtml(date) + '</span>' : '') + '</div>' +
    '</td></tr>' +
    '<tr><td style="padding:8px 24px 24px 24px;font-family:Arial,-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;color:#334155;">' +
    (intro ? '<div style="font-size:14px;line-height:1.7;color:#334155;">' + escHtml(intro) + '</div>' : '') +
    listHtml +
    '<div style="margin-top:20px;padding:12px 16px;background-color:#f8fafc;border:1px solid #e5eaf2;border-radius:10px;font-size:13px;line-height:1.7;color:#334155;">' + escHtml(cta) + '</div>' +
    '<div style="margin-top:18px;font-size:11px;line-height:1.7;color:#64748b;">' + escHtml(footer) + '</div>' +
    '</td></tr></table></td></tr></table></body></html>';
  var text = title + '\n\n' + summary + (date ? ' · ' + date : '') + '\n\n' + (intro ? intro + '\n\n' : '') +
    (items.length ? (isRanking ? '今日榜单 Top\n' : '本期前沿\n') + items.map(function (it, i) { return (i + 1) + '. ' + (it.title || '') + (it.subtitle ? '\n   ' + it.subtitle : ''); }).join('\n') + '\n\n' : '') +
    (frontierItems.length ? '本期前沿\n' + frontierItems.map(function (it, i) { return (i + 1) + '. ' + (it.title || '') + (it.subtitle ? '\n   ' + it.subtitle : ''); }).join('\n') + '\n\n' : '') +
    cta + '\n\n' + footer;
  var subject = '[AI模型排行] ' + title + (date ? ' · ' + date : '');
  return { subject: subject, text: text, html: html };
}
module.exports = { buildUpdateEmail: buildUpdateEmail, escHtml: escHtml };
