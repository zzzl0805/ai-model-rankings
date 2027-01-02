// pages/index/index.js
var localRankings = require('../../data/rankings.js');
var meta = require('../../utils/model-meta.js');
var presentImage = require('../../utils/share-image.js');
var landingConfig = require('../../utils/landing-config.js');
var searchUtil = require('../../utils/search.js');
var priceDisplay = require('../../utils/price-display.js');
var listPrice = require('../../utils/list-price.js');
var regionUtil = require('../../utils/region.js');
var identity = require('../../utils/identity.js');
var handoffUtil = require('../../utils/agent-handoff.js');
var rankings = localRankings;

// 原始 provider 值 → 展示名（结论卡里用）
var PROVIDER_CN = {
  'alibaba': '阿里', 'ant-group': '蚂蚁', 'aorizon': '阿里', 'baidu': '百度', 'bytedance': '字节',
  'deepseek': 'DeepSeek', 'hidream': 'HiDream', 'kling': '快手', 'meituan': '美团', 'minimax': 'MiniMax',
  'moonshot': '月之暗面', 'shengshu': '生数', 'skyreel': '昆仑万维', 'stepfun': '阶跃', 'tencent': '腾讯',
  'unisound': '云知声', 'xiaomi': '小米', 'zai': '智谱',
  'google': 'Google', 'openai': 'OpenAI', 'anthropic': 'Anthropic', 'meta': 'Meta', 'xai': 'xAI',
  'mistral': 'Mistral', 'nvidia': 'NVIDIA', 'amazon': 'Amazon', 'cohere': 'Cohere',
  'microsoft': 'Microsoft', 'microsoft-ai': 'Microsoft', 'bfl': 'Black Forest',
  'luma-ai': 'Luma', 'runway': 'Runway', 'pika': 'Pika', 'ideogram': 'Ideogram',
  'recraft': 'Recraft', 'upstage': 'Upstage', 'perplexity': 'Perplexity', 'ibm': 'IBM',
  'allenai': 'AllenAI', 'poolside': 'Poolside', 'reflection': 'Reflection', 'reve': 'Reve',
  'genmo': 'Genmo', 'diffbot': 'Diffbot', 'inception-ai': 'Inception', 'krea': 'Krea',
  'leonardo-ai': 'Leonardo', 'kandinsky': 'Kandinsky', 'thinking machines': 'Thinking Machines'
};

function vendorName(raw) {
  var k = String(raw || '').toLowerCase();
  return PROVIDER_CN[k] || raw || '其他';
}

function sdValidContext(v) {
  var s = String(v == null ? '' : v).trim();
  return /^[0-9]+(?:\.[0-9]+)?[KM]$/i.test(s) ? s : '';
}
function shortDate(s) {
  var str = String(s || '').trim();
  var m = str.match(/-(\d{2})-(\d{2})$/);
  return m ? (m[1] + '-' + m[2]) : (str ? str.slice(-5) : '');
}
function splitDatedName(baseName, variant) {
  var base = String(baseName || '').trim();
  var v = String(variant || '').trim();
  if (!v) {
    var pm = base.match(/^(.*)\s+\(([^()]+)\)$/);
    if (pm) { base = pm[1].trim(); v = pm[2].trim(); }
  }
  var m = base.match(/^(.+)-(\d{4})(\d{2})(\d{2})$/);
  if (!m) return { displayBaseName: base, displayVariant: v };
  var date = m[3] + m[4];
  var dv = v ? (v + ' · ' + date) : date;
  return { displayBaseName: m[1], displayVariant: dv };
}
function compactPriceMeta(text, unit) {
  var raw = String(text == null ? '' : text).trim();
  var u = String(unit || '').trim();
  if (!raw || raw === '—' || raw === '— / —' || raw === '暂无公开价' || raw === '暂无公开价格' || raw === '见来源') return '暂无公开价';
  var out = raw.replace(/\.00(?=\s|\/|$)/g, '');
  if (u && /\d/.test(out) && out.indexOf(u) < 0) out += u;
  return out;
}
function sourceLabel(source, proxy) {
  var s = String(source || '').trim();
  if (!s) return '';
  if (/openrouter/i.test(s)) return 'OpenRouter 代理';
  if (proxy && !/官网|官方/.test(s)) return s + ' 代理';
  if (/^openai\.com$/i.test(s)) return 'OpenAI 官网';
  if (/^deepseek\.com$/i.test(s)) return 'DeepSeek 官网';
  return s;
}
function listSummaryText(visibleLen, total, rankListLen, searchMode) {
  if (searchMode) return '共 ' + total + ' 个结果';
  if (!rankListLen) return '共 ' + total + ' 个';
  if (visibleLen <= 1) return '第 1 名 · 共 ' + total + ' 个';
  return '第 1–' + visibleLen + ' 名 · 共 ' + total + ' 个';
}

function shortDateCN(s) {
  var str = String(s || '').trim();
  var m = str.match(/-(\d{2})-(\d{2})$/);
  if (!m) return shortDate(str);
  return String(parseInt(m[1], 10)) + '月' + String(parseInt(m[2], 10)) + '日';
}
function fmtCNY(n) {
  var x = Number(n);
  if (!isFinite(x) || x <= 0) return '';
  if (x < 0.01) return '0.01';
  if (x < 10) return x.toFixed(2).replace(/\.?0+$/, '');
  return x.toFixed(1).replace(/\.0$/, '');
}
function canonicalModelKey(name) {
  var s = String(name || '').toLowerCase();
  s = s.replace(/[（(]\s*(?:19|20)\d{2}[-/.]?\d{2}[-/.]?\d{2}\s*[)）]/g, '');
  s = s.replace(/[（(]\s*(?:19|20)\d{2}[-/.]\d{1,2}[-/.]\d{1,2}\s*[)）]/g, '');
  s = s.replace(/[,，]\s*(?:19|20)\d{2}[-/.]?\d{2}[-/.]?\d{2}\s*(?=[)）])/g, '');
  s = s.replace(/[,，]\s*(?:19|20)\d{2}[-/.]\d{1,2}[-/.]\d{1,2}\s*(?=[)）])/g, '');
  s = s.replace(/[-_\s]?(?:19|20)\d{2}[-/.]?\d{2}[-/.]?\d{2}/g, '');
  s = s.replace(/[（(]\s*[,，]?\s*[)）]/g, '');
  s = s.replace(/[,，]\s*[)）]/g, ')');
  s = s.replace(/\s+/g, '');
  return s;
}
function buildCuratedPick(m, v, cat, opts) {
  opts = opts || {};
  var sp = splitDatedName(v.displayName || m.name || '', '');
  var provider = v.provider || vendorName(m.provider);
  var ctx = sdValidContext(m.context);
  var p = m.price || null;
  var source = String(p && p.source || '').trim();
  var proxy = /openrouter/i.test(source);
  var cur = String(p && p.currency || 'USD').toUpperCase();
  var inC = p ? Number(p.inputCNY) : 0;
  var outC = p ? Number(p.outputCNY) : 0;
  var inU = p ? Number(p.input) : 0;
  var outU = p ? Number(p.output) : 0;
  var priceMain = '暂无公开价';
  var priceNote = '公开渠道未提供';
  var sourceLine = '';
  var metaFix = '暂无公开价';
  var weak = true;
  if (p && /免费/.test(source)) {
    priceMain = '免费'; priceNote = '公开渠道'; sourceLine = source || '免费'; metaFix = '免费'; weak = false;
  } else if (inC > 0 && outC > 0) {
    var f1 = fmtCNY(inC), f2 = fmtCNY(outC);
    var approx = cur !== 'CNY';
    priceMain = (approx ? '≈' : '') + '¥' + f1 + ' / ' + (approx ? '≈' : '') + '¥' + f2;
    priceNote = '输入 / 输出 · 每百万 tokens';
    metaFix = (approx ? '≈' : '') + '¥' + f1 + '/¥' + f2 + '/M' + (proxy ? ' · 代理' : (source ? ' · ' + source : ''));
    sourceLine = cur === 'CNY'
      ? ('CNY · ' + (proxy ? '代理价' : (source || '官网')))
      : ('≈ 折算 · ' + (proxy ? '代理' : '官网'));
    weak = false;
  } else if (p) {
    var lp = listPrice.formatListPrice(p, cat || 'text', 'all');
    if (lp && lp.visual) { priceMain = '计价见来源'; priceNote = '按来源计价'; metaFix = '计价见来源'; sourceLine = ''; weak = true; }
    else if (lp && lp.status === 'numeric' && lp.text) { priceMain = lp.text; priceNote = '输入 / 输出 · 每百万 tokens'; metaFix = compactPriceMeta(lp.text, lp.unit || ''); sourceLine = lp.source || ''; weak = false; }
  }
  var metaRest = provider + (ctx ? ' · ' + ctx : '') + ' ·';
  return {
    name: m.name || '',
    baseName: sp.displayBaseName || v.displayName || m.name || '',
    variant: sp.displayVariant || '',
    provider: provider,
    context: ctx,
    tag: opts.tag || '',
    use: opts.use || '',
    eloLabel: opts.eloLabel || '文本 Elo',
    elo: (Math.round((Number(m.elo) || 0) * 10) / 10).toFixed(1),
    priceMain: priceMain,
    priceNote: priceNote,
    sourceLine: sourceLine,
    metaRest: metaRest,
    metaFix: metaFix,
    priceWeak: weak,
    priceProxy: proxy,
    source: source,
    by: provider + (ctx ? ' · ' + ctx : '')
  };
}
function buildCuratedPicks(source) {
  var data = (source && source.data) || {};
  var textRows = (data.text && data.text.overall) || [];
  var codingRows = (data.text && data.text.coding) || [];
  function rowsWithIdentity(rows) {
    return (rows || []).map(function (m, idx) {
      var v = identity.apply(m);
      return { m: m, v: v, key: canonicalModelKey(v.displayName || m.name || ''), rank: Number(m.rank) || (idx + 1) };
    }).sort(function (a, b) { return a.rank - b.rank; });
  }
  var text = rowsWithIdentity(textRows);
  var primaryRow = text.filter(function (x) { return x.v.isCN; })[0] || null;
  if (!primaryRow) return { primary: null, global: null, coding: null, count: 0, title: '模型排行', updatedText: shortDateCN(source && source.lastUpdated || '') };
  var primary = buildCuratedPick(primaryRow.m, primaryRow.v, 'text', {
    tag: '国产综合第 1', use: '通用对话 / 写作', eloLabel: '文本综合 Elo'
  });
  var used = {}; used[primaryRow.key] = 1;
  var globalRow = text.filter(function (x) { return !x.v.isCN && !used[x.key]; })[0] || null;
  var global = null;
  if (globalRow) {
    used[globalRow.key] = 1;
    var gTag = globalRow.rank === 1 ? '全球综合第 1 · 通用对话' : ('海外最高 · 综合第 ' + globalRow.rank + ' · 通用对话');
    global = buildCuratedPick(globalRow.m, globalRow.v, 'text', { tag: gTag, use: '', eloLabel: '文本 Elo' });
  }
  var coding = null;
  var codingAll = rowsWithIdentity(codingRows);
  var codingCn = codingAll.filter(function (x) { return x.v.isCN; });
  var codingRow = codingCn[0] || null;
  if (codingRow && !used[codingRow.key]) {
    coding = buildCuratedPick(codingRow.m, codingRow.v, 'text', { tag: '写代码 · 国产第 1', use: '', eloLabel: '编程 Elo' });
    used[codingRow.key] = 1;
  }
  var count = 1 + (global ? 1 : 0) + (coding ? 1 : 0);
  var codingIndex = global ? 3 : 2;
  var title = count === 3 ? '模型排行，先看这 3 个。' : (count === 2 ? '模型排行，先看这 2 个。' : '模型排行，先看这 1 个。');
  return {
    primary: primary, global: global, coding: coding, count: count, codingIndex: codingIndex, title: title,
    updatedText: shortDateCN(source && source.lastUpdated || ''),
    totalCategories: (source && source.categories && source.categories.length) || 12
  };
}

var TAB_LIGHT = { color: '#556B72', selectedColor: '#225E8E', backgroundColor: '#FCFEFD', borderStyle: 'white' };
var TAB_HOME = { color: '#5E6675', selectedColor: '#4B55B8', backgroundColor: '#FFFFFF', borderStyle: 'white' };
var TAB_ICONS = [
  { index: 0, name: 'rank' }, { index: 1, name: 'frontier' },
  { index: 2, name: 'recommend' }, { index: 3, name: 'mine' }
];
function safeCall(fn, arg) { try { if (typeof fn === 'function') fn(arg); } catch (e) {} }
function applyTabTheme(home) {
  if (typeof wx === 'undefined') return;
  var style = home ? TAB_HOME : TAB_LIGHT;
  safeCall(wx.setTabBarStyle, Object.assign({}, style, { success: function () {}, fail: function () {} }));
  TAB_ICONS.forEach(function (it) {
    var icon = 'assets/icons/tab-' + it.name + '.png';
    var on = home ? ('assets/icons/tab-' + it.name + '-lav.png') : ('assets/icons/tab-' + it.name + '-gold.png');
    safeCall(wx.setTabBarItem, { index: it.index, iconPath: icon, selectedIconPath: on, success: function () {}, fail: function () {} });
  });
}
function applyLinearChrome() {
  applyTabTheme(true);
}
function restoreLightChrome() {
  applyTabTheme(false);
}
function scrollTop() {
  if (typeof wx === 'undefined') return;
  safeCall(wx.pageScrollTo, { scrollTop: 0, duration: 0, success: function () {}, fail: function () {} });
}

function sdPriceChips(m) {
  var txt = String(m && m.priceText || '');
  var unit = String(m && m.priceUnit || '');
  var chips = [];
  if (m && m.priceStatus === 'numeric' && txt && txt.indexOf(' / ') >= 0) {
    var parts = txt.split(' / ');
    if (parts.length === 2 && parts[0] && parts[1]) {
      chips.push('输入 ' + parts[0] + (unit ? ' ' + unit : ''));
      chips.push('输出 ' + parts[1] + (unit ? ' ' + unit : ''));
    }
  }
  if (!chips.length && txt) chips.push(txt + (unit && txt.indexOf(unit) < 0 ? ' ' + unit : ''));
  return chips;
}
function sdTopModel(m) {
  if (!m) return null;
  var rawBase = m.baseName || m.displayName || m.name || '';
  var sp = splitDatedName(rawBase, m.variant || '');
  return {
    name: m.name || '',
    displayName: m.displayName || m.name || '',
    baseName: sp.displayBaseName || rawBase,
    variant: sp.displayVariant || '',
    provider: m.provider || '',
    context: sdValidContext(m.context),
    scoreLabel: m.isAgent ? '净提升率' : 'Elo',
    eloText: m.eloText || '',
    priceChips: sdPriceChips(m),
    priceStatus: m.priceStatus || '',
    priceWeak: m.priceStatus !== 'numeric' || !!m.priceVisual || /计价见来源|暂无公开价/.test(m.priceText || ''),
    priceSource: m.priceSource || '',
    priceSourceLabel: sourceLabel(m.priceSource, !!m.priceProxy),
    priceProxy: !!m.priceProxy,
    isAgent: !!m.isAgent
  };
}
function sdPodium(m, idx) {
  var rank = idx + 2;
  return {
    rank: rank,
    rankDisplay: (rank < 10 ? '0' : '') + rank,
    name: m.name || '',
    displayName: m.displayName || m.name || '',
    baseName: m.baseName || m.displayName || m.name || '',
    variant: m.variant || '',
    provider: m.provider || '',
    context: sdValidContext(m.context),
    scoreLabel: m.isAgent ? '净提升率' : 'Elo',
    eloText: m.eloText || '',
    eloDisplay: (m.eloText || '') + (m.isAgent ? '%' : ''),
    isAgent: !!m.isAgent
  };
}

// 说明：场景快捷入口已移除（与分类/维度功能重叠，且增加视觉层级）。
// 不同类目的 Elo 尺度不可比，任何"跨类目合并"的榜单都不做。

Page({
  data: {
    statusBarHeight: 44,
    menuRight: 110,
    activeCategory: 'text',
    activeDimension: 'overall',
    categories: [],
    dimensions: [],
    allDimensions: [],
    models: [],
    displayModels: [],
    allDisplayModels: [],
    loading: false,
    searchText: '',
    searchMode: false,
    searchScenes: [],
    searchChips: searchUtil.SEARCH_SCENES,
    sortOrder: 'desc',
    isAgent: false,
    showGuide: false,
    lastUpdated: '',
    lastUpdatedShort: '',
    lastUpdatedCN: '',
    fullRankingOpen: false,
    curatedReady: false,
    curatedPicks: null,
    searchFocus: false,
    dataSource: '本地', // 云端 or 本地
    region: 'all',      // all | cn
    regionCountTotal: 0,
    regionCountCN: 0,
    conclusion: '',     // 一句话结论
    overview: null,     // 今日概览（榜首/上升最快/样本最多）
    cnCount: 0,         // 当前榜单里的国产模型数
    priceUnit: '$',     // 价格列币种（按视图统一）
    priceHeader: '价格 入/出 $/百万 tokens',
    exchangeRate: 0,    // USD→CNY 汇率（来自 pipeline）
    exchangeRateDate: '',
    exchangeRateFallback: false,
    generatingPoster: false,
    activeCategoryName: '',
    activeDimensionName: '',
    regionLabel: '全部',
    showFilter: false,
    showMore: false,
    visibleCount: 50,
    filteredCount: 0,
    hasMore: false,
    filteredModels: [],
    hotLinks: [],
    familyLinks: [],
    headerTitle: '文本模型排行',
    headerSub: 'LMArena 人类投票 Elo · 公开渠道价格',
    listSummary: '',
    topModel: null,
    podiumRest: [],
    rankList: [],
    agentActive: false,
    agentRows: [],
    agentEmpty: false,
  },

  onLoad: function (options) {
    this.setData({ region: regionUtil.load() });
    var that = this;
    var app = getApp();
    var source = '本地';
    if (app.globalData && app.globalData.cloudRankings) {
      rankings = app.globalData.cloudRankings;
      source = '云端';
    }
    try {
      var info = wx.getSystemInfoSync();
      // 顶部右侧有微信胶囊按钮（返回/更多），自定义导航栏需避开它
      var menuRight = 110;
      try {
        var rect = wx.getMenuButtonBoundingClientRect();
        if (rect && rect.left) menuRight = Math.round(info.windowWidth - rect.left + 8);
      } catch (e2) {}
      that.setData({ statusBarHeight: info.statusBarHeight || 44, menuRight: menuRight });
    } catch (e) {}

    that.setData({
      categories: rankings.categories,
      allDimensions: rankings.dimensions,
      lastUpdated: rankings.lastUpdated || '',
      lastUpdatedShort: shortDate(rankings.lastUpdated || ''),
      lastUpdatedCN: shortDateCN(rankings.lastUpdated || ''),
      curatedPicks: buildCuratedPicks(rankings),
      curatedReady: true,
      dataSource: source,
      exchangeRate: rankings.exchangeRate || 0,
      exchangeRateDate: rankings.exchangeRateDate || '',
      exchangeRateFallback: !!rankings.exchangeRateFallback,
    });

    that._localLastUpdated = rankings.lastUpdated || '';
    var baseTitle = function (n) { return String(n || '').replace(/\s*\([^)]*\)\s*$/, ''); };
    that.setData({
      hotLinks: (landingConfig.models || []).map(function (m) {
        return { label: meta.normalizeGPTDisplay(baseTitle(m.name)), path: '/pages/model-' + m.slug + '/model-' + m.slug };
      }),
      familyLinks: (landingConfig.families || []).slice(0, 8).map(function (f) {
        return { label: f.title.replace(' 模型排行', '').replace(' 系列排行', ''), path: '/pages/family-' + f.slug + '/family-' + f.slug };
      }),
    });

    that.checkFirstVisit();

    // 记录冷启动已处理的分享参数序号（onShow 避免重复应用）
    try {
      var app2 = getApp();
      if (app2 && app2.globalData) that._seenLaunchSeq = app2.globalData.launchSeq || 0;
    } catch (e3) {}

    // 小微 handoff（缓存/卡片 query）优先；普通深链直达某个榜单：?category=coding&dim=overall
    var entry = null;
    try { entry = that.consumeAgentHandoff(options || {}); } catch (e4) {}
    if (entry && entry.payload) {
      var viewH = handoffUtil.buildIndexView(entry.payload);
      if (viewH) {
        var catH = viewH.category || 'text';
        var dimH = viewH.dimension || 'overall';
        var validH = false;
        (that.data.categories || []).forEach(function (c) { if (c.id === catH) validH = true; });
        that.loadRankings(validH ? catH : 'text', dimH);
        that.applyAgentPayload(entry.payload);
      } else {
        that.applyDeepLink(options);
      }
    } else if (entry && entry.query && (entry.query.category || entry.query.dim || entry.query.region)) {
      that.applyDeepLink(entry.query);
    } else if (!(entry && entry.query && entry.query.from === 'agent')) {
      that.applyDeepLink(options);
    } else {
      that.applyDeepLink({});
    }
  },

  consumeAgentHandoff: function (options) {
    var app = null;
    try { app = getApp(); } catch (e) {}
    var pageId = (typeof this.getPageId === 'function') ? this.getPageId() : '';
    return handoffUtil.resolveAgentEntry(options || null, app, pageId);
  },

  applyAgentPayload: function (payload) {
    var view = handoffUtil.buildIndexView(payload);
    if (!view) return false;
    this._agentView = { payload: payload, view: view };
    var rows = (view.rows || []).map(function (r) {
      var rawBase = r.baseName || r.name || '';
      var sp = splitDatedName(rawBase, r.variant || '');
      return Object.assign({}, r, {
        displayBaseName: sp.displayBaseName,
        displayVariant: sp.displayVariant,
        priceMeta: compactPriceMeta(r.priceText, r.priceUnit || '')
      });
    });
    var isSearch = view.kind === 'search';
    var isTask = view.kind === 'task';
    var scopeSuffix = '';
    if (!isSearch) {
      if (view.region === 'global') scopeSuffix = ' · 海外';
      else if (view.region === 'cn') scopeSuffix = ' · 国产';
    }
    var catLabel = isSearch ? '模型匹配' : (view.categoryName || this.data.activeCategoryName || 'AI模型');
    var dimLabel = isSearch ? '搜索' : ((view.dimensionName || '综合') + scopeSuffix);
    var activeCat = view.category || this.data.activeCategory || 'text';
    var activeDim = view.dimension || this.data.activeDimension || 'overall';
    var validCat = false;
    (this.data.categories || []).forEach(function (c) { if (c.id === activeCat) validCat = true; });
    if (!validCat) activeCat = this.data.activeCategory || 'text';
    var updated = view.updatedAt || this.data.lastUpdated || '';
    var conclusion = isSearch ? '匹配结果' : (isTask ? '按用途/预算匹配候选' : (view.scope || view.categoryName || ''));
    if (updated && conclusion) conclusion += ' · 数据快照 ' + updated;
    var agentHeaderTitle = isSearch ? '模型匹配' : (isTask ? '按用途/预算匹配' : ((view.categoryName || 'AI') + '模型排行'));
    var agentScope = '';
    if (!isSearch) {
      if (view.region === 'global') agentScope = ' · 海外';
      else if (view.region === 'cn') agentScope = ' · 国产';
    }
    var agentDim = isSearch ? '搜索' : ((view.dimensionName || '综合') + agentScope);
    var agentHeaderSub = '来自小微 · ' + agentDim + (updated ? ' · 数据快照 ' + updated : '');
    this.setData({
      agentActive: true,
      fullRankingOpen: true,
      searchFocus: false,
      agentRows: rows,
      agentEmpty: !!view.empty,
      displayModels: rows,
      filteredModels: rows,
      filteredCount: rows.length,
      headerTitle: agentHeaderTitle,
      headerSub: agentHeaderSub,
      listSummary: '',
      topModel: null,
      podiumRest: [],
      rankList: rows,
      hasMore: false,
      loading: false,
      searchMode: false,
      searchScenes: [],
      searchText: view.empty ? '未找到匹配' : '',
      overview: null,
      region: (view.region === 'cn' && !view.empty) ? 'cn' : 'all',
      regionCountTotal: rows.length,
      regionCountCN: (view.region === 'cn' && !view.empty) ? rows.length : 0,
      cnCount: 0,
      activeCategory: activeCat,
      activeCategoryName: catLabel,
      activeDimension: activeDim,
      activeDimensionName: dimLabel,
      isAgent: false,
      lastUpdated: updated,
      lastUpdatedShort: shortDate(updated),
      lastUpdatedCN: shortDateCN(updated),
      priceHeader: '价格',
      priceUnit: '',
      ctxNote: '',
      allProxy: false,
      conclusion: conclusion,
    });
    return true;
  },

  renderAgentView: function () {
    if (this._agentView) this.applyAgentPayload(this._agentView.payload);
  },

  clearAgentView: function () {
    this._agentView = null;
    if (this.data.agentActive || (this.data.agentRows && this.data.agentRows.length) || this.data.agentEmpty || this.data.searchText === '未找到匹配') {
      var catName = this.getCatName(this.data.activeCategory);
      var dimName = this.getDimName(this.data.activeDimension) || '综合';
      var localUpdated = this._localLastUpdated || this.data.lastUpdated || '';
      this.setData({
        agentActive: false, agentRows: [], agentEmpty: false, searchText: '', searchMode: false, searchScenes: [],
        activeCategoryName: catName, activeDimensionName: dimName,
        lastUpdated: localUpdated, lastUpdatedShort: shortDate(localUpdated), lastUpdatedCN: shortDateCN(localUpdated),
        curatedPicks: buildCuratedPicks(rankings)
      });
    }
  },

  _scheduleAgentRetry: function () {
    var that = this;
    if (this._agentRetryTimer || typeof setTimeout !== 'function') return;
    this._agentRetryTimer = setTimeout(function () {
      that._agentRetryTimer = null;
      var app = null;
      try { app = getApp(); } catch (e) {}
      var pageId = (typeof that.getPageId === 'function') ? that.getPageId() : '';
      var entry = handoffUtil.resolveAgentEntry(null, app, pageId);
      if (!entry || !entry.payload) return;
      var view = handoffUtil.buildIndexView(entry.payload);
      if (!view) return;
      var cat = view.category || that.data.activeCategory || 'text';
      var dim = view.dimension || that.data.activeDimension || 'overall';
      var valid = false;
      (that.data.categories || []).forEach(function (c) { if (c.id === cat) valid = true; });
      if (!valid) cat = that.data.activeCategory || 'text';
      if (cat !== that.data.activeCategory || dim !== that.data.activeDimension) that.loadRankings(cat, dim);
      that.applyAgentPayload(entry.payload);
    }, 300);
  },

  // 解析分享/小程序码参数，切换到对应榜单
  applyDeepLink: function (options) {
    options = options || {};
    this._agentView = null;
    var raw = options || {};
    var rawScene = (raw.scene !== undefined && raw.scene !== null) ? String(raw.scene) : '';
    var decodedScene = rawScene;
    if (rawScene) { try { decodedScene = decodeURIComponent(rawScene); } catch (e) {} }
    var hasSceneTarget = /(^|[?&])[cdr]=/.test(decodedScene);
    var truthyFlag = raw.pendingBoard === true || raw.pendingBoard === '1' || raw.pendingBoard === 1 || raw.openFull === true || raw.openFull === '1' || raw.openFull === 1;
    var hasRaw = !!(raw.category || raw.dim || raw.region || hasSceneTarget || truthyFlag);
    var cat = raw.category || '';
    var dim = raw.dim || 'overall';
    var region = raw.region || regionUtil.load();

    if (decodedScene) {
      var that = this;
      if (/(^|&)r=/.test(decodedScene)) this._explicitRegion = true;
      decodedScene.split('&').forEach(function (pair) {
        var kv = pair.split('=');
        var k = kv[0];
        var v = kv[1] || '';
        if (k === 'c') {
          var cats = that.data.categories || [];
          var ci = parseInt(v, 10);
          if (ci >= 0 && ci < cats.length) cat = cats[ci].id;
          else cats.forEach(function (c) { if (c.id === v || c.name === v) cat = c.id; });
        } else if (k === 'd') {
          var dims = that.data.allDimensions || [];
          var di = parseInt(v, 10);
          if (di >= 0 && di < dims.length) dim = dims[di].id;
          else dims.forEach(function (d) { if (d.id === v || d.name === v) dim = d.id; });
        } else if (k === 'r') {
          region = (v === '1' || v === 'cn') ? 'cn' : ((v === '2' || v === 'intl' || v === 'global') ? 'intl' : 'all');
        }
      });
    }
    if (region === 'intl') region = 'all';
    if (['all', 'cn'].indexOf(region) < 0) region = 'all';
    if (raw.region) this._explicitRegion = true;
    var validCat = false;
    (this.data.categories || []).forEach(function (c) { if (c.id === cat) validCat = true; });
    this.setData({
      region: region, sortOrder: 'desc', searchText: '', visibleCount: 50, agentActive: false, agentRows: [], agentEmpty: false,
      fullRankingOpen: hasRaw, searchMode: false, searchFocus: false
    });
    this.loadRankings(validCat ? cat : 'text', dim);
  },

  // 首次访问：改成顶部可关闭提示条（原来整屏黑遮罩会挡住分享进来的新用户）
  checkFirstVisit: function () {
    try {
      var visited = wx.getStorageSync('hasVisited');
      if (!visited) {
        this.setData({ showGuide: true });
        wx.setStorageSync('hasVisited', true);
      }
    } catch (e) {}
  },

  closeGuide: function () {
    this.setData({ showGuide: false });
  },

  // 下拉刷新：用户手动拉一下就能同步云端最新数据
  onPullDownRefresh: function () {
    var that = this;
    try {
      var app = getApp();
      if (app && typeof app.loadCloudData === 'function') app.loadCloudData();
    } catch (e) {}
    setTimeout(function () {
      that.applyCloudData();
      wx.stopPullDownRefresh();
    }, 1200);
  },

  // 转发给好友：标题带榜单信息，落地到当前榜单
  onShareAppMessage: function () {
    if (!this.data.fullRankingOpen && !this.data.searchMode && !this.data.agentActive && this.data.curatedPicks && this.data.curatedPicks.primary) {
      return { title: '模型排行，先看这 ' + this.data.curatedPicks.count + ' 个｜AI模型排行', path: '/pages/index/index?from=share' };
    }
    if (this.data.agentActive) return { title: 'AI模型排行', path: '/pages/index/index' };
    var cat = this.data.activeCategory;
    var dim = this.data.activeDimension;
    var catInfo = null;
    (this.data.categories || []).forEach(function (c) { if (c.id === cat) catInfo = c; });
    var catName = catInfo ? catInfo.name : 'AI模型';
    var dimName = this.getDimName(dim);
    var top = (this.data.allDisplayModels || [])[0];
    // 搜索态不能用筛选结论（接收方打开的是完整榜），改用中性标题
    var title;
    if (this.data.searchText) {
      title = 'AI模型排行｜搜索「' + this.data.searchText + '」看完整榜单';
    } else {
      title = this.data.conclusion
        ? this.data.conclusion + '｜AI模型排行'
        : (top ? catName + dimName + '第一是' + top.displayName + '｜AI模型排行' : catName + dimName + '排行｜AI模型排行');
    }
    return {
      title: title,
      path: '/pages/index/index?category=' + cat + '&dim=' + dim + '&region=' + (this.data.region || 'all') + '&from=share',
    };
  },

  // 分享到朋友圈
  onShareTimeline: function () {
    if (!this.data.fullRankingOpen && !this.data.searchMode && !this.data.agentActive && this.data.curatedPicks && this.data.curatedPicks.primary) {
      return { title: '模型排行，先看这 ' + this.data.curatedPicks.count + ' 个｜AI模型排行', query: '' };
    }
    if (this.data.agentActive) return { title: 'AI模型排行', query: '' };
    var cat = this.data.activeCategory;
    var dim = this.data.activeDimension;
    var top = (this.data.allDisplayModels || [])[0];
    var regionPrefix = this.data.region === 'cn' ? '国产' : (this.data.region === 'intl' ? '海外' : '');
    var dimName = this.getDimName(dim);
    var title;
    if (this.data.searchText) {
      title = 'AI模型排行｜按能力查主流大模型';
    } else {
      title = top
        ? regionPrefix + this.getCatName(cat) + (dimName && dimName !== '综合' ? '·' + dimName : '') + '第一：' + top.displayName + '（' + this.data.lastUpdated + '）'
        : 'AI模型排行';
    }
    return {
      title: title,
      query: 'category=' + cat + '&dim=' + dim + '&region=' + (this.data.region || 'all') + '&from=timeline',
    };
  },

  getCatName: function (catId) {
    var name = 'AI模型';
    (this.data.categories || []).forEach(function (c) { if (c.id === catId) name = c.name; });
    return name;
  },

  getDimName: function (dimId) {
    var names = { overall: '综合', coding: '编程', math: '数学', writing: '写作', hardprompts: '难题', instruction: '指令', expert: '专家', multiturn: '长对话' };
    return names[dimId] || '';
  },

  onLandingTap: function (e) {
    var path = e.currentTarget.dataset.path;
    if (path) wx.navigateTo({ url: path });
  },

  onMoreBoardTap: function (e) {
    var url = e.currentTarget.dataset.url;
    if (url) wx.navigateTo({ url: url });
  },

  // 生成榜单海报：TOP10 + 结论 + 落款
  onGeneratePoster: function () {
    if (this.data.agentActive) return;
    if (this.data.generatingPoster) return;

    // 搜索/升序时列表是筛选子集或被重排，不能当完整榜单对外传播
    if (this.data.searchText) {
      wx.showToast({ title: '请先清空搜索再生成', icon: 'none' });
      return;
    }
    if (this.data.sortOrder === 'asc') {
      wx.showToast({ title: '请恢复降序再生成', icon: 'none' });
      return;
    }

    var that = this;
    var list = (this.data.displayModels || []).slice(0, 10);
    if (!list.length) return;

    var cat = this.data.activeCategory;
    var dim = this.data.activeDimension;
    var catName = this.getCatName(cat);
    var dimName = this.getDimName(dim);
    var regionPrefix = this.data.region === 'cn' ? '国产' : (this.data.region === 'intl' ? '海外' : '');
    var title = regionPrefix + catName + (dimName && dimName !== '综合' ? '·' + dimName : '') + '榜';
    var subtitle = this.data.isAgent ? '按净提升率排名' : ('按' + (dimName || '综合') + '能力排名');
    var unit = this.data.isAgent ? '%' : '';

    var rows = list.map(function (m, i) {
      return {
        rank: m.origRank || (i + 1),
        name: m.displayName,
        provider: m.provider,
        elo: m.eloText + unit,
        priceText: m.priceText ? (m.priceText + (m.priceUnit || '')) : '',
        delta: m.delta > 0 ? '+' + m.delta : (m.delta < 0 ? String(m.delta) : ''),
      };
    });

    // 小程序码落点：榜单一致（编程/国产/画图用落地页，其余用 scene 编码回首页）
    var qrPage = 'pages/index/index';
    var qrScene = '';
    if (cat === 'text' && dim === 'coding' && this.data.region === 'all') {
      qrPage = 'pages/board-coding/board-coding';
    } else if (cat === 'text' && dim === 'overall' && this.data.region === 'cn') {
      qrPage = 'pages/board-cn/board-cn';
    } else if (cat === 'text-to-image' && dim === 'overall' && this.data.region === 'all') {
      qrPage = 'pages/board-image/board-image';
    } else {
      var cats = this.data.categories || [];
      var dims = this.data.allDimensions || [];
      var ci = 0;
      var di = 0;
      cats.forEach(function (c, i) { if (c.id === cat) ci = i; });
      dims.forEach(function (d, i) { if (d.id === dim) di = i; });
      var regionCode = this.data.region === 'cn' ? '1' : (this.data.region === 'intl' ? '2' : '0');
      qrScene = 'c=' + ci + '&d=' + di + '&r=' + regionCode;
    }

    var poster = this.selectComponent('#poster');
    if (!poster) {
      wx.showToast({ title: '生成组件未就绪', icon: 'none' });
      return;
    }

    this.setData({ generatingPoster: true });
    if (this._posterTimer) clearTimeout(this._posterTimer);
    this._posterTimer = setTimeout(function () {
      if (that.data.generatingPoster) {
        that.setData({ generatingPoster: false });
        wx.showToast({ title: '生成超时，请重试', icon: 'none' });
      }
    }, 11000);
    poster.generate({
      title: title,
      subtitle: subtitle,
      rows: rows,
      conclusion: this.data.conclusion || '',
      updated: this.data.lastUpdated || '',
      qrPage: qrPage,
      qrScene: qrScene,
    }, function (err, path) {
      if (that._posterTimer) { clearTimeout(that._posterTimer); that._posterTimer = null; }
      that.setData({ generatingPoster: false });
      if (err) {
        console.error('[Index] poster error:', err);
        wx.showToast({ title: '生成失败，请重试', icon: 'none' });
        return;
      }
      that.usePoster(path);
    });
  },

  usePoster: presentImage,

  onHide: function () {
    restoreLightChrome();
  },

  onUnload: function () {
    restoreLightChrome();
  },

  onShow: function () {
    applyLinearChrome();
    var app = null;
    try { app = getApp(); } catch (e) {}
    var entry = null;
    try { entry = this.consumeAgentHandoff(null); } catch (e1) {}
    if (entry && entry.payload) {
      var view = handoffUtil.buildIndexView(entry.payload);
      if (view) {
        var cat = view.category || this.data.activeCategory || 'text';
        var dim = view.dimension || this.data.activeDimension || 'overall';
        var valid = false;
        (this.data.categories || []).forEach(function (c) { if (c.id === cat) valid = true; });
        if (!valid) cat = this.data.activeCategory || 'text';
        if (cat !== this.data.activeCategory || dim !== this.data.activeDimension) this.loadRankings(cat, dim);
        this.applyAgentPayload(entry.payload);
        this._explicitRegion = true;
      }
    } else if (!entry && app && app.globalData && app.globalData.launch && app.globalData.launch.query && app.globalData.launch.query.from === 'agent') {
      var lg0 = app.globalData.launch;
      var freshG0 = lg0 && lg0.at && (Date.now() - lg0.at < 60000) && lg0.path && lg0.path.indexOf('pages/index/index') >= 0;
      if (freshG0) this._scheduleAgentRetry();
    }
    if (this._agentView) {
      this._explicitRegion = false;
      if (app && app.globalData && app.globalData.pendingBoard) {
        var pending = app.globalData.pendingBoard;
        app.globalData.pendingBoard = null;
        this.clearAgentView();
        this.applyDeepLink(pending);
      } else if (app && app.globalData) {
        var seq = app.globalData.launchSeq || 0;
        if (seq !== this._seenLaunchSeq) {
          this._seenLaunchSeq = seq;
          var launch = app.globalData.launch;
          var fresh = launch && launch.at && (Date.now() - launch.at < 60000);
          if (fresh && launch.path && launch.path.indexOf('pages/index/index') >= 0 && launch.query) {
            if (launch.query.from === 'agent') {
              this._scheduleAgentRetry();
            } else if (launch.query.category || launch.query.dim || launch.query.region || launch.query.scene) {
              this.clearAgentView();
              this.applyDeepLink(launch.query);
            }
          }
        }
      }
      this.applyCloudData();
      return;
    }
    if (this._explicitRegion) { this._explicitRegion = false; return; }
    var pref = regionUtil.load();
    if (pref !== this.data.region && (this.data.fullRankingOpen || this.data.searchMode || this.data.agentActive)) { this.setData({ region: pref }); this.applyFilter(); }
    // 落地页「查看完整榜单」通过 globalData 传参（switchTab 不能带参数）
    if (app && app.globalData && app.globalData.pendingBoard) {
      var pending2 = app.globalData.pendingBoard;
      app.globalData.pendingBoard = null;
      this.applyDeepLink(pending2);
    }

    // 热启动：从分享卡片/小程序码切回已存在的首页时不会走 onLoad
    if (app && app.globalData) {
      var seq2 = app.globalData.launchSeq || 0;
      if (seq2 !== this._seenLaunchSeq) {
        this._seenLaunchSeq = seq2;
        var launch2 = app.globalData.launch;
        // 60 秒内的入口才算「本次分享」，避免之后回前台被陈旧入口拉回旧榜单
        var fresh2 = launch2 && launch2.at && (Date.now() - launch2.at < 60000);
        if (fresh2 && launch2.path && launch2.path.indexOf('pages/index/index') >= 0 && launch2.query) {
          var q2 = launch2.query;
          if (q2.from === 'agent') {
            if (q2.category || q2.dim || q2.region) this.applyDeepLink(q2);
            this._scheduleAgentRetry();
          } else if (q2.category || q2.dim || q2.region || q2.scene) {
            this.applyDeepLink(q2);
          } else if ((q2.from === 'share' || q2.from === 'timeline') && this.data.fullRankingOpen) {
            this.onBackToCurated();
          }
        }
      }
    }
    // 云端数据可能刚加载完
    this.applyCloudData();
  },

  // 云端数据加载完成后，由 app.js 主动通知刷新
  onCloudDataReady: function () {
    this.applyCloudData();
  },

  applyCloudData: function () {
    var app = getApp();
    if (app.globalData && app.globalData.cloudRankings && rankings !== app.globalData.cloudRankings) {
      rankings = app.globalData.cloudRankings;
      this._localLastUpdated = rankings.lastUpdated || '';
      this.setData({
        dataSource: '云端',
        lastUpdated: rankings.lastUpdated || '',
        lastUpdatedShort: shortDate(rankings.lastUpdated || ''),
        lastUpdatedCN: shortDateCN(rankings.lastUpdated || ''),
        curatedPicks: buildCuratedPicks(rankings),
        exchangeRate: rankings.exchangeRate || 0,
        exchangeRateDate: rankings.exchangeRateDate || '',
        exchangeRateFallback: !!rankings.exchangeRateFallback,
      });
      var agentPayload = this._agentView ? this._agentView.payload : null;
      this.loadRankings(this.data.activeCategory || 'text', this.data.activeDimension || 'overall');
      if (agentPayload) this.applyAgentPayload(agentPayload);
    }
  },

  buildSearchIndex: function () {
    var out = [];
    var seen = {};
    var cats = rankings.categories || [];
    cats.forEach(function (cat) {
      var arr = (rankings.data[cat.id] && rankings.data[cat.id].overall) || [];
      arr.forEach(function (m) {
        if (seen[m.name]) return;
        seen[m.name] = 1;
        var v = identity.apply(m);
        var full = v.displayName;
        var vm = full.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
        out.push({
          name: m.name,
          displayName: full,
          baseName: vm ? vm[1] : full,
          variant: vm ? vm[2] : '',
          provider: v.provider,
          providerRaw: v.providerRaw,
          providerId: v.providerId,
          isCN: v.isCN,
          elo: m.elo,
          eloText: (Math.round(m.elo * 10) / 10).toFixed(1),
          votes: m.votes,
          votesText: m.votes >= 1000 ? (m.votes / 1000).toFixed(1) + 'k' : String(m.votes || ''),
          price: m.price,
          context: m.context,
          rank: m.rank,
          delta: typeof m.delta === 'number' ? m.delta : 0,
          isNew: !!m.isNew,
          isAgent: cat.id === 'agent',
          categoryId: cat.id,
          categoryName: cat.name || cat.id
        });
      });
    });
    return out;
  },

  loadRankings: function (categoryId, dimensionId) {
    var that = this;
    that.setData({ loading: true });

    try {
      var catData = rankings.data[categoryId] || {};
      var isAgent = categoryId === 'agent';

      var availableDimensions = [];
      if (isAgent) {
        availableDimensions = [{ id: 'overall', name: '综合', icon: '🏆' }];
      } else {
        (rankings.dimensions || []).forEach(function (dim) {
          if (catData[dim.id] && catData[dim.id].length > 0) {
            availableDimensions.push(dim);
          }
        });
      }

      var models = catData[dimensionId] || [];

      // 综合榜名次映射（用于筛选态下显示「综合第 N」）
      // 注意：不能用当前维度的 rank —— 编程榜第 13 名在综合榜可能是第 31 名
      var overallRank = {};
      (catData.overall || []).forEach(function (x) { overallRank[x.name] = x.rank; });

      var catName = 'AI模型';
      (that.data.categories || []).forEach(function (c) { if (c.id === categoryId) catName = c.name; });
      var dimName = '综合';
      availableDimensions.forEach(function (d) { if (d.id === dimensionId) dimName = d.name; });

      that.setData({
        activeCategoryName: catName,
        activeDimensionName: dimName,
        models: models,
        searchIndex: this.buildSearchIndex(),
        allDisplayModels: models.map(function(m) {
          // 把名称末尾的变体（如 "(High)"、"(Max)"）拆出来单独展示，
          // 否则模型名过长会被截断成 "Gemini 4 Carbon (…"
          var v = identity.apply(m);
          var full = v.displayName;
          var vm = full.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
          return {
            rank: m.rank,
            name: m.name,
            displayName: full,
            baseName: vm ? vm[1] : full,
            variant: vm ? vm[2] : '',
            provider: v.provider,
            providerRaw: v.providerRaw,
            providerId: v.providerId,
            overallRank: overallRank[m.name] || 0,
            isCN: v.isCN,
            delta: typeof m.delta === 'number' ? m.delta : 0,
            isNew: !!m.isNew,
            elo: m.elo,
            margin: m.margin,
            votes: m.votes,
            confidence: (function () {
              var c = meta.getConfidence(m.votes);
              // 列表空间紧张，标签缩短（详情页仍显示完整文案）
              return { color: c.color, label: (c.label || '').replace('样本', '') };
            })(),
            price: m.price,
            context: m.context,
            categoryId: categoryId,
          };
        }),
        displayModels: [],
        overview: null,
        loading: false,
        activeCategory: categoryId,
        activeDimension: dimensionId,
        dimensions: availableDimensions,
        isAgent: isAgent,
        searchText: '',
        searchMode: false,
    searchScenes: [],
    searchChips: searchUtil.SEARCH_SCENES,
        visibleCount: 50,
        agentActive: false,
        agentRows: [],
        agentEmpty: false,
        topModel: null,
        podiumRest: [],
        rankList: [],
        listSummary: '',
      });
      that.applyFilter();
    } catch (e) {
      console.error('[Index] loadRankings error:', e);
      that.setData({ loading: false, models: [], displayModels: [], overview: null, topModel: null, podiumRest: [], rankList: [], listSummary: '', headerTitle: (that.getCatName(that.data.activeCategory) + '模型排行'), headerSub: 'LMArena 人类投票 Elo · 公开渠道价格' });
    }
  },

  onGoBudget: function () {
    this.clearAgentView();
    wx.navigateTo({url:'/pages/budget/budget'});
  },
  onGoRecommend: function () {
    this.clearAgentView();
    try{regionUtil.save('cn')}catch(e){}
    wx.switchTab({url:'/pages/recommend/recommend'});
  },
  openFullRanking: function (mode) {
    var m = (typeof mode === 'string') ? mode : '';
    this.clearAgentView();
    var pref = regionUtil.load();
    var that = this;
    var pure = typeof mode === 'object' && mode !== null;
    var wantSearch = m === 'search' || (pure && mode.currentTarget && mode.currentTarget.dataset && mode.currentTarget.dataset.search === 'search');
    this.setData({
      fullRankingOpen: true,
      searchFocus: wantSearch,
      showFilter: false,
      showMore: false,
      region: pref
    }, function () {
      that.applyFilter();
      if (wantSearch) that.setData({ searchFocus: true });
      scrollTop();
    });
  },

  onOpenSearch: function () {
    this.openFullRanking('search');
  },

  buildCuratedPicks: function (source) {
    return buildCuratedPicks(source);
  },

  onBackToCurated: function () {
    var that = this;
    this.clearAgentView();
    var cat = this.data.activeCategory || 'text';
    var dim = this.data.activeDimension || 'overall';
    this.setData({
      fullRankingOpen: false, searchText: '', searchMode: false, searchFocus: false,
      showFilter: false, showMore: false, searchScenes: [], visibleCount: 50,
      curatedPicks: buildCuratedPicks(rankings), lastUpdatedCN: shortDateCN(rankings.lastUpdated || '')
    });
    this.loadRankings(cat, dim);
    scrollTop();
  },

  openFilter: function () { this.setData({ showFilter: true }); },

  closeFilter: function () { this.setData({ showFilter: false }); },

  onFilterDimension: function (e) {
    this.onDimensionChange(e);
    this.setData({ showFilter: false });
  },

  onRegionPick: function (e) {
    var vals = ['all', 'cn', 'intl'];
    var labels = ['全部', '国产', '海外'];
    var i = Number(e.detail.value) || 0;
    this.clearAgentView();
    this.setData({ region: vals[i] || 'all', regionLabel: labels[i] || '全部', visibleCount: 50 });
    this.applyFilter();
  },

  onCategoryChange: function (e) {
    var id = e.currentTarget.dataset.id;
    if (!id) return;
    this.clearAgentView();
    this.loadRankings(id, 'overall');
  },

  onDimensionChange: function (e) {
    var id = e.currentTarget.dataset.id;
    if (!id) return;
    this.clearAgentView();
    this.loadRankings(this.data.activeCategory, id);
  },

  onSearchInput: function (e) {
    var text = (e.detail.value || '').toLowerCase().trim();
    this.clearAgentView();
    this.setData({ searchText: text, visibleCount: 50 });
    this.applyFilter();
  },

  onSearchClear: function () {
    this.clearAgentView();
    this.setData({ searchText: '', visibleCount: 50 });
    this.applyFilter();
  },

  toggleSort: function () {
    this.clearAgentView();
    var newOrder = this.data.sortOrder === 'desc' ? 'asc' : 'desc';
    this.setData({ sortOrder: newOrder, visibleCount: 50 });
    this.applyFilter();
  },

  onRegionChange: function (e) {
    var region = e.currentTarget.dataset.region || 'all';
    this.clearAgentView();
    this.setData({ region: region });
    this.applyFilter();
  },


  buildOverview: function (list) {
    if (!list || !list.length) return null;
    var top = list[0];
    var up = list.filter(function (m) { return m.delta > 0; }).sort(function (a, b) { return b.delta - a.delta; })[0] || null;
    var cn = list.filter(function (m) { return m.isCN; })[0] || null;
    var votes = list.slice().sort(function (a, b) { return (b.votes || 0) - (a.votes || 0); })[0] || top;
    var priced = list.filter(function (m) { return m.price && m.price.input > 0; }).sort(function (a, b) { return a.price.input - b.price.input; })[0] || null;
    var second = up
      ? { label: '上升最快', name: up.baseName, value: '+' + up.delta }
      : (cn
        ? { label: '国产最高', name: cn.baseName, value: '#' + cn.rank }
        : { label: '最高票', name: votes.baseName, value: (votes.votesText || votes.votes || '') + '票' });
    var third = priced
      ? { label: '最低价', name: priced.baseName, value: ((priced.priceText || '').split(' / ')[0] || '—') }
      : { label: '样本最多', name: votes.baseName, value: (votes.votesText || votes.votes || '') + '票' };
    return {
      top: {
        name: top.baseName,
        value: top.eloText,
        delta: top.delta > 0 ? '+' + top.delta : (top.delta < 0 ? String(top.delta) : '')
      },
      up: second,
      third: third
    };
  },

  // 生成一句话结论（同时也是分享标题），规则固定 + 永远有兜底
  buildConclusion: function (list, region) {
    if (!list || !list.length) return '';
    var catName = this.getCatName(this.data.activeCategory);
    var dimName = this.getDimName(this.data.activeDimension);
    var prefix = catName + (dimName && dimName !== '综合' ? '·' + dimName : '');

    if (region === 'cn') {
      // 与表格同源：取 rank ≤ 3 的模型（不使用 slice，避免与名次规则脱节）
      var top3 = list.filter(function (m) { return m.rank <= 3; });
      return '国产模型' + prefix + '前 3：' + top3.map(function (m) { return m.baseName; }).join('、');
    }

    var top1 = list[0];
    var cnList = list.filter(function (m) { return m.isCN; });
    var topVendor = list.slice(0, 3).map(function (m) { return m.providerRaw; });
    var vendorCount = {};
    topVendor.forEach(function (v) { if (v) vendorCount[v] = (vendorCount[v] || 0) + 1; });
    var dominant = Object.keys(vendorCount).filter(function (k) { return vendorCount[k] >= 2; })[0];

    // 规则 1：某厂商占据前 3 中的 2 席以上
    if (dominant) {
      return prefix + '前 3 有 ' + vendorCount[dominant] + ' 个来自 ' + vendorName(dominant) + '，榜首 ' + top1.baseName;
    }
    // 规则 2：榜首海外 + 有国产上榜
    if (!top1.isCN && cnList.length) {
      var bestCN = cnList[0];
      return prefix + '榜首 ' + top1.baseName + '，国产最高 ' + bestCN.baseName + ' 排第 ' + bestCN.rank;
    }
    // 规则 3：榜首是国产
    if (top1.isCN) {
      var top10CN = list.slice(0, 10).filter(function (m) { return m.isCN; }).length;
      return prefix + '榜首 ' + top1.baseName + '，前 10 里有 ' + top10CN + ' 个国产模型';
    }
    // 兜底：永远可用
    return prefix + '榜首 ' + top1.baseName + '（' + top1.elo + ' 分）';
  },

  // 首屏常驻口径提示（一行）：协方差/跨榜/价格来源
  buildCtxNote: function (region, renumbered, allProxy) {
    var parts = [];
    if (this.data.activeDimension && this.data.activeDimension !== 'overall') {
      parts.push('子榜独立计分');
    }
    if (renumbered) parts.push('名次按筛选重排');
    parts.push('CI 重叠 ≠ 差异显著');
    if (allProxy) parts.push('均为代理价');
    if (this.data.exchangeRate) {
      var fx = '≈ 汇率 ' + this.data.exchangeRate;
      if (this.data.exchangeRateDate) fx += '（' + this.data.exchangeRateDate.slice(5) + '）';
      if (this.data.exchangeRateFallback) fx += ' 估算';
      parts.push(fx);
    }
    return parts.join(' · ');
  },

  applyFilter: function () {
    if (this.data.agentActive && this._agentView) {
      this.renderAgentView();
      return;
    }
    var allModels = this.data.allDisplayModels || [];
    var searchText = (this.data.searchText || '').toLowerCase();
    var sortOrder = this.data.sortOrder;
    var region = this.data.region;
    var isAgent = !!this.data.isAgent;
    var searchMode = !!searchText;

    // 搜索跨全部类目：Hy4 这类只在 WebDev/Agent 出现的模型也能被找到
    var filtered = searchMode ? (this.data.searchIndex || []) : allModels;

    // 全部 / 仅国产（国产 + 人民币报价）
    var baseCounts = regionUtil.counts(filtered);
    filtered = regionUtil.filter(filtered, region);

    var sceneHits = [];
    if (searchText) {
      sceneHits = searchUtil.matchScenes(searchText);
      filtered = filtered.filter(function (m) {
        return searchUtil.matchModel(searchText, [
          m.name || '', m.displayName || '', m.baseName || '',
          m.provider || '', m.categoryName || ''
        ]);
      });
    }

    var sorted = filtered.slice();
    if (searchMode) {
      // 跨类目搜索按各自类目名次排序：混元4 (#26) 会排在混元3 (#77) 前面
      sorted.sort(function (a, b) { return (a.rank || 9999) - (b.rank || 9999); });
    } else if (sortOrder === 'asc') {
      sorted.reverse();
    }

    // 筛选后重新编号；搜索跨类目，保留各类目自身名次
    var renumber = (!searchMode && region !== 'all');
    var activeCat = this.data.activeCategory;
    var catNameForBadge = this.getCatName(activeCat);
    sorted = sorted.map(function (m, i) {
      var copy = {};
      for (var k in m) copy[k] = m[k];
      copy.globalRank = renumber ? (m.overallRank || 0) : 0;
      copy.badgeRank = copy.globalRank ? (catNameForBadge + '综合 #' + copy.globalRank) : '';
      copy.origRank = renumber ? i + 1 : m.rank;
      copy.eloText = (Math.round(m.elo * 10) / 10).toFixed(1);
      copy.votesText = m.votes >= 1000 ? (m.votes / 1000).toFixed(1) + 'k' : String(m.votes || '');
      // 整列统一币种，保证可比：国产视图用 ¥（≈ 为折算），其余用 $
      var lp = listPrice.formatListPrice(m.price, m.categoryId || activeCat, region === 'cn' ? 'cn' : 'all');
      copy.priceText = lp.text || '';
      copy.priceUnit = lp.unit || '';
      copy.priceProxy = (region === 'cn' || (lp.status === 'numeric' && !lp.visual)) &&
        /openrouter/i.test(lp.source || '');
      copy.priceSource = lp.source || '';
      copy.priceStatus = lp.status || '';
      copy.priceVisual = !!lp.visual;
      copy.priceMeta = compactPriceMeta(lp.text, lp.unit);
      copy.contextText = sdValidContext(m.context);
      var spName = splitDatedName(copy.baseName || copy.displayName || copy.name || '', copy.variant || '');
      copy.displayBaseName = spName.displayBaseName;
      copy.displayVariant = spName.displayVariant;
      copy.tie = false;
      copy.lowSample = (m.votes > 0 && m.votes < 1000);
      copy.rank = copy.origRank;
      copy.rankDisplay = searchMode ? ('#' + m.rank) : ((i + 1) < 10 ? '0' + (i + 1) : String(i + 1));
      copy.isAgent = searchMode ? !!m.isAgent : isAgent;
      copy.categoryName = searchMode ? (m.categoryName || '') : '';
      return copy;
    });

    // 误差区间重叠 → 并列（避免把统计噪声当成确定名次）
    // 用标准的 competition ranking：并列者共享靠前的名次，后续跳号
    // 名次保持严格递增（不做并列重编号）。
    // 统计不确定性由每行的 ±95%CI 表达；脚注说明"名次按点估计，重叠不能直接判定不显著"。
    // 这样规则全局一致，不会出现"前 3 并列、第 5 名不并列"的自相矛盾。

    var pricedRows = sorted.filter(function (x) { return x.price && x.price.input > 0; });
    var aProxy = pricedRows.length > 0 && pricedRows.every(function (x) { return x.priceProxy; });

    var VISUAL_CATS = ['text-to-image', 'image-edit', 'text-to-video', 'image-to-video', 'video-edit'];
    var isVisual = VISUAL_CATS.indexOf(this.data.activeCategory) >= 0;
    var visible = this.data.visibleCount || 50;
    var visibleModels = sorted.slice(0, visible);
    var overviewVal = searchMode ? null : this.buildOverview(sorted);
    var normal = !searchMode && !this.data.agentActive && !!overviewVal;
    var topModel = (normal && sorted.length) ? sdTopModel(sorted[0]) : null;
    var podiumRest = [];
    var rankList = visibleModels;
    var headerTitle = searchMode ? '搜索结果' : (this.getCatName(this.data.activeCategory) + '模型排行');
    var headerSub = searchMode ? ('跨类目 · ' + sorted.length + ' 条匹配') : 'LMArena 人类投票 Elo · 公开渠道价格';
    var listSummary = normal
      ? listSummaryText(visibleModels.length, sorted.length, rankList.length, false)
      : (searchMode ? listSummaryText(0, sorted.length, sorted.length, true) : '');
    this.setData({
      filteredModels: sorted,
      filteredCount: sorted.length,
      displayModels: visibleModels,
      rankList: rankList,
      topModel: topModel,
      podiumRest: podiumRest,
      headerTitle: headerTitle,
      headerSub: headerSub,
      listSummary: listSummary,
      hasMore: sorted.length > visible,
      searchMode: searchMode,
      searchScenes: sceneHits,
      regionCountTotal: baseCounts.total,
      regionCountCN: baseCounts.domestic,
      overview: overviewVal,
      priceUnit: region === 'cn' ? '¥' : '$',
      priceHeader: (searchMode || region === 'cn')
        ? '价格'
        : (isVisual ? '价格' : ('价格 ' + (region === 'cn' ? '¥' : '$') + '/M')),
      allProxy: aProxy,
      ctxNote: this.buildCtxNote(region, renumber, aProxy),
      conclusion: this.buildConclusion(sorted, region),
      cnCount: allModels.filter(function (m) { return m.isCN; }).length,
    });
  },

  openMore: function () { this.setData({ showMore: true }); },

  closeMore: function () { this.setData({ showMore: false }); },

  onPosterFromMore: function () {
    this.setData({ showMore: false });
    this.onGeneratePoster();
  },

  onLoadMore: function () {
    var all = this.data.filteredModels || [];
    var next = (this.data.visibleCount || 50) + 50;
    var visibleModels = all.slice(0, next);
    var normal = !this.data.searchMode && !this.data.agentActive && !!this.data.overview;
    var rankList = visibleModels;
    var listSummary = normal
      ? listSummaryText(visibleModels.length, all.length, rankList.length, false)
      : (this.data.searchMode ? listSummaryText(0, all.length, all.length, true) : '');
    this.setData({
      visibleCount: next,
      displayModels: visibleModels,
      rankList: rankList,
      listSummary: listSummary,
      hasMore: all.length > next,
    });
  },

  onReachBottom: function () {
    if (!this.data.fullRankingOpen && !this.data.searchMode && !this.data.agentActive) return;
    if (this.data.hasMore && !this.data.loading) this.onLoadMore();
  },

  onRulesTap: function () {
    wx.navigateTo({ url: '/pages/methodology/methodology' });
  },

  noop: function () {},

  goRadar: function () {
    wx.navigateTo({ url: '/package-radar/pages/radar/radar' });
  },

  onRegionToggle: function (e) {
    var v = regionUtil.normalize(e.detail.value);
    regionUtil.save(v);
    this.clearAgentView();
    this.setData({ region: v, visibleCount: 50 });
    this.applyFilter();
  },

  onViewAll: function () {
    regionUtil.save('all');
    this.clearAgentView();
    this.setData({ region: 'all', visibleCount: 50 });
    this.applyFilter();
  },

  onSearchSceneTap: function (e) {
    var path = e.currentTarget.dataset.path || '';
    if (!path) return;
    this.clearAgentView();
    if (path.indexOf('/pages/index/index?') === 0) {
      var q = {};
      path.split('?')[1].split('&').forEach(function (kv) {
        var a = kv.split('=');
        q[a[0]] = decodeURIComponent(a[1] || '');
      });
      if (q.category) q.category = decodeURIComponent(q.category);
      this.applyDeepLink({ category: q.category, dim: q.dim, region: 'all' });
      this.setData({ searchText: '', searchScenes: [] });
      return;
    }
    this.applyFilter();
    wx.navigateTo({ url: path });
  },

  onModelTap: function (e) {
    var name = e.currentTarget.dataset.name;
    if (!name) return;
    var raw = name;
    var list = (this.data.searchIndex || []).concat(this.data.allDisplayModels || []);
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (m && (m.name === name || m.displayName === name || m.baseName === name)) { raw = m.name; break; }
    }
    wx.navigateTo({ url: '/pages/detail/detail?name=' + encodeURIComponent(raw) });
  },
});
