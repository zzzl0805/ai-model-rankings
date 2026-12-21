'use strict';
// trendScan 纯函数模块（可本地 node 测试，不依赖 wx-server-sdk）
const crypto = require('crypto');

const VERSION = '1.0';
const MAX_DAILY = 20;
const MAX_OBSERVING = 10;
const HIGH_NUM = 8000;
const CAND_NUM = 6000;
const COOLDOWN_7D_MS = 7 * 86400 * 1000;
const HIGH_COOLDOWN_MS = 3600 * 1000;
const FETCH_TIMEOUT_MS = 5000;
const FETCH_TOTAL_MS = 20000;
const BJ_OFFSET = 8 * 3600 * 1000;
const VENDORS = ['openai', 'google', 'anthropic', 'alibaba', 'meta', 'xai', 'mistral', 'microsoft', 'bytedance', 'tencent', 'baidu', 'moonshot', 'zhipu', 'z-ai', 'spacexai'];
const URL_HOSTS = ['huggingface.co', 'news.ycombinator.com', 'github.com', 'openrouter.ai', 'cdn.jsdelivr.net', 'news.google.com', 'www.baidu.com', 'www.qbitai.com'];

function sha1_40(s) {
  return crypto.createHash('sha1').update(String(s), 'utf8').digest('hex').slice(0, 40);
}
function baseName(name) {
  return String(name || '').replace(/\s*\([^()]*\)\s*$/, '').trim();
}
function canonicalKey(s) {
  s = String(s == null ? '' : s).normalize('NFKC').toLowerCase().trim();
  s = s.replace(/\s*\([^()]*\)\s*$/, '').trim();
  for (let n = 0; n < 3; n++) {
    let changed = false;
    for (const v of VENDORS) {
      if (s.startsWith(v) && s.length > v.length) {
        const rest = s.slice(v.length);
        if (' \t:/'.indexOf(rest[0]) >= 0) { s = rest.replace(/^[ \t:/]+/, ''); changed = true; break; }
      }
    }
    if (!changed) break;
  }
  return s.replace(/[^a-z0-9\u4e00-\u9fff]+/g, '');
}
function sanitizeGpt(s) {
  let x = String(s == null ? '' : s);
  x = x.replace(/OpenAI\s*GPT-/gi, 'OpenAI-');
  x = x.replace(/OpenAI\s+GPT\b/gi, 'OpenAI');
  x = x.replace(/ChatGPT/gi, 'OpenAI');
  x = x.replace(/GPT/gi, 'OpenAI');
  x = x.replace(/OpenAI\s+OpenAI/gi, 'OpenAI').replace(/OpenAI-OpenAI/gi, 'OpenAI');
  return x;
}
function slugify(name) {
  return baseName(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}
function buildLandingOverride(c) {
  if (!c || c.status !== 'new') return null;
  const key = canonicalKey(c.query);
  if (!key || key !== String(c.canonicalKey || '')) return null;
  const rawBase = baseName(c.query);
  const display = sanitizeGpt(rawBase).slice(0, 60);
  const slug = slugify(rawBase);
  if (!display || !slug) return null;
  return {
    slug,
    canonicalKey: key,
    query: display,
    title: display + ' 排名与价格',
    description: display + ' 的最新排名、API 价格、上下文与关键规格。',
    score: Number(c.scoreNum) / 100,
    source: 'trend',
    updatedAt: new Date(),
  };
}
function sha1Hex(s) {
  return crypto.createHash('sha1').update(String(s), 'utf8').digest('hex').slice(0, 40);
}
function bjParts(epochSec) {
  const d = new Date(Number(epochSec) * 1000 + BJ_OFFSET);
  const p2 = (n) => (n < 10 ? '0' + n : String(n));
  return { date: d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()), hour: p2(d.getUTCHours()) };
}
function bjDate(epochSec) { return bjParts(epochSec).date; }
function bjHour(epochSec) { return Number(bjParts(epochSec).hour); }
function sigTag(epochSec) {
  const d = new Date(Number(epochSec) * 1000 + BJ_OFFSET);
  const p2 = (n) => (n < 10 ? '0' + n : String(n));
  return 'sig-' + d.getUTCFullYear() + p2(d.getUTCMonth() + 1) + p2(d.getUTCDate()) + '-' + p2(d.getUTCHours());
}
function tagCandidates(epochSec, maxAgeSec) {
  const out = [];
  const age = maxAgeSec || 24 * 3600;
  const maxH = Math.min(24, Math.max(1, Math.floor(age / 3600)));
  for (let h = 0; h <= maxH; h++) {
    const t = Number(epochSec) - h * 3600;
    const tag = sigTag(t);
    if (out.indexOf(tag) < 0) out.push(tag);
  }
  return out;
}
function isAllowedUrl(u) {
  if (typeof u !== 'string' || !u || u.length > 500) return false;
  if (/[\u0000-\u001f\u007f\s]/.test(u)) return false;
  let parsed;
  try { parsed = new URL(u); } catch (e) { return false; }
  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.port && parsed.port !== '443') return false;
  if (URL_HOSTS.indexOf(parsed.hostname) < 0) return false;
  return true;
}
function decToNum(score) {
  const n = Math.round(Number(score) * 100);
  return isFinite(n) ? n : NaN;
}
function validateCandidate(c) {
  if (!c || typeof c !== 'object') return { ok: false, reason: 'not_object' };
  const key = canonicalKey(c.query);
  if (!key || key !== String(c.canonicalKey || '')) return { ok: false, reason: 'canonical_mismatch' };
  const num = Number.isInteger(c.scoreNum) ? c.scoreNum : decToNum(c.score);
  if (!isFinite(num) || num < 0 || num > 10000) return { ok: false, reason: 'bad_score' };
  if (!Array.isArray(c.signals) || !c.signals.length) return { ok: false, reason: 'no_signals' };
  if (!Array.isArray(c.evidence) || !c.evidence.length) return { ok: false, reason: 'no_evidence' };
  const sigs = [];
  let hasSafeUrl = false;
  for (const s of c.signals) {
    if (!s || typeof s !== 'object') return { ok: false, reason: 'bad_signal' };
    if (!['ranking_diff', 'hf', 'hn', 'github', 'news', 'cn_media', 'baidu_hot'].includes(s.source)) return { ok: false, reason: 'bad_source' };
    const sub = Math.max(0, Math.min(100, Math.round(Number(s.subScore) || 0)));
    const url = isAllowedUrl(s.url) ? s.url : '';
    if (url) hasSafeUrl = true;
    sigs.push({ source: s.source, metric: String(s.metric || '').slice(0, 40), value: s.value, subScore: sub, at: String(s.at || '').slice(0, 40), url });
  }
  const ev = c.evidence.slice(0, 12).map((x) => String(x || '').slice(0, 300));
  if (!hasSafeUrl) return { ok: false, reason: 'no_safe_url' };
  const st = ['new', 'reviewing', 'adopted', 'ignored'].indexOf(c.status) >= 0 ? c.status : 'new';
  const act = ['create_page', 'rewrite_title', 'observe'].indexOf(c.suggestedAction) >= 0 ? c.suggestedAction : 'observe';
  return {
    ok: true,
    data: {
      query: baseName(c.query).slice(0, 80) || String(c.query).slice(0, 80),
      canonicalKey: key,
      scoreNum: num,
      score: Math.round(num) / 100,
      status: st,
      signals: sigs,
      evidence: ev,
      suggestedAction: act,
    },
  };
}
function validateObserving(o) {
  if (!o || typeof o !== 'object') return null;
  const q = String(o.query || '').slice(0, 80);
  const key = canonicalKey(q);
  if (!q || !key) return null;
  const src = ['openrouter', 'hf', 'baidu_hot'].includes(o.source) ? o.source : 'openrouter';
  if (isAllowedUrl(o.url) === false && o.url) return null;
  const fallback = src === 'hf' ? 'https://huggingface.co/' : (src === 'baidu_hot' ? 'https://www.baidu.com/' : 'https://openrouter.ai/');
  return { query: q, canonicalKey: key, source: src, at: String(o.at || '').slice(0, 40), url: isAllowedUrl(o.url) ? o.url : fallback };
}
function escHtml(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function safeSubject(s) {
  return String(s || '').replace(/[\r\n]+/g, ' ').slice(0, 120);
}
function validSingleEmail(s) {
  s = String(s || '').trim();
  if (!s || /[,\s;<>"']/.test(s)) return '';
  return /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(s) ? s : '';
}
function buildEmail(kind, items, extra) {
  const today = extra && extra.date ? extra.date : '';
  let subject, intro;
  if (kind === 'failure') {
    subject = safeSubject('[AI模型排行] 热词信号读取失败');
    intro = '外部信号连续读取失败，请检查 signals 分支 / jsDelivr / trendScan 日志。';
  } else if (kind === 'high') {
    subject = safeSubject('[AI模型排行] 高优先热词候选');
    intro = '新的高分候选（仅外部公开数据）：';
  } else {
    subject = safeSubject('[AI模型排行] 热词候选每日汇总 · ' + today);
    intro = '待确认候选（仅外部公开数据）：';
  }
  const rows = (items || []).map((it) => {
    const sigs = (it.signals || []).map((s) => {
      const u = isAllowedUrl(s.url) ? ' ' + escHtml(s.url) : '';
      return escHtml(s.source + ':' + s.metric + '=' + s.value + ' (subScore ' + s.subScore + ')') + u;
    }).join('<br>');
    return '<tr><td style="padding:10px 12px;border-bottom:1px solid #e5eaf2;vertical-align:top;">' +
      '<div style="font-weight:600;color:#111827;">' + escHtml(it.query) + ' <span style="color:#64748b;font-weight:400;">' + escHtml(String(it.score != null ? it.score : (it.scoreNum / 100))) + '</span></div>' +
      '<div style="margin-top:4px;font-size:12px;color:#475569;line-height:1.6;">' + sigs + '</div>' +
      '<div style="margin-top:4px;font-size:11px;color:#94a3b8;">建议：' + escHtml(it.suggestedAction || 'observe') + '</div></td></tr>';
  }).join('');
  const html = '<!doctype html><html><body style="margin:0;background:#f4f6fa;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;">' +
    '<div style="max-width:600px;margin:0 auto;padding:20px 12px;"><div style="background:#0f172a;color:#fff;border-radius:12px 12px 0 0;padding:18px 20px;">' +
    '<div style="font-size:15px;font-weight:700;">' + escHtml(subject) + '</div></div>' +
    '<div style="background:#fff;border:1px solid #e5eaf2;border-top:0;border-radius:0 0 12px 12px;padding:16px 20px;">' +
    '<div style="font-size:13px;color:#334155;margin-bottom:10px;">' + escHtml(intro) + '</div>' +
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0">' + rows + '</table>' +
    '<div style="margin-top:14px;font-size:11px;color:#94a3b8;line-height:1.6;">本邮件仅包含公开来源统计数字，不含任何用户数据。候选需人工确认后再改落地页。</div>' +
    '</div></div></body></html>';
  const text = (kind === 'failure' ? intro : intro + '\n' + (items || []).map((it) => '- ' + it.query + ' (' + (it.score != null ? it.score : it.scoreNum / 100) + ') ' + (it.evidence || []).join(' | ')).join('\n')) + '\n\n仅公开来源数据，不含用户数据。';
  return { subject, html, text };
}
function isHighEligible(c, nowMs, ctx) {
  if (!c || c.status !== 'new' || c.highAlerted === true) return false;
  if (Number(c.scoreNum) < HIGH_NUM) return false;
  if (ctx.lastHighAt && nowMs - ctx.lastHighAt < HIGH_COOLDOWN_MS) return false;
  if (ctx.today && c.digestDate === ctx.today) return false;
  return true;
}
function isDigestEligible(c, nowSec, ctx) {
  if (!c || c.status !== 'new' || c.highAlerted === true) return false;
  if (ctx.today && c.digestDate === ctx.today) return false;
  if (bjHour(nowSec) < 9) return false;
  return true;
}

module.exports = {
  VERSION, MAX_DAILY, MAX_OBSERVING, HIGH_NUM, CAND_NUM, COOLDOWN_7D_MS, HIGH_COOLDOWN_MS,
  FETCH_TIMEOUT_MS, FETCH_TOTAL_MS, URL_HOSTS,
  sha1_40, sha1Hex, baseName, canonicalKey, sanitizeGpt, slugify, buildLandingOverride, bjDate, bjHour, sigTag, tagCandidates,
  isAllowedUrl, validateCandidate, validateObserving, escHtml, safeSubject, validSingleEmail,
  buildEmail, isHighEligible, isDigestEligible,
};
