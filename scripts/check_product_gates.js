#!/usr/bin/env node
'use strict';
/*
 * v2.29 产品七问门禁（L1+ feature 强制定向价值检查；L0 仅校验级别/依据/路径）
 * 用法：
 *   node scripts/check_product_gates.js <version>    # 发布前严格门禁
 *   node scripts/check_product_gates.js --contract   # 校验模板/SOP/CLAUDE/skills/release/quick 接线
 *   node scripts/check_product_gates.js --self-test  # fixture 自测
 * 规则唯一事实源：docs/ops/product-change-sop.md §3.1
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');

const GATE_NAMES = ['用户与场景', '价值主张与定位', '核心体验闭环', '内容/数据质量与信任', '留存与理由', '增长与分发', '商业化与护城河'];
const DIR_RE = [
  /用户|场景|谁|团队|客户|读者/,
  /价值|定位|差异|替代|为什么|门槛|检查|解决/,
  /路径|流程|步骤|体验|入口|模板|填写|使用/,
  /来源|口径|验证|数据|审计|可信|证据|状态|质量/,
  /留存|回访|复访|使用|频率|复用|观察|验证|指标/,
  /增长|分发|渠道|分享|传播|转化|回归|命中|验证|指标/,
  /付费|成本|商业|护城河|壁垒|返工|价值|维护|验证|指标/
];
const VERIFY_SECOND_RE = /指标|方法|周期|实验|基线|复盘|对比|跟踪|统计|阈值|观察|周/;
const MEASURE_RE = /[0-9０-９]+\s*(?:%|％|天|周|个月|月|季度|个季度|次|条|倍)|(?:[≥≤<>]|目标|基线|阈值)\s*[:：]?\s*[0-9０-９]/;
const NA_TYPE_RE = /纯内部|纯文档|纯测试|纯工具|仅内部|仅文档|仅测试|内部流程|技术重构|工具链|不面向用户|无用户界面|无用户交互|不改变用户|不涉及用户|内部工具|纯技术/;
const PLACEHOLDER_RE = /^(详见|见文档|见项目|参见|同上|待补|TBD|TODO|暂无|无|不适用|不涉及|不适用于本项目|本项目不涉及|N\/A|NA|—|-|…)$/i;
const REF_PREFIX_RE = /^(详见|参见|见项目|见文档|见上文|同上)/;
const L0_BASIS_RE = /错别字|纯文案|单页微样式|无逻辑小修/;
const L0_ALLOW_RE = /^miniprogram\/.*\.(wxml|wxss)$/;
const L0_DENY_RE = /^miniprogram\/(app\.wxss|styles\/tokens\.wxss)$/;
const REFACTOR_ALLOW_RE = /^(miniprogram\/utils\/|scripts\/|tests\/)/;
const REFACTOR_DENY_RE = /^(miniprogram\/(pages|components|styles|templates|package-|app\.json|cloudfunctions)|pipeline\/)/;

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
  if (/\.0$/.test(ver.full.replace(/^v/, ''))) {
    const fam = files.filter(function (f) { return f.indexOf(key) === 0; })[0];
    if (fam) return path.join(dir, fam);
  }
  return null;
}
function cleanLines(text) {
  const out = [];
  const noComments = String(text || '').replace(/<!--[\s\S]*?-->/g, '');
  let fence = false;
  noComments.split(/\r?\n/).forEach(function (line) {
    if (/^\s*```/.test(line)) { fence = !fence; return; }
    if (!fence) out.push(line);
  });
  return out;
}
function stripMd(line) { return String(line || '').replace(/^\s*(?:>\s*)?(?:[-*]\s*)?/, '').replace(/\*\*|`/g, '').trim(); }
function parseLevel(text) {
  const lines = cleanLines(text);
  const hits = [];
  lines.forEach(function (l) {
    const s = stripMd(l);
    if (/^级别[：:]/.test(s)) hits.push(s);
  });
  if (!hits.length) return { error: '缺少级别行；需独立行：级别：L1/L2/L3（依据：...）' };
  if (hits.length > 1) return { error: '级别行重复（只能一行）' };
  const line = hits[0];
  const m = line.match(/^级别[：:]\s*([^（(]+)[（(](?:依据)?[：:]?\s*(.*?)[）)]\s*$/);
  if (!m) return { error: '级别行格式错误：需 级别：L1/L2/L3（依据：非空）' };
  const raw = m[1].trim();
  if (/[\/?]/.test(raw) || !/^L[0-3]$/.test(raw)) return { error: '级别非法或模板占位：' + raw };
  const basis = (m[2] || '').trim();
  if (basis.replace(/\s/g, '').length < 2) return { error: '级别依据为空或过短（≥2 字）' };
  return { level: raw, basis: basis, line: line };
}
function getSection(text, titleRe, boundaryRe) {
  const lines = cleanLines(text);
  const start = lines.findIndex(function (l) { return titleRe.test(l.replace(/^\s*(?:>\s*)?/, '')); });
  if (start < 0) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (boundaryRe.test(lines[i])) { end = i; break; }
  }
  return lines.slice(start, end);
}
function parseGates(sectionLines) {
  const errs = [];
  if (!sectionLines) return { errs: ['缺少 ## 0.3 产品七问 小节'], values: [] };
  const records = [];
  let current = null;
  sectionLines.slice(1).forEach(function (raw) {
    const line = String(raw || '').replace(/\*\*|`/g, '');
    const m = /^(?:[-*]\s*)?([0-9]+)\s*[.、)]\s*(.*)$/.exec(line);
    if (m) {
      if (current) records.push(current);
      current = { n: Number(m[1]), text: m[2] || '' };
      return;
    }
    if (/^\s*$/.test(line)) return;
    if (/^#{1,6}\s/.test(line)) { if (current) { records.push(current); current = null; } return; }
    if (current) current.text += '\n' + line.trim();
  });
  if (current) records.push(current);
  const byN = Object.create(null);
  records.forEach(function (r) {
    if (r.n < 1 || r.n > 7) errs.push('产品七问含非法编号 ' + r.n + '（只允许 1..7）');
    else if (byN[r.n]) errs.push('产品七问编号重复：' + r.n);
    else byN[r.n] = r;
  });
  for (let i = 1; i <= 7; i++) if (!byN[i]) errs.push('产品七问缺少第 ' + i + ' 项（' + GATE_NAMES[i - 1] + '）');
  const values = [];
  for (let i = 1; i <= 7; i++) {
    if (!byN[i]) continue;
    const rawText = byN[i].text.trim();
    const sm = /^([^\[\]]*?)\s*\[(已明确|待验证假设|不适用)\]\s*[:：]?\s*([\s\S]*)$/.exec(rawText);
    if (!sm) { errs.push('产品七问第 ' + i + ' 项状态非法/缺失（需 [已明确]/[待验证假设]/[不适用]）'); continue; }
    const status = sm[2];
    const body = sm[3].trim();
    const compact = body.replace(/\s+/g, '');
    if (compact.length < 10) errs.push('产品七问第 ' + i + ' 项内容过短（≥10 非空白字符）');
    if (PLACEHOLDER_RE.test(compact) || REF_PREFIX_RE.test(body) || /无需填写/.test(body)) errs.push('产品七问第 ' + i + ' 项为空话/占位');
    if (!DIR_RE[i - 1].test(body)) errs.push('产品七问第 ' + i + ' 项正文缺少方向词（' + GATE_NAMES[i - 1] + '）');
    if (status === '待验证假设') {
      if (body.indexOf('验证') < 0) errs.push('产品七问第 ' + i + ' 项 [待验证假设] 缺少“验证”');
      if (!VERIFY_SECOND_RE.test(body)) errs.push('产品七问第 ' + i + ' 项 [待验证假设] 缺少验证方法/指标/周期词');
      if (!MEASURE_RE.test(body)) errs.push('产品七问第 ' + i + ' 项 [待验证假设] 缺少可测信号（数字+单位/目标/阈值）');
    }
    if (status === '不适用') {
      const rf = /^纯内部重构[：:]\s*([\s\S]+)$/.exec(body);
      if (rf) {
        if (rf[1].replace(/\s/g, '').length < 10) errs.push('产品七问第 ' + i + ' 项 [不适用] 纯内部重构说明过短（≥10 非空白字符）');
      } else {
        const rm = /^原因[：:]\s*([\s\S]+)$/.exec(body);
        if (!rm) errs.push('产品七问第 ' + i + ' 项 [不适用] 须以“原因：”开头');
        else {
          const reason = rm[1].trim();
          if (reason.replace(/\s/g, '').length < 10) errs.push('产品七问第 ' + i + ' 项 [不适用] 原因过短（≥10 非空白字符）');
          if (!NA_TYPE_RE.test(reason)) errs.push('产品七问第 ' + i + ' 项 [不适用] 缺少具体类型词（纯内部/仅内部/纯文档/内部流程/工具链等）');
        }
      }
    }
    values.push({ n: i, status: status, body: body, raw: rawText });
  }
  const seen = Object.create(null);
  values.forEach(function (v) {
    const k = v.body.replace(/[\s，。、；;：:,.!?！？()（）"'“”‘’\-—]/g, '');
    if (k && seen[k]) errs.push('产品七问正文重复（第 ' + seen[k] + ' 与第 ' + v.n + ' 项）');
    else if (k) seen[k] = v.n;
  });
  return { errs: errs, values: values };
}
function extractCodePaths(text) {
  const out = [];
  String(text || '').split(/\r?\n/).forEach(function (line) {
    line.split(/[，,；;。]/).forEach(function (clause) {
      if (/非目标|不涉及|跳过/.test(clause)) return;
      const negRe = /不新增|不调整|不删除|不修改|不改动|不要改|不会改|无需改|不动|不改|未改|不含|排除|no\s+change|not\s+touch/gi;
      const hasNeg = negRe.test(clause);
      const stripped = clause.replace(negRe, '');
      const hasPositive = /只改|仅改|只动|仅动|修改|新增|调整|替换|删除|实现|改为|改成|改动|(?<!不)改/.test(stripped);
      if (hasNeg && !hasPositive) return;
      if (/(参考|现状|背景|历史|例如)/.test(clause) && !hasPositive) return;
      const re = /(?:miniprogram|pipeline|scripts|tests|cloudfunctions)\/[A-Za-z0-9_./*-]+/g;
      let m;
      while ((m = re.exec(clause))) out.push(m[0].replace(/[.,;:)\]]+$/, ''));
    });
  });
  return Array.from(new Set(out));
}
function getTechPaths(text) {
  const sec = getSection(text, /^#{2,4}\s*3\.2\s*技术实现/, /^#{1,3}\s/);
  if (!sec) return [];
  return extractCodePaths(sec.join('\n'));
}
function validateFeatureText(text) {
  const errors = [];
  const lv = parseLevel(text);
  if (lv.error) errors.push(lv.error);
  const level = lv.level || '';
  const codePaths = extractCodePaths(text);
  const techPaths = getTechPaths(text);
  if (level === 'L0') {
    if (lv.basis && !L0_BASIS_RE.test(lv.basis)) errors.push('L0 依据须含 错别字|纯文案|单页微样式|无逻辑小修');
    if (!codePaths.length) errors.push('L0 缺少正向代码改动路径');
    if (!techPaths.length) errors.push('L0 缺少 ### 3.2 技术实现 代码路径');
    codePaths.forEach(function (p) {
      if (L0_DENY_RE.test(p) || !L0_ALLOW_RE.test(p)) errors.push('L0 仅允许 miniprogram 下 *.wxml/*.wxss 文本/微样式路径（JS 文案按 L1）：' + p);
    });
    return { ok: errors.length === 0, errors: errors, level: level, gates: [] };
  }
  const gateSection = getSection(text, /^#{1,3}\s*(?:\*\*)?\s*0[.．]3[.、]?\s*产品七问/, /^#{1,2}\s/);
  const g = parseGates(gateSection);
  g.errs.forEach(function (e) { errors.push(e); });
  if (level === 'L1') {
    [1, 2].forEach(function (n) {
      const v = g.values.filter(function (x) { return x.n === n; })[0];
      if (v && v.status === '不适用') errors.push('L1 第 ' + n + ' 项不得“不适用”');
    });
    const na = g.values.filter(function (x) { return x.status === '不适用'; }).length;
    if (na > 3) errors.push('L1 最多 3 项“不适用”（当前 ' + na + ' 项）');
    g.values.forEach(function (v) { if (v.status === '不适用' && /^纯内部重构[：:]/.test(v.body)) errors.push('L1 第 ' + v.n + ' 项不得使用纯内部重构例外（仅 L2/L3）'); });
  } else if (level === 'L2' || level === 'L3') {
    const first4 = g.values.filter(function (x) { return x.n <= 4; });
    const allRefactor = first4.length === 4 && first4.every(function (v) { return v.status === '不适用' && /^纯内部重构[：:]/.test(v.body) && v.body.replace(/\s/g, '').length >= 10; });
    if (allRefactor) {
      const hasCap = /Capability\s*ID[^\n]*?C-\d+/i.test(text);
      if (!hasCap) errors.push('纯内部重构例外需非空 Capability ID');
      if (!codePaths.length) errors.push('纯内部重构例外需正向代码路径');
      if (!techPaths.length) errors.push('纯内部重构例外需 ### 3.2 技术实现 代码路径');
      codePaths.forEach(function (p) {
        if (!REFACTOR_ALLOW_RE.test(p) || REFACTOR_DENY_RE.test(p)) errors.push('纯内部重构例外仅允许 miniprogram/utils/**、scripts/**、tests/** 内部路径：' + p);
      });
    } else {
      first4.forEach(function (v) { if (v.status !== '已明确') errors.push('L2/L3 第 ' + v.n + ' 项须 [已明确]（当前 ' + v.status + '；仅纯内部重构例外允许 1-4 全不适用）'); });
    }
  }
  return { ok: errors.length === 0, errors: errors, level: level, gates: g.values };
}
function checkVersion(root, version) {
  const ver = normVersion(version);
  if (!ver) return { ok: false, errors: ['invalid version: ' + version] };
  const fp = findVersionDoc(root, 'docs/features', ver);
  if (!fp) return { ok: false, errors: ['feature doc not found for ' + version + ' (expected docs/features/' + ver.key + '-*.md)'] };
  const r = validateFeatureText(fs.readFileSync(fp, 'utf8'));
  return { ok: r.ok, errors: r.errors, level: r.level, featurePath: fp };
}
function readJson(p) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return null; } }
function contractIssues(root) {
  const errors = [];
  function read(rel) { try { return fs.readFileSync(path.join(root, rel), 'utf8'); } catch (e) { return ''; } }
  const claude = read('CLAUDE.md');
  ['product-gates', 'check_product_gates', '产品七问'].forEach(function (k) { if (claude.indexOf(k) < 0) errors.push('CLAUDE.md missing ' + k); });
  const tpl = read('docs/templates/feature.md');
  if (tpl.indexOf('## 0.3 产品七问') < 0) errors.push('feature template missing ## 0.3 产品七问');
  const tv = validateFeatureText(tpl);
  if (tv.ok) errors.push('feature template must fail validation (placeholder level/status)');
  if (!tv.errors.some(function (e) { return e.indexOf('级别') >= 0; })) errors.push('template must fail with level error');
  if (!tv.errors.some(function (e) { return /产品七问|状态/.test(e); })) errors.push('template must fail with 0.3/status error');
  const skill = read('.claude/skills/product-gates/SKILL.md');
  if (!skill || !/产品七问/.test(skill) || !/check_product_gates/.test(skill) || !/已明确/.test(skill) || !/不适用/.test(skill)) errors.push('.claude/skills/product-gates/SKILL.md missing gate contract');
  const refs = read('.claude/skills/product-gates/references/pm-frameworks.md');
  if (!refs || refs.indexOf('phuryn') < 0 || refs.indexOf('deanpeters') < 0 || refs.indexOf('CC BY-NC-SA') < 0 || refs.indexOf('MIT') < 0 || !/不\s*vendor|不复制|仅参考/.test(refs)) errors.push('product-gates references missing sources/license/no-vendor note');
  const sources = read('docs/product/SOURCES.md');
  if (sources.indexOf('CC BY-NC-SA 4.0') < 0 || sources.indexOf('phuryn') < 0 || sources.indexOf('deanpeters-Product-Manager-Skills-LICENSE') < 0) errors.push('SOURCES.md missing corrected licenses/phuryn note');
  const pl = read('.claude/skills/product-lead/SKILL.md');
  if (pl.indexOf('product-gates') < 0 || pl.indexOf('产品七问') < 0) errors.push('product-lead skill missing product-gates/产品七问 reference');
  const loop = read('.claude/skills/product-change-loop/SKILL.md');
  if (loop.indexOf('product-gates') < 0 || loop.indexOf('产品七问') < 0 || loop.indexOf('check_product_gates') < 0) errors.push('product-change-loop skill missing product-gates wiring');
  const sop = read('docs/ops/product-change-sop.md');
  ['0.3 产品七问', 'check_product_gates', 'L0', '待验证假设', '不适用'].forEach(function (k) { if (sop.indexOf(k) < 0) errors.push('SOP missing ' + k); });
  const rel = read('scripts/release.sh');
  const relLines = rel.split(/\r?\n/);
  const gateLineRe = /^run_step check_product_gates node "\$ROOT\/scripts\/check_product_gates\.js" "\$VERSION"\s*$/;
  const gi = relLines.findIndex(function (l) { return gateLineRe.test(l); });
  const si = relLines.findIndex(function (l) { return /^run_step check_skill_evidence node "\$ROOT\/scripts\/check_skill_evidence\.js" "\$VERSION"\s*$/.test(l); });
  const pi = relLines.findIndex(function (l) { return /^run_step check_pages /.test(l); });
  const ui = relLines.findIndex(function (l) { return /^run_step upload /.test(l); });
  if (gi < 0) errors.push('release.sh missing top-level check_product_gates run_step');
  else {
    if (si < 0 || gi <= si) errors.push('release.sh check_product_gates must run after check_skill_evidence');
    if (pi >= 0 && gi >= pi) errors.push('release.sh check_product_gates must run before check_pages');
    if (ui >= 0 && gi >= ui) errors.push('release.sh check_product_gates must run before upload');
  }
  if (!/check_product_gates/.test(rel.split(/\r?\n/).slice(0, 30).join('\n'))) errors.push('release.sh header gate comment missing check_product_gates');
  const cfg = readJson(path.join(root, 'testing/regression.config.json'));
  if (!cfg) errors.push('regression.config.json missing/invalid');
  else {
    const suit = (cfg.suites || []).filter(function (s) { return s.id === 'product-gates-contract'; })[0];
    if (!suit) errors.push('regression.config.json missing product-gates-contract suite');
    else {
      if (suit.tier !== 'quick') errors.push('product-gates-contract suite must be quick');
      if (suit.required !== true) errors.push('product-gates-contract suite must be required');
      const cmd = Array.isArray(suit.command) ? suit.command.join(' ') : '';
      if (cmd.indexOf('scripts/check_product_gates.js') < 0 || cmd.indexOf('--contract') < 0 || cmd.indexOf('--self-test') < 0) errors.push('product-gates-contract command must include check_product_gates.js --contract --self-test');
    }
    const meta = (cfg.pulse || []).filter(function (p) { return p.id === 'meta'; })[0];
    if (!meta) errors.push('regression.config.json missing meta pulse');
    else {
      if ((meta.suites || []).indexOf('product-gates-contract') < 0) errors.push('meta pulse missing product-gates-contract');
      const match = meta.match || [];
      ['.claude/skills/product-gates/**', '.claude/skills/product-lead/**', '.claude/skills/product-change-loop/**', 'docs/templates/feature.md', 'docs/ops/product-change-sop.md', 'scripts/check_product_gates.js', 'scripts/release.sh', 'docs/product/SOURCES.md'].forEach(function (m) {
        if (match.indexOf(m) < 0) errors.push('meta pulse match missing ' + m);
      });
      if (match.indexOf('docs/features/**') >= 0 || match.indexOf('docs/reviews/**') >= 0) errors.push('meta pulse match must not include docs/features/** or docs/reviews/**');
    }
  }
  const reg = readJson(path.join(root, 'docs/goals/registry.json'));
  if (!reg) errors.push('registry missing/invalid');
  else {
    const r32 = (reg.requirements || []).filter(function (x) { return x.id === 'R-032'; })[0];
    if (!r32) errors.push('registry missing R-032');
    else {
      ['title', 'goalIds', 'capabilityIds', 'implementation', 'tests', 'releaseEvidence', 'reviewAfter'].forEach(function (k) { if (!r32[k] || (Array.isArray(r32[k]) && !r32[k].length)) errors.push('R-032 missing ' + k); });
      ['C-005', 'C-006'].forEach(function (cid) {
        const c = (reg.capabilities || []).filter(function (x) { return x.id === cid; })[0];
        if (!c || (c.requirements || []).indexOf('R-032') < 0) errors.push('R-032 not linked to ' + cid);
      });
    }
  }
  return errors;
}
function selfTest() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'product-gates-'));
  function write(rel, body) { const p = path.join(root, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, body); }
  const base = '## 0.1 技能路由\n- 主导技能：product-lead\n- 本次启用技能：product-change-loop\n\n## 0.3 产品七问\n\n' +
    '- 1. 用户与场景：[已明确] 项目团队在评审时使用该模板检查 7 个方向，避免只堆功能不验证价值。\n' +
    '- 2. 价值主张与定位：[已明确] 定位为可执行、可检查的门槛，解决只堆功能不验证价值的差异。\n' +
    '- 3. 核心体验闭环：[已明确] 填写模板 → 评审实现 → release.sh 与 quick 自动检查，缺失直接失败。\n' +
    '- 4. 内容/数据质量与信任：[已明确] 状态仅允许三类，待验证写验证方式，不适用的原因必须具体，self-test 覆盖正反。\n' +
    '- 5. 留存与理由：[待验证假设] 验证：观察后续 5 个 feature 的填写率指标（基线 0% → 目标 ≥80%），按 4 周周期复盘。\n' +
    '- 6. 增长与分发：[待验证假设] 验证：以 quick 命中率和拦截次数为指标，跟踪 30 天复用与误拦并按周复盘。\n' +
    '- 7. 商业化与护城河：[待验证假设] 验证：统计返工次数与低价值功能数，目标 2 个月内成本下降 30%，按指标复盘。\n';
  const l2 = '# demo\n> 日期：2027-01-01\n> 级别：L2（依据：发布门禁 + quick 套件）\n\n' + base + '\n## 0. 目标对齐\n- Capability ID：C-005\n\n### 3.2 技术实现\n| 文件 | 改动 |\n|---|---|\n| `scripts/check_product_gates.js` | 新增门禁 |\n\nPost-review: pass\n';
  write('docs/features/v9.9-demo.md', l2);
  const ok1 = checkVersion(root, '9.9.0').ok;
  // missing section
  write('docs/features/v9.9-demo.md', '# demo\n> 级别：L2（依据：测试）\n\n## 0. 目标对齐\n- 无\n');
  const badNoSec = !checkVersion(root, '9.9.0').ok;
  // missing gate / duplicate / extra 8
  write('docs/features/v9.9-demo.md', l2.replace('- 7. 商业化与护城河：[待验证假设] 验证：统计返工次数与低价值功能数，目标 2 个月内成本下降 30%，按指标复盘。', ''));
  const badMissing = !checkVersion(root, '9.9.0').ok;
  write('docs/features/v9.9-demo.md', l2.replace('\n## 0. 目标对齐', '\n- 1. 用户与场景：[已明确] 重复编号的正文内容需要至少十个字符才能通过检查。\n\n## 0. 目标对齐'));
  const badDup = !checkVersion(root, '9.9.0').ok;
  write('docs/features/v9.9-demo.md', l2.replace('\n## 0. 目标对齐', '\n- 8. 额外：[已明确] 额外编号不属于七个方向，必须被解析器拒绝。\n\n## 0. 目标对齐'));
  const badExtra = !checkVersion(root, '9.9.0').ok;
  // status / placeholder / short / copy / direction / verify
  write('docs/features/v9.9-demo.md', l2.replace('[已明确] 定位为可执行、可检查的门槛，解决只堆功能不验证价值的差异。', '[状态] 定位为可执行、可检查的门槛，解决只堆功能不验证价值的差异。'));
  const badStatus = !checkVersion(root, '9.9.0').ok && checkVersion(root, '9.9.0').errors.some(function (e) { return /产品七问|状态/.test(e); });
  write('docs/features/v9.9-demo.md', l2.replace('[已明确] 定位为可执行、可检查的门槛，解决只堆功能不验证价值的差异。', '[已明确] 详见立项文档'));
  const badPlaceholder = !checkVersion(root, '9.9.0').ok;
  write('docs/features/v9.9-demo.md', l2.replace('[已明确] 定位为可执行、可检查的门槛，解决只堆功能不验证价值的差异。', '[已明确] 定位为门槛'));
  const badShort = !checkVersion(root, '9.9.0').ok;
  write('docs/features/v9.9-demo.md', l2.replace('[已明确] 目标：[已明确] 定位为可执行、可检查的门槛，解决只堆功能不验证价值的差异。', '') || l2);
  // duplicate body copy
  const dupBody = l2.replace('- 2. 价值主张与定位：[已明确] 定位为可执行、可检查的门槛，解决只堆功能不验证价值的差异。', '- 2. 价值主张与定位：[已明确] 填写模板 → 评审实现 → release.sh 与 quick 自动检查，缺失直接失败。');
  write('docs/features/v9.9-demo.md', dupBody);
  const badCopy = !checkVersion(root, '9.9.0').ok;
  // no direction word
  write('docs/features/v9.9-demo.md', l2.replace('[已明确] 定位为可执行、可检查的门槛，解决只堆功能不验证价值的差异。', '[已明确] 这是足够长的正文但完全没有对应方向关键词存在。'));
  const badDir = !checkVersion(root, '9.9.0').ok;
  // verify bad/pass
  write('docs/features/v9.9-demo.md', l2.replace('[待验证假设] 验证：观察后续 5 个 feature 的填写率指标（基线 0% → 目标 ≥80%），按 4 周周期复盘。', '[待验证假设] 后续测试一下再看'));
  const badVerify1 = !checkVersion(root, '9.9.0').ok;
  write('docs/features/v9.9-demo.md', l2.replace('[待验证假设] 验证：观察后续 5 个 feature 的填写率指标（基线 0% → 目标 ≥80%），按 4 周周期复盘。', '[待验证假设] 验证：后续 5 个指标'));
  const badVerify2 = !checkVersion(root, '9.9.0').ok;
  write('docs/features/v9.9-demo.md', l2.replace('[待验证假设] 验证：观察后续 5 个 feature 的填写率指标（基线 0% → 目标 ≥80%），按 4 周周期复盘。', '[待验证假设] 验证：上线 2 周后对比返工数是否下降 30%'));
  const okVerify1 = checkVersion(root, '9.9.0').ok;
  write('docs/features/v9.9-demo.md', l2.replace('[待验证假设] 验证：观察后续 5 个 feature 的填写率指标（基线 0% → 目标 ≥80%），按 4 周周期复盘。', '[待验证假设] 验证：2 个月后跟踪留存指标'));
  const okVerify2 = checkVersion(root, '9.9.0').ok;
  write('docs/features/v9.9-demo.md', l2.replace('[待验证假设] 验证：观察后续 5 个 feature 的填写率指标（基线 0% → 目标 ≥80%），按 4 周周期复盘。', '[待验证假设] 验证：4 周后观察留存变化'));
  const okVerify3 = checkVersion(root, '9.9.0').ok;
  write('docs/features/v9.9-demo.md', l2.replace('[待验证假设] 验证：观察后续 5 个 feature 的填写率指标（基线 0% → 目标 ≥80%），按 4 周周期复盘。', '[待验证假设] 验证：2 个季度后跟踪留存指标'));
  const okVerify4 = checkVersion(root, '9.9.0').ok;
  // NA rules
  write('docs/features/v9.9-demo.md', l2.replace('[待验证假设] 验证：以 quick 命中率和拦截次数为指标，跟踪 30 天复用与误拦并按周复盘。', '[不适用] 原因：本项目暂不涉及该方向，仅作记录'));
  const badNa = !checkVersion(root, '9.9.0').ok;
  write('docs/features/v9.9-demo.md', l2.replace('[待验证假设] 验证：以 quick 命中率和拦截次数为指标，跟踪 30 天复用与误拦并按周复盘。', '[不适用] 原因：本项目暂不涉及留存方向，无需填写'));
  const badNa2 = !checkVersion(root, '9.9.0').ok;
  write('docs/features/v9.9-demo.md', l2.replace('[待验证假设] 验证：以 quick 命中率和拦截次数为指标，跟踪 30 天复用与误拦并按周复盘。', '[不适用] 原因：纯内部工具链测试，不面向用户，无需填写。'));
  const badNa3 = !checkVersion(root, '9.9.0').ok;
  write('docs/features/v9.9-demo.md', l2.replace('[待验证假设] 验证：以 quick 命中率和拦截次数为指标，跟踪 30 天复用与误拦并按周复盘。', '[不适用] 原因：纯内部工具链测试，不面向用户，不涉及增长分发。'));
  const okNa = checkVersion(root, '9.9.0').ok;
  write('docs/features/v9.9-demo.md', l2.replace('[待验证假设] 验证：以 quick 命中率和拦截次数为指标，跟踪 30 天复用与误拦并按周复盘。', '[不适用] 纯内部工具链测试，不面向用户，不涉及增长分发。'));
  const badNaNoReason = !checkVersion(root, '9.9.0').ok;
  write('docs/features/v9.9-demo.md', l2.replace('[待验证假设] 验证：以 quick 命中率和拦截次数为指标，跟踪 30 天复用与误拦并按周复盘。', '[不适用] 原因：本项目暂不涉及该方向。'));
  const badNaGeneric = !checkVersion(root, '9.9.0').ok;
  write('docs/features/v9.9-demo.md', l2.replace('[已明确] 定位为可执行、可检查的门槛，解决只堆功能不验证价值的差异。', '[已明确] 用户无需额外操作即可看到定位价值与差异，减少只堆功能的问题。'));
  const okContainsWu = checkVersion(root, '9.9.0').ok;
  write('docs/features/v9.9-demo.md', l2.replace('[已明确] 定位为可执行、可检查的门槛，解决只堆功能不验证价值的差异。', '[待验证假设] 验证：2 周后对比价值定位指标是否提升 20%'));
  const badL2Verify = !checkVersion(root, '9.9.0').ok;
  // L1: gate1 NA fails; 3 NA pass; 4 NA fail; 1-2 not NA
  const l1 = l2.replace('级别：L2（依据：发布门禁 + quick 套件）', '级别：L1（依据：小改动）');
  write('docs/features/v9.9-demo.md', l1.replace('- 1. 用户与场景：[已明确] 项目团队在评审时使用该模板检查 7 个方向，避免只堆功能不验证价值。', '- 1. 用户与场景：[不适用] 原因：纯内部工具链测试，不面向用户。'));
  const badL1g1 = !checkVersion(root, '9.9.0').ok;
  write('docs/features/v9.9-demo.md', l1);
  const okL1 = checkVersion(root, '9.9.0').ok;
  write('docs/features/v9.9-demo.md', l1.replace('- 3. 核心体验闭环：[已明确] 填写模板 → 评审实现 → release.sh 与 quick 自动检查，缺失直接失败。', '- 3. 核心体验闭环：[不适用] 原因：纯文档更新，不改变用户体验。').replace('- 4. 内容/数据质量与信任：[已明确] 状态仅允许三类，待验证写验证方式，不适用的原因必须具体，self-test 覆盖正反。', '- 4. 内容/数据质量与信任：[不适用] 原因：纯文档更新，不涉及数据质量。').replace('- 5. 留存与理由：[待验证假设] 验证：观察后续 5 个 feature 的填写率指标（基线 0% → 目标 ≥80%），按 4 周周期复盘。', '- 5. 留存与理由：[不适用] 原因：纯文档更新，不涉及用户留存。').replace('- 6. 增长与分发：[待验证假设] 验证：以 quick 命中率和拦截次数为指标，跟踪 30 天复用与误拦并按周复盘。', '- 6. 增长与分发：[不适用] 原因：纯文档更新，不涉及增长分发。'));
  const badL1Na4 = !checkVersion(root, '9.9.0').ok;
  // L1 exactly 3 NA passes (gates 3/4/5 NA, others explicit/verify)
  const l1na3 = l1.replace('- 3. 核心体验闭环：[已明确] 填写模板 → 评审实现 → release.sh 与 quick 自动检查，缺失直接失败。', '- 3. 核心体验闭环：[不适用] 原因：纯文档更新，不改变用户体验。').replace('- 4. 内容/数据质量与信任：[已明确] 状态仅允许三类，待验证写验证方式，不适用的原因必须具体，self-test 覆盖正反。', '- 4. 内容/数据质量与信任：[不适用] 原因：纯文档更新，不涉及数据质量。').replace('- 5. 留存与理由：[待验证假设] 验证：观察后续 5 个 feature 的填写率指标（基线 0% → 目标 ≥80%），按 4 周周期复盘。', '- 5. 留存与理由：[不适用] 原因：纯文档更新，不涉及用户留存。');
  write('docs/features/v9.9-demo.md', l1na3);
  const okL1Na3 = checkVersion(root, '9.9.0').ok;
  // L2 1-4 NA fails; refactor exception internal pass/UI fail
  write('docs/features/v9.9-demo.md', l2.replace('[已明确] 定位为可执行、可检查的门槛，解决只堆功能不验证价值的差异。', '[不适用] 原因：纯内部工具链测试，不面向用户。'));
  const badL2Na = !checkVersion(root, '9.9.0').ok;
  const refac = '# demo\n级别：L2（依据：内部重构）\nCapability ID：C-005\n\n## 0.3 产品七问\n\n- 1. 用户与场景：[不适用] 纯内部重构：仅调整内部脚本结构，不改变任何用户场景与界面。\n- 2. 价值主张与定位：[不适用] 纯内部重构：仅整理门禁脚本实现，定位与产品价值不变。\n- 3. 核心体验闭环：[不适用] 纯内部重构：不影响任何用户路径与产品体验流程。\n- 4. 内容/数据质量与信任：[不适用] 纯内部重构：不改变数据口径与来源，只复用已有校验。\n- 5. 留存与理由：[待验证假设] 验证：观察 4 周内脚本复用次数指标是否提升 20%，按周复盘。\n- 6. 增长与分发：[待验证假设] 验证：以 quick 命中率指标跟踪 30 天内误拦次数下降 50%，按周复盘。\n- 7. 商业化与护城河：[不适用] 原因：纯内部工具链测试，不面向用户付费与商业场景。\n\n### 3.2 技术实现\n| 文件 | 改动 |\n|---|---|\n| `scripts/helper.js` | 调整内部实现 |\n| `tests/l1/case.js` | 新增测试 |\n';
  write('docs/features/v9.9-demo.md', refac);
  const okRefac = checkVersion(root, '9.9.0').ok;
  write('docs/features/v9.9-demo.md', refac.replace('`scripts/helper.js` | 调整内部实现', '`miniprogram/pages/demo/demo.wxml` | 调整内部实现'));
  const badRefacUi = !checkVersion(root, '9.9.0').ok;
  write('docs/features/v9.9-demo.md', refac.replace('### 3.2 技术实现\n| 文件 | 改动 |\n|---|---|\n| `scripts/helper.js` | 调整内部实现 |\n| `tests/l1/case.js` | 新增测试 |', ''));
  const badRefacNo32 = !checkVersion(root, '9.9.0').ok;
  // L0 pass (wxml, docs/review ref, no 0.3) / fail js / fail app.wxss / fail no path / fail basis short
  const l0 = '# demo\n> 级别：L0（依据：错别字）\n\n### 3.2 技术实现\n| 文件 | 改动 |\n|---|---|\n| `miniprogram/pages/detail/detail.wxml` | 文案错别字修正 |\n\n评审：docs/reviews/v9.9-demo.md\n';
  write('docs/features/v9.9-demo.md', l0);
  const okL0 = checkVersion(root, '9.9.0').ok;
  write('docs/features/v9.9-demo.md', l0.replace('detail.wxml', 'detail.js'));
  const badL0js = !checkVersion(root, '9.9.0').ok;
  write('docs/features/v9.9-demo.md', l0.replace('miniprogram/pages/detail/detail.wxml', 'miniprogram/app.wxss'));
  const badL0app = !checkVersion(root, '9.9.0').ok;
  write('docs/features/v9.9-demo.md', l0.replace('### 3.2 技术实现\n| 文件 | 改动 |\n|---|---|\n| `miniprogram/pages/detail/detail.wxml` | 文案错别字修正 |', '无代码文件'));
  const badL0noPath = !checkVersion(root, '9.9.0').ok;
  write('docs/features/v9.9-demo.md', l0.replace('### 3.2 技术实现\n| 文件 | 改动 |\n|---|---|\n| `miniprogram/pages/detail/detail.wxml` | 文案错别字修正 |', '### 3.2 技术实现\n无文件\n\n### 3.3 其他\n| `miniprogram/pages/detail/detail.wxml` | 调整文案 |'));
  const badL0nextSection = !checkVersion(root, '9.9.0').ok;
  write('docs/features/v9.9-demo.md', l0.replace('依据：错别字', '依据：改'));
  const badL0basis = !checkVersion(root, '9.9.0').ok && checkVersion(root, '9.9.0').errors.some(function (e) { return /依据/.test(e); });
  // L2 with > prefix and bold/multiline body
  const quoted = l2.replace('> 级别：L2', '>   级别：L2').replace('- 2. 价值主张与定位：[已明确] 定位为可执行、可检查的门槛，解决只堆功能不验证价值的差异。', '- 2. **价值主张与定位**：[已明确] 定位为可执行、可检查的门槛，\n  解决只堆功能不验证价值的差异。');
  write('docs/features/v9.9-demo.md', quoted);
  const okPrefix = checkVersion(root, '9.9.0').ok;
  // pure doc L1 no 3.2 no code path
  const pureDoc = '# demo\n级别：L1（依据：文档流程）\n\n' + base + '\n## 0. 目标对齐\n- Capability ID：C-006\n';
  write('docs/features/v9.9-demo.md', pureDoc);
  const okPureDoc = checkVersion(root, '9.9.0').ok;
  // patch version fallback rules: v9.9.0 family works for 9.9.0; 9.9.1 needs own
  const patchNeedsOwn = !checkVersion(root, '9.9.1').ok;
  // level missing / invalid / template copy
  write('docs/features/v9.9-demo.md', l2.replace('级别：L2（依据：发布门禁 + quick 套件）\n', ''));
  const badNoLevel = !checkVersion(root, '9.9.0').ok;
  write('docs/features/v9.9-demo.md', l2.replace('级别：L2（依据：发布门禁 + quick 套件）', '级别：L2 / L3（依据：）'));
  const badLevelFormat = !checkVersion(root, '9.9.0').ok;
  const tplCopy = '# vX\n> 级别：L?（依据：）\n\n## 0.3 产品七问\n\n- 1. 用户与场景：[状态] ...\n';
  write('docs/features/v9.9-demo.md', tplCopy);
  const badTpl = !checkVersion(root, '9.9.0').ok;
  // contract fixture
  function contractFixture() {
    const cr = fs.mkdtempSync(path.join(os.tmpdir(), 'product-gates-c-'));
    function w(rel, body) { const p = path.join(cr, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, body); }
    w('CLAUDE.md', 'product-gates check_product_gates 产品七问');
    w('docs/templates/feature.md', '# tpl\n> 级别：L?（依据：）\n## 0.3 产品七问\n- 1. 用户与场景：[状态] x\n- 2. 价值主张与定位：[状态] x\n- 3. 核心体验闭环：[状态] x\n- 4. 内容/数据质量与信任：[状态] x\n- 5. 留存与理由：[状态] x\n- 6. 增长与分发：[状态] x\n- 7. 商业化与护城河：[状态] x\n');
    w('.claude/skills/product-gates/SKILL.md', '产品七问 check_product_gates 已明确 不适用');
    w('.claude/skills/product-gates/references/pm-frameworks.md', 'phuryn deanpeters CC BY-NC-SA MIT 仅参考 不 vendor');
    w('docs/product/SOURCES.md', 'CC BY-NC-SA 4.0 phuryn deanpeters-Product-Manager-Skills-LICENSE');
    w('.claude/skills/product-lead/SKILL.md', 'product-gates 产品七问');
    w('.claude/skills/product-change-loop/SKILL.md', 'product-gates 产品七问 check_product_gates');
    w('docs/ops/product-change-sop.md', '0.3 产品七问 check_product_gates L0 待验证假设 不适用');
    w('scripts/release.sh', '#!/bin/bash\n# gate: check_product_gates\nrun_step check_skill_evidence node "$ROOT/scripts/check_skill_evidence.js" "$VERSION"\nrun_step check_product_gates node "$ROOT/scripts/check_product_gates.js" "$VERSION"\nrun_step check_pages check_pages_gate\nrun_step upload do_upload\n');
    const cfg = { suites: [{ id: 'product-gates-contract', tier: 'quick', required: true, command: ['node', 'scripts/check_product_gates.js', '--contract', '--self-test'] }], pulse: [{ id: 'meta', match: ['.claude/skills/product-gates/**', '.claude/skills/product-lead/**', '.claude/skills/product-change-loop/**', 'docs/templates/feature.md', 'docs/ops/product-change-sop.md', 'scripts/check_product_gates.js', 'scripts/release.sh', 'docs/product/SOURCES.md'], suites: ['product-gates-contract'] }] };
    w('testing/regression.config.json', JSON.stringify(cfg));
    const reg = { requirements: [{ id: 'R-032', title: 't', goalIds: ['G-001'], capabilityIds: ['C-005', 'C-006'], implementation: ['a'], tests: ['t'], releaseEvidence: ['e'], reviewAfter: 'r' }], capabilities: [{ id: 'C-005', requirements: ['R-032'] }, { id: 'C-006', requirements: ['R-032'] }] };
    w('docs/goals/registry.json', JSON.stringify(reg));
    return cr;
  }
  let cr = contractFixture();
  const okContract = contractIssues(cr).length === 0;
  function contractBad(mut) { const c = contractFixture(); mut(c); const e = contractIssues(c); fs.rmSync(c, { recursive: true, force: true }); return e.length > 0; }
  const badCRel = contractBad(function (c) { const p = path.join(c, 'scripts/release.sh'); fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace('run_step check_product_gates node "$ROOT/scripts/check_product_gates.js" "$VERSION"\n', '')); });
  const badCIndent = contractBad(function (c) { const p = path.join(c, 'scripts/release.sh'); fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace('run_step check_product_gates', '  run_step check_product_gates')); });
  const badCOrder = contractBad(function (c) { const p = path.join(c, 'scripts/release.sh'); fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace('run_step check_product_gates node "$ROOT/scripts/check_product_gates.js" "$VERSION"\nrun_step check_pages check_pages_gate\nrun_step upload do_upload', 'run_step check_pages check_pages_gate\nrun_step upload do_upload\nrun_step check_product_gates node "$ROOT/scripts/check_product_gates.js" "$VERSION"')); });
  const badCSuite = contractBad(function (c) { const p = path.join(c, 'testing/regression.config.json'); const j = JSON.parse(fs.readFileSync(p, 'utf8')); j.suites[0].tier = 'full'; fs.writeFileSync(p, JSON.stringify(j)); });
  const badCReq = contractBad(function (c) { const p = path.join(c, 'testing/regression.config.json'); const j = JSON.parse(fs.readFileSync(p, 'utf8')); j.suites[0].required = false; fs.writeFileSync(p, JSON.stringify(j)); });
  const badCCmd = contractBad(function (c) { const p = path.join(c, 'testing/regression.config.json'); const j = JSON.parse(fs.readFileSync(p, 'utf8')); j.suites[0].command = ['node', 'scripts/check_product_gates.js']; fs.writeFileSync(p, JSON.stringify(j)); });
  const badCPulse = contractBad(function (c) { const p = path.join(c, 'testing/regression.config.json'); const j = JSON.parse(fs.readFileSync(p, 'utf8')); j.pulse[0].match.push('docs/features/**'); fs.writeFileSync(p, JSON.stringify(j)); });
  const badCTemplate = contractBad(function (c) { const p = path.join(c, 'docs/templates/feature.md'); fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(/\[状态\]/g, '[已明确]').replace('级别：L?（依据：）', '级别：L1（依据：合法）')); });
  const badCReg = contractBad(function (c) { const p = path.join(c, 'docs/goals/registry.json'); const j = JSON.parse(fs.readFileSync(p, 'utf8')); j.requirements = []; fs.writeFileSync(p, JSON.stringify(j)); });
  const badCSkill = contractBad(function (c) { fs.unlinkSync(path.join(c, '.claude/skills/product-gates/SKILL.md')); });
  const badCNoSuite = contractBad(function (c) { const p = path.join(c, 'testing/regression.config.json'); const j = JSON.parse(fs.readFileSync(p, 'utf8')); j.suites = []; fs.writeFileSync(p, JSON.stringify(j)); });
  const badCPulseSuite = contractBad(function (c) { const p = path.join(c, 'testing/regression.config.json'); const j = JSON.parse(fs.readFileSync(p, 'utf8')); j.pulse[0].suites = []; fs.writeFileSync(p, JSON.stringify(j)); });
  const badCRefs = contractBad(function (c) { fs.unlinkSync(path.join(c, '.claude/skills/product-gates/references/pm-frameworks.md')); });
  const badCSources = contractBad(function (c) { const p = path.join(c, 'docs/product/SOURCES.md'); fs.writeFileSync(p, 'no license'); });
  const badCLink = contractBad(function (c) { const p = path.join(c, 'docs/goals/registry.json'); const j = JSON.parse(fs.readFileSync(p, 'utf8')); j.capabilities[0].requirements = []; fs.writeFileSync(p, JSON.stringify(j)); });
  fs.rmSync(cr, { recursive: true, force: true });
  fs.rmSync(root, { recursive: true, force: true });
  const checks = { ok1, badNoSec, badMissing, badDup, badExtra, badStatus, badPlaceholder, badShort, badCopy, badDir, badVerify1, badVerify2, okVerify1, okVerify2, okVerify3, okVerify4, badNa, badNa2, badNa3, okNa, badNaNoReason, badNaGeneric, okContainsWu, badL2Verify, badL1g1, okL1, badL1Na4, okL1Na3, badL2Na, okRefac, badRefacUi, badRefacNo32, okL0, badL0js, badL0app, badL0noPath, badL0nextSection, badL0basis, okPrefix, okPureDoc, patchNeedsOwn, badNoLevel, badLevelFormat, badTpl, okContract, badCRel, badCIndent, badCOrder, badCSuite, badCReq, badCCmd, badCPulse, badCTemplate, badCReg, badCSkill, badCNoSuite, badCPulseSuite, badCRefs, badCSources, badCLink };
  const failed = Object.keys(checks).filter(function (k) { return !checks[k]; });
  if (failed.length) { console.error('PRODUCT_GATES_SELFTEST_FAILED ' + JSON.stringify(failed)); process.exit(1); }
  console.log('PRODUCT_GATES_SELFTEST_OK');
  process.exit(0);
}
if (require.main === module) {
  const args = process.argv.slice(2);
  const wantSelf = args.indexOf('--self-test') >= 0;
  const wantContract = args.indexOf('--contract') >= 0;
  if (wantSelf || wantContract) {
    if (wantContract) {
      const errs = contractIssues(ROOT);
      if (errs.length) { console.error('PRODUCT_GATES_CONTRACT_FAILED ' + JSON.stringify(errs)); process.exit(1); }
      console.log('PRODUCT_GATES_CONTRACT_OK');
    }
    if (wantSelf) selfTest();
    process.exit(0);
  } else {
    const v = args[0];
    if (!v) { console.error('usage: node scripts/check_product_gates.js <version> | --contract | --self-test'); process.exit(2); }
    const r = checkVersion(ROOT, v);
    if (!r.ok) { console.error('PRODUCT_GATES_FAILED ' + v + ' ' + JSON.stringify(r.errors)); process.exit(1); }
    console.log('PRODUCT_GATES_OK ' + v + ' level=' + r.level);
  }
}
module.exports = { checkVersion: checkVersion, contractIssues: contractIssues, validateFeatureText: validateFeatureText, normVersion: normVersion, findVersionDoc: findVersionDoc };
