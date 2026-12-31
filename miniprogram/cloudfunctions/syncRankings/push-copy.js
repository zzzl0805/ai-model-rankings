'use strict';
// 微信订阅消息（thing6/thing8 各最多 20 字）与邮件主题的可点击文案生成（纯函数）
function clampChars(s, max) {
  var arr = Array.from(String(s || '').trim());
  return arr.length <= max ? arr.join('') : arr.slice(0, max).join('');
}
function shortModel(title) {
  var s = String(title || '').split('：')[0].split(':')[0].trim();
  s = s.replace(/^Claude\s+(Opus|Sonnet|Haiku|Fable|Mythos)\s+/i, 'Claude ');
  s = s.replace(/^OpenAI\s+/, 'OpenAI-');
  s = s.split(' & ')[0].trim();
  return s;
}
function hookFor(frontier) {
  var events = (frontier && frontier.events) || [];
  var listed = events.filter(function (e) { return (e.audience || []).indexOf('investor') < 0 && (!e.contentKind || e.contentKind === 'model_release' || e.contentKind === 'product_update'); });
  if (!listed.length) return '';
  var text = listed.map(function (e) {
    return [e.title, e.summaryZh, e.what, e.whatsNew, e.whyFrontier].join(' ');
  }).join(' ').toLowerCase();
  if (/full-duplex|full duplex|全双工/.test(text)) return 'AI能边看视频边对话了';
  if (/cyber|网络安全/.test(text)) return 'AI网络安全模型来了';
  if (/biomed|生物医学|embedding|嵌入/.test(text)) return '生物医学AI新模型来了';
  if (/3d design|3d 设计|写代码|编码/.test(text)) return 'AI新模型：写代码做3D';
  if (/agent|智能体/.test(text)) return '会自己干活的AI来了';
  return '';
}
function buildPushCopy(frontier, dateText) {
  var events = (frontier && frontier.events) || [];
  var listed = events.filter(function (e) { return (e.audience || []).indexOf('investor') < 0; });
  if (!listed.length) listed = events;
  var first = listed[0] || {};
  var n = listed.length || events.length || 1;
  var hasNonModel = listed.some(function (e) { return e.contentKind && e.contentKind !== 'model_release'; });
  if (hasNonModel) {
    return { title: clampChars('前沿雷达更新了', 20), summary: clampChars('点开看本期 AI 前沿', 20), date: String(dateText || ''), page: 'pages/frontier/frontier' };
  }
  var model = shortModel(first.title || '') || 'AI 模型';
  var hook = hookFor(frontier);
  var title = hook ? clampChars(hook, 20) : clampChars(model + ' 等' + n + '条新前沿', 20);
  var summary = clampChars(n + '条新前沿，点开看能力/价格', 20);
  return { title: title, summary: summary, date: String(dateText || ''), page: 'pages/frontier/frontier' };
}
function buildRankingCopy(dateText) {
  return { title: clampChars('AI榜单今日更新，谁变了？', 20), summary: clampChars('排名/价格/选型，点开看', 20), date: String(dateText || ''), page: 'pages/index/index' };
}
function sanitizeRankingText(s) {
  return String(s || '')
    .replace(/OpenAI\s+GPT-/gi, 'OpenAI-')
    .replace(/ChatGPT/gi, 'OpenAI')
    .replace(/\bGPT[-\s]?/gi, 'OpenAI-')
    .replace(/\bGPT\b/gi, 'OpenAI')
    .replace(/OpenAI-OpenAI/gi, 'OpenAI');
}
function sanitizeProvider(p) {
  p = String(p || '').trim();
  if (/^openai$/i.test(p)) return 'OpenAI';
  return p;
}
function buildRankingItems(parsed) {
  var data = (parsed && parsed.data) || {};
  var specs = [['text', '文本榜'], ['webdev', 'WebDev 榜'], ['agent', 'Agent 榜']];
  var out = [], seen = {};
  for (var si = 0; si < specs.length && out.length < 5; si++) {
    var rows = ((data[specs[si][0]] || {}).overall) || [];
    for (var i = 0; i < rows.length && i < 2 && out.length < 5; i++) {
      var r = rows[i] || {};
      if (!r.name) continue;
      var name = sanitizeRankingText(r.name);
      if (seen[name]) continue;
      seen[name] = true;
      var title = clampChars(name, 40) + ' · ' + specs[si][1] + ' #' + (r.rank || (i + 1));
      var parts = [];
      if (r.provider) parts.push(sanitizeProvider(r.provider));
      if (r.elo) parts.push('Elo ' + Math.round(Number(r.elo)));
      if (Number(r.delta) > 0) parts.push('↑' + r.delta);
      out.push({ title: title, subtitle: parts.join(' · ') });
    }
  }
  return out;
}
function buildRankingSignature(parsed) {
  var items = buildRankingItems(parsed);
  return JSON.stringify(items.map(function (x) { return x.title; }));
}
module.exports = { buildPushCopy: buildPushCopy, buildRankingCopy: buildRankingCopy, buildRankingItems: buildRankingItems, buildRankingSignature: buildRankingSignature, sanitizeRankingText: sanitizeRankingText, shortModel: shortModel, clampChars: clampChars, hookFor: hookFor };
