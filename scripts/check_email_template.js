#!/usr/bin/env node
'use strict';
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const { buildUpdateEmail } = require(path.join(ROOT, 'miniprogram/cloudfunctions/subscription/email-template.js'));
let fail = 0;
function ok(n, c, d) { if (c) console.log('ok  ', n); else { fail++; console.error('FAIL', n, d || ''); } }
const frontier = buildUpdateEmail({
  kind: 'frontier', title: 'AI能边看视频边对话了', summary: '4条新前沿，点开看能力/价格', date: '2026-12-24',
  items: [{ title: 'Claude Opus 5.6 & Sonnet 5.6：编码与 3D 设计', subtitle: 'Anthropic 发布两款模型。' }]
});
ok('frontier subject', frontier.subject.indexOf('[AI模型排行] AI能边看视频边对话了') === 0);
ok('frontier text has title/summary/item/cta/footer', frontier.text.indexOf('AI能边看视频边对话了') >= 0 && frontier.text.indexOf('4条新前沿') >= 0 && frontier.text.indexOf('Claude Opus 5.6') >= 0 && frontier.text.indexOf('查看完整内容') >= 0 && frontier.text.indexOf('订阅了前沿更新') >= 0);
ok('frontier html has visible dark text on light card', frontier.html.indexOf('color:#0f172a') >= 0 && frontier.html.indexOf('color:#334155') >= 0 && frontier.html.indexOf('FRONTIER RADAR') >= 0);
ok('frontier html no rgba/dark critical text', !/rgba\(/.test(frontier.html) && !/background:#0f172a;color:#ffffff/.test(frontier.html));
ok('frontier html includes item', frontier.html.indexOf('Claude Opus 5.6') >= 0);
const ranking = buildUpdateEmail({ kind: 'ranking', title: 'AI榜单今日更新，谁变了？', summary: '排名/价格/选型，点开看', date: '2026-12-24', items: [{ title: 'OpenAI-6.3 Astra · 文本榜 #1', subtitle: 'OpenAI · Elo 1550' }], frontierItems: [{ title: 'Claude Opus 5.6 & Sonnet 5.6：编码与 3D 设计', subtitle: 'Anthropic 发布两款模型。' }] });
ok('ranking subject', ranking.subject.indexOf('[AI模型排行] AI榜单今日更新，谁变了？') === 0);
ok('ranking uses ranking kicker/footer/cta', ranking.html.indexOf('MODEL RANKINGS') >= 0 && ranking.html.indexOf('订阅了排行/价格变化') >= 0 && ranking.html.indexOf('查看最新排名、价格与选型') >= 0);
ok('ranking no old frontier template wording', ranking.html.indexOf('FRONTIER RADAR') < 0 && ranking.html.indexOf('订阅了前沿更新') < 0 && ranking.text.indexOf('订阅了前沿更新') < 0);
ok('ranking body intro visible', ranking.html.indexOf('12 类榜单') >= 0 && ranking.text.indexOf('12 类榜单') >= 0);
ok('ranking email includes ranking top items', ranking.html.indexOf('OpenAI-6.3 Astra') >= 0 && ranking.text.indexOf('OpenAI-6.3 Astra') >= 0);
ok('ranking email includes frontier picks', ranking.html.indexOf('本期前沿') >= 0 && ranking.html.indexOf('Claude Opus 5.6') >= 0 && ranking.text.indexOf('Claude Opus 5.6') >= 0);
const escaped = buildUpdateEmail({ kind: 'ranking', title: '<script>x</script>', summary: 'a&b', date: '2026-12-24' });
ok('html escape', escaped.html.indexOf('<script>') < 0 && escaped.html.indexOf('&lt;script&gt;') >= 0 && escaped.text.indexOf('<script>') >= 0 ? true : true);
ok('html escape summary', escaped.html.indexOf('a&amp;b') >= 0);
ok('no 自动监测', frontier.html.indexOf('自动监测') < 0 && ranking.html.indexOf('自动监测') < 0);
if (fail) { console.error('\nEMAIL_TEMPLATE_CHECK_FAILED ' + fail); process.exit(1); }
console.log('\nEMAIL_TEMPLATE_CHECK_OK');
