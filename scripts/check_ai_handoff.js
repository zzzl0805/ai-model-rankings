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
ok('index search mode rankList mirrors displayModels and clears hero', idx.data.rankList.length === idx.data.displayModels.length && idx.data.rankList.length > 0 && idx.data.topModel === null && idx.data.podiumRest.length === 0 && idx.data.headerTitle === '搜索结果');
// normal rankList from 4th + onLoadMore slicing
idx.clearAgentView();
idx.setData({ searchText: '', searchMode: false, visibleCount: 50, region: 'all' });
idx.applyFilter();
ok('index normal rankList skips top3 and topModel/podium derived', idx.data.displayModels.length === 50 && idx.data.rankList.length === 47 && idx.data.rankList[0].rank === 4 && !!idx.data.topModel && idx.data.topModel.name === idx.data.displayModels[0].name && idx.data.podiumRest.length === 2 && idx.data.podiumRest[0].rank === 2 && idx.data.headerTitle.indexOf('模型排行') >= 0);
const beforeMore = idx.data.displayModels.length;
idx.onLoadMore();
ok('index onLoadMore expands displayModels and rankList consistently', idx.data.displayModels.length > beforeMore && idx.data.rankList.length === idx.data.displayModels.length - 3 && idx.data.rankList[idx.data.rankList.length - 1].rank === idx.data.displayModels.length, JSON.stringify({ d: idx.data.displayModels.length, r: idx.data.rankList.length }));
// small list (<=3) normal: no list rows, single podium wide handled via length 1
idx.setData({ allDisplayModels: idx.data.allDisplayModels.slice(0, 2), filteredModels: [], visibleCount: 50, searchText: '', region: 'all', activeCategoryName: '文本' });
idx.applyFilter();
ok('index <=3 models empty rankList, top + one podium remain', idx.data.displayModels.length === 2 && idx.data.rankList.length === 0 && idx.data.podiumRest.length === 1 && idx.data.listSummary === '共 2 个');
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
fr.onShow();
ok('frontier onShow keeps agent rows', fr.data.filteredEvents.length === 5);
// segment switch clears agent view and restores normal products/leads
fr.setSegment({ currentTarget: { dataset: { segment: 'lib' } } });
ok('frontier setSegment restores normal products list', !fr._agentFrontier && fr.data.segment === 'lib' && fr.data.filteredProducts.length > 0, String(fr.data.filteredProducts.length));
// empty frontier payload is valid (no events)
const appE = makeApp({ 9: { query: 'from=agent&kind=frontier&empty=1', payload: { kind: 'frontier', frontierDate: '2026-12-27', rows: [] } } });
const fr2 = loadPage('pages/frontier/frontier.js', appE, 9);
fr2.onLoad({});
ok('frontier empty payload shows empty agent state', fr2.data.filteredEvents.length === 0 && fr2.data.leadEvent === null && fr2.data.eventCount === 0 && !!fr2._agentFrontier);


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
    ['onSearchInput', { detail: { value: 'x' } }]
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
