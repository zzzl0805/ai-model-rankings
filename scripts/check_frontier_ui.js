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
ok('wxss lens text tabs compact 28 + 44 hit + empty flat', /\.lens\{[^}]*display:inline-flex;align-items:center;position:relative;box-sizing:border-box;background:transparent;border-radius:0;padding:0;height:28px;min-height:28px;/.test(wxss) && /\.lens::after\{content:"";position:absolute;left:0;right:0;top:-8px;bottom:-8px;\}/.test(wxss) && /\.lens\.on\{[^}]*background:transparent/.test(wxss) && /\.q-empty\{[^}]*border:0/.test(wxss));
ok('wxss control density rows 36 + hit 44 + scroll 44 slot', /\.segrow\{min-height:36px;margin:4px 16px 8px;/.test(wxss) && /\.seg\{height:32px;padding:2px;border-radius:10px;/.test(wxss) && /\.seg-item\{height:28px;/.test(wxss) && /\.seg-item::after\{left:0;right:0;top:-9px;bottom:-9px;\}/.test(wxss) && /\.pillrow\{min-height:36px;margin:0 16px 8px;/.test(wxss) && /\.pills\{height:44px;padding:0;margin:-4px 0;box-sizing:border-box;display:flex;align-items:center;\}/.test(wxss) && /\.q-pill,\.q-onlysub\{height:28px;min-height:28px;padding:0 10px;border-radius:8px;font-size:12px;font-weight:500;box-sizing:border-box;\}/.test(wxss) && /\.q-onlysub[^}]*box-sizing:border-box/.test(wxss) && /\.q-pill::after,\.q-onlysub::after\{left:0;right:0;top:-9px;bottom:-9px;\}/.test(wxss) && /enable-flex/.test(wxml) && /enable-flex/.test(wxml));
ok('frontier q-subrow stats flex layout', /\.q-sub-left\{[^}]*flex-shrink:0;white-space:nowrap/.test(wxss) && /\.q-statsline\{[^}]*flex:1 1 auto;min-width:0;margin:0;text-align:right/.test(wxss) && /\.q-statsline\{[^}]*overflow:hidden;text-overflow:ellipsis/.test(wxss));
ok('wxss 320 compact row layout + pillrow 12 margin', /@media \(max-width: 340px\)\{\s*\.segrow\{flex-direction:row;flex-wrap:nowrap;gap:4px;align-items:center;min-height:36px;margin:4px 12px 8px;\}/.test(wxss) && /\.pillrow\{margin:0 12px 8px;\}/.test(wxss) && /\.lens\{height:28px;min-height:28px;padding:0;\}/.test(wxss));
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
