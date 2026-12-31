#!/usr/bin/env node
'use strict';
/* v2.14 Superdesign · Product System gate: shared contract, hero contrast, touch/320, coverage & platform safety. */
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const MP = path.join(ROOT, 'miniprogram');
let fail = 0, total = 0;
function ok(name, cond, detail) { total++; if (cond) console.log('ok  ', name); else { fail++; console.error('FAIL', name, detail || ''); } }
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }
function readMp(rel) { return fs.readFileSync(path.join(MP, rel), 'utf8'); }
function blocks(css) {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g; let m;
  while ((m = re.exec(clean))) out.push({ sel: m[1].trim(), decl: m[2].trim() });
  return out;
}
function lastDecls(css, selectorRe) {
  const map = {};
  blocks(css).forEach(function (b) {
    b.sel.split(',').forEach(function (s) {
      const sel = s.trim();
      if (!selectorRe.test(sel)) return;
      map[sel] = (map[sel] || {}) ;
      b.decl.split(';').forEach(function (d) { const i = d.indexOf(':'); if (i > 0) map[sel][d.slice(0, i).trim()] = d.slice(i + 1).trim(); });
    });
  });
  return map;
}
function hasDecl(decl, prop, re) { return re.test(decl[prop] || ''); }
function staticClasses(wxml) {
  const out = new Set();
  const re = /class="([^"]*)"/g; let m;
  while ((m = re.exec(wxml))) {
    const raw = m[1];
    raw.replace(/\{\{[\s\S]*?\}\}/g, function (expr) {
      const re = /[?:]\s*'([^']*)'/g; let mm;
      while ((mm = re.exec(expr))) {
        mm[1].split(/\s+/).forEach(function (x) { if (x && /^[A-Za-z][\w-]*$/.test(x) && !/-$/.test(x)) out.add(x); });
      }
      return ' ';
    }).split(/\s+/).forEach(function (x) {
      if (x && /^[A-Za-z][\w-]*$/.test(x) && !/-$/.test(x)) out.add(x);
    });
  }
  return Array.from(out);
}
function cfgClasses(css) {
  const s = new Set();
  blocks(css).forEach(function (b) {
    const re = /\.([A-Za-z_][\w-]*)/g; let m;
    while ((m = re.exec(b.sel))) s.add(m[1]);
  });
  return s;
}
function tagBalance(wxml) {
  const stripped = wxml.replace(/<!--[\s\S]*?-->/g, '').replace(/\{\{[\s\S]*?\}\}/g, m => m.replace(/[<>]/g, ''));
  const stack = []; const re = /<\/?([a-zA-Z][\w-]*)(?:\s[^<>]*?)?(\/?)>/g; let m;
  const voids = { image: 1, input: 1, import: 1, include: 1, br: 1, hr: 1, icon: 1, progress: 1, checkbox: 1, radio: 1, slider: 1, switch: 1, textarea: 1 };
  while ((m = re.exec(stripped))) {
    const full = m[0], tag = m[1], self = m[2] === '/';
    if (full[1] === '/') { if (stack.pop() !== tag) return false; }
    else if (!self) stack.push(tag);
  }
  return stack.length === 0;
}
function handlersIn(wxml) {
  const out = new Set(); const re = /(?:bind|catch)(?::?[a-z]+)?="([A-Za-z_$][\w$]*)"/g; let m;
  while ((m = re.exec(wxml))) out.add(m[1]);
  return Array.from(out);
}
function hasHandler(js, h) {
  const esc = h.replace(/\$/g, '\\$');
  return new RegExp('(^|[\\s,{])' + esc + '\\s*:\\s*function|' + esc + '\\s*=\\s*function|\\b' + esc + '\\s*\\(').test(js);
}

const WXML_ALLOWED_TAGS = new Set(['view','text','image','block','scroll-view','navigator','input','button','icon','template','import','include','swiper','swiper-item','picker','textarea','checkbox','radio','form','label','video','canvas','rich-text','progress','movable-area','movable-view','cover-view','cover-image','page-meta','slot','switch','slider','poster','region-toggle','board']);
function tagIssues(wxml) {
  const stripped = wxml.replace(/<!--[\s\S]*?-->/g, '').replace(/\{\{[\s\S]*?\}\}/g, m => m.replace(/[<>]/g, ''));
  const bad = new Set(); const re = /<\/?([a-zA-Z][\w-]*)\b/g; let m;
  while ((m = re.exec(stripped))) if (!WXML_ALLOWED_TAGS.has(m[1])) bad.add(m[1]);
  return Array.from(bad);
}
function hasEmoji(text) { return /[\u{1F000}-\u{1FAFF}]/u.test(text); }
function unsafeMarkup(text) { return /<svg|backdrop-filter|https?:\/\/|<web-view|wx\.request|wx\.login|getUserProfile|data:image\/svg/i.test(text); }
function hiddenStyles(css) { return /display\s*:\s*none|opacity\s*:\s*0(?:\.0+)?\s*[;}]|font-size\s*:\s*0\s*px|color\s*:\s*transparent/i.test(css); }
function heroBadColors(css) {
  const allowed = /var\(--q-on-blue\)|var\(--q-blue-soft\)|var\(--q-green-soft\)|var\(--q-blue-active\)/;
  const map = lastDecls(css, /^\.(today|featurepill|today-|sd-hero-card)/);
  const bad = [];
  Object.keys(map).forEach(function (sel) {
    if (/::/.test(sel)) return;
    const c = map[sel].color;
    if (c && c.indexOf('var(') >= 0 && !allowed.test(c)) bad.push(sel + '=' + c);
  });
  return bad;
}
function classCoverageMissing(wxml, cssText) {
  const allowed = cfgClasses(cssText);
  return staticClasses(wxml).filter(function (c) { return !allowed.has(c); });
}
function sdContractIssues(css) {
  const m = lastDecls(css, /^\.sd-[a-z-]+$/);
  const issues = [];
  function need(sel, fn, label) { if (!m[sel] || !fn(m[sel])) issues.push(sel + ':' + label); }
  need('.sd-card', d => /var\(--q-surface\)/.test(d.background || '') && /1px solid var\(--q-line\)/.test(d.border || '') && /16px/.test(d['border-radius'] || '') && /var\(--q-card-shadow\)/.test(d['box-shadow'] || ''), 'card exact');
  need('.sd-hero-card', d => /var\(--q-blue-active\)/.test(d.background || '') && /var\(--q-on-blue\)/.test(d.color || '') && /18px/.test(d['border-radius'] || '') && /var\(--q-blue-border\)/.test(d.border || ''), 'hero exact');
  need('.sd-pill', d => /44px/.test(d['min-height'] || '') && /999px/.test(d['border-radius'] || ''), 'pill 44');
  need('.sd-pill-on', d => /var\(--q-blue-active\)/.test(d.background || '') && /var\(--q-on-blue\)/.test(d.color || ''), 'pill-on solid');
  need('.sd-seg-item', d => /44px/.test(d['min-height'] || ''), 'seg 44');
  need('.sd-seg-on', d => /var\(--q-control\)/.test(d['border-color'] || ''), 'seg-on control');
  need('.sd-rank-badge', d => /border-box/.test(d['box-sizing'] || '') && /24px/.test(d['min-width'] || '') && /24px/.test(d.height || ''), 'badge 24');
  if (!m['.sd-section-title']) issues.push('.sd-section-title:missing');
  if (!m['.sd-meta']) issues.push('.sd-meta:missing');
  return issues;
}
function heightAtLeast(css, selector, minPx) {
  const map = lastDecls(css, /^.+/);
  const d = map[selector] || {};
  const vals = [d['min-height'], d.height, d['line-height']].map(v => parseFloat(v || '0')).filter(v => !isNaN(v));
  return vals.some(v => v >= minPx);
}
function radarClassIssues(wxml) {
  const bad = []; const re = /class="([^"]*)"/g; let m;
  while ((m = re.exec(wxml))) {
    const tokens = m[1].replace(/\{\{[\s\S]*?\}\}/g, ' ').split(/\s+/).filter(Boolean);
    tokens.forEach(function (t) { if (/^(top|app|release|mobile|desktop)$/i.test(t) || /推荐|榜|排行|排名|微信|小程序|下载|安装/.test(t)) bad.push(t); });
  }
  return bad;
}

// ---------- 1) packOptions.ignore must not exclude package-ai/SKILL.md ----------
(function ignoreGuard() {
  const cfg = JSON.parse(read('project.config.json'));
  const rules = (cfg.packOptions && cfg.packOptions.ignore) || [];
  const targets = ['package-ai/skills/model-rank/SKILL.md', 'miniprogram/package-ai/skills/model-rank/SKILL.md', 'package-ai/skills/model-rank'];
  function hit(rule, target) {
    if (!rule) return false;
    const type = typeof rule === 'string' ? 'file' : rule.type;
    const value = String(typeof rule === 'string' ? rule : rule.value || '').replace(/^\.?\//, '').replace(/\/$/, '');
    if (!value) return false;
    if (type === 'file') return target === value;
    if (type === 'folder') return target === value || target.indexOf(value + '/') === 0;
    if (type === 'suffix') return target.slice(-value.length) === value;
    if (type === 'prefix') return target.indexOf(value) === 0;
    if (type === 'regexp') { try { return new RegExp(value).test(target); } catch (e) { return false; } }
    return false;
  }
  const bad = rules.filter(function (r) { return targets.some(function (t) { return hit(r, t); }); });
  ok('packOptions.ignore never matches package-ai/SKILL.md', bad.length === 0, JSON.stringify(bad));
  ok('packOptions.ignore lists 5 root md files explicitly', ['OPTIMIZATION_PLAN.md','PRD.md','PRICING_STRATEGY.md','PROJECT_DOC.md','TECH_PLAN.md'].every(function (name) { return rules.some(function (r) { return r && r.type === 'file' && r.value === name; }); }));
  ok('packOptions.ignore never uses suffix .md', !rules.some(function (r) { return r && r.type === 'suffix' && r.value === '.md'; }));
})();

// ---------- 2) shared sd-* contract in app.wxss ----------
const appCss = readMp('app.wxss');
(function sharedContract() {
  const issues = sdContractIssues(appCss);
  ok('app.wxss shared sd contract', issues.length === 0, issues.join('; '));
})();

// ---------- 3) hero foreground allowlist ----------
(function heroColors() {
  const idxCss = readMp('pages/index/index.wxss');
  const bad = heroBadColors(idxCss);
  ok('index hero foreground tokens allowlisted', bad.length === 0, bad.join('; '));
  const ic = lastDecls(idxCss, /^\.today-action \.q-ic-image/);
  ok('index hero image icon recolored on-blue', /var\(--q-on-blue\)/.test((ic['.today-action .q-ic-image'] || {})['border-color'] || '') && /var\(--q-on-blue\)/.test((ic['.today-action .q-ic-image::before'] || {}).background || '') && /var\(--q-on-blue\)/.test((ic['.today-action .q-ic-image::after'] || {})['border-bottom-color'] || ''));
  const detCss = readMp('pages/detail/detail.wxss');
  const dm = lastDecls(detCss, /^\.hero( |$)/);
  ok('detail .hero dark card', /var\(--q-blue-active\)/.test((dm['.hero'] || {}).background || '') && /var\(--q-on-blue\)/.test((dm['.hero'] || {}).color || ''));
  ok('detail hero children allowlisted', /var\(--q-blue-soft\)/.test((dm['.hero .hero-kicker'] || {}).color || '') && /var\(--q-on-blue\)/.test((dm['.hero .hero-title'] || {}).color || '') && /var\(--q-blue-soft\)/.test((dm['.hero .hero-meta'] || {}).color || '') && /var\(--q-blue-active\)/.test((dm['.hero .hero-pending'] || {}).color || '') && /var\(--q-green-soft\)/.test((dm['.hero .hero-pending'] || {}).background || ''));
})();

// ---------- 4) index structure / touch / 320 ----------
const idxWxml = readMp('pages/index/index.wxml');
const idxCss = readMp('pages/index/index.wxss');
(function indexChecks() {
  ['sd-hero-card','sd-podium','sd-list-head','sd-cat-scroll','sd-controls','sd-rank-badge','sd-pill-on','sd-pill','sd-seg-item','sd-seg-on','sd-card','sd-insights','sd-chevron'].forEach(function (c) {
    ok('index uses .' + c, idxWxml.indexOf(c) >= 0);
  });
  ok('index hero structure required fields', idxWxml.indexOf('overview.top.name') >= 0 && idxWxml.indexOf('overview.top.value') >= 0 && idxWxml.indexOf('overview.top.delta') >= 0 && idxWxml.indexOf('overview.up.name') >= 0 && idxWxml.indexOf('overview.third.name') >= 0 && idxWxml.indexOf('activeCategoryName') >= 0 && idxWxml.indexOf('activeDimensionName') >= 0 && idxWxml.indexOf('bestPlac') < 0);
  ok('index no 官方公开价格 copy', !/官方公开价格/.test(idxWxml) && !/官方公开价格/.test(readMp('pages/index/index.js')));
  ok('index no display:none / hidden compliance styles', !hiddenStyles(idxCss));
  ok('index list branch uses rankList length', /wx:elif="\{\{rankList\.length\}\}"/.test(idxWxml) && /wx:elif="\{\{displayModels\.length===0 && !\(searchMode && searchScenes\.length\)\}\}"/.test(idxWxml));
  const ics = lastDecls(idxCss, /^\.(sd-pill|sd-seg-item|today-action|filtercap|searchinline|morebtn|sd-controls|sd-podium|mini|sd-cat-scroll)$/);
  const apps = lastDecls(appCss, /^\.(sd-pill|sd-seg-item)$/);
  ok('index new controls 44px', /44px/.test((apps['.sd-pill'] || {})['min-height'] || '') && /44px/.test((apps['.sd-seg-item'] || {})['min-height'] || '') && /44px/.test((ics['.today-action'] || {})['min-height'] || '') && /44px/.test((ics['.filtercap'] || {}).height || '') && /44px/.test((ics['.searchinline'] || {}).height || '') && /44px/.test((ics['.morebtn'] || {}).height || ''));
  ok('index 320 rules present', /@media\s*\(max-width:\s*340px\)/.test(idxCss) && /(^|[}\s])\.sd-controls\s*\{[^}]*flex-wrap:\s*wrap/.test(idxCss) && /(^|[}\s])\.mini\s*\{[^}]*flex:\s*1 1 100%/.test(idxCss) && /(^|\s)\.today-main\s*\{[^}]*flex-wrap:\s*wrap/.test(idxCss));
})();

// ---------- 5) per-page coverage + declarations ----------
const OVERRIDE_CHECKS = [
  ['miniprogram/pages/frontier/frontier.wxss', /\.lead-card[^{]*\{[^}]*border-radius:\s*16px/, 'frontier lead-card radius 16'],
  ['miniprogram/pages/recommend/recommend.wxss', /\.scene-card[^{]*\{[^}]*border-radius:\s*16px/, 'recommend scene-card radius 16'],
  ['miniprogram/pages/mine/mine.wxss', /\.sub-section[^{]*\{[^}]*border-radius:\s*16px/, 'mine sub-section radius 16'],
  ['miniprogram/pages/detail/detail.wxss', /\.card\s*\{[^}]*border-radius:\s*16px/, 'detail card radius 16'],
  ['miniprogram/styles/model-landing.wxss', /\.card\s*\{[^}]*border-radius:\s*16px/, 'model-landing card radius 16'],
  ['miniprogram/styles/board-page.wxss', /\.scene-body\s*\{[^}]*border-radius:\s*16px/, 'board-page scene-body radius 16'],
  ['miniprogram/components/board/board.wxss', /\.board\s*\{[^}]*border-radius:\s*16px/, 'board component radius 16'],
  ['miniprogram/package-frontier/styles/frontier.wxss', /\.article,\s*\.section\s*\{[^}]*border-radius:\s*16px/, 'package-frontier card radius 16'],
  ['miniprogram/package-radar/pages/radar/radar.wxss', /\.chip,\s*\.sort-chip,\s*\.empty-reset\s*\{[^}]*min-height:\s*44px/, 'radar controls 44px'],
  ['miniprogram/pages/compare/compare.wxss', /\.card,\s*\.group-card\s*\{[^}]*border-radius:\s*16px/, 'compare card radius 16'],
  ['miniprogram/pages/calculator/calculator.wxss', /\.card,\s*\.custom-card[^{]*\{[^}]*border-radius:\s*16px/, 'calculator card radius 16'],
  ['miniprogram/pages/budget/budget.wxss', /\.card,\s*\.anchor-card[^{]*\{[^}]*border-radius:\s*16px/, 'budget card radius 16'],
  ['miniprogram/pages/methodology/methodology.wxss', /\.card,\s*\.section\s*\{[^}]*border-radius:\s*16px/, 'methodology card radius 16'],
  ['miniprogram/package-about/pages/about/about.wxss', /\.section,\s*\.contact-card\s*\{[^}]*border-radius:\s*16px/, 'about card radius 16'],
  ['miniprogram/package-about/pages/privacy/privacy.wxss', /\.section,\s*\.contact-card,\s*\.footer-section\s*\{[^}]*border-radius:\s*16px/, 'privacy card radius 16']
];
OVERRIDE_CHECKS.forEach(function (row) { ok(row[2], row[1].test(read(row[0]))); });
ok('recommend page header uses sd-page-head/title/sub', idxWxml.length > 0 && readMp('pages/recommend/recommend.wxml').indexOf('sd-page-head') >= 0 && readMp('pages/recommend/recommend.wxml').indexOf('sd-page-title') >= 0 && readMp('pages/recommend/recommend.wxml').indexOf('sd-page-sub') >= 0);
ok('frontier.wxss keeps grad-hero and soft-blue contracts', readMp('pages/frontier/frontier.wxss').indexOf('var(--q-grad-hero)') >= 0 && /q-weekly::after\s*\{[^}]*top:\s*-10px/.test(readMp('pages/frontier/frontier.wxss')) && /@media\s*\(max-width:\s*340px\)[\s\S]*\.lens\s*\{[^}]*min-height:\s*44px/.test(readMp('pages/frontier/frontier.wxss')));
ok('board/region-toggle use whitelist literals only', !/var\(--q-/.test(readMp('components/board/board.wxss')) && !/var\(--q-/.test(readMp('components/region-toggle/region-toggle.wxss')) && /#E4EEF1/.test(readMp('components/board/board.wxss')) && /#225E8E/.test(readMp('components/board/board.wxss')) && /border-color:\s*#6E878E/.test(readMp('components/region-toggle/region-toggle.wxss')) && /min-height:\s*44px|height:\s*44px/.test(readMp('components/region-toggle/region-toggle.wxss')));
ok('radar WXML classes avoid forbidden words', radarClassIssues(readMp('package-radar/pages/radar/radar.wxml')).length === 0, radarClassIssues(readMp('package-radar/pages/radar/radar.wxml')).join(','));

// ---------- 6) platform + class coverage + handlers ----------
const MP_STYLES = [
  'miniprogram/app.wxss',
  'miniprogram/pages/frontier/frontier.wxss', 'miniprogram/pages/recommend/recommend.wxss', 'miniprogram/pages/mine/mine.wxss', 'miniprogram/pages/detail/detail.wxss',
  'miniprogram/styles/model-landing.wxss', 'miniprogram/styles/board-page.wxss', 'miniprogram/components/board/board.wxss', 'miniprogram/components/region-toggle/region-toggle.wxss',
  'miniprogram/package-frontier/styles/frontier.wxss', 'miniprogram/package-radar/pages/radar/radar.wxss',
  'miniprogram/pages/compare/compare.wxss', 'miniprogram/pages/calculator/calculator.wxss', 'miniprogram/pages/budget/budget.wxss', 'miniprogram/pages/methodology/methodology.wxss',
  'miniprogram/package-about/pages/about/about.wxss', 'miniprogram/package-about/pages/privacy/privacy.wxss'
];
const allCss = MP_STYLES.map(read).join('\n');
ok('covered WXSS no backdrop-filter/@font-face/url(/svg data', !/backdrop-filter|@font-face|url\(|data:image\/svg/i.test(allCss));
ok('covered WXSS no hidden compliance styles', !hiddenStyles(allCss));
const COVER = [
  ['miniprogram/pages/index/index.wxml', ['miniprogram/pages/index/index.wxss', 'miniprogram/app.wxss']],
  ['miniprogram/pages/frontier/frontier.wxml', ['miniprogram/pages/frontier/frontier.wxss', 'miniprogram/app.wxss']],
  ['miniprogram/pages/recommend/recommend.wxml', ['miniprogram/pages/recommend/recommend.wxss', 'miniprogram/components/region-toggle/region-toggle.wxss', 'miniprogram/app.wxss']],
  ['miniprogram/pages/mine/mine.wxml', ['miniprogram/pages/mine/mine.wxss', 'miniprogram/app.wxss']],
  ['miniprogram/pages/detail/detail.wxml', ['miniprogram/pages/detail/detail.wxss', 'miniprogram/app.wxss']],
  ['miniprogram/templates/model-landing.wxml', ['miniprogram/styles/model-landing.wxss', 'miniprogram/app.wxss']],
  ['miniprogram/components/board/board.wxml', ['miniprogram/components/board/board.wxss', 'miniprogram/app.wxss']],
  ['miniprogram/components/region-toggle/region-toggle.wxml', ['miniprogram/components/region-toggle/region-toggle.wxss']],
  ['miniprogram/package-frontier/pages/event/event.wxml', ['miniprogram/package-frontier/styles/frontier.wxss', 'miniprogram/app.wxss']],
  ['miniprogram/package-frontier/pages/product/product.wxml', ['miniprogram/package-frontier/styles/frontier.wxss', 'miniprogram/app.wxss']],
  ['miniprogram/package-frontier/pages/search/search.wxml', ['miniprogram/package-frontier/styles/frontier.wxss', 'miniprogram/app.wxss']],
  ['miniprogram/package-frontier/pages/weekly/weekly.wxml', ['miniprogram/package-frontier/styles/frontier.wxss', 'miniprogram/app.wxss']],
  ['miniprogram/package-radar/pages/radar/radar.wxml', ['miniprogram/package-radar/pages/radar/radar.wxss', 'miniprogram/app.wxss']],
  ['miniprogram/pages/board-coding/board-coding.wxml', ['miniprogram/styles/board-page.wxss', 'miniprogram/components/board/board.wxss', 'miniprogram/app.wxss']],
  ['miniprogram/pages/board-image/board-image.wxml', ['miniprogram/styles/board-page.wxss', 'miniprogram/components/board/board.wxss', 'miniprogram/app.wxss']],
  ['miniprogram/pages/board-cn/board-cn.wxml', ['miniprogram/styles/board-page.wxss', 'miniprogram/components/board/board.wxss', 'miniprogram/app.wxss']],
  ['miniprogram/pages/scene-video/scene-video.wxml', ['miniprogram/styles/board-page.wxss', 'miniprogram/components/board/board.wxss', 'miniprogram/app.wxss']],
  ['miniprogram/pages/scene-writing/scene-writing.wxml', ['miniprogram/styles/board-page.wxss', 'miniprogram/components/board/board.wxss', 'miniprogram/app.wxss']],
  ['miniprogram/pages/scene-vision/scene-vision.wxml', ['miniprogram/styles/board-page.wxss', 'miniprogram/components/board/board.wxss', 'miniprogram/app.wxss']],
  ['miniprogram/pages/scene-agent/scene-agent.wxml', ['miniprogram/styles/board-page.wxss', 'miniprogram/components/board/board.wxss', 'miniprogram/app.wxss']],
  ['miniprogram/pages/compare/compare.wxml', ['miniprogram/pages/compare/compare.wxss', 'miniprogram/app.wxss']],
  ['miniprogram/pages/calculator/calculator.wxml', ['miniprogram/pages/calculator/calculator.wxss', 'miniprogram/app.wxss']],
  ['miniprogram/pages/budget/budget.wxml', ['miniprogram/pages/budget/budget.wxss', 'miniprogram/app.wxss']],
  ['miniprogram/pages/methodology/methodology.wxml', ['miniprogram/pages/methodology/methodology.wxss', 'miniprogram/app.wxss']],
  ['miniprogram/package-about/pages/about/about.wxml', ['miniprogram/package-about/pages/about/about.wxss', 'miniprogram/app.wxss']],
  ['miniprogram/package-about/pages/privacy/privacy.wxml', ['miniprogram/package-about/pages/privacy/privacy.wxss', 'miniprogram/app.wxss']]
];
const wxmlUnion = COVER.map(function (r) { return read(r[0]); }).join('\n');
ok('covered WXML no <svg>/backdrop-filter/external URL/web-view/network APIs', !unsafeMarkup(wxmlUnion));
ok('index WXML no emoji', !hasEmoji(idxWxml));
COVER.forEach(function (row) {
  const wxml = read(row[0]);
  ok('WXML balance ' + row[0], tagBalance(wxml));
  const badTags = tagIssues(wxml);
  ok('WXML tags ' + row[0], badTags.length === 0, badTags.join(', '));
  const allowedCss = row[1].map(read).join('\n');
  const missing = classCoverageMissing(wxml, allowedCss);
  ok('class coverage ' + row[0], missing.length === 0, missing.slice(0, 8).join(', '));
  const js = row[0].replace(/\.wxml$/, '.js');
  if (fs.existsSync(path.join(ROOT, js)) && row[0].indexOf('templates/') < 0) {
    let jsText = read(js);
    if (/utils\/board-page\.js/.test(jsText)) jsText += '\n' + read('miniprogram/utils/board-page.js');
    const missingH = handlersIn(wxml).filter(function (h) { return !hasHandler(jsText, h); });
    ok('handlers ' + row[0], missingH.length === 0, missingH.slice(0, 6).join(', '));
  }
});

// ---------- 7) self-test ----------
(function selfTest() {
  ok('self-test svg/backdrop/url', unsafeMarkup('<svg></svg>') && unsafeMarkup('backdrop-filter: blur(2px)') && unsafeMarkup('https://x.com') && !unsafeMarkup('<view>ok</view>'));
  ok('self-test hidden regex catches display none but not opacity .06', hiddenStyles('display: none;') && hiddenStyles('opacity:0;') && !hiddenStyles('opacity: .06;'));
  ok('self-test hero allowlist rejects ink/muted', heroBadColors('.today-name { color: var(--q-muted); }').length === 1 && heroBadColors('.today-name { color: var(--q-on-blue); }').length === 0);
  ok('self-test invalid WXML tags caught', tagIssues('<view><b>x</b><small>y</small></view>').join(',') === 'b,small' && tagIssues('<view><text>x</text></view>').length === 0);
  ok('self-test emoji caught', hasEmoji('ok 😀') && !hasEmoji('ok ★ › ≈'));
  ok('self-test class coverage missing caught', classCoverageMissing('<view class="a missing"></view>', '.a{color:var(--q-ink);}').join(',') === 'missing');
  ok('self-test sd contract missing caught', sdContractIssues('.sd-card{border-radius:20px;}').length > 0 && sdContractIssues(appCss).length === 0);
  ok('self-test 44px helper', heightAtLeast('.x{min-height:44px;}', '.x', 44) && !heightAtLeast('.x{height:30px;}', '.x', 44));
  ok('self-test radar forbidden class caught', radarClassIssues('<view class="app top"></view>').length === 2 && radarClassIssues(readMp('package-radar/pages/radar/radar.wxml')).length === 0);
  ok('self-test class extraction finds dynamic + static', staticClasses('<view class="a b {{x ? \'c\' : \'\'}}"></view>').join(',').indexOf('a') >= 0 && staticClasses('<view class="a b {{x ? \'c\' : \'\'}}"></view>').join(',').indexOf('c') >= 0);
})();

if (fail) { console.error('SUPERDESIGN_UI_CHECK_FAILED ' + fail + '/' + total); process.exit(1); }
console.log('SUPERDESIGN_UI_CHECK_OK ' + total + ' checks');
