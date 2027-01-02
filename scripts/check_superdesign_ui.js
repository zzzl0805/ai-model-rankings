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
    if (!c || c.indexOf('var(') < 0) return;
    if (sel === '.today-delta.down' && /var\(--q-red-soft\)/.test(c)) return;
    if (!allowed.test(c)) bad.push(sel + '=' + c);
  });
  return bad;
}
function classCoverageMissing(wxml, cssText) {
  const allowed = cfgClasses(cssText);
  return staticClasses(wxml).filter(function (c) { return !allowed.has(c); });
}
function sdContractIssues(css) {
  const m = lastDecls(css, /^\.sd-[a-z-]+(?: \.sd-[a-z-]+)?$/);
  const issues = [];
  function need(sel, fn, label) { if (!m[sel] || !fn(m[sel])) issues.push(sel + ':' + label); }
  need('.sd-card', d => /var\(--q-surface\)/.test(d.background || '') && /1px solid var\(--q-line\)/.test(d.border || '') && /14px/.test(d['border-radius'] || '') && /var\(--q-card-shadow\)/.test(d['box-shadow'] || ''), 'card exact');
  need('.sd-hero-card', d => /var\(--q-blue-active\)/.test(d.background || '') && /var\(--q-on-blue\)/.test(d.color || '') && /16px/.test(d['border-radius'] || '') && /var\(--q-blue-border\)/.test(d.border || ''), 'hero exact');
  need('.sd-pill', d => /44px/.test(d['min-height'] || '') && /transparent/.test(d.background || ''), 'pill outer 44');
  need('.sd-pill-inner', d => /32px/.test(d.height || '') && /999px/.test(d['border-radius'] || '') && /var\(--q-control\)/.test(d.border || ''), 'pill inner 32');
  need('.sd-pill-on .sd-pill-inner', d => /var\(--q-blue-active\)/.test(d.background || '') && /var\(--q-on-blue\)/.test(d.color || ''), 'pill-on solid inner');
  need('.sd-seg-item', d => /44px/.test(d['min-height'] || ''), 'seg outer 44');
  need('.sd-seg-item-inner', d => /32px/.test(d.height || ''), 'seg inner 32');
  need('.sd-seg-on .sd-seg-item-inner', d => /var\(--q-control\)/.test(d['border-color'] || ''), 'seg-on inner control');
  need('.sd-rank-badge', d => /border-box/.test(d['box-sizing'] || '') && /22px/.test(d['min-width'] || '') && /22px/.test(d.height || ''), 'badge 22');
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
  const pc = lastDecls(idxCss, /^\.p-cta$/);
  ok('index curated CTA accent solid 44', /var\(--q-lin-accent\)/.test((pc['.p-cta'] || {}).background || '') && /var\(--q-lin-on-accent\)/.test((pc['.p-cta'] || {}).color || '') && /44px/.test((pc['.p-cta'] || {})['min-height'] || ''));
  const detCss = readMp('pages/detail/detail.wxss');
  const dm = lastDecls(detCss, /^\.hero( |$)/);
  ok('detail .hero dark card', /var\(--q-blue-active\)/.test((dm['.hero'] || {}).background || '') && /var\(--q-on-blue\)/.test((dm['.hero'] || {}).color || ''));
  ok('detail hero children allowlisted', /var\(--q-blue-soft\)/.test((dm['.hero .hero-kicker'] || {}).color || '') && /var\(--q-on-blue\)/.test((dm['.hero .hero-title'] || {}).color || '') && /var\(--q-blue-soft\)/.test((dm['.hero .hero-meta'] || {}).color || '') && /var\(--q-blue-active\)/.test((dm['.hero .hero-pending'] || {}).color || '') && /var\(--q-green-soft\)/.test((dm['.hero .hero-pending'] || {}).background || ''));
})();

// ---------- 4) index structure / touch / 320 ----------
const idxWxml = readMp('pages/index/index.wxml');
const idxCss = readMp('pages/index/index.wxss');
(function indexChecks() {
  ['curated-head','p-main','p-alt','p-row','p-cta','curated-entry','full-head','back-btn','searchinline','filtercap','cat-row','cat-scroll','cat-tab','morebtn','scope-row','dim-btn','row-meta','meta-fixed','meta-tail','row-right','insight-card','scenerail','poster-btn','lin-mark'].forEach(function (c) {
    ok('index uses .' + c, idxWxml.indexOf(c) >= 0);
  });
  ok('index drops old pill/podium/seg/editorial hero', !/sd-podium|sd-rank-badge|cat-chip|sd-seg-item|sd-pill|sd-hero-card|<view class="today/.test(idxWxml));
  ok('index curated/secondary structure required fields', idxWxml.indexOf('curatedPicks.primary.baseName') >= 0 && idxWxml.indexOf('curatedPicks.global') >= 0 && idxWxml.indexOf('curatedPicks.coding') >= 0 && idxWxml.indexOf('overview.top.name') >= 0 && idxWxml.indexOf('overview.top.value') >= 0 && idxWxml.indexOf('overview.top.delta') >= 0 && idxWxml.indexOf('overview.up.name') >= 0 && idxWxml.indexOf('overview.third.name') >= 0 && idxWxml.indexOf('activeCategoryName') >= 0 && idxWxml.indexOf('activeDimensionName') >= 0 && idxWxml.indexOf('bestPlac') < 0);
  ok('index v2.24 secondary chevrons inside r-k (2x) + CSS', (idxWxml.match(/<text class="r-k">[\s\S]*?<text class="r-arrow" aria-hidden="true"> ›<\/text><\/text>/g) || []).length === 2 && /\.r-arrow\{font-size:12px;line-height:16px;color:var\(--q-muted\);\}/.test(idxCss) && idxWxml.indexOf('<view class="r-right">') >= 0);
  ok('index v2.23 IA dedupe copy + context', idxWxml.indexOf('人民币价格 · 官网与代理价 · 分榜标注') >= 0 && idxWxml.indexOf('全部 {{curatedPicks.totalCategories}} 类目 · 搜索与筛选') >= 0 && idxWxml.indexOf("activeCategoryName + ' · ' + activeDimensionName") >= 0 && idxWxml.indexOf('agentActive ? \'候选模型\'') >= 0 && idxWxml.indexOf('{{activeDimensionName}}维度') >= 0 && idxWxml.indexOf('{{activeCategoryName}} · {{activeDimensionName}}维度') < 0 && idxWxml.indexOf("aria-label=\"{{searchMode || agentActive ? '筛选' : '选择榜单与维度'}}\"") >= 0 && idxCss.slice(idxCss.lastIndexOf('@media')).indexOf('.list-head-left{flex-wrap:wrap;row-gap:2px;}') >= 0);
  ok('index no 官方公开价格 copy', !/官方公开价格/.test(idxWxml) && !/官方公开价格/.test(readMp('pages/index/index.js')));
  ok('index no display:none / hidden compliance styles', !hiddenStyles(idxCss));
  ok('index curated footnote fixed copy', idxWxml.indexOf('各榜独立计分，Elo 不可跨榜比较；人民币优先，美元价 ≈ 折算；代理价已标，以官网为准。') >= 0);
  ok('index list branch wx:elif adjacent', /wx:elif="\{\{displayModels\.length===0 && !\(searchMode && searchScenes\.length\)\}\}"[\s\S]*?<block wx:elif="\{\{displayModels\.length\}\}">/.test(idxWxml));
  const d = lastDecls(idxCss, /^\.(cat-tab|cat-scroll|filtercap|searchinline|search-clear|morebtn|dim-btn|dim-btn::after|scope-row|scenerail-link|load-more|row|search-chip|search-chip::after|lin-search|curated-entry|back-btn|poster-btn|p-cta|p-main)$/);
  ok('index controls: 44 CTA/nav + compact scope 36/dim 30 hit 44', /44px/.test((d['.cat-tab'] || {}).height || '') && /44px/.test((d['.cat-scroll'] || {}).height || '') && /44px/.test((d['.filtercap'] || {}).width || '') && /44px/.test((d['.filtercap'] || {}).height || '') && /44px/.test((d['.searchinline'] || {}).height || '') && /44px/.test((d['.search-clear'] || {})['min-width'] || '') && /44px/.test((d['.morebtn'] || {}).height || '') && /30px/.test((d['.dim-btn'] || {}).height || '') && /-8px/.test((d['.dim-btn::after'] || {}).top || '') && /-8px/.test((d['.dim-btn::after'] || {}).bottom || '') && /36px/.test((d['.scope-row'] || {}).height || '') && /44px/.test((d['.scenerail-link'] || {}).height || '') && /44px/.test((d['.load-more'] || {})['min-height'] || '') && /62px/.test((d['.row'] || {})['min-height'] || '') && /44px/.test((d['.lin-search'] || {}).width || '') && /44px/.test((d['.curated-entry'] || {})['min-height'] || '') && /44px/.test((d['.back-btn'] || {})['min-height'] || '') && /44px/.test((d['.poster-btn'] || {})['min-width'] || '') && /44px/.test((d['.p-cta'] || {})['min-height'] || ''));
  const selD = lastDecls(idxCss, /^\.(curated-select|select-title|select-actions|select-btn|select-primary)$/);
  ok('index domestic selection entry compact 44 + ellipsis', /44px/.test((selD['.select-btn'] || {}).height || '') && /44px/.test((selD['.select-btn'] || {})['min-height'] || '') && /var\(--q-blue-border\)/.test((selD['.select-primary'] || {})['border-color'] || '') && /var\(--q-blue-soft\)/.test((selD['.select-primary'] || {}).background || '') && /ellipsis/.test((selD['.select-title'] || {})['text-overflow'] || '') && /var\(--q-control\)/.test((selD['.select-btn'] || {}).border || '') && idxWxml.indexOf('class="curated-select"') >= 0 && idxWxml.indexOf('onGoBudget') >= 0 && idxWxml.indexOf('onGoRecommend') >= 0);
  ok('index search-chip 44 + after hit expansion', /44px/.test((d['.search-chip'] || {})['min-height'] || '') && /-6px/.test((d['.search-chip::after'] || {}).top || ''));
  const last320 = idxCss.slice(idxCss.lastIndexOf('@media'));
  ok('index 320 last media overrides base', /@media\s*\(max-width:\s*340px\)/.test(last320) && /\.filterrow\s*\{[^}]*flex-wrap:\s*nowrap/.test(last320) && /\.searchinline\s*\{[^}]*order:\s*0/.test(last320) && /\.row-meta\s*\{[^}]*flex-wrap:\s*wrap/.test(last320) && /\.meta-tail\s*\{[^}]*flex:\s*1 1 100%/.test(last320) && /\.r-meta\s*\{[^}]*flex-wrap:\s*wrap/.test(last320));
  ok('index hover-class styles exist', ['.row-hover','.btn-hover','.tab-hover','.load-hover'].every(function (x) { return idxCss.indexOf(x) >= 0; }));
  const aux = lastDecls(idxCss, /^\.(more-chip|search-scene|sheet-done|sheet-item)$/);
  ok('index sheet/search/chip 44px real boxes', /44px/.test((aux['.more-chip'] || {})['min-height'] || '') && /44px/.test((aux['.search-scene'] || {})['min-height'] || '') && /44px/.test((aux['.sheet-done'] || {})['min-height'] || '') && /44px/.test((aux['.sheet-item'] || {})['min-height'] || ''));
  ok('index 320 scope single line + p-name clamp + weak price', /\.scope-row\s*\{[^}]*height:\s*36px/.test(idxCss) && /\.p-main\s*\{[^}]*box-shadow:\s*none/.test(idxCss) && /\.p-name\s*\{[^}]*-webkit-line-clamp:\s*2/.test(idxCss) && /\.p-name\s*\{[^}]*white-space:\s*normal/.test(idxCss) && /\.p-price-v\.weak/.test(idxCss));
  ok('index Linear light flat tokens + no gradient in page CSS', /\.p-main\s*\{[^}]*background:\s*var\(--q-lin-surface-2\)/.test(idxCss) && /\.page\s*\{[^}]*--q-bg:\s*var\(--q-lin-canvas\)/.test(idxCss) && !/linear-gradient/.test(idxCss) && /\.p-tag-dot\s*\{[^}]*var\(--q-lin-accent\)/.test(idxCss) && /\.lin-bar\s*\{[^}]*var\(--q-lin-mark\)/.test(idxCss));
  ok('index 320 meta tail wraps + r-meta fix protected', /\.row-meta\s*\{[^}]*flex-wrap:\s*wrap/.test(last320) && /\.meta-tail\s*\{[^}]*flex:\s*1 1 100%/.test(last320) && /\.r-meta-fix\s*\{[^}]*flex-shrink:\s*0/.test(idxCss) && /\.r-meta-fix\s*\{[^}]*white-space:\s*normal/.test(last320));
  ok('index WXML tags no i/b/small + no inline hex', tagIssues(idxWxml).length === 0 && !/#[0-9A-Fa-f]{3,8}/.test(idxWxml));
  ok('index region-toggle linear/aria + secondary 44', /<region-toggle linear="\{\{true\}\}"/.test(idxWxml) && /aria-checked/.test(readMp('components/region-toggle/region-toggle.wxml')) && /\.region-toggle--linear/.test(readMp('components/region-toggle/region-toggle.wxss')) && /\.rt-item\s*\{[^}]*height:\s*44px/.test(readMp('components/region-toggle/region-toggle.wxss')));
  ok('index aria labels present', /aria-label="搜索模型"/.test(idxWxml) && /aria-label="返回精选"/.test(idxWxml) && /aria-label="生成分享图"/.test(idxWxml) && /aria-label="\{\{lastUpdated\}\} 快照"/.test(idxWxml));
  const idxJson = JSON.parse(readMp('pages/index/index.json'));
  ok('index.json light shell', idxJson.navigationBarTextStyle === 'black' && idxJson.navigationBarBackgroundColor === '#F7F8FA' && idxJson.backgroundColor === '#F7F8FA' && idxJson.backgroundTextStyle === 'dark' && idxJson.backgroundColorTop === '#F7F8FA' && idxJson.backgroundColorBottom === '#F7F8FA');
})();

ok('model-landing hero CTA structure', idxWxml.length > 0 && /hero-cta/.test(readMp('templates/model-landing.wxml')) && /hero-cta-primary/.test(readMp('templates/model-landing.wxml')) && /hero-cta-sec/.test(readMp('templates/model-landing.wxml')) && /bindtap="goDetail"/.test(readMp('templates/model-landing.wxml')) && /bindtap="goHome"/.test(readMp('templates/model-landing.wxml')));
ok('model-landing hero CTA 44px hit + tonal border control', /height:\s*44px/.test(readMp('styles/model-landing.wxss')) && /hero-cta-sec \.hero-cta-inner[^{]*\{[^}]*var\(--q-control\)/.test(readMp('styles/model-landing.wxss')) && /hero-cta-primary \.hero-cta-inner[^{]*\{[^}]*var\(--q-blue\)/.test(readMp('styles/model-landing.wxss')));
ok('model-landing single solid-blue CTA (bottom .cta tonal)', /hero-cta-primary \.hero-cta-inner\s*\{[^}]*background:\s*var\(--q-blue\)/.test(readMp('styles/model-landing.wxss')) && /\.cta\s*\{[^}]*background:\s*var\(--q-blue-soft\)/.test(readMp('styles/model-landing.wxss')) && /\.cta\s*\{[^}]*border:\s*1px solid var\(--q-control\)/.test(readMp('styles/model-landing.wxss')));

// ---------- 5) per-page coverage + declarations ----------
const OVERRIDE_CHECKS = [
  ['miniprogram/pages/frontier/frontier.wxss', /\.lead-card[^{]*\{[^}]*border-radius:\s*14px/, 'frontier lead-card radius 14'],
  ['miniprogram/pages/recommend/recommend.wxss', /\.scene-card[^{]*\{[^}]*border-radius:\s*14px/, 'recommend scene-card radius 14'],
  ['miniprogram/pages/mine/mine.wxss', /\.sub-section[^{]*\{[^}]*border-radius:\s*14px/, 'mine sub-section radius 14'],
  ['miniprogram/pages/detail/detail.wxss', /\.card\s*\{[^}]*border-radius:\s*14px/, 'detail card radius 14'],
  ['miniprogram/styles/model-landing.wxss', /\.card\s*\{[^}]*border-radius:\s*14px/, 'model-landing card radius 14'],
  ['miniprogram/styles/board-page.wxss', /\.scene-body\s*\{[^}]*border-radius:\s*14px/, 'board-page scene-body radius 14'],
  ['miniprogram/components/board/board.wxss', /\.board\s*\{[^}]*border-radius:\s*14px/, 'board component radius 14'],
  ['miniprogram/package-frontier/styles/frontier.wxss', /\.article,\s*\.section\s*\{[^}]*border-radius:\s*14px/, 'package-frontier card radius 14'],
  ['miniprogram/package-radar/pages/radar/radar.wxss', /\.chip,\s*\.sort-chip,\s*\.empty-reset\s*\{[^}]*min-height:\s*44px/, 'radar controls 44px'],
  ['miniprogram/pages/compare/compare.wxss', /\.card,\s*\.group-card\s*\{[^}]*border-radius:\s*14px/, 'compare card radius 14'],
  ['miniprogram/pages/calculator/calculator.wxss', /\.card,\s*\.custom-card[^{]*\{[^}]*border-radius:\s*14px/, 'calculator card radius 14'],
  ['miniprogram/pages/budget/budget.wxss', /\.card,\s*\.anchor-card[^{]*\{[^}]*border-radius:\s*14px/, 'budget card radius 14'],
  ['miniprogram/pages/methodology/methodology.wxss', /\.card,\s*\.section\s*\{[^}]*border-radius:\s*14px/, 'methodology card radius 14'],
  ['miniprogram/package-about/pages/about/about.wxss', /\.section,\s*\.contact-card\s*\{[^}]*border-radius:\s*14px/, 'about card radius 14'],
  ['miniprogram/package-about/pages/privacy/privacy.wxss', /\.section,\s*\.contact-card,\s*\.footer-section\s*\{[^}]*border-radius:\s*14px/, 'privacy card radius 14']
];
OVERRIDE_CHECKS.forEach(function (row) { ok(row[2], row[1].test(read(row[0]))); });
ok('recommend page header uses sd-page-head/title/sub', idxWxml.length > 0 && readMp('pages/recommend/recommend.wxml').indexOf('sd-page-head') >= 0 && readMp('pages/recommend/recommend.wxml').indexOf('sd-page-title') >= 0 && readMp('pages/recommend/recommend.wxml').indexOf('sd-page-sub') >= 0);
ok('frontier.wxss Linear Light remap + seg/filter/sheet 44 contracts', /(?:^|\n)\s*\.page\s*\{[^}]*--q-bg:\s*var\(--q-lin-canvas\)/.test(readMp('pages/frontier/frontier.wxss')) && /--q-grad-hero:\s*var\(--q-lin-canvas\)/.test(readMp('pages/frontier/frontier.wxss')) && /--q-card-shadow:\s*none/.test(readMp('pages/frontier/frontier.wxss')) && /q-weekly::after\s*\{[^}]*top:\s*-10px/.test(readMp('pages/frontier/frontier.wxss')) && /\.segrow\{min-height:36px;/.test(readMp('pages/frontier/frontier.wxss')) && /\.filterbtn\{[^}]*height:28px/.test(readMp('pages/frontier/frontier.wxss')) && /\.filterbtn::after\{[^}]*top:-9px;bottom:-9px;\}/.test(readMp('pages/frontier/frontier.wxss')) && /\.sheet-item\{[^}]*min-height:44px/.test(readMp('pages/frontier/frontier.wxss')) && /\.sheet-toggle\{[^}]*min-height:44px/.test(readMp('pages/frontier/frontier.wxss')) && /@media \(max-width: 340px\)\{\s*\.segrow\{flex-direction:row;/.test(readMp('pages/frontier/frontier.wxss')) && !/\.lens\{/.test(readMp('pages/frontier/frontier.wxss')) && !/\.pillrow\{/.test(readMp('pages/frontier/frontier.wxss')));
ok('board/region-toggle use whitelist literals only', !/var\(--q-/.test(readMp('components/board/board.wxss')) && !/var\(--q-/.test(readMp('components/region-toggle/region-toggle.wxss')) && /#E4EEF1/.test(readMp('components/board/board.wxss')) && /#225E8E/.test(readMp('components/board/board.wxss')) && /border-color:\s*#6E878E/.test(readMp('components/region-toggle/region-toggle.wxss')) && /min-height:\s*44px|height:\s*44px/.test(readMp('components/region-toggle/region-toggle.wxss')));
ok('radar WXML classes avoid forbidden words', radarClassIssues(readMp('package-radar/pages/radar/radar.wxml')).length === 0, radarClassIssues(readMp('package-radar/pages/radar/radar.wxml')).join(','));

// ---------- 6) platform + class coverage + handlers ----------
const MP_STYLES = [
  'miniprogram/app.wxss',
  'miniprogram/pages/frontier/frontier.wxss', 'miniprogram/pages/recommend/recommend.wxss', 'miniprogram/pages/mine/mine.wxss', 'miniprogram/pages/detail/detail.wxss',
  'miniprogram/styles/model-landing.wxss', 'miniprogram/styles/board-page.wxss', 'miniprogram/components/board/board.wxss', 'miniprogram/components/region-toggle/region-toggle.wxss',
  'miniprogram/package-frontier/styles/frontier.wxss', 'miniprogram/package-frontier/pages/lead/lead.wxss', 'miniprogram/package-radar/pages/radar/radar.wxss',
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
  ['miniprogram/package-frontier/pages/lead/lead.wxml', ['miniprogram/package-frontier/pages/lead/lead.wxss', 'miniprogram/app.wxss']],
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
  ok('self-test hero delta down allows red-soft only', heroBadColors('.today-delta.down { color: var(--q-red-soft); }').length === 0 && heroBadColors('.today-name { color: var(--q-red-soft); }').length === 1);
ok('self-test sd contract missing caught', sdContractIssues('.sd-card{border-radius:20px;}').length > 0 && sdContractIssues(appCss).length === 0);
  ok('self-test 44px helper', heightAtLeast('.x{min-height:44px;}', '.x', 44) && !heightAtLeast('.x{height:30px;}', '.x', 44));
  ok('self-test radar forbidden class caught', radarClassIssues('<view class="app top"></view>').length === 2 && radarClassIssues(readMp('package-radar/pages/radar/radar.wxml')).length === 0);
  ok('self-test class extraction finds dynamic + static', staticClasses('<view class="a b {{x ? \'c\' : \'\'}}"></view>').join(',').indexOf('a') >= 0 && staticClasses('<view class="a b {{x ? \'c\' : \'\'}}"></view>').join(',').indexOf('c') >= 0);
})();

if (fail) { console.error('SUPERDESIGN_UI_CHECK_FAILED ' + fail + '/' + total); process.exit(1); }
console.log('SUPERDESIGN_UI_CHECK_OK ' + total + ' checks');
