#!/usr/bin/env node
/* v2.1 frontier gate: --phase=b (schema/hash/seed) | --phase=c (5 strict cards + 15 products) */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const MP = path.join(ROOT, 'miniprogram');
const APPR = path.join(ROOT, 'pipeline', 'frontier.approved.json');
const LOCAL = path.join(MP, 'data', 'frontier.js');
const { verifyHash } = require(path.join(ROOT, 'scripts', 'lib', 'frontier-hash.js'));
const rules = require(path.join(MP, 'utils', 'frontier-rules.js'));
const source = require(path.join(MP, 'utils', 'frontier-source.js'));

function arg(n, d) { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : d; }
const phaseArg = process.argv.filter(function (x) { return x.indexOf('--phase=') === 0; })[0];
const phase = phaseArg ? phaseArg.split('=')[1] : arg('--phase', 'c');
let fail = 0;
function ok(m) { console.log('OK   ' + m); }
function bad(m) { fail++; console.error('FAIL ' + m); }
function assert(c, m) { c ? ok(m) : bad(m); }

const d = JSON.parse(fs.readFileSync(APPR, 'utf8'));
const local = require(LOCAL);
const localSize = fs.statSync(LOCAL).size;
function ev(id) { return (d.events || []).filter(function (e) { return e.id === id; })[0]; }
function prod(id) { return (d.products || []).filter(function (p) { return p.id === id; })[0]; }
function urlAllowed(u) {
  if (!u || typeof u !== 'string') return false;
  if (/^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(\/(releases\/tag\/[^/]+|issues\/\d+|security\/advisories\/GHSA-[A-Za-z0-9-]+|blob\/[0-9a-f]{40}\/.+|commit\/[0-9a-f]{40}))?$/.test(u)) return true;
  if (/^https:\/\/cdn\.jsdelivr\.net\/gh\/zzzl0805\/ai-model-rankings@v\d{4}-\d{2}-\d{2}\/rankings\.json$/.test(u)) return true;
  if (/^https:\/\/help\.openai\.com\/en\/articles\/9624314-model-release-notes$/.test(u)) return true;
  if (/^https:\/\/cloud\.google\.com\/blog\/products\/ai-machine-learning\/gemini-omni-1-2-flash-generally-available$/.test(u)) return true;
  if (/^https:\/\/blog\.google\/innovation-and-ai\/models-and-research\/gemini-models\/gemini-4-carbon-now-available\/$/.test(u)) return true;
  if (/^https:\/\/www\.minimax\.io\/blog\/m4$/.test(u)) return true;
  if (/^https:\/\/www\.anthropic\.com\/claude-fable-and-mythos-5-2$/.test(u)) return true;
  if (/^https:\/\/openai\.com\/index\/meet-skydive\/?$/.test(u)) return true;
  if (/^https:\/\/blog\.google\/innovation-and-ai\/models-and-research\/gemini-models\/gemini-live-duplex-1\/?$/.test(u)) return true;
  if (/^https:\/\/api-docs\.deepseek\.com\/news\/news261214\/?$/.test(u)) return true;
  if (/^https:\/\/claude\.com\/changelog\/claude-duet-out-of-research-preview\/?$/.test(u)) return true;
  if (/^https:\/\/deepmind\.google\/models\/model-cards\//.test(u)) return true;
  if (/^https:\/\/platform\.minimax\.io\/docs\/release-notes\/models$/.test(u)) return true;
  if (/^https:\/\/(simonwillison\.net|siliconangle\.com)\//.test(u)) return true;
  return false;
}
function scanForbidden(label, text) {
  const hits = [];
  [/复制官方地址/, /官方地址/, /投资层/, /待补/, /演示数据/, /user-authorized-experience/, /开发者工具/, /下载地址/, /安装包/].forEach(function (re) {
    if (re.test(text)) hits.push(String(re));
  });
  assert(hits.length === 0, label + ' 无旧文案/占位' + (hits.length ? '：' + hits.join(',') : ''));
}
function validateSchema() {
  assert(d.schemaVersion === '2.0.1e', 'schemaVersion=2.0.1e');
  assert(d.hashAlgorithm === 'sha256-canonical-json-v1', 'hashAlgorithm');
  assert(/^[0-9a-f]{64}$/.test(d.contentHash || ''), 'contentHash 64hex');
  assert(verifyHash(d), 'contentHash 可重算');
  assert(d.frontierRevision && d.frontierRevision.indexOf('2.0.1e:') === 0, 'frontierRevision');
  assert(d.enabled === true, 'enabled=true');
  assert(d.research && d.research.basis === 'synthetic_evidence_anchored' && d.research.realInterviews === 0, 'research synthetic/realInterviews=0');
  assert(Array.isArray(d.presets) && d.presets.length === 2, '2 presets');
  assert(d.presets.map(function (p) { return p.id; }).join(',') === 'try_new,select_launch', 'preset ids try_new,select_launch');
  assert(Array.isArray(d.lenses) && d.lenses.length === 3, '3 lenses');
  assert(local.schemaVersion === d.schemaVersion && local.contentHash === d.contentHash && local.frontierRevision === d.frontierRevision, 'local seed top-level matches approved');
  assert(source.validFrontier(local) === true, 'client validFrontier(seed)=true (5 events)');
  assert(localSize <= 40 * 1024, 'local seed <=40KB (' + localSize + ')');
  assert((local.events || []).length === (d.events || []).length && (local.products || []).length === (d.products || []).length, 'local seed event/product counts');
  assert((local.events || []).every(function (e) { return !e.verificationLog && e.whySignature; }) && (local.products || []).every(function (p) { return !p.verificationLog; }), 'local seed slim + whySignature');
  assert(d.tombstones && d.tombstones.evt_gemini4 && d.tombstones.prod_deepseek && d.tombstones.evt_gemini4_price, 'tombstones old/new');
  assert(d.events.every(function (e) { return !e.investorNotes; }) && d.products.every(function (p) { return !p.investorNotes; }), 'no old investorNotes');
  assert(d.events.every(function (e) { return !/投资层/.test(e.title || '') && !/投资层/.test(e.whyZh || ''); }), 'no investment layer copy');
  assert(d.events.every(function (e) { return !['evt_gemini4_price','evt_kimi_k3_1','evt_deepseek_v4_1','evt_glm_5_3','evt_orca_repo','evt_vllm_cve','evt_llama_regression','evt_mcp_spec'].includes(e.id); }), 'old 9 events not in feed');
}
function validateContent() {
  assert((d.events || []).length === 5, '5 events');
  assert((d.products || []).length === 15, '15 products');
  assert(d.events.every(function (e) { return e.contentStatus === 'verified' && e.verificationLevel === 'primary' && e.verifiedAt; }), 'events primary verified');
  const lenses = d.lenses;
  const gen = d.events.filter(function (e) { return rules.visibleInLens(e, 'generalist', 'try_new', 'feed', lenses); }).length;
  const eng = d.events.filter(function (e) { return rules.visibleInLens(e, 'engineer', 'select_launch', 'feed', lenses); }).length;
  const inv = d.events.filter(function (e) { return rules.visibleInLens(e, 'investor', 'all', 'feed', lenses); }).length;
  assert(gen === 2, 'generalist visible 2 (' + gen + ')');
  assert(eng === 2, 'engineer visible 2 (' + eng + ')');
  assert(inv === 1, 'investor visible 1 (' + inv + ')');
  assert(gen + eng + inv === 5, 'visible 5');
  assert(ev('evt_gpt63_astra') && ev('evt_openai_skydive') && ev('evt_gemini_live_duplex_1') && ev('evt_deepseek_v41_flash_1214') && ev('evt_claude_duet_ga'), '5 expected event ids');
  assert(d.events.every(function (e) {
    if (e.audience.indexOf('generalist') >= 0) return e.what && e.howToTry && e.limits;
    if (e.audience.indexOf('engineer') >= 0) return e.what && e.env;
    if (e.audience.indexOf('investor') >= 0) return e.claimType === 'inference' && e.marketSignal && e.marketSignal.entity && e.marketSignal.metric && e.marketSignal.value && e.marketSignal.period && e.marketSignal.basis && e.marketSignal.sourceUrl;
    return false;
  }), 'capability/marketSignal required fields');
  assert(ev('evt_claude_duet_ga').audience.indexOf('investor') >= 0, 'Duet investor lens');
  assert(d.events.every(function (e) { return e.whyFrontier && e.whatsNew && e.unique; }), 'whyFrontier/whatsNew/unique fields');
  assert(ev('evt_claude_duet_ga').investorLogic, 'investorLogic for market signal');
  assert(!!(ev('evt_gpt63_astra').secondaryEvidence && ev('evt_gpt63_astra').secondaryEvidence.length >= 1), 'GPT-6.3 secondary evidence');
  d.events.forEach(function (e) {
    assert(e.evidenceSource && urlAllowed(e.evidenceSource.url), e.id + ' source URL allowlist');
    assert(e.verificationLog && e.verificationLog.sourceUrl && e.verificationLog.quote, e.id + ' primary source/quote');
    assert(e.whySignature && e.whySignature.indexOf('AI 辅助整理') >= 0, e.id + ' AI-assisted signature');
    (e.secondaryEvidence || []).forEach(function (se) { assert(urlAllowed(se.url), e.id + ' secondary URL allowlist ' + se.url); });
    assert(!/apps\.apple\.com|play\.google\.com|\.apk|\.dmg|\.exe|\/download|\/install/i.test(e.evidenceSource.url || ''), e.id + ' no distribution URL');
  });
  const gpt = ev('evt_gpt63_astra');
  assert(gpt.publishedAt === '2026-12-11' && gpt.evidenceSource.url === 'https://help.openai.com/en/articles/9624314-model-release-notes', 'GPT-6.3 official date/source');
  const skydive = ev('evt_openai_skydive');
  assert(skydive.publishedAt === '2026-12-14' && skydive.evidenceSource.url === 'https://openai.com/index/meet-skydive/', 'Skydive date/source');
  const geminiLive = ev('evt_gemini_live_duplex_1');
  assert(geminiLive.publishedAt === '2026-12-16' && geminiLive.evidenceSource.url === 'https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-live-duplex-1/', 'Gemini Live date/source');
  const ds = ev('evt_deepseek_v41_flash_1214');
  assert(ds.publishedAt === '2026-12-14' && ds.evidenceSource.url === 'https://api-docs.deepseek.com/news/news261214/', 'DeepSeek date/source');
  assert(ds.cnAvailability && ds.cnAvailability.mode === 'api', 'DeepSeek domestic API');
  const duet = ev('evt_claude_duet_ga');
  assert(duet.marketSignal && duet.marketSignal.sourceUrl === 'https://claude.com/changelog/claude-duet-out-of-research-preview', 'Duet market signal');
  assert((d.products || []).filter(function (p) { return p.productDetail === true; }).length === 5, '5 productDetail=true');
  assert((d.products || []).filter(function (p) { return p.productDetail === false; }).length === 10, '10 data-only products');
  assert(new Set(d.products.map(function (p) { return p.entityId; })).size === 15, '15 unique product entityIds');
  const orca = prod('prod_orca');
  assert(orca && !orca.officialUrl && orca.repoUrl === 'https://github.com/stablyai/orca', 'Orca repo facts only');
  // product quotes use correct currency
  d.products.forEach(function (p) {
    if (p.verificationLevel === 'snapshot' && p.verificationLog && p.verificationLog.quote) {
      const q = p.verificationLog.quote;
      if (p.price && p.price.currency === 'USD') assert(q.indexOf('$') >= 0 && q.indexOf('CNY') < 0, p.id + ' snapshot quote USD');
      if (p.price && p.price.currency === 'CNY') assert(q.indexOf('¥') >= 0, p.id + ' snapshot quote CNY');
    }
  });
  ['pages/frontier/frontier.wxml', 'package-frontier/pages/event/event.wxml', 'package-frontier/pages/product/product.wxml', 'package-frontier/pages/weekly/weekly.wxml'].forEach(function (rel) {
    const t = fs.readFileSync(path.join(MP, rel), 'utf8');
    scanForbidden(rel, t);
  });
  const fw = fs.readFileSync(path.join(MP, 'pages/frontier/frontier.wxml'), 'utf8');
  assert(fw.indexOf('完整产品库') >= 0 && fw.indexOf('openLibrary') >= 0, 'frontier product library entry');
  assert(fw.indexOf('投资人仅展示市场信号') >= 0, 'investor market signal disclosure');
}
validateSchema();
if (phase === 'c') validateContent();
else console.log('phase=b: schema/hash/seed only (content gate deferred to c)');
if (fail) { console.error('\nFRONTIER_CHECK_FAILED ' + fail); process.exit(1); }
console.log('\nFRONTIER_CHECK_OK phase=' + phase + ' events=' + d.events.length + ' products=' + d.products.length);
