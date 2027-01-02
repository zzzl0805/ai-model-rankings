#!/usr/bin/env node
/* v2.9 Quiet Premium UI contract: tokens/contrast, syntax, bindings, shared styles, fixed copy, icons, routes, package. */
'use strict';
const fs = require('fs');
const VT = require('./lib/visual-tokens.js');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const ARGS = process.argv.slice(2);

const ROUTE_HASH = '5016a030c212c0fdfc10e90290af0bceb827e3cd35b0f8a624dad2d87888842d';
const TITLE_HASH = 'b6bb003f5e6de57b3bbd2328107f39ce2da2aeb16e6f4fbe53b83cc3da43cafc';
const TAB_HASH = '9132622030c77f068e519c01eaec7166a46cd7e3e7bf0499bd43d3d7e4b1c151';

const QP_CSS = [
  'miniprogram/pages/frontier/frontier.wxss',
  'miniprogram/pages/index/index.wxss',
  'miniprogram/pages/detail/detail.wxss',
  'miniprogram/pages/recommend/recommend.wxss',
  'miniprogram/pages/mine/mine.wxss',
  'miniprogram/package-frontier/styles/frontier.wxss',
  'miniprogram/package-frontier/pages/search/search.wxss',
  'miniprogram/package-frontier/pages/weekly/weekly.wxss',
  'miniprogram/package-frontier/pages/lead/lead.wxss',
  'miniprogram/styles/model-landing.wxss',
  'miniprogram/styles/board-page.wxss',
  'miniprogram/components/region-toggle/region-toggle.wxss',
  'miniprogram/components/board/board.wxss'
];

const FIXED_COPY = {
  'miniprogram/pages/frontier/frontier.wxml': [
    '内容依据公开来源与合成研究假设，不是真人访谈；价格为页面快照，以官方为准；开源不等于免费或可商用；复制地址不跳转；投资人仅展示市场信号，不构成投资建议；AI 辅助整理/翻译，官方观点不代表本站立场。',
    '仅展示信号关键词、来源、信号指标、信号分与基于公开信号的推测说明；不展示媒体正文、不采集用户搜索词、不触发订阅提醒。',
    '暂无合格市场信号；本版不展示投资卡，不构成投资建议',
    '查看完整产品库（60+）',
    '更新提醒已开启',
    '本次提醒已送达',
    '上次提醒已送达',
    '提醒已失效',
    '提醒未开启',
    '重新开启提醒（1 次）',
    '开启提醒（1 次）',
    '发送后需重新授权',
    '继续提醒我（1 次）'
  ],
  'miniprogram/pages/index/index.wxml': [
    '各榜独立计分，Elo 不可跨榜比较；人民币优先，美元价 ≈ 折算；代理价已标，以官网为准。',
    '统计：名次按 Elo 点估计，CI 重叠不代表差异显著；样本 &lt;1000 仅在详情标注。',
    '价格：列表统一按 $（全部）或 ¥（仅国产）展示，≈ 为折算；「代理」为 OpenRouter 渠道价；以厂商官网为准。',
    '计分：各榜独立计分，Elo 不可跨榜比较；筛选后名次按当前榜单重排。',
    '选择榜单',
    '查看全部 {{regionCountTotal}} 个'
  ],
  'miniprogram/pages/detail/detail.wxml': [
    '类目内排名；不同类目的 Elo 尺度不可直接比较',
    '排名：LMArena · 构建于 {{updatedDate}}',
    '档案：OpenRouter / 官方公开信息 · 核对于 {{verifiedAt}}',
    '看完整排行 →',
    '档案建设中，以下为可确认的榜单与价格信息',
    '复制官方文档链接',
    '复制来源链接'
  ],
  'miniprogram/package-frontier/pages/event/event.wxml': [
    '市场信号（不构成投资建议）',
    '市场信号，不构成投资建议；无收入/采用数据时只作线索。',
    '来源等级以页面标注为准；价格以官方为准；开源不等于免费或可商用。',
    '内容依据公开来源与合成研究假设，不是真人访谈；本页不展示投资卡；市场信号不构成投资建议；AI 辅助整理/翻译，官方观点不代表本站立场。',
    '怎么试 / 注意',
    '阅读 / 注意',
    '怎么读',
    '30 秒看懂',
    '可用性',
    '证据与来源',
    '工程师字段'
  ],
  'miniprogram/package-frontier/pages/product/product.wxml': [
    '非 GitHub 官方；Star 不代表质量；开源不等于免费或可商用；只复制仓库地址，不跳转。',
    '内容依据公开来源与合成研究假设，不是真人访谈；本页不展示投资卡，不构成投资建议。',
    '复制仓库地址'
  ],
  'miniprogram/package-frontier/pages/search/search.wxml': [
    '内容依据公开来源与合成研究假设，不是真人访谈；数据快照不等于官方核实；不展示投资卡，不构成投资建议。'
  ],
  'miniprogram/package-frontier/pages/weekly/weekly.wxml': [
    '公开来源与数据快照，非真人访谈；每条可点进来源；不展示投资卡，不构成投资建议。',
    '内容依据公开来源与合成研究假设，不是真人访谈；价格为页面快照，以官方为准；开源不等于免费或可商用。'
  ],
  'miniprogram/package-frontier/pages/lead/lead.wxml': [
    '线索来自公开信号雷达，未经官方回源确认，仅作观察，不代表官方发布，不构成投资建议。',
    '仅展示信号关键词、来源、信号指标、信号分与基于公开信号的推测说明；不展示媒体正文、不采集用户搜索词、不触发订阅提醒。',
    '线索数据暂未加载，请返回前沿重试'
  ],
  'miniprogram/templates/model-landing.wxml': [
    '排名：LMArena · 构建于 {{updated}}',
    '{{sourceNote}}',
    '<text class="hero-title">{{heroTitle}}</text>'
  ],
  'miniprogram/pages/board-cn/board-cn.wxml': [
    '数据按构建日更新 · 价格统一 ¥/百万 tokens，≈ 为折算 · 以来源为准'
  ],
  'miniprogram/pages/board-coding/board-coding.wxml': [
    '数据按构建日更新 · 价格统一 $/百万 tokens，≈ 为折算 · 代理为 OpenRouter 渠道价'
  ],
  'miniprogram/pages/board-image/board-image.wxml': [
    '数据按构建日更新 · 图片/视频价格按来源计价，单位见来源 · 代理为 OpenRouter 渠道价'
  ],
  'miniprogram/pages/scene-video/scene-video.wxml': [
    '数据来自 LMArena 人类盲测；名次为同榜点估计，不构成选型结论。'
  ],
  'miniprogram/pages/scene-writing/scene-writing.wxml': [
    '数据来自 LMArena 人类盲测；名次为同榜点估计，不构成选型结论。'
  ],
  'miniprogram/pages/scene-vision/scene-vision.wxml': [
    '数据来自 LMArena 人类盲测；名次为同榜点估计，不构成选型结论。'
  ],
  'miniprogram/pages/scene-agent/scene-agent.wxml': [
    '数据来自 LMArena 人类盲测；名次为同榜点估计，不构成选型结论。'
  ],
  'miniprogram/pages/budget/budget.wxml': [
    '只统计国产厂商的人民币官方价（厂商官网 / 云平台）。OpenRouter 代理、海外官方价、缺价不参与计算。'
  ],
  'miniprogram/pages/methodology/methodology.wxml': [
    '部分模型用 OpenRouter 代理价格（会标注来源）',
    '代理商价格可能与官方不同，以官网为准'
  ],
  'miniprogram/package-radar/pages/radar/radar.wxml': [
    'Star 为 GitHub 公开计数，不代表质量或背书；数据由本站抓取，非实时。',
    '人工收录 {{total}} 个公开仓库，非 GitHub 全站。数据来自 GitHub 公开 API，由本站抓取，非实时；页面标注抓取日期。'
  ],
  'miniprogram/package-about/pages/about/about.wxml': [
    'v2.19.0',
    '5 条已回源官方前沿事件、15–20 个产品数据记录；另设「线索」仅展示公开信号雷达关键词（未核实、非官方发布）',
    '自动发布内容据官方来源整理/数据快照，未独立实测',
    '微信 AI（小微）查询：仅在你的设备上使用随包内置的公开数据快照进行只读匹配',
    'Google DeepMind、Mistral AI、ByteDance Seed 可选官方自动源',
    'Hugging Face Hub、Hacker News、GitHub、Google News、量子位、百度热搜、OpenRouter、榜单变化等公开信号',
    '投资人视角仅展示市场信号，不构成投资建议',
    '前沿自动内容分模型发布/研究/产品/安全四类：模型发布未独立实测，研究未独立复现或同行评审，安全内容未独立核实；AI 辅助整理/翻译，官方观点不代表本站立场；不构成法律、合规或安全建议。',
    '订阅隐私说明（更新于 2026-12-26）',
    '邮件由境外服务 Resend 代发（涉及邮箱与邮件内容传输）',
    '· 价格来自厂商官网或 OpenRouter 等公开渠道；代理价会标注「代理」，实际价格以厂商为准。',
    '· 本产品提供选型参考，不构成采购或投资建议；投资人视角仅展示市场信号，不构成投资建议。'
  ],
  'miniprogram/package-about/pages/privacy/privacy.wxml': [
    '更新日期：2026年12月28日',
    '本小程序不要求注册或登录，不收集姓名、手机号、地理位置、通讯录等个人身份信息',
    '微信为本小程序分配的 openid',
    '订阅记录另存于微信云开发的 subscriptions 集合',
    '过期或未使用的验证码字段可能保留至下次获取验证码或删除订阅记录时清除',
    'Resend（境外邮件发送服务）',
    '关闭渠道不会自动删除已保存的订阅记录',
    '第三方通道日志按其各自政策处理',
    '同一时间最多保留 1 次',
    '最近提醒发送结果/授权状态'
  ]
};

const FRONTIER_BANNED = ['下载', '安装', '客户端', '应用商店', '推荐', '最佳', '第一', '榜首', '排行', '排名', '榜', '微信', '小程序', '公众号', '二维码', '精选', '值得看', '高星', 'web-view', '浏览器打开'];

const REQUIRED = {
  'miniprogram/pages/frontier/frontier.wxml': ['leadEvent', 'restEvents', 'filteredEvents', 'filteredProducts', 'eventCount', 'productCount', 'sourceLabel', 'onlySubscribed', 'subscribedLenses', 'wechatReminderEnabled', 'wechatQuota', 'wechatTemplateId', 'wechatReminderBusy', 'investorEmpty', 'presets', 'lenses', 'segment', 'view', 'preset', 'statusBarHeight', 'menuRight', 'leadGroups', 'item.catLabel', 'item.care', 'item.fact'],
  'miniprogram/pages/index/index.wxml': ['overview.top.name', 'overview.top.value', 'overview.top.delta', 'overview.up.label', 'overview.up.name', 'overview.up.value', 'overview.third.label', 'overview.third.name', 'overview.third.value', 'conclusion', 'lastUpdated', 'activeCategoryName', 'activeDimensionName', 'searchText', 'searchScenes', 'searchChips', 'regionCountTotal', 'regionCountCN', 'generatingPoster', 'showFilter', 'showMore', 'categories', 'dimensions', 'hotLinks', 'familyLinks', 'ctxNote', 'isAgent', 'hasMore', 'filteredCount', 'statusBarHeight', 'menuRight', 'id="poster"', 'catchtap="noop"', 'bind:change="onRegionToggle"', 'bindtap="onGeneratePoster"', 'bindtap="onPosterFromMore"', 'onGoBudget', 'onGoRecommend', '国产模型怎么选', '按预算选', '按场景选'],
  'miniprogram/pages/detail/detail.wxml': ['priceView.text', 'priceView.displayUnit', 'archivePending', 'primaryRank', 'primaryTotal', 'scoreLabel', 'primaryElo', 'contextText', 'bestFor', 'hasSpecs', 'categoryRanks', 'dimensions', 'strengths', 'limitations', 'familyVariants', 'peers', 'showMore', 'showCompany', 'companySummary', 'companyMeta', 'timeline', 'verifiedAt', 'updatedDate', 'id="poster"', 'bindtap="toggleFavorite"', 'bindtap="toggleCompare"', 'bindtap="onGeneratePoster"', 'bindtap="copyDocs"', 'bindtap="copySources"', 'bindtap="toggleMore"', 'bindtap="goHome"', 'bindtap="goFamilyPage"', 'bindtap="onFamilyVariantTap"', 'bindtap="onPeerTap"'],
  'miniprogram/pages/recommend/recommend.wxml': ['bind:change="onRegionToggle"', 'bindtap="goBudget"', 'bindtap="goCompare"', 'bindtap="goCalculator"', 'selectedScene', 'sceneFallback', 'recommendedModels', 'confidence', 'votes', 'priceText', 'priceUnit', 'bindtap="onBackToScenes"', 'bindtap="onCountChange"', 'bindtap="onModelTap"', 'bindtap="goToCompare"', 'bindtap="onViewAll"'],
  'miniprogram/pages/mine/mine.wxml': ['stats', 'subHasSubscription', 'subStatus', 'subDirty', 'subSaved', 'subSummary', 'subTopics', 'subChannelMap', 'subEmail', 'subEmailVerified', 'subEmailCode', 'subCodeSent', 'subWechatQuota', 'subWechatTemplateId', 'favorites', 'rankDelta', 'priceDelta', 'groups', 'calcHistory', 'catchtap="onRemoveFavorite"', 'catchtap="onDeleteGroup"', 'bindtap="onClearCalc"', 'bindtap="goMethodology"', 'bindtap="goAbout"', 'bindtap="goPrivacy"', 'bindtap="goRanking"', 'statusBarHeight', 'menuRight'],
  'miniprogram/package-frontier/pages/event/event.wxml': ['event.kindLabel', 'event.claimLabel', 'event.dateText', 'event.headline', 'event.subtitle', 'event.tags', 'event.sourceName', 'event.verifyLabel', 'event.verifyDate', 'event.what', 'event.whatsNew', 'event.unique', 'event.whyFrontier', 'event.howToTry', 'event.actionText', 'event.limits', 'event.env', 'event.skipIf', 'event.cnText', 'event.priceText', 'event.licenseName', 'event.licenseStatus', 'event.priceNote', 'event.cnAvailability', 'event.isInvestor', 'event.marketSignal', 'event.investorLogic', 'event.isEngineer', 'event.cardKind', 'event.affectedText', 'event.fixedText', 'event.cveText', 'event.deprecatedModulesText', 'event.deprecatedBackendsText', 'event.removalVersion', 'event.goodBuild', 'event.badBuild', 'event.culprit', 'event.perfDelta', 'event.repro', 'event.rollback', 'event.affectedSpec', 'event.fixedSpec', 'event.breakingText', 'event.stars', 'event.forks', 'event.language', 'event.pushedAt', 'event.repoUrl', 'event.secondaryEvidence', 'event.sourceUrl', 'event.sourceLevelLabel', 'bindtap="onCopySource"', 'bindtap="onCopyCitation"'],
  'miniprogram/package-frontier/pages/product/product.wxml': ['product.introZh', 'product.repoUrl', 'bindtap="onCopyRepo"'],
  'miniprogram/package-frontier/pages/search/search.wxml': ['hasQuery', 'events', 'products', 'bindinput="onInput"', 'bindtap="openEvent"', 'bindtap="openProduct"'],
  'miniprogram/package-frontier/pages/weekly/weekly.wxml': ['events', 'bindtap="openEvent"'],
  'miniprogram/package-frontier/pages/lead/lead.wxml': ['lead.title', 'lead.org', 'lead.conclusion', 'lead.reason', 'lead.signalList', '信号拆解', 'lead.sourceList', 'lead.unconfirmed', 'lead.confirmSignals', 'lead.lensList', 'lead.nextStep', 'lead.matchLabel', 'lead.platformLabel', 'lead.observedText', 'lead.key', '信号关键词', '未官方核实', '信号分（辅助）', 'bindtap="copyQuery"', 'bindtap="goBack"']
};

const HANDLER_PAIRS = [
  ['miniprogram/pages/frontier/frontier.wxml', 'miniprogram/pages/frontier/frontier.js'],
  ['miniprogram/pages/index/index.wxml', 'miniprogram/pages/index/index.js'],
  ['miniprogram/pages/detail/detail.wxml', 'miniprogram/pages/detail/detail.js'],
  ['miniprogram/pages/recommend/recommend.wxml', 'miniprogram/pages/recommend/recommend.js'],
  ['miniprogram/pages/mine/mine.wxml', 'miniprogram/pages/mine/mine.js'],
  ['miniprogram/package-frontier/pages/event/event.wxml', 'miniprogram/package-frontier/pages/event/event.js'],
  ['miniprogram/package-frontier/pages/product/product.wxml', 'miniprogram/package-frontier/pages/product/product.js'],
  ['miniprogram/package-frontier/pages/search/search.wxml', 'miniprogram/package-frontier/pages/search/search.js'],
  ['miniprogram/package-frontier/pages/weekly/weekly.wxml', 'miniprogram/package-frontier/pages/weekly/weekly.js'],
  ['miniprogram/package-frontier/pages/lead/lead.wxml', 'miniprogram/package-frontier/pages/lead/lead.js'],
  ['miniprogram/components/board/board.wxml', 'miniprogram/components/board/board.js'],
  ['miniprogram/components/region-toggle/region-toggle.wxml', 'miniprogram/components/region-toggle/region-toggle.js'],
  ['miniprogram/templates/model-landing.wxml', 'miniprogram/utils/landing-page.js']
];

const CLASS_COVERAGE = [
  ['miniprogram/pages/frontier/frontier.wxml', ['miniprogram/pages/frontier/frontier.wxss', 'miniprogram/app.wxss']],
  ['miniprogram/pages/index/index.wxml', ['miniprogram/pages/index/index.wxss', 'miniprogram/app.wxss']],
  ['miniprogram/pages/detail/detail.wxml', ['miniprogram/pages/detail/detail.wxss', 'miniprogram/app.wxss']],
  ['miniprogram/pages/recommend/recommend.wxml', ['miniprogram/pages/recommend/recommend.wxss', 'miniprogram/components/region-toggle/region-toggle.wxss', 'miniprogram/app.wxss']],
  ['miniprogram/pages/mine/mine.wxml', ['miniprogram/pages/mine/mine.wxss', 'miniprogram/app.wxss']],
  ['miniprogram/package-frontier/pages/event/event.wxml', ['miniprogram/package-frontier/styles/frontier.wxss', 'miniprogram/app.wxss']],
  ['miniprogram/package-frontier/pages/product/product.wxml', ['miniprogram/package-frontier/styles/frontier.wxss', 'miniprogram/app.wxss']],
  ['miniprogram/package-frontier/pages/search/search.wxml', ['miniprogram/package-frontier/styles/frontier.wxss', 'miniprogram/app.wxss']],
  ['miniprogram/package-frontier/pages/weekly/weekly.wxml', ['miniprogram/package-frontier/styles/frontier.wxss', 'miniprogram/app.wxss']],
  ['miniprogram/package-frontier/pages/lead/lead.wxml', ['miniprogram/package-frontier/pages/lead/lead.wxss', 'miniprogram/app.wxss']],
  ['miniprogram/templates/model-landing.wxml', ['miniprogram/styles/model-landing.wxss', 'miniprogram/app.wxss']],
  ['miniprogram/components/board/board.wxml', ['miniprogram/components/board/board.wxss']],
  ['miniprogram/components/region-toggle/region-toggle.wxml', ['miniprogram/components/region-toggle/region-toggle.wxss']]
];

function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }
function exists(rel) { return fs.existsSync(path.join(ROOT, rel)); }
function sha(s) { return crypto.createHash('sha256').update(s).digest('hex'); }
function normHex(s) { return String(s || '').trim().toUpperCase(); }
function rgb(hex) { const h = hex.replace('#', ''); return [0, 2, 4].map(function (i) { return parseInt(h.slice(i, i + 2), 16) / 255; }); }
function lum(hex) {
  const c = rgb(hex).map(function (v) { return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function contrast(a, b) {
  const x = lum(a), y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

let fail = 0;
function ok(name, cond, detail) {
  if (cond) return true;
  fail++;
  console.error('FAIL', name, detail ? '— ' + detail : '');
  return false;
}
function wxmlClasses(text) {
  const out = new Set();
  text.replace(/class="([^"]+)"/g, function (_, v) {
    v.split('{{')[0].split(/\s+/).forEach(function (c) { if (c) out.add(c); });
  });
  return out;
}
function checkWxmlBalance(rel) {
  const raw = read(rel).replace(/\{\{[\s\S]*?\}\}/g, '');
  const tags = [];
  const re = /<\/?([a-zA-Z][\w-]*)(?:\s[^<>]*?)?\/?>/g;
  let m, bad = '';
  while ((m = re.exec(raw))) {
    const token = m[0], name = m[1];
    if (token.endsWith('/>')) continue;
    if (token[1] === '/') {
      const top = tags.pop();
      if (top !== name) { bad = 'expected </' + top + '> got </' + name + '>'; break; }
    } else tags.push(name);
  }
  ok('WXML balanced ' + rel, !bad && tags.length === 0, bad || ('unclosed ' + tags.join(',')));
}
function checkWxssSyntax(rel) {
  const s = read(rel).replace(/\/\*[\s\S]*?\*\//g, '');
  ok('WXSS braces ' + rel, (s.match(/\{/g) || []).length === (s.match(/\}/g) || []).length);
  const bad = [];
  (s.match(/\{[^{}]*\}/g) || []).forEach(function (block) {
    block.slice(1, -1).split(';').forEach(function (decl) {
      const d = decl.trim();
      if (d && d.indexOf(':') < 0) bad.push(d);
    });
  });
  ok('WXSS declarations ' + rel, bad.length === 0, bad.slice(0, 3).join(' | '));
}
function fixedCopyFailures(readFn) {
  const failures = [];
  Object.keys(FIXED_COPY).forEach(function (rel) {
    const text = readFn(rel);
    FIXED_COPY[rel].forEach(function (needle) {
      if (text.indexOf(needle) < 0) failures.push(rel + ' missing: ' + needle.slice(0, 28));
    });
  });
  return failures;
}
function frontierForbiddenFailures(readFn) {
  const text = readFn('miniprogram/pages/frontier/frontier.wxml');
  const safe = text.replace(/不提供下载、安装、应用商店或 release|不提供下载|不提供安装|不提供应用商店|不提供 release|可复制|不跳转/g, '');
  const hits = FRONTIER_BANNED.filter(function (w) { return safe.indexOf(w) >= 0; });
  return hits;
}

if (ARGS.includes('--print-hashes')) {
  const app = JSON.parse(read('miniprogram/app.json'));
  const routes = app.pages.slice();
  (app.subpackages || []).forEach(function (s) { s.pages.forEach(function (p) { routes.push(s.root + '/' + p); }); });
  const titles = {};
  routes.forEach(function (r) {
    try { titles[r] = JSON.parse(read('miniprogram/' + r + '.json')).navigationBarTitleText || ''; }
    catch (e) { titles[r] = ''; }
  });
  const tabs = app.tabBar.list.map(function (x) { return x.pagePath + '|' + x.text + '|' + x.iconPath + '|' + x.selectedIconPath; });
  console.log('ROUTE_HASH=' + sha(JSON.stringify(routes)));
  console.log('TITLE_HASH=' + sha(JSON.stringify(titles)));
  console.log('TAB_HASH=' + sha(JSON.stringify(tabs)));
  process.exit(0);
}

function isForbiddenTextColor(v) { return /--q-control|--q-line|--q-line-2|--q-blue-border|#767B83|#6E878E|#D7E4E8|#C9DBE0|#C3D8E7/i.test(String(v || '')); }

if (ARGS.includes('--self-test')) {
  const mutated = function (rel) {
    let t = read(rel);
    if (rel === 'miniprogram/pages/frontier/frontier.wxml') {
      t = t.replace('不构成投资建议', '') + '\n本页推荐';
    }
    return t;
  };
  const f1 = fixedCopyFailures(mutated);
  const f2 = frontierForbiddenFailures(mutated);
  const f3 = isForbiddenTextColor('var(--q-line)') && isForbiddenTextColor('var(--q-control)') && !isForbiddenTextColor('var(--q-ink)');
  if (f1.length && f2.length && f3) {
    console.log('QUIET_UI_SELF_TEST_OK copyFailures=' + f1.length + ' forbiddenHits=' + f2.join(',') + ' colorNegative=1');
    process.exit(0);
  }
  console.error('QUIET_UI_SELF_TEST_FAILED', JSON.stringify({ f1: f1, f2: f2, f3: f3 }));
  process.exit(1);
}

/* 1. Routes / titles / tabs / share / sitemap */
const app = JSON.parse(read('miniprogram/app.json'));
const routes = app.pages.slice();
(app.subpackages || []).forEach(function (s) { s.pages.forEach(function (p) { routes.push(s.root + '/' + p); }); });
ok('routes count/first page sane', routes.length >= 73 && routes[0] === 'pages/index/index', String(routes.length));
ok('route hash frozen', sha(JSON.stringify(routes)) === ROUTE_HASH);
const titles = {};
routes.forEach(function (r) {
  let t = '';
  try { t = JSON.parse(read('miniprogram/' + r + '.json')).navigationBarTitleText || ''; }
  catch (e) { t = 'MISSING'; }
  titles[r] = t;
});
ok('page JSON titles frozen', sha(JSON.stringify(titles)) === TITLE_HASH);
const tabItems = app.tabBar.list.map(function (x) { return x.pagePath + '|' + x.text + '|' + x.iconPath + '|' + x.selectedIconPath; });
ok('tabBar 4 items/paths frozen', sha(JSON.stringify(tabItems)) === TAB_HASH);
ok('window Quiet Premium light nav', app.window.navigationBarTitleText === 'AI模型排行' &&
  VT.normHex(app.window.navigationBarBackgroundColor) === VT.normHex(VT.EXPECT_TOK['--q-bg']) && app.window.navigationBarTextStyle === 'black' &&
  VT.normHex(app.window.backgroundColor) === VT.normHex(VT.EXPECT_TOK['--q-bg']));
ok('tabBar Quiet Premium colors', VT.normHex(app.tabBar.color) === VT.normHex(VT.EXPECT_TOK['--q-muted']) && VT.normHex(app.tabBar.selectedColor) === VT.normHex(VT.EXPECT_TOK['--q-blue']) &&
  VT.normHex(app.tabBar.backgroundColor) === VT.normHex(VT.EXPECT_TOK['--q-surface']) && ['black', 'white'].indexOf(app.tabBar.borderStyle) >= 0);
ok('share paths unchanged', read('miniprogram/pages/index/index.js').indexOf("'/pages/index/index?category='") >= 0 &&
  /path:\s*'\/pages\/frontier\/frontier'/.test(read('miniprogram/pages/frontier/frontier.js')) &&
  /path:\s*'\/pages\/frontier\/frontier'/.test(read('miniprogram/package-frontier/pages/event/event.js')) &&
  /path:\s*'\/pages\/frontier\/frontier'/.test(read('miniprogram/package-frontier/pages/product/product.js')) &&
  /path:\s*'\/pages\/frontier\/frontier'/.test(read('miniprogram/package-frontier/pages/weekly/weekly.js')) &&
  read('miniprogram/pages/detail/detail.js').indexOf('onShareAppMessage') >= 0);
ok('sitemap allow all unchanged', JSON.parse(read('miniprogram/sitemap.json')).rules[0].action === 'allow' &&
  JSON.parse(read('miniprogram/sitemap.json')).rules[0].page === '*');
const landingTpl = read('miniprogram/templates/model-landing.wxml');
ok('landing H1 binding frozen', landingTpl.indexOf('<text class="hero-title">{{heroTitle}}</text>') >= 0);
const landingData = read('miniprogram/utils/landing-data.js');
ok('landing hero/shareTitle source present', landingData.indexOf('heroTitle:') >= 0 && landingData.indexOf('shareTitle:') >= 0);
ok('recommend keeps native nav', !JSON.parse(read('miniprogram/pages/recommend/recommend.json')).navigationStyle);

/* 2. Tokens / contrast */
const appCss = read('miniprogram/app.wxss');
const tokenCss = read('miniprogram/styles/tokens.wxss');
const tok = {};
(tokenCss.match(/--q-[a-z0-9-]+\s*:\s*[^;]+;/g) || []).forEach(function (d) {
  const m = d.match(/(--q-[a-z0-9-]+)\s*:\s*([^;]+);/);
  if (m) tok[m[1]] = m[2].trim();
});
const EXPECT_TOK = VT.EXPECT_TOK;
Object.keys(EXPECT_TOK).forEach(function (k) {
  const exp = EXPECT_TOK[k], got = tok[k];
  const same = /^#[0-9A-Fa-f]{3,8}$/.test(exp) ? normHex(got) === normHex(exp) : String(got || '').replace(/\s+/g, ' ').trim() === String(exp).replace(/\s+/g, ' ').trim();
  ok('token ' + k, same, String(got));
});
VT.CONTRAST_PAIRS.forEach(function (p) {
  const a = EXPECT_TOK[p[1]] || p[1], b = EXPECT_TOK[p[2]] || p[2];
  const c = contrast(a, b);
  ok('contrast ' + p[0] + ' >= ' + p[3], c >= p[3], c.toFixed(4));
});

/* 3. WXSS syntax / font / colors / forbidden */
QP_CSS.forEach(function (rel) { checkWxssSyntax(rel); });
const allQpCss = QP_CSS.map(read).join('\n');
const noSans = allQpCss.replace(/sans-serif/g, '');
ok('no serif/mono fonts in QP CSS', !/Songti|STSong|Georgia|monospace|Menlo|SFMono|\bserif\b/i.test(noSans));
ok('no old dark/gold colors in QP CSS', !/#0F172A|#0B1220|#0F5EF0|#C8A24A|#B08A3E|#F3F6FB/i.test(allQpCss));
ok('no hidden compliance styles in QP CSS', !/display\s*:\s*none|opacity\s*:\s*0(?:\.0+)?\s*[;}]|font-size\s*:\s*0\s*px|color\s*:\s*transparent/i.test(allQpCss));
const oldLow = /#94A3B8|#8A93A0|#A39D90|#B8B2A6|#7A8494|#A9ACB2/i;
const colorDecls = [];
allQpCss.replace(/(^|[;{}\s])color\s*:\s*([^;{}]+);/gm, function (_, pre, val) { colorDecls.push(val); });
ok('old low-contrast colors not used as text', !colorDecls.some(function (v) { return oldLow.test(v); }));
ok('q-control/line not used as text color', !colorDecls.some(isForbiddenTextColor));
const badSmall = [];
QP_CSS.forEach(function (rel) {
  const s = read(rel).replace(/\/\*[\s\S]*?\*\//g, '');
  const re = /font-size\s*:\s*([0-9.]+)px/g;
  let m;
  while ((m = re.exec(s))) { if (parseFloat(m[1]) < 12) badSmall.push(rel + ':' + m[1] + 'px'); }
});
ok('all QP px font sizes >= 12', badSmall.length === 0, badSmall.slice(0, 6).join(', '));
const legalChecks = [
  ['miniprogram/pages/frontier/frontier.wxss', /\.q-foot\s*\{[^}]*font-size:\s*12px/],
  ['miniprogram/package-frontier/styles/frontier.wxss', /\.foot-note\s*\{[^}]*font-size:\s*12px/],
  ['miniprogram/package-frontier/styles/frontier.wxss', /\.disclaimer\s*\{[^}]*font-size:\s*12px/],
  ['miniprogram/styles/model-landing.wxss', /\.source\s*\{[^}]*font-size:\s*12px/]
];
legalChecks.forEach(function (c, i) { ok('legal copy >=12px #' + (i + 1), c[1].test(read(c[0]))); });
function ruleBlock(css, sel) {
  const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = css.match(new RegExp('(?:^|\\n)\\s*' + esc + '\\s*\\{([^}]*)\\}'));
  return m ? m[1] : '';
}
const text12 = [
  ['miniprogram/pages/frontier/frontier.wxss', ['.q-statsline', '.lead-date', '.news-date', '.news-meta', '.q-sub-left']],
  ['miniprogram/package-frontier/styles/frontier.wxss', ['.trust-l', '.kv .k', '.section-label', '.claim', '.kdate', '.source']],
  ['miniprogram/styles/model-landing.wxss', ['.stat-label', '.spec-label', '.link-meta', '.rank-pct']],
  ['miniprogram/components/board/board.wxss', ['.board-meta', '.row-provider', '.row-price']],
  ['miniprogram/pages/detail/detail.wxss', ['.hero-kicker', '.metric-label', '.rank-pct', '.link-meta', '.spec-label']],
  ['miniprogram/pages/mine/mine.wxss', ['.sub-desc', '.meta-line', '.section-hint', '.section-action', '.score-sub']],
  ['miniprogram/pages/recommend/recommend.wxss', ['.model-meta', '.model-provider', '.result-reason']]
];
text12.forEach(function (pair) {
  const css = read(pair[0]);
  pair[1].forEach(function (sel) {
    const block = ruleBlock(css, sel);
    const m = block.match(/font-size:\s*([0-9.]+)px/);
    ok('source/data >=12px ' + pair[0] + ' ' + sel, !!m && parseFloat(m[1]) >= 12, block.slice(0, 60));
  });
});
let missingTnum = 0;
QP_CSS.forEach(function (rel) {
  const s = read(rel).replace(/\/\*[\s\S]*?\*\//g, '');
  (s.match(/\{[^{}]*\}/g) || []).forEach(function (b) {
    if (b.indexOf('font-variant-numeric: tabular-nums') >= 0 && b.indexOf('font-feature-settings') < 0) missingTnum++;
  });
});
ok('tabular-nums pairs with tnum', missingTnum === 0, String(missingTnum));
ok('44px touch controls present', /height:\s*44px|min-height:\s*44px/.test(allQpCss) &&
  /min-height:\s*44px|height:\s*44px/.test(read('miniprogram/pages/index/index.wxss')) &&
  /min-height:\s*44px|height:\s*44px/.test(read('miniprogram/components/region-toggle/region-toggle.wxss')));
const fCss = read('miniprogram/pages/frontier/frontier.wxss');
const iCss = read('miniprogram/pages/index/index.wxss');
const rCss = read('miniprogram/pages/recommend/recommend.wxss');
const mCss = read('miniprogram/pages/mine/mine.wxss');
// v2.17: priceHeader removed from index REQUIRED — no separate price column; prices are inline per row with data notes kept.
ok('index 320 navrow short date compact + aria retained', /aria-label="\{\{lastUpdated\}\} 快照"/.test(read('miniprogram/pages/index/index.wxml')) && /\.q-updated\s*\{[^}]*font-size:\s*12px/.test(read('miniprogram/pages/index/index.wxss')) && /\.sd-brand-name\s*\{[^}]*font-size:\s*12px/.test(read('miniprogram/pages/index/index.wxss')) && /\.q-updated\s*\{[^}]*flex-shrink:\s*0/.test(read('miniprogram/pages/index/index.wxss')));
ok('small links/chips get 44px hit expansion', /\.q-weekly::after\s*\{[^}]*top:\s*-10px/.test(fCss) &&
  /\.scenerail-link::after\s*\{[^}]*top:\s*-13px/.test(iCss) &&
  /\.search-chip::after\s*\{[^}]*top:\s*-6px/.test(iCss) &&
  /\.search-chip\s*\{[^}]*min-height:\s*44px/.test(rCss) &&
  /\.section-action\s*\{[^}]*min-height:\s*44px/.test(mCss) &&
  /\.filterbtn::after\s*\{[^}]*top:\s*-9px[^}]*bottom:\s*-9px/.test(fCss) && /\.filterbtn\s*\{[^}]*height:\s*28px/.test(fCss));
ok('frontier sheet 44 controls', /\.sheet-item\s*\{[^}]*min-height:\s*44px/.test(read('miniprogram/pages/frontier/frontier.wxss')) && /\.sheet-toggle\s*\{[^}]*min-height:\s*44px/.test(read('miniprogram/pages/frontier/frontier.wxss')) && /\.sheet-done\s*\{[^}]*min-height:\s*44px/.test(read('miniprogram/pages/frontier/frontier.wxss')) && /\.sheet-reset\s*\{[^}]*min-height:\s*44px/.test(read('miniprogram/pages/frontier/frontier.wxss')));
ok('320 media rules present', ['miniprogram/pages/index/index.wxss', 'miniprogram/pages/frontier/frontier.wxss', 'miniprogram/pages/detail/detail.wxss', 'miniprogram/pages/recommend/recommend.wxss'].every(function (f) { return read(f).indexOf('@media (max-width: 340px)') >= 0; }));
ok('index 320 does not hide overview/scene', !/@media[\s\S]*?\.(today|scenerail)[^{]*\{[^}]*display\s*:\s*none/.test(read('miniprogram/pages/index/index.wxss')));

/* 4. WXML balance, handlers, fields, class coverage */
Object.keys(REQUIRED).forEach(function (rel) {
  checkWxmlBalance(rel);
  const text = read(rel);
  const missing = REQUIRED[rel].filter(function (s) { return text.indexOf(s) < 0; });
  ok('required hooks/fields ' + rel, missing.length === 0, missing.slice(0, 6).join(', '));
});
HANDLER_PAIRS.forEach(function (pair) {
  const wxml = read(pair[0]), js = read(pair[1]);
  const handlers = new Set();
  wxml.replace(/(?:bind|catch)(?::?[a-z]+)?="([A-Za-z_$][\w$]*)"/g, function (_, h) { handlers.add(h); });
  const missing = [];
  handlers.forEach(function (h) {
    const re = new RegExp('(^|[\\s,{])' + h.replace(/\$/g, '\\$') + '\\s*:\\s*function|' + h.replace(/\$/g, '\\$') + '\\s*=\\s*function|\\b' + h.replace(/\$/g, '\\$') + '\\s*\\(');
    if (!re.test(js)) missing.push(h);
  });
  ok('WXML handlers exist in JS ' + pair[0], missing.length === 0, missing.join(', '));
});
ok('recommend entry handlers in WXML', ['goBudget', 'goCompare', 'goCalculator', 'onRegionToggle'].every(function (h) { return read('miniprogram/pages/recommend/recommend.wxml').indexOf('"' + h + '"') >= 0; }));
ok('recommend no emoji', read('miniprogram/pages/recommend/recommend.wxml').indexOf('🤷') < 0);
ok('index domestic select entry 44', /\.select-btn\{[^}]*height:\s*44px/.test(read('miniprogram/pages/index/index.wxss')) && /\.curated-select\{[^}]*display:\s*flex/.test(read('miniprogram/pages/index/index.wxss')) && /\.select-title\{[^}]*text-overflow:\s*ellipsis/.test(read('miniprogram/pages/index/index.wxss')));
ok('dynamic classes wired', /row-top/.test(read('miniprogram/pages/index/index.wxml')) && /row-first/.test(read('miniprogram/pages/index/index.wxml')) &&
  /delta-up/.test(read('miniprogram/pages/index/index.wxml')) && /sheet-on/.test(read('miniprogram/pages/index/index.wxml')) &&
  /count-active/.test(read('miniprogram/pages/recommend/recommend.wxml')) && /action-on/.test(read('miniprogram/pages/detail/detail.wxml')) &&
  /dirty/.test(read('miniprogram/pages/mine/mine.wxml')) && /rt-on/.test(allQpCss));
ok('data-* attributes kept', /data-segment="feed"/.test(read('miniprogram/pages/frontier/frontier.wxml')) &&
  /data-view="\{\{item\.id\}\}"/.test(read('miniprogram/pages/frontier/frontier.wxml')) &&
  /data-id="all"/.test(read('miniprogram/pages/frontier/frontier.wxml')) &&
  /data-name="\{\{item\.name\}\}"/.test(read('miniprogram/pages/index/index.wxml')) &&
  /data-path="\{\{item\.path\}\}"/.test(read('miniprogram/pages/index/index.wxml')) &&
  /data-id="email"/.test(read('miniprogram/pages/mine/mine.wxml')));
CLASS_COVERAGE.forEach(function (pair) {
  const cls = wxmlClasses(read(pair[0]));
  const css = pair[1].map(read).join('\n');
  const missing = Array.from(cls).filter(function (c) { return css.indexOf('.' + c) < 0; });
  ok('class coverage ' + pair[0], missing.length === 0, missing.join(', '));
});
const boardScenePages = fs.readdirSync(path.join(ROOT, 'miniprogram/pages')).filter(function (d) { return /^(board-|scene-)/.test(d); });
boardScenePages.forEach(function (d) {
  const wxmlRel = 'miniprogram/pages/' + d + '/' + d + '.wxml';
  if (!exists(wxmlRel)) return;
  const cls = wxmlClasses(read(wxmlRel));
  const css = read('miniprogram/styles/board-page.wxss') + '\n' + read('miniprogram/components/board/board.wxss') + '\n' + appCss;
  const missing = Array.from(cls).filter(function (c) { return css.indexOf('.' + c) < 0; });
  ok('board/scene coverage ' + d, missing.length === 0, missing.join(', '));
});
['miniprogram/styles/model-landing.wxss', 'miniprogram/styles/board-page.wxss', 'miniprogram/package-frontier/styles/frontier.wxss'].forEach(function (rel) {
  const s = read(rel);
  const sel = rel.endsWith('frontier.wxss') ? '\\.art-title' : '\\.hero-title';
  const re = new RegExp(sel + '\\s*\\{[^}]*color:\\s*(#17181A|var\\(--q-ink)');
  ok('shared light hero no white text ' + rel, !/rgba\(255,\s*255,\s*255/.test(s) && re.test(s));
});
['miniprogram/components/board/board.wxss', 'miniprogram/components/region-toggle/region-toggle.wxss'].forEach(function (rel) {
  ok('component no app token dependency ' + rel, read(rel).indexOf('var(--q-') < 0);
});

/* 5. Fixed copy / forbidden / self-test hook */
const copyFailures = fixedCopyFailures(read);
ok('fixed copy/compliance strings intact', copyFailures.length === 0, copyFailures.slice(0, 4).join(' | '));
const bannedHits = frontierForbiddenFailures(read);
ok('frontier banned words = 0', bannedHits.length === 0, bannedHits.join(', '));
ok('frontier empty-state copy exact', read('miniprogram/pages/frontier/frontier.wxml').indexOf('暂无合格市场信号；本版不展示投资卡，不构成投资建议') >= 0);
ok('about current facts', read('miniprogram/package-about/pages/about/about.wxml').indexOf('5 条已回源官方前沿事件、15–20 个产品数据记录') >= 0);
const privacyText = read('miniprogram/package-about/pages/privacy/privacy.wxml');
ok('privacy old contradiction removed', privacyText.indexOf('不收集姓名、手机号、邮箱') < 0 &&
  privacyText.indexOf('不包含任何用户个人信息') < 0 && privacyText.indexOf('订阅记录不会随清理缓存或删除小程序自动清除') >= 0);
const subFn = read('miniprogram/cloudfunctions/subscription/index.js');
ok('subscription email change resets verify fields', /verifyReset/.test(subFn) && /emailChanged \?/.test(subFn));
ok('cleanupInvalid server guard + tightened', /action === 'cleanupInvalid'[\s\S]{0,400}wx_server/.test(subFn) &&
  /badEmpty = !channels\.length && !topics\.length && !cleanEmail\(row\.email\);/.test(subFn) &&
  /if \(!topics\.length && !channels\.length && !nextEmail\)/.test(subFn));
ok('subscription quota asks helper (max 1) + permanent errors + wechatState', /require\('\.\/quota\.js'\)/.test(subFn) &&
  /action === 'grantWechat'[\s\S]{0,320}quota\.grantWechatQuota\(\)/.test(subFn) &&
  !/Math\.min\(3/.test(subFn) && /isPermanentWxError/.test(subFn) && /wechatState/.test(subFn));
ok('frontier content date uses revision/contentReviewedAt not data date', /getContentDate/.test(read('miniprogram/pages/frontier/frontier.js')) &&
  !/source\.getDataDate\(\)/.test(read('miniprogram/pages/frontier/frontier.js')) &&
  /wx:if="\{\{updated\}\}"/.test(read('miniprogram/pages/frontier/frontier.wxml')));
ok('mine wechat state machine + one-time copy', /subWechatQuota > 0/.test(read('miniprogram/pages/mine/mine.wxml')) &&
  /subWechatState/.test(read('miniprogram/pages/mine/mine.wxml')) && /发送后需再授权/.test(read('miniprogram/pages/mine/mine.wxml')));

/* 6. Reachability */
ok('calculator entry reachable', read('miniprogram/pages/recommend/recommend.wxml').indexOf('bindtap="goCalculator"') >= 0 &&
  read('miniprogram/pages/recommend/recommend.js').indexOf('pages/calculator/calculator') >= 0);
ok('budget/compare entry reachable', read('miniprogram/pages/recommend/recommend.wxml').indexOf('bindtap="goBudget"') >= 0 &&
  read('miniprogram/pages/recommend/recommend.wxml').indexOf('bindtap="goCompare"') >= 0);
ok('radar entry reachable', read('miniprogram/pages/frontier/frontier.wxml').indexOf('openLibrary') >= 0 &&
  routes.indexOf('package-radar/pages/radar/radar') >= 0);
ok('weekly/search entries reachable', read('miniprogram/pages/frontier/frontier.wxml').indexOf('bindtap="openWeekly"') >= 0 &&
  read('miniprogram/pages/frontier/frontier.wxml').indexOf('bindtap="openSearch"') >= 0);

/* 7. Icons + deleted assets */
function pngSize(rel) {
  const buf = fs.readFileSync(path.join(ROOT, rel));
  if (buf.slice(1, 4).toString('ascii') !== 'PNG') return null;
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), bytes: buf.length };
}
['tab-rank', 'tab-frontier', 'tab-recommend', 'tab-mine'].forEach(function (n) {
  ['', '-gold'].forEach(function (suf) {
    const rel = 'miniprogram/assets/icons/' + n + suf + '.png';
    const info = exists(rel) ? pngSize(rel) : null;
    ok('tab icon 81x81 <=4KB ' + n + suf, !!info && info.w === 81 && info.h === 81 && info.bytes <= 4096, JSON.stringify(info));
  });
});
['icon-bookmark-gray', 'icon-bookmark-blue', 'icon-compare-gray', 'icon-compare-blue', 'icon-image-white'].forEach(function (n) {
  const rel = 'miniprogram/assets/icons/' + n + '.png';
  const info = exists(rel) ? pngSize(rel) : null;
  ok('action icon 60x60 <=4KB ' + n, !!info && info.w === 60 && info.h === 60 && info.bytes <= 4096, JSON.stringify(info));
});
['icon-filter-gray.png', 'icon-image-gold.png', 'icon-share-white.png', 'icon-star-gold.png',
  'tab-calculator.png', 'tab-calculator-gold.png', 'tab-calculator-active.png', 'tab-compare.png', 'tab-compare-gold.png',
  'tab-compare-active.png', 'tab-mine-active.png', 'tab-rank-active.png', 'tab-recommend-active.png'].forEach(function (f) {
  ok('unused icon removed ' + f, !exists('miniprogram/assets/icons/' + f));
});
ok('legacy tabbar assets removed', !exists('miniprogram/assets/tabbar'));

/* 8. Package size */
let pkgOut = '';
let pkgOk = false;
try {
  pkgOut = execFileSync(process.execPath, [path.join(ROOT, 'scripts/check_package_size.js')], { encoding: 'utf8' }).trim();
  pkgOk = pkgOut.indexOf('PACKAGE_SIZE_OK') === 0;
} catch (e) {
  pkgOut = String((e.stdout || '') + (e.stderr || '')).trim();
}
ok('main package under 2MB with >=20KB headroom', pkgOk, pkgOut);
if (pkgOk) console.log(pkgOut);

if (fail) {
  console.error('\nQUIET_UI_CHECK_FAILED ' + fail);
  process.exit(1);
}
console.log('\nQUIET_UI_CHECK_OK');
