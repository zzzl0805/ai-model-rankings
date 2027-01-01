'use strict';
/**
 * v2.12 线索雷达客户端载荷 + data 分支合并纯模块（workflow / sync / tests 共用）。
 * 不依赖 wx / DOM / 网络；不输出 URL、媒体正文、用户搜索词。
 */
const crypto = require('crypto');

const SCHEMA = '1.0';
const POOL_SCHEMA = '1.1';
const SOURCE_LABELS = {
  hf: 'Hugging Face',
  hn: 'Hacker News',
  github: 'GitHub',
  news: 'Google News',
  cn_media: '量子位',
  baidu_hot: '百度热搜',
  openrouter: 'OpenRouter',
  ranking_diff: '榜单变化'
};
const STATUSES = ['new', 'rising', 'observing'];
const STATUS_LABELS = { new: '新线索', rising: '升温', observing: '观察' };
const ITEM_KEYS = ['key', 'query', 'score', 'status', 'observedAt', 'sourceIds', 'sourceLabels', 'matched', 'platformMatched'];
const BANNED_RE = /最强|第一|唯一|最佳|最便宜|推荐|No\.1|number one|most capable|state-of-the-art|state of the art|SOTA|\bbest\b|下载|安装|免费下载|加微信|联系方式|投资|稳赚|https?:\/\/|www\./i;
const MAX_ITEMS = 20;
const MAX_QUERY = 80;

function canonical(obj) {
  if (Array.isArray(obj)) return '[' + obj.map(canonical).join(',') + ']';
  if (obj && typeof obj === 'object') {
    return '{' + Object.keys(obj).sort().map(function (k) { return JSON.stringify(k) + ':' + canonical(obj[k]); }).join(',') + '}';
  }
  return JSON.stringify(obj === undefined ? null : obj);
}

function cleanQuery(s) {
  let x = String(s == null ? '' : s);
  x = x.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  x = x.replace(/ChatGPT/gi, 'OpenAI').replace(/\bGPT[-\s]?(?=[0-9A-Za-z])/gi, 'OpenAI-').replace(/\bGPT\b/gi, 'OpenAI');
  x = x.replace(/gpt|chatgpt/gi, 'OpenAI');
  if (!x) return '';
  if (x.length > MAX_QUERY) x = x.slice(0, MAX_QUERY).trim();
  if (BANNED_RE.test(x)) return '';
  return x;
}

function validYmd(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return false;
  const p = String(s).split('-').map(Number);
  const d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  return d.getUTCFullYear() === p[0] && d.getUTCMonth() === p[1] - 1 && d.getUTCDate() === p[2];
}

function validObservedAt(s) {
  const str = String(s || '');
  if (str.length < 10 || str.length > 40) return false;
  if (!validYmd(str.slice(0, 10))) return false;
  if (str.length === 10) return true;
  return !isNaN(Date.parse(str));
}

function hoursBetween(a, b) {
  const ta = Date.parse(a), tb = Date.parse(b);
  if (isNaN(ta) || isNaN(tb)) return Infinity;
  return Math.abs(tb - ta) / 3600000;
}

function normalizeStatus(s) {
  const x = String(s || '').toLowerCase();
  if (x === 'new' || x === 'rising' || x === 'observing') return x;
  if (x === 'lead' || x === 'stale') return 'observing';
  return 'observing';
}

function normalizeSourceIds(item) {
  const ids = [];
  const srcs = Array.isArray(item && item.sources) ? item.sources : (Array.isArray(item && item.sourceIds) ? item.sourceIds : []);
  srcs.forEach(function (x) {
    const id = typeof x === 'string' ? x : (x && x.source ? x.source : '');
    if (id && Object.prototype.hasOwnProperty.call(SOURCE_LABELS, id) && ids.indexOf(id) < 0 && ids.length < 3) ids.push(id);
  });
  return ids;
}

function stablePayloadCore(p) {
  return {
    schemaVersion: SCHEMA,
    observedAt: p.observedAt,
    items: p.items,
    summary: p.summary
  };
}

function payloadRevision(p) {
  const core = stablePayloadCore(p || {});
  return crypto.createHash('sha256').update(canonical(core)).digest('hex');
}

function cleanSignals(r, sourceIds) {
  const out = [];
  const seen = Object.create(null);
  const srcs = Array.isArray(r.sources) ? r.sources : [];
  for (const s of srcs) {
    if (!s || typeof s !== 'object') continue;
    const src = String(s.source || '');
    if (!Object.prototype.hasOwnProperty.call(SOURCE_LABELS, src) || sourceIds.indexOf(src) < 0) continue;
    const mk = String(s.metric || '').trim();
    if (!/^[A-Za-z][A-Za-z0-9_]{1,39}$/.test(mk)) continue;
    const val = s.value;
    if (typeof val !== 'number' || !isFinite(val) || val < 0) continue;
    const k = src + '|' + mk + '|' + String(val);
    if (seen[k]) continue;
    seen[k] = 1;
    out.push({ source: src, metric: mk, value: val });
    if (out.length >= 3) break;
  }
  return out;
}

function collectNormalized(doc) {
  if (!doc || typeof doc !== 'object') return null;
  if (doc.schemaVersion !== POOL_SCHEMA) return null;
  const lead = (Array.isArray(doc.sources) ? doc.sources : []).filter(function (s) { return s && s.id === 'lead'; })[0];
  if (!lead || lead.ok !== true || lead.skipped === true) return null;
  if (!validObservedAt(lead.observedAt)) return null;
  if (!doc.generatedAt || hoursBetween(lead.observedAt, doc.generatedAt) > 48) return null;
  if (!Array.isArray(doc.leadOnly)) return null;
  const items = [];
  const seenKeys = Object.create(null);
  for (const r of doc.leadOnly) {
    if (!r || typeof r !== 'object') continue;
    const q = cleanQuery(r.query);
    if (!q) continue;
    let key = String(r.key || '').replace(/[^a-z0-9\u4e00-\u9fff]/g, '').slice(0, 60);
    if (!key) key = crypto.createHash('sha256').update(q).digest('hex').slice(0, 16);
    if (seenKeys[key]) key = (key.slice(0, 48) + crypto.createHash('sha256').update(q + '|' + String(r.key || '')).digest('hex').slice(0, 8)).slice(0, 60);
    let seq = 1;
    while (seenKeys[key]) { key = (key.slice(0, 52) + crypto.createHash('sha256').update(q + '|' + seq).digest('hex').slice(0, 8)).slice(0, 60); seq++; }
    seenKeys[key] = true;
    const observed = validObservedAt(r.observedAt) ? String(r.observedAt).slice(0, 40) : String(lead.observedAt).slice(0, 40);
    const sourceIds = normalizeSourceIds(r);
    if (!sourceIds.length) continue;
    const score = Math.max(0, Math.min(100, Math.round((Number(r.score) || 0) * 100) / 100));
    items.push({
      key: key,
      query: q,
      score: score,
      status: normalizeStatus(r.status),
      observedAt: observed,
      sourceIds: sourceIds,
      sourceLabels: sourceIds.map(function (id) { return SOURCE_LABELS[id]; }),
      matched: r.matched === true,
      platformMatched: r.platformMatched === true,
      signals: cleanSignals(r, sourceIds)
    });
  }
  items.sort(function (a, b) { return (b.score - a.score) || a.query.localeCompare(b.query) || a.key.localeCompare(b.key); });
  const top = items.slice(0, MAX_ITEMS);
  return {
    generatedAt: String(doc.generatedAt).slice(0, 40),
    observedAt: String(lead.observedAt).slice(0, 40),
    rows: top
  };
}

function buildClientPayload(doc) {
  const norm = collectNormalized(doc);
  if (!norm) return null;
  const top = norm.rows.map(function (r) {
    return {
      key: r.key, query: r.query, score: r.score, status: r.status, observedAt: r.observedAt,
      sourceIds: r.sourceIds, sourceLabels: r.sourceLabels, matched: r.matched, platformMatched: r.platformMatched
    };
  });
  const sources = [];
  top.forEach(function (it) { it.sourceIds.forEach(function (id) { if (sources.indexOf(id) < 0) sources.push(id); }); });
  sources.sort();
  const summary = {
    count: top.length,
    matched: top.filter(function (x) { return x.matched; }).length,
    sources: sources
  };
  const p = {
    schemaVersion: SCHEMA,
    revision: '',
    generatedAt: norm.generatedAt,
    observedAt: norm.observedAt,
    items: top,
    summary: summary
  };
  p.revision = payloadRevision(p);
  return p;
}

function leadSignalsRevision(p) {
  return crypto.createHash('sha256').update(canonical({ schemaVersion: '1.0', observedAt: p.observedAt, items: p.items })).digest('hex');
}

function buildLeadSignals(doc) {
  const norm = collectNormalized(doc);
  if (!norm) return null;
  const items = {};
  norm.rows.forEach(function (r) {
    if (r.signals && r.signals.length) items[r.key] = r.signals;
  });
  const p = { schemaVersion: '1.0', revision: '', generatedAt: norm.generatedAt, observedAt: norm.observedAt, items: items };
  p.revision = leadSignalsRevision(p);
  return p;
}

function validLeadSignals(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return false;
  const ks = Object.keys(p).sort();
  const want = ['generatedAt', 'items', 'observedAt', 'revision', 'schemaVersion'];
  if (ks.length !== want.length || ks.some(function (k, i) { return k !== want[i]; })) return false;
  if (p.schemaVersion !== '1.0') return false;
  if (!/^[0-9a-f]{64}$/.test(String(p.revision || ''))) return false;
  if (!validObservedAt(p.observedAt) || !validObservedAt(p.generatedAt)) return false;
  if (!p.items || typeof p.items !== 'object' || Array.isArray(p.items)) return false;
  if (JSON.stringify(p).indexOf('http') >= 0) return false;
  for (const key of Object.keys(p.items)) {
    if (!/^[a-z0-9\u4e00-\u9fff]{1,60}$/.test(key)) return false;
    const arr = p.items[key];
    if (!Array.isArray(arr) || !arr.length || arr.length > 3) return false;
    const seen = Object.create(null);
    for (const sig of arr) {
      if (!sig || typeof sig !== 'object' || Array.isArray(sig)) return false;
      const sk = Object.keys(sig).sort();
      if (sk.length !== 3 || sk[0] !== 'metric' || sk[1] !== 'source' || sk[2] !== 'value') return false;
      if (!Object.prototype.hasOwnProperty.call(SOURCE_LABELS, sig.source)) return false;
      if (typeof sig.metric !== 'string' || !/^[A-Za-z][A-Za-z0-9_]{1,39}$/.test(sig.metric)) return false;
      if (typeof sig.value !== 'number' || !isFinite(sig.value) || sig.value < 0) return false;
      const dk = sig.source + '|' + sig.metric + '|' + String(sig.value);
      if (seen[dk]) return false;
      seen[dk] = 1;
    }
  }
  return leadSignalsRevision(p) === p.revision;
}

function validClientPayload(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return false;
  const keys = Object.keys(p).sort();
  const want = ['generatedAt', 'items', 'observedAt', 'revision', 'schemaVersion', 'summary'].sort();
  if (keys.length !== want.length || keys.some(function (k, i) { return k !== want[i]; })) return false;
  if (p.schemaVersion !== SCHEMA) return false;
  if (!/^[0-9a-f]{64}$/.test(String(p.revision || ''))) return false;
  if (!validObservedAt(p.observedAt) || !validObservedAt(p.generatedAt)) return false;
  if (!Array.isArray(p.items) || p.items.length > MAX_ITEMS) return false;
  const seen = Object.create(null);
  for (const it of p.items) {
    if (!it || typeof it !== 'object') return false;
    const ik = Object.keys(it).sort();
    if (ik.length !== ITEM_KEYS.length || ik.some(function (k, i) { return k !== ITEM_KEYS.slice().sort()[i]; })) return false;
    if (!/^[a-z0-9\u4e00-\u9fff]{1,60}$/.test(String(it.key || '')) || seen[it.key]) return false;
    seen[it.key] = true;
    if (!it.query || typeof it.query !== 'string' || it.query.length > MAX_QUERY || BANNED_RE.test(it.query)) return false;
    if (!(typeof it.score === 'number' && isFinite(it.score) && it.score >= 0 && it.score <= 100)) return false;
    if (STATUSES.indexOf(it.status) < 0) return false;
    if (!validObservedAt(it.observedAt)) return false;
    if (!Array.isArray(it.sourceIds) || !it.sourceIds.length || it.sourceIds.length > 3) return false;
    if (it.sourceIds.some(function (id) { return !SOURCE_LABELS[id]; })) return false;
    if (new Set(it.sourceIds).size !== it.sourceIds.length) return false;
    if (!Array.isArray(it.sourceLabels) || it.sourceLabels.length !== it.sourceIds.length) return false;
    if (it.sourceLabels.some(function (l, i) { return l !== SOURCE_LABELS[it.sourceIds[i]]; })) return false;
    if (typeof it.matched !== 'boolean' || typeof it.platformMatched !== 'boolean') return false;
    if (JSON.stringify(it).indexOf('http') >= 0) return false;
  }
  const sum = p.summary;
  if (!sum || typeof sum !== 'object' || Array.isArray(sum)) return false;
  if (Object.keys(sum).sort().join(',') !== 'count,matched,sources') return false;
  if (sum.count !== p.items.length) return false;
  if (sum.matched !== p.items.filter(function (x) { return x.matched; }).length) return false;
  if (!Array.isArray(sum.sources) || sum.sources.some(function (id) { return !SOURCE_LABELS[id]; })) return false;
  if (payloadRevision(p) !== p.revision) return false;
  return true;
}

function compareRev(a, b) {
  const parse = function (r) {
    const p = String(r || '').split(':');
    const m = (p[1] || '').match(/^(\d{4}-\d{2}-\d{2})\.(\d+)$/);
    return m ? { date: m[1], seq: Number(m[2]), hash: p[2] || '', raw: String(r || '') } : { date: '', seq: NaN, hash: '', raw: String(r || '') };
  };
  const x = parse(a), y = parse(b);
  if (isFinite(x.seq) && isFinite(y.seq)) {
    if (x.date !== y.date) return x.date > y.date ? 1 : -1;
    if (x.seq !== y.seq) return x.seq > y.seq ? 1 : -1;
    if (x.hash !== y.hash) return x.hash > y.hash ? 1 : -1;
    return 0;
  }
  return x.raw === y.raw ? 0 : (x.raw > y.raw ? 1 : -1);
}

function mergeIntoRankings(base, approved, candidatesDoc) {
  base = base && typeof base === 'object' ? base : {};
  let changedFrontier = false;
  let changedCandidates = false;
  let payload = null;
  if (approved && approved.frontierRevision && approved.contentHash) {
    const oldRev = (base.frontier && base.frontier.frontierRevision) || '';
    if (!oldRev || compareRev(approved.frontierRevision, oldRev) > 0) {
      base.frontier = approved;
      changedFrontier = true;
    }
  }
  let changedSignals = false;
  let signalsPayload = null;
  if (candidatesDoc) {
    payload = buildClientPayload(candidatesDoc);
    if (payload && validClientPayload(payload)) {
      if (!base.frontierCandidates || base.frontierCandidates.revision !== payload.revision) {
        base.frontierCandidates = payload;
        changedCandidates = true;
      }
      signalsPayload = buildLeadSignals(candidatesDoc);
      if (signalsPayload && validLeadSignals(signalsPayload)) {
        if (!base.frontierLeadSignals || base.frontierLeadSignals.revision !== signalsPayload.revision) {
          base.frontierLeadSignals = signalsPayload;
          changedSignals = true;
        }
      } else {
        signalsPayload = null;
      }
    } else if (payload) {
      payload = null;
    }
  }
  return {
    base: base,
    changedFrontier: changedFrontier,
    changedCandidates: changedCandidates,
    changedSignals: changedSignals,
    changed: changedFrontier || changedCandidates || changedSignals,
    payload: payload,
    signalsPayload: signalsPayload
  };
}

module.exports = {
  SCHEMA: SCHEMA,
  POOL_SCHEMA: POOL_SCHEMA,
  SOURCE_LABELS: SOURCE_LABELS,
  STATUS_LABELS: STATUS_LABELS,
  STATUSES: STATUSES,
  BANNED_RE: BANNED_RE,
  MAX_ITEMS: MAX_ITEMS,
  cleanQuery: cleanQuery,
  buildClientPayload: buildClientPayload,
  validClientPayload: validClientPayload,
  payloadRevision: payloadRevision,
  buildLeadSignals: buildLeadSignals,
  validLeadSignals: validLeadSignals,
  leadSignalsRevision: leadSignalsRevision,
  mergeIntoRankings: mergeIntoRankings,
  compareRev: compareRev,
  canonical: canonical
};
