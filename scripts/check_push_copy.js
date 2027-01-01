#!/usr/bin/env node
'use strict';
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const { buildPushCopy, buildRankingCopy, buildRankingItems, buildRankingSignature } = require(path.join(ROOT, 'miniprogram/cloudfunctions/syncRankings/push-copy.js'));
const frontier = require(path.join(ROOT, 'pipeline/frontier.approved.json'));
let fail = 0;
function ok(n, c, d) { if (c) console.log('ok  ', n); else { fail++; console.error('FAIL', n, d || ''); } }
function len(s) { return Array.from(String(s)).length; }
const copy = buildPushCopy(frontier, '2026-12-23');
console.log('copy:', JSON.stringify(copy));
ok('title non-empty', !!copy.title);
ok('title <=20 chars', len(copy.title) <= 20, copy.title + ' len=' + len(copy.title));
ok('title is hook or 前沿', copy.title.indexOf('前沿') >= 0 || /AI|模型|对话|视频/.test(copy.title));
ok('title no 自动监测/GPT/ChatGPT', !/自动监测|GPT|ChatGPT/i.test(copy.title));
ok('summary non-empty', !!copy.summary);
ok('summary <=20 chars', len(copy.summary) <= 20, copy.summary + ' len=' + len(copy.summary));
ok('summary has click hook or generic non-model copy', /点开/.test(copy.summary) && (/能力|价格|新模型/.test(copy.summary) || copy.summary === '点开看本期 AI 前沿'));
ok('summary no 自动监测/GPT/ChatGPT', !/自动监测|GPT|ChatGPT/i.test(copy.summary));
ok('page frontier', copy.page === 'pages/frontier/frontier');
ok('date passed', copy.date === '2026-12-23');
const sample = buildPushCopy({ events: [
  { title: 'Claude Opus 5.6 & Sonnet 5.6：编码与 3D 设计', audience: ['generalist'] },
  { title: 'OpenAI-6.2 Cyber：网络安全模型', audience: ['engineer'] },
  { title: 'Claude Duet：主动找活干的 Agent', audience: ['investor'] }
] }, '2026-12-23');
console.log('sample:', JSON.stringify(sample));
ok('sample title hooks cyber', sample.title === 'AI网络安全模型来了', sample.title);
ok('live title valid hook or fallback', copy.title.indexOf('前沿') >= 0 || /AI|模型|对话|视频/.test(copy.title), copy.title);
ok('summary count + cta or generic', /^\d+条新前沿，点开看能力\/价格$/.test(copy.summary) || copy.summary === '点开看本期 AI 前沿', copy.summary);
ok('sample summary len', len(sample.summary) <= 20);
const neutral = buildPushCopy({ events: [
  { title: 'Lyria 4：音乐生成', audience: ['generalist'] },
  { title: 'Gemini Decision 2：决策模型', audience: ['engineer'] },
  { title: 'Gemini Decision 2：市场信号', audience: ['investor'] }
] }, '2026-12-23');
console.log('neutral:', JSON.stringify(neutral));
ok('neutral title valid/fallback', !!neutral.title && len(neutral.title) <= 20 && !/自动监测|GPT|ChatGPT/i.test(neutral.title), neutral.title);
ok('neutral summary shape', !!neutral.summary && len(neutral.summary) <= 20 && /点开/.test(neutral.summary), neutral.summary);
const rcopy = buildRankingCopy('2026-12-24');
console.log('ranking copy:', JSON.stringify(rcopy));
ok('ranking title <=20', len(rcopy.title) <= 20 && rcopy.title.indexOf('榜单') >= 0, rcopy.title);
ok('ranking summary <=20', len(rcopy.summary) <= 20 && /点开看/.test(rcopy.summary), rcopy.summary);
ok('ranking page', rcopy.page === 'pages/index/index');
ok('ranking copy no forbidden', !/自动监测|GPT|ChatGPT/i.test(rcopy.title + rcopy.summary));
const ritems = buildRankingItems({ data: {
  text: { overall: [{ rank: 1, name: 'GPT-6.3 Astra (Max)', provider: 'Openai', elo: 1549.64, delta: 2 }, { rank: 2, name: 'Gemini 4 Carbon (High)', provider: 'Google', elo: 1527.01 }] },
  webdev: { overall: [{ rank: 1, name: 'Claude Fable 5.2', provider: 'Anthropic', elo: 1500 }] },
  agent: { overall: [{ rank: 1, name: 'DeepSeek V4.1', provider: 'DeepSeek', elo: 1490 }] }
} });
console.log('ranking items:', JSON.stringify(ritems));
ok('ranking items 1-5', ritems.length >= 1 && ritems.length <= 5);
ok('ranking items sanitized', ritems.length > 0 && !/GPT|ChatGPT/i.test(JSON.stringify(ritems)), JSON.stringify(ritems));
ok('ranking items have rank/elo', ritems[0].title.indexOf('文本榜 #1') >= 0 && ritems[0].subtitle.indexOf('Elo 1550') >= 0, JSON.stringify(ritems[0]));
const sigA = buildRankingSignature({ data: { text: { overall: [{ rank: 1, name: 'A' }, { rank: 2, name: 'B' }] } } });
const sigB = buildRankingSignature({ data: { text: { overall: [{ rank: 1, name: 'A' }, { rank: 2, name: 'B' }] } } });
const sigC = buildRankingSignature({ data: { text: { overall: [{ rank: 1, name: 'C' }, { rank: 2, name: 'B' }] } } });
ok('ranking signature stable when top same', sigA === sigB);
ok('ranking signature changes when top changes', sigA !== sigC);
const nonModel = buildPushCopy({ events: [
  { title: 'Animating worlds：研究进展', audience: ['engineer'], contentKind: 'research' },
  { title: 'Tools for building a golden library：研究进展', audience: ['generalist'], contentKind: 'research' },
  { title: 'An update on safety cases：安全与政策', audience: ['investor'], contentKind: 'safety_policy' }
] }, '2026-12-30');
console.log('nonModel:', JSON.stringify(nonModel));
ok('non-model title generic Chinese', nonModel.title === '前沿雷达更新了', nonModel.title);
ok('non-model summary generic no model/price claim', nonModel.summary === '点开看本期 AI 前沿' && !/能力|价格|新模型/.test(nonModel.summary), nonModel.summary);
ok('non-model no agent hook despite agent text', !/会自己干活/.test(nonModel.title));
const mixed = buildPushCopy({ events: [
  { title: 'Claude Opus 5.6：编码与 3D 设计', audience: ['generalist'], contentKind: 'model_release' },
  { title: 'Animating worlds：研究进展', audience: ['engineer'], contentKind: 'research' }
] }, '2026-12-30');
ok('mixed frontier pushes generic copy', mixed.title === '前沿雷达更新了' && mixed.summary === '点开看本期 AI 前沿', JSON.stringify(mixed));
if (fail) { console.error('\nPUSH_COPY_CHECK_FAILED ' + fail); process.exit(1); }
console.log('\nPUSH_COPY_CHECK_OK');
