#!/usr/bin/env node
'use strict';
/*
 * v2.22 技能证据门禁（L1+ 产品/UI/发布改动）
 * 用法：
 *   node scripts/check_skill_evidence.js <version>   # 发布前严格门禁
 *   node scripts/check_skill_evidence.js --contract  # 校验路由/模板/门禁接线存在
 *   node scripts/check_skill_evidence.js --self-test # fixture 自测
 * 规则：
 *  - feature 文档必须含 product-lead 路由：主导技能 + 本次启用技能（含 product-change-loop）
 *  - 本次启用 role-ui-designer 时必须有 ui-design-system 且 reports/ui-qa/v<major.minor>.json 合格
 *  - review 文档无 pending/running，且 Post-review 段含 pass/通过
 *  - feature 的「技能证据」段覆盖本次启用技能
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');

function normVersion(v) {
  const s = String(v || '').replace(/^v/i, '').trim();
  const m = s.match(/^(\d+)\.(\d+)/);
  if (!m) return null;
  return { full: 'v' + s, key: 'v' + m[1] + '.' + m[2] };
}
function listMd(dir) {
  try { return fs.readdirSync(dir).filter(function (f) { return /\.md$/.test(f); }); } catch (e) { return []; }
}
function findVersionDoc(root, sub, ver) {
  const dir = path.join(root, sub);
  const files = listMd(dir);
  const full = ver.full + '-', key = ver.key + '-';
  const exact = files.filter(function (f) { return f.indexOf(full) === 0; })[0];
  if (exact) return path.join(dir, exact);
  // 仅 x.y.0 允许复用 vX.Y-*.md；补丁版本必须有自己的文档，防止 2.22.1 复用 2.22.0 证据
  if (/\.0$/.test(ver.full.replace(/^v/, ''))) {
    const fam = files.filter(function (f) { return f.indexOf(key) === 0; })[0];
    if (fam) return path.join(dir, fam);
  }
  return null;
}
function parseSkills(line) {
  return String(line || '').replace(/[（(][^）)]*[）)]/g, '').replace(/`/g, '').split(/[,，、;；\s]+/).map(function (s) { return s.trim(); }).filter(function (s) { return /^[a-z][a-z0-9-]*$/i.test(s); });
}
const DOMAIN_TRIGGERS = [
  { skill: 'subscription-ops', re: /^miniprogram\/cloudfunctions\/subscription(?:\/|$)|^miniprogram\/utils\/subscription\.js$|^miniprogram\/cloudfunctions\/syncRankings(?:\/|$)|^scripts\/check_subscription_quota\.js$/ },
  { skill: 'ai-product-eval', re: /^miniprogram\/package-ai(?:\/|$)|^miniprogram\/utils\/agent-handoff\.js$|^pipeline\/frontier_auto(?:_state)?\.(?:py|json)$|^pipeline\/frontier_candidates\.json$|^pipeline\/frontier\.approved\.json$|^scripts\/build_ai_skill_data\.py$|^scripts\/check_ai_(skill|handoff)\.js$/ },
  { skill: 'landing-page-review', re: /^miniprogram\/templates\/model-landing\.wxml$|^miniprogram\/pages\/(board-|scene-)|^pipeline\/landing-pages/ },
  { skill: 'growth-experiment', re: /^pipeline\/growth(?:\/|_plan)|^pipeline\/apply_growth_plan\.py$/ }
];
function touchedPaths(feature) {
  const out = [];
  String(feature || '').split(/\r?\n/).forEach(function (line) {
    // 按分句判断否定/背景引用，避免“一句否定+一句只改”或“参考现状”误判
    line.split(/[，,；;。]/).forEach(function (clause) {
      if (/非目标|不涉及|跳过/.test(clause)) return;
      const negRe = /不新增|不调整|不删除|不修改|不改动|不要改|不会改|无需改|不动|不改|未改|no\s+change|not\s+touch/gi;
      const hasNeg = negRe.test(clause);
      const stripped = clause.replace(negRe, '');
      const hasPositive = /只改|仅改|只动|仅动|修改|新增|调整|替换|删除|实现|改为|改成|改动|(?<!不)改/.test(stripped);
      if (hasNeg && !hasPositive) return;
      if (/(参考|现状|背景|历史|例如)/.test(clause) && !hasPositive) return;
      const re = /(?:miniprogram|pipeline|scripts|tests)\/[A-Za-z0-9_./*-]+/g;
      let m;
      while ((m = re.exec(clause))) out.push(m[0].replace(/[.,;:)\]]+$/, ''));
    });
  });
  return out;
}
function isUiPath(p) {
  return /^miniprogram\/(pages|components|styles|templates|assets)\//.test(p) || /^miniprogram\/(app\.wxss|app\.json)$/.test(p) || /^miniprogram\/package-/.test(p);
}
function isUiDoc(feature, routeSkills) {
  if ((routeSkills || []).indexOf('role-ui-designer') >= 0) return true;
  return touchedPaths(feature).some(isUiPath);
}
function readJson(p) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return null; }
}
function checkVersion(root, version) {
  const errors = [];
  const ver = normVersion(version);
  if (!ver) return { ok: false, errors: ['invalid version: ' + version] };
  const featurePath = findVersionDoc(root, 'docs/features', ver);
  if (!featurePath) return { ok: false, errors: ['feature doc not found for ' + version + ' (expected docs/features/' + ver.key + '-*.md)'] };
  const feature = fs.readFileSync(featurePath, 'utf8');
  if (!/主导技能\s*[：:]\s*product-lead/.test(feature)) errors.push('feature route missing: 主导技能：product-lead');
  const routeMatch = feature.match(/本次启用技能\s*[：:]\s*([^\n]+)/);
  const routeSkills = parseSkills(routeMatch ? routeMatch[1] : '');
  if (!routeSkills.length) errors.push('feature route missing: 本次启用技能：...');
  if (routeSkills.length && routeSkills.indexOf('product-change-loop') < 0) errors.push('route must include product-change-loop');
  // 路径触发领域强制技能（只看非否定行的真实改动路径，不按全文关键词）
  const paths = touchedPaths(feature);
  const domainNeed = [];
  DOMAIN_TRIGGERS.forEach(function (t) {
    if (paths.some(function (p) { return t.re.test(p); })) {
      domainNeed.push(t.skill);
      if (routeSkills.indexOf(t.skill) < 0) errors.push('path requires skill: ' + t.skill);
    }
  });
  const uiDoc = isUiDoc(feature, routeSkills);
  if (uiDoc) {
    if (routeSkills.indexOf('role-ui-designer') < 0) errors.push('UI change requires route skill: role-ui-designer');
    if (routeSkills.indexOf('ui-design-system') < 0) errors.push('UI change requires route skill: ui-design-system');
  }
  const evMatch = feature.match(/^#+\s*0\.2\s*技能证据[^\n]*$/m);
  const evIdx = evMatch ? evMatch.index : -1;
  if (evIdx < 0) errors.push('feature missing ## 0.2 技能证据 section');
  else {
    const ev = feature.slice(evIdx);
    var needSkills = routeSkills.slice();
    domainNeed.forEach(function (sk) { if (needSkills.indexOf(sk) < 0) needSkills.push(sk); });
    if (uiDoc) ['role-ui-designer', 'ui-design-system'].forEach(function (sk) { if (needSkills.indexOf(sk) < 0) needSkills.push(sk); });
    needSkills.forEach(function (sk) { if (ev.indexOf(sk) < 0) errors.push('技能证据 missing skill: ' + sk); });
  }
  const reviewPath = findVersionDoc(root, 'docs/reviews', ver);
  if (!reviewPath) errors.push('review doc not found (expected docs/reviews/' + ver.key + '-*.md)');
  else {
    const review = fs.readFileSync(reviewPath, 'utf8');
    // 评审历史轮次可有 reject/no_go；以最终机器标记 `Post-review: pass` 为准，只拦截未完成行
    if (/^\s*\|.*\|\s*(pending|running|queued|waiting|in_progress|in[ _-]?progress|进行中|待返回)\s*\|/mi.test(review)) errors.push('review manifest has pending/running rows');
    const markers = Array.from(review.matchAll(/^[\s*\-]*Post-review:\s*(pass|fail)\b/gmi));
    const lastMarker = markers.length ? markers[markers.length - 1][1].toLowerCase() : '';
    if (lastMarker !== 'pass') errors.push('review final marker must be Post-review: pass (last=' + (lastMarker || 'none') + ')');
  }
  // v2.31 产品设计 Brief 流程：Gate 2 预检产物 + 固定审查行（所有级别）
  const artifactRel = 'reports/product-gates/' + ver.full + '.txt';
  let artifact = '';
  try { artifact = fs.readFileSync(path.join(root, artifactRel), 'utf8'); } catch (e) { artifact = ''; }
  const briefFieldRe = /^[ \t]*(?:>[ \t]*)?[-*]?[ \t]*产品设计 Brief[：:][ \t]*`?([^`\n]+\.md)`?[ \t]*$/mi;
  const featureBriefM = briefFieldRe.exec(feature);
  let featureBrief = '';
  if (!featureBriefM) errors.push('feature missing 产品设计 Brief path');
  else {
    featureBrief = featureBriefM[1].trim();
    if (!/^docs\/product\/[^/]+\.md$/.test(featureBrief)) errors.push('feature 产品设计 Brief path must be docs/product/*.md: ' + featureBrief);
    else if (!fs.existsSync(path.join(root, featureBrief))) errors.push('feature 产品设计 Brief file not found: ' + featureBrief);
  }
  if (!artifact) errors.push('missing Gate 2 preflight artifact: ' + artifactRel);
  else {
    const vnum = ver.full.replace(/^v/i, '');
    const okLine = new RegExp('^PRODUCT_GATES_OK\\s+v?' + vnum.replace(/\./g, '\\.') + '\\s+level=L[0-3]\\s*$', 'm').exec(artifact);
    if (!okLine) errors.push('preflight artifact missing PRODUCT_GATES_OK ' + vnum + ' level=L0-3');
    const bm = /^Brief:[ \t]*(.+?)[ \t]*$/m.exec(artifact);
    const fm = /^Feature:[ \t]*(.+?)[ \t]*$/m.exec(artifact);
    const cm = /^CheckedAt:[ \t]*(\d{4}-\d{2}-\d{2}T\S+)[ \t]*$/m.exec(artifact);
    const vm = /^Version:[ \t]*(v?[0-9.]+)[ \t]*$/m.exec(artifact);
    if (!bm) errors.push('preflight artifact missing Brief path');
    else {
      if (featureBrief && bm[1] !== featureBrief) errors.push('preflight artifact Brief path mismatch feature §0.4: ' + bm[1]);
      if (!/^docs\/product\/[^/]+\.md$/.test(bm[1])) errors.push('preflight artifact Brief path must be docs/product/*.md');
      else if (!fs.existsSync(path.join(root, bm[1]))) errors.push('preflight artifact Brief file not found: ' + bm[1]);
    }
    if (!fm) errors.push('preflight artifact missing Feature path');
    else if (fm[1] !== path.relative(root, featurePath).replace(/\\/g, '/')) errors.push('preflight artifact Feature path mismatch: ' + fm[1]);
    if (!cm) errors.push('preflight artifact missing ISO CheckedAt');
    if (!vm || vm[1].replace(/^v/i, '') !== vnum) errors.push('preflight artifact Version mismatch');
  }
  const vnum2 = ver.full.replace(/^v/i, '');
  const preflightRe = new RegExp('^[ \t]*(?:>[ \t]*)?[-*]?[ \t]*Gate 2 预检[：:][^\n]*PRODUCT_GATES_OK\\s+v?' + vnum2.replace(/\./g, '\\.') + '[^\n]*reports\\/product-gates\\/' + ver.full.replace(/\./g, '\\.') + '\\.txt', 'm');
  if (!preflightRe.test(feature)) errors.push('feature missing Gate 2 预检 record with PRODUCT_GATES_OK and artifact path');
  const reviewPathPre = findVersionDoc(root, 'docs/reviews', ver);
  if (reviewPathPre) {
    const rv = fs.readFileSync(reviewPathPre, 'utf8');
    if (!preflightRe.test(rv)) errors.push('review missing Gate 2 预检 record with PRODUCT_GATES_OK and artifact path');
    const bm = briefFieldRe.exec(rv);
    if (!bm) errors.push('review missing 产品设计 Brief path');
    else {
      const brel = bm[1].trim();
      if (!/^docs\/product\/[^/]+\.md$/.test(brel)) errors.push('review 产品设计 Brief path must be docs/product/*.md: ' + brel);
      else if (!fs.existsSync(path.join(root, brel))) errors.push('review 产品设计 Brief file not found: ' + brel);
      else if (featureBrief && brel !== featureBrief) errors.push('review 产品设计 Brief path mismatch feature §0.4');
    }
    const lineRe = function (label) { return new RegExp('^[ \\t]*(?:>[ \\t]*)?[-*]?[ \\t]*' + label + '[：:][ \\t]*([^\\n]*)$', 'mi'); };
    const dirM = lineRe('方向对齐审查').exec(rv);
    const niM = lineRe('非访谈验证审查').exec(rv);
    if (!dirM || dirM[1].replace(/[\s。，;；：:—\-]/g, '').length < 4) errors.push('review missing non-empty 方向对齐审查 line');
    if (!niM || niM[1].replace(/[\s。，;；：:—\-]/g, '').length < 4) errors.push('review missing non-empty 非访谈验证审查 line');
  }
  if (uiDoc) {
    const qaPath = path.join(root, 'reports/ui-qa', ver.key + '.json');
    const qa = readJson(qaPath);
    if (!qa) errors.push('missing/invalid ' + path.relative(root, qaPath));
    else {
      const skills = Array.isArray(qa.skills) ? qa.skills : [];
      ['role-ui-designer', 'ui-design-system'].forEach(function (sk) { if (skills.indexOf(sk) < 0) errors.push('ui-qa missing skill: ' + sk); });
      const vp = qa.viewports;
      const has390 = (Array.isArray(vp) ? vp : Object.keys(vp || {})).map(String).some(function (x) { return x.indexOf('390') >= 0; });
      const has320 = (Array.isArray(vp) ? vp : Object.keys(vp || {})).map(String).some(function (x) { return x.indexOf('320') >= 0; });
      if (!has390 || !has320) errors.push('ui-qa viewports must include 390 and 320');
      if (!Array.isArray(qa.screenshots) || !qa.screenshots.length) errors.push('ui-qa screenshots empty');
      if (!Array.isArray(qa.measurements) || !qa.measurements.length) errors.push('ui-qa measurements empty');
      if (!qa.contrast || (typeof qa.contrast === 'object' && !Object.keys(qa.contrast).length)) errors.push('ui-qa contrast empty');
      const g = qa.golden || {};
      if (['run', 'waiver'].indexOf(g.status) < 0) errors.push('ui-qa golden must be run or waiver (with reason)');
      if (g.status === 'waiver' && !g.reason) errors.push('ui-qa golden waiver requires reason');
      if (qa.postReview !== 'pass') errors.push('ui-qa postReview must be pass');
    }
  }
  return { ok: errors.length === 0, errors: errors, featurePath: featurePath, reviewPath: reviewPath, routeSkills: routeSkills };
}
function contractIssues(root) {
  const errors = [];
  function read(rel) { try { return fs.readFileSync(path.join(root, rel), 'utf8'); } catch (e) { return ''; } }
  const claude = read('CLAUDE.md');
  if (!/product-lead/.test(claude) || !/check_skill_evidence/.test(claude)) errors.push('CLAUDE.md missing skill route/evidence rule');
  if (!/role-ui-designer/.test(claude) || !/ui-design-system/.test(claude)) errors.push('CLAUDE.md missing mandatory UI skills');
  const tpl = read('docs/templates/feature.md');
  if (!/0\.1 技能路由/.test(tpl) || !/0\.2 技能证据/.test(tpl)) errors.push('feature template missing 0.1/0.2 skill sections');
  if (!/Gate 2 预检[：:]/.test(tpl)) errors.push('feature template missing Gate 2 preflight placeholder');
  const rvt = read('docs/templates/review.md');
  if (!/产品设计 Brief[：:]/.test(rvt) || !/Gate 2 预检[：:]/.test(rvt) || !/方向对齐审查[：:]/.test(rvt) || !/非访谈验证审查[：:]/.test(rvt)) errors.push('review template missing Brief/Gate2/fixed review lines');
  if (!read('.claude/skills/product-design-brief/SKILL.md')) errors.push('product-design-brief skill missing');
  const pl = read('.claude/skills/product-lead/SKILL.md');
  if (!/路由输出|本次启用技能/.test(pl)) errors.push('product-lead skill missing route output rule');
  const loop = read('.claude/skills/product-change-loop/SKILL.md');
  if (!/技能路由|check_skill_evidence/.test(loop)) errors.push('product-change-loop skill missing route/evidence rule');
  const sop = read('docs/ops/product-change-sop.md');
  if (!/check_skill_evidence/.test(sop)) errors.push('SOP missing check_skill_evidence');
  const rel = read('scripts/release.sh');
  if (!/run_step\s+check_skill_evidence\s+node\s+"\$ROOT\/scripts\/check_skill_evidence\.js"\s+"\$VERSION"/.test(rel)) errors.push('release.sh missing check_skill_evidence run_step gate');
  const cfg = readJson(path.join(root, 'testing/regression.config.json'));
  if (!cfg || !(cfg.suites || []).some(function (s) { return s.id === 'skill-evidence-contract'; })) errors.push('regression.config.json missing skill-evidence-contract suite');
  return errors;
}
function selfTest() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-evidence-'));
  function write(rel, body) { const p = path.join(root, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, body); }
  const PF_F = '\n- 产品设计 Brief：docs/product/2027-01-02-demo.md\n- Gate 2 预检：Gate 2 前运行 node scripts/check_product_gates.js 9.9.0 → PRODUCT_GATES_OK 9.9.0 level=L2（reports/product-gates/v9.9.0.txt）\n';
  const PF_R = '\n产品设计 Brief：docs/product/2027-01-02-demo.md\nGate 2 预检：Gate 2 前运行 node scripts/check_product_gates.js 9.9.0 → PRODUCT_GATES_OK 9.9.0 level=L2（reports/product-gates/v9.9.0.txt）\n方向对齐审查：产品专家判断/方案/取舍/验证已覆盖\n非访谈验证审查：仅使用现有数据与回归，不依赖访谈\n';
  write('docs/product/2027-01-02-demo.md', '# demo brief\n');
  write('reports/product-gates/v9.9.0.txt', 'PRODUCT_GATES_OK 9.9.0 level=L2\nVersion: v9.9.0\nBrief: docs/product/2027-01-02-demo.md\nFeature: docs/features/v9.9-demo.md\nCheckedAt: 2027-01-02T00:00:00.000Z\n');
  write('docs/features/v9.9-demo.md', '# demo\n\n## 0.1 技能路由\n- 主导技能：product-lead\n- 本次启用技能：product-change-loop, role-ui-designer, ui-design-system\n\n## 0.2 技能证据\n- product-change-loop：review\n- role-ui-designer：ui-qa\n- ui-design-system：tokens\n' + PF_F);
  write('docs/reviews/v9.9-demo.md', '# review\n\n| 1 | 设计 | x | completed | approve |\n' + PF_R + '\nPost-review: pass\n');
  write('reports/ui-qa/v9.9.json', JSON.stringify({ skills: ['role-ui-designer', 'ui-design-system'], viewports: { '390': 'devtools', '320': 'static' }, screenshots: ['/tmp/a.png'], measurements: [{ k: 'lead', v: 325 }], contrast: { accent: '4.70' }, golden: { status: 'run' }, postReview: 'pass' }));
  let ok = checkVersion(root, '9.9.0').ok;
  fs.writeFileSync(path.join(root, 'docs/features/v9.9-demo.md'), '# demo\n');
  let bad1 = !checkVersion(root, '9.9.0').ok;
  fs.rmSync(path.join(root, 'docs/features'), { recursive: true, force: true }); fs.rmSync(path.join(root, 'docs/reviews'), { recursive: true, force: true });
  write('docs/features/v9.9-demo.md', '# demo\n\n## 0.1 技能路由\n- 主导技能：product-lead\n- 本次启用技能：product-change-loop, role-ui-designer, ui-design-system\n\n## 0.2 技能证据\n- product-change-loop\n- role-ui-designer\n- ui-design-system\n' + PF_F);
  write('docs/reviews/v9.9-demo.md', '# review\n\n| 1 | 设计 | x | pending | pending |\n\n## Post-review\n- 待复核\n');
  let bad2 = !checkVersion(root, '9.9.0').ok;
  // 多轮历史 reject 行 + 最终 marker pass 允许
  write('docs/reviews/v9.9-demo.md', '# review\n\n| 1 | 设计 | x | completed | reject |\n' + PF_R + '\nPost-review: pass\n');
  let historyOk = checkVersion(root, '9.9.0').ok;
  write('docs/reviews/v9.9-demo.md', '# review\n\n| 1 | 设计 | x | completed | approve |\n\n## Post-review\n- 复核结论：没有通过\n');
  let badNeg = !checkVersion(root, '9.9.0').ok;
  const goodReview = '# review\n\n| 1 | 设计 | x | completed | approve |\n' + PF_R + '\nPost-review: pass\n';
  const artifactFP = path.join(root, 'reports/product-gates/v9.9.0.txt');
  const savedArtifact = fs.readFileSync(artifactFP, 'utf8');
  write('docs/reviews/v9.9-demo.md', goodReview.replace('方向对齐审查：产品专家判断/方案/取舍/验证已覆盖', '方向对齐审查：').replace('非访谈验证审查：仅使用现有数据与回归，不依赖访谈', '非访谈验证审查：'));
  let badEmptyFixed = !checkVersion(root, '9.9.0').ok;
  fs.writeFileSync(artifactFP, savedArtifact.replace('Brief: docs/product/2027-01-02-demo.md', 'Brief: docs/product/2099-01-01-nonexistent.md'));
  let badArtifactMismatch = !checkVersion(root, '9.9.0').ok;
  fs.writeFileSync(artifactFP, savedArtifact);
  fs.writeFileSync(path.join(root, 'docs/reviews/v9.9-demo.md'), goodReview);
  fs.rmSync(path.join(root, 'reports'), { recursive: true, force: true });
  let bad3 = !checkVersion(root, '9.9.0').ok;
  write('reports/ui-qa/v9.9.json', JSON.stringify({ skills: ['role-ui-designer', 'ui-design-system'], viewports: { '390': 'devtools', '320': 'static' }, screenshots: ['/tmp/a.png'], measurements: [{ k: 'lead', v: 325 }], contrast: { accent: '4.70' }, golden: { status: 'run' }, postReview: 'pass' }));
  let mixedNegOk = touchedPaths('不改 miniprogram/pages/detail，仅改 miniprogram/pages/index/index.wxml').indexOf('miniprogram/pages/index/index.wxml') >= 0 && touchedPaths('参考 miniprogram/pages/index/index.wxml 现状').length === 0;
  let dirNoSlash = touchedPaths('改 miniprogram/cloudfunctions/subscription 目录').some(function (p) { return DOMAIN_TRIGGERS[0].re.test(p); });
  let pkgAi = touchedPaths('改 miniprogram/package-ai 目录').some(function (p) { return DOMAIN_TRIGGERS[1].re.test(p); }) && isUiDoc('改 miniprogram/package-ai 目录', ['product-change-loop']);
  let candidatesAi = touchedPaths('改 pipeline/frontier_candidates.json').some(function (p) { return DOMAIN_TRIGGERS[1].re.test(p); });
  let mixedNoComma = touchedPaths('不改数据只改 miniprogram/pages/index/index.wxml').indexOf('miniprogram/pages/index/index.wxml') >= 0;
  let refChange = touchedPaths('参考现有 tokens 改 miniprogram/pages/index/index.wxml').indexOf('miniprogram/pages/index/index.wxml') >= 0;
  let lastFail = (function () { var r = 'Post-review: pass\n\nPost-review: fail（must_fix 未闭环）\n'; var ms = Array.from(r.matchAll(/^[\s-]*Post-review:\s*(pass|fail)\b/gmi)); return (ms.length ? ms[ms.length - 1][1].toLowerCase() : '') !== 'pass'; })();
  let inProgressBad = /^\s*\|.*\|\s*(pending|running|queued|waiting|in_progress|in[ _-]?progress|进行中|待返回)\s*\|/mi.test('| 1 | 设计 | x | in_progress | pending |');
  let negEdgeOk = ['不新增 miniprogram/pages/index/index.wxml','不调整 miniprogram/pages/index/index.wxml','不删除 miniprogram/pages/index/index.wxml','不修改 miniprogram/pages/index/index.wxml','不要改 miniprogram/pages/index/index.wxml','未改 miniprogram/pages/index/index.wxml','无需改 miniprogram/pages/index/index.wxml','不动 miniprogram/pages/index/index.wxml'].every(function (t) { return touchedPaths(t).length === 0; });
  let growthDir = touchedPaths('改 pipeline/growth/actions.json').some(function (p) { return DOMAIN_TRIGGERS[3].re.test(p); });
  let passedRejected = (function () { var r = '# review\n\n| 1 | 设计 | x | completed | approve |\n\nPost-review: passed\n'; return !/^Post-review:\s*pass\s*$/mi.test(r); })();
  let patchNoFallback = !findVersionDoc(root, 'docs/features', normVersion('9.9.1'));
  fs.rmSync(root, { recursive: true, force: true });
  if (ok && bad1 && bad2 && bad3 && badNeg && historyOk && mixedNegOk && dirNoSlash && pkgAi && candidatesAi && mixedNoComma && refChange && lastFail && inProgressBad && negEdgeOk && growthDir && passedRejected && patchNoFallback && badEmptyFixed && badArtifactMismatch) { console.log('SKILL_EVIDENCE_SELFTEST_OK'); process.exit(0); }
  console.error('SKILL_EVIDENCE_SELFTEST_FAILED ' + JSON.stringify({ ok: ok, badEmptyFixed: badEmptyFixed, badArtifactMismatch: badArtifactMismatch, bad1: bad1, bad2: bad2, bad3: bad3, badNeg: badNeg, historyOk: historyOk, mixedNegOk: mixedNegOk, dirNoSlash: dirNoSlash, pkgAi: pkgAi, candidatesAi: candidatesAi, mixedNoComma: mixedNoComma, refChange: refChange, lastFail: lastFail, inProgressBad: inProgressBad, negEdgeOk: negEdgeOk, growthDir: growthDir, passedRejected: passedRejected, patchNoFallback: patchNoFallback }));
  process.exit(1);
}
if (require.main === module) {
  const args = process.argv.slice(2);
  const wantSelf = args.indexOf('--self-test') >= 0;
  const wantContract = args.indexOf('--contract') >= 0;
  if (wantSelf || wantContract) {
    if (wantContract) {
      const errs = contractIssues(ROOT);
      if (errs.length) { console.error('SKILL_EVIDENCE_CONTRACT_FAILED ' + JSON.stringify(errs)); process.exit(1); }
      console.log('SKILL_EVIDENCE_CONTRACT_OK');
    }
    if (wantSelf) selfTest();
    process.exit(0);
  } else {
    const v = args[0];
    if (!v) { console.error('usage: node scripts/check_skill_evidence.js <version> | --contract | --self-test'); process.exit(2); }
    const r = checkVersion(ROOT, v);
    if (!r.ok) { console.error('SKILL_EVIDENCE_FAILED ' + v + ' ' + JSON.stringify(r.errors)); process.exit(1); }
    console.log('SKILL_EVIDENCE_OK ' + v + ' route=' + r.routeSkills.join(','));
  }
}
module.exports = { checkVersion: checkVersion, contractIssues: contractIssues, normVersion: normVersion };
