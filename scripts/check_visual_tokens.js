#!/usr/bin/env node
'use strict';
/*
 * v2.10 视觉令牌/对比度/硬编码/图标契约（L1 quick required；release.sh 接入）。
 * 单一期望源：scripts/lib/visual-tokens.js。
 * 扫描范围：miniprogram/**\/*.wxss（排除 tokens.wxss / pages/admin / components）；
 * components/board 与 region-toggle 用新字面量白名单单独校验。
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { spawnSync } = require('child_process');
const T = require('./lib/visual-tokens.js');
const ROOT = path.resolve(__dirname, '..');
const MP = path.join(ROOT, 'miniprogram');
let fails = [];
function ok(name, cond, detail) {
  if (cond) console.log('ok', name);
  else { fails.push(name); console.error('FAIL', name, detail || ''); }
}
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }
function walk(dir, out) {
  for (const n of fs.readdirSync(dir)) {
    const p = path.join(dir, n);
    const st = fs.statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (/\.wxss$/.test(n)) out.push(p);
  }
  return out;
}
function stripComments(s) { return s.replace(/\/\*[\s\S]*?\*\//g, ''); }
function normVal(v) { return String(v || '').replace(/\s+/g, ' ').trim(); }

/* 1) tokens single source + app.wxss import + app.json */
const tokensPath = path.join(MP, 'styles', 'tokens.wxss');
ok('styles/tokens.wxss exists', fs.existsSync(tokensPath));
const tokSrc = fs.existsSync(tokensPath) ? stripComments(fs.readFileSync(tokensPath, 'utf8')) : '';
const tok = {};
(tokSrc.match(/--q-[a-z0-9-]+\s*:\s*[^;]+;/g) || []).forEach(function (d) {
  const m = d.match(/(--q-[a-z0-9-]+)\s*:\s*([^;]+);/);
  if (m) tok[m[1]] = m[2].trim();
});
Object.keys(T.EXPECT_TOK).forEach(function (k) {
  const exp = T.EXPECT_TOK[k];
  const got = tok[k];
  const same = /^#[0-9A-Fa-f]{3,8}$/.test(exp) ? T.normHex(got) === T.normHex(exp) : normVal(got) === normVal(exp);
  ok('token ' + k, !!got && same, 'got=' + got + ' expected=' + exp);
});
const appCss = read('miniprogram/app.wxss');
ok('app.wxss imports tokens.wxss first', /^\s*@import\s+["']styles\/tokens\.wxss["']\s*;/.test(appCss));
ok('app.wxss has no --q-* definitions', !/--q-[a-z0-9-]+\s*:/.test(stripComments(appCss)));
const app = JSON.parse(read('miniprogram/app.json'));
ok('app.json window colors match tokens', T.normHex(app.window.navigationBarBackgroundColor) === T.normHex(tok['--q-bg']) &&
  T.normHex(app.window.backgroundColor) === T.normHex(tok['--q-bg']) && app.window.navigationBarTextStyle === 'black');
ok('app.json tabBar colors match tokens', T.normHex(app.tabBar.color) === T.normHex(tok['--q-muted']) &&
  T.normHex(app.tabBar.selectedColor) === T.normHex(tok['--q-blue']) &&
  T.normHex(app.tabBar.backgroundColor) === T.normHex(tok['--q-surface']) && app.tabBar.list.length === 4);

/* 2) contrast matrix (unrounded; no round2 leniency) */
T.CONTRAST_PAIRS.forEach(function (p) {
  const name = p[0], a = T.EXPECT_TOK[p[1]] || p[1], b = T.EXPECT_TOK[p[2]] || p[2], min = p[3];
  const c = T.contrast(a, b);
  ok('contrast ' + name + ' >= ' + min, c >= min, c.toFixed(4) + ' (' + a + ' on ' + b + ')');
});

/* 3) WXSS scan: no raw hex/rgba, no old palette, no forbidden text color, font floor */
function scanCss(rel, css) {
  const errs = [];
  const body = stripComments(css);
  const hex = body.match(/#[0-9A-Fa-f]{3,8}/g) || [];
  if (hex.length) errs.push('raw hex: ' + Array.from(new Set(hex)).slice(0, 6).join(','));
  const rgbs = body.match(/rgba?\([^)]*\)/g) || [];
  if (rgbs.length) errs.push('raw rgb/rgba: ' + Array.from(new Set(rgbs)).slice(0, 4).join(','));
  const upper = body.toUpperCase();
  T.OLD_COLORS.forEach(function (c) { if (upper.indexOf(c) >= 0) errs.push('old color ' + c); });
  const colorDecls = body.match(/(?:^|[;{}\s])color\s*:\s*([^;{}]+);/g) || [];
  colorDecls.forEach(function (d) {
    if (/--q-(?:control|line|line-2|blue-border)\b/.test(d) || /#(?:6E878E|D7E4E8|C9DBE0|C3D8E7)\b/i.test(d)) errs.push('forbidden text color: ' + d.trim().slice(0, 60));
  });
  let m;
  const fre = /font-size\s*:\s*([0-9.]+)(px|rpx)/g;
  while ((m = fre.exec(body))) {
    const v = parseFloat(m[1]);
    if ((m[2] === 'px' && v < 12) || (m[2] === 'rpx' && v < 24)) errs.push('font too small: ' + m[0]);
  }
  return errs;
}
const allWxss = walk(MP, []);
const scanFiles = allWxss.filter(function (f) {
  const rel = path.relative(ROOT, f);
  if (rel === 'miniprogram/styles/tokens.wxss') return false;
  if (rel.indexOf('miniprogram/pages/admin/') === 0) return false;
  if (rel.indexOf('miniprogram/components/') === 0) return false;
  return true;
});
let scanErrCount = 0;
scanFiles.forEach(function (f) {
  const rel = path.relative(ROOT, f);
  const errs = scanCss(rel, fs.readFileSync(f, 'utf8'));
  if (errs.length) { scanErrCount += errs.length; console.error('FAIL scan ' + rel + ': ' + errs.slice(0, 5).join(' | ')); }
});
ok('WXSS scan clean (raw colors/old palette/text color/font floor)', scanErrCount === 0, scanErrCount + ' issues');
ok('WXSS scanned file count', scanFiles.length >= 20, String(scanFiles.length));

/* 3a) WXML/UI-JS inline colors: only new palette values, no old palette */
const allowedNewHex = new Set(Object.keys(T.EXPECT_TOK).map(function (k) { return T.EXPECT_TOK[k]; })
  .filter(function (v) { return /^#[0-9A-Fa-f]{6}$/.test(v); }).map(T.normHex));
allowedNewHex.add('#FFFFFF');
function scanInline(rel, src, isWxml) {
  const errs = [];
  let body = src.replace(/\/\*[\s\S]*?\*\//g, '');
  if (isWxml) body = body.replace(/<!--[\s\S]*?-->/g, '');
  const hex = Array.from(new Set((body.match(/#[0-9A-Fa-f]{3,8}/g) || []).map(T.normHex)));
  hex.forEach(function (h) { if (!allowedNewHex.has(h)) errs.push('inline color not in palette: ' + h); });
  const upper = body.toUpperCase();
  T.OLD_COLORS.forEach(function (c) { if (upper.indexOf(c) >= 0) errs.push('old color ' + c); });
  return errs;
}
let inlineErrCount = 0, inlineFiles = 0;
function walkExt(dir, ext, out) {
  for (const n of fs.readdirSync(dir)) {
    const p = path.join(dir, n); const st = fs.statSync(p);
    if (st.isDirectory()) walkExt(p, ext, out);
    else if (n.endsWith(ext)) out.push(p);
  }
  return out;
}
walkExt(MP, '.wxml', []).filter(function (f) { return path.relative(ROOT, f).indexOf('miniprogram/pages/admin/') !== 0; }).forEach(function (f) {
  inlineFiles++;
  const errs = scanInline(path.relative(ROOT, f), fs.readFileSync(f, 'utf8'), true);
  if (errs.length) { inlineErrCount += errs.length; console.error('FAIL inline WXML ' + path.relative(ROOT, f) + ': ' + errs.slice(0, 4).join(' | ')); }
});
['miniprogram/components/poster/poster.js', 'miniprogram/utils/model-meta.js', 'miniprogram/utils/util.js'].forEach(function (rel) {
  inlineFiles++;
  const errs = scanInline(rel, read(rel), false);
  if (errs.length) { inlineErrCount += errs.length; console.error('FAIL inline JS ' + rel + ': ' + errs.slice(0, 4).join(' | ')); }
});
ok('WXML/UI-JS inline palette clean', inlineErrCount === 0 && inlineFiles > 50, inlineErrCount + ' issues / ' + inlineFiles + ' files');
ok('poster uses new palette (no old ink/blue/gold)', /ink:\s*'#17282E'/.test(read('miniprogram/components/poster/poster.js')) && /blue:\s*'#225E8E'/.test(read('miniprogram/components/poster/poster.js')));
ok('cloud categories/dimensions always local config', /localRankings\.categories/.test(read('miniprogram/app.js')) && /normalized\.categories = local\.categories/.test(read('miniprogram/utils/cloud-data.js')));

/* 3b) components literal whitelist */
const allowedCompHex = new Set(T.COMPONENT_ALLOWED_COLORS.map(T.normHex));
const allowedCompRgba = ['rgba(23, 52, 72, .06)', 'rgba(23, 40, 46, .10)'];
['miniprogram/components/board/board.wxss', 'miniprogram/components/region-toggle/region-toggle.wxss'].forEach(function (rel) {
  const body = stripComments(read(rel));
  ok('component no var(--q-) ' + rel, body.indexOf('var(--q-') < 0);
  const hex = Array.from(new Set((body.match(/#[0-9A-Fa-f]{3,8}/g) || []).map(T.normHex)));
  const badHex = hex.filter(function (h) { return !allowedCompHex.has(h); });
  ok('component literal colors whitelisted ' + rel, badHex.length === 0, badHex.join(','));
  const rgba = Array.from(new Set(body.match(/rgba?\([^)]*\)/g) || []));
  const badRgba = rgba.filter(function (r) { return allowedCompRgba.indexOf(r) < 0; });
  ok('component rgba whitelisted ' + rel, badRgba.length === 0, badRgba.join(','));
});

/* 3c) key interactive control borders use >=3:1 tokens */
function ruleBlocksAll(css, sel) {
  const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp('(?:^|\\n)\\s*' + esc + '\\s*\\{([^}]*)\\}', 'g');
  const out = [];
  let m;
  while ((m = re.exec(css))) out.push(m[1]);
  return out;
}
function ruleBlock(css, sel) {
  const blocks = ruleBlocksAll(css, sel);
  return blocks.length ? blocks[0] : '';
}
const controlChecks = [
  ['miniprogram/pages/index/index.wxss', '.filtercap'], ['miniprogram/pages/index/index.wxss', '.searchinline'],
  ['miniprogram/pages/index/index.wxss', '.morebtn'], ['miniprogram/pages/index/index.wxss', '.search-chip'],
  ['miniprogram/pages/index/index.wxss', '.sheet-item'], ['miniprogram/pages/index/index.wxss', '.more-chip'],
  ['miniprogram/pages/frontier/frontier.wxss', '.q-search'], ['miniprogram/pages/frontier/frontier.wxss', '.filterbtn'],
  ['miniprogram/pages/frontier/frontier.wxss', '.sheet-item'], ['miniprogram/pages/frontier/frontier.wxss', '.sheet-toggle'],
  ['miniprogram/pages/frontier/frontier.wxss', '.sheet-reset'], ['miniprogram/pages/frontier/frontier.wxss', '.seg-item.on'],
  ['miniprogram/pages/recommend/recommend.wxss', '.budget-entry'], ['miniprogram/pages/recommend/recommend.wxss', '.select-link'],
  ['miniprogram/pages/recommend/recommend.wxss', '.back-btn'], ['miniprogram/pages/recommend/recommend.wxss', '.count-btn'],
  ['miniprogram/pages/recommend/recommend.wxss', '.count-active'],
  ['miniprogram/pages/mine/mine.wxss', '.sub-tag'], ['miniprogram/pages/mine/mine.wxss', '.sub-tag.on'],
  ['miniprogram/pages/mine/mine.wxss', '.sub-input'], ['miniprogram/pages/mine/mine.wxss', '.sub-mini-btn'],
  ['miniprogram/pages/mine/mine.wxss', '.sub-btn'], ['miniprogram/pages/mine/mine.wxss', '.sub-btn.on'],
  ['miniprogram/pages/detail/detail.wxss', '.action-compare'],
  ['miniprogram/package-frontier/styles/frontier.wxss', '.search-box'], ['miniprogram/package-frontier/styles/frontier.wxss', '.btn.ghost'],
  ['miniprogram/styles/model-landing.wxss', '.cta-sec'], ['miniprogram/styles/model-landing.wxss', '.hero-cta-sec .hero-cta-inner'], ['miniprogram/styles/model-landing.wxss', '.cta'], ['miniprogram/styles/board-page.wxss', '.more-link'],
  ['miniprogram/styles/board-page.wxss', '.scene-link'],
  ['miniprogram/pages/calculator/calculator.wxss', '.scene-btn'], ['miniprogram/pages/calculator/calculator.wxss', '.custom-input'],
  ['miniprogram/pages/calculator/calculator.wxss', '.sort-btn'], ['miniprogram/pages/calculator/calculator.wxss', '.calc-search-bar'],
  ['miniprogram/pages/calculator/calculator.wxss', '.calc-provider-chip'], ['miniprogram/pages/compare/compare.wxss', '.save-btn'],
  ['miniprogram/pages/compare/compare.wxss', '.search-input'], ['miniprogram/pages/compare/compare.wxss', '.picker-row'],
  ['miniprogram/pages/budget/budget.wxss', '.budget-input'], ['miniprogram/pages/budget/budget.wxss', '.chip'],
  ['miniprogram/package-radar/pages/radar/radar.wxss', '.search-box'], ['miniprogram/package-radar/pages/radar/radar.wxss', '.chip'],
  ['miniprogram/package-radar/pages/radar/radar.wxss', '.sort-chip']
];
controlChecks.forEach(function (pair) {
  const blocks = ruleBlocksAll(read(pair[0]), pair[1]);
  const bad = blocks.filter(function (b) { return /(?:^|[;\s])border(?:-(?:top|right|bottom|left))?(?:-color|-width|-style)?\s*:/.test(b) && !/border[^;]*(--q-control|--q-blue\b|--q-switch-off)/.test(b); });
  ok('control border >=3:1 (all declarations) ' + pair[0] + ' ' + pair[1], blocks.length > 0 && bad.length === 0, bad.map(function (b) { return b.replace(/\s+/g, ' ').slice(0, 100); }).join(' || '));
});
const regionCss = read('miniprogram/components/region-toggle/region-toggle.wxss');
ok('region-toggle active border control literal', /\.rt-on\s*\{[^}]*border-color:\s*#6E878E/i.test(regionCss));
const sheetOn = ruleBlock(read('miniprogram/pages/index/index.wxss'), '.sheet-on');
ok('sheet-on soft blue (not solid) index', /background:\s*var\(--q-blue-soft\)/.test(sheetOn) && /color:\s*var\(--q-blue\)/.test(sheetOn) && /border-color:\s*var\(--q-blue\)/.test(sheetOn), sheetOn.slice(0, 100));
const filterOn = ruleBlock(read('miniprogram/pages/frontier/frontier.wxss'), '.filterbtn.on');
ok('filterbtn on soft blue + boundary', /background:\s*var\(--q-blue-soft\)/.test(filterOn) && /border-color:\s*var\(--q-blue\)/.test(filterOn) && /color:\s*var\(--q-blue\)/.test(filterOn), filterOn.slice(0, 100));

/* 4) icons: dimensions/size/pixel colors (alpha >=250, target ratio >=95%, old color = 0) */
function decodePng(file) {
  const buf = fs.readFileSync(file);
  if (buf.slice(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('not png');
  let pos = 8, width = 0, height = 0, bitDepth = 0, colorType = 0, interlace = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.slice(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (type === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); bitDepth = data[8]; colorType = data[9]; interlace = data[12]; }
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
  }
  if (bitDepth !== 8 || colorType !== 6 || interlace !== 0) throw new Error('unsupported png format ' + bitDepth + '/' + colorType + '/' + interlace);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const bpp = 4, stride = width * bpp, out = Buffer.alloc(height * stride);
  let p = 0;
  for (let y = 0; y < height; y++) {
    const f = raw[p++];
    for (let x = 0; x < width; x++) {
      for (let c = 0; c < bpp; c++) {
        const rv = raw[p++];
        const a = x > 0 ? out[y * stride + (x - 1) * bpp + c] : 0;
        const b = y > 0 ? out[(y - 1) * stride + x * bpp + c] : 0;
        const cc = y > 0 && x > 0 ? out[(y - 1) * stride + (x - 1) * bpp + c] : 0;
        let val;
        if (f === 0) val = rv;
        else if (f === 1) val = rv + a;
        else if (f === 2) val = rv + b;
        else if (f === 3) val = rv + Math.floor((a + b) / 2);
        else if (f === 4) {
          const pa = Math.abs(b - cc), pb = Math.abs(a - cc), pc = Math.abs(a + b - 2 * cc);
          const pr = (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : cc);
          val = rv + pr;
        } else throw new Error('bad filter ' + f);
        out[y * stride + x * bpp + c] = val & 255;
      }
    }
  }
  return { width: width, height: height, data: out };
}
const iconSpecs = [
  ['tab-rank.png', 81, 81, '#556B72'], ['tab-rank-gold.png', 81, 81, '#225E8E'],
  ['tab-frontier.png', 81, 81, '#556B72'], ['tab-frontier-gold.png', 81, 81, '#225E8E'],
  ['tab-recommend.png', 81, 81, '#556B72'], ['tab-recommend-gold.png', 81, 81, '#225E8E'],
  ['tab-mine.png', 81, 81, '#556B72'], ['tab-mine-gold.png', 81, 81, '#225E8E'],
  ['icon-bookmark-gray.png', 60, 60, '#556B72'], ['icon-bookmark-blue.png', 60, 60, '#225E8E'],
  ['icon-compare-gray.png', 60, 60, '#556B72'], ['icon-compare-blue.png', 60, 60, '#225E8E'],
  ['icon-image-white.png', 60, 60, '#FFFFFF'],
  ['tab-rank-lav.png', 81, 81, '#4B55B8'], ['tab-frontier-lav.png', 81, 81, '#4B55B8'],
  ['tab-recommend-lav.png', 81, 81, '#4B55B8'], ['tab-mine-lav.png', 81, 81, '#4B55B8']
];
const oldIconColors = ['#1D4ED8', '#66696F'].map(T.normHex);
iconSpecs.forEach(function (spec) {
  const file = path.join(MP, 'assets/icons', spec[0]);
  let info = null, err = '';
  try { info = decodePng(file); } catch (e) { err = e.message; }
  ok('icon ' + spec[0] + ' size/bytes', !!info && info.width === spec[1] && info.height === spec[2] && fs.statSync(file).size <= 4096, err || (info ? info.width + 'x' + info.height + ' ' + fs.statSync(file).size + 'B' : ''));
  if (!info) return;
  const tgt = spec[3].match(/^#(..)(..)(..)$/).slice(1).map(function (h) { return parseInt(h, 16); });
  let opaque = 0, match = 0, old = 0;
  for (let i = 0; i < info.data.length; i += 4) {
    const a = info.data[i + 3];
    if (a < 250) continue;
    opaque++;
    const r = info.data[i], g = info.data[i + 1], b = info.data[i + 2];
    if (Math.abs(r - tgt[0]) <= 4 && Math.abs(g - tgt[1]) <= 4 && Math.abs(b - tgt[2]) <= 4) match++;
    const hx = '#' + [r, g, b].map(function (v) { return ('0' + v.toString(16)).slice(-2); }).join('').toUpperCase();
    if (oldIconColors.indexOf(hx) >= 0) old++;
    // 旧主色 ±4 近似像素也算旧色残留
    if ((Math.abs(r - 0x1D) <= 4 && Math.abs(g - 0x4E) <= 4 && Math.abs(b - 0xD8) <= 4) ||
        (Math.abs(r - 0x66) <= 4 && Math.abs(g - 0x69) <= 4 && Math.abs(b - 0x6F) <= 4)) old++;
  }
  ok('icon ' + spec[0] + ' color ' + spec[3], opaque > 0 && match / opaque >= 0.95 && old === 0, 'opaque=' + opaque + ' match=' + match + ' old=' + old);
});

ok('index .page dark token remap complete', (function(){ var css=read('miniprogram/pages/index/index.wxss'); var m=css.match(/\.page\s*\{([^}]*--q-bg:[^}]*)\}/); var b=m?m[1]:''; return ['--q-bg:var(--q-lin-canvas)','--q-surface:var(--q-lin-surface-1)','--q-soft:var(--q-lin-surface-2)','--q-ink:var(--q-lin-ink)','--q-ink-2:var(--q-lin-ink-muted)','--q-muted:var(--q-lin-ink-subtle)','--q-line:var(--q-lin-hairline)','--q-control:var(--q-lin-control)','--q-blue:var(--q-lin-accent-text)','--q-blue-soft:var(--q-lin-accent-soft)','--q-green:var(--q-lin-success-text)','--q-red:var(--q-lin-danger-text)','--q-amber-ink:var(--q-lin-warn-text)','--q-card-shadow:none','--q-cta-shadow:none'].every(function(x){ return b.indexOf(x)>=0; }); })());
ok('region-toggle linear light variant compact + aria', (function(){ var c=read('miniprogram/components/region-toggle/region-toggle.wxss'), w=read('miniprogram/components/region-toggle/region-toggle.wxml'); return /\.region-toggle--linear \{[^}]*height: 30px/.test(c) && /\.region-toggle--linear \.rt-item \{[^}]*height: 30px[^}]*position: relative/.test(c) && /\.region-toggle--linear \.rt-item::after \{[^}]*top: -8px; bottom: -8px/.test(c) && /box-shadow:\s*none/.test(c) && /\.region-toggle--linear\s*\{[^}]*background:\s*#EEF0F5/.test(c) && /\.region-toggle--linear \.rt-on\s*\{[^}]*border-color:\s*#5E6AD2/.test(c) && /\.region-toggle--linear \.rt-on\s*\{[^}]*box-shadow:\s*none/.test(c) && /aria-checked/.test(w) && /aria-role="button"/.test(w) && /\.rt-item\s*\{[^}]*height:\s*44px/.test(c); })());
ok('index light chrome constants match app.json and tokens', (function(){ var js=read('miniprogram/pages/index/index.js'); var app=JSON.parse(read('miniprogram/app.json')); return js.indexOf("color: '#556B72', selectedColor: '#225E8E', backgroundColor: '#FCFEFD', borderStyle: 'white'")>=0 && js.indexOf("color: '#5E6675', selectedColor: '#4B55B8', backgroundColor: '#FFFFFF', borderStyle: 'white'")>=0 && app.tabBar.borderStyle==='white' && js.indexOf('/assets/icons')<0 && js.indexOf("assets/icons/tab-' + it.name + '-lav.png")>=0; })());
ok('frontier .page Linear Light remap complete', (function(){ var css=read('miniprogram/pages/frontier/frontier.wxss'); var m=css.match(/\.page\s*\{([^}]*--q-bg:[^}]*)\}/); var b=m?m[1]:''; return ['--q-bg:var(--q-lin-canvas)','--q-surface:var(--q-lin-surface-1)','--q-soft:var(--q-lin-surface-3)','--q-ink:var(--q-lin-ink)','--q-ink-2:var(--q-lin-ink-muted)','--q-muted:var(--q-lin-ink-subtle)','--q-line:var(--q-lin-hairline)','--q-control:var(--q-lin-control)','--q-blue:var(--q-lin-accent-text)','--q-blue-soft:var(--q-lin-accent-soft)','--q-grad-hero:var(--q-lin-canvas)','--q-card-shadow:none','--q-cta-shadow:none'].every(function(x){ return b.indexOf(x)>=0; }); })());
ok('v2.19 dark icons removed + index no dark toggle', ['rank','frontier','recommend','mine'].every(function(n){ return !fs.existsSync(path.join(MP, 'assets/icons/tab-' + n + '-dark.png')) && !fs.existsSync(path.join(MP, 'assets/icons/tab-' + n + '-dark-on.png')); }) && !/region-toggle\s+dark=/.test(read('miniprogram/pages/index/index.wxml')));
ok('frontier tabBar constants match app.json', (function(){ var js=read('miniprogram/pages/frontier/frontier.js'); var app=JSON.parse(read('miniprogram/app.json')); return js.indexOf("color: '#556B72', selectedColor: '#225E8E', backgroundColor: '#FCFEFD', borderStyle: 'white'")>=0 && app.tabBar.color==='#556B72' && app.tabBar.selectedColor==='#225E8E' && app.tabBar.backgroundColor==='#FCFEFD' && app.tabBar.borderStyle==='white' && js.indexOf("selectedColor: '#4B55B8'")>=0 && js.indexOf("'assets/icons/tab-' + it.name + '-lav.png'")>=0; })());
ok('index CSS accent/mark not used as text color', !/(?:^|[;{}\s])color\s*:\s*var\(--q-lin-(?:accent|mark)\)/.test(read('miniprogram/pages/index/index.wxss')));

/* 5) package headroom */
const pkg = spawnSync(process.execPath, [path.join(ROOT, 'scripts/check_package_size.js')], { encoding: 'utf8' });
ok('package size gate', pkg.status === 0, (pkg.stdout || '') + (pkg.stderr || ''));

/* 6) self-test: negative CSS must be caught */
if (process.argv.indexOf('--self-test') >= 0) {
  const bad1 = scanCss('fixture', '.x{color:#1D4ED8;}');
  const bad2 = scanCss('fixture', '.x{background:#123456;}');
  const bad3 = scanCss('fixture', '.x{color:var(--q-control);}');
  const bad4 = scanCss('fixture', '.x{font-size:11px;}');
  const bad5 = scanCss('fixture', '.x{font-size:20rpx;}');
  const good = scanCss('fixture', '.x{color:var(--q-ink);background:var(--q-surface);font-size:12px;}');
  const badInline = scanInline('fixture.wxml', '<view style="color:#0F5EF0;background:#123456"></view>', true);
  ok('self-test catches old color/raw hex/control text/small font/inline', bad1.length > 0 && bad2.length > 0 && bad3.length > 0 && bad4.length > 0 && bad5.length > 0 && good.length === 0 && badInline.length >= 2);
}

if (fails.length) { console.error('\nVISUAL_TOKENS_CHECK_FAILED', fails.length, fails.slice(0, 15)); process.exit(1); }
console.log('\nVISUAL_TOKENS_CHECK_OK');
