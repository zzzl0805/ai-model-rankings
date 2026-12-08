#!/usr/bin/env node
/* v1.17 开源雷达静态数据/页面门禁
 *
 * 覆盖：
 *   - pipeline/radar.json schema、去重、分类覆盖、URL 白名单
 *   - 本地快照 package-radar/data/radar.js 与 radar.json 一致
 *   - seed noteZh / 页面文案禁词与分发词扫描
 *   - 纯函数 filter/sort/starThresholds fixture
 *   - 分包归属、app.json 注册、主包不夹带
 *
 * 退出：0 全绿；1 任一失败。
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const MP = path.join(ROOT, 'miniprogram');
const RADAR = path.join(ROOT, 'pipeline', 'radar.json');
const SEED = path.join(ROOT, 'pipeline', 'radar_seed.json');
const SNAPSHOT = path.join(MP, 'package-radar', 'data', 'radar.js');
const PAGE_WXML = path.join(MP, 'package-radar', 'pages', 'radar', 'radar.wxml');
const PAGE_JS = path.join(MP, 'package-radar', 'pages', 'radar', 'radar.js');
const INDEX_WXML = path.join(MP, 'pages', 'index', 'index.wxml');
const APP_JSON = path.join(MP, 'app.json');

const ROOT_CATS = ['agent', 'devtool', 'inference', 'training', 'multimodal'];
const URL_RE = /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const FORBIDDEN = [
  ['app', /\bapp\b/i],
  ['desktop', /\bdesktop\b/i],
  ['mobile', /\bmobile\b/i],
  ['release', /\brelease\b/i],
  ['top', /\btop\b/i],
  ['下载', /下载/],
  ['安装', /安装/],
  ['客户端', /客户端/],
  ['应用商店', /应用商店/],
  ['推荐', /推荐/],
  ['最佳', /最佳/],
  ['第一', /第一/],
  ['榜首', /榜首/],
  ['排行', /排行/],
  ['排名', /排名/],
  ['榜', /榜/],
  ['微信', /微信/],
  ['小程序', /小程序/],
  ['公众号', /公众号/],
  ['二维码', /二维码/],
  ['精选', /精选/],
  ['值得看', /值得看/],
  ['高星', /高星/],
  ['web-view', /web-view/i],
  ['浏览器打开', /浏览器打开/],
];

let failures = 0;
function fail(msg) {
  failures++;
  console.error('FAIL ' + msg);
}
function ok(msg) {
  console.log('OK   ' + msg);
}
function assert(cond, msg) {
  if (cond) ok(msg);
  else fail(msg);
}

function read(file) {
  return fs.readFileSync(file, 'utf8');
}

function scanForbidden(label, text) {
  const hits = [];
  FORBIDDEN.forEach(function (pair) {
    if (pair[1].test(text)) hits.push(pair[0]);
  });
  assert(hits.length === 0, label + ' 无禁词/分发词' + (hits.length ? '：' + hits.join(',') : ''));
}

function main() {
  const radar = JSON.parse(read(RADAR));
  const seed = JSON.parse(read(SEED));
  delete require.cache[require.resolve(SNAPSHOT)];
  const snapshot = require(SNAPSHOT);
  const util = require(path.join(MP, 'package-radar', 'utils', 'radar.js'));

  assert(/^\d{4}-\d{2}-\d{2}$/.test(radar.updated || ''), 'radar.updated 是 YYYY-MM-DD');
  assert(Array.isArray(radar.items) && radar.items.length >= 60, 'radar.items ≥ 60（' + (radar.items || []).length + '）');
  assert(Array.isArray(radar.categories) && radar.categories.length === 5, 'radar.categories = 5');

  const seedCats = (seed.categories || []).map(function (c) { return c.id; });
  assert(JSON.stringify(seedCats) === JSON.stringify(ROOT_CATS), 'seed 分类顺序 = ' + ROOT_CATS.join(','));

  const ids = new Set();
  const names = new Set();
  const perCat = {};
  ROOT_CATS.forEach(function (c) { perCat[c] = 0; });
  radar.items.forEach(function (it, idx) {
    if (ids.has(it.id)) fail('重复 id: ' + it.id);
    ids.add(it.id);
    if (names.has(it.fullName)) fail('重复 fullName: ' + it.fullName);
    names.add(it.fullName);
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(it.fullName || '')) fail('fullName 非法: ' + it.fullName);
    if (!URL_RE.test(it.url || '')) fail('URL 非仓库主页: ' + it.url);
    if (!(Number(it.stars) > 0)) fail('stars 非法: ' + it.fullName);
    if (!(Number(it.forks) >= 0)) fail('forks 非法: ' + it.fullName);
    if (!it.language) fail('language 空: ' + it.fullName);
    if (!it.license) fail('license 空: ' + it.fullName);
    if (!it.pushedAt) fail('pushedAt 空: ' + it.fullName);
    if (!it.createdAt) fail('createdAt 空: ' + it.fullName);
    if (!it.noteZh || it.noteZh.length > 60) fail('noteZh 空/超长: ' + it.fullName);
    if (Object.prototype.hasOwnProperty.call(it, 'description')) fail('不得包含 description: ' + it.fullName);
    if (Object.prototype.hasOwnProperty.call(it, 'topics')) fail('不得包含 topics: ' + it.fullName);
    if (!perCat[it.category] && perCat[it.category] !== 0) fail('未知分类: ' + it.fullName + ' ' + it.category);
    else perCat[it.category]++;
  });
  assert(names.size === radar.items.length, 'fullName 全部唯一');
  var seedNames = new Set((seed.items || []).map(function (x) { return String(x.repo || '').toLowerCase(); }));
  var nameLower = new Set(Array.from(names).map(function (x) { return x.toLowerCase(); }));
  var setOk = seedNames.size === nameLower.size;
  seedNames.forEach(function (r) { if (!nameLower.has(r)) setOk = false; });
  assert(setOk, 'seed repo 集合 = radar fullName 集合');
  ROOT_CATS.forEach(function (c) {
    assert(perCat[c] >= 8, '分类 ' + c + ' ≥ 8（' + perCat[c] + '）');
  });

  const orca = radar.items.filter(function (it) { return it.fullName.toLowerCase() === 'stablyai/orca'; })[0];
  assert(!!orca, 'Orca 在列');
  if (orca) {
    assert(orca.noteZh.indexOf('开源') === 0, 'Orca noteZh 以“开源”开头');
    scanForbidden('Orca noteZh', orca.noteZh);
  }

  // 本地快照必须与 pipeline/radar.json 完全一致
  assert(JSON.stringify(snapshot) === JSON.stringify(radar), '本地快照 = radar.json');
  assert(fs.statSync(SNAPSHOT).size < 100 * 1024, '本地快照 < 100KB');

  // 所有 noteZh 扫描
  let noteHits = 0;
  radar.items.forEach(function (it) {
    FORBIDDEN.forEach(function (pair) {
      if (pair[1].test(it.noteZh || '')) {
        noteHits++;
        fail('noteZh 含 ' + pair[0] + ': ' + it.fullName);
      }
    });
  });
  assert(noteHits === 0, '全部 noteZh 无禁词');

  // 页面文案扫描
  const pageText = read(PAGE_WXML);
  scanForbidden('radar.wxml', pageText);
  scanForbidden('radar.js', read(PAGE_JS));
  assert(pageText.indexOf('复制仓库地址') >= 0, '页面有“复制仓库地址”');
  assert(pageText.indexOf('浏览器打开') < 0, '页面无“浏览器打开”');
  assert(pageText.indexOf('web-view') < 0, '页面无 web-view');

  const indexText = read(INDEX_WXML);
  const start = indexText.indexOf('v1.17 开源雷达入口');
  const end = indexText.indexOf('一行筛选');
  assert(start >= 0 && end > start, '首页有开源雷达入口块');
  if (start >= 0 && end > start) {
    scanForbidden('首页入口块', indexText.slice(start, end));
  }

  // app.json：分包注册、页面不在主包、preloadRule
  const app = JSON.parse(read(APP_JSON));
  const subs = app.subpackages || app.subPackages || [];
  const radarSub = subs.filter(function (s) { return s.root === 'package-radar'; })[0];
  assert(!!radarSub, 'app.json 注册 package-radar 分包');
  assert(radarSub && radarSub.pages.indexOf('pages/radar/radar') >= 0, '分包含 pages/radar/radar');
  assert((app.pages || []).indexOf('package-radar/pages/radar/radar') < 0, '雷达页不在主包 pages');
  assert(app.preloadRule && app.preloadRule['pages/index/index'], 'app.json 有 preloadRule');
  var pre = app.preloadRule && app.preloadRule['pages/index/index'];
  assert(pre && Array.isArray(pre.packages) && pre.packages.indexOf('package-radar') >= 0, 'preloadRule 包含 package-radar');
  assert(!fs.existsSync(path.join(MP, 'data', 'radar.js')), '主包 data 不含 radar.js');

  // 纯函数 fixture
  const fixture = [
    { fullName: 'z/zeta', owner: 'z', name: 'zeta', stars: 999, category: 'agent', createdAt: '2025-01-01', pushedAt: '2025-01-01', noteZh: 'alpha 项目' },
    { fullName: 'a/alpha', owner: 'a', name: 'alpha', stars: 1000, category: 'agent', createdAt: '2025-02-01', pushedAt: '2025-02-01', noteZh: 'beta 项目' },
    { fullName: 'b/beta', owner: 'b', name: 'beta', stars: 5000, category: 'devtool', createdAt: '2025-03-01', pushedAt: '2025-03-01', noteZh: 'gamma 项目' },
    { fullName: 'c/gamma', owner: 'c', name: 'gamma', stars: 10000, category: 'inference', createdAt: '2025-04-01', pushedAt: '2025-04-01', noteZh: 'delta 项目' },
    { fullName: 'd/delta', owner: 'd', name: 'delta', stars: 25000, category: 'training', createdAt: '2025-05-01', pushedAt: '2025-05-01', noteZh: 'epsilon 项目' },
    { fullName: 'e/epsilon', owner: 'e', name: 'epsilon', stars: 50000, category: 'multimodal', createdAt: '2025-06-01', pushedAt: '2025-06-01', noteZh: 'zeta 项目' },
    { fullName: 'f/zeta2', owner: 'f', name: 'zeta2', stars: 100000, category: 'agent', createdAt: '', pushedAt: '', noteZh: 'eta 项目' },
    { fullName: 'g/eta', owner: 'g', name: 'eta', stars: 200000, category: 'agent', createdAt: '2025-08-01', pushedAt: '2025-08-01', noteZh: 'theta 项目' },
  ];

  const sortedStars = util.sortItems(fixture, 'stars');
  assert(sortedStars[0].stars === 200000 && sortedStars[7].stars === 999, 'sort stars 降序');
  const sortedCreated = util.sortItems(fixture, 'created');
  assert(sortedCreated[0].fullName === 'g/eta', 'sort created 最新在前');
  assert(sortedCreated[sortedCreated.length - 1].fullName === 'f/zeta2', 'sort created 缺失日期置末');
  const sortedPushed = util.sortItems(fixture, 'pushed');
  assert(sortedPushed[0].fullName === 'g/eta', 'sort pushed 最新在前');

  assert(util.filterItems(fixture, { category: 'agent' }).length === 4, 'filter category=agent');
  assert(util.filterItems(fixture, { minStars: 10000 }).length === 5, 'filter minStars=10000');
  assert(util.filterItems(fixture, { query: 'alpha' }).length === 2, 'filter query=alpha');
  assert(util.filterItems(fixture, { query: '不存在' }).length === 0, 'filter query 无结果');
  assert(util.filterItems(fixture, { category: 'agent', minStars: 100000 }).length === 2, 'filter 组合');

  const thresholds = util.starThresholds(fixture);
  assert(thresholds[0].value === 0 && thresholds[0].label === '不限', 'starThresholds 首项不限');
  thresholds.slice(1).forEach(function (t) {
    const n = util.filterItems(fixture, { minStars: t.value }).length;
    assert(n > 0 && n < fixture.length, 'starThresholds ' + t.value + ' 非空且非全集（' + n + '）');
  });
  const allHigh = fixture.map(function (x) { return Object.assign({}, x, { stars: 20000 }); });
  assert(util.starThresholds(allHigh).length === 1, 'starThresholds 全集时只留不限');

  if (failures) {
    console.error('\nRADAR_CHECK_FAILED ' + failures);
    process.exit(1);
  }
  console.log('\nRADAR_CHECK_OK items=' + radar.items.length + ' updated=' + radar.updated);
}

main();
