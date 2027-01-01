#!/usr/bin/env node
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const fc = require(path.join(ROOT, 'scripts/lib/frontier-candidates.js'));
const decision = require(path.join(ROOT, 'miniprogram/cloudfunctions/syncRankings/decision.js'));
let fail = 0;
function ok(n, c, d) { if (c) console.log('ok  ', n); else { fail++; console.error('FAIL', n, d || ''); } }

function baseDoc(over) {
  const doc = {
    schemaVersion: '1.1',
    generatedAt: '2026-12-27T09:10:00+08:00',
    today: '2026-12-27',
    sources: [
      { id: 'openai', required: true, ok: true, count: 0, skipped: false, error: '' },
      { id: 'lead', required: false, ok: true, count: 3, skipped: false, error: '', observedAt: '2026-12-27T08:30:00+08:00' }
    ],
    candidates: [],
    platformCandidates: [],
    leadOnly: [
      { key: 'gpt63astra', query: 'GPT-6.3 Astra', score: 82, status: 'new', observedAt: '2026-12-27T08:30:00+08:00', sources: [{ source: 'hn', metric: 'stories_24h', value: 8, url: 'https://news.ycombinator.com/item?id=1' }], urls: ['https://news.ycombinator.com/item?id=1'], matched: true, platformMatched: false },
      { key: 'qwen435ba3b', query: 'Qwen/Qwen4-35B-A3B', score: 90, status: 'observing', observedAt: '2026-12-27T08:30:00+08:00', sources: [{ source: 'hf', metric: 'trending_new', value: 1540, url: 'https://huggingface.co/Qwen/Qwen4-35B-A3B' }], urls: ['https://huggingface.co/Qwen/Qwen4-35B-A3B'], matched: false, platformMatched: true }
    ],
    summary: { official: 0, platformCandidate: 0, leadOnly: 2, leadMatched: 1, platformMatched: 1, topLead: [] }
  };
  return Object.assign(doc, over || {});
}

// 1) payload build / clean / revision stable
const p1 = fc.buildClientPayload(baseDoc());
ok('payload built', !!p1 && fc.validClientPayload(p1), JSON.stringify(p1 && p1.revision));
ok('payload top sorted score desc', p1.items[0].key === 'qwen435ba3b' && p1.items[1].key === 'gpt63astra');
ok('payload GPT sanitized no url', p1.items.some(x => x.query === 'OpenAI-6.3 Astra') && JSON.stringify(p1).indexOf('http') < 0);
const doc2 = baseDoc({ generatedAt: '2026-12-27T10:30:00+08:00' });
const p2 = fc.buildClientPayload(doc2);
ok('revision ignores generatedAt', p1.revision === p2.revision);
ok('payload source labels', p1.items[0].sourceLabels[0] === 'Hugging Face' && p1.summary.count === 2);
const banned = baseDoc({ leadOnly: [
  { key: 'bad1', query: '最强AI工具免费下载', score: 90, status: 'new', observedAt: '2026-12-27T08:30:00+08:00', sources: [{ source: 'baidu_hot' }], matched: false, platformMatched: false },
  { key: 'bad2', query: 'See https://example.com/x', score: 80, status: 'new', observedAt: '2026-12-27T08:30:00+08:00', sources: [{ source: 'hn' }], matched: false, platformMatched: false },
  { key: 'ok1', query: 'Claude Opus 6', score: 70, status: 'rising', observedAt: '2026-12-27T08:30:00+08:00', sources: [{ source: 'news' }], matched: false, platformMatched: false }
]});
const pb = fc.buildClientPayload(banned);
ok('visible query banned filtered before top20', pb.items.length === 1 && pb.items[0].query === 'Claude Opus 6');
const many = [];
for (let i = 0; i < 30; i++) many.push({ key: 'k' + i, query: '模型' + i, score: 30 + i, status: 'new', observedAt: '2026-12-27T08:30:00+08:00', sources: [{ source: 'hn' }], matched: false, platformMatched: false });
const pm = fc.buildClientPayload(baseDoc({ leadOnly: many }));
ok('top20 limit and stable sort', pm.items.length === 20 && pm.items[0].key === 'k29' && pm.summary.count === 20);
const zhDoc = baseDoc({ leadOnly: [
  { key: 'deepseek新模型发布', query: 'DeepSeek新模型发布', score: 60, status: 'new', observedAt: '2026-12-27T08:30:00+08:00', sources: [{ source: 'baidu_hot' }], matched: false, platformMatched: false },
  { key: 'deepseek新模型上线', query: 'DeepSeek新模型上线', score: 50, status: 'new', observedAt: '2026-12-27T08:30:00+08:00', sources: [{ source: 'baidu_hot' }], matched: false, platformMatched: false }
] });
const pzh = fc.buildClientPayload(zhDoc);
ok('Chinese keys preserved/deduped valid', !!pzh && fc.validClientPayload(pzh) && pzh.items.length === 2 && new Set(pzh.items.map(x => x.key)).size === 2 && /[\u4e00-\u9fff]/.test(pzh.items[0].key), JSON.stringify(pzh && pzh.items));
ok('Chinese key payload passes sync/client validators', decision.validFrontierCandidates(pzh) === true);
const emptyKeyDoc = baseDoc({ leadOnly: [{ key: '', query: '某模型', score: 10, status: 'new', observedAt: '2026-12-27T08:30:00+08:00', sources: [{ source: 'hn' }], matched: false, platformMatched: false }] });
const pek = fc.buildClientPayload(emptyKeyDoc);
ok('empty key hashed valid', !!pek && pek.items.length === 1 && /^[a-z0-9]{16}$/.test(pek.items[0].key) && fc.validClientPayload(pek), JSON.stringify(pek && pek.items));
const collisionDoc = baseDoc({ leadOnly: [
  { key: 'same', query: '模型甲', score: 60, status: 'new', observedAt: '2026-12-27T08:30:00+08:00', sources: [{ source: 'hn' }], matched: false, platformMatched: false },
  { key: 'same', query: '模型乙', score: 50, status: 'new', observedAt: '2026-12-27T08:30:00+08:00', sources: [{ source: 'hn' }], matched: false, platformMatched: false }
] });
const pcoll = fc.buildClientPayload(collisionDoc);
ok('key collision hash-suffixed unique', !!pcoll && pcoll.items.length === 2 && new Set(pcoll.items.map(x => x.key)).size === 2 && fc.validClientPayload(pcoll), JSON.stringify(pcoll && pcoll.items.map(x => x.key)));
ok('empty leadOk is valid empty payload', !!fc.buildClientPayload(baseDoc({ leadOnly: [] })) && fc.buildClientPayload(baseDoc({ leadOnly: [] })).items.length === 0);

// 2) lead failure/old pool must not overwrite
for (const [name, src] of [
  ['lead ok=false', [{ id: 'lead', required: false, ok: false, count: 0, skipped: false, error: 'signals_stale' }]],
  ['lead skipped', [{ id: 'lead', required: false, ok: true, count: 0, skipped: true, error: 'fixture_missing' }]],
  ['lead missing observedAt', [{ id: 'lead', required: false, ok: true, count: 0, skipped: false, error: '' }]]
]) {
  ok('payload null on ' + name, fc.buildClientPayload(baseDoc({ sources: src })) === null);
}
ok('payload null on old schema 1.0', fc.buildClientPayload(baseDoc({ schemaVersion: '1.0' })) === null);
const staleDoc = baseDoc();
staleDoc.sources[1].observedAt = '2026-12-24T00:00:00+08:00';
ok('payload null on stale >48h', fc.buildClientPayload(staleDoc) === null);

// 3) tamper / unknown field rejection
const tampered = JSON.parse(JSON.stringify(p1)); tampered.items[0].query = 'Hacked';
ok('validClientPayload rejects revision tamper', fc.validClientPayload(tampered) === false);
const extra = JSON.parse(JSON.stringify(p1)); extra.items[0].url = 'https://x.example';
ok('validClientPayload rejects unknown/url field', fc.validClientPayload(extra) === false);
ok('validClientPayload rejects bad status', (() => { const x = JSON.parse(JSON.stringify(p1)); x.items[0].status = 'bad'; x.revision = fc.payloadRevision(x); return fc.validClientPayload(x) === false; })());

// 4) merge semantics
const base = { frontier: { frontierRevision: '2.0.1e:2026-12-22.10:aaaaaaaaaaaa', contentHash: 'a'.repeat(64) }, frontierCandidates: p1 };
const rNo = fc.mergeIntoRankings(JSON.parse(JSON.stringify(base)), base.frontier, baseDoc());
ok('merge same candidates no change', !rNo.changed && !rNo.changedFrontier && !rNo.changedCandidates);
const rCand = fc.mergeIntoRankings(JSON.parse(JSON.stringify(base)), base.frontier, baseDoc({ leadOnly: [{ key: 'newkey', query: 'New Model 9', score: 50, status: 'new', observedAt: '2026-12-27T08:30:00+08:00', sources: [{ source: 'hn' }], matched: false, platformMatched: false }] }));
ok('merge candidate-only changes without frontierRevision', rCand.changed && rCand.changedCandidates && !rCand.changedFrontier && rCand.base.frontier.frontierRevision === base.frontier.frontierRevision);
const rBad = fc.mergeIntoRankings(JSON.parse(JSON.stringify(base)), base.frontier, baseDoc({ sources: [{ id: 'lead', ok: false, skipped: false }] }));
ok('merge invalid candidates keeps old', !rBad.changed && rBad.base.frontierCandidates.revision === p1.revision);
const apprNew = { frontierRevision: '2.0.1e:2026-12-23.1:bbbbbbbbbbbb', contentHash: 'b'.repeat(64) };
const rFr = fc.mergeIntoRankings(JSON.parse(JSON.stringify(base)), apprNew, baseDoc());
ok('merge newer frontier updates frontier only', rFr.changedFrontier && !rFr.changedCandidates && rFr.base.frontier === apprNew);

// 5) sync decision
ok('validFrontierCandidates accepts', decision.validFrontierCandidates(p1));
ok('validFrontierCandidates rejects tamper', !decision.validFrontierCandidates(tampered));
ok('shouldUpload candidate-only true even radarDisabled/early-return', decision.shouldUpload({ lastUpdated: '2026-12-27', radarRevision: 'r1', hasRadar: false, frontierRevision: base.frontier.frontierRevision, hasFrontier: true, candidateRevision: p1.revision }, { lastUpdated: '2026-12-27', radarRevision: 'r1', hasRadar: false, frontierRevision: base.frontier.frontierRevision, hasFrontier: true, candidateRevision: 'c'.repeat(64) }) === true);
ok('shouldUpload same candidate false', decision.shouldUpload({ lastUpdated: '2026-12-27', frontierRevision: base.frontier.frontierRevision, hasFrontier: true, candidateRevision: p1.revision }, { lastUpdated: '2026-12-27', frontierRevision: base.frontier.frontierRevision, hasFrontier: true, candidateRevision: p1.revision }) === false);
// candidate-only does not create pending/dispatch in source (static guards)
const syncSrc = fs.readFileSync(path.join(ROOT, 'miniprogram/cloudfunctions/syncRankings/index.js'), 'utf8');
ok('sync has candidate validation/fail-closed/pointer', syncSrc.indexOf('validFrontierCandidates') >= 0 && syncSrc.indexOf('frontierCandidatesRevision') >= 0 && syncSrc.indexOf('恢复云端旧候选失败') >= 0);
ok('sync dispatch keyed only frontier/ranking', /const frontierChanged = !!\(frontierRevision &&/.test(syncSrc) && /const rankingChanged = !!\(cur && cur.lastUpdated/.test(syncSrc));
ok('getRankings returns candidate revision', fs.readFileSync(path.join(ROOT, 'miniprogram/cloudfunctions/getRankings/index.js'), 'utf8').indexOf('frontierCandidatesRevision') >= 0);
const publishSrc = fs.readFileSync(path.join(ROOT, '.github/workflows/frontier-publish.yml'), 'utf8');
ok('publish merges candidates + any_changed', publishSrc.indexOf('mergeIntoRankings') >= 0 && publishSrc.indexOf('candidates_changed') >= 0 && publishSrc.indexOf('any_changed') >= 0);
const updateData = fs.readFileSync(path.join(ROOT, '.github/workflows/update-data.yml'), 'utf8');
ok('update-data preserves frontierCandidates', updateData.indexOf('prev.frontierCandidates') >= 0);

// 6) client source validator/read
const payload = p1;
global.getApp = function () { return { globalData: { cloudRankings: { frontierCandidates: payload } } }; };
const srcPath = path.join(ROOT, 'miniprogram/utils/frontier-source.js');
delete require.cache[require.resolve(srcPath)];
const source = require(srcPath);
const leads = source.getLeadCandidates();
ok('frontier-source reads cloud candidates', leads.source === '云端' && leads.items.length === 2 && leads.observedAt === '2026-12-27T08:30:00+08:00');
global.getApp = function () { return { globalData: { cloudRankings: { frontierCandidates: extra } } }; };
delete require.cache[require.resolve(srcPath)];
ok('frontier-source rejects tampered', require(srcPath).getLeadCandidates().items.length === 0 && require(srcPath).getLeadCandidates().source === 'none');

// 7) page/wxml static + controller
const wxml = fs.readFileSync(path.join(ROOT, 'miniprogram/pages/frontier/frontier.wxml'), 'utf8');
const js = fs.readFileSync(path.join(ROOT, 'miniprogram/pages/frontier/frontier.js'), 'utf8');
ok('wxml radar segment + copy', wxml.indexOf('data-segment="radar"') >= 0 && wxml.indexOf('线索雷达') >= 0 && wxml.indexOf('未经官方回源确认') >= 0 && wxml.indexOf('不代表官方发布') >= 0 && wxml.indexOf('不构成投资建议') >= 0);
ok('wxml radar hides official search/filter/reminder and shows lead stats', /wx:if="\{\{segment !== 'radar'\}\}" class="q-search"/.test(wxml) && /wx:if="\{\{segment === 'feed' && !agentMode\}\}" class="filterbtn/.test(wxml) && /wx:if="\{\{!agentMode && wechatReminderEnabled && wechatTemplateId\}\}" class="reminder-bar feed-end/.test(wxml) && wxml.indexOf('class="lenses"') < 0 && wxml.indexOf('class="pillrow"') < 0 && wxml.indexOf('class="q-subtip"') < 0);
ok('wxml radar hides official statsline and shows lead stats', /wx:if="\{\{segment !== 'radar'\}\}" class="q-statsline"/.test(wxml) && /wx:else class="q-statsline">线索 \{\{leadCount\}\} 条 · 未官方核实/.test(wxml) && /class="q-statsline">来源 \{\{sourceLabel\}\} · 本期 \{\{eventCount\}\} 条 · \{\{productCount\}\} 个产品/.test(wxml));
ok('wxml filter sheet only rendered when opened (not radar-only)', /wx:if="\{\{showFilter\}\}" class="sheet-mask"/.test(wxml) && wxml.indexOf('还没有订阅视角，去「我的」设置') >= 0);
ok('wxml product block explicit elif', wxml.indexOf('wx:elif="{{segment === \'lib\'}}"') >= 0);
const radarTail = wxml.slice(wxml.indexOf('class="lead-list"'), wxml.indexOf('class="q-foot"'));
ok('wxml no external link/copy in radar', wxml.indexOf('class="lead-list"') >= 0 && radarTail.indexOf('bindtap') < 0 && js.indexOf('匹配官方候选（未核实）') >= 0);
ok('js maps status/match/source', js.indexOf('source.getLeadCandidates') >= 0 && js.indexOf('匹配官方候选（未核实）') >= 0 && js.indexOf('新线索') >= 0 && js.indexOf('信号分') === -1);
ok('wxml score label 信号分 / hint 未核实', wxml.indexOf('信号分 {{item.score}}') >= 0 && wxml.indexOf('未核实 · 仅线索') >= 0);
// page controller load via Page stub
let pageCfg = null;
global.Page = function (o) { pageCfg = o; };
global.wx = { getWindowInfo: function () { return { statusBarHeight: 20, windowWidth: 390 }; }, getMenuButtonBoundingClientRect: function () { return { left: 300 }; } };
global.getApp = function () { return { globalData: { cloudRankings: { frontier: { schemaVersion: '2.0.1e', enabled: true, events: [], products: [], contentHash: 'a'.repeat(64), frontierRevision: '2.0.1e:2026-12-22.10:aaaaaaaaaaaa', presets: [], lenses: [] }, frontierCandidates: payload } } }; };
const subPath = path.join(ROOT, 'miniprogram/utils/subscription.js');
delete require.cache[require.resolve(subPath)];
delete require.cache[require.resolve(path.join(ROOT, 'miniprogram/pages/frontier/frontier.js'))];
try {
  require(path.join(ROOT, 'miniprogram/pages/frontier/frontier.js'));
  const inst = Object.assign({ data: JSON.parse(JSON.stringify(pageCfg.data)), setData(patch) { Object.assign(this.data, patch); } }, pageCfg);
  inst.load();
  ok('page load maps lead items', inst.data.leadCount === 2 && inst.data.leadItems.length === 2 && inst.data.leadUpdated === '更新 12-27' && inst.data.leadItems[0].matchLabel === '待核实');
  inst.setData({ segment: 'radar' });
  inst.apply();
  ok('page radar filter/empty state', inst.data.filteredLeads.length === 2 && inst.data.leadEmpty === false);
  inst.setData({ query: 'zzz' }); inst.apply();
  ok('page radar query empty state', inst.data.filteredLeads.length === 0 && inst.data.leadEmpty === true);
} catch (e) {
  ok('page controller runs', false, e && e.stack ? e.stack.split('\n')[0] : String(e));
}
const req = readAll(['miniprogram/pages/frontier/frontier.wxml', 'miniprogram/pages/frontier/frontier.js']);
ok('no GPT/ChatGPT/urls in radar copy', !/gpt|chatgpt|https?:\/\//i.test(req));
function readAll(files) { return files.map(f => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n'); }

if (fail) { console.error('\nFRONTIER_RADAR_CHECK_FAILED ' + fail); process.exit(1); }
console.log('\nFRONTIER_RADAR_CHECK_OK');
