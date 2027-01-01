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

// 4) merge semantics + v2.27 optional lead signals
const sig1 = fc.buildLeadSignals(baseDoc());
ok('lead signals built valid + values', !!sig1 && fc.validLeadSignals(sig1) && sig1.items.qwen435ba3b[0].metric === 'trending_new' && sig1.items.qwen435ba3b[0].value === 1540 && sig1.items.gpt63astra[0].value === 8);
ok('lead candidates payload unchanged 9 keys (old clients safe)', p1.schemaVersion === '1.0' && p1.items.every(function (it) { return Object.keys(it).length === 9 && !('signals' in it); }) && fc.validClientPayload(p1));
const base = { frontier: { frontierRevision: '2.0.1e:2026-12-22.10:aaaaaaaaaaaa', contentHash: 'a'.repeat(64) }, frontierCandidates: p1, frontierLeadSignals: sig1 };
const rNo = fc.mergeIntoRankings(JSON.parse(JSON.stringify(base)), base.frontier, baseDoc());
ok('merge same candidates no change', !rNo.changed && !rNo.changedFrontier && !rNo.changedCandidates && !rNo.changedSignals);
const rCand = fc.mergeIntoRankings(JSON.parse(JSON.stringify(base)), base.frontier, baseDoc({ leadOnly: [{ key: 'newkey', query: 'New Model 9', score: 50, status: 'new', observedAt: '2026-12-27T08:30:00+08:00', sources: [{ source: 'hn' }], matched: false, platformMatched: false }] }));
ok('merge candidate-only changes without frontierRevision', rCand.changed && rCand.changedCandidates && !rCand.changedFrontier && rCand.base.frontier.frontierRevision === base.frontier.frontierRevision);
const rBad = fc.mergeIntoRankings(JSON.parse(JSON.stringify(base)), base.frontier, baseDoc({ sources: [{ id: 'lead', ok: false, skipped: false }] }));
ok('merge invalid candidates keeps old pair', !rBad.changed && rBad.base.frontierCandidates.revision === p1.revision && rBad.base.frontierLeadSignals.revision === sig1.revision);
const apprNew = { frontierRevision: '2.0.1e:2026-12-23.1:bbbbbbbbbbbb', contentHash: 'b'.repeat(64) };
const rFr = fc.mergeIntoRankings(JSON.parse(JSON.stringify(base)), apprNew, baseDoc());
ok('merge newer frontier updates frontier only', rFr.changedFrontier && !rFr.changedCandidates && !rFr.changedSignals && rFr.base.frontier === apprNew);
// signals-only change (same candidate revision): hf value changes 1540 -> 1600
const sigDoc2 = baseDoc(); sigDoc2.leadOnly[1].sources[0].value = 1600;
const rSig = fc.mergeIntoRankings(JSON.parse(JSON.stringify(base)), base.frontier, sigDoc2);
ok('merge signals-only sets changedSignals + changed, candidate rev unchanged', rSig.changed && rSig.changedSignals && !rSig.changedCandidates && rSig.base.frontierCandidates.revision === p1.revision && rSig.base.frontierLeadSignals.items.qwen435ba3b[0].value === 1600);
// no valid signals -> valid empty payload clears old
const noSigDoc = baseDoc(); noSigDoc.leadOnly.forEach(function (r) { r.sources = [{ source: r.sources[0].source }]; });
const rClear = fc.mergeIntoRankings(JSON.parse(JSON.stringify(base)), base.frontier, noSigDoc);
ok('merge valid doc without signals clears old with empty payload', rClear.changed && rClear.changedSignals && Object.keys(rClear.base.frontierLeadSignals.items).length === 0 && fc.validLeadSignals(rClear.base.frontierLeadSignals));
ok('buildClientPayload/buildLeadSignals share invalid gate', fc.buildLeadSignals(baseDoc({ sources: [{ id: 'lead', ok: false }] })) === null && fc.buildLeadSignals(baseDoc({ schemaVersion: '1.0' })) === null && fc.buildLeadSignals(baseDoc({ sources: [{ id: 'lead', ok: true, observedAt: '2026-12-20T08:30:00+08:00' }] })) === null);
// signals validity / rejection
function sigPayload(mut) { const x = JSON.parse(JSON.stringify(sig1)); mut(x); const crypto = require('crypto'); x.revision = crypto.createHash('sha256').update(fc.canonical({ schemaVersion: '1.0', observedAt: x.observedAt, items: x.items })).digest('hex'); return x; }
ok('validLeadSignals accepts empty items', fc.validLeadSignals({ schemaVersion: '1.0', revision: require('crypto').createHash('sha256').update(fc.canonical({ schemaVersion: '1.0', observedAt: sig1.observedAt, items: {} })).digest('hex'), generatedAt: sig1.generatedAt, observedAt: sig1.observedAt, items: {} }));
ok('validLeadSignals strict date + own source keys', !fc.validLeadSignals(sigPayload(function (x) { x.observedAt = '2027-02-30'; })) && !fc.validLeadSignals(sigPayload(function (x) { x.observedAt = '2027-01-01garbage'; })) && !fc.validLeadSignals(sigPayload(function (x) { x.items.qwen435ba3b[0].source = 'toString'; })) && !decision.validFrontierLeadSignals(sigPayload(function (x) { x.observedAt = '2027-02-30'; })) && !decision.validFrontierLeadSignals(sigPayload(function (x) { x.items.qwen435ba3b[0].source = 'toString'; })));
ok('validLeadSignals rejects empty array/string/negative/url/dup/unknown', !fc.validLeadSignals(sigPayload(function (x) { x.items.qwen435ba3b = []; })) && !fc.validLeadSignals(sigPayload(function (x) { x.items.qwen435ba3b[0].value = '1540'; })) && !fc.validLeadSignals(sigPayload(function (x) { x.items.qwen435ba3b[0].value = -1; })) && !fc.validLeadSignals(sigPayload(function (x) { x.items.qwen435ba3b[0].metric = 'http://x'; })) && !fc.validLeadSignals(sigPayload(function (x) { x.items.qwen435ba3b = [x.items.qwen435ba3b[0], x.items.qwen435ba3b[0]]; })) && !fc.validLeadSignals(sigPayload(function (x) { x.extra = 1; })) && !fc.validLeadSignals(sigPayload(function (x) { x.items.qwen435ba3b[0].value = NaN; })));
ok('buildLeadSignals skips bad items + keeps uppercase metric + dedupes', (function () { const d = baseDoc(); d.leadOnly = [{ key: 'mix', query: 'Mix Model', score: 80, status: 'new', observedAt: '2026-12-27T08:30:00+08:00', sources: [{ source: 'hf', metric: 'trendingScore_delta', value: 500.5 }, { source: 'hf', metric: 'trendingScore_delta', value: 500.5 }, { source: 'news', metric: 'items_24h', value: 3 }, { source: 'hn', metric: 'bad metric', value: 1 }, { source: 'github', metric: 'x', value: 'https://bad' }, { source: 'hf', metric: 'trending_new', value: -2 }], matched: false, platformMatched: false }]; const p = fc.buildLeadSignals(d); return !!p && fc.validLeadSignals(p) && p.items.mix.length === 2 && p.items.mix[0].metric === 'trendingScore_delta' && p.items.mix[0].value === 500.5 && p.items.mix[1].metric === 'items_24h'; })());

// 5) sync decision
ok('validFrontierCandidates accepts', decision.validFrontierCandidates(p1));
ok('validFrontierCandidates rejects tamper', !decision.validFrontierCandidates(tampered));
ok('shouldUpload candidate-only true even radarDisabled/early-return', decision.shouldUpload({ lastUpdated: '2026-12-27', radarRevision: 'r1', hasRadar: false, frontierRevision: base.frontier.frontierRevision, hasFrontier: true, candidateRevision: p1.revision }, { lastUpdated: '2026-12-27', radarRevision: 'r1', hasRadar: false, frontierRevision: base.frontier.frontierRevision, hasFrontier: true, candidateRevision: 'c'.repeat(64) }) === true);
ok('shouldUpload same candidate false', decision.shouldUpload({ lastUpdated: '2026-12-27', frontierRevision: base.frontier.frontierRevision, hasFrontier: true, candidateRevision: p1.revision }, { lastUpdated: '2026-12-27', frontierRevision: base.frontier.frontierRevision, hasFrontier: true, candidateRevision: p1.revision }) === false);
// candidate-only does not create pending/dispatch in source (static guards)
const syncSrc = fs.readFileSync(path.join(ROOT, 'miniprogram/cloudfunctions/syncRankings/index.js'), 'utf8');
ok('sync has candidate validation/fail-closed/pointer', syncSrc.indexOf('validFrontierCandidates') >= 0 && syncSrc.indexOf('frontierCandidatesRevision') >= 0 && syncSrc.indexOf('恢复云端旧候选失败') >= 0);
ok('sync has lead signals validation/reconcile/pointer', syncSrc.indexOf('validFrontierLeadSignals') >= 0 && syncSrc.indexOf('reconcileLeadSignals') >= 0 && syncSrc.indexOf('frontierLeadSignalsRevision') >= 0 && syncSrc.indexOf('restore_old_pair') >= 0);
ok('decision validFrontierLeadSignals + reconcile matrix', decision.validFrontierLeadSignals(sig1) && !decision.validFrontierLeadSignals(sigPayload(function (x) { x.items.qwen435ba3b[0].value = -1; })) && decision.reconcileLeadSignals({ candRestored: true, oldSignalsValid: true }) === 'restore_old' && decision.reconcileLeadSignals({ candRestored: true, oldSignalsValid: false }) === 'delete' && decision.reconcileLeadSignals({ candValid: true, hasIncoming: false, oldCandValid: true, oldSignalsValid: true }) === 'delete' && decision.reconcileLeadSignals({ candValid: true, hasIncoming: true, incomingValid: true, oldCandValid: true, oldSignalsValid: true }) === 'keep' && decision.reconcileLeadSignals({ candValid: true, hasIncoming: true, incomingValid: false, oldCandValid: true, oldSignalsValid: true }) === 'restore_old_pair' && decision.reconcileLeadSignals({ candValid: true, hasIncoming: true, incomingValid: false, oldCandValid: false, oldSignalsValid: true }) === 'delete' && decision.reconcileLeadSignals({ candValid: false, hasIncoming: true, incomingValid: true }) === 'delete');
ok('shouldUpload lead signals revision incl empty clear', decision.shouldUpload({ lastUpdated: '2026-12-27', frontierRevision: base.frontier.frontierRevision, hasFrontier: true, candidateRevision: p1.revision, leadSignalsRevision: sig1.revision }, { lastUpdated: '2026-12-27', frontierRevision: base.frontier.frontierRevision, hasFrontier: true, candidateRevision: p1.revision, leadSignalsRevision: 'b'.repeat(64) }) === true && decision.shouldUpload({ lastUpdated: '2026-12-27', frontierRevision: base.frontier.frontierRevision, hasFrontier: true, candidateRevision: p1.revision, leadSignalsRevision: sig1.revision }, { lastUpdated: '2026-12-27', frontierRevision: base.frontier.frontierRevision, hasFrontier: true, candidateRevision: p1.revision, leadSignalsRevision: '' }) === true && decision.shouldUpload({ lastUpdated: '2026-12-27', frontierRevision: base.frontier.frontierRevision, hasFrontier: true, candidateRevision: p1.revision, leadSignalsRevision: sig1.revision }, { lastUpdated: '2026-12-27', frontierRevision: base.frontier.frontierRevision, hasFrontier: true, candidateRevision: p1.revision, leadSignalsRevision: sig1.revision }) === false);
ok('sync dispatch keyed only frontier/ranking', /const frontierChanged = !!\(frontierRevision &&/.test(syncSrc) && /const rankingChanged = !!\(cur && cur.lastUpdated/.test(syncSrc));
ok('getRankings returns candidate + signals revision', (function(){ var g = fs.readFileSync(path.join(ROOT, 'miniprogram/cloudfunctions/getRankings/index.js'), 'utf8'); return g.indexOf('frontierCandidatesRevision') >= 0 && g.indexOf('frontierLeadSignalsRevision') >= 0; })());
const publishSrc = fs.readFileSync(path.join(ROOT, '.github/workflows/frontier-publish.yml'), 'utf8');
ok('publish merges candidates + signals + any_changed', publishSrc.indexOf('mergeIntoRankings') >= 0 && publishSrc.indexOf('changedSignals') >= 0 && publishSrc.indexOf('candidates_changed') >= 0 && publishSrc.indexOf('any_changed') >= 0);
const updateData = fs.readFileSync(path.join(ROOT, '.github/workflows/update-data.yml'), 'utf8');
ok('update-data preserves candidates + lead signals', updateData.indexOf('prev.frontierCandidates') >= 0 && updateData.indexOf('prev.frontierLeadSignals') >= 0);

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
const leadViewPath = path.join(ROOT, 'miniprogram/package-frontier/pages/lead/lead-view.js');
const leadJsPath = path.join(ROOT, 'miniprogram/package-frontier/pages/lead/lead.js');
const leadViewSrc = fs.readFileSync(leadViewPath, 'utf8');
const leadJsSrc = fs.readFileSync(leadJsPath, 'utf8');
const radarTail = wxml.slice(wxml.indexOf('class="lead-list"'), wxml.indexOf('class="q-foot"'));
const radarTap = radarTail.replace(/bindtap="openLead"/g, '');
ok('wxml lead detail tap only (no external link/copy)', wxml.indexOf('class="lead-list"') >= 0 && radarTail.indexOf('bindtap="openLead"') >= 0 && radarTap.indexOf('bindtap') < 0 && !/openURL|navigator|copy|https?:\/\//i.test(radarTail));
ok('wxml lead card concise fields', /data-key="\{\{item\.key\}\}"/.test(radarTail) && /class="lead-q">\{\{item\.title\}\}/.test(radarTail) && /\{\{item\.org\}\}/.test(radarTail) && /class="lead-arrow"/.test(radarTail) && /aria-label="查看线索详情：\{\{item\.title\}\}"/.test(radarTail) && radarTail.indexOf('{{item.query}}') < 0);
const rulesSrc = fs.readFileSync(path.join(ROOT, 'miniprogram/utils/frontier-rules.js'), 'utf8');
ok('js maps status/match/source', js.indexOf('source.getLeadCandidates') >= 0 && (js + leadViewSrc).indexOf('匹配官方候选（未核实）') >= 0 && (js + rulesSrc).indexOf('新线索') >= 0 && js.indexOf('信号分') === -1);
ok('wxml card hint + detail auxiliary score', wxml.indexOf('未核实 · 仅线索') >= 0 && wxml.indexOf('{{item.score}}') < 0 && fs.readFileSync(path.join(ROOT, 'miniprogram/package-frontier/pages/lead/lead.wxml'), 'utf8').indexOf('信号分（辅助）') >= 0);
ok('wxml lead detail page copy', wxml.indexOf('bindtap="openLead"') >= 0 && fs.readFileSync(path.join(ROOT, 'miniprogram/package-frontier/pages/lead/lead.wxml'), 'utf8').indexOf('信号关键词') >= 0);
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
  ok('page lead card concise mapping', inst.data.leadItems[0].title === 'Qwen4-35B-A3B' && inst.data.leadItems[0].org === 'Qwen' && inst.data.leadItems[0].matchLabel === '待核实');
  let nav = '';
  const oldWx = global.wx;
  global.wx = Object.assign({}, oldWx, { navigateTo: function (o) { nav = o.url; } });
  inst.openLead({ currentTarget: { dataset: { key: inst.data.leadItems[0].key } } });
  ok('page openLead navigates encoded key', nav === '/package-frontier/pages/lead/lead?key=' + encodeURIComponent(inst.data.leadItems[0].key));
  global.wx = oldWx;
} catch (e) {
  ok('page controller runs', false, e && e.stack ? e.stack.split('\n')[0] : String(e));
}
const req = readAll(['miniprogram/pages/frontier/frontier.wxml', 'miniprogram/pages/frontier/frontier.js']);
ok('no GPT/ChatGPT/urls in radar copy', !/gpt|chatgpt|https?:\/\//i.test(req));
function readAll(files) { return files.map(f => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n'); }


// 8) v2.26 lead title/detail rules + controller
(function testLeadV226() {
  const rules = require(path.join(ROOT, 'miniprogram/utils/frontier-rules.js'));
  const view = require(leadViewPath);
  const meta = require(path.join(ROOT, 'miniprogram/utils/model-meta.js'));
  ok('lead title repo strips org only hf/github', rules.leadTitle('Qwen/Qwen4-35B-A3B', ['hf']) === 'Qwen4-35B-A3B' && rules.leadOrg('Qwen/Qwen4-35B-A3B', ['hf']) === 'Qwen' && rules.leadTitle('OpenAI/Google', ['news', 'hf']) === 'OpenAI/Google' && rules.leadOrg('OpenAI/Google', ['news', 'hf']) === '');
  ok('lead title slash phrase not split', rules.leadTitle('GPT-5.4 / Claude 4.7', ['news']) === 'GPT-5.4 / Claude 4.7' && rules.leadTitle('DeepSeek/OpenAI 价格对比', ['cn_media']) === 'DeepSeek/OpenAI 价格对比');
  ok('lead title repo adds org context but keeps model for long org', rules.leadTitle('FermionResearch/Neutrino-2', ['hf']) === 'FermionResearch Neutrino-2' && rules.leadTitle('openbmb/MiniCPM-o-5_5', ['hf']) === 'openbmb MiniCPM-o-5_5' && rules.leadTitle('TelegramMessenger/TinyASR', ['hf']) === 'TelegramMessenger TinyASR' && rules.leadTitle('sentence-transformers/all-MiniLM-L6-v2', ['hf']) === 'all-MiniLM-L6-v2' && rules.leadTitle('togethercomputer/Qwen2.5-7B-Instruct', ['hf']) === 'Qwen2.5-7B-Instruct');
  ok('lead title single 20 threshold boundaries', rules.leadTitle('12345678901234567890', ['news']) === '12345678901234567890' && rules.leadTitle('123456789012345678901', ['news']) === '1234567890123456789…' && rules.leadTitle('1234567890123456789012', ['news']) === '1234567890123456789…' && rules.leadTitle('12345678901234567890123', ['news']) === '1234567890123456789…');
  ok('lead title keeps suffix and emoji codepoints', /…-Instruct$/.test(rules.leadTitle('VeryLongModelName-XYZ-Instruct', ['hf'])) && /…-\(High\)$/.test(rules.leadTitle('SomeVeryLongModelName-(High)', ['hf'])) && /…-Thinking-2507$/.test(rules.leadTitle('Qwen3-235B-A22B-Thinking-2507', ['hf'])) && rules.leadTitle('12345678901234567890😀', ['news']) === '1234567890123456789…');
  ok('lead observed date/time +08', rules.leadObserved('2027-01-01').text === '2027-01-01' && rules.leadObserved('2027-01-01').label === '观测日期' && rules.leadObserved('2027-01-01T02:22:00Z').text === '2027-01-01 10:22' && rules.leadObserved('2027-01-01T02:22:00Z').label === '观测时间（北京时间）');
  const dec = view.decorateLead({ key: 'gpt63astra', query: 'Qwen/Qwen4-35B-A3B', score: 89.6, status: 'new', observedAt: '2027-01-01T10:22:00+08:00', sourceIds: ['hf'], sourceLabels: ['Hugging Face'], matched: true, platformMatched: false });
  ok('decorateLead fields concise/honest', dec.title === 'Qwen4-35B-A3B' && dec.org === 'Qwen' && dec.score === 90 && dec.statusLabel === '新线索' && dec.matchLabel === '匹配官方候选（未核实）' && dec.platformLabel === '暂无平台候选匹配' && dec.sourceList.length === 1 && dec.sourceList[0].note.indexOf('Hugging Face') >= 0 && dec.reason.indexOf('公开模型线索') >= 0 && dec.reason.indexOf('信号分') < 0 && dec.signalList.length === 0 && JSON.stringify(dec).indexOf('http') < 0 && JSON.stringify(dec).indexOf('rawValue') < 0 && JSON.stringify(dec).indexOf('metric') < 0);
  ok('model-meta preserves lead key/query', meta.sanitizeVisible({ key: 'gpt63astra', query: 'GPT-6.3 Astra' }).key === 'gpt63astra' && meta.sanitizeVisible({ key: 'gpt63astra', query: 'GPT-6.3 Astra' }).query === 'GPT-6.3 Astra');
})();


// 9) v2.26 lead detail page controller + key stability
(function testLeadDetailController() {
  let cfg = null;
  global.Page = function (o) { cfg = o; };
  delete require.cache[require.resolve(leadJsPath)];
  require(leadJsPath);
  function makePage() { return Object.assign({ data: JSON.parse(JSON.stringify(cfg.data)), setData(p) { Object.assign(this.data, p); } }, cfg); }
  const payload2 = { schemaVersion: '1.0', revision: 'b'.repeat(64), generatedAt: '2026-12-27T09:10:00+08:00', observedAt: '2026-12-27T08:30:00+08:00', items: [{ key: 'gpt63astra', query: 'OpenAI-6.3 Astra', score: 82, status: 'new', observedAt: '2026-12-27T08:30:00+08:00', sourceIds: ['hn'], sourceLabels: ['Hacker News'], matched: true, platformMatched: false }], summary: { count: 1, matched: 1, sources: ['hn'] } };
  global.getApp = function () { return { globalData: { cloudRankings: { frontierCandidates: payload2 } } }; };
  const p = makePage();
  p.onLoad({ key: encodeURIComponent('gpt63astra') });
  ok('lead page loads by key with sanitized key kept', p.data.lead && p.data.lead.key === 'gpt63astra' && p.data.lead.title === 'OpenAI-6.3 Astra' && p.data.lead.score === 82 && p.data.lead.matchLabel === '匹配官方候选（未核实）' && p.data.lead.matched === true && p.data.lead.platformLabel === '暂无平台候选匹配' && p.data.lead.sourceList[0].label === 'Hacker News');
  const p2 = makePage(); p2.onLoad({ key: 'nope' });
  ok('lead page missing key -> notFound', p2.data.notFound === true && !p2.data.lead && !p2.data.unavailable);
  const p3 = makePage(); global.getApp = function () { return { globalData: { cloudRankings: {} } }; }; p3.onLoad({ key: 'gpt63astra' });
  ok('lead page cloud not ready -> unavailable', p3.data.unavailable === true && p3.data.notFound === false);
  const p4 = makePage(); p4.onLoad({ key: '%E0%A4%A' });
  ok('lead page malformed key does not throw', p4.data.notFound === true || p4.data.unavailable === true);
  const rawPayload = { schemaVersion: '1.0', revision: 'c'.repeat(64), generatedAt: '2026-12-27T09:10:00+08:00', observedAt: '2026-12-27T08:30:00+08:00', items: [{ key: 'gpt63astra', query: 'GPT-6.3 Astra', score: 82, status: 'new', observedAt: '2026-12-27T08:30:00+08:00', sourceIds: ['hn'], sourceLabels: ['Hacker News'], matched: false, platformMatched: false }], summary: { count: 1, matched: 0, sources: ['hn'] } };
  global.getApp = function () { return { globalData: { cloudRankings: { frontierCandidates: rawPayload } } }; };
  delete require.cache[require.resolve(srcPath)];
  const got = require(srcPath).getLeadCandidates();
  ok('frontier-source keeps key/query unmodified', got.source === '云端' && got.items.length === 1 && got.items[0].key === 'gpt63astra' && got.items[0].query === 'GPT-6.3 Astra');
  // client optional lead signals
  global.getApp = function () { return { globalData: { cloudRankings: { frontierCandidates: p1, frontierLeadSignals: sig1 } } }; };
  delete require.cache[require.resolve(srcPath)];
  const srcMod = require(srcPath);
  const gs = srcMod.getLeadSignals();
  ok('client getLeadSignals reads optional valid payload', gs.source === '云端' && gs.items.qwen435ba3b && gs.items.qwen435ba3b[0].value === 1540 && gs.items.gpt63astra[0].metric === 'stories_24h');
  global.getApp = function () { return { globalData: { cloudRankings: { frontierCandidates: p1, frontierLeadSignals: sigPayload(function (x) { x.items.qwen435ba3b[0].value = -1; }) } } }; };
  delete require.cache[require.resolve(srcPath)];
  ok('client getLeadSignals rejects invalid -> none', require(srcPath).getLeadSignals().source === 'none');
  global.getApp = function () { return { globalData: { cloudRankings: { frontierCandidates: p1, frontierLeadSignals: sigPayload(function (x) { x.observedAt = '2027-02-30'; }) } } }; };
  delete require.cache[require.resolve(srcPath)];
  ok('client getLeadSignals rejects bad calendar date', require(srcPath).getLeadSignals().source === 'none');
  global.getApp = function () { return { globalData: { cloudRankings: { frontierCandidates: p1, frontierLeadSignals: sigPayload(function (x) { x.items.qwen435ba3b[0].source = 'toString'; }) } } }; };
  delete require.cache[require.resolve(srcPath)];
  ok('client getLeadSignals rejects inherited source', require(srcPath).getLeadSignals().source === 'none');
  global.getApp = function () { return { globalData: { cloudRankings: { frontierCandidates: p1 } } }; };
  delete require.cache[require.resolve(srcPath)];
  ok('client getLeadSignals absent -> none (old cloud fallback)', require(srcPath).getLeadSignals().source === 'none' && Object.keys(require(srcPath).getLeadSignals().items).length === 0);
  // v2.27 signals formatting + detail decorate + card mapping
  const view2 = require(leadViewPath);
  const d1 = view2.decorateLead({ key: 'qwen435ba3b', query: 'Qwen/Qwen4-35B-A3B', score: 100, status: 'observing', observedAt: '2027-01-01T10:22:00+08:00', sourceIds: ['hf', 'openrouter'], sourceLabels: ['Hugging Face', 'OpenRouter'], matched: false, platformMatched: false }, [{ source: 'openrouter', metric: 'new_model', value: 1 }, { source: 'hf', metric: 'trending_new', value: 594 }]);
  ok('decorateLead signals sort/labels/explain/value', d1.signalList.length === 2 && d1.signalList[0].name === 'Hugging Face · 趋势分' && d1.signalList[0].valueText === '594' && d1.signalList[0].explain.indexOf('trendingScore') >= 0 && d1.signalList[1].name === 'OpenRouter · 新上架模型' && d1.signalList[1].valueText === '' && d1.signalList[1].id === 'openrouter:new_model:1' && d1.reason.indexOf('公开信号：Hugging Face · 趋势分 594') >= 0 && d1.reason.indexOf('多源') >= 0 && d1.conclusion.indexOf('多源信号（Hugging Face、OpenRouter）') >= 0 && d1.confLabel === '多源' && d1.care.indexOf('多源') >= 0 && d1.unconfirmed.length === 3 && d1.lensList.length === 3 && d1.nextStep.indexOf('不提供关注或订阅') >= 0 && JSON.stringify(d1).indexOf('http') < 0);
  const d2 = view2.decorateLead({ key: 'k', query: 'Model X', score: 10, status: 'new', observedAt: '2027-01-01', sourceIds: ['cn_media'], sourceLabels: ['量子位'], matched: false, platformMatched: false });
  ok('decorateLead no signals -> empty signalList + fact reason', Array.isArray(d2.signalList) && d2.signalList.length === 0 && d2.reason.indexOf('公开讨论或媒体报道出现提及') >= 0 && d2.reason.indexOf('信号明细暂缺') < 0 && d2.orgInTitle === false);
  const d3 = view2.decorateLead({ key: 'k2', query: 'Model Y', score: 10, status: 'new', observedAt: '2027-01-01', sourceIds: ['ranking_diff'], sourceLabels: ['榜单变化'], matched: false, platformMatched: false }, [{ source: 'ranking_diff', metric: 'new_top20', value: 16 }, { source: 'ranking_diff', metric: 'new_top20', value: 5 }, { source: 'ranking_diff', metric: 'rising', value: 4 }, { source: 'ranking_diff', metric: 'new_model', value: 1 }]);
  ok('decorateLead duplicate source+metric values unique ids + ranking formats', d3.signalList.length === 3 && d3.signalList[0].id === 'ranking_diff:new_top20:16' && d3.signalList[1].id === 'ranking_diff:new_top20:5' && d3.signalList[0].valueText === '第 16 位' && d3.signalList[2].id === 'ranking_diff:rising:4' && d3.signalList[2].valueText === '+4 位' && new Set(d3.signalList.map(function (x) { return x.id; })).size === d3.signalList.length);
  const d4 = view2.decorateLead({ key: 'k3', query: 'Model Z', score: 10, status: 'new', observedAt: '2027-01-01', sourceIds: ['hf'], sourceLabels: ['Hugging Face'], matched: false, platformMatched: false }, [{ source: 'hf', metric: 'trendingScore_delta', value: 500.5 }]);
  ok('decorateLead uppercase metric delta', d4.signalList[0].name === 'Hugging Face · 趋势分日增' && d4.signalList[0].valueText === '+500.5' && d4.reason.indexOf('共 1 条') < 0);
  // detail page load with signals fixture
  global.getApp = function () { return { globalData: { cloudRankings: { frontierCandidates: p1, frontierLeadSignals: sig1 } } }; };
  const p5 = makePage();
  p5.onLoad({ key: encodeURIComponent(p1.items[0].key) });
  ok('lead page decorates signals fixture', p5.data.lead && p5.data.lead.signalList.length === 1 && p5.data.lead.signalList[0].name === 'Hugging Face · 趋势分' && p5.data.lead.signalList[0].valueText === '1540' && p5.data.lead.reason.indexOf('公开信号：Hugging Face · 趋势分 1540') >= 0 && p5.data.lead.conclusion.indexOf('Hugging Face 公开趋势出现模型仓库') >= 0 && p5.data.lead.lensList.length === 3);
  // frontier card with signals fixture
  global.getApp = function () { return { globalData: { cloudRankings: { frontier: { schemaVersion: '2.0.1e', enabled: true, events: [], products: [], contentHash: 'a'.repeat(64), frontierRevision: '2.0.1e:2026-12-22.10:aaaaaaaaaaaa', presets: [], lenses: [] }, frontierCandidates: p1, frontierLeadSignals: sig1 } } }; };
  delete require.cache[require.resolve(path.join(ROOT, 'miniprogram/pages/frontier/frontier.js'))];
  let pageCfg2 = null; global.Page = function (o) { pageCfg2 = o; };
  require(path.join(ROOT, 'miniprogram/pages/frontier/frontier.js'));
  const inst2 = Object.assign({ data: JSON.parse(JSON.stringify(pageCfg2.data)), setData(p) { Object.assign(this.data, p); } }, pageCfg2);
  inst2.load();
  const qItem = inst2.data.leadItems.filter(function (x) { return x.key === 'qwen435ba3b'; })[0];
  ok('frontier card maps signals name/value + orgInTitle', qItem && qItem.title === 'Qwen4-35B-A3B' && qItem.orgInTitle === true && qItem.signalName === 'Hugging Face · 趋势分' && qItem.signalVal === '1540' && inst2.data.leadItems.filter(function (x) { return x.key === 'gpt63astra'; })[0].signalName === 'Hacker News · 24h 讨论');
    ok('frontier leadGroups grouped + search rebuilds groups', (function () { var g0 = inst2.data.leadGroups || []; var okg = g0.length === 2 && g0[0].id === 'model' && g0[0].count === 1 && g0[1].id === 'industry' && g0[1].count === 1; inst2.setData({ query: 'Qwen' }); inst2.apply(); var g1 = inst2.data.leadGroups || []; var okq = g1.length === 1 && g1[0].items.length === 1 && g1[0].items[0].key === 'qwen435ba3b'; inst2.setData({ query: 'zzzz' }); inst2.apply(); var okz = inst2.data.leadEmpty === true && inst2.data.leadGroups.length === 0; inst2.setData({ query: '' }); inst2.apply(); return okg && okq && okz; })());
  ok('frontier card no signals rows blank (old cloud)', (function () { global.getApp = function () { return { globalData: { cloudRankings: { frontierCandidates: p1 } } }; }; delete require.cache[require.resolve(path.join(ROOT, 'miniprogram/pages/frontier/frontier.js'))]; let c = null; global.Page = function (o) { c = o; }; require(path.join(ROOT, 'miniprogram/pages/frontier/frontier.js')); const i = Object.assign({ data: JSON.parse(JSON.stringify(c.data)), setData(p) { Object.assign(this.data, p); } }, c); i.load(); return i.data.leadItems.every(function (x) { return x.signalName === '' && x.signalVal === ''; }); })());
})();


// 10) v2.28 product brief: categories, oss lens, multi/old fallback, copy/goBack
(function testLeadBriefV228() {
  const rules = require(path.join(ROOT, 'miniprogram/utils/frontier-rules.js'));
  const view = require(leadViewPath);
  function brief(ids, sigs, labels, status) { return rules.leadBrief({ sourceIds: ids, sourceLabels: labels || [], status: status || 'observing' }, sigs || []); }
  const bHf = brief(['hf'], [{ source: 'hf', metric: 'trending_new', value: 563 }], ['Hugging Face']);
  const bHeat = brief(['hf'], [{ source: 'hf', metric: 'trendingScore_delta', value: 500 }], ['Hugging Face'], 'rising');
  const bOr = brief(['openrouter'], [{ source: 'openrouter', metric: 'new_model', value: 1 }], ['OpenRouter'], 'new');
  const bGen = brief(['hf'], [], ['Hugging Face']);
  const bOss = brief(['github'], [{ source: 'github', metric: 'new_repo_stars_24h', value: 88 }], ['GitHub']);
  const bRank = brief(['ranking_diff'], [{ source: 'ranking_diff', metric: 'new_top20', value: 12 }], ['榜单变化']);
  const bDisc = brief(['hn'], [{ source: 'hn', metric: 'stories_24h', value: 8 }], ['Hacker News']);
  const bInd = brief(['baidu_hot'], [{ source: 'baidu_hot', metric: 'baidu_hot_rank', value: 16 }], ['百度热搜']);
  const bOther = brief(['mystery'], [], ['未知']);
  ok('leadBrief categories deterministic', bHf.kind === 'model_hf' && bHf.catLabel === '模型线索' && bHf.bucket === 'model' && bHeat.kind === 'model_heat' && bHeat.catLabel === '趋势分上升' && bOr.kind === 'model_openrouter' && bGen.kind === 'model_generic' && bOss.kind === 'oss' && bOss.catLabel === '开源项目' && bRank.kind === 'ranking' && bRank.catLabel === '名次变化' && bDisc.kind === 'discussion' && bDisc.bucket === 'industry' && bInd.kind === 'industry' && bOther.kind === 'other' && bOther.catLabel === '公开信号');
  ok('leadBrief signals filtered by sourceIds', brief(['hf'], [{ source: 'openrouter', metric: 'new_model', value: 1 }], ['Hugging Face']).kind === 'model_generic');
  ok('leadBrief facts neutral/accurate + single pending', bHf.fact === 'Hugging Face 公开趋势出现模型仓库' && bGen.fact === '公开模型线索（信号明细暂缺）' && bOr.fact === 'OpenRouter 公开列表出现模型标识' && bHeat.fact === 'Hugging Face 趋势分日增' && bOss.fact === 'GitHub 公开搜索出现仓库信号' && bRank.fact === '公开名次数据出现变化' && bInd.fact === '百度热搜公开榜出现相关词条' && bOther.fact === '公开信号雷达出现新动态' && [bHf,bHeat,bOr,bGen,bOss,bRank,bDisc,bInd,bOther].every(function(b){ return (b.care.match(/待确认/g) || []).length === 1; }) && [bHf,bGen,bOr,bHeat,bOss,bRank,bInd,bOther].every(function(b){ return b.care.indexOf('尚未官方发布') < 0 && b.care.indexOf('很快') < 0 && b.care.indexOf('新仓') < 0; }));
  const bMulti = brief(['hf', 'baidu_hot'], [{ source: 'hf', metric: 'trending_new', value: 200 }, { source: 'baidu_hot', metric: 'baidu_hot_rank', value: 9 }], ['Hugging Face', '百度热搜']);
  ok('leadBrief multi-source priority + single pending', bMulti.kind === 'model_hf' && bMulti.confLabel === '多源' && bMulti.fact === '多源信号：Hugging Face、百度热搜' && bMulti.care.indexOf('多源') >= 0 && (bMulti.care.match(/待确认/g) || []).length === 1);
  const itOss = { key: 'g', query: 'acme/agent-kit', score: 66, status: 'new', observedAt: '2027-01-01T10:22:00+08:00', sourceIds: ['github'], sourceLabels: ['GitHub'], matched: false, platformMatched: false };
  const dOss = view.decorateLead(itOss, [{ source: 'github', metric: 'new_repo_stars_24h', value: 88 }]);
  ok('decorateLead oss explicit lens + formats', dOss.cat === 'oss' && dOss.catLabel === '开源项目' && dOss.conclusion.indexOf('GitHub 出现仓库信号') >= 0 && dOss.lensList.length === 3 && dOss.lensList[0].text.indexOf('开源项目线索') >= 0 && dOss.lensList[1].text.indexOf('许可证') >= 0 && dOss.lensList[1].text.indexOf('维护活跃度') >= 0 && dOss.signalList[0].name === 'GitHub · 新库 Star' && dOss.signalList[0].valueText === '88' && dOss.reason.indexOf('信号分') < 0 && dOss.reason.indexOf('状态') < 0 && dOss.reason.indexOf('公开信号：GitHub · 新库 Star 88（单源）') >= 0);
  const dRank = view.decorateLead({ key: 'r', query: 'RankModel', score: 55, status: 'new', observedAt: '2027-01-01', sourceIds: ['ranking_diff'], sourceLabels: ['榜单变化'], matched: false, platformMatched: false }, [{ source: 'ranking_diff', metric: 'new_top20', value: 12 }]);
  ok('decorateLead ranking semantics + review list', dRank.signalList[0].name === '榜单变化 · 新进前20' && dRank.signalList[0].valueText === '第 12 位' && dRank.unconfirmed.indexOf('是否正式发布或上架') < 0 && dRank.confirmSignals.indexOf('公开榜单收录或评测') < 0 && dRank.nextStep.indexOf('不提供关注或订阅') >= 0 && dRank.lensList.every(function(x){ return x.text.indexOf('投资建议') < 0 || x.name === '投资人'; }));
  const dGen = view.decorateLead({ key: 'x', query: 'Old HF Model', score: 10, status: 'observing', observedAt: '2027-01-01', sourceIds: ['hf'], sourceLabels: ['Hugging Face'], matched: false, platformMatched: false });
  ok('decorateLead old cloud no signals fact-only reason', dGen.signalList.length === 0 && dGen.reason === '公开模型线索（信号明细暂缺）。' && dGen.reason.split('信号明细暂缺').length === 2 && dGen.conclusion.indexOf('公开模型线索') >= 0 && dGen.care.indexOf('待确认') >= 0);
  // copyQuery/goBack behavior with mocked wx/stack
  let copied = '', toast = '', nav = '', switched = '';
  const oldWx2 = global.wx, oldGetPages = global.getCurrentPages, oldGetApp = global.getApp;
  global.wx = Object.assign({}, oldWx2, { setClipboardData: function (o) { copied = o.data; if (o.success) o.success({}); }, showToast: function (o) { toast = o.title; }, navigateBack: function () { nav = 'back'; }, switchTab: function (o) { switched = o.url; } });
  const appMock = { globalData: {} };
  global.getApp = function () { return appMock; };
  global.getCurrentPages = function () { return [{}, {}]; };
  global.Page = function (o) { global.__leadCfg = o; };
  delete require.cache[require.resolve(leadJsPath)]; require(leadJsPath);
  function mkP(lead) { return Object.assign({}, global.__leadCfg, { data: { lead: lead || null }, setData(p) { Object.assign(this.data, p); } }); }
  const pc = mkP({ query: 'FermionResearch/Neutrino-2' });
  pc.copyQuery();
  ok('copyQuery copies query only, no extra toast', copied === 'FermionResearch/Neutrino-2' && toast === '' && nav === '');
  const pc2 = mkP(null); pc2.copyQuery();
  ok('copyQuery empty guard', copied === 'FermionResearch/Neutrino-2' && toast === '暂无可复制关键词');
  // copy fail callback + missing clipboard
  let toast2 = '';
  global.wx = Object.assign({}, global.wx, { setClipboardData: function (o) { if (o.fail) o.fail({}); }, showToast: function (o) { toast2 = o.title; } });
  pc.copyQuery();
  ok('copyQuery fail callback toast', toast2 === '复制失败，请手动复制');
  let toast3 = '';
  global.wx = Object.assign({}, global.wx, { setClipboardData: undefined, showToast: function (o) { toast3 = o.title; } });
  pc.copyQuery();
  ok('copyQuery missing clipboard toast', toast3 === '复制失败，请手动复制');
  global.wx = Object.assign({}, global.wx, { setClipboardData: function (o) { copied = o.data; if (o.success) o.success({}); }, navigateBack: function () { nav = 'back'; }, switchTab: function (o) { switched = o.url; }, showToast: function (o) { toast = o.title; } });
  pc.goBack(); ok('goBack stack>1 navigateBack', nav === 'back' && switched === '');
  global.getCurrentPages = function () { return [{}]; };
  pc.goBack(); ok('goBack deep-link fallback switchTab + radar flag', switched === '/pages/frontier/frontier' && appMock.globalData.frontierRadar === true);
  // frontier onShow consumes frontierRadar flag and clears it (mocked app/wx)
  const flagApp = { globalData: { frontierRadar: true, launch: null } };
  global.getApp = function () { return flagApp; };
  global.wx = Object.assign({}, oldWx2, { setTabBarStyle: function () {}, setTabBarItem: function () {}, showToast: function () {}, cloud: { callFunction: function (o) { if (o && o.fail) o.fail({}); } } });
  global.Page = function (o) { global.__frCfg = o; };
  delete require.cache[require.resolve(path.join(ROOT, 'miniprogram/pages/frontier/frontier.js'))];
  require(path.join(ROOT, 'miniprogram/pages/frontier/frontier.js'));
  const frInst = Object.assign({}, global.__frCfg, { data: JSON.parse(JSON.stringify(global.__frCfg.data)), setData(p) { Object.assign(this.data, p); } });
  try { frInst.onShow(); } catch (e) {}
  ok('frontier onShow consumes frontierRadar into radar segment', frInst.data.segment === 'radar' && flagApp.globalData.frontierRadar === false);
  global.wx = oldWx2; global.getCurrentPages = oldGetPages; global.getApp = oldGetApp;
})();

if (fail) { console.error('\nFRONTIER_RADAR_CHECK_FAILED ' + fail); process.exit(1); }
console.log('\nFRONTIER_RADAR_CHECK_OK');
