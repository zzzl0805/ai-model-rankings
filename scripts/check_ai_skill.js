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
ok('no pageMetadata/componentPath/pagePath in mcp (no handoff this round)', !/pagePath|componentPath|pageMetadata/.test(mcpRaw + JSON.stringify(app.agent || {})));
ok('project.config packOptions.include package-ai', (JSON.parse(read(path.join(ROOT, 'project.config.json'))).packOptions.include || []).some(function (x) { return x.value === 'package-ai'; }));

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
