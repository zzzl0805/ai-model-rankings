#!/usr/bin/env node
'use strict';
/*
 * v2.31 产品设计 Brief + 产品七问门禁
 * 用法：
 *   node scripts/check_product_gates.js <version>    # 发布前严格门禁（成功写 reports/product-gates/v<full>.txt）
 *   node scripts/check_product_gates.js --contract   # 模板/SOP/CLAUDE/skills/评审/回归接线
 *   node scripts/check_product_gates.js --self-test  # fixture 自测
 * 规则唯一事实源：docs/ops/product-change-sop.md §3.1/§3.2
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

// ---------- 用户参与式验证禁入 guard（细节见 .claude/skills/product-design-brief/references/interview-guard.md） ----------
const INTERVIEW_BANNED_SRC = '(访谈|采访|深访|约访|问卷|调查表|反馈表|填表|用户测试|可用性测试|用户研究|用户调研|调研用户|用户访谈|用户样本|提供样本|焦点小组|焦点访谈|座谈会|真人(?:研究|调研|访谈|测试)|用户回访|用户试用|收集用户反馈|用户验证(?!码)|用户(?:满意度调查|调查|(?:评分|打分|投票)(?!选哪个更好))|用户(?:体验|需求|行为|满意度)?(?:测试|研究|调研|调查|测评|验收|评估)|用户(?:共创|共创会|工作坊|共创工作坊|工作坊共创)|用户配合(?:测试|验证|研究|调研|访谈|试用|填写|参与)|外部(?:研究|参与|参与者|人员参与|人员配合)|回收[^，。；,;\\n]{0,6}(?:份|问卷)|(?:联系|回访|约访)[^，。；,;\\n]{0,10}(?:用户|受访者|样本|对象)|邀请[^，。；,;\\n]{0,8}(?:用户|受访者)[^，。；,;\\n]{0,8}(?:试用|测试|访谈|调研|填写|参与|座谈|反馈|做问卷|做访谈)|邀请\\s*(?:几位|几个|[0-9一二三四五六七八九十两]+\\s*(?:位|名|个))\\s*(?:用户|受访者)|招募[^，。；,;\\n]{0,10}(?:用户|受访者|样本|对象)|询问\\s*(?:几位|几个|[0-9一二三四五六七八九十两]+\\s*(?:位|名|个)?|目标|真实|潜在)?\\s*(?:用户|受访者)|(?<![访学顾慰查提疑质询])问\\s*(?:几位|几个|[0-9一二三四五六七八九十两]+\\s*(?:位|名|个)?|目标|真实|潜在)?\\s*(?:用户|受访者)|(?<![查寻])找\\s*(?:几位|几个|[0-9一二三四五六七八九十两]+\\s*(?:位|名|个)?)?\\s*(?:目标|真实|潜在)?\\s*用户|(?<![查寻])找(?:目标|真实|潜在)?用户(?:聊|做|访谈|调研|测试|试用|确认|了解|收集|反馈)|让用户(?:提供[^，。；,;\\n]{0,10}(?:数据|日志|截图|反馈|样本|访谈|问卷|记录)|试用|填写(?:问卷|调查表|反馈表|访谈)|填表|做问卷|做访谈|参与研究|接受访谈|参与测试|做测试|参与验证|做验证)|向用户(?:收集|获取|询问|发放问卷|索要[^，。；,;\\n]{0,6}(?:样本|访谈|研究))|(?:获取|获得|收到|拿到|收集|分析|汇总|回收|索要|要求)[^，。；,;\\n]{0,8}用户反馈|收集[^，。；,;\\n]{0,8}用户使用(?:日志|截图|记录|数据)|用户提供(?!的数据)[^，。；,;\\n]{0,8}(?:数据|日志|截图|反馈|样本|访谈|问卷|记录|研究|材料)|(?:外部|目标|真实|潜在)用户(?:的)?(?:参与|配合|验证|测试|试用|回访|反馈)|用户参与[^，。；,;\\n]{0,6}(?:验证|测试|调研|研究|访谈|试用)|(?:做|进行|组织|依赖|要求|需要|安排)[^，。；,;\\n]{0,8}用户验证|(?:user|customer)\\s+survey|survey\\s+(?:users|customers)|(?:user|customer)\\s+interview(?:s)?|(?:user|customer)\\s+research|interview\\s+(?:users|customers)|usability\\s+test(?:s|ing)?|user\\s+testing|contact\\s+users|ask\\s+users|user-provided|feedback\\s+form|research\\s+(?:users|participants|customers)|recruit(?:ing)?\\s+participants|participants?\\s+for\\s+\\d+|think[- ]?aloud|moderator\\s+guide|consent\\s+form|sessions?\\s+with)';
const INTERVIEW_NEG_SRC = '(不依赖|不得|不能|无法|不做|不安排|不要求|不需要|不用|不采用|不使用|不进行|不把|不向|不联系|不邀请|不找|不问|不收集|不走|不是|不要|不让|不靠|不通过|不接触|不打扰|不调研|不访谈|不问卷|不生成|不删除|不编造|不看|不再|不含|去掉|删除|移除|取消|禁止|严禁|拒绝|排除|拦截|避免|严防|杜绝|免去|不给|不承诺|不提供|无需|无须|未安排|未发|未联系|未做|未进行|未开展|未|非(?!常)|不|无)';
const INTERVIEW_POST_RE = /^(?:不要做|不要|不做|不用|禁止|排除|省略|取消|不采用|不进行|无需|免了|不要求|给不了|不现实|不提供|不需要|禁入|不安排|未安排|未发|未联系|未做|未进行|未开展|不是|不开展|免谈)/;
const SCAN_CONNECT_RE = /[、\/／或和及与,，\s“”"'‘’「」《》()（）:：]/g;
const SCAN_PREFIX_FILLER_RE = /(要求|把|做|进行|用|使用|依赖|采用|收集|获取|提供|安排|组|组织|找|请|让|向|对|与|和|或|及|一个|一些|任何|相关|的|类|东西|都|也|均|全部|一律|之类|方式|方法|计划|路由|方案|内容|真人|外部|用户|验证|研究|强制|旧|原)/g;
const SCAN_POST_FILLER_RE = /(类|的|东西|都|也|均|全部|一律|之类|方式|方法|情况|做法|相关|内容|我是|我们是|你们|他们|她们|他|她|它|大家)/g;
const ALLOWED_SRC = '(scripts\\/[A-Za-z0-9_./-]+|docs\\/[A-Za-z0-9_./-]+|reports\\/[A-Za-z0-9_./-]*|pipeline\\/[A-Za-z0-9_./-]*|check_[a-z0-9_]+|--self-test|--contract|self-test|contract|quick|full|微信后台|后台路径|公开资料|公开研究|竞品|原型|人工快照|快照|走查|回归|指标|门禁|数据|测试|fixture|命令|日志|源码|截图|基线|统计)';
const ALLOWED_NEG_BEFORE_RE = /(?:不做|不跑|不看|不统计|不观察|不验证|不依赖|不使用|不参考|不收集|不安排|不设置|无需|禁止|没有|没|未|免|无|不)[^，。；,;后]{0,10}$/;

function normVersion(v) {
  const s = String(v || '').replace(/^v/i, '').trim();
  const m = s.match(/^(\d+)\.(\d+)/);
  if (!m) return null;
  return { full: 'v' + s, key: 'v' + m[1] + '.' + m[2] };
}
function escapeRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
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
function stripComments(text) { return String(text || '').replace(/<!--[\s\S]*?-->/g, ''); }
function cleanLines(text) {
  const out = [];
  const noComments = stripComments(text);
  let fence = null;
  noComments.split(/\r?\n/).forEach(function (line) {
    const fm = /^\s*(```+|~~~+)/.exec(line);
    if (fm) {
      const ch = fm[1][0];
      if (!fence) fence = ch;
      else if (fence === ch) fence = null;
      return;
    }
    if (!fence) out.push(line);
  });
  return out;
}
function structuralLines(text) {
  const lines = stripComments(text).split(/\r?\n/);
  const out = [];
  let fence = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fm = /^\s*(```+|~~~+)/.exec(line);
    if (fm) {
      const ch = fm[1][0];
      if (!fence) fence = ch;
      else if (fence === ch) fence = null;
      continue;
    }
    if (!fence) out.push({ line: line, idx: i });
  }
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
function meaningfulChars(s) { return (String(s || '').match(/[一-鿿A-Za-z0-9]/g) || []).length; }
function normalizeCopy(s) { return String(s || '').replace(/[\s，。、；;：:,.!?！？()（）"'“”‘’\-—`*_]/g, ''); }
function isCopyValue(a, b) {
  const x = normalizeCopy(a), y = normalizeCopy(b);
  if (!x || !y) return false;
  if (x === y) return true;
  if (x.length >= 12 && y.indexOf(x) >= 0) return true;
  if (y.length >= 12 && x.indexOf(y) >= 0) return true;
  return false;
}
function scanInterviewDependency(text) {
  const t = String(text || '').replace(/<!--[\s\S]*?-->/g, ' ').replace(/[​-‍﻿]/g, '').replace(/\*\*|__|~~|`/g, '').replace(/\*/g, '');
  const out = [];
  function stripTerms(s) {
    let prev;
    do { prev = s; s = s.replace(new RegExp(INTERVIEW_BANNED_SRC, 'gi'), '').replace(SCAN_CONNECT_RE, ''); } while (s !== prev);
    return s;
  }
  function isNegated(clause, start, end) {
    const prefix = clause.slice(0, start), suffix = clause.slice(end);
    if (/(?:不是|并非).{0,2}不(?:做|要|安排|进行|想)?$/.test(prefix.slice(-10)) || /(?:不得不|不能不|并非不|并非没有)$/.test(prefix.slice(-8))) return false;
    if (/要求\s*$/.test(prefix) && /^\s*(?:才是|是不允许|不行|禁止)/.test(suffix)) return true;
    const nr = new RegExp(INTERVIEW_NEG_SRC, 'g');
    let m, last = null;
    while ((m = nr.exec(prefix))) last = m;
    if (last) {
      let rest = prefix.slice(last.index + last[0].length);
      rest = stripTerms(rest).replace(SCAN_PREFIX_FILLER_RE, '').replace(SCAN_CONNECT_RE, '');
      if (!rest) return true;
    }
    let s = suffix, prev;
    do { prev = s; s = stripTerms(s).replace(SCAN_POST_FILLER_RE, '').replace(SCAN_CONNECT_RE, ''); } while (s !== prev);
    return INTERVIEW_POST_RE.test(s);
  }
  t.split(/[。！？!?；;\n]/).forEach(function (sent) {
    let prevNeg = false;
    sent.split(/[，,]/).forEach(function (cl) {
      if (!cl.trim()) return;
      const clauses = cl.split(/(但是|然而|不过|改为|而是|转而|同时|另外|另)/).filter(function (c) { return c && c.trim(); });
      let allNeg = true, has = false;
      let localPrev = prevNeg;
      clauses.forEach(function (c) {
        if (/^(但是|然而|不过|改为|而是|转而|同时|另外|另)$/.test(c.trim())) { localPrev = false; return; }
        const re = new RegExp(INTERVIEW_BANNED_SRC, 'gi');
        let m;
        while ((m = re.exec(c))) {
          has = true;
          let neg = isNegated(c, m.index, m.index + m[0].length);
          if (!neg && localPrev) {
            const rest = stripTerms(c).replace(new RegExp(INTERVIEW_NEG_SRC, 'g'), '').replace(SCAN_PREFIX_FILLER_RE, '').replace(SCAN_CONNECT_RE, '');
            if (!rest) neg = true;
          }
          if (!neg) { out.push({ term: m[0], clause: c.trim() }); allNeg = false; }
        }
      });
      const rest = stripTerms(cl).replace(new RegExp(INTERVIEW_NEG_SRC, 'g'), '').replace(SCAN_PREFIX_FILLER_RE, '').replace(SCAN_CONNECT_RE, '');
      prevNeg = has && allNeg && rest === '';
    });
  });
  return out;
}
function hasUnnegatedAllowedEvidence(text) {
  let ok = false;
  String(text || '').split(/[。！？!?；;\n]/).forEach(function (sent) {
    sent.split(/[，,]/).forEach(function (cl) {
      const re = new RegExp(ALLOWED_SRC, 'gi');
      let m;
      while ((m = re.exec(cl))) {
        const pre = cl.slice(0, m.index);
        if (!ALLOWED_NEG_BEFORE_RE.test(pre)) ok = true;
      }
    });
  });
  return ok;
}
function hasPlaceholderValue(s) {
  const t = String(s || '').replace(/`/g, '').trim();
  if (!t) return true;
  if (/\[[^\]]*(?:待填|待补|待定|状态|主题|版本|日期|占位)[^\]]*\]/i.test(t)) return true;
  if (/待填写|待补|待定|TBD|TODO|YYYY|MM-DD|<[^>\n]{1,40}>|…|\.\.\.|^详见|^参见|^见\s*Brief|^同上|^按\s*Brief|^照\s*Brief/i.test(t)) return true;
  if (meaningfulChars(t) < 1) return true;
  return false;
}
function parseFieldBullets(lines) {
  const fields = [];
  let cur = null;
  lines.forEach(function (raw) {
    const line = String(raw || '').replace(/\*\*|`/g, '');
    const bm = /^\s*[-*]\s+(.*)$/.exec(line);
    if (bm) {
      const body = bm[1];
      const idx = body.search(/[：:]/);
      if (idx >= 0) {
        const rawKey = body.slice(0, idx).trim();
        const val = body.slice(idx + 1).trim();
        cur = { key: rawKey, val: val, lines: val ? [val] : [] };
        fields.push(cur);
      } else if (cur) { cur.lines.push(body.trim()); }
      return;
    }
    if (/^\s*$/.test(line)) return;
    if (/^#{1,6}\s/.test(line)) { cur = null; return; }
    if (cur) cur.lines.push(line.trim());
  });
  return fields.map(function (f) {
    return { rawKey: f.key, key: f.key.replace(/\s+/g, '').replace(/（[^）]*）|\([^)]*\)/g, ''), value: f.lines.join('\n').trim() };
  });
}
function validateDecisionValue(raw, label) {
  const v = String(raw || '').replace(/`/g, '').trim().replace(/[。.]$/, '');
  if (!v) return label + ' 为空或占位';
  if (hasPlaceholderValue(v)) return label + ' 为空话/占位';
  if (v === '无需拍板') return null;
  if (/无需拍板/.test(v)) return label + ' 的“无需拍板”必须是完整值，不得后接其他项（如“无需拍板；A”）';
  if (/[；;]/.test(v)) {
    const items = v.split(/[；;]/).map(function (x) { return x.replace(/^\s*(?:\d+[.、)]|[-*])\s*/, '').trim(); }).filter(Boolean);
    if (items.length > 2) return label + ' 最多 2 项（当前 ' + items.length + ' 项）';
    if (!items.length) return label + ' 为空或占位';
  }
  return null;
}
const FEATURE_04_FIELDS = [
  { name: 'brief', re: /^(产品设计Brief|产品设计Brief路径|Brief路径|产品设计Brief文件)$/ },
  { name: 'direction', re: /^(用户原话\/方向|用户原话|方向|用户方向|原话\/方向)$/ },
  { name: 'judgment', re: /^(我的产品判断与设计决策|产品判断与设计决策|产品判断|设计决策|我的产品判断)$/ },
  { name: 'cut', re: /^(砍掉\/不做|不做\/砍掉|砍掉不做|不做什么|不做什么\/砍掉|非目标)$/ },
  { name: 'verify', re: /^(验证方式|验证方法)$/ },
  { name: 'align', re: /^(方向对齐|方向对齐结论)$/ },
  { name: 'decision', re: /^(需用户拍板|需拍板|用户拍板)$/ }
];
function parseZeroFour(text) {
  const lines = structuralLines(text);
  const heads = [];
  lines.forEach(function (o, idx) {
    const m = /^##\s+(.*)$/.exec(o.line);
    if (m && /^0[.．]4(?:\s|$|[：:])/.test(m[1].trim())) heads.push({ title: m[1].trim(), pos: idx });
  });
  if (!heads.length) return { errors: ['缺少 ## 0.4 产品设计 Brief 与方向对齐 小节'], fields: {} };
  if (heads.length > 1) return { errors: ['§0.4 标题重复（只能一个 ## 0.4）'], fields: {} };
  const h = heads[0];
  if (!/产品设计\s*Brief/.test(h.title) || !/方向对齐/.test(h.title)) return { errors: ['§0.4 标题需含“产品设计 Brief”与“方向对齐”'], fields: {} };
  let end = lines.length;
  for (let i = h.pos + 1; i < lines.length; i++) if (/^#{1,3}\s+/.test(lines[i].line)) { end = i; break; }
  const bodyLines = lines.slice(h.pos + 1, end).map(function (o) { return o.line; });
  const cols = parseFieldBullets(bodyLines);
  const map = Object.create(null), errors = [];
  cols.forEach(function (c) {
    let def = null;
    FEATURE_04_FIELDS.forEach(function (d) { if (d.re.test(c.key)) def = d; });
    if (!def) { errors.push('§0.4 含未知字段：' + c.rawKey); return; }
    if (map[def.name]) { errors.push('§0.4 字段重复：' + def.name); return; }
    map[def.name] = c.value;
  });
  FEATURE_04_FIELDS.forEach(function (d) { if (map[d.name] === undefined) errors.push('§0.4 缺少字段：' + d.name); });
  return { errors: errors, fields: map };
}
function normalizeBriefHeading(title) {
  return String(title || '').trim().replace(/^\d+[.、)]?\s*/, '').replace(/\s+/g, '').replace(/（[^）]*）|\([^)]*\)/g, '');
}
function validateBriefDoc(text) {
  const errors = [];
  const lines = structuralLines(text);
  const heads = [];
  lines.forEach(function (o, idx) {
    const m = /^##\s+(.*)$/.exec(o.line);
    if (m) heads.push({ title: m[1].trim(), pos: idx });
  });
  if (heads.length !== 5) errors.push('Brief 必须恰好 5 个 ## 标题（当前 ' + heads.length + ' 个）');
  const kinds = { s1: [], s2: [], s3: [], s4: [], s5: [] };
  const known = [];
  heads.forEach(function (h, hi) {
    const t = normalizeBriefHeading(h.title);
    let kind = null;
    if (/^用户原话(?:\/方向)?$/.test(t)) kind = 's1';
    else if (/^产品判断$/.test(t)) kind = 's2';
    else if (/^设计方案$/.test(t)) kind = 's3';
    else if (/^验证方式$/.test(t)) kind = 's4';
    else if (/^方向对齐\/需用户拍板$/.test(t)) kind = 's5';
    if (!kind) { errors.push('Brief 含未识别/重复 ## 标题：' + h.title); return; }
    const end = hi + 1 < heads.length ? heads[hi + 1].pos : lines.length;
    kinds[kind].push(lines.slice(h.pos + 1, end).map(function (o) { return o.line; }).join('\n'));
  });
  ['s1', 's2', 's3', 's4', 's5'].forEach(function (k) {
    if (kinds[k].length === 0) errors.push('Brief 缺少章节：' + k);
    else if (kinds[k].length > 1) errors.push('Brief 章节重复：' + k);
  });
  if (errors.some(function (e) { return /恰好 5|未识别|缺少章节|重复/.test(e); })) return errors;
  if (/<[^>\n]{1,40}>|YYYY|MM-DD|\[待填|TBD|TODO/.test(text)) errors.push('Brief 含模板占位/未填写内容');
  const s1 = kinds.s1[0], s2 = kinds.s2[0], s3 = kinds.s3[0], s4 = kinds.s4[0], s5 = kinds.s5[0];
  function sectionValueText(body) {
    const out = [];
    body.split(/\r?\n/).forEach(function (line) {
      const t = String(line || '').replace(/^\s*[-*]\s+/, '').trim();
      if (!t) return;
      if (/^###\s+/.test(t)) return;
      const m = /^([^：:]{1,160})[：:]\s*(.*)$/.exec(t);
      if (m) { const rhs = m[2].trim(); if (rhs) out.push(rhs); }
      else out.push(t);
    });
    return out.join('\n');
  }
  function fieldMap(body) {
    const m = Object.create(null);
    parseFieldBullets(body.split(/\r?\n/)).forEach(function (c) {
      const k = c.key.replace(/[（(].*$/, '');
      if (m[k] === undefined) m[k] = c.value;
    });
    return m;
  }
  // §1
  const v1 = sectionValueText(s1);
  if (meaningfulChars(v1) < 10) errors.push('Brief §1 用户原话/方向内容过短（≥10 有效字）');
  const f1 = fieldMap(s1);
  if (!f1['原话/方向'] || hasPlaceholderValue(f1['原话/方向'])) errors.push('Brief §1 缺少/占位 原话/方向');
  if (!f1['我的理解'] || meaningfulChars(f1['我的理解']) < 6 || hasPlaceholderValue(f1['我的理解'])) errors.push('Brief §1 缺少/过短 我的理解');
  // §2
  const f2 = fieldMap(s2), v2 = sectionValueText(s2);
  const req2 = [['目标用户与场景', 8], ['核心问题', 10], ['价值与为什么现在', 8], ['不做什么/砍掉', 6]];
  req2.forEach(function (x) {
    const val = f2[x[0]];
    if (!val || hasPlaceholderValue(val)) errors.push('Brief §2 缺少/占位 字段：' + x[0]);
    else if (meaningfulChars(val) < x[1]) errors.push('Brief §2 字段过短：' + x[0] + '（≥' + x[1] + ' 有效字）');
  });
  if (meaningfulChars(v2) < 20) errors.push('Brief §2 产品判断内容过短（≥20 有效字）');
  // §3
  const f3 = fieldMap(s3), v3 = sectionValueText(s3);
  const req3 = [['核心设计主张', 15], ['关键流程/页面/文案', 12], ['备选方案与取舍', 15], ['延后/砍掉', 6]];
  req3.forEach(function (x) {
    const val = f3[x[0]];
    if (!val || hasPlaceholderValue(val)) errors.push('Brief §3 缺少/占位 字段：' + x[0]);
    else if (meaningfulChars(val) < x[1]) errors.push('Brief §3 字段过短：' + x[0] + '（≥' + x[1] + ' 有效字）');
  });
  if (meaningfulChars(v3) < 25) errors.push('Brief §3 设计方案内容过短（≥25 有效字）');
  if (!/设计|方案|流程|模板|门禁|新增|改为|拆|聚焦|砍|延后|保留/.test(v3)) errors.push('Brief §3 缺少设计/方案/取舍词');
  if (isCopyValue(v1, v2) || isCopyValue(v1, v3) || isCopyValue(v2, v3)) errors.push('Brief 章节内容复述/互相复制（§1/§2/§3 需各自独立）');
  // §4
  if (!/###\s*验证记录/.test(s4)) errors.push('Brief §4 缺少 ### 验证记录 子表');
  let s4Main = s4;
  const vrIdx = s4.indexOf('### 验证记录');
  if (vrIdx >= 0) s4Main = s4.slice(0, vrIdx);
  const v4 = sectionValueText(s4Main);
  const f4 = fieldMap(s4Main);
  const ev4 = f4['可用证据'] || '';
  if (meaningfulChars(v4) < 20) errors.push('Brief §4 验证方式内容过短（≥20 有效字）');
  if (!ev4 || hasPlaceholderValue(ev4)) errors.push('Brief §4 缺少/占位 可用证据 字段');
  else if (meaningfulChars(ev4) < 15 || !hasUnnegatedAllowedEvidence(ev4)) errors.push('Brief §4 可用证据 缺少未否定的允许证据词（现有数据/公开资料/竞品/原型/走查/后台/快照/指标/回归/门禁/命令等）');
  const vr = vrIdx >= 0 ? s4.slice(vrIdx) : '';
  const vrRows = vr.split(/\r?\n/).filter(function (l) { return /^\s*\|/.test(l); });
  const header = vrRows.filter(function (l) { return /日期/.test(l) && /结果/.test(l) && /负责人/.test(l); })[0];
  if (!header) errors.push('Brief §4 验证记录缺少表头（日期/对象/结果/负责人/备注）');
  const dataRows = vrRows.filter(function (l) { return !/^\s*\|?\s*[-:| ]+\|?\s*$/.test(l) && l !== header; });
  if (!dataRows.length || !dataRows.some(function (l) { return !/\[待填|待填写|YYYY|TBD|TODO/.test(l) && meaningfulChars(l.replace(/\|/g, '')) >= 8; })) errors.push('Brief §4 验证记录至少一行有效记录（非占位）');
  // §5
  const f5 = fieldMap(s5);
  const align = f5['方向对齐'];
  const decision = f5['需拍板'];
  if (!align || hasPlaceholderValue(align)) errors.push('Brief §5 缺少/占位 方向对齐');
  else if (meaningfulChars(align) < 10) errors.push('Brief §5 方向对齐内容过短（≥10 有效字）');
  if (!decision || hasPlaceholderValue(decision)) errors.push('Brief §5 缺少/占位 需拍板');
  else { const de = validateDecisionValue(decision, 'Brief §5 需拍板'); if (de) errors.push(de); }
  // whole doc scan
  scanInterviewDependency(text).slice(0, 3).forEach(function (h) {
    errors.push('Brief 含未排除的用户参与式验证依赖：' + h.term + '（' + h.clause.slice(0, 30) + '）');
  });
  return errors;
}
function validateBriefFile(root, rawRel, version) {
  const errors = [];
  const rel = String(rawRel || '').trim().replace(/^`+|`+$/g, '').replace(/^["'“”]+|["'“”]+$/g, '').replace(/\s+/g, '');
  if (!/^docs\/product\/\d{4}-\d{2}-\d{2}-[A-Za-z0-9][A-Za-z0-9._-]*\.md$/.test(rel)) {
    return { errors: ['§0.4 产品设计 Brief 路径必须形如 docs/product/YYYY-MM-DD-<英文名>.md（当前 ' + rel + '）'], text: '', rel: rel };
  }
  const productDir = path.resolve(root, 'docs/product');
  const abs = path.resolve(root, rel);
  if (abs.indexOf(productDir + path.sep) !== 0) return { errors: ['§0.4 Brief 路径越权（必须在 docs/product 下）'], text: '', rel: rel };
  let st;
  try { st = fs.lstatSync(abs); } catch (e) { return { errors: ['§0.4 Brief 文件不存在：' + rel], text: '', rel: rel }; }
  if (st.isSymbolicLink() || !st.isFile()) return { errors: ['§0.4 Brief 必须是真实文件（禁止符号链接/目录）：' + rel], text: '', rel: rel };
  let real, realDir;
  try { real = fs.realpathSync(abs); realDir = fs.realpathSync(productDir); } catch (e) { return { errors: ['§0.4 Brief 路径解析失败：' + rel], text: '', rel: rel }; }
  if (real.indexOf(realDir + path.sep) !== 0) return { errors: ['§0.4 Brief realpath 越权'], text: '', rel: rel };
  const tplAbs = path.resolve(root, 'docs/templates/product-brief.md');
  if (abs === tplAbs || real === tplAbs) return { errors: ['§0.4 Brief 不能指向模板文件'], text: '', rel: rel };
  const text = fs.readFileSync(abs, 'utf8');
  if (version) {
    const ver = typeof version === 'string' ? normVersion(version) : version;
    if (ver) {
      const isPatch = !/\.0$/.test(ver.full.replace(/^v/, ''));
      const token = isPatch ? ver.full : ver.key;
      const re = new RegExp('(^|[^A-Za-z0-9])' + escapeRe(token) + '(\\.[0-9]+)?([^0-9]|$)', 'i');
      if (!re.test(text)) errors.push('§0.4 Brief 未包含版本绑定 ' + token + '（需写 关联 feature：' + token + '）');
    }
  }
  validateBriefDoc(text).forEach(function (e) { errors.push('§0.4 ' + e); });
  return { errors: errors, text: text, rel: rel };
}
function validateFeatureText(text, opts) {
  const options = (typeof opts === 'string') ? { root: opts } : (opts || {});
  const root = options.root || ROOT;
  const version = options.version || null;
  const errors = [];
  const lv = parseLevel(text);
  if (lv.error) errors.push(lv.error);
  const level = lv.level || '';
  const codePaths = extractCodePaths(text);
  const techPaths = getTechPaths(text);
  let gates = [];
  let briefRel = '';
  if (level === 'L0') {
    if (lv.basis && !L0_BASIS_RE.test(lv.basis)) errors.push('L0 依据须含 错别字|纯文案|单页微样式|无逻辑小修');
    if (!codePaths.length) errors.push('L0 缺少正向代码改动路径');
    if (!techPaths.length) errors.push('L0 缺少 ### 3.2 技术实现 代码路径');
    codePaths.forEach(function (p) {
      if (L0_DENY_RE.test(p) || !L0_ALLOW_RE.test(p)) errors.push('L0 仅允许 miniprogram 下 *.wxml/*.wxss 文本/微样式路径（JS 文案按 L1）：' + p);
    });
  } else {
    const gateSection = getSection(text, /^#{1,3}\s*(?:\*\*)?\s*0[.．]3[.、]?\s*产品七问/, /^#{1,2}\s/);
    const g = parseGates(gateSection);
    g.errs.forEach(function (e) { errors.push(e); });
    gates = g.values;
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
  }
  // §0.4 强制所有级别（含 L0 与模板占位）
  const p04 = parseZeroFour(text);
  p04.errors.forEach(function (e) { errors.push(e); });
  const f = p04.fields || {};
  if (Object.keys(f).length) {
    const briefRaw = f.brief || '';
    const bv = validateBriefFile(root, briefRaw, version);
    briefRel = bv.rel || '';
    bv.errors.forEach(function (e) { errors.push(e); });
    if (!f.direction || hasPlaceholderValue(f.direction)) errors.push('§0.4 用户原话/方向 为空或占位');
    else if (meaningfulChars(f.direction) < 10) errors.push('§0.4 用户原话/方向 内容过短（≥10 有效字）');
    if (!f.judgment || hasPlaceholderValue(f.judgment)) errors.push('§0.4 我的产品判断与设计决策 为空或占位');
    else {
      if (meaningfulChars(f.judgment) < 15) errors.push('§0.4 我的产品判断与设计决策 内容过短（≥15 有效字）');
      if (!/设计|决策|判断|方案|取舍|流程|门禁|模板|默认|新增|改为|拆|聚焦|补全|规范|校验|固化/.test(f.judgment)) errors.push('§0.4 判断缺少设计/决策/方案/取舍词');
      if (isCopyValue(f.judgment, f.direction)) errors.push('§0.4 判断复述用户原话/方向（需产品专家补全）');
    }
    if (!f.cut || hasPlaceholderValue(f.cut)) errors.push('§0.4 砍掉/不做 为空或占位');
    else if (meaningfulChars(f.cut) < 6) errors.push('§0.4 砍掉/不做 内容过短（≥6 有效字）');
    if (!f.verify || hasPlaceholderValue(f.verify)) errors.push('§0.4 验证方式 为空或占位');
    else {
      if (meaningfulChars(f.verify) < 12) errors.push('§0.4 验证方式 内容过短（≥12 有效字）');
      if (!hasUnnegatedAllowedEvidence(f.verify)) errors.push('§0.4 验证方式 缺少未否定允许证据词');
    }
    if (!f.align || hasPlaceholderValue(f.align)) errors.push('§0.4 方向对齐 为空或占位');
    else {
      if (meaningfulChars(f.align) < 8) errors.push('§0.4 方向对齐 内容过短（≥8 有效字）');
      if (!/方向|对齐|一致|对应|偏离/.test(f.align)) errors.push('§0.4 方向对齐 缺少方向/对齐/一致/对应词');
    }
    if (!f.decision || hasPlaceholderValue(f.decision)) errors.push('§0.4 需用户拍板 为空或占位');
    else { const de = validateDecisionValue(f.decision, '§0.4 需用户拍板'); if (de) errors.push(de); }
  }
  // whole-document interview scan (feature + Brief via brief validation)
  scanInterviewDependency(text).slice(0, 4).forEach(function (h) {
    errors.push('feature 含未排除的用户参与式验证依赖：' + h.term + '（' + h.clause.slice(0, 30) + '）');
  });
  return { ok: errors.length === 0, errors: errors, level: level, gates: gates, briefPath: briefRel };
}
function checkVersion(root, version) {
  const ver = normVersion(version);
  if (!ver) return { ok: false, errors: ['invalid version: ' + version] };
  const fp = findVersionDoc(root, 'docs/features', ver);
  if (!fp) return { ok: false, errors: ['feature doc not found for ' + version + ' (expected docs/features/' + ver.key + '-*.md)'] };
  const r = validateFeatureText(fs.readFileSync(fp, 'utf8'), { root: root, version: ver });
  return { ok: r.ok, errors: r.errors, level: r.level, featurePath: fp, briefPath: r.briefPath || '' };
}
function readJson(p) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return null; } }
function contractIssues(root) {
  const errors = [];
  function read(rel) { try { return fs.readFileSync(path.join(root, rel), 'utf8'); } catch (e) { return ''; } }
  function need(rel, tokens, label) {
    const t = read(rel);
    if (!t) { errors.push(rel + ' missing'); return; }
    tokens.forEach(function (k) { if (t.indexOf(k) < 0) errors.push((label || rel) + ' missing ' + k); });
  }
  const claude = read('CLAUDE.md');
  ['product-gates', 'check_product_gates', '产品七问', 'product-design-brief', '0.4 产品设计 Brief', '不安排访谈', '所有级别（含 L0）'].forEach(function (k) { if (claude.indexOf(k) < 0) errors.push('CLAUDE.md missing ' + k); });
  const featureTpl = read('docs/templates/feature.md');
  if (featureTpl.indexOf('## 0.3 产品七问') < 0) errors.push('feature template missing ## 0.3 产品七问');
  ['## 0.4 产品设计 Brief 与方向对齐', '产品设计 Brief：', '需用户拍板：', 'Gate 2 预检：', '所有级别强制'].forEach(function (k) { if (featureTpl.indexOf(k) < 0) errors.push('feature template missing ' + k); });
  if (/严格 L0 可跳过|L1\+ 必填；严格 L0/.test(featureTpl)) errors.push('feature template still advertises L0 skip for Brief/preflight');
  const tv = validateFeatureText(featureTpl, { root: root, version: null });
  if (tv.ok) errors.push('feature template must fail validation (placeholder level/0.3/0.4)');
  if (!tv.errors.some(function (e) { return e.indexOf('级别') >= 0; })) errors.push('template must fail with level error');
  if (!tv.errors.some(function (e) { return /产品七问|状态/.test(e); })) errors.push('template must fail with 0.3/status error');
  if (!tv.errors.some(function (e) { return /0\.4|产品设计 Brief/.test(e); })) errors.push('template must fail with 0.4 error');
  const briefTpl = read('docs/templates/product-brief.md');
  if (!briefTpl) errors.push('docs/templates/product-brief.md missing');
  else {
    ['关联 feature：v<版本号>', '用户原话/方向', '产品判断', '设计方案', '验证方式', '方向对齐', '### 验证记录', '需拍板：'].forEach(function (k) { if (briefTpl.indexOf(k) < 0) errors.push('product-brief template missing ' + k); });
    const btv = validateBriefDoc(briefTpl);
    if (btv.length === 0) errors.push('product-brief template must fail validation (placeholders)');
  }
  need('.claude/skills/product-design-brief/SKILL.md', ['产品设计 Brief', '五段', '不依赖访谈', '需拍板', 'L0', 'product-change-loop', 'interview-guard'], 'product-design-brief skill');
  need('.claude/skills/product-design-brief/references/interview-guard.md', ['必测正例', '必测反例', '用户投票选哪个更好', '双重否定', '无法安排'], 'interview-guard reference');
  need('.claude/skills/product-gates/SKILL.md', ['产品七问', 'check_product_gates', '已明确', '不适用', '0.4', 'product-design-brief', '不安排访谈', '所有级别'], 'product-gates skill');
  need('.claude/skills/product-gates/references/pm-frameworks.md', ['phuryn', 'deanpeters', 'CC BY-NC-SA', 'MIT'], 'pm-frameworks');
  need('docs/product/SOURCES.md', ['CC BY-NC-SA 4.0', 'phuryn', 'deanpeters-Product-Manager-Skills-LICENSE'], 'SOURCES.md');
  need('.claude/skills/product-lead/SKILL.md', ['product-gates', '产品七问', 'product-design-brief', '0.4', '不安排访谈', '产品设计 Brief', '所有级别'], 'product-lead skill');
  const pl = read('.claude/skills/product-lead/SKILL.md');
  if (/访谈计划/.test(pl)) errors.push('product-lead still mentions 访谈计划');
  if (/路由输出（L1\+/.test(pl)) errors.push('product-lead route output still L1+-only');
  need('.claude/skills/product-change-loop/SKILL.md', ['product-gates', '产品七问', 'check_product_gates', 'product-design-brief', '0.4', 'L0：1 个评审', '所有级别（含 L0）'], 'product-change-loop skill');
  const loop = read('.claude/skills/product-change-loop/SKILL.md');
  if (/L1\+ 改动必须先有/.test(loop)) errors.push('product-change-loop route still L1+-only');
  need('docs/ops/product-change-sop.md', ['0.3 产品七问', 'check_product_gates', 'L0', '待验证假设', '不适用', '3.2 产品设计 Brief', 'product-design-brief', '0.4', 'Gate 2 预检', '所有级别（含 L0）', '不安排访谈'], 'SOP');
  const sop = read('docs/ops/product-change-sop.md');
  if (/所有 L1\+ 改动先由/.test(sop)) errors.push('SOP route still L1+-only');
  if (/L0 豁免但留一行记录/.test(sop)) errors.push('SOP still has old L0 Post-review exemption');
  need('docs/templates/review.md', ['产品设计 Brief：', 'Gate 2 预检：', '方向对齐审查：', '非访谈验证审查：', 'L0 / L1 / L2 / L3'], 'review template');
  const rvTpl = read('docs/templates/review.md');
  if (/严格 L0 可跳过|L1\+ 必填；严格 L0/.test(rvTpl)) errors.push('review template still advertises L0 skip');
  need('.claude/skills/product-change-loop/references/reviewer-prompts.md', ['directionAlignment', 'nonInterviewVerification', '方向对齐审查', '非访谈验证审查', '产品设计 Brief'], 'reviewer prompts');
  const sch = readJson(path.join(root, '.claude/skills/product-change-loop/references/review-output.schema.json'));
  if (!sch) errors.push('review-output.schema.json missing/invalid');
  else {
    const req = Array.isArray(sch.required) ? sch.required : [];
    ['directionAlignment', 'nonInterviewVerification', 'briefPath'].forEach(function (k) { if (req.indexOf(k) < 0) errors.push('review schema required missing ' + k); });
  }
  need('.claude/skills/product-change-loop/references/gate-checklists.md', ['产品设计 Brief', '方向对齐审查', '非访谈验证审查', '不安排访谈'], 'gate-checklists');
  need('docs/product/README.md', ['product-design-brief', '产品设计 Brief', '不安排访谈'], 'docs/product/README.md');
  // research files: frontmatter valid + project rule in body + forbidden strings absent
  const research = [
    '.claude/skills/pm-discovery/SKILL.md', '.claude/skills/pm-synthesize-research/SKILL.md', '.claude/skills/role-ux-researcher/SKILL.md',
    '.claude/skills/ux-ui-review/SKILL.md', '.claude/agents/ux-researcher.md', '.claude/agents/product-manager.md'
  ];
  const refs = [
    '.claude/skills/pm-discovery/references/discovery-interview-prep.md',
    '.claude/skills/ux-ui-review/references/usability-testing-frameworks.md', '.claude/skills/ux-ui-review/references/persona-methodology.md',
    '.claude/skills/ux-ui-review/references/journey-mapping-guide.md', '.claude/skills/ux-ui-review/references/example-personas.md',
    '.claude/skills/ux-ui-review/assets/research_plan_template.md'
  ];
  const forbidden = ['Always interview 5-10', 'Conduct interviews, surveys, or usability tests', 'Run structured problem interviews', 'Create recruitment criteria', '45-60 min per interview', 'Diary study, interviews', 'Schedule 5-10 interviews', 'Recruit participants', 'user interviews', 'Obtain proper consent', 'Consent and recording permission', 'Participant Criteria', 'Session Structure (60 minutes)', 'Think-aloud', 'Plan Usability Test', 'Prepare moderator guide', 'Task progression', 'Task completion rate', 'Time on task', 'User satisfaction', 'Consent form ready', 'Consent obtained', 'Cold outreach', 'gift card', 'Get consent', 'Unmoderated remote', 'Guerrilla', '5+ participants', '5-10 people', 'Interview Framework', 'Exit interviews', 'Consent and recording'];
  research.forEach(function (rel) {
    const t = read(rel);
    if (!t) { errors.push(rel + ' missing'); return; }
    if (!/^---\n[\s\S]*?\n---\n/.test(t)) errors.push(rel + ' frontmatter malformed');
    else {
      const fm = /^---\n([\s\S]*?)\n---\n/.exec(t)[1];
      if (!/^name:/m.test(fm) || !/^description:/m.test(fm)) errors.push(rel + ' frontmatter missing name/description');
      if (fm.indexOf('本项目规则（2027-01-02）') >= 0) errors.push(rel + ' project rule inside frontmatter');
      const after = t.slice(t.indexOf('\n---\n', 4) + 5);
      if (after.indexOf('本项目规则（2027-01-02）') < 0) errors.push(rel + ' missing project rule in body');
    }
    forbidden.forEach(function (f) { if (t.indexOf(f) >= 0) errors.push(rel + ' contains forbidden: ' + f); });
  });
  refs.forEach(function (rel) {
    const t = read(rel);
    if (!t) { errors.push(rel + ' missing'); return; }
    if (t.indexOf('本项目规则（2027-01-02）') < 0) errors.push(rel + ' missing project rule');
    forbidden.forEach(function (f) { if (t.indexOf(f) >= 0) errors.push(rel + ' contains forbidden: ' + f); });
  });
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
      const trg = suit.triggers || [];
      ['.claude/skills/product-design-brief/**', 'docs/templates/product-brief.md', '.claude/skills/product-change-loop/references/reviewer-prompts.md', 'docs/templates/review.md'].forEach(function (m) {
        if (trg.indexOf(m) < 0) errors.push('product-gates-contract triggers missing ' + m);
      });
    }
    const meta = (cfg.pulse || []).filter(function (p) { return p.id === 'meta'; })[0];
    if (!meta) errors.push('regression.config.json missing meta pulse');
    else {
      if ((meta.suites || []).indexOf('product-gates-contract') < 0) errors.push('meta pulse missing product-gates-contract');
      const match = meta.match || [];
      ['.claude/skills/product-gates/**', '.claude/skills/product-lead/**', '.claude/skills/product-change-loop/**', '.claude/skills/product-design-brief/**', 'docs/templates/feature.md', 'docs/templates/product-brief.md', 'docs/templates/review.md', '.claude/skills/product-change-loop/references/reviewer-prompts.md', '.claude/skills/product-change-loop/references/review-output.schema.json', '.claude/skills/product-change-loop/references/gate-checklists.md', 'docs/ops/product-change-sop.md', 'scripts/check_product_gates.js', 'scripts/release.sh', 'docs/product/SOURCES.md', 'docs/product/README.md'].forEach(function (m) {
        if (match.indexOf(m) < 0) errors.push('meta pulse match missing ' + m);
      });
      if (match.indexOf('docs/features/**') >= 0 || match.indexOf('docs/reviews/**') >= 0) errors.push('meta pulse match must not include docs/features/** or docs/reviews/**');
    }
  }
  const reg = readJson(path.join(root, 'docs/goals/registry.json'));
  if (!reg) errors.push('registry missing/invalid');
  else {
    ['R-032', 'R-034'].forEach(function (rid) {
      const r = (reg.requirements || []).filter(function (x) { return x.id === rid; })[0];
      if (!r) { errors.push('registry missing ' + rid); return; }
      ['title', 'goalIds', 'capabilityIds', 'implementation', 'tests', 'releaseEvidence', 'reviewAfter'].forEach(function (k) { if (!r[k] || (Array.isArray(r[k]) && !r[k].length)) errors.push(rid + ' missing ' + k); });
      ['C-005', 'C-006'].forEach(function (cid) {
        const c = (reg.capabilities || []).filter(function (x) { return x.id === cid; })[0];
        if (!c || (c.requirements || []).indexOf(rid) < 0) errors.push(rid + ' not linked to ' + cid);
      });
    });
  }
  return errors;
}
function selfTest() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'product-gates-'));
  function write(rel, body) { const p = path.join(root, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, body); }
  const BRIEF_REL = 'docs/product/2027-01-02-v9.9-demo.md';
  const BRIEF_TEXT = '# v9.9.0 产品设计流程 demo · 产品设计 Brief\n\n> 日期：2027-01-02；主导：product-lead\n> 关联 feature：v9.9.0\n\n## 1. 用户原话/方向\n- 原话/方向：用户要求把方向到产品设计的流程固化，不直接照字面施工，也不安排真人访谈或问卷。\n- 我的理解：先由产品专家补全判断与设计，再用项目内可执行证据验证。\n\n## 2. 产品判断\n- 目标用户与场景：项目团队与后续助手在收到方向类需求时使用该流程。\n- 核心问题：缺少前置产品设计会让实现偏离方向，或依赖不可得的外部验证。\n- 价值与为什么现在：在下一个功能前固化流程，减少返工与重复提醒。\n- 不做什么/砍掉：不安排真人访谈或问卷，不改产品界面与数据结构。\n\n## 3. 设计方案\n- 核心设计主张：新增五段产品设计 Brief 模板、skill 与 0.4 门禁，强制先设计后实现。\n- 关键流程/页面/文案：用户给方向后先生成 Brief，再由 feature 记录设计与验证，然后进入评审和实现。\n- 备选方案与取舍：只写规范不加门禁容易跳过；依赖外部协作不现实；因此只做本地模板加机器门禁。\n- 延后/砍掉：不新增第二套流程，不改历史文档，超过两项决策写默认假设。\n\n## 4. 验证方式（不依赖访谈/问卷/联系用户）\n- 可用证据（现有代码/数据、公开资料/竞品、原型走查、微信后台路径、人工快照、可测指标、回归/门禁）：以现有数据、回归/门禁与人工快照为证据，运行 check_product_gates self-test 与 contract，执行 quick/full 回归，并按 4 周统计 5 个 feature 的 Brief 合规率。\n- 假设与指标：4 周内 5 个 L1+ feature 中至少 4 个合规，返工次数 ≤1 次。\n- 止损/复盘：4 周后复盘；若流于形式则保留门禁并调整字段。\n\n### 验证记录\n| 日期 | 对象/来源 | 结果 | 负责人 | 备注 |\n|---|---|---|---|---|\n| 2027-01-02 | v2.27–v2.30 docs/reviews 人工复核 + 门禁 self-test | 基线返工 0 次；门禁正反 fixture 通过 | product-lead | 4 周后抽查 5 个 feature |\n\n## 5. 方向对齐 / 需用户拍板（最多 2 项）\n- 方向对齐（我的设计对应你哪句话）：默认产品设计对应产品专家设计，非访谈验证对应不安排外部研究，流程固化对应 Brief 加门禁。\n- 需拍板：无需拍板\n';
  write(BRIEF_REL, BRIEF_TEXT);
  const GATE04 = '\n## 0.4 产品设计 Brief 与方向对齐（所有级别强制；用户给方向时先产出）\n\n- 产品设计 Brief：`' + BRIEF_REL + '`\n- 用户原话/方向：用户要求把方向到产品设计的流程固化，不把原话当施工单，也不安排真人访谈或问卷。\n- 我的产品判断与设计决策：把方向到产品设计 Brief 设为默认前置流程，新增模板/技能/门禁并校验版本路径与验证方式。\n- 砍掉/不做：不安排真人访谈或问卷，不做第二套流程，不改产品界面与数据结构，不保留按字面小改豁免。\n- 验证方式：现有门禁 self-test/contract 与 quick/full 回归、Gate 2 前 check_product_gates、4 周后独立 reviewer 抽查 Brief。\n- 方向对齐：与用户方向一致，默认产品专家设计、非访谈验证、流程固化落到 Brief 与门禁。\n- 需用户拍板：无需拍板\n';
  const base = '## 0.1 技能路由\n- 主导技能：product-lead\n- 本次启用技能：product-change-loop, product-design-brief\n\n## 0.3 产品七问\n\n' +
    '- 1. 用户与场景：[已明确] 项目团队在评审时使用该模板检查 7 个方向，避免只堆功能不验证价值。\n' +
    '- 2. 价值主张与定位：[已明确] 定位为可执行、可检查的门槛，解决只堆功能不验证价值的差异。\n' +
    '- 3. 核心体验闭环：[已明确] 填写模板 → 评审实现 → release.sh 与 quick 自动检查，缺失直接失败。\n' +
    '- 4. 内容/数据质量与信任：[已明确] 状态仅允许三类，待验证写验证方式，不适用的原因必须具体，self-test 覆盖正反。\n' +
    '- 5. 留存与理由：[待验证假设] 验证：观察后续 5 个 feature 的填写率指标（基线 0% → 目标 ≥80%），按 4 周周期复盘。\n' +
    '- 6. 增长与分发：[待验证假设] 验证：以 quick 命中率和拦截次数为指标，跟踪 30 天复用与误拦并按周复盘。\n' +
    '- 7. 商业化与护城河：[待验证假设] 验证：统计返工次数与低价值功能数，目标 2 个月内成本下降 30%，按指标复盘。\n';
  const l2 = '# demo\n> 日期：2027-01-01\n> 级别：L2（依据：发布门禁 + quick 套件）\n\n' + base + GATE04 + '\n## 0. 目标对齐\n- Capability ID：C-005\n\n### 3.2 技术实现\n| 文件 | 改动 |\n|---|---|\n| `scripts/check_product_gates.js` | 新增门禁 |\n\nPost-review: pass\n';
  write('docs/features/v9.9-demo.md', l2);
  const r0 = checkVersion(root, '9.9.0');
  const ok1 = r0.ok;
  if (!ok1) console.error('SELFTEST_BASE_ERR', r0.errors);
  // helpers
  function writeFeature(t) { write('docs/features/v9.9-demo.md', t); }
  function errsOf(t) { return checkVersion(root, '9.9.0').errors; }
  // missing section
  writeFeature('# demo\n> 级别：L2（依据：测试）\n\n## 0. 目标对齐\n- 无\n');
  const badNoSec = !checkVersion(root, '9.9.0').ok;
  // missing gate / duplicate / extra 8
  writeFeature(l2.replace('- 7. 商业化与护城河：[待验证假设] 验证：统计返工次数与低价值功能数，目标 2 个月内成本下降 30%，按指标复盘。', ''));
  const badMissing = !checkVersion(root, '9.9.0').ok;
  writeFeature(l2.replace('\n## 0. 目标对齐', '\n- 1. 用户与场景：[已明确] 重复编号的正文内容需要至少十个字符才能通过检查。\n\n## 0. 目标对齐'));
  const badDup = !checkVersion(root, '9.9.0').ok;
  writeFeature(l2.replace('\n## 0. 目标对齐', '\n- 8. 额外：[已明确] 额外编号不属于七个方向，必须被解析器拒绝。\n\n## 0. 目标对齐'));
  const badExtra = !checkVersion(root, '9.9.0').ok;
  // status / placeholder / short / copy / direction / verify
  writeFeature(l2.replace('[已明确] 定位为可执行、可检查的门槛，解决只堆功能不验证价值的差异。', '[状态] 定位为可执行、可检查的门槛，解决只堆功能不验证价值的差异。'));
  const badStatus = !checkVersion(root, '9.9.0').ok && errsOf(l2.replace('[已明确] 定位为可执行、可检查的门槛，解决只堆功能不验证价值的差异。', '[状态] 定位为可执行、可检查的门槛，解决只堆功能不验证价值的差异。')).some(function (e) { return /产品七问|状态/.test(e); });
  writeFeature(l2.replace('[已明确] 定位为可执行、可检查的门槛，解决只堆功能不验证价值的差异。', '[已明确] 详见立项文档'));
  const badPlaceholder = !checkVersion(root, '9.9.0').ok;
  writeFeature(l2.replace('[已明确] 定位为可执行、可检查的门槛，解决只堆功能不验证价值的差异。', '[已明确] 定位为门槛'));
  const badShort = !checkVersion(root, '9.9.0').ok;
  writeFeature(l2.replace('- 2. 价值主张与定位：[已明确] 定位为可执行、可检查的门槛，解决只堆功能不验证价值的差异。', '- 2. 价值主张与定位：[已明确] 填写模板 → 评审实现 → release.sh 与 quick 自动检查，缺失直接失败。'));
  const badCopy = !checkVersion(root, '9.9.0').ok;
  writeFeature(l2.replace('[已明确] 定位为可执行、可检查的门槛，解决只堆功能不验证价值的差异。', '[已明确] 这是足够长的正文但完全没有对应方向关键词存在。'));
  const badDir = !checkVersion(root, '9.9.0').ok;
  writeFeature(l2.replace('[待验证假设] 验证：观察后续 5 个 feature 的填写率指标（基线 0% → 目标 ≥80%），按 4 周周期复盘。', '[待验证假设] 后续测试一下再看'));
  const badVerify1 = !checkVersion(root, '9.9.0').ok;
  writeFeature(l2.replace('[待验证假设] 验证：观察后续 5 个 feature 的填写率指标（基线 0% → 目标 ≥80%），按 4 周周期复盘。', '[待验证假设] 验证：后续 5 个指标'));
  const badVerify2 = !checkVersion(root, '9.9.0').ok;
  writeFeature(l2.replace('[待验证假设] 验证：观察后续 5 个 feature 的填写率指标（基线 0% → 目标 ≥80%），按 4 周周期复盘。', '[待验证假设] 验证：2 个月后跟踪留存指标'));
  const okVerify2 = checkVersion(root, '9.9.0').ok;
  writeFeature(l2.replace('[待验证假设] 验证：观察后续 5 个 feature 的填写率指标（基线 0% → 目标 ≥80%），按 4 周周期复盘。', '[待验证假设] 验证：4 周后观察留存变化'));
  const okVerify3 = checkVersion(root, '9.9.0').ok;
  // NA rules
  writeFeature(l2.replace('[待验证假设] 验证：以 quick 命中率和拦截次数为指标，跟踪 30 天复用与误拦并按周复盘。', '[不适用] 原因：本项目暂不涉及该方向，仅作记录'));
  const badNa = !checkVersion(root, '9.9.0').ok;
  writeFeature(l2.replace('[待验证假设] 验证：以 quick 命中率和拦截次数为指标，跟踪 30 天复用与误拦并按周复盘。', '[不适用] 原因：本项目暂不涉及留存方向，无需填写'));
  const badNa2 = !checkVersion(root, '9.9.0').ok;
  writeFeature(l2.replace('[待验证假设] 验证：以 quick 命中率和拦截次数为指标，跟踪 30 天复用与误拦并按周复盘。', '[不适用] 原因：纯内部工具链测试，不面向用户，不涉及增长分发。'));
  const okNa = checkVersion(root, '9.9.0').ok;
  writeFeature(l2.replace('[待验证假设] 验证：以 quick 命中率和拦截次数为指标，跟踪 30 天复用与误拦并按周复盘。', '[不适用] 纯内部工具链测试，不面向用户，不涉及增长分发。'));
  const badNaNoReason = !checkVersion(root, '9.9.0').ok;
  writeFeature(l2.replace('[待验证假设] 验证：以 quick 命中率和拦截次数为指标，跟踪 30 天复用与误拦并按周复盘。', '[不适用] 原因：本项目暂不涉及该方向。'));
  const badNaGeneric = !checkVersion(root, '9.9.0').ok;
  writeFeature(l2.replace('[已明确] 定位为可执行、可检查的门槛，解决只堆功能不验证价值的差异。', '[已明确] 用户无需额外操作即可看到定位价值与差异，减少只堆功能的问题。'));
  const okContainsWu = checkVersion(root, '9.9.0').ok;
  // L1
  const l1 = l2.replace('级别：L2（依据：发布门禁 + quick 套件）', '级别：L1（依据：小改动）');
  writeFeature(l1.replace('- 1. 用户与场景：[已明确] 项目团队在评审时使用该模板检查 7 个方向，避免只堆功能不验证价值。', '- 1. 用户与场景：[不适用] 原因：纯内部工具链测试，不面向用户。'));
  const badL1g1 = !checkVersion(root, '9.9.0').ok;
  writeFeature(l1);
  const okL1 = checkVersion(root, '9.9.0').ok;
  if (!okL1) console.error('SELFTEST_L1_ERR', errsOf(l1));
  const l1na3 = l1.replace('- 3. 核心体验闭环：[已明确] 填写模板 → 评审实现 → release.sh 与 quick 自动检查，缺失直接失败。', '- 3. 核心体验闭环：[不适用] 原因：纯文档更新，不改变用户体验。').replace('- 4. 内容/数据质量与信任：[已明确] 状态仅允许三类，待验证写验证方式，不适用的原因必须具体，self-test 覆盖正反。', '- 4. 内容/数据质量与信任：[不适用] 原因：纯文档更新，不涉及数据质量。').replace('- 5. 留存与理由：[待验证假设] 验证：观察后续 5 个 feature 的填写率指标（基线 0% → 目标 ≥80%），按 4 周周期复盘。', '- 5. 留存与理由：[不适用] 原因：纯文档更新，不涉及用户留存。');
  writeFeature(l1na3);
  const okL1Na3 = checkVersion(root, '9.9.0').ok;
  // L2 NA fails; refactor exception
  writeFeature(l2.replace('[已明确] 定位为可执行、可检查的门槛，解决只堆功能不验证价值的差异。', '[不适用] 原因：纯内部工具链测试，不面向用户。'));
  const badL2Na = !checkVersion(root, '9.9.0').ok;
  const refac = '# demo\n级别：L2（依据：内部重构）\nCapability ID：C-005\n\n## 0.3 产品七问\n\n- 1. 用户与场景：[不适用] 纯内部重构：仅调整内部脚本结构，不改变任何用户场景与界面。\n- 2. 价值主张与定位：[不适用] 纯内部重构：仅整理门禁脚本实现，定位与产品价值不变。\n- 3. 核心体验闭环：[不适用] 纯内部重构：不影响任何用户路径与产品体验流程。\n- 4. 内容/数据质量与信任：[不适用] 纯内部重构：不改变数据口径与来源，只复用已有校验。\n- 5. 留存与理由：[待验证假设] 验证：观察 4 周内脚本复用次数指标是否提升 20%，按周复盘。\n- 6. 增长与分发：[待验证假设] 验证：以 quick 命中率指标跟踪 30 天内误拦次数下降 50%，按周复盘。\n- 7. 商业化与护城河：[不适用] 原因：纯内部工具链测试，不面向用户付费与商业场景。\n' + GATE04 + '\n### 3.2 技术实现\n| 文件 | 改动 |\n|---|---|\n| `scripts/helper.js` | 调整内部实现 |\n| `tests/l1/case.js` | 新增测试 |\n';
  writeFeature(refac);
  const okRefac = checkVersion(root, '9.9.0').ok;
  if (!okRefac) console.error('SELFTEST_REFAC_ERR', errsOf(refac));
  writeFeature(refac.replace('`scripts/helper.js` | 调整内部实现', '`miniprogram/pages/demo/demo.wxml` | 调整内部实现'));
  const badRefacUi = !checkVersion(root, '9.9.0').ok;
  writeFeature(refac.replace('### 3.2 技术实现\n| 文件 | 改动 |\n|---|---|\n| `scripts/helper.js` | 调整内部实现 |\n| `tests/l1/case.js` | 新增测试 |', ''));
  const badRefacNo32 = !checkVersion(root, '9.9.0').ok;
  // L0 now requires Brief + §0.4 too
  write('miniprogram/pages/detail/detail.wxml', '<view>错别字</view>\n');
  const l0 = '# demo\n> 级别：L0（依据：错别字）\n\n' + GATE04 + '\n### 3.2 技术实现\n| 文件 | 改动 |\n|---|---|\n| `miniprogram/pages/detail/detail.wxml` | 文案错别字修正 |\n\n评审：docs/reviews/v9.9-demo.md\n';
  writeFeature(l0);
  const okL0 = checkVersion(root, '9.9.0').ok;
  if (!okL0) console.error('SELFTEST_L0_ERR', errsOf(l0));
  writeFeature(l0.replace('\n## 0.4 产品设计 Brief 与方向对齐（所有级别强制；用户给方向时先产出）', '\n## 0.4x removed'));
  const badL0No04 = !checkVersion(root, '9.9.0').ok;
  writeFeature(l0.replace('detail.wxml', 'detail.js'));
  const badL0js = !checkVersion(root, '9.9.0').ok;
  writeFeature(l0.replace('miniprogram/pages/detail/detail.wxml', 'miniprogram/app.wxss'));
  const badL0app = !checkVersion(root, '9.9.0').ok;
  writeFeature(l0.replace('### 3.2 技术实现\n| 文件 | 改动 |\n|---|---|\n| `miniprogram/pages/detail/detail.wxml` | 文案错别字修正 |', '无代码文件'));
  const badL0noPath = !checkVersion(root, '9.9.0').ok;
  writeFeature(l0.replace('依据：错别字', '依据：改'));
  const badL0basis = !checkVersion(root, '9.9.0').ok && errsOf(l0.replace('依据：错别字', '依据：改')).some(function (e) { return /依据/.test(e); });
  // prefix/multiline
  const quoted = l2.replace('> 级别：L2', '>   级别：L2').replace('- 2. 价值主张与定位：[已明确] 定位为可执行、可检查的门槛，解决只堆功能不验证价值的差异。', '- 2. **价值主张与定位**：[已明确] 定位为可执行、可检查的门槛，\n  解决只堆功能不验证价值的差异。');
  writeFeature(quoted);
  const okPrefix = checkVersion(root, '9.9.0').ok;
  // pure doc L1
  const pureDoc = '# demo\n级别：L1（依据：文档流程）\n\n' + base + GATE04 + '\n## 0. 目标对齐\n- Capability ID：C-006\n';
  writeFeature(pureDoc);
  const okPureDoc = checkVersion(root, '9.9.0').ok;
  if (!okPureDoc) console.error('SELFTEST_PUREDOC_ERR', errsOf(pureDoc));
  const patchNeedsOwn = !checkVersion(root, '9.9.1').ok;
  // level missing / invalid / template copy
  writeFeature(l2.replace('级别：L2（依据：发布门禁 + quick 套件）\n', ''));
  const badNoLevel = !checkVersion(root, '9.9.0').ok;
  writeFeature(l2.replace('级别：L2（依据：发布门禁 + quick 套件）', '级别：L2 / L3（依据：）'));
  const badLevelFormat = !checkVersion(root, '9.9.0').ok;
  const tplCopy = '# vX\n> 级别：L?（依据：）\n\n## 0.3 产品七问\n\n- 1. 用户与场景：[状态] ...\n';
  writeFeature(tplCopy);
  const badTpl = !checkVersion(root, '9.9.0').ok;
  // ---- §0.4 / Brief new cases ----
  writeFeature(l2.replace(GATE04, ''));
  const badNo04 = !checkVersion(root, '9.9.0').ok && errsOf(l2.replace(GATE04, '')).some(function (e) { return /0\.4|产品设计 Brief/.test(e); });
  writeFeature(l2.replace(BRIEF_REL, 'docs/product/2027-01-02-missing.md'));
  const badBriefMissing = !checkVersion(root, '9.9.0').ok;
  writeFeature(l2.replace('`' + BRIEF_REL + '`', '`docs/product/../templates/product-brief.md`'));
  const badBriefTraversal = !checkVersion(root, '9.9.0').ok;
  writeFeature(l2.replace(BRIEF_REL, 'docs/templates/product-brief.md'));
  const badBriefTplPath = !checkVersion(root, '9.9.0').ok;
  writeFeature(l2.replace('BRIEF_REL', BRIEF_REL));
  // bad brief content
  function withBrief(mut) { write(BRIEF_REL, mut(BRIEF_TEXT)); writeFeature(l2); return checkVersion(root, '9.9.0').ok; }
  const badBriefNoSection = !withBrief(function (t) { return t.replace('## 3. 设计方案', '## 3. 其他'); });
  const badBriefPlaceholder = !withBrief(function (t) { return t.replace('以现有数据、回归/门禁与人工快照为证据', '[待填写]'); });
  const badBriefHollow = !withBrief(function (t) { return t.replace('- 备选方案与取舍：只写规范不加门禁容易跳过；依赖外部协作不现实；因此只做本地模板加机器门禁。', '- 备选方案与取舍：[待填写]'); });
  const badBriefVersion = !withBrief(function (t) { return t.replace(/v9\.9\.0/g, 'v8.8.0'); });
  const badBriefInterview = !withBrief(function (t) { return t.replace('运行 check_product_gates self-test 与 contract', '上线后访谈 5 位用户并做问卷回收 10 份，运行回归'); });
  const badBriefAllNeg = !withBrief(function (t) { return t.replace('以现有数据、回归/门禁与人工快照为证据，运行 check_product_gates self-test 与 contract，执行 quick/full 回归，并按 4 周统计 5 个 feature 的 Brief 合规率。', '不做数据验证、不跑回归、不看指标。'); });
  const badBriefDecision3 = !withBrief(function (t) { return t.replace('- 需拍板：无需拍板', '- 需拍板：方案 A；方案 B；方案 C'); });
  const okBriefDecision2 = withBrief(function (t) { return t.replace('- 需拍板：无需拍板', '- 需拍板：方案 A；方案 B'); });
  const badBriefDecisionMixed = !withBrief(function (t) { return t.replace('- 需拍板：无需拍板', '- 需拍板：无需拍板；方案 A'); });
  const badBriefNoRecord = !withBrief(function (t) { return t.replace('### 验证记录', '### 其他'); });
  const badBriefCopy = !withBrief(function (t) { return t.replace('## 2. 产品判断\n- 目标用户与场景：项目团队与后续助手在收到方向类需求时使用该流程。\n- 核心问题：缺少前置产品设计会让实现偏离方向，或依赖不可得的外部验证。\n- 价值与为什么现在：在下一个功能前固化流程，减少返工与重复提醒。\n- 不做什么/砍掉：不安排真人访谈或问卷，不改产品界面与数据结构。', '## 2. 产品判断\n- 目标用户与场景：用户要求把方向到产品设计的流程固化，不直接照字面施工，也不安排真人访谈或问卷。先由产品专家补全判断与设计，再用项目内可执行证据验证。\n- 核心问题：与上文完全相同的复述内容用于测试复制检测。\n- 价值与为什么现在：与上文完全相同的复述内容用于测试复制检测。\n- 不做什么/砍掉：与上文完全相同的复述内容用于测试复制检测。'); });
  // restore brief
  write(BRIEF_REL, BRIEF_TEXT);
  const badFeatureInterview03 = (function () { const t = l2.replace('[待验证假设] 验证：观察后续 5 个 feature 的填写率指标（基线 0% → 目标 ≥80%），按 4 周周期复盘。', '[待验证假设] 验证：4 周后访谈 5 位用户是否继续使用'); writeFeature(t); return !checkVersion(root, '9.9.0').ok; })();
  const badFeatureInterview04 = (function () { const t = l2.replace('- 验证方式：现有门禁 self-test/contract 与 quick/full 回归、Gate 2 前 check_product_gates、4 周后独立 reviewer 抽查 Brief。', '- 验证方式：上线后做 5 次用户体验测试，并结合公开数据复盘'); writeFeature(t); return !checkVersion(root, '9.9.0').ok; })();
  const badExternalUser = (function () { const t = l2.replace('- 验证方式：现有门禁 self-test/contract 与 quick/full 回归、Gate 2 前 check_product_gates、4 周后独立 reviewer 抽查 Brief。', '- 验证方式：依赖外部用户的验证并结合现行公开数据复盘'); writeFeature(t); return !checkVersion(root, '9.9.0').ok; })();
  const okWhitelist = (function () { const t = l2.replace('- 验证方式：现有门禁 self-test/contract 与 quick/full 回归、Gate 2 前 check_product_gates、4 周后独立 reviewer 抽查 Brief。', '- 验证方式：表单让用户填写手机号、访问用户数据、查找用户、邀请用户分享、让用户确认清理缓存、收集错误日志、对比用户提供的数据、竞品 survey、问题丢回用户、用户投票选哪个更好；结合现有数据与回归复盘。'); writeFeature(t); return checkVersion(root, '9.9.0').ok; })();
  const okPrefixBridge = (function () { const t = l2.replace('- 砍掉/不做：不安排真人访谈或问卷，不做第二套流程，不改产品界面与数据结构，不保留按字面小改豁免。', '- 砍掉/不做：本项目无法安排访谈与问卷，明确禁止依赖访谈/问卷/联系用户作为验证前提，也不做第二套流程。'); writeFeature(t); return checkVersion(root, '9.9.0').ok; })();
  const badDecision3Feature = (function () { const t = l2.replace('- 需用户拍板：无需拍板', '- 需用户拍板：方案 A；方案 B；方案 C'); writeFeature(t); return !checkVersion(root, '9.9.0').ok; })();
  const okDecision2Feature = (function () { const t = l2.replace('- 需用户拍板：无需拍板', '- 需用户拍板：方案 A；方案 B'); writeFeature(t); return checkVersion(root, '9.9.0').ok; })();
  const badDecisionMixedFeature = (function () { const t = l2.replace('- 需用户拍板：无需拍板', '- 需用户拍板：无需拍板；方案 A'); writeFeature(t); return !checkVersion(root, '9.9.0').ok; })();
  const badDup04 = (function () { const t = l2.replace('\n## 0. 目标对齐', '\n' + GATE04 + '\n## 0. 目标对齐'); writeFeature(t); return !checkVersion(root, '9.9.0').ok; })();
  const badQuoted04 = (function () { const t = l2.replace('\n## 0.4 产品设计 Brief 与方向对齐（所有级别强制；用户给方向时先产出）', '\n> ## 0.4 产品设计 Brief 与方向对齐（所有级别强制；用户给方向时先产出）'); writeFeature(t); return !checkVersion(root, '9.9.0').ok; })();
  const badDupField = (function () { const t = l2.replace('- 砍掉/不做：不安排真人访谈或问卷，不做第二套流程，不改产品界面与数据结构，不保留按字面小改豁免。', '- 砍掉/不做：不安排真人访谈或问卷，不做第二套流程，不改产品界面与数据结构，不保留按字面小改豁免。\n- 砍掉/不做：重复字段内容足够长。'); writeFeature(t); return !checkVersion(root, '9.9.0').ok; })();
  const badJudgmentCopy = (function () { const dir = '用户要求把方向到产品设计的流程固化，不把原话当施工单，也不安排真人访谈或问卷。'; const t = l2.replace('- 我的产品判断与设计决策：把方向到产品设计 Brief 设为默认前置流程，新增模板/技能/门禁并校验版本路径与验证方式。', '- 我的产品判断与设计决策：' + dir); writeFeature(t); return !checkVersion(root, '9.9.0').ok; })();
  // restore feature
  writeFeature(l2);
  const okRestored = checkVersion(root, '9.9.0').ok;

  // ---- guard-specific positive/negative cases (post-review) ----
  function scanOk(s) { return scanInterviewDependency(s).length === 0; }
  const guardPosPass = ['不做访谈，问卷', '用户无法提供访谈，访谈类的东西都不要做', '本项目无法安排访谈', '明确禁止依赖访谈/问卷/联系用户作为验证前提', '不做访谈/问卷/联系用户或要求用户提供研究样本作为验证或阻塞', '无访谈验证', '不生成访谈计划', '删除“访谈计划/问卷”路由', '不含“访谈计划”', '去掉访谈依赖', '访谈禁入底线', '访谈我是给不了你的', '访谈/问卷/联系用户均不安排', '未安排访谈，未发问卷，未联系用户', '缺失访谈不是 blocker，要求访谈才是 blocker', '表单让用户填写手机号、访问用户数据、查找用户、邀请用户分享、让用户确认清理缓存、收集错误日志、对比用户提供的数据、竞品 survey、问题丢回用户、用户登录验证、用户投票选哪个更好'].every(scanOk);
  const guardNegFail = ['不做访谈，改为问卷', '不做访谈，同时做问卷', '不做访谈，而是用问卷', '不做访谈，改为联系用户', '用户配合测试新流程 1 周', 'recruit participants for 5 sessions', '5 sessions with think-aloud', 'moderator guide + consent form', '用户回访 5 人', '焦点小组', 'user interview', 'usability test', '不得不访谈', '不做问卷，先访谈 5 位用户', '要求用户提供研究样本', '外部用户验证 + 公开资料', '组织 2 场用户共创工作坊', '做 5 次用户体验测试', '未否定的访谈依赖', '用户提供使用数据'].every(function (x) { return !scanOk(x); });
  // ---- contract fixture ----
  function contractFixture() {
    const cr = fs.mkdtempSync(path.join(os.tmpdir(), 'product-gates-c-'));
    function w(rel, body) { const p = path.join(cr, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, body); }
    w('CLAUDE.md', 'product-gates check_product_gates 产品七问 product-design-brief 0.4 产品设计 Brief 不安排访谈 所有级别（含 L0） product-lead check_skill_evidence');
    w('docs/templates/feature.md', '# tpl\n> 级别：L?（依据：）\n## 0.1 技能路由\n## 0.2 技能证据\n- Gate 2 预检：\n## 0.3 产品七问\n- 1. 用户与场景：[状态] x\n- 2. 价值主张与定位：[状态] x\n- 3. 核心体验闭环：[状态] x\n- 4. 内容/数据质量与信任：[状态] x\n- 5. 留存与理由：[状态] x\n- 6. 增长与分发：[状态] x\n- 7. 商业化与护城河：[状态] x\n## 0.4 产品设计 Brief 与方向对齐（所有级别强制；用户给方向时先产出）\n- 产品设计 Brief：`docs/product/YYYY-MM-DD-<主题>.md`\n- 用户原话/方向：[待填写]\n- 我的产品判断与设计决策：[待填写]\n- 砍掉/不做：[待填写]\n- 验证方式：[待填写]\n- 方向对齐：[待填写]\n- 需用户拍板：[待填写]\n');
    w('docs/templates/product-brief.md', '# <主题> · 产品设计 Brief\n> 日期：YYYY-MM-DD\n> 关联 feature：v<版本号>\n## 1. 用户原话/方向\n- 原话/方向：[待填写]\n- 我的理解：[待填写]\n## 2. 产品判断\n- 目标用户与场景：[待填写]\n- 核心问题：[待填写]\n- 价值与为什么现在：[待填写]\n- 不做什么/砍掉：[待填写]\n## 3. 设计方案\n- 核心设计主张：[待填写]\n- 关键流程/页面/文案：[待填写]\n- 备选方案与取舍：[待填写]\n- 延后/砍掉：[待填写]\n## 4. 验证方式（不依赖访谈/问卷/联系用户）\n- 可用证据：[待填写]\n- 假设与指标：[待填写]\n- 止损/复盘：[待填写]\n### 验证记录\n| 日期 | 对象/来源 | 结果 | 负责人 | 备注 |\n|---|---|---|---|---|\n| YYYY-MM-DD | [待填写] | [待填写] | [待填写] | [待填写] |\n## 5. 方向对齐 / 需用户拍板（最多 2 项）\n- 方向对齐（我的设计对应你哪句话）：[待填写]\n- 需拍板：[待填写]\n');
    w('.claude/skills/product-design-brief/SKILL.md', '产品设计 Brief 五段 不依赖访谈 需拍板 L0 product-change-loop interview-guard');
    w('.claude/skills/product-design-brief/references/interview-guard.md', '必测正例 必测反例 用户投票选哪个更好 双重否定 无法安排');
    w('.claude/skills/product-gates/SKILL.md', '产品七问 check_product_gates 已明确 不适用 0.4 product-design-brief 不安排访谈 所有级别');
    w('.claude/skills/product-gates/references/pm-frameworks.md', 'phuryn deanpeters CC BY-NC-SA MIT 仅参考 不 vendor');
    w('docs/product/SOURCES.md', 'CC BY-NC-SA 4.0 phuryn deanpeters-Product-Manager-Skills-LICENSE');
    w('.claude/skills/product-lead/SKILL.md', 'product-gates 产品七问 product-design-brief 0.4 不安排访谈 产品设计 Brief 所有级别');
    w('.claude/skills/product-change-loop/SKILL.md', 'product-gates 产品七问 check_product_gates product-design-brief 0.4 L0：1 个评审 所有级别（含 L0）');
    w('docs/ops/product-change-sop.md', '0.3 产品七问 check_product_gates L0 待验证假设 不适用 3.2 产品设计 Brief product-design-brief 0.4 Gate 2 预检 所有级别（含 L0） 不安排访谈');
    w('docs/templates/review.md', '产品设计 Brief： Gate 2 预检： 方向对齐审查： 非访谈验证审查： L0 / L1 / L2 / L3');
    w('.claude/skills/product-change-loop/references/reviewer-prompts.md', 'directionAlignment nonInterviewVerification 方向对齐审查 非访谈验证审查 产品设计 Brief');
    w('.claude/skills/product-change-loop/references/review-output.schema.json', JSON.stringify({ required: ['directionAlignment', 'nonInterviewVerification', 'briefPath'] }));
    w('.claude/skills/product-change-loop/references/gate-checklists.md', '产品设计 Brief 方向对齐审查 非访谈验证审查 不安排访谈');
    w('docs/product/README.md', 'product-design-brief 产品设计 Brief 不安排访谈');
    const research = ['.claude/skills/pm-discovery/SKILL.md', '.claude/skills/pm-synthesize-research/SKILL.md', '.claude/skills/role-ux-researcher/SKILL.md', '.claude/skills/ux-ui-review/SKILL.md', '.claude/agents/ux-researcher.md', '.claude/agents/product-manager.md'];
    const refs = ['.claude/skills/pm-discovery/references/discovery-interview-prep.md', '.claude/skills/ux-ui-review/references/usability-testing-frameworks.md', '.claude/skills/ux-ui-review/references/persona-methodology.md', '.claude/skills/ux-ui-review/references/journey-mapping-guide.md', '.claude/skills/ux-ui-review/references/example-personas.md', '.claude/skills/ux-ui-review/assets/research_plan_template.md'];
    const rule = '> **本项目规则（2027-01-02）**：不安排用户访谈/问卷/联系用户；仅整理用户主动提供的现成材料。\n\n';
    research.forEach(function (rel) { w(rel, '---\nname: x\ndescription: y\n---\n\n' + rule + '内容'); });
    refs.forEach(function (rel) { w(rel, '# ref\n\n' + rule + '内容'); });
    w('scripts/release.sh', '#!/bin/bash\n# gate: check_product_gates\nrun_step check_skill_evidence node "$ROOT/scripts/check_skill_evidence.js" "$VERSION"\nrun_step check_product_gates node "$ROOT/scripts/check_product_gates.js" "$VERSION"\nrun_step check_pages check_pages_gate\nrun_step upload do_upload\n');
    const cfg = { suites: [{ id: 'product-gates-contract', tier: 'quick', required: true, command: ['node', 'scripts/check_product_gates.js', '--contract', '--self-test'], triggers: ['.claude/skills/product-design-brief/**', 'docs/templates/product-brief.md', '.claude/skills/product-change-loop/references/reviewer-prompts.md', 'docs/templates/review.md'] }], pulse: [{ id: 'meta', match: ['.claude/skills/product-gates/**', '.claude/skills/product-lead/**', '.claude/skills/product-change-loop/**', '.claude/skills/product-design-brief/**', 'docs/templates/feature.md', 'docs/templates/product-brief.md', 'docs/templates/review.md', '.claude/skills/product-change-loop/references/reviewer-prompts.md', '.claude/skills/product-change-loop/references/review-output.schema.json', '.claude/skills/product-change-loop/references/gate-checklists.md', 'docs/ops/product-change-sop.md', 'scripts/check_product_gates.js', 'scripts/release.sh', 'docs/product/SOURCES.md', 'docs/product/README.md'], suites: ['product-gates-contract'] }] };
    w('testing/regression.config.json', JSON.stringify(cfg));
    const reg = { requirements: [
      { id: 'R-032', title: 't', goalIds: ['G-001'], capabilityIds: ['C-005', 'C-006'], implementation: ['a'], tests: ['t'], releaseEvidence: ['e'], reviewAfter: 'r' },
      { id: 'R-034', title: 't', goalIds: ['G-001'], capabilityIds: ['C-005', 'C-006'], implementation: ['a'], tests: ['t'], releaseEvidence: ['e'], reviewAfter: 'r' }
    ], capabilities: [{ id: 'C-005', requirements: ['R-032', 'R-034'] }, { id: 'C-006', requirements: ['R-032', 'R-034'] }] };
    w('docs/goals/registry.json', JSON.stringify(reg));
    return cr;
  }
  let cr = contractFixture();
  const c0 = contractIssues(cr);
  if (c0.length) console.error('SELFTEST_CONTRACT_ERR', c0);
  const okContract = c0.length === 0;
  function contractBad(mut) { const c = contractFixture(); mut(c); const e = contractIssues(c); fs.rmSync(c, { recursive: true, force: true }); return e.length > 0; }
  const badCRel = contractBad(function (c) { const p = path.join(c, 'scripts/release.sh'); fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace('run_step check_product_gates node "$ROOT/scripts/check_product_gates.js" "$VERSION"\n', '')); });
  const badCIndent = contractBad(function (c) { const p = path.join(c, 'scripts/release.sh'); fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace('run_step check_product_gates', '  run_step check_product_gates')); });
  const badCOrder = contractBad(function (c) { const p = path.join(c, 'scripts/release.sh'); fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace('run_step check_product_gates node "$ROOT/scripts/check_product_gates.js" "$VERSION"\nrun_step check_pages check_pages_gate\nrun_step upload do_upload', 'run_step check_pages check_pages_gate\nrun_step upload do_upload\nrun_step check_product_gates node "$ROOT/scripts/check_product_gates.js" "$VERSION"')); });
  const badCSuite = contractBad(function (c) { const p = path.join(c, 'testing/regression.config.json'); const j = JSON.parse(fs.readFileSync(p, 'utf8')); j.suites[0].tier = 'full'; fs.writeFileSync(p, JSON.stringify(j)); });
  const badCReq = contractBad(function (c) { const p = path.join(c, 'testing/regression.config.json'); const j = JSON.parse(fs.readFileSync(p, 'utf8')); j.suites[0].required = false; fs.writeFileSync(p, JSON.stringify(j)); });
  const badCCmd = contractBad(function (c) { const p = path.join(c, 'testing/regression.config.json'); const j = JSON.parse(fs.readFileSync(p, 'utf8')); j.suites[0].command = ['node', 'scripts/check_product_gates.js']; fs.writeFileSync(p, JSON.stringify(j)); });
  const badCPulse = contractBad(function (c) { const p = path.join(c, 'testing/regression.config.json'); const j = JSON.parse(fs.readFileSync(p, 'utf8')); j.pulse[0].match.push('docs/features/**'); fs.writeFileSync(p, JSON.stringify(j)); });
  const badCTemplate = contractBad(function (c) { const p = path.join(c, 'docs/templates/feature.md'); fs.copyFileSync(path.join(root, 'docs/features/v9.9-demo.md'), p); });
  const badCReg = contractBad(function (c) { const p = path.join(c, 'docs/goals/registry.json'); const j = JSON.parse(fs.readFileSync(p, 'utf8')); j.requirements = []; fs.writeFileSync(p, JSON.stringify(j)); });
  const badCSkill = contractBad(function (c) { fs.unlinkSync(path.join(c, '.claude/skills/product-gates/SKILL.md')); });
  const badCNoSuite = contractBad(function (c) { const p = path.join(c, 'testing/regression.config.json'); const j = JSON.parse(fs.readFileSync(p, 'utf8')); j.suites = []; fs.writeFileSync(p, JSON.stringify(j)); });
  const badCPulseSuite = contractBad(function (c) { const p = path.join(c, 'testing/regression.config.json'); const j = JSON.parse(fs.readFileSync(p, 'utf8')); j.pulse[0].suites = []; fs.writeFileSync(p, JSON.stringify(j)); });
  const badCRefs = contractBad(function (c) { fs.unlinkSync(path.join(c, '.claude/skills/product-gates/references/pm-frameworks.md')); });
  const badCSources = contractBad(function (c) { const p = path.join(c, 'docs/product/SOURCES.md'); fs.writeFileSync(p, 'no license'); });
  const badCLink = contractBad(function (c) { const p = path.join(c, 'docs/goals/registry.json'); const j = JSON.parse(fs.readFileSync(p, 'utf8')); j.capabilities[0].requirements = []; fs.writeFileSync(p, JSON.stringify(j)); });
  const badCBriefTpl = contractBad(function (c) { fs.unlinkSync(path.join(c, 'docs/templates/product-brief.md')); });
  const badCBriefPass = contractBad(function (c) { fs.writeFileSync(path.join(c, 'docs/templates/product-brief.md'), BRIEF_TEXT); });
  const badCDesignSkill = contractBad(function (c) { fs.unlinkSync(path.join(c, '.claude/skills/product-design-brief/SKILL.md')); });
  const badCGuard = contractBad(function (c) { fs.unlinkSync(path.join(c, '.claude/skills/product-design-brief/references/interview-guard.md')); });
  const badCLeadInterview = contractBad(function (c) { const p = path.join(c, '.claude/skills/product-lead/SKILL.md'); fs.appendFileSync(p, '\n访谈计划'); });
  const badCReviewTpl = contractBad(function (c) { const p = path.join(c, 'docs/templates/review.md'); fs.writeFileSync(p, 'no fixed lines'); });
  const badCResearchRule = contractBad(function (c) { const p = path.join(c, '.claude/skills/pm-discovery/SKILL.md'); fs.writeFileSync(p, '---\nname: x\ndescription: y\n---\n\nno rule'); });
  const badCResearchFrontmatter = contractBad(function (c) { const p = path.join(c, '.claude/skills/pm-discovery/SKILL.md'); fs.writeFileSync(p, '---\n> 本项目规则（2027-01-02）\nname: x\ndescription: y\n---\n\nbody'); });
  const badCResearchForbidden = contractBad(function (c) { const p = path.join(c, '.claude/skills/pm-discovery/SKILL.md'); fs.appendFileSync(p, '\nAlways interview 5-10'); });
  const badCMetaPath = contractBad(function (c) { const p = path.join(c, 'testing/regression.config.json'); const j = JSON.parse(fs.readFileSync(p, 'utf8')); j.pulse[0].match = j.pulse[0].match.filter(function (x) { return x !== '.claude/skills/product-design-brief/**'; }); fs.writeFileSync(p, JSON.stringify(j)); });
  const badCReg34 = contractBad(function (c) { const p = path.join(c, 'docs/goals/registry.json'); const j = JSON.parse(fs.readFileSync(p, 'utf8')); j.requirements = j.requirements.filter(function (x) { return x.id !== 'R-034'; }); fs.writeFileSync(p, JSON.stringify(j)); });
  const badCTemplateSkip = contractBad(function (c) { const p = path.join(c, 'docs/templates/review.md'); fs.appendFileSync(p, '\nL1+ 必填；严格 L0 可跳过'); });
  fs.rmSync(cr, { recursive: true, force: true });
  fs.rmSync(root, { recursive: true, force: true });
  const checks = { ok1, guardPosPass, guardNegFail, badNoSec, badMissing, badDup, badExtra, badStatus, badPlaceholder, badShort, badCopy, badDir, badVerify1, badVerify2, okVerify2, okVerify3, badNa, badNa2, okNa, badNaNoReason, badNaGeneric, okContainsWu, badL1g1, okL1, okL1Na3, badL2Na, okRefac, badRefacUi, badRefacNo32, okL0, badL0No04, badL0js, badL0app, badL0noPath, badL0basis, okPrefix, okPureDoc, patchNeedsOwn, badNoLevel, badLevelFormat, badTpl, badNo04, badBriefMissing, badBriefTraversal, badBriefTplPath, badBriefNoSection, badBriefPlaceholder, badBriefHollow, badBriefVersion, badBriefInterview, badBriefAllNeg, badBriefDecision3, okBriefDecision2, badBriefDecisionMixed, badBriefNoRecord, badBriefCopy, badFeatureInterview03, badFeatureInterview04, badExternalUser, okWhitelist, okPrefixBridge, badDecision3Feature, okDecision2Feature, badDecisionMixedFeature, badDup04, badQuoted04, badDupField, badJudgmentCopy, okRestored, okContract, badCRel, badCIndent, badCOrder, badCSuite, badCReq, badCCmd, badCPulse, badCTemplate, badCReg, badCSkill, badCNoSuite, badCPulseSuite, badCRefs, badCSources, badCLink, badCBriefTpl, badCBriefPass, badCDesignSkill, badCGuard, badCLeadInterview, badCReviewTpl, badCResearchRule, badCResearchFrontmatter, badCResearchForbidden, badCMetaPath, badCReg34, badCTemplateSkip };
  const failed = Object.keys(checks).filter(function (k) { return !checks[k]; });
  if (failed.length) { console.error('PRODUCT_GATES_SELFTEST_FAILED ' + JSON.stringify(failed)); process.exit(1); }
  console.log('PRODUCT_GATES_SELFTEST_OK');
  process.exit(0);
}
function writePreflightArtifact(versionArg, r) {
  const ver = normVersion(versionArg);
  if (!ver) return '';
  const dir = path.join(ROOT, 'reports/product-gates');
  fs.mkdirSync(dir, { recursive: true });
  const full = ver.full;
  const out = path.join(dir, full + '.txt');
  const featureRel = path.relative(ROOT, r.featurePath || '');
  const lines = [
    'PRODUCT_GATES_OK ' + String(versionArg).replace(/^v/i, '') + ' level=' + r.level,
    'Version: ' + full,
    'Brief: ' + (r.briefPath || ''),
    'Feature: ' + featureRel,
    'CheckedAt: ' + new Date().toISOString()
  ];
  fs.writeFileSync(out, lines.join('\n') + '\n');
  return out;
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
    const artifact = writePreflightArtifact(v, r);
    console.log('PRODUCT_GATES_OK ' + String(v).replace(/^v/i, '') + ' level=' + r.level + (artifact ? ' artifact=' + path.relative(ROOT, artifact) : ''));
  }
}
module.exports = { checkVersion: checkVersion, contractIssues: contractIssues, validateFeatureText: validateFeatureText, validateBriefDoc: validateBriefDoc, scanInterviewDependency: scanInterviewDependency, normVersion: normVersion, findVersionDoc: findVersionDoc };
