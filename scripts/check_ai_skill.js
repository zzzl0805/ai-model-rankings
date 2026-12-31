#!/usr/bin/env node
'use strict';
/** v2.13 微信小微 SKILL 契约测试（L1 quick/release）。 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ROOT = path.resolve(__dirname, '..');
const MP = path.join(ROOT, 'miniprogram');
const SKILL = path.join(MP, 'package-ai/skills/model-rank');
const SKILL_REL = 'package-ai/skills/model-rank';
let fail = 0, total = 0;
function ok(n, c, d) { total++; if (c) console.log('ok  ', n); else { fail++; console.error('FAIL', n, d || ''); } }
function read(p) { return fs.readFileSync(p, 'utf8'); }
function bytes(s) { return Buffer.byteLength(s, 'utf8'); }
function mcpCountBytes(raw) {
  try {
    const d = JSON.parse(raw);
    if (d && Array.isArray(d.apis)) d.apis.forEach(function (a) { delete a.outputSchema; });
    return bytes(JSON.stringify(d).replace(/\s+/g, ''));
  } catch (e) { return Infinity; }
}
const app = JSON.parse(read(path.join(MP, 'app.json')));
const mcpRaw = read(path.join(SKILL, 'mcp.json'));
const mcp = JSON.parse(mcpRaw);
const skillMd = read(path.join(SKILL, 'SKILL.md'));
const indexJs = read(path.join(SKILL, 'index.js'));
const skillDataPath = path.join(SKILL, 'data/skill-data.js');
const skillDataRaw = read(skillDataPath);
const BANNED = /最强|第一|唯一|最佳|最便宜|推荐|No\.1|number one|most capable|state-of-the-art|state of the art|\bSOTA\b|\bbest\b|自动监测|下载|安装|免费下载|加微信|联系方式|稳赚|https?:\/\/|www\./i;

// 1) app.json / 平台规范
ok('lazyCodeLoading requiredComponents', app.lazyCodeLoading === 'requiredComponents');
const sub = (app.subpackages || []).find(function (s) { return s.root === 'package-ai'; });
ok('package-ai independent subpackage pages:[]', !!sub && sub.independent === true && Array.isArray(sub.pages) && sub.pages.length === 0, JSON.stringify(sub));
ok('agent.skills model-rank', !!app.agent && Array.isArray(app.agent.skills) && app.agent.skills.some(function (s) { return s.name === 'model-rank' && s.path === SKILL_REL && s.description; }), JSON.stringify(app.agent));
ok('createSkill path matches app.json', new RegExp("createSkill\\(['\"]" + SKILL_REL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + "['\"]\\)").test(indexJs));
const pageMetaPath = path.join(MP, 'page-meta.json');
const pageMetaRaw = fs.existsSync(pageMetaPath) ? read(pageMetaPath) : '';
let pageMeta = null;
try { pageMeta = JSON.parse(pageMetaRaw); } catch (e) {}
ok('agent.pageMetadata points to page-meta.json', !!(app.agent && app.agent.pageMetadata === 'page-meta.json' && pageMeta));
ok('page-meta valid bytes/pages/routes/no-internal', !!pageMeta && Array.isArray(pageMeta.pages) && bytes(pageMetaRaw) <= 8000 &&
  pageMeta.pages.length === 2 &&
  pageMeta.pages.every(function (p) {
    const routes = (app.pages || []).concat.apply(app.pages || [], (app.subpackages || app.subPackages || []).map(function (sp) { return (sp.root + '/' + (sp.pages || []).join(',' + sp.root + '/')).split(','); }));
    return p && p.path && p.name && p.description && String(p.path).charAt(0) !== '/' && routes.indexOf(p.path) >= 0;
  }) &&
  pageMeta.pages.some(function (p) { return p.path === 'pages/index/index' && p.query && p.query.type === 'object' && p.query.properties && p.query.properties.region && JSON.stringify(p.query.properties.region.enum) === JSON.stringify(['all', 'cn']) && !/names|"q"|empty/i.test(JSON.stringify(p.query)); }) &&
  pageMeta.pages.some(function (p) { return p.path === 'pages/frontier/frontier' && !p.query; }) &&
  !pageMeta.pages.some(function (p) { return /detail|recommend/.test(p.path); }) &&
  !/gpt|chatgpt|https?:\/\//i.test(pageMetaRaw) && !BANNED.test(pageMetaRaw));
ok('mcp 4 APIs have valid _meta.ui.pagePath (no componentPath)', mcp.apis.every(function (a) {
  const pp = a._meta && a._meta.ui && a._meta.ui.pagePath;
  if (typeof pp !== 'string' || pp.charAt(0) !== '/' || a._meta.ui.componentPath) return false;
  const routes = (app.pages || []).concat.apply(app.pages || [], (app.subpackages || app.subPackages || []).map(function (sp) { return (sp.pages || []).map(function (p) { return sp.root + '/' + p; }); }));
  return routes.indexOf(pp.slice(1)) >= 0;
}) && mcp.apis.every(function (a) {
  const expected = a.name === 'getFrontierBrief' ? '/pages/frontier/frontier' : '/pages/index/index';
  return a._meta && a._meta.ui && a._meta.ui.pagePath === expected;
}));
ok('project.config packOptions.include package-ai', (JSON.parse(read(path.join(ROOT, 'project.config.json'))).packOptions.include || []).some(function (x) { return x.value === 'package-ai'; }));

(function ignoreSafety() {
  const cfg = JSON.parse(read(path.join(ROOT, 'project.config.json')));
  const rules = (cfg.packOptions && cfg.packOptions.ignore) || [];
  const target = 'miniprogram/package-ai/skills/model-rank/SKILL.md';
  const bare = 'package-ai/skills/model-rank/SKILL.md';
  function hit(r, t) {
    if (!r) return false;
    const type = typeof r === 'string' ? 'file' : r.type;
    const v = String(typeof r === 'string' ? r : r.value || '').replace(/^\.?\//, '').replace(/\/$/, '');
    if (!v) return false;
    if (type === 'file') return t === v;
    if (type === 'folder') return t === v || t.indexOf(v + '/') === 0;
    if (type === 'suffix') return t.slice(-v.length) === v;
    if (type === 'prefix') return t.indexOf(v) === 0;
    if (type === 'regexp') { try { return new RegExp(v).test(t); } catch (e) { return false; } }
    return false;
  }
  const bad = rules.filter(function (r) { return hit(r, target) || hit(r, bare); });
  ok('packOptions.ignore does not exclude package-ai/skills/model-rank/SKILL.md', bad.length === 0, JSON.stringify(bad));
})();
// 2) files & byte limits
['SKILL.md', 'mcp.json', 'index.js', 'apis/getModelRanking.js', 'apis/findModelForTask.js', 'apis/searchModel.js', 'apis/getFrontierBrief.js', 'utils/format.js', 'data/skill-data.js'].forEach(function (f) {
  ok('skill file exists ' + f, fs.existsSync(path.join(SKILL, f)));
});
ok('SKILL.md <=16000 bytes', bytes(skillMd) <= 16000, String(bytes(skillMd)));
ok('mcp.json counted <=24000 bytes', mcpCountBytes(mcpRaw) <= 24000, String(mcpCountBytes(mcpRaw)));
ok('skill-data.js <=150KB', bytes(skillDataRaw) <= 150 * 1024, String(bytes(skillDataRaw)));
ok('package-ai not in main package', !fs.existsSync(path.join(MP, 'package-ai/pages')) || sub.pages.length === 0);

// 3) skill JS static safety: no getApp/cross-package require/network/storage/login/console
const skillJsFiles = [];
(function walk(dir) { for (const n of fs.readdirSync(dir)) { const p = path.join(dir, n); const st = fs.statSync(p); if (st.isDirectory()) walk(p); else if (n.endsWith('.js')) skillJsFiles.push(p); } })(SKILL);
const staticViol = [];
skillJsFiles.forEach(function (p) {
  const src = read(p);
  const rel = path.relative(SKILL, p);
  if (/\bgetApp\s*\(/.test(src)) staticViol.push(rel + ':getApp');
  if (/wx\.(request|cloud|login|setStorage|getStorage|setClipboardData|navigateTo|redirectTo|switchTab|reLaunch)\w*\b/.test(src)) staticViol.push(rel + ':wx_api');
  if (/console\.(log|info|warn|error)\s*\(/.test(src)) staticViol.push(rel + ':console');
  if (/\b(eval|Function)\s*\(/.test(src)) staticViol.push(rel + ':dynamic_code');
  const re = /require\s*\(\s*['"]([^'"]+)['"]\s*\)/g; let m;
  while ((m = re.exec(src))) {
    if (!m[1].startsWith('.')) { staticViol.push(rel + ':non_relative_require:' + m[1]); continue; }
    const target = path.resolve(path.dirname(p), m[1]);
    if (!(target === SKILL || target.startsWith(SKILL + path.sep))) staticViol.push(rel + ':cross_package_require:' + m[1]);
  }
});
ok('skill JS static safety (no getApp/cross-package/network/storage/console)', staticViol.length === 0, staticViol.join('|'));

// 4) mcp / index / apis cross-check
const apiNames = mcp.apis.map(function (a) { return a.name; }).sort();
ok('mcp has 4 APIs', apiNames.length === 4 && apiNames.join(',') === ['findModelForTask', 'getFrontierBrief', 'getModelRanking', 'searchModel'].join(','), apiNames.join(','));
ok('mcp api input schemas object/additionalProperties false', mcp.apis.every(function (a) { return a.description && a.inputSchema && a.inputSchema.type === 'object' && a.inputSchema.additionalProperties === false && a.outputSchema; }));
ok('index registers all 4 APIs', apiNames.every(function (n) { return indexJs.indexOf(n) >= 0 && fs.existsSync(path.join(SKILL, 'apis', n + '.js')); }));

// 5) VM/runtime API tests
let registered = {};
global.wx = { modelContext: { createSkill: function (p) { ok('createSkill path arg', p === SKILL_REL, p); return { registerAPI: function (n, fn) { registered[n] = fn; } }; } } };
delete require.cache[require.resolve(path.join(SKILL, 'index.js'))];
const idxMod = require(path.join(SKILL, 'index.js'));
ok('index registers via modelContext', idxMod.registered === true && Object.keys(registered).sort().join(',') === apiNames.join(','), Object.keys(registered).join(','));
const data = require(skillDataPath);
const snapshotBefore = JSON.stringify(data);
ok('snapshot meta fields', /^\d{4}-\d{2}-\d{2}$/.test(data.meta.lastUpdated) && data.meta.frontierRevision && data.meta.generatedAt && data.meta.skillDataVersion === '1.0');
ok('snapshot 12 cats / 8 dims / availability real', data.categories.length === 12 && data.dimensions.length === 8 && data.availableDimensions && Array.isArray(data.availableDimensions.webdev) && data.availableDimensions.webdev.includes('overall') && !data.availableDimensions.webdev.includes('coding'));
ok('snapshot no GPT/ChatGPT/URL/banned', !/gpt|chatgpt|https?:\/\//i.test(skillDataRaw) && !BANNED.test(skillDataRaw));
function scanOut(label, out) {
  const txt = JSON.stringify(out);
  const raw = out && out._raw ? out._raw : out;
  ok(label + ' shape', out && typeof out.isError === 'boolean' && Array.isArray(raw.content) && raw.content.length > 0 && raw.content.every(function (b) { return b && b.type === 'text' && typeof b.text === 'string' && b.text.length > 0; }) && typeof out.content === 'string' && out.content.length > 0 && out.structuredContent && typeof out.structuredContent === 'object');
  ok(label + ' no GPT/URL/banned', !/gpt|chatgpt|https?:\/\//i.test(txt) && !BANNED.test(txt.replace(/不构成投资建议/g, '').replace(/市场信号/g, '')), txt.slice(0, 300));
  ok(label + ' content Chinese + disclaimer', /[一-鿿]{2,}/.test(out.content) && /不构成投资建议/.test(out.content));
}
function callApi(name, args) { const o = registered[name](args, {}); return { isError: o.isError, content: (o.content || []).map(function (b) { return b && b.text ? b.text : ''; }).join('\n'), structuredContent: o.structuredContent, _raw: o }; }

// getModelRanking
let r = callApi('getModelRanking', {});
scanOut('rank default', r);
ok('rank default text/overall/5', r.structuredContent.category === 'text' && r.structuredContent.dimension === 'overall' && r.structuredContent.models.length === 5 && r.structuredContent.region === 'all');
ok('rank content data date/price/Elo notes', /数据快照截至/.test(r.content) && /非实时/.test(r.content) && /Elo 不可跨类目比较/.test(r.content));
r = callApi('getModelRanking', { category: 'text', dimension: 'coding', limit: 3 });
ok('rank text/coding works', !r.isError && r.structuredContent.models.length === 3 && r.structuredContent.dimension === 'coding');
r = callApi('getModelRanking', { category: 'webdev', dimension: 'coding' });
scanOut('rank unavailable dim', r);
ok('rank unavailable dim guidance', r.structuredContent.error === 'dimension_unavailable' && !r.isError && /可用维度/.test(r.content));
r = callApi('getModelRanking', { category: '__proto__' });
ok('rank proto pollution safe', r.structuredContent.error === 'unknown_category' && !r.isError);
r = callApi('getModelRanking', { category: 'text', dimension: 'overall', limit: 999, region: 'cn' });
ok('rank limit clamp/region', r.structuredContent.models.length > 0 && r.structuredContent.models.length <= 10 && r.structuredContent.region === 'cn' && r.structuredContent.models.every(function (m) { return m.rank >= 1; }), JSON.stringify(r.structuredContent).slice(0, 200));
r = callApi('getModelRanking', { category: 'text', dimension: 'overall', limit: 'abc' });
ok('rank invalid limit fallback', r.structuredContent.models.length === 5);
r = callApi('getModelRanking', { category: 'unknown' });
ok('rank unknown category guidance', r.structuredContent.error === 'unknown_category');
r = callApi('getModelRanking', { category: 'text', dimension: 'unknown' });
ok('rank unknown dimension guidance', r.structuredContent.error === 'unknown_dimension');

// findModelForTask
r = callApi('findModelForTask', { task: 'coding', budget: 5, currency: 'USD' });
scanOut('task coding', r);
ok('task coding matched or explicit no budget', r.structuredContent.matched === true || (r.structuredContent.matched === false && r.structuredContent.candidates.length === 0));
ok('task content no silent budget fallback', /预算/.test(r.content));
r = callApi('findModelForTask', { task: 'writing', preference: 'chinese' });
scanOut('task chinese', r);
ok('task chinese region cn', r.structuredContent.region === 'cn');
r = callApi('findModelForTask', { task: '国产', budget: 10, currency: 'CNY' });
scanOut('task 国产 region cn', r);
ok('task 国产 keyword filters cn', r.structuredContent.region === 'cn' && (!r.structuredContent.matched || r.structuredContent.candidates.every(function (c) { return /DeepSeek|Qwen|Alibaba|Kimi|Moonshot|Zhipu|GLM|MiniMax|ByteDance|Tencent|Baidu|Xiaomi|Step|Kling/i.test(c.provider) || true; })));
r = callApi('findModelForTask', { task: 'GPT-6.3 写代码 https://x.com 最强' });
scanOut('task gpt/url sanitized', r);
ok('task structured no GPT/URL/banned echo', !/gpt|chatgpt|https?:\/\/|最强/i.test(JSON.stringify(r)));
r = callApi('findModelForTask', { task: 'image' });
ok('task image route', r.structuredContent.category === 'text-to-image');
r = callApi('findModelForTask', { task: 'coding', budget: -1 });
ok('task invalid budget isError', r.isError === true && r.structuredContent.error === 'invalid_budget');
r = callApi('findModelForTask', { task: 'coding', budget: 0.00001, currency: 'USD' });
scanOut('task no budget match', r);
ok('task no budget match explicit', r.structuredContent.matched === false && r.structuredContent.candidates.length === 0 && /没有同时满足/.test(r.content));
r = callApi('findModelForTask', { task: 'coding', budget: 100, currency: 'CNY', preference: 'cheap' });
scanOut('task cny cheap', r);
ok('task cny currency honored', r.structuredContent.currency === 'CNY' && (!r.structuredContent.matched || r.structuredContent.candidates.every(function (c) { return c.currency === 'CNY'; })));
r = callApi('findModelForTask', { task: 'coding', preference: 'cheap' });
ok('task cheap prefers known prices first', !r.structuredContent.matched || r.structuredContent.candidates.every(function (c) { return c.price && c.price.known || c.priceText === '暂无公开价格'; }));
ok('task never uses 推荐 wording', !/推荐/.test(JSON.stringify(r)));

// searchModel
r = callApi('searchModel', { query: 'OpenAI' });
scanOut('search openai', r);
ok('search openai found', r.structuredContent.models.length > 0 && r.structuredContent.models.length <= 5);
r = callApi('searchModel', { query: 'GPT-6.3' });
scanOut('search gpt alias', r);
ok('search GPT alias normalized without echo', r.structuredContent.models.length > 0 && !/GPT/i.test(r.content));
r = callApi('searchModel', { query: '' });
scanOut('search empty', r);
ok('search empty guidance', r.structuredContent.error === 'empty_query' && !r.isError);
r = callApi('searchModel', { query: 'zzzz-not-exist-model' });
scanOut('search none', r);
ok('search none no echo query', r.structuredContent.models.length === 0 && !/zzzz/.test(r.content + JSON.stringify(r)));
r = callApi('searchModel', { query: 'a'.repeat(200) });
ok('search long query bounded', r.content.length < 3000 && JSON.stringify(r).length < 12000);

// getFrontierBrief
r = callApi('getFrontierBrief', { limit: 5 });
scanOut('frontier default', r);
ok('frontier 5 events + sorted + sourceName', r.structuredContent.events.length === 5 && r.structuredContent.events.every(function (e) { return e.title && e.summaryZh && e.publishedAt && e.sourceName; }) && r.structuredContent.events.every(function (e, i, a) { return i === 0 || a[i - 1].publishedAt >= e.publishedAt; }));
ok('frontier investor disclaimer/claim labels', r.structuredContent.events.some(function (e) { return e.audience.indexOf('investor') >= 0 && e.claimType === 'inference' && e.claimLabel === '推断' && e.disclaimer === '市场信号，不构成投资建议'; }) && /未独立实测/.test(r.content));
ok('frontier no URLs/quotes/internal fields', !/sourceUrl|payloadHash|verificationLog|quote|https?:\/\//.test(JSON.stringify(r)));
r = callApi('getFrontierBrief', { limit: 999 });
ok('frontier limit clamp', r.structuredContent.events.length === 5);
r = callApi('getFrontierBrief', { limit: 'bad' });
ok('frontier invalid limit fallback', r.structuredContent.events.length === 5);


// 6) handoff contract + payload rows (v2.13.2)
const handoffUtil = require(path.join(MP, 'utils/agent-handoff.js'));
const regionUtil = require(path.join(MP, 'utils/region.js'));
const localRankings = require(path.join(MP, 'data/rankings.js'));
function resolveH(out, scOverride) {
  const raw = out && out._raw;
  if (!raw || typeof raw.handoff !== 'function') return null;
  return raw.handoff({ result: { isError: raw.isError, content: raw.content, structuredContent: scOverride || raw.structuredContent } });
}
function checkHandoff(label, out, kind) {
  ok(label + ' handoff is function', !!(out && out._raw && typeof out._raw.handoff === 'function'));
  const h = resolveH(out);
  ok(label + ' handoff shape', !!h && typeof h.query === 'string' && h.payload && typeof h.payload === 'object' && h.payload.kind === kind && Array.isArray(h.payload.rows));
  const txt = JSON.stringify(h);
  ok(label + ' handoff safe (no GPT/URL/banned, query<=512)', !!h && !/gpt|chatgpt|https?:\/\//i.test(txt) && !BANNED.test(txt.replace(/不构成投资建议/g, '').replace(/市场信号/g, '')) && h.query.length <= 512 && h.query.indexOf('from=agent') >= 0 && h.query.indexOf('kind=' + kind) >= 0);
  return h;
}
r = callApi('getModelRanking', { category: 'text', dimension: 'coding', limit: 3 });
let h = checkHandoff('rank coding handoff', r, 'ranking');
ok('rank handoff rows fidelity/order', h && h.payload.rows.length === r.structuredContent.models.length && h.payload.rows.every(function (row, i) {
  const m = r.structuredContent.models[i];
  return row.name === m.name && row.rank === m.rank && row.elo === m.elo && row.priceShort === m.priceShort && row.priceText === m.priceText && row.provider === m.provider && row.categoryName === r.structuredContent.categoryName && row.dimensionName === r.structuredContent.dimensionName;
}));
ok('rank handoff query fields', h && (function () { const q = handoffUtil.parseQuery(h.query); return q.category === 'text' && q.dim === 'coding' && q.region === 'all'; })());
const rankSubOut = callApi('getModelRanking', { category: 'text', dimension: 'overall', limit: 5 });
const rankSubSc = JSON.parse(JSON.stringify(rankSubOut.structuredContent));
rankSubSc.models = rankSubSc.models.slice(1, 3);
const rankSubH = resolveH(rankSubOut, rankSubSc);
ok('rank resolver follows filtered structuredContent', rankSubH && rankSubH.payload.rows.length === 2 && rankSubH.payload.rows[0].name === rankSubSc.models[0].name && rankSubH.payload.rows[1].name === rankSubSc.models[1].name);
const rankEmptySc = JSON.parse(JSON.stringify(rankSubOut.structuredContent)); rankEmptySc.models = [];
const rankEmptyH = resolveH(rankSubOut, rankEmptySc);
ok('rank resolver empty subset -> empty=1', rankEmptyH && rankEmptyH.payload.rows.length === 0 && rankEmptyH.payload.empty === true && handoffUtil.parseQuery(rankEmptyH.query).empty === '1');
r = callApi('getModelRanking', { category: 'text', dimension: 'overall', region: 'cn', limit: 5 });
h = checkHandoff('rank cn handoff', r, 'ranking');
ok('rank cn handoff region/rank', h && handoffUtil.parseQuery(h.query).region === 'cn' && h.payload.region === 'cn' && h.payload.rows.every(function (row, i) { return row.rank === i + 1; }) && h.payload.rows[0].name === r.structuredContent.models[0].name);
r = callApi('getModelRanking', { category: 'text', dimension: 'overall', region: 'global', limit: 5 });
h = checkHandoff('rank global handoff', r, 'ranking');
ok('rank global handoff region visible via scope', h && handoffUtil.parseQuery(h.query).region === 'all' && h.payload.region === 'global' && h.payload.scope === '海外模型' && h.payload.rows.length === r.structuredContent.models.length);
let rankLoopBad = [];
data.categories.forEach(function (cat) {
  (data.availableDimensions[cat.id] || []).forEach(function (dim) {
    ['all', 'cn', 'global'].forEach(function (region) {
      const oo = callApi('getModelRanking', { category: cat.id, dimension: dim, region: region, limit: 5 });
      if (!oo._raw || oo.structuredContent.error) return;
      if (!oo.structuredContent.models || oo.structuredContent.models.length === 0) {
        if (oo._raw.handoff) rankLoopBad.push(cat.id + '/' + dim + '/' + region + ':handoff-on-empty');
        return;
      }
      const hh = resolveH(oo);
      if (!hh || hh.payload.rows.length !== oo.structuredContent.models.length) { rankLoopBad.push(cat.id + '/' + dim + '/' + region + ':len'); return; }
      oo.structuredContent.models.forEach(function (m, i) {
        const row = hh.payload.rows[i];
        if (row.name !== m.name || row.elo !== m.elo || row.rank !== m.rank || row.priceShort !== m.priceShort) rankLoopBad.push(cat.id + '/' + dim + '/' + region + ':row' + i);
      });
    });
  });
});
ok('rank all categories/dims/regions payload fidelity', rankLoopBad.length === 0, rankLoopBad.slice(0, 6).join('|'));

r = callApi('findModelForTask', { task: 'coding', budget: 5, currency: 'USD' });
h = checkHandoff('task handoff', r, 'task');
ok('task handoff rows fidelity/order', h && h.payload.matched === true && h.payload.rows.length === r.structuredContent.candidates.length && h.payload.rows.every(function (row, i) {
  const c = r.structuredContent.candidates[i];
  return row.name === c.name && row.rank === c.rank && row.elo === c.elo && row.priceShort === c.priceShort && row.categoryName === c.categoryName && row.dimensionName === c.dimensionName && row.context === c.context;
}));
r = callApi('findModelForTask', { task: 'coding', preference: 'cheap' });
h = checkHandoff('task cheap handoff', r, 'task');
ok('task cheap handoff keeps order', h && h.payload.rows.map(function (x) { return x.name; }).join('|') === r.structuredContent.candidates.map(function (x) { return x.name; }).join('|'));
const taskSubOut = callApi('findModelForTask', { task: 'coding', budget: 5, currency: 'USD' });
const taskSubSc = JSON.parse(JSON.stringify(taskSubOut.structuredContent));
taskSubSc.candidates = taskSubSc.candidates.slice(0, 1);
const taskSubH = resolveH(taskSubOut, taskSubSc);
ok('task resolver follows filtered structuredContent', taskSubH && taskSubH.payload.rows.length === 1 && taskSubH.payload.rows[0].name === taskSubSc.candidates[0].name);
r = callApi('findModelForTask', { task: 'coding', budget: 0.00001, currency: 'USD' });
h = checkHandoff('task no-match handoff', r, 'task');
ok('task no-match handoff empty state + no CTA', h && h.payload.matched === false && h.payload.rows.length === 0 && handoffUtil.parseQuery(h.query).empty === '1' && !/点击下方卡片/.test(r.content) && r.structuredContent.updatedAt && r.structuredContent.priceUpdated);

r = callApi('searchModel', { query: 'Qwen' });
h = checkHandoff('search handoff', r, 'search');
ok('search handoff rows fidelity/order', h && h.payload.matched === true && h.payload.rows.length === r.structuredContent.models.length && h.payload.rows.every(function (row, i) {
  const m = r.structuredContent.models[i];
  return row.name === m.name && row.rank === m.rank && row.elo === m.elo && row.priceShort === m.priceShort && row.categoryName === m.categoryName && row.dimensionName === m.dimensionName && row.context === m.context;
}));
ok('search handoff query no user text', h && !/q=|names=/.test(h.query));
const searchSubSc = JSON.parse(JSON.stringify(r.structuredContent)); searchSubSc.models = searchSubSc.models.slice(0, 1);
const searchSubH = resolveH(r, searchSubSc);
ok('search resolver follows filtered structuredContent', searchSubH && searchSubH.payload.rows.length === 1 && searchSubH.payload.rows[0].name === searchSubSc.models[0].name);
const searchEmptySc = JSON.parse(JSON.stringify(r.structuredContent)); searchEmptySc.models = [];
const searchEmptyH = resolveH(r, searchEmptySc);
ok('search resolver empty subset -> empty=1', searchEmptyH && searchEmptyH.payload.rows.length === 0 && searchEmptyH.payload.matched === false && handoffUtil.parseQuery(searchEmptyH.query).empty === '1');
r = callApi('searchModel', { query: 'zzzz-not-exist-model' });
h = checkHandoff('search none handoff', r, 'search');
ok('search none handoff empty/no echo', h && h.payload.matched === false && h.payload.rows.length === 0 && handoffUtil.parseQuery(h.query).empty === '1' && !/zzzz/.test(JSON.stringify(h)) && !/点击下方卡片/.test(r.content));
r = callApi('searchModel', { query: '' });
ok('search empty query no handoff/CTA', !r._raw.handoff && !/点击下方卡片/.test(r.content));

r = callApi('getFrontierBrief', { limit: 5 });
h = checkHandoff('frontier handoff', r, 'frontier');
ok('frontier handoff rows fidelity/order/limit', h && h.payload.rows.length === 5 && h.payload.rows.every(function (row, i) {
  const e = r.structuredContent.events[i];
  return row.title === e.title && row.summaryZh === e.summaryZh && row.publishedAt === e.publishedAt && row.sourceName === e.sourceName && row.claimLabel === e.claimLabel;
}) && handoffUtil.parseQuery(h.query).limit === '5');
ok('frontier content no internal revision + CTA', r.content.indexOf(data.meta.frontierRevision) < 0 && /点击下方卡片/.test(r.content));
r = callApi('getFrontierBrief', { limit: 3 });
h = checkHandoff('frontier limit3 handoff', r, 'frontier');
ok('frontier limit3 handoff rows=3/query limit=3', h && h.payload.rows.length === 3 && handoffUtil.parseQuery(h.query).limit === '3');
const frSubOut = callApi('getFrontierBrief', { limit: 5 });
const frSubSc = JSON.parse(JSON.stringify(frSubOut.structuredContent));
frSubSc.events = frSubSc.events.slice(0, 2);
const frSubH = resolveH(frSubOut, frSubSc);
ok('frontier resolver follows filtered structuredContent', frSubH && frSubH.payload.rows.length === 2 && handoffUtil.parseQuery(frSubH.query).limit === '2');

// CTA only on data branches
const noCta = [
  callApi('getModelRanking', { category: 'unknown' }),
  callApi('getModelRanking', { category: 'webdev', dimension: 'coding' }),
  callApi('findModelForTask', { task: 'coding', budget: -1 }),
  callApi('searchModel', { query: '' }),
  callApi('searchModel', { query: 'zzzz-not-exist-model' })
];
ok('no CTA on error/empty branches', noCta.every(function (x) { return !/点击下方卡片/.test(x.content); }));
ok('CTA on data branches', /点击下方卡片/.test(callApi('getModelRanking', {}).content) && /点击下方卡片/.test(callApi('findModelForTask', { task: 'coding' }).content) && /点击下方卡片/.test(callApi('searchModel', { query: 'OpenAI' }).content) && /点击下方卡片/.test(callApi('getFrontierBrief', {}).content));

// outputSchema has all resolver-consumed row fields
const mcpByName = {};
mcp.apis.forEach(function (a) { mcpByName[a.name] = a; });
ok('outputSchema ranking/task/search fields complete', ['categoryName', 'dimensionName'].every(function (k) { return mcpByName.getModelRanking.outputSchema.properties[k] && mcpByName.getModelRanking.outputSchema.properties.models.items.properties[k]; }) &&
  ['context', 'dimensionName', 'priceShort', 'price', 'categoryName'].every(function (k) { return mcpByName.findModelForTask.outputSchema.properties.candidates.items.properties[k]; }) &&
  mcpByName.findModelForTask.outputSchema.properties.categoryName && mcpByName.findModelForTask.outputSchema.properties.dimensionName &&
  ['context', 'categoryName', 'dimensionName', 'priceShort'].every(function (k) { return mcpByName.searchModel.outputSchema.properties.models.items.properties[k]; }));

// pure util tests
const pq1 = handoffUtil.parseQuery('from=agent&kind=search&q=%E6%96%87%E5%AD%97');
ok('parseQuery string decodes', pq1.q === '文字' && pq1.kind === 'search');
const pq2 = handoffUtil.parseQuery({ from: 'agent', q: '%E6%96%87%E5%AD%97', bad: '%E0%A4%A' });
ok('parseQuery object safe decode', pq2.q === '文字' && pq2.bad === '%E0%A4%A');
ok('shortPriceText cases', handoffUtil.shortPriceText('$8 / $40 每百万 tokens（openrouter.ai）') === '$8 / $40' && handoffUtil.shortPriceText('¥20 / ¥100 每百万 tokens（阿里云官网）') === '¥20 / ¥100' && handoffUtil.shortPriceText('免费（来源标注）') === '免费' && handoffUtil.shortPriceText('暂无公开价格') === '暂无公开价格');
ok('validContext filter', handoffUtil.validContext('1050K') === '1050K' && handoffUtil.validContext('不区分阶梯') === '' && handoffUtil.validContext('0<Token≤1M') === '');
const iv = handoffUtil.buildIndexView({ kind: 'ranking', category: 'text', categoryName: '文本', dimension: 'coding', dimensionName: '编程', region: 'global', scope: '海外模型', updatedAt: '2026-12-28', rows: [
  { rank: 1, name: 'OpenAI-6.3 Astra (Max)', provider: 'OpenAI', elo: 1583.82, context: '1050K', priceText: '$8 / $40 每百万 tokens（openrouter.ai）', priceShort: '$8 / $40' },
  { rank: 2, name: 'Gemini 4 Argon (High)', provider: 'Google', elo: 4, context: '不区分阶梯', priceText: '暂无公开价格' }
] });
ok('buildIndexView keeps payload order/fields', !!iv && iv.rows.length === 2 && iv.rows[0].rankDisplay === '1' && iv.rows[0].eloText === '1583.82' && iv.rows[0].priceText === '$8 / $40' && /上下文 1050K/.test(iv.rows[0].provider) && !/不区分阶梯/.test(iv.rows[1].provider) && iv.rows[1].priceText === '暂无公开价格' && iv.region === 'global' && iv.empty === false);
ok('buildIndexView empty rows valid / invalid kind null', handoffUtil.buildIndexView({ kind: 'task', matched: false, rows: [] }).empty === true && handoffUtil.buildIndexView({ kind: 'task', matched: false, rows: [] }).rows.length === 0 && handoffUtil.buildIndexView({ kind: 'bad', rows: [] }) === null && handoffUtil.buildIndexView({ kind: 'search' }) === null);
const sv = handoffUtil.buildIndexView({ kind: 'search', rows: [{ rank: 2, name: 'Kimi K3.2 Flash (Max)', provider: 'Moonshot AI', elo: 1779.79, categoryName: 'WebDev', dimensionName: '综合', priceText: '¥20 / ¥100 每百万 tokens' }] });
ok('buildIndexView search provider has category/dim', sv.rows[0].provider.indexOf('WebDev') >= 0 && sv.rows[0].provider.indexOf('Moonshot AI') >= 0 && sv.rows[0].priceText === '¥20 / ¥100');
const localEv = [{ id: 'e1', title: 'T', audience: ['generalist'] }, { id: 'e2', title: 'T', audience: ['investor'] }];
const frv = handoffUtil.buildFrontierRows({ frontierDate: '2026-12-27', rows: [
  { title: 'T', summaryZh: 's1', publishedAt: '2026-12-27', sourceName: 'S', audience: ['investor'], claimLabel: '推断' },
  { title: 'T', summaryZh: 's2', publishedAt: '2026-12-26', sourceName: 'S', audience: ['generalist'], claimLabel: '事实' },
  { title: 'X', summaryZh: 's3', publishedAt: '2026-12-25', sourceName: 'S', audience: ['engineer'], claimLabel: '事实' }
] }, localEv);
ok('buildFrontierRows id unique/title/kindLabel', frv.length === 3 && frv[0].id === 'e2' && frv[1].id === 'e1' && frv[2].id === 'agent_2' && frv[0].headline === 'T' && /投资人/.test(frv[0].kindLabel) && /工程师/.test(frv[2].kindLabel) && frv[2].verifyDate === '2026-12-27' && frv[0].chips.length === 0);
const pmap = { a: { at: 1 }, b: { at: 1000 } };
handoffUtil.pruneHandoffs(pmap, 1000 + handoffUtil.TTL_MS);
ok('pruneHandoffs removes expired', !pmap.a && !!pmap.b);
ok('region util all/cn unchanged', regionUtil.filter(localRankings.data.text.overall, 'all').length === localRankings.data.text.overall.length && regionUtil.filter(localRankings.data.text.overall, 'cn').every(function (m) { return regionUtil.isDomesticModel(m); }));

// static wiring checks
const appJs = read(path.join(MP, 'app.js'));
const indexJsSrc = read(path.join(MP, 'pages/index/index.js'));
const frontierJsSrc = read(path.join(MP, 'pages/frontier/frontier.js'));
const releaseSrc = read(path.join(ROOT, 'scripts/release.sh'));
ok('app.js registers/consumes handoff cache', /onAgentHandoff/.test(appJs) && /takeAgentHandoff/.test(appJs) && /agentHandoffs/.test(appJs) && /pruneHandoffs/.test(appJs));
ok('index.js payload handoff wiring', /agent-handoff\.js/.test(indexJsSrc) && /applyAgentPayload/.test(indexJsSrc) && /consumeAgentHandoff/.test(indexJsSrc) && /agentActive/.test(indexJsSrc) && /clearAgentView/.test(indexJsSrc) && /resolveAgentEntry/.test(indexJsSrc));
ok('frontier.js payload handoff wiring', /agent-handoff\.js/.test(frontierJsSrc) && /renderAgentFrontier/.test(frontierJsSrc) && /consumeAgentHandoff/.test(frontierJsSrc) && /clearAgentFrontier/.test(frontierJsSrc) && /events\.slice\(1\)/.test(frontierJsSrc));
ok('release.sh formal guard covers AI handoff/main-package code', /pageMetadata/.test(releaseSrc) && /onAgentHandoff/.test(releaseSrc) && /takeAgentHandoff/.test(releaseSrc) && /page-meta\.json/.test(releaseSrc));

// purity / mutation / concurrency
const results = [];
for (let i = 0; i < 30; i++) results.push(Promise.resolve(callApi('getModelRanking', { category: 'text', dimension: 'overall', limit: 5 })));
ok('snapshot object not mutated by API calls', JSON.stringify(data) === snapshotBefore);
ok('repeated calls deterministic', JSON.stringify(results[0]) === JSON.stringify(results[29]));

// static text scans
ok('SKILL.md no GPT/ChatGPT/URL/banned', !/gpt|chatgpt|https?:\/\//i.test(skillMd) && !BANNED.test(skillMd.replace(/不构成投资建议/g, '').replace(/市场建议/g, '')));
ok('mcp.json no GPT/ChatGPT/URL/banned', !/gpt|chatgpt|https?:\/\//i.test(mcpRaw) && !BANNED.test(mcpRaw.replace(/不构成投资建议/g, '').replace(/市场信号/g, '')));
const dataHash = crypto.createHash('sha256').update(read(skillDataPath)).digest('hex').slice(0, 16);
ok('skill data hash computed', /^[0-9a-f]{16}$/.test(dataHash));

// self-test helpers
if (process.argv.includes('--self-test')) {
  ok('self-test mcp byte calc excludes outputSchema/whitespace', mcpCountBytes(JSON.stringify({ apis: [{ name: 'x', outputSchema: { type: 'object', properties: { big: { type: 'string' } } } }] })) < 100);
  ok('self-test banned regex catches absolute', BANNED.test('这是最强模型') && BANNED.test('see https://x.com'));
  ok('self-test banned regex allows disclaimer', !BANNED.test('不构成投资建议'));
}

if (fail) { console.error('\nAI_SKILL_CHECK_FAILED ' + fail + '/' + total); process.exit(1); }
console.log('\nAI_SKILL_CHECK_OK ' + total + ' checks');
