#!/usr/bin/env node
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const wxmlPath = path.join(ROOT, 'miniprogram/pages/frontier/frontier.wxml');
const wxssPath = path.join(ROOT, 'miniprogram/pages/frontier/frontier.wxss');
const jsPath = path.join(ROOT, 'miniprogram/pages/frontier/frontier.js');
const wxml = fs.readFileSync(wxmlPath, 'utf8');
const wxss = fs.readFileSync(wxssPath, 'utf8');
const js = fs.readFileSync(jsPath, 'utf8');
let fail = 0;
function ok(n, c, d) { if (c) console.log('ok  ', n); else { fail++; console.error('FAIL', n, d || ''); } }

// WXML required hooks (preserve existing behavior/gates)
['lead-card', 'leadEvent', 'restEvents', 'onGrantWechat', 'openSearch', 'openWeekly', 'openEvent', 'openProduct', 'openLibrary', '完整产品库', '投资人仅展示市场信号'].forEach((s) => {
  ok('wxml has ' + s, wxml.indexOf(s) >= 0);
});
ok('frontier statsline in header subrow + content removed', (function(){ var a=wxml.indexOf('class="q-subrow"'), b=wxml.indexOf('class="q-content"'); var sub=wxml.slice(a,b), content=wxml.slice(b); return a>=0 && b>a && sub.indexOf('wx:if="{{segment !== \'radar\'}}" class="q-statsline"')>=0 && sub.indexOf('来源 {{sourceLabel}} · 本期 {{eventCount}} 条 · {{productCount}} 个产品')>=0 && sub.indexOf('wx:else class="q-statsline">线索 {{leadCount}} 条 · 未官方核实')>=0 && content.indexOf('q-statsline')<0; })());
ok('wxml no 自动监测', wxml.indexOf('自动监测') < 0);
ok('wxml no old masthead gradient legacy', wxml.indexOf('FRONTIER RADAR') < 0);

// Every class used in WXML has a CSS rule (allow dynamic/global classes)
const classNames = new Set();
wxml.replace(/class="([^"]+)"/g, (_, v) => { v.split('{{')[0].split(/\s+/).forEach((c) => { if (c) classNames.add(c); }); });
const missing = [...classNames].filter((c) => wxss.indexOf('.' + c) < 0);
ok('all static wxml classes styled', missing.length === 0, missing.join(','));
ok('wxss uses Quiet Premium tokens', wxss.indexOf('var(--q-bg') >= 0 && wxss.indexOf('var(--q-blue') >= 0 && wxss.indexOf('var(--q-grad-hero)') >= 0 && wxss.indexOf('#1D4ED8') < 0 && wxss.indexOf('#F7F7F5') < 0);
ok('wxss no dark masthead', !/#0F172A|#0B1220|#F3F6FB/.test(wxss));
ok('wxss has quiet card/lead hierarchy', wxss.indexOf('.card') >= 0 && wxss.indexOf('.lead-card') >= 0 && wxss.indexOf('.lead-title') >= 0);
ok('wxss has hero and card hierarchy', wxss.indexOf('.lead-card') >= 0 && wxss.indexOf('.lead-title') >= 0 && wxss.indexOf('.card') >= 0);
ok('wxss filterbtn + sheet 44 controls (no old lens/pills)', /\.filterbtn\{[^}]*height:28px[^}]*border:1px solid var\(--q-control\)/.test(wxss) && /\.filterbtn::after\{content:"";position:absolute;left:0;right:0;top:-9px;bottom:-9px;\}/.test(wxss) && /\.filterbtn\.on\{[^}]*background:var\(--q-blue-soft\)/.test(wxss) && /\.sheet-item\{[^}]*min-height:44px/.test(wxss) && /\.sheet-toggle\{[^}]*min-height:44px/.test(wxss) && /\.sheet-done\{[^}]*min-height:44px/.test(wxss) && /\.sheet-reset\{[^}]*min-height:44px/.test(wxss) && /\.sheet\{[^}]*max-height:82vh/.test(wxss) && !/\.lens\{/.test(wxss) && !/\.pillrow\{/.test(wxss) && !/\.q-pill\{/.test(wxss) && !/\.q-onlysub\{/.test(wxss));
ok('wxss control density rows 36 + seg hit 44', /\.segrow\{min-height:36px;margin:4px 16px 8px;/.test(wxss) && /\.seg\{height:32px;padding:2px;border-radius:10px;/.test(wxss) && /\.seg-item\{height:28px;/.test(wxss) && /\.seg-item::after\{left:0;right:0;top:-9px;bottom:-9px;\}/.test(wxss));
ok('frontier q-subrow stats flex layout', /\.q-sub-left\{[^}]*flex-shrink:0;white-space:nowrap/.test(wxss) && /\.q-statsline\{[^}]*flex:1 1 auto;min-width:0;margin:0;text-align:right/.test(wxss) && /\.q-statsline\{[^}]*overflow:hidden;text-overflow:ellipsis/.test(wxss));
ok('wxss 320 compact seg + filter ellipsis', /@media \(max-width: 340px\)\{\s*\.segrow\{flex-direction:row;flex-wrap:nowrap;gap:4px;align-items:center;min-height:36px;margin:4px 12px 8px;\}/.test(wxss) && /\.filterbtn-label\{[^}]*overflow:hidden;text-overflow:ellipsis;white-space:nowrap;\}/.test(wxss));
ok('wxml top switch simplified + feed reminder at end', (function(){ var a=wxml.indexOf('class="segrow"'), b=wxml.indexOf('class="q-foot"'); var mid=wxml.slice(a,b); return a>=0 && mid.indexOf('class="filterbtn')>=0 && mid.indexOf('class="lenses"')<0 && mid.indexOf('class="pillrow"')<0 && mid.indexOf('class="q-subtip"')<0 && mid.indexOf('class="reminder-bar feed-end')>=0 && mid.indexOf('q-empty-title')>=0 && mid.indexOf('reminder-bar feed-end')>mid.indexOf('q-empty-title') && mid.indexOf('reminder-bar feed-end')>mid.indexOf('news-list'); })());
ok('wxml filter sheet fields', /wx:if="\{\{showFilter\}\}" class="sheet-mask"/.test(wxml) && wxml.indexOf('视角（不同视角内容不同）')>=0 && wxml.indexOf('关注者：面向关注 AI 动态的读者（不是全部内容）')>=0 && wxml.indexOf('item.lens === view')>=0 && wxml.indexOf('只看我订阅的视角')>=0 && wxml.indexOf('还没有订阅视角，去「我的」设置')>=0 && wxml.indexOf('重置筛选')>=0 && /bindtap="openFilter"/.test(wxml) && /bindtap="closeFilter"/.test(wxml) && /bindtap="goMine"/.test(wxml) && /bindtap="resetFilters"/.test(wxml) && /catchtap="noop"/.test(wxml));
ok('wxss Linear Light page remap + flat no shadow', /\.page\s*\{[^}]*--q-bg:\s*var\(--q-lin-canvas\)/.test(wxss) && /--q-grad-hero:\s*var\(--q-lin-canvas\)/.test(wxss) && /--q-card-shadow:\s*none/.test(wxss) && /--q-cta-shadow:\s*none/.test(wxss) && /\.lead-card\s*\{[^}]*background:\s*var\(--q-lin-surface-2\)/.test(wxss) && /\.reminder-btn\s*\{[^}]*background:\s*var\(--q-lin-accent\)/.test(wxss));
ok('js tabbar home accent + restore', js.indexOf("selectedColor: '#4B55B8'") >= 0 && js.indexOf("backgroundColor: '#FFFFFF'") >= 0 && js.indexOf("-lav.png") >= 0 && /onShow:\s*function\s*\(\)\s*\{\s*applyTabTheme\(true\)/.test(js) && /onHide:\s*function\s*\(\)\s*\{\s*restoreTabTheme\(\)/.test(js) && /onUnload:\s*function\s*\(\)\s*\{\s*restoreTabTheme\(\)/.test(js));
ok('wxss no serif legacy', !/Songti SC|STSong/.test(wxss));
ok('wxss braces balanced', (wxss.match(/\{/g) || []).length === (wxss.match(/\}/g) || []).length);
const cssBody = wxss.replace(/\/\*[\s\S]*?\*\//g, '');
const badDecls = [];
(cssBody.match(/\{[^{}]*\}/g) || []).forEach((block) => {
  block.slice(1, -1).split(';').forEach((decl) => {
    const d = decl.trim();
    if (d && d.indexOf(':') < 0) badDecls.push(d);
  });
});
ok('wxss declarations well-formed', badDecls.length === 0, badDecls.join(' | '));
ok('js has lead/rest state', js.indexOf('leadEvent') >= 0 && js.indexOf('restEvents') >= 0);
ok('js has slice for rest events', js.indexOf('events.slice(1)') >= 0);

// v2.26 lead detail page + card wiring
const leadWxml = fs.readFileSync(path.join(ROOT, 'miniprogram/package-frontier/pages/lead/lead.wxml'), 'utf8');
const leadWxss = fs.readFileSync(path.join(ROOT, 'miniprogram/package-frontier/pages/lead/lead.wxss'), 'utf8');
const leadJs = fs.readFileSync(path.join(ROOT, 'miniprogram/package-frontier/pages/lead/lead.js'), 'utf8');
const leadView = fs.readFileSync(path.join(ROOT, 'miniprogram/package-frontier/pages/lead/lead-view.js'), 'utf8');
const leadJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'miniprogram/package-frontier/pages/lead/lead.json'), 'utf8'));
const appCfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'miniprogram/app.json'), 'utf8'));
const pf = (appCfg.subpackages || []).filter(function (x) { return x.root === 'package-frontier'; })[0] || { pages: [] };
ok('lead detail route registered', pf.pages.indexOf('pages/lead/lead') >= 0 && leadJson.navigationBarTitleText === '线索详情');
ok('frontier lead grouped brief', /wx:for="\{\{leadGroups\}\}"/.test(wxml) && /wx:for-item="g"/.test(wxml) && /wx:for-item="item"/.test(wxml) && wxml.indexOf('item.catLabel') >= 0 && wxml.indexOf('item.stageLabel') >= 0 && wxml.indexOf('item.confLabel') >= 0 && wxml.indexOf('item.care') >= 0 && wxml.indexOf('为什么留意：') >= 0 && wxml.indexOf('{{item.score}}') < 0 && /lead-group/.test(wxml) && /\.lead-cat-model\{/.test(wxss) && /\.lead-cat-industry\{/.test(wxss) && /\.lead-care\{/.test(wxss));
ok('frontier lead signal line + layout', wxml.indexOf('class="lead-signal"') >= 0 && wxml.indexOf('item.signalName') >= 0 && wxml.indexOf('item.signalVal') >= 0 && wxml.indexOf('item.orgInTitle') >= 0 && /\.lead-signal\{[^}]*display:flex/.test(wxss) && /\.lead-signal-k\{[^}]*text-overflow:ellipsis/.test(wxss) && /\.lead-signal-v\{[^}]*flex-shrink:0/.test(wxss));
ok('frontier lead card opens detail with concise fields', /data-key="\{\{item\.key\}\}"/.test(wxml) && /bindtap="openLead"/.test(wxml) && /class="lead-q">\{\{item\.title\}\}/.test(wxml) && /\{\{item\.org\}\}/.test(wxml) && /class="lead-arrow"/.test(wxml) && /aria-label="查看线索详情：\{\{item\.title\}\}"/.test(wxml) && /openLead:function/.test(js) && js.indexOf('/package-frontier/pages/lead/lead?key=') >= 0);
ok('lead detail honest fields/copy (no fabricated data)', leadWxml.indexOf('信号关键词') >= 0 && leadWxml.indexOf('未官方核实') >= 0 && leadWxml.indexOf('官方匹配') >= 0 && leadWxml.indexOf('平台候选') >= 0 && leadWxml.indexOf('官方候选：等待回源确认的官方来源条目。') >= 0 && leadWxml.indexOf('平台候选：本页已收录的前沿条目。') >= 0 && leadWxml.indexOf('原始线索') < 0 && leadWxml.indexOf('信号拆解') >= 0 && leadWxml.indexOf('lead.signalList') >= 0 && leadWxml.indexOf('wx:key="id"') >= 0 && leadWxml.indexOf('仅展示信号关键词、来源、信号指标、信号分与基于公开信号的推测说明；不展示媒体正文、不采集用户搜索词、不触发订阅提醒。') >= 0 && leadWxml.indexOf('lead.conclusion') >= 0 && leadWxml.indexOf('lead.unconfirmed') >= 0 && leadWxml.indexOf('lead.confirmSignals') >= 0 && leadWxml.indexOf('lead.lensList') >= 0 && leadWxml.indexOf('lead.nextStep') >= 0 && leadWxml.indexOf('信号分（辅助）') >= 0 && /bindtap="copyQuery"/.test(leadWxml) && /bindtap="goBack"/.test(leadWxml) && !/rawValue|sourceUrl|https?:\/\//i.test(leadWxml + leadJs + leadView) && (leadWxml + leadJs + leadView).replace(/不展示媒体正文/g, '').indexOf('媒体正文') < 0 && leadWxml.indexOf('原始线索') < 0 && (leadWxml + leadJs + leadView).replace(/不展示媒体正文/g, '').indexOf('原始线索') < 0);
ok('lead detail states + handlers', /wx:if="\{\{unavailable\}\}"/.test(leadWxml) && leadWxml.indexOf('线索数据暂未加载，请返回前沿重试') >= 0 && /wx:elif="\{\{notFound\}\}"/.test(leadWxml) && /wx:elif="\{\{lead\}\}"/.test(leadWxml) && /onLoad:\s*function/.test(leadJs) && /onShow:\s*function/.test(leadJs) && /onCloudDataReady:\s*function/.test(leadJs) && leadJs.indexOf('source.getLeadCandidates') >= 0 && leadJs.indexOf('decodeURIComponent') >= 0);
ok('lead step buttons 44 + wrap', /\.step-btn\{[^}]*min-height:44px/.test(leadWxss) && /\.step-actions\{[^}]*flex-wrap:wrap/.test(leadWxss) && /\.lead-item-top\{[^}]*flex-wrap:wrap/.test(wxss) && /\.lead-fact\{[^}]*word-break:break-word/.test(wxss));
ok('lead detail wxss self-contained Linear', leadWxss.indexOf('page{background:var(--q-lin-canvas);}') >= 0 && !/@import/.test(leadWxss) && leadWxss.indexOf('.lead-title{') >= 0 && /font-size:20px/.test(leadWxss) && !/display\s*:\s*none|opacity\s*:\s*0/.test(leadWxss) && !/#[0-9A-Fa-f]{3,8}/.test(leadWxss));
(function leadDetailBalance() {
  const tags = []; const re = /<\/?([a-zA-Z][\w-]*)(?:\s[^<>]*?)?\/?>/g; let m;
  while ((m = re.exec(leadWxml))) { const raw = m[0], name = m[1]; if (raw.endsWith('/>')) continue; if (raw[1] === '/') { if (tags.pop() !== name) { ok('lead wxml tag balance', false, name); return; } } else tags.push(name); }
  ok('lead wxml tag balance', tags.length === 0, tags.join(','));
  const cls = new Set(); leadWxml.replace(/class="([^"]+)"/g, (_, v) => { v.split('{{')[0].split(/\s+/).forEach(function (c) { if (c) cls.add(c); }); });
  const miss = Array.from(cls).filter(function (c) { return leadWxss.indexOf('.' + c) < 0 && fs.readFileSync(path.join(ROOT, 'miniprogram/app.wxss'), 'utf8').indexOf('.' + c) < 0; });
  ok('lead wxml classes styled', miss.length === 0, miss.join(','));
})();
// Lightweight WXML tag balance check
const tags = [];
const re = /<\/?([a-zA-Z][\w-]*)(?:\s[^<>]*?)?\/?>/g;
let m;
while ((m = re.exec(wxml))) {
  const raw = m[0], name = m[1];
  if (raw.endsWith('/>')) continue;
  if (raw[1] === '/') { const top = tags.pop(); if (top !== name) { ok('wxml tag balance ' + name, false, 'open=' + top); break; } }
  else tags.push(name);
}
ok('wxml tag balance', tags.length === 0, tags.join(','));

if (fail) { console.error('\nFRONTIER_UI_CHECK_FAILED ' + fail); process.exit(1); }
console.log('\nFRONTIER_UI_CHECK_OK');
