#!/usr/bin/env node
'use strict';
/*
 * v2.10 L2 运行时视觉计算样式 golden（参考 dashui v0.2.2 visual_style_golden）。
 * - 需 DevTools 已登录 + miniprogram-automator；环境失败直接非零退出（不 skip 假绿）。
 * - 固定页面状态/路由/本地种子；逐页断言 computed style、主 CTA 唯一、无横向溢出。
 * - 截图只写 /tmp/ai-ui-shots-v2.10/（不入库）；baseline 写 testing/baselines/visual_style_baseline.json。
 * 用法：node scripts/visual_style_golden.js [--write-baseline]
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const BASELINE_PATH = path.join(ROOT, 'testing/baselines/visual_style_baseline.json');
const SHOT_DIR = '/tmp/ai-ui-shots-v2.20';
const LEGACY_REMOVED_KEYS = ['index.featurepill', 'index.today', 'index.eloColor', 'index.filterBorder', 'index.headerBgImage', 'index.pageBg', 'frontier.pillOn', 'frontier.onlySubOn'];
const WRITE = process.argv.includes('--write-baseline');
const SELFTEST = process.argv.includes('--self-test');
const CLI = process.env.WECHAT_CLI || '/Applications/wechatwebdevtools.app/Contents/MacOS/cli';
let fails = [];
function ok(name, cond, detail) {
  if (cond) console.log('ok', name);
  else { fails.push(name); console.error('FAIL', name, detail || ''); }
}
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function colorToRgb(hex) {
  const h = hex.replace('#', '');
  return 'rgb(' + parseInt(h.slice(0, 2), 16) + ', ' + parseInt(h.slice(2, 4), 16) + ', ' + parseInt(h.slice(4, 6), 16) + ')';
}
const RGB = {
  bg: colorToRgb('#EEF3F5'), surface: colorToRgb('#FCFEFD'), soft: colorToRgb('#E4EEF1'), ink: colorToRgb('#17282E'),
  ink2: colorToRgb('#40555C'), muted: colorToRgb('#556B72'), line: colorToRgb('#D7E4E8'), control: colorToRgb('#6E878E'),
  blue: colorToRgb('#225E8E'), blueActive: colorToRgb('#184A70'), blueSoft: colorToRgb('#E3EEF5'), blueBorder: colorToRgb('#C3D8E7'), greenSoft: colorToRgb('#E4F2EC'), onBlue: colorToRgb('#FFFFFF'), amber: colorToRgb('#B45309'),
  linCanvas: colorToRgb('#F7F8FA'), linSurface: colorToRgb('#FFFFFF'), linSurface2: colorToRgb('#F1F3FF'), linInk: colorToRgb('#14161F'), linMuted: colorToRgb('#5E6675'), linControl: colorToRgb('#6E788A'), linHairline: colorToRgb('#E4E7EE'), linHairlineStrong: colorToRgb('#CFD4DF'), linAccent: colorToRgb('#5E6AD2'), linOnAccent: colorToRgb('#FFFFFF'), linAccentText: colorToRgb('#4B55B8'), linAccentSoft: colorToRgb('#E7E9FF'), linSurface3: colorToRgb('#EEF0F5')
};

function canWriteBaseline(fails) { return fails.length === 0; }
function isStandardEnv(env) {
  return !!env && env.windowWidth === 390 && env.pixelRatio === 3 && env.platform === 'devtools' && env.SDKVersion === '3.17.0' && env.model === 'iPhone 12/13 (Pro)';
}
if (SELFTEST) {
  let okc = 0;
  if (!canWriteBaseline(['x']) && canWriteBaseline([])) okc++;
  if (isStandardEnv({ windowWidth: 390, pixelRatio: 3, platform: 'devtools', SDKVersion: '3.17.0', model: 'iPhone 12/13 (Pro)' }) && !isStandardEnv({ windowWidth: 390, pixelRatio: 3, platform: 'devtools', SDKVersion: '3.10.0', model: 'iPhone 12/13 (Pro)' }) && !isStandardEnv({ windowWidth: 390, pixelRatio: 3, platform: 'devtools', SDKVersion: '3.17.0', model: 'iPhone X' })) okc++;
  if (okc === 2) { console.log('VISUAL_GOLDEN_SELFTEST_OK'); process.exit(0); }
  console.error('VISUAL_GOLDEN_SELFTEST_FAILED'); process.exit(1);
}
(async function () {
  if (!fs.existsSync(CLI)) { console.error('VISUAL_GOLDEN_FAIL: cli not found'); process.exit(1); }
  const login = spawnSync(CLI, ['islogin'], { encoding: 'utf8', timeout: 45000 });
  const loginOut = String(login.stdout || '') + String(login.stderr || '');
  if (!/"login"\s*:\s*true/.test(loginOut)) { console.error('VISUAL_GOLDEN_FAIL: devtools not logged in'); process.exit(1); }
  let automator;
  try { automator = require(path.join(ROOT, 'scripts/node_modules/miniprogram-automator')); }
  catch (e) { console.error('VISUAL_GOLDEN_FAIL: cannot load miniprogram-automator: ' + e.message); process.exit(1); }
  const observed = {};
  let mp = null;
  let totalTimer = null;
  function finish(code) {
    if (totalTimer) clearTimeout(totalTimer);
    if (mp) { try { mp.close(); } catch (e) {} }
    process.exit(code);
  }
  totalTimer = setTimeout(function () { console.error('VISUAL_GOLDEN_FAIL: total watchdog'); finish(1); }, 240000);
  function record(key, val) { observed[key] = val; return val; }
  async function q(selector, props) {
    const res = await mp.evaluate((sel, ps) => new Promise(function (resolve) {
      const query = wx.createSelectorQuery();
      query.selectAll(sel).fields({ computedStyle: ps, rect: true, size: true }, function (data) { resolve(data || []); }).exec();
    }), selector, props);
    return Array.isArray(res) ? res : (res ? [res] : []);
  }
  async function rectsOf(selector) {
    const res = await mp.evaluate((sel) => new Promise(function (resolve) {
      const query = wx.createSelectorQuery();
      query.selectAll(sel).fields({ rect: true, size: true }, function (data) { resolve(data || []); }).exec();
    }), selector);
    return Array.isArray(res) ? res : (res ? [res] : []);
  }
  async function styleOf(selector, props) {
    const arr = await q(selector, props);
    ok('selector exists ' + selector, arr.length > 0);
    if (!arr.length) return null;
    const out = {};
    props.forEach(function (p) { out[p] = arr[0][p]; });
    return out;
  }
  async function shot(name) {
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    let lastErr = null;
    for (let i = 0; i < 2; i++) {
      try { await mp.screenshot({ path: path.join(SHOT_DIR, name + '.png') }); return; }
      catch (e) { lastErr = e; await sleep(300); }
    }
    ok('screenshot ' + name, false, lastErr && lastErr.message);
  }
  async function solidBlueCount(selectors) {
    let n = 0;
    for (const sel of selectors) {
      const arr = await q(sel, ['background-color']);
      arr.forEach(function (e) { if (e['background-color'] === RGB.blue || e['background-color'] === RGB.blueActive || e['background-color'] === RGB.linAccent || e['background-color'] === RGB.linAccentText) n++; });
    }
    return n;
  }
  async function overflowCheck(label, sys) {
    let sw = 0;
    try {
      sw = await mp.evaluate(() => new Promise(function (resolve) {
        const q = wx.createSelectorQuery();
        q.selectViewport().fields({ rect: true, size: true, scrollOffset: true }, function (d) { resolve(d || {}); }).exec();
      }));
    } catch (e) { sw = {}; }
    const pageRect = await q('.page', ['width']);
    let maxRight = 0, maxWidth = 0;
    for (const e of pageRect) {
      if (typeof e.right === 'number') maxRight = Math.max(maxRight, e.right);
      if (typeof e.width === 'number') maxWidth = Math.max(maxWidth, e.width);
    }
    const scrollW = Number(sw && sw.scrollWidth) || 0;
    ok(label + ': no horizontal overflow', (scrollW === 0 || scrollW <= sys.windowWidth + 2) && maxRight <= sys.windowWidth + 2, 'scrollW=' + scrollW + ' pageRight=' + maxRight + ' window=' + sys.windowWidth);
    record(label + '.overflow', { scrollWidth: scrollW, pageRight: Math.round(maxRight), windowWidth: sys.windowWidth });
  }
  function near(actual, expected) { return String(actual || '').replace(/\s+/g, ' ').trim() === String(expected || '').replace(/\s+/g, ' ').trim(); }
  function borderColor(s) { return s ? s['border-top-color'] : ''; }

  try {
    const wsEndpoint = process.env.WECHAT_AUTOMATOR_WS || '';
    mp = wsEndpoint ? await automator.connect({ wsEndpoint: wsEndpoint }) : await automator.launch({ cliPath: CLI, projectPath: ROOT, trustProject: true, timeout: 60000 });
    const sys = await mp.systemInfo();
    record('env', { windowWidth: sys.windowWidth, pixelRatio: sys.pixelRatio, SDKVersion: sys.SDKVersion, model: sys.model, platform: sys.platform });
    ok('env windowWidth sane', sys.windowWidth >= 320 && sys.windowWidth <= 430, JSON.stringify(sys));

    // 1. index（v2.19 Linear Light 浅色精选首屏 + 二级完整榜单）
    let page = await mp.reLaunch('/pages/index/index'); await page.waitFor(900);
    await shot('01-index');
    let pg = await styleOf('.page', ['background-color', 'color']);
    ok('index page bg Linear canvas', pg && pg['background-color'] === RGB.linCanvas && pg.color === RGB.linInk, JSON.stringify(pg));
    record('index.pageBg', pg && pg['background-color']);
    let hd = await styleOf('.q-header', ['background-image']);
    ok('index header flat no gradient', hd && (hd['background-image'] || 'none') === 'none', JSON.stringify(hd));
    let pMain = await styleOf('.p-main', ['background-color', 'background-image', 'border-top-color', 'border-radius', 'box-shadow']);
    ok('index curated main surface-2 flat', pMain && pMain['background-color'] === RGB.linSurface2 && (pMain['background-image'] || 'none') === 'none' && pMain['border-top-color'] === RGB.linHairlineStrong && (pMain['box-shadow'] || 'none') === 'none' && parseFloat(pMain['border-radius']) >= 12, JSON.stringify(pMain));
    record('index.pMain', pMain);
    let pName = await styleOf('.p-name', ['color']);
    ok('index curated name ink', pName && pName.color === RGB.linInk, JSON.stringify(pName));
    let pCta = await styleOf('.p-cta', ['background-color', 'color', 'min-height']);
    ok('index curated CTA accent solid 44', pCta && pCta['background-color'] === RGB.linAccent && pCta.color === RGB.linOnAccent && parseFloat(pCta['min-height']) >= 44, JSON.stringify(pCta));
    let linSearch = await styleOf('.lin-search', ['width', 'height']);
    ok('index search icon 44x44', linSearch && parseFloat(linSearch.width) >= 44 && parseFloat(linSearch.height) >= 44, JSON.stringify(linSearch));
    let entry = await styleOf('.curated-entry', ['min-height']);
    ok('index curated entry 44 hit', entry && parseFloat(entry['min-height']) >= 44, JSON.stringify(entry));
    let pRow = await rectsOf('.p-alt .p-row');
    ok('index curated 2 secondary picks within 390', pRow.length === 2 && pRow[0].top < sys.windowHeight && pRow[1].bottom <= sys.windowHeight, JSON.stringify({ n: pRow.length, b1: pRow[1] && pRow[1].bottom, vh: sys.windowHeight }));
    await overflowCheck('index-curated', sys);
    const sbIndex = await solidBlueCount(['.p-cta']);
    ok('index primary solid accent CTA count <= 1', sbIndex <= 1, String(sbIndex));
    record('index.solidBlueCount', sbIndex);
    await page.callMethod('openFullRanking'); await page.waitFor(600);
    let fc = await styleOf('.filtercap', ['border-top-color', 'height', 'width']);
    ok('index full filter border control + 44x44', fc && fc['border-top-color'] === RGB.linControl && parseFloat(fc.height) >= 44 && parseFloat(fc.width) >= 44, JSON.stringify(fc));
    let moreBtn = await styleOf('.morebtn', ['height', 'width']);
    ok('index full morebtn 44x44', moreBtn && parseFloat(moreBtn.height) >= 44 && parseFloat(moreBtn.width) >= 44, JSON.stringify(moreBtn));
    let rowRect = await rectsOf('.listcard .row');
    let pdIndex = await page.data();
    ok('index full rankList/displayModels consistency #01–N', Array.isArray(pdIndex.rankList) && pdIndex.rankList.length === pdIndex.displayModels.length && rowRect.length === pdIndex.displayModels.length, JSON.stringify({ rank: (pdIndex.rankList || []).length, display: pdIndex.displayModels.length, rows: rowRect.length }));
    const vhIndex = Math.min(760, Number(sys.windowHeight) || 760);
    if (sys.windowWidth <= 340) {
      ok('index 320 full first row visible', rowRect.length >= 1 && rowRect[0].top < sys.windowHeight && rowRect[0].bottom <= sys.windowHeight, JSON.stringify({ count: rowRect.length, top0: rowRect[0] && rowRect[0].top, bottom0: rowRect[0] && rowRect[0].bottom, vh: sys.windowHeight }));
    } else {
      ok('index first 3 full rows visible in 390 viewport', rowRect.length >= 3 && rowRect[0].top < vhIndex && rowRect[2].bottom <= vhIndex, JSON.stringify({ count: rowRect.length, top0: rowRect[0] && rowRect[0].top, bottom2: rowRect[2] && rowRect[2].bottom, vh: vhIndex }));
    }
    await overflowCheck('index-full', sys);

    // 2. frontier
    page = await mp.switchTab('/pages/frontier/frontier'); await page.waitFor(900);
    await shot('02-frontier');
    pg = await styleOf('.page', ['background-color', 'color']); ok('frontier page bg Linear Light', pg && pg['background-color'] === RGB.linCanvas && pg.color === RGB.linInk, JSON.stringify(pg)); record('frontier.pageBg', pg && pg['background-color']);
    hd = await styleOf('.q-header', ['background-image']); ok('frontier header flat no gradient', hd && (hd['background-image'] || 'none') === 'none', JSON.stringify(hd)); record('frontier.headerBgImage', hd && hd['background-image']);
    let lead = await styleOf('.lead-card', ['background-color', 'border-top-color', 'border-radius', 'box-shadow']);
    ok('frontier lead card soft lavender + hairline + no shadow', lead && lead['background-color'] === RGB.linSurface2 && lead['border-top-color'] === RGB.linHairlineStrong && (lead['box-shadow'] || 'none') === 'none' && parseFloat(lead['border-radius']) >= 14, JSON.stringify(lead)); record('frontier.leadCard', lead);
    let qp = await styleOf('.filterbtn', ['background-color', 'color', 'border-top-color', 'height']);
    ok('frontier filter button 28 + control', qp && parseFloat(qp.height) >= 28 && qp['border-top-color'] === RGB.linControl, JSON.stringify(qp)); record('frontier.filterBtn', qp);
    try { await page.callMethod('openFilter'); await sleep(300); } catch (e) {}
    let os = await styleOf('.sheet-item.sheet-on', ['background-color', 'color', 'border-top-color', 'min-height']);
    ok('frontier sheet selected soft lavender + 44', os && os['background-color'] === RGB.linAccentSoft && os.color === RGB.linAccentText && os['border-top-color'] === RGB.linAccentText && parseFloat(os['min-height']) >= 44, JSON.stringify(os)); record('frontier.sheetOn', os);
    try { await page.callMethod('closeFilter'); await sleep(200); } catch (e) {}
    ok('frontier solid-accent CTA count <= 1', (await solidBlueCount(['.filterbtn.on', '.reminder-btn'])) <= 1);
    await overflowCheck('frontier', sys);

    // 3. recommend
    page = await mp.switchTab('/pages/recommend/recommend'); await page.waitFor(900);
    await shot('03-recommend-default');
    let rtitle = await styleOf('.sd-page-title', ['color', 'font-size']);
    ok('recommend page title ink', rtitle && rtitle.color === RGB.ink, JSON.stringify(rtitle));
    let be = await styleOf('.budget-entry', ['background-color', 'color', 'border-top-color']);
    ok('recommend budget tonal (not solid blue)', be && be['background-color'] === RGB.blueSoft && be.color === RGB.blue && be['border-top-color'] === RGB.blue, JSON.stringify(be)); record('recommend.budgetEntry', be);
    let sl = await styleOf('.select-link', ['background-color', 'color', 'border-top-color']);
    ok('recommend select-link soft blue tonal', sl && sl['background-color'] === RGB.blueSoft && sl.color === RGB.blue && sl['border-top-color'] === RGB.blue, JSON.stringify(sl)); record('recommend.selectLink', sl);
    ok('recommend default solid-blue CTA count <= 1', (await solidBlueCount(['.budget-entry', '.select-link', '.count-btn'])) <= 1);
    let sc = await styleOf('.scene-card', ['background-color', 'border-top-color']);
    ok('recommend scene card border', sc && sc['border-top-color'] === RGB.line, JSON.stringify(sc)); record('recommend.sceneCard', sc);
    await page.callMethod('onSceneTap', { currentTarget: { dataset: { id: 'chat' } } }); await sleep(700);
    await shot('03-recommend-result');
    ok('recommend after scene has results', !!(await styleOf('.compare-action', ['background-color'])));
    let ca = await styleOf('.count-active', ['background-color', 'color', 'border-top-color']);
    ok('recommend count active soft blue', ca && ca['background-color'] === RGB.blueSoft && ca.color === RGB.blue && ca['border-top-color'] === RGB.blue, JSON.stringify(ca)); record('recommend.countActive', ca);
    let cmp = await styleOf('.compare-action', ['background-color', 'color']);
    ok('recommend compare-action primary blue', cmp && cmp['background-color'] === RGB.blue && cmp.color === RGB.onBlue, JSON.stringify(cmp)); record('recommend.compareAction', cmp);
    let mc = await styleOf('.model-card', ['border-top-color']);
    ok('recommend model card border', mc && mc['border-top-color'] === RGB.line, JSON.stringify(mc)); record('recommend.modelCard', mc);
    ok('recommend result solid-blue CTA count == 1', (await solidBlueCount(['.compare-action', '.budget-entry', '.count-active', '.select-link'])) === 1);
    await overflowCheck('recommend', sys);

    // 4. mine (deterministic seeded prefs via applySubPrefs; no cloud write)
    page = await mp.switchTab('/pages/mine/mine'); await page.waitFor(900);
    try {
      await page.callMethod('applySubPrefs', {
        topics: ['frontier_generalist'], channels: ['wechat'], wechatQuota: 1, wechatState: 'granted',
        subscribed: true, active: true, email: '', emailVerified: false, emailPending: false, preferredChannel: 'wechat'
      }, { wechatTemplateId: 'tmpl_visual', emailConfigured: true }, { savedAt: '已同步', status: '已订阅' });
      await sleep(500);
    } catch (e) { console.error('WARN mine seed failed: ' + e.message); }
    await shot('04-mine');
    let sub = await styleOf('.sub-section', ['background-color', 'border-top-color']); ok('mine sub card border', sub && sub['border-top-color'] === RGB.line, JSON.stringify(sub)); record('mine.subSection', sub);
    let tag = await styleOf('.sub-tag.on', ['background-color', 'color', 'border-top-color']); ok('mine active tag soft blue', tag && tag['background-color'] === RGB.blueSoft && tag.color === RGB.blue, JSON.stringify(tag)); record('mine.tagOn', tag);
    let sb = await styleOf('.sub-btn.on', ['background-color', 'color', 'border-top-color']); ok('mine readonly wechat button soft blue + boundary', sb && sb['background-color'] === RGB.blueSoft && sb.color === RGB.blue && sb['border-top-color'] === RGB.blue, JSON.stringify(sb)); record('mine.subBtnOn', sb);
    let sw = await styleOf('.sub-switch.on', ['background-color']); ok('mine switch on blue', sw && sw['background-color'] === RGB.blue, JSON.stringify(sw)); record('mine.switchOn', sw);
    ok('mine solid-blue CTA count <= 1 (saved soft)', (await solidBlueCount(['.sub-save', '.sub-btn.on'])) <= 1);
    await overflowCheck('mine', sys);

    // 5. detail (real model from local seed)
    page = await mp.reLaunch('/pages/detail/detail?name=' + encodeURIComponent('Gemini 4 Carbon (High)')); await page.waitFor(900);
    await shot('05-detail');
    let dh = await styleOf('.hero', ['background-color', 'color', 'border-top-color', 'border-radius']);
    ok('detail hero blue-active card', dh && dh['background-color'] === RGB.blueActive && dh.color === RGB.onBlue && dh['border-top-color'] === RGB.blueBorder && parseFloat(dh['border-radius']) >= 16, JSON.stringify(dh));
    let dht = await styleOf('.hero-title', ['color']);
    ok('detail hero title on-blue', dht && dht.color === RGB.onBlue, JSON.stringify(dht));
    let dhk = await styleOf('.hero-kicker', ['color']);
    ok('detail hero kicker blue-soft', dhk && dhk.color === RGB.blueSoft, JSON.stringify(dhk));
    record('detail.hero', dh);
    let card = await styleOf('.card', ['background-color', 'border-top-color']); ok('detail card border', card && card['border-top-color'] === RGB.line, JSON.stringify(card)); record('detail.card', card);
    let met = await styleOf('.metric', ['background-color', 'border-top-color']); ok('detail metric panel', met && met['background-color'] === colorToRgb('#F4F8F9') && met['border-top-color'] === RGB.line, JSON.stringify(met)); record('detail.metric', met);
    let ap = await styleOf('.action-primary', ['background-color', 'color']); ok('detail primary blue', ap && ap['background-color'] === RGB.blue && ap.color === RGB.onBlue, JSON.stringify(ap)); record('detail.actionPrimary', ap);
    let af = await styleOf('.action-fav', ['border-top-color']); ok('detail secondary action border control', af && af['border-top-color'] === RGB.control, JSON.stringify(af)); record('detail.actionFav', af);
    ok('detail solid-blue CTA count == 1', (await solidBlueCount(['.action-primary', '.action-fav', '.action-compare'])) === 1);
    await overflowCheck('detail', sys);

    // 6. shared landing / family / board / event / search / weekly
    const sharedPages = [
      ['06-landing', '/pages/model-gpt-6-3-astra/model-gpt-6-3-astra', '.hero-title', '.card', '.page'],
      ['07-family', '/pages/family-gemini-4/family-gemini-4', '.hero-title', '.card', '.page'],
      ['08-board', '/pages/board-coding/board-coding', '.hero-title', '.scene-body', null],
      ['09-event', '/package-frontier/pages/event/event?id=evt_auto_claudeopus56sonnet56', '.art-title', '.article', null],
      ['10-search', '/package-frontier/pages/search/search', '.search-box', '.search-box', null],
      ['11-weekly', '/package-frontier/pages/weekly/weekly', '.title', '.section', null],
      ['12-compare', '/pages/compare/compare', '.card-title', null, null],
      ['13-calculator', '/pages/calculator/calculator', '.page-title', null, null],
      ['14-budget', '/pages/budget/budget', '.hero-title', null, null],
      ['15-radar', '/package-radar/pages/radar/radar', '.hero-title', null, null],
      ['16-about', '/package-about/pages/about/about', '.hero-name', null, null],
      ['17-methodology', '/pages/methodology/methodology', '.masthead-title', null, null],
      ['18-privacy', '/package-about/pages/privacy/privacy', '.page-title', null, null]
    ];
    for (const [name, route, titleSel, cardSel, pageSel] of sharedPages) {
      page = await mp.reLaunch(route); await page.waitFor(800);
      await shot(name);
      const t = await styleOf(titleSel, ['color']);
      ok(name + ' title ink', t && t.color === RGB.ink, JSON.stringify(t));
      if (cardSel) {
        const c = await styleOf(cardSel, ['background-color', 'border-top-color']);
        if (c) ok(name + ' card border', c['border-top-color'] === RGB.line || c['border-top-color'] === RGB.control, JSON.stringify(c));
      }
      if (pageSel) {
        const pbg = await styleOf(pageSel, ['background-color']);
        if (pbg) ok(name + ' page bg', pbg['background-color'] === RGB.bg, JSON.stringify(pbg));
      }
      const pd = await page.data();
      ok(name + ' no replacement char in data', JSON.stringify(pd).indexOf('\ufffd') < 0);
      await overflowCheck(name, sys);
      record(name + '.titleColor', t && t.color);
    }

    // v2.16 landing CTA（首屏主 CTA 唯一）
    for (const [lname, lroute, wantPrimary] of [['landing-cta-model', '/pages/model-gpt-6-3-astra/model-gpt-6-3-astra', true], ['landing-cta-family', '/pages/family-gemini-4/family-gemini-4', true]]) {
      page = await mp.reLaunch(lroute); await page.waitFor(800);
      const cta = await styleOf('.hero-cta-primary .hero-cta-inner', ['background-color', 'color', 'height']);
      ok(lname + ' hero primary solid blue', cta && cta['background-color'] === RGB.blue && cta.color === RGB.onBlue && parseFloat(cta.height) >= 40, JSON.stringify(cta));
      const sbCount = await solidBlueCount(['.hero-cta-primary .hero-cta-inner', '.cta', '.cta-sec']);
      ok(lname + ' solid-blue CTA count == 1', sbCount === 1, String(sbCount));
      await overflowCheck(lname, sys);
    }

    // baseline compare/write（仅零失败 + 固定 390 环境才写；保留旧 key）
    if (WRITE) {
      let oldBase = null;
      try { oldBase = JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8')); } catch (e) {}
      const oldKeys = Object.keys((oldBase && oldBase.checks) || {});
      const missingOld = oldKeys.filter(function (k) { return !(k in observed) && LEGACY_REMOVED_KEYS.indexOf(k) < 0; });
      ok('baseline write preconditions', canWriteBaseline(fails) && isStandardEnv(observed.env) && missingOld.length === 0, JSON.stringify({ fails: fails.length, env: observed.env, missingOld: missingOld }));
      if (canWriteBaseline(fails) && isStandardEnv(observed.env) && missingOld.length === 0) {
        fs.mkdirSync(path.dirname(BASELINE_PATH), { recursive: true });
        fs.writeFileSync(BASELINE_PATH, JSON.stringify({ meta: { version: '2.20.0', writtenAt: new Date().toISOString(), note: 'runtime computed style golden (automator); screenshots /tmp/ai-ui-shots-v2.20 (not committed)', env: observed.env }, checks: observed }, null, 2) + '\n');
        console.log('BASELINE_WRITTEN ' + path.relative(ROOT, BASELINE_PATH));
      }
    } else {
      let base = null;
      try { base = JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8')); } catch (e) {}
      ok('baseline exists', !!base);
      if (base) {
        ok('baseline env matches', JSON.stringify(base.meta && base.meta.env) === JSON.stringify(observed.env), JSON.stringify({ base: base.meta && base.meta.env, current: observed.env }));
        const keys = Object.keys(base.checks || {});
        keys.forEach(function (k) {
          if (k === 'env') return;
          ok('baseline ' + k, JSON.stringify(observed[k]) === JSON.stringify(base.checks[k]), JSON.stringify({ base: base.checks[k], current: observed[k] }));
        });
      }
    }
    if (fails.length) { console.error('\nVISUAL_STYLE_GOLDEN_FAILED', fails.length, fails.slice(0, 12)); console.log('RESULT_STATUS=fail'); finish(1); }
    console.log('\nVISUAL_STYLE_GOLDEN_OK');
    console.log('RESULT_STATUS=pass');
    finish(0);
  } catch (e) {
    console.error('VISUAL_STYLE_GOLDEN_ERROR', e && (e.stack || e.message || e));
    console.log('RESULT_STATUS=fail');
    if (mp) { try { mp.close(); } catch (e2) {} }
    finish(1);
  }
})();
