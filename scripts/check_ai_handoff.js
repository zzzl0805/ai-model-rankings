#!/usr/bin/env node
'use strict';
/* v2.13.2 小微 handoff 页面行为测试（Node VM，mock Page/getApp/wx）。 */
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const MP = path.join(ROOT, 'miniprogram');
const handoffUtil = require(path.join(MP, 'utils/agent-handoff.js'));

let fail = 0, total = 0;
function ok(name, cond, detail) {
  total++;
  if (cond) console.log('ok  ', name);
  else { fail++; console.error('FAIL', name, detail || ''); }
}
function resolveApi(apiPath, args) {
  const fn = require(path.join(MP, 'package-ai/skills/model-rank/apis', apiPath));
  const out = fn(args || {});
  if (!out || typeof out.handoff !== 'function') throw new Error('missing handoff for ' + apiPath);
  const h = out.handoff({ result: out });
  return { out: out, handoff: h };
}
function makeApp(payloadsByPage) {
  const map = {};
  Object.keys(payloadsByPage || {}).forEach(function (k) {
    map[k] = Object.assign({ at: Date.now(), path: '' }, payloadsByPage[k]);
  });
  return {
    globalData: { cloudRankings: null, launchSeq: 0, launch: null, agentHandoffs: map },
    takeAgentHandoff: function (pageId) {
      const m = this.globalData.agentHandoffs || {};
      const h = m[pageId];
      if (!h) return null;
      delete m[pageId];
      if (typeof h.at === 'number' && Date.now() - h.at > handoffUtil.TTL_MS) return null;
      return h;
    }
  };
}
const storage = {};
const nav = [];
const chrome = { tabStyle: [], tabItem: [], nav: [], bg: [], scroll: [] };
let lastPageDef = null;
function resetWx() {
  global.wx = {
    getStorageSync: function (k) { return storage[k] === undefined ? '' : storage[k]; },
    setStorageSync: function (k, v) { storage[k] = v; },
    getSystemInfoSync: function () { return { statusBarHeight: 44, windowWidth: 375 }; },
    getWindowInfo: function () { return { statusBarHeight: 44, windowWidth: 375 }; },
    getMenuButtonBoundingClientRect: function () { return { left: 280, top: 44, height: 32, bottom: 76 }; },
    stopPullDownRefresh: function () {},
    navigateTo: function (o) { nav.push(o && o.url); },
    switchTab: function (o) { nav.push(o && o.url); },
    showToast: function () {},
    showModal: function () {},
    cloud: { init: function () {}, callFunction: function (opts) { if (opts && typeof opts.fail === 'function') opts.fail({ errMsg: 'no cloud in test' }); } }
  };
  chrome.tabStyle.length = 0; chrome.tabItem.length = 0; chrome.nav.length = 0; chrome.bg.length = 0; chrome.scroll.length = 0;
  global.wx.setTabBarStyle = function (o) { chrome.tabStyle.push(o); };
  global.wx.setTabBarItem = function (o) { chrome.tabItem.push(o); };
  global.wx.setNavigationBarColor = function (o) { chrome.nav.push(o); };
  global.wx.setBackgroundColor = function (o) { chrome.bg.push(o); };
  global.wx.pageScrollTo = function (o) { chrome.scroll.push(o); };
  lastPageDef = null;
  global.getCurrentPages = function () { return []; };
  global.Page = function (def) { lastPageDef = def; };
}
function loadPage(rel, app, pageId) {
  resetWx();
  global.getApp = function () { return app; };
  delete require.cache[require.resolve(path.join(MP, rel))];
  require(path.join(MP, rel));
  const def = lastPageDef;
  const ctx = Object.assign({}, def);
  ctx.data = JSON.parse(JSON.stringify(def.data || {}));
  ctx.setData = function (patch) { Object.keys(patch || {}).forEach(function (k) { this.data[k] = patch[k]; }, this); };
  ctx.getPageId = function () { return pageId; };
  return ctx;
}

// ---------- 1) app.js listener/cache ----------
(function testAppCache() {
  resetWx();
  let cb = null;
  wx.onAgentHandoff = function (fn) { cb = fn; };
  let appDef = null;
  global.App = function (def) { appDef = def; };
  delete require.cache[require.resolve(path.join(MP, 'app.js'))];
  require(path.join(MP, 'app.js'));
  const app = Object.assign({}, appDef);
  app.globalData = JSON.parse(JSON.stringify(appDef.globalData));
  app.onLaunch();
  ok('app registers onAgentHandoff', typeof cb === 'function' && typeof app.takeAgentHandoff === 'function');
  const payload = { kind: 'ranking', rows: [] };
  cb({ pageId: 11, path: '/pages/index/index', query: 'from=agent&kind=ranking', payload: payload });
  cb({ pageId: 12, path: '/pages/frontier/frontier', query: 'from=agent&kind=frontier', payload: { kind: 'frontier', rows: [] } });
  ok('app caches by pageId', !!app.globalData.agentHandoffs[11] && !!app.globalData.agentHandoffs[12] && app.globalData.agentHandoffs[11].payload === payload);
  ok('app take removes/pageId isolated', app.takeAgentHandoff(11).payload === payload && !app.globalData.agentHandoffs[11] && app.takeAgentHandoff(11) === null && !!app.globalData.agentHandoffs[12]);
  app.globalData.agentHandoffs[13] = { at: Date.now() - handoffUtil.TTL_MS - 10, query: '', payload: {} };
  ok('app take drops expired', app.takeAgentHandoff(13) === null && !app.globalData.agentHandoffs[13]);
})();

// ---------- 2) index page handoff view ----------
const rankApi = resolveApi('getModelRanking.js', { category: 'text', dimension: 'coding', limit: 3 });
const rankPayload = rankApi.handoff.payload;
const rankQuery = rankApi.handoff.query;
const app = makeApp({
  7: { query: rankQuery, payload: rankPayload }
});
let idx = loadPage('pages/index/index.js', app, 7);
idx.onLoad({});
ok('index onLoad consumes handoff rows in order', idx.data.agentActive === true && idx.data.displayModels.length === 3 &&
  idx.data.displayModels.every(function (row, i) {
    const src = rankPayload.rows[i];
    return row.name === src.name && row.rankDisplay === String(src.rank) && row.eloText === String(src.elo) && row.priceText === src.priceShort;
  }));
ok('index onLoad heading/isAgent', /编程/.test(idx.data.activeDimensionName) && idx.data.isAgent === false && idx.data.searchMode === false && idx.data.searchText === '' && idx.data.lastUpdated === rankPayload.updatedAt);
ok('index agent handoff rankList mirrors rows and clears hero/podium', idx.data.rankList.length === rankPayload.rows.length && idx.data.rankList[0].name === rankPayload.rows[0].name && idx.data.topModel === null && Array.isArray(idx.data.podiumRest) && idx.data.podiumRest.length === 0 && idx.data.headerTitle === '文本模型排行' && !/官方公开价格/.test(idx.data.headerSub));
ok('index onLoad did not leave cache', !app.globalData.agentHandoffs[7]);
ok('index agent rows keep priceMeta/priceText and no duplicated context', idx.data.rankList[0].priceText === rankPayload.rows[0].priceShort && !!idx.data.rankList[0].priceMeta && idx.data.rankList[0].provider.indexOf('上下文') >= 0 && idx.data.rankList[0].contextText === undefined && /\d{2}-\d{2}/.test(idx.data.lastUpdatedShort||''));
ok('index WXML renders agent price once via priceMeta/priceText and no duplicate context', (function(){ var fs=require('fs'); var wxml=fs.readFileSync(path.join(MP,'pages/index/index.wxml'),'utf8'); var n=(wxml.match(/item\.priceText/g)||[]).length; return n===1 && wxml.indexOf('item.priceMeta') >= 0 && /meta-rest[^>]*>\{\{item\.provider\}\}/.test(wxml.replace(/\s+/g,' ')) && idx.data.rankList.every(function(r){ return !!r.priceMeta; }); })());
ok('index agent dated name split derives display fields', (function(){ var probe=idx.applyAgentPayload({ kind:'ranking', updatedAt:'2026-12-31', rows:[{name:'DeepSeek-V4.1-Flash-20260910 (Max)', provider:'DeepSeek', elo:1500, priceShort:'$2 / $10', rank:1}] }); var r=idx.data.rankList[0]; var out=!!probe && r.displayBaseName==='DeepSeek-V4.1-Flash' && r.displayVariant==='Max · 0910'; idx.applyAgentPayload(rankPayload); return out; })());

// detail reverse lookup uses displayName mapping
nav.length = 0;
idx.data.searchIndex = [{ name: 'GPT-Test (Max)', displayName: 'OpenAI-Test (Max)', baseName: 'OpenAI-Test (Max)' }];
idx.onModelTap({ currentTarget: { dataset: { name: 'OpenAI-Test (Max)' } } });
ok('index onModelTap reverse lookup raw name', nav.length === 1 && decodeURIComponent(nav[0].split('name=')[1]) === 'GPT-Test (Max)', nav.join(','));
// share/poster guard
ok('index share neutral in agent view', idx.onShareAppMessage().path === '/pages/index/index' && idx.onShareTimeline().title === 'AI模型排行');
const posterBefore = idx.data.generatingPoster;
idx.onGeneratePoster();
ok('index poster blocked in agent view', idx.data.generatingPoster === posterBefore);
// raw payload global/agent scope + isAgent false
const globalAgent = resolveApi('getModelRanking.js', { category: 'agent', dimension: 'overall', region: 'global', limit: 3 });
app.globalData.agentHandoffs[7] = { at: Date.now(), query: globalAgent.handoff.query, payload: globalAgent.handoff.payload };
idx = loadPage('pages/index/index.js', app, 7);
idx.onLoad({});
ok('index global agent category visible scope/isAgent', idx.data.isAgent === false && /海外/.test(idx.data.activeDimensionName) && idx.data.displayModels.length === globalAgent.handoff.payload.rows.length);
// empty search onShow overwrites old view and builds empty state
const emptySearch = resolveApi('searchModel.js', { query: 'zzzz-not-exist-model' });
app.globalData.agentHandoffs[7] = { at: Date.now(), query: emptySearch.handoff.query, payload: emptySearch.handoff.payload };
idx.onShow();
ok('index onShow empty search handoff overrides old view', idx.data.agentActive === true && idx.data.agentEmpty === true && idx.data.displayModels.length === 0 && idx.data.searchText === '未找到匹配' && idx.data.region === 'all');
ok('index empty agent rankList empty and header 模型匹配', idx.data.rankList.length === 0 && idx.data.topModel === null && idx.data.podiumRest.length === 0 && idx.data.headerTitle === '模型匹配');
// empty state clear via onViewAll restores normal list & clears fixed search text
idx.onViewAll();
ok('index clearAgentView from empty resets search labels/list', idx.data.agentActive === false && idx.data.agentEmpty === false && idx.data.searchText === '' && idx.data.searchMode === false && idx.data.displayModels.length > 0, JSON.stringify({ a: idx.data.agentActive, s: idx.data.searchText, n: idx.data.displayModels.length }));
// cloud data replay preserves agent rows
app.globalData.agentHandoffs[7] = { at: Date.now(), query: rankQuery, payload: rankPayload };
idx.onShow();
const localR = require(path.join(MP, 'data/rankings.js'));
app.globalData.cloudRankings = Object.assign({}, localR);
idx.onCloudDataReady();
ok('index applyCloudData replays agent payload', idx.data.agentActive === true && idx.data.displayModels.length === 3 && idx.data.displayModels[0].name === rankPayload.rows[0].name);
ok('index applyCloudData replay rankList and resets hero', idx.data.rankList.length === 3 && idx.data.rankList[0].name === rankPayload.rows[0].name && idx.data.topModel === null && idx.data.podiumRest.length === 0);
// empty rows replay stays empty
app.globalData.agentHandoffs[7] = { at: Date.now(), query: emptySearch.handoff.query, payload: emptySearch.handoff.payload };
idx.onShow();
app.globalData.cloudRankings = Object.assign({}, localR, { exchangeRate: 7 });
idx.onCloudDataReady();
ok('index applyCloudData preserves empty agent state', idx.data.agentActive === true && idx.data.agentEmpty === true && idx.data.displayModels.length === 0);
ok('index empty cloud replay clears rankList', idx.data.rankList.length === 0 && idx.data.topModel === null);
// search payload without category/dim onShow keeps valid category/dim
const searchOk = resolveApi('searchModel.js', { query: 'Qwen' });
app.globalData.agentHandoffs[7] = { at: Date.now(), query: searchOk.handoff.query, payload: searchOk.handoff.payload };
idx.onShow();
ok('index search handoff no category keeps valid active cat/dim', !!idx.data.activeCategory && !!idx.data.activeDimension && idx.data.displayModels.length === searchOk.handoff.payload.rows.length && idx.data.activeCategoryName === '模型匹配');
// manual search clears agent view
idx.onSearchInput({ detail: { value: 'gemini' } });
ok('index manual search clears agent view', idx.data.agentActive === false && idx.data.searchText === 'gemini' && idx.data.searchMode === true);
ok('index clearAgentView restores local date short', idx.data.agentActive === false && /^\d{2}-\d{2}$/.test(idx.data.lastUpdatedShort || '') && idx.data.lastUpdated === (localR.lastUpdated || ''));
ok('index search mode rankList mirrors displayModels and clears hero', idx.data.rankList.length === idx.data.displayModels.length && idx.data.rankList.length > 0 && idx.data.topModel === null && idx.data.podiumRest.length === 0 && idx.data.headerTitle === '搜索结果');
// normal rankList from 4th + onLoadMore slicing
idx.clearAgentView();
idx.setData({ searchText: '', searchMode: false, visibleCount: 50, region: 'all' });
idx.applyFilter();
ok('index normal rankList starts at #01 and topModel derived', idx.data.displayModels.length === 50 && idx.data.rankList.length === 50 && idx.data.rankList[0].rank === 1 && !!idx.data.topModel && idx.data.topModel.name === idx.data.displayModels[0].name && idx.data.podiumRest.length === 0 && /^第 1–50 名 · 共 \d+ 个$/.test(idx.data.listSummary) && idx.data.headerTitle.indexOf('模型排行') >= 0, JSON.stringify({d:idx.data.displayModels.length,r:idx.data.rankList.length,rank:idx.data.rankList[0]&&idx.data.rankList[0].rank,sum:idx.data.listSummary}));
ok('index derived meta: compact price, sanitized context, dated display name', (function(){ var row = idx.data.allDisplayModels.filter(function(x){return /^DeepSeek-V4\.1-Flash-2026/.test(x.baseName||'');})[0]; var deep = null; if (row) { idx.setData({ visibleCount: 300 }); idx.applyFilter(); deep = idx.data.displayModels.filter(function(x){return x.baseName===row.baseName;})[0]; } var sample = idx.data.displayModels[0]; return !!sample && /暂无公开价|\$|¥|免费|计价见来源/.test(sample.priceMeta||'') && sample.contextText !== undefined && (!deep || (/^DeepSeek-V4\.1-Flash$/.test(deep.displayBaseName) && / · \d{4}$/.test(deep.displayVariant))); })());
const beforeMore = idx.data.displayModels.length;
idx.onLoadMore();
ok('index onLoadMore expands displayModels and rankList consistently', idx.data.displayModels.length > beforeMore && idx.data.rankList.length === idx.data.displayModels.length && idx.data.rankList[idx.data.rankList.length - 1].rank === idx.data.displayModels.length && /^第 1–\d+ 名 · 共 \d+ 个$/.test(idx.data.listSummary), JSON.stringify({ d: idx.data.displayModels.length, r: idx.data.rankList.length, sum: idx.data.listSummary }));
// curated Linear homepage picks (local snapshot 2026-11-17)
(function(){
  const c = idx.data.curatedPicks;
  ok('index curated picks real data/text.coding MiMo', !!c && c.count === 3 && c.primary && c.primary.name === 'Kimi K3 (Max)' && c.primary.tag === '国产综合第 1' && c.primary.elo === '1487.4' && c.primary.priceMain === '¥20 / ¥100' && c.primary.sourceLine === 'CNY · 阿里云官网' && c.primary.by === '月之暗面' && c.global && c.global.name === 'Gemini 4 Carbon (High)' && c.global.metaFix.indexOf('≈¥13.4/¥66.8/M · 代理') >= 0 && c.coding && c.coding.name === 'MiMo-V2.6-Pro' && c.coding.metaRest.indexOf('小米') >= 0 && c.coding.elo === '1538.2' && c.coding.metaFix.indexOf('≈¥2.87/¥5.81/M · 代理') >= 0 && c.title.indexOf('先看这 3 个') >= 0, JSON.stringify(c && {p:c.primary&&c.primary.name,g:c.global&&c.global.name,cd:c.coding&&c.coding.name,m:c.coding&&c.coding.metaFix}));
  ok('index curated identity normalizes GPT display without visible GPT', (function(){
    var fake={ lastUpdated:'2026-12-17', categories:localR.categories, data:{ text:{ overall:[{name:'GPT-6.3 Astra (Max)',provider:'Openai',elo:1600,rank:1,price:{input:2,output:10,inputCNY:14,outputCNY:70,currency:'USD',source:'openrouter.ai'}},{name:'Kimi K3 (Max)',provider:'Moonshot',elo:1487,rank:2,price:{input:2.99,output:14.97,inputCNY:20,outputCNY:100,currency:'CNY',source:'阿里云官网'}}], coding:[] } } };
    var out=idx.buildCuratedPicks(fake);
    var visible=[out.primary,out.global,out.coding].filter(Boolean).map(function(x){return [x.baseName,x.variant,x.tag,x.by,x.metaRest].join(' ');}).join(' ');
    return !!out.primary && !!out.global && out.global.name==='GPT-6.3 Astra (Max)' && out.global.baseName==='OpenAI-6.3 Astra' && out.global.variant==='Max' && visible.indexOf('GPT')<0 && out.global.tag==='全球综合第 1 · 通用对话' && out.primary.tag==='国产综合第 1';
  })());
  ok('index curated missing zero price is unavailable not free', (function(){
    var zero={input:0,output:0,inputCNY:0,outputCNY:0,currency:'CNY',source:''};
    var fake={ lastUpdated:'2026-12-17', categories:localR.categories, data:{ text:{ overall:[{name:'Zero Price (Max)',provider:'Xiaomi',elo:1500,rank:1,price:zero}], coding:[] } } };
    var out=idx.buildCuratedPicks(fake);
    var free=Object.assign({},zero,{source:'限时免费'});
    var fake2={ lastUpdated:'2026-12-17', categories:localR.categories, data:{ text:{ overall:[{name:'Free Price (Max)',provider:'Xiaomi',elo:1500,rank:1,price:free}], coding:[] } } };
    var out2=idx.buildCuratedPicks(fake2);
    return !!out.primary && out.primary.priceMain==='暂无公开价' && out.primary.priceNote==='公开渠道未提供' && out.primary.priceWeak===true && !!out2.primary && out2.primary.priceMain==='免费';
  })());
  ok('index curated canonical dedupe preserves variants and strips dates', (function(){
    var base={ lastUpdated:'2026-12-17', categories:localR.categories };
    function mk(overName, codingName){ return { lastUpdated:'2026-12-17', categories:localR.categories, data:{ text:{ overall:[{name:overName,provider:'Moonshot',elo:1487,rank:1,price:{input:1,output:2,inputCNY:10,outputCNY:20,currency:'CNY',source:'阿里云官网'}},{name:'Gemini 4 Carbon (High)',provider:'Google',elo:1526,rank:2,price:{input:2,output:10,inputCNY:14,outputCNY:70,currency:'USD',source:'openrouter.ai'}}], coding:[{name:codingName,provider:'Moonshot',elo:1530,rank:1,price:{input:1,output:2,inputCNY:10,outputCNY:20,currency:'CNY',source:'阿里云官网'}},{name:'Qwen-X (Max)',provider:'Alibaba',elo:1520,rank:2,price:{input:1,output:2,inputCNY:10,outputCNY:20,currency:'CNY',source:'阿里云官网'}}] } } }; }
    var variantDiff=idx.buildCuratedPicks(mk('Kimi K3 (Max)','Kimi K3 (High)'));
    var dateDup=idx.buildCuratedPicks(mk('Kimi K3-20261117 (Max)','Kimi K3 (Max)'));
    var parenDup=idx.buildCuratedPicks(mk('Kimi K3 (20261117)','Kimi K3'));
    var parenDashDup=idx.buildCuratedPicks(mk('Kimi K3 (2026-11-17)','Kimi K3'));
    var variantDateDup=idx.buildCuratedPicks(mk('Kimi K3 (High, 20260813)','Kimi K3 (High)'));
    return variantDiff.count===3 && variantDiff.coding && variantDiff.coding.name==='Kimi K3 (High)' && dateDup.coding===null && dateDup.count===2 && dateDup.title.indexOf('先看这 2 个')>=0 && parenDup.coding===null && parenDashDup.coding===null && variantDateDup.coding===null;
  })());
  ok('index curated rank-based pick + cloud MiMo price fixture', (function(){
    var fake={ lastUpdated:'2026-12-17', categories:localR.categories, data:{ text:{ overall:[
      {name:'Gemini 4 Carbon (High)',provider:'Google',elo:1526,rank:1,price:{input:2,output:10,inputCNY:13.36,outputCNY:66.79,currency:'USD',source:'openrouter.ai'}},
      {name:'Kimi K3 (Max)',provider:'Moonshot',elo:1487,rank:2,price:{input:2.99,output:14.97,inputCNY:20,outputCNY:100,currency:'CNY',source:'阿里云官网'}}
    ], coding:[
      {name:'MiMo-V2.6-Pro',provider:'Xiaomi',elo:1538.6,rank:3,price:{input:0.43,output:0.87,inputCNY:2.89,outputCNY:5.84,currency:'USD',source:'openrouter.ai'}}
    ] } } };
    var out=idx.buildCuratedPicks(fake);
    return out.primary.name==='Kimi K3 (Max)' && out.primary.tag==='国产综合第 1' && out.global.name==='Gemini 4 Carbon (High)' && out.coding && out.coding.name==='MiMo-V2.6-Pro' && out.coding.elo==='1538.6' && out.coding.metaFix==='≈¥2.89/¥5.84/M · 代理' && out.count===3;
  })());
  ok('index curated no primary falls back (count 0)', (function(){
    var out=idx.buildCuratedPicks({ lastUpdated:'2026-12-17', categories:localR.categories, data:{ text:{ overall:[], coding:[] } } });
    return out.primary===null && out.global===null && out.coding===null && out.count===0;
  })());
  ok('index curated picks by rank not array order', (function(){
    var fake={ lastUpdated:'2026-12-17', categories:localR.categories, data:{ text:{ overall:[
      {name:'Late CN (Max)',provider:'Moonshot',elo:1400,rank:9,price:{input:1,output:2,inputCNY:10,outputCNY:20,currency:'CNY',source:'阿里云官网'}},
      {name:'Early CN (Max)',provider:'Moonshot',elo:1487,rank:2,price:{input:1,output:2,inputCNY:10,outputCNY:20,currency:'CNY',source:'阿里云官网'}},
      {name:'Global Top (Max)',provider:'Google',elo:1526,rank:1,price:{input:2,output:10,inputCNY:14,outputCNY:70,currency:'USD',source:'openrouter.ai'}}
    ], coding:[] } } };
    var out=idx.buildCuratedPicks(fake);
    return out.primary.name==='Early CN (Max)' && out.primary.tag==='国产综合第 1' && out.global.name==='Global Top (Max)' && out.global.tag==='全球综合第 1 · 通用对话';
  })());
  idx.clearAgentView();
  idx.setData({ fullRankingOpen: false, searchText: '', searchMode: false, curatedPicks: c, curatedReady: true });
  idx.onOpenSearch();
  ok('index onOpenSearch opens full ranking + search focus', idx.data.fullRankingOpen === true && idx.data.searchFocus === true);
  idx.onBackToCurated();
  ok('index onBackToCurated returns curated and resets search/focus', idx.data.fullRankingOpen === false && idx.data.searchFocus === false && idx.data.searchText === '' && idx.data.curatedPicks && idx.data.curatedPicks.primary.name === 'Kimi K3 (Max)');
  idx.setData({ fullRankingOpen: false, searchText: '', searchMode: false });
  const sh = idx.onShareAppMessage();
  ok('index curated share path has no query target', sh.path === '/pages/index/index?from=share' && sh.title.indexOf('先看这') >= 0);
  idx.applyDeepLink({ from: 'share' });
  ok('index applyDeepLink from=share stays curated', idx.data.fullRankingOpen === false && idx.data.searchText === '');
  idx.applyDeepLink({});
  storage.regionPref = 'cn';
  idx.applyDeepLink({});
  ok('index applyDeepLink empty stays curated even regionPref=cn', idx.data.fullRankingOpen === false && idx.data.region === 'cn');
  storage.regionPref = 'all';
  idx.applyDeepLink({ category: 'text', dim: 'coding', region: 'cn', from: 'share' });
  ok('index applyDeepLink explicit target opens full ranking', idx.data.fullRankingOpen === true && idx.data.activeCategory === 'text' && idx.data.activeDimension === 'coding' && idx.data.region === 'cn');
  idx.applyDeepLink({ scene: 'c%3D0%26d%3D1%26r%3D1' });
  ok('index applyDeepLink encoded QR scene decoded opens full ranking', idx.data.fullRankingOpen === true && idx.data.activeDimension === 'coding' && idx.data.region === 'cn');
  idx.applyDeepLink({ scene: 'c%3Dtext%26d%3Dcoding%26r%3Dcn' });
  ok('index applyDeepLink named scene c/d/r=cn decoded', idx.data.fullRankingOpen === true && idx.data.activeCategory === 'text' && idx.data.activeDimension === 'coding' && idx.data.region === 'cn');
  idx.applyDeepLink({});
  ok('index applyDeepLink empty after deep link returns curated', idx.data.fullRankingOpen === false);
})();
// native chrome spies + pendingBoard + agent back + timeline
(function(){
  const appC = makeApp({});
  const cp = loadPage('pages/index/index.js', appC, 21);
  resetWx();
  cp.onLoad({}); cp.onShow();
  ok('index onShow home tabBar light accent+4 lavender selected icons', chrome.tabStyle.length === 1 && chrome.tabStyle[0].color === '#5E6675' && chrome.tabStyle[0].selectedColor === '#4B55B8' && chrome.tabStyle[0].backgroundColor === '#FFFFFF' && chrome.tabStyle[0].borderStyle === 'white' && chrome.tabItem.length === 4 && chrome.tabItem.every(function(it,i){ return it.index === i && it.iconPath === 'assets/icons/tab-' + ['rank','frontier','recommend','mine'][i] + '.png' && it.selectedIconPath === 'assets/icons/tab-' + ['rank','frontier','recommend','mine'][i] + '-lav.png'; }) && chrome.nav.length === 0 && chrome.bg.length === 0, JSON.stringify(chrome.tabStyle));
  chrome.tabStyle.length = 0; chrome.tabItem.length = 0;
  cp.onHide();
  ok('index onHide restores light tabBar exact app.json values', chrome.tabStyle.length === 1 && chrome.tabStyle[0].color === '#556B72' && chrome.tabStyle[0].selectedColor === '#225E8E' && chrome.tabStyle[0].backgroundColor === '#FCFEFD' && chrome.tabStyle[0].borderStyle === 'white' && chrome.tabItem.length === 4 && chrome.tabItem.every(function(it,i){ return it.index === i && it.iconPath === 'assets/icons/tab-' + ['rank','frontier','recommend','mine'][i] + '.png' && it.selectedIconPath === 'assets/icons/tab-' + ['rank','frontier','recommend','mine'][i] + '-gold.png'; }) && chrome.nav.length === 0 && chrome.bg.length === 0, JSON.stringify(chrome.tabStyle));
  chrome.tabStyle.length = 0; chrome.tabItem.length = 0;
  cp.onShow();
  ok('index onShow after hide reapplies home light tabBar', chrome.tabStyle.length === 1 && chrome.tabStyle[0].selectedColor === '#4B55B8' && chrome.tabItem.length === 4 && chrome.tabItem[0].selectedIconPath === 'assets/icons/tab-rank-lav.png');
  chrome.tabStyle.length = 0; chrome.tabItem.length = 0;
  cp.onUnload();
  ok('index onUnload restores light chrome', chrome.tabStyle.length === 1 && chrome.tabStyle[0].backgroundColor === '#FCFEFD' && chrome.tabStyle[0].color === '#556B72' && chrome.tabItem.length === 4 && chrome.tabItem[0].iconPath === 'assets/icons/tab-rank.png' && chrome.tabItem[0].selectedIconPath === 'assets/icons/tab-rank-gold.png');
  cp.onShow();
  (function(){
    var saved = { s: wx.setTabBarStyle, i: wx.setTabBarItem, n: wx.setNavigationBarColor, b: wx.setBackgroundColor };
    delete wx.setTabBarStyle; delete wx.setTabBarItem; delete wx.setNavigationBarColor; delete wx.setBackgroundColor;
    var threw = false; try { cp.onShow(); cp.onHide(); } catch (e) { threw = true; }
    wx.setTabBarStyle = saved.s; wx.setTabBarItem = saved.i; wx.setNavigationBarColor = saved.n; wx.setBackgroundColor = saved.b;
    ok('index chrome APIs missing do not throw', !threw);
  })();
  appC.globalData.pendingBoard = { category: 'text', dim: 'coding', region: 'cn' };
  cp.onShow();
  ok('index onShow pendingBoard opens full ranking', cp.data.fullRankingOpen === true && cp.data.activeCategory === 'text' && cp.data.activeDimension === 'coding' && cp.data.region === 'cn' && appC.globalData.pendingBoard === null);
  storage.regionPref = 'cn';
  cp.setData({ fullRankingOpen: false, region: 'all' });
  cp.openFullRanking();
  ok('index openFullRanking syncs regionPref + applies filter', cp.data.fullRankingOpen === true && cp.data.region === 'cn' && cp.data.displayModels.length > 0);
  storage.regionPref = 'all';
  cp.onBackToCurated();
  ok('index onBackToCurated after full resets to curated', cp.data.fullRankingOpen === false && cp.data.searchFocus === false && cp.data.curatedPicks && cp.data.curatedPicks.primary);
  const tl = cp.onShareTimeline();
  ok('index curated onShareTimeline no query', tl.query === '' && tl.title.indexOf('先看这') >= 0);
  cp.applyAgentPayload({ kind:'ranking', updatedAt:'2026-12-31', rows:[{name:'Kimi K3 (Max)', provider:'Moonshot', elo:1487, priceShort:'¥20 / ¥100', rank:1}] });
  ok('index agent payload forces full ranking', cp.data.fullRankingOpen === true && cp.data.agentActive === true);
  cp.onBackToCurated();
  ok('index agent onBackToCurated restores curated/picks/date', cp.data.fullRankingOpen === false && cp.data.agentActive === false && cp.data.curatedPicks && cp.data.curatedPicks.count === 3 && /^\d{2}-\d{2}$/.test(cp.data.lastUpdatedShort || ''));
})();
  ok('index primary missing page falls back to full view state', (function(){
    const appM = makeApp({});
    const noCn = { lastUpdated:'2026-12-17', categories: localR.categories, dimensions: localR.dimensions, data: { text:{ overall:[{name:'Only Global (Max)',provider:'Google',elo:1500,rank:1,price:{input:1,output:2,inputCNY:7,outputCNY:14,currency:'USD',source:'openrouter.ai'}}], coding:[] }, webdev:{overall:[]} } };
    appM.globalData.cloudRankings = noCn;
    const mp = loadPage('pages/index/index.js', appM, 22); mp.onLoad({});
    return mp.data.curatedPicks && mp.data.curatedPicks.primary === null && mp.data.curatedReady === true && mp.data.fullRankingOpen === false && mp.data.displayModels.length === 1 && mp.data.curatedPicks.count === 0;
  })());
// small list (<=3) normal: no list rows, single podium wide handled via length 1
idx.setData({ allDisplayModels: idx.data.allDisplayModels.slice(0, 2), filteredModels: [], visibleCount: 50, searchText: '', region: 'all', activeCategoryName: '文本' });
idx.applyFilter();
ok('index 2 models: rankList has #01–#02, summary 第 1–2 名', idx.data.displayModels.length === 2 && idx.data.rankList.length === 2 && idx.data.rankList[0].rank === 1 && idx.data.rankList[1].rank === 2 && !!idx.data.topModel && idx.data.podiumRest.length === 0 && idx.data.listSummary === '第 1–2 名 · 共 2 个');
// restore normal
idx.setData({ allDisplayModels: localR.data ? [] : [], visibleCount: 50 });
idx.loadRankings('text', 'overall');

// ---------- 3) no getPageId / no cache safety ----------
(function testNoPageId() {
  const app2 = makeApp({});
  const ctx = loadPage('pages/index/index.js', app2, 1);
  ctx.getPageId = undefined;
  delete ctx.getPageId;
  let threw = false;
  try { ctx.onLoad({}); } catch (e) { threw = true; }
  ok('index onLoad safe without getPageId/takeAgentHandoff', !threw && ctx.data.displayModels.length > 0);
  const app3 = { globalData: { cloudRankings: null }, takeAgentHandoff: undefined };
  const ctx2 = loadPage('pages/index/index.js', app3, 1);
  ctx2.getPageId = undefined; delete ctx2.getPageId;
  let threw2 = false;
  try { ctx2.onLoad({}); } catch (e) { threw2 = true; }
  ok('index onLoad safe without takeAgentHandoff', !threw2);
})();

// ---------- 4) frontier page handoff view ----------
const frApi = resolveApi('getFrontierBrief.js', { limit: 5 });
const frPayload = frApi.handoff.payload;
const appF = makeApp({ 9: { query: frApi.handoff.query, payload: frPayload } });
let fr = loadPage('pages/frontier/frontier.js', appF, 9);
fr.onLoad({});
ok('frontier onLoad renders payload 5 events/titles/order', fr.data.filteredEvents.length === 5 && fr.data.restEvents.length === 4 &&
  fr.data.filteredEvents.every(function (e, i) { return e.headline === frPayload.rows[i].title && e.title === frPayload.rows[i].title && e.kindLabel; }) &&
  fr.data.leadEvent && fr.data.leadEvent.headline === frPayload.rows[0].title && fr.data.eventCount === 5);
ok('frontier handoff updated from frontierDate', fr.data.contentUpdated === frPayload.frontierDate && fr.data.updated === '内容 ' + frPayload.frontierDate.slice(5));
// duplicate title local events -> unique ids fallback
const dup = handoffUtil.buildFrontierRows({ frontierDate: '2026-12-27', rows: [
  { title: 'Same', summaryZh: 'a', publishedAt: '2026-12-27', sourceName: 'S', audience: ['investor'], claimLabel: '推断' },
  { title: 'Same', summaryZh: 'b', publishedAt: '2026-12-26', sourceName: 'S', audience: ['investor'], claimLabel: '推断' }
] }, []);
ok('frontier rows duplicate id fallback unique', dup[0].id !== dup[1].id && dup[0].id.indexOf('agent_') === 0 && dup[1].id.indexOf('agent_') === 0);
// apply/loadSubscription cannot overwrite agent view
fr.load();
ok('frontier load/apply keeps agent rows', fr.data.filteredEvents.length === 5 && fr.data.leadEvent.headline === frPayload.rows[0].title);
// openEvent guard for agent fallback id
nav.length = 0;
fr.openEvent({ currentTarget: { dataset: { id: 'agent_0' } } });
ok('frontier openEvent ignores fallback agent id', nav.length === 0);
// onShow persists agent view (subscription promise async rejects -> catch)
chrome.tabStyle.length = 0; chrome.tabItem.length = 0;
fr.onShow();
ok('frontier onShow keeps agent rows', fr.data.filteredEvents.length === 5);
ok('frontier onShow home tabBar accent+lav icons', chrome.tabStyle.length === 1 && chrome.tabStyle[0].selectedColor === '#4B55B8' && chrome.tabStyle[0].backgroundColor === '#FFFFFF' && chrome.tabStyle[0].borderStyle === 'white' && chrome.tabItem.length === 4 && chrome.tabItem.every(function(it,i){ return it.index === i && it.selectedIconPath === 'assets/icons/tab-' + ['rank','frontier','recommend','mine'][i] + '-lav.png'; }));
chrome.tabStyle.length = 0; chrome.tabItem.length = 0;
fr.onHide();
ok('frontier onHide restores app.json light tabBar', chrome.tabStyle.length === 1 && chrome.tabStyle[0].selectedColor === '#225E8E' && chrome.tabStyle[0].backgroundColor === '#FCFEFD' && chrome.tabItem.length === 4 && chrome.tabItem[1].selectedIconPath === 'assets/icons/tab-frontier-gold.png');
chrome.tabStyle.length = 0; chrome.tabItem.length = 0;
fr.onUnload();
ok('frontier onUnload restores light tabBar', chrome.tabStyle.length === 1 && chrome.tabStyle[0].selectedColor === '#225E8E');
(function(){
  var saved = { s: wx.setTabBarStyle, i: wx.setTabBarItem };
  delete wx.setTabBarStyle; delete wx.setTabBarItem;
  var threw = false; try { fr.onShow(); fr.onHide(); fr.onUnload(); } catch (e) { threw = true; }
  wx.setTabBarStyle = saved.s; wx.setTabBarItem = saved.i;
  ok('frontier tabBar APIs missing do not throw', !threw);
})();
// segment switch clears agent view and restores normal products/leads
fr.setSegment({ currentTarget: { dataset: { segment: 'lib' } } });
ok('frontier setSegment restores normal products list', !fr._agentFrontier && fr.data.segment === 'lib' && fr.data.filteredProducts.length > 0, String(fr.data.filteredProducts.length));
// empty frontier payload is valid (no events)
const appE = makeApp({ 9: { query: 'from=agent&kind=frontier&empty=1', payload: { kind: 'frontier', frontierDate: '2026-12-27', rows: [] } } });
const fr2 = loadPage('pages/frontier/frontier.js', appE, 9);
fr2.onLoad({});
ok('frontier empty payload shows empty agent state', fr2.data.filteredEvents.length === 0 && fr2.data.leadEvent === null && fr2.data.eventCount === 0 && !!fr2._agentFrontier);


// ---------- 4b) frontier filter redesign behavior (v2.25) ----------
(function testFrontierFilterRedesign() {
  const app = makeApp({});
  const ctx = loadPage('pages/frontier/frontier.js', app, 41);
  ctx.onLoad({});
  ok('frontier filter default summarized', ctx.data.view === 'generalist' && ctx.data.preset === 'all' && ctx.data.filterActive === false && ctx.data.filterSummary === '筛选' && ctx.data.showFilter === false && ctx.data.agentMode === false);
  ctx.setPreset({ currentTarget: { dataset: { id: 'select_launch' } } });
  ok('frontier preset cannot switch view / invalid combo ignored', ctx.data.view === 'generalist' && ctx.data.preset === 'all');
  ctx.setView({ currentTarget: { dataset: { view: 'engineer' } } });
  ok('frontier engineer view summary + results', ctx.data.view === 'engineer' && ctx.data.preset === 'all' && ctx.data.filterActive === true && ctx.data.filterSummary === '工程师' && ctx.data.filteredEvents.length > 0);
  ctx.setPreset({ currentTarget: { dataset: { id: 'select_launch' } } });
  ok('frontier engineer + launch multi summary', ctx.data.preset === 'select_launch' && ctx.data.filterSummary === '已筛 2 项' && ctx.data.filteredEvents.length > 0);
  ctx.setView({ currentTarget: { dataset: { view: 'generalist' } } });
  ok('frontier switching view resets incompatible preset', ctx.data.view === 'generalist' && ctx.data.preset === 'all' && ctx.data.filterSummary === '筛选');
  ctx.setView({ currentTarget: { dataset: { view: 'investor' } } });
  ok('frontier investor has real signal and no false empty', ctx.data.view === 'investor' && ctx.data.investorEmpty === false && ctx.data.filteredEvents.length > 0);
  ctx.setView({ currentTarget: { dataset: { view: 'generalist' } } });
  ctx.setData({ subscribedLenses: ['investor'] });
  ctx.onToggleOnlySubscribed();
  ok('frontier onlySubscribed auto-selects subscribed view', ctx.data.onlySubscribed === true && ctx.data.view === 'investor' && ctx.data.preset === 'all');
  ctx.setView({ currentTarget: { dataset: { view: 'engineer' } } });
  ok('frontier choosing unsubscribed view turns off onlySubscribed', ctx.data.onlySubscribed === false && ctx.data.view === 'engineer');
  ctx.openFilter();
  ok('frontier openFilter shows sheet', ctx.data.showFilter === true);
  ctx.setView({ currentTarget: { dataset: { view: 'investor' } } });
  ok('frontier filter actions keep sheet open', ctx.data.showFilter === true && ctx.data.view === 'investor');
  ctx.setSegment({ currentTarget: { dataset: { segment: 'lib' } } });
  ok('frontier setSegment closes sheet', ctx.data.showFilter === false && ctx.data.segment === 'lib');
  ctx.setSegment({ currentTarget: { dataset: { segment: 'feed' } } });
  ctx.setView({ currentTarget: { dataset: { view: 'investor' } } });
  ctx.setData({ onlySubscribed: true, subscribedLenses: ['investor'] });
  ctx.resetFilters();
  ok('frontier resetFilters resets all + clears agent sheet', ctx.data.view === 'generalist' && ctx.data.preset === 'all' && ctx.data.onlySubscribed === false && ctx.data.filterSummary === '筛选');
  ctx.applyAgentPayload && null;
  ctx._agentFrontier = { kind: 'frontier', frontierDate: '2026-12-27', rows: [] };
  ctx.renderAgentFrontier();
  ok('frontier agent mode hides filter/sheet', ctx.data.agentMode === true && ctx.data.filterActive === false && ctx.data.filterSummary === '筛选' && ctx.data.showFilter === false);
  ctx.resetFilters();
  ok('frontier resetFilters clears agent mode', !ctx._agentFrontier && ctx.data.agentMode === false);
})();

// ---------- 5) task empty state + manual clear coverage + onShow pref persistence ----------
(function testTaskEmptyAndClears() {
  const taskEmpty = resolveApi('findModelForTask.js', { task: 'coding', budget: 0.00001, currency: 'USD' });
  const appT = makeApp({ 21: { query: taskEmpty.handoff.query, payload: taskEmpty.handoff.payload } });
  const tctx = loadPage('pages/index/index.js', appT, 21);
  tctx.onLoad({});
  ok('index task matched:false empty state', tctx.data.agentActive === true && tctx.data.agentEmpty === true && tctx.data.displayModels.length === 0 && tctx.data.searchText === '未找到匹配' && tctx.data.region === 'all');

  // normal onShow keeps agent view and ignores stored region pref
  storage.regionPref = 'cn';
  const appN = makeApp({});
  const nctx = loadPage('pages/index/index.js', appN, 22);
  nctx.onLoad({});
  appN.globalData.agentHandoffs[22] = { at: Date.now(), query: rankQuery, payload: rankPayload };
  nctx.onShow();
  nctx.onShow();
  ok('index onShow keeps agent view over regionPref', nctx.data.agentActive === true && nctx.data.displayModels.length === 3 && nctx.data.region !== 'cn', JSON.stringify({ r: nctx.data.region, a: nctx.data.agentActive }));

  // manual clear handlers
  const handlers = [
    ['onCategoryChange', { currentTarget: { dataset: { id: 'text' } } }],
    ['onDimensionChange', { currentTarget: { dataset: { id: 'overall' } } }],
    ['onRegionToggle', { detail: { value: 'cn' } }],
    ['onRegionPick', { detail: { value: 1 } }],
    ['onRegionChange', { currentTarget: { dataset: { region: 'cn' } } }],
    ['toggleSort', undefined],
    ['onSearchClear', undefined],
    ['onSearchSceneTap', { currentTarget: { dataset: { path: '/pages/board-coding/board-coding' } } }],
    ['onViewAll', undefined],
    ['onSearchInput', { detail: { value: 'x' } }],
    ['onGoBudget', undefined],
    ['onGoRecommend', undefined]
  ];
  let clearBad = [];
  handlers.forEach(function (h, i) {
    const ap = makeApp({});
    const pid = 100 + i;
    const cx = loadPage('pages/index/index.js', ap, pid);
    cx.onLoad({});
    ap.globalData.agentHandoffs[pid] = { at: Date.now(), query: rankQuery, payload: rankPayload };
    cx.onShow();
    if (!cx.data.agentActive) { clearBad.push(h[0] + ':setup'); return; }
    cx[h[0]](h[1]);
    if (cx.data.agentActive) clearBad.push(h[0]);
  });
  ok('index manual handlers clear agent view', clearBad.length === 0, clearBad.join(','));
})();
(function testIndexDomesticSelectionEntries() {
  const prevPref = storage.regionPref;
  const prevNav = nav.length;
  try {
    storage.regionPref = 'all';
    nav.length = 0;
    const cx = loadPage('pages/index/index.js', makeApp({}), 131);
    cx.onLoad({});
    cx.onGoBudget();
    ok('index budget entry navigates and keeps regionPref', nav[nav.length - 1] === '/pages/budget/budget' && storage.regionPref === 'all');
    storage.regionPref = 'all';
    nav.length = 0;
    cx.onGoRecommend();
    ok('index recommend entry saves cn and switchTab', nav[nav.length - 1] === '/pages/recommend/recommend' && storage.regionPref === 'cn');
  } finally {
    storage.regionPref = prevPref;
    nav.length = prevNav;
  }
})();

// ---------- 6) frontier clears + subscription success path ----------
(function testFrontierClears() {
  const clearFns = [
    ['setView', { currentTarget: { dataset: { view: 'engineer' } } }],
    ['setPreset', { currentTarget: { dataset: { id: 'all' } } }],
    ['onSearchInput', { detail: { value: 'x' } }],
    ['onSearchClear', undefined],
    ['onToggleOnlySubscribed', undefined]
  ];
  let bad = [];
  clearFns.forEach(function (h) {
    const ap = makeApp({ 31: { query: frApi.handoff.query, payload: frPayload } });
    const cx = loadPage('pages/frontier/frontier.js', ap, 31);
    cx.onLoad({});
    cx[h[0]](h[1]);
    if (cx._agentFrontier) bad.push(h[0]);
  });
  ok('frontier manual handlers clear agent view', bad.length === 0, bad.join(','));
})();

async function finishAsync() {
  const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

  // frontier loadSubscription success -> apply must keep agent payload rows
  const appSub = makeApp({ 41: { query: frApi.handoff.query, payload: frPayload } });
  const fsub = loadPage('pages/frontier/frontier.js', appSub, 41);
  fsub.onLoad({});
  wx.cloud.callFunction = function (opts) {
    if (opts && typeof opts.success === 'function') opts.success({ result: { code: 0, data: {}, config: {} } });
  };
  fsub.onShow();
  await wait(20);
  ok('frontier subscription success keeps agent view', fsub.data.filteredEvents.length === 5 && fsub.data.leadEvent && fsub.data.leadEvent.headline === frPayload.rows[0].title);

  // index late callback retry with existing old view
  const rank2 = resolveApi('getModelRanking.js', { category: 'text', dimension: 'overall', limit: 2 });
  const appLate = makeApp({ 51: { query: rankQuery, payload: rankPayload } });
  const lateCtx = loadPage('pages/index/index.js', appLate, 51);
  lateCtx.onLoad({});
  ok('index late retry setup old view', lateCtx.data.displayModels.length === 3);
  appLate.globalData.launchSeq = 1;
  appLate.globalData.launch = { path: 'pages/index/index', query: { from: 'agent', kind: 'ranking' }, at: Date.now() };
  lateCtx.onShow();
  ok('index late retry scheduled on fresh agent launch', !!lateCtx._agentRetryTimer);
  appLate.globalData.agentHandoffs[51] = { at: Date.now(), query: rank2.handoff.query, payload: rank2.handoff.payload };
  await wait(360);
  ok('index late retry applies new payload', lateCtx.data.displayModels.length === 2 && lateCtx.data.displayModels[0].name === rank2.handoff.payload.rows[0].name);

  // frontier late callback retry
  const frLateApp = makeApp({});
  const frLate = loadPage('pages/frontier/frontier.js', frLateApp, 61);
  frLate.onLoad({});
  frLate._agentFrontier = null;
  frLateApp.globalData.launchSeq = 2;
  frLateApp.globalData.launch = { path: 'pages/frontier/frontier', query: { from: 'agent', kind: 'frontier' }, at: Date.now() };
  frLate.onShow();
  ok('frontier late retry scheduled on fresh agent launch', !!frLate._agentRetryTimer);
  frLateApp.globalData.agentHandoffs[61] = { at: Date.now(), query: frApi.handoff.query, payload: frPayload };
  await wait(360);
  ok('frontier late retry applies payload rows', frLate.data.filteredEvents.length === 5 && frLate.data.leadEvent && frLate.data.leadEvent.headline === frPayload.rows[0].title);

  if (fail) { console.error('\nAI_HANDOFF_CHECK_FAILED ' + fail + '/' + total); process.exit(1); }
  console.log('\nAI_HANDOFF_CHECK_OK ' + total + ' checks');
}
finishAsync();
