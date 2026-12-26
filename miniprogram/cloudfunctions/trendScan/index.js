// Node 16 compatibility for newer wx-server-sdk dependencies
try {
  if (typeof globalThis.WritableStream === 'undefined') {
    var __sw = require('stream/web');
    globalThis.WritableStream = __sw.WritableStream;
    globalThis.ReadableStream = __sw.ReadableStream;
    globalThis.TransformStream = __sw.TransformStream;
  }
} catch (e) {}
'use strict';
// 云函数 trendScan：外部热词信号 → 候选 → 管理员邮件（仅公开数据，不涉及任何用户数据）
const cloud = require('wx-server-sdk');
const https = require('https');
const crypto = require('crypto');
const L = require('./logic.js');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

const COLL = { cand: 'search_candidates', scan: 'trend_scan_state', alert: 'trend_alert_state', overrides: 'landing_overrides' };
const REPO = 'zzzl0805/ai-model-rankings';
const DOMAINS = ['cdn.jsdelivr.net', 'fastly.jsdelivr.net', 'gcore.jsdelivr.net'];
const LOCK_MS = 10 * 60 * 1000;

function logErr(code, msg) {
  // 脱敏：不打印 query / 邮箱 / key / 响应体
  console.log('[trendScan]', code, String(msg || '').replace(/[\r\n]+/g, ' ').slice(0, 160));
}

async function ensureCollections() {
  for (const name of Object.values(COLL)) {
    try { await db.createCollection(name); } catch (e) {}
  }
  try {
    await db.collection(COLL.scan).doc('scan').set({ data: { lockUntil: 0, consecutiveFetchFailures: 0, lastError: '', updatedAt: new Date() } });
  } catch (e) {}
  try {
    await db.collection(COLL.alert).doc('state').set({ data: { lastHighAt: 0, lastDigestDate: '', lastFailureAlertDate: '', updatedAt: new Date() } });
  } catch (e) {}
}

function httpsGetText(url, timeoutMs) {
  return new Promise((resolve, reject) => {
    let done = false;
    const timer = setTimeout(() => { if (!done) { done = true; try { req.destroy(); } catch (e) {} reject(new Error('timeout')); } }, timeoutMs);
    const req = https.get(url, { headers: { 'User-Agent': 'ai-model-rankings-trend/1.0' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        clearTimeout(timer); done = true;
        httpsGetText(res.headers.location, timeoutMs).then(resolve, reject);
        return;
      }
      let data = '';
      res.on('data', (c) => { data += c; if (data.length > 500000) { try { req.destroy(); } catch (e) {} } });
      res.on('end', () => {
        if (done) return; done = true; clearTimeout(timer);
        if (res.statusCode === 200) resolve(data); else reject(new Error('HTTP ' + res.statusCode));
      });
    });
    req.on('error', (e) => { if (!done) { done = true; clearTimeout(timer); reject(e); } });
  });
}

async function fetchSignals(nowSec, tagOverride) {
  const start = Date.now();
  const deadline = start + L.FETCH_TOTAL_MS;
  const nowMs = nowSec * 1000;
  const counter = { attempts: 0 };
  const makeUrl = (ref, domain) => 'https://' + domain + '/gh/' + REPO + '@' + ref + '/trend-signals.json';
  const parseFresh = (text, tag, domain) => {
    try {
      const doc = JSON.parse(text);
      if (!doc || doc.schemaVersion !== L.VERSION || !Array.isArray(doc.candidates)) return null;
      const obsMs = Date.parse(doc.observedAt || '');
      if (!isFinite(obsMs)) return null;
      if (nowMs - obsMs > 24 * 3600 * 1000 || obsMs - nowMs > 10 * 60 * 1000) return null;
      return { doc, tag, domain, attempts: counter.attempts, observedMs: obsMs };
    } catch (e) { return null; }
  };
  const tryFetch = async (ref, tag, domain) => {
    const remain = deadline - Date.now();
    if (remain < 500) return null;
    counter.attempts++;
    try {
      const text = await httpsGetText(makeUrl(ref, domain), Math.min(L.FETCH_TIMEOUT_MS, remain));
      return parseFresh(text, tag, domain);
    } catch (e) { return null; }
  };
  // 1) 先读 signals 分支（workflow 会 purge；最新 tag 可能因 Actions 延迟落后数小时）
  if (!tagOverride) {
    const branchTries = await Promise.all([
      tryFetch('signals', 'signals', 'gcore.jsdelivr.net'),
      tryFetch('signals', 'signals', 'cdn.jsdelivr.net'),
    ]);
    const hits = branchTries.filter(Boolean).sort((a, b) => b.observedMs - a.observedMs);
    if (hits.length) return { ...hits[0], tag: L.sigTag(Math.floor(hits[0].observedMs / 1000)) };
  }
  // 2) 回退到整点 tag：并行小批量探测，优先 gcore（更快），避免串行耗尽总超时
  const tags = tagOverride
    ? [tagOverride].concat(L.tagCandidates(nowSec, 24 * 3600).filter((t) => t !== tagOverride))
    : L.tagCandidates(nowSec, 24 * 3600);
  const probeTag = async (tag) => {
    const first = await tryFetch(tag, tag, 'gcore.jsdelivr.net');
    if (first) return first;
    return tryFetch(tag, tag, 'cdn.jsdelivr.net');
  };
  for (let i = 0; i < tags.length; i += 4) {
    if (Date.now() >= deadline - 500) break;
    const hits = (await Promise.all(tags.slice(i, i + 4).map(probeTag))).filter(Boolean);
    if (hits.length) return hits.sort((a, b) => b.observedMs - a.observedMs)[0];
  }
  return { error: Date.now() >= deadline - 500 ? 'total_timeout' : 'no_fresh_signals', attempts: counter.attempts };
}

async function probeDomains() {
  const out = [];
  for (const domain of DOMAINS) {
    const url = 'https://' + domain + '/gh/' + REPO + '@main/pipeline/landing-pages.json';
    const t0 = Date.now();
    try {
      const text = await httpsGetText(url, 8000);
      out.push({ domain, ok: text.length > 10, ms: Date.now() - t0 });
    } catch (e) {
      out.push({ domain, ok: false, err: String(e.message || e).slice(0, 40), ms: Date.now() - t0 });
    }
  }
  return out;
}

async function getDoc(name, id) {
  try {
    const r = await db.collection(name).doc(id).get();
    return r && r.data ? r.data : null;
  } catch (e) { return null; }
}

async function setDoc(name, id, data) {
  data = Object.assign({}, data);
  delete data._id;
  delete data._openid;
  try {
    await db.collection(name).doc(id).set({ data });
  } catch (e) {
    if (String(e.errCode) === '-502003' || String(e.message || '').indexOf('not exist') >= 0) {
      await ensureCollections();
      await db.collection(name).doc(id).set({ data });
    } else throw e;
  }
}

async function claimLock(nowMs, runId) {
  try {
    const res = await db.runTransaction(async (t) => {
      const r = await t.collection(COLL.scan).doc('scan').get();
      const d = (r && r.data) || {};
      if (d.lockUntil && d.lockUntil > nowMs) return { ok: false };
      const next = Object.assign({}, d, { lockUntil: nowMs + LOCK_MS, lockRunId: runId, updatedAt: new Date(nowMs) });
      delete next._id;
      await t.collection(COLL.scan).doc('scan').set({ data: next });
      return { ok: true };
    });
    return !!(res && res.ok);
  } catch (e) {
    // 事务不可用时的保守兜底：读-改-写
    const d = await getDoc(COLL.scan, 'scan') || {};
    if (d.lockUntil && d.lockUntil > nowMs) return false;
    await setDoc(COLL.scan, 'scan', Object.assign({}, d, { lockUntil: nowMs + LOCK_MS, lockRunId: runId, updatedAt: new Date(nowMs) }));
    return true;
  }
}

async function releaseLock(runId) {
  try {
    const d = await getDoc(COLL.scan, 'scan') || {};
    if (d.lockRunId === runId) {
      const next = Object.assign({}, d, { lockUntil: 0, lockRunId: '', updatedAt: new Date() });
      delete next._id;
      await setDoc(COLL.scan, 'scan', next);
    }
  } catch (e) {}
}

async function sendMail(to, subject, text, html) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, text, html });
    const req = https.request({
      host: 'api.resend.com', path: '/emails', method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + process.env.RESEND_API_KEY,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
      },
    }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          let id = '';
          try { id = JSON.parse(data).id || ''; } catch (e) {}
          resolve({ ok: true, id });
        } else reject(new Error('mail_http_' + res.statusCode));
      });
    });
    req.on('error', (e) => reject(new Error('mail_network')));
    req.setTimeout(10000, () => { req.destroy(new Error('mail_timeout')); });
    req.write(payload);
    req.end();
  });
}

function emailReady() {
  if (process.env.TREND_ALERT_KILL === '1') return { ok: false, reason: 'kill' };
  if (process.env.TREND_EMAIL_ENABLED !== '1') return { ok: false, reason: 'disabled' };
  const to = L.validSingleEmail(process.env.ADMIN_ALERT_EMAIL);
  if (!to) return { ok: false, reason: 'bad_recipient' };
  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) return { ok: false, reason: 'mail_unconfigured' };
  return { ok: true, to };
}

async function updateCandidate(id, patch) {
  try {
    const d = await getDoc(COLL.cand, id);
    if (!d) return;
    const next = Object.assign({}, d, patch);
    delete next._id;
    await setDoc(COLL.cand, id, next);
  } catch (e) { logErr('cand_update', e.message); }
}

async function markCandidates(ids, patch) {
  for (const id of ids) await updateCandidate(id, patch);
}

async function claimAlert(kind, nowMs) {
  const key = kind === 'high' ? 'highClaimAt' : (kind === 'digest' ? 'digestClaimAt' : 'failureClaimAt');
  try {
    const res = await db.runTransaction(async (t) => {
      const r = await t.collection(COLL.alert).doc('state').get();
      const d = (r && r.data) || {};
      if (d[key] && nowMs - d[key] < LOCK_MS) return { ok: false };
      if (kind === 'high' && d.lastHighAt && nowMs - d.lastHighAt < L.HIGH_COOLDOWN_MS) return { ok: false };
      const next = Object.assign({}, d, { [key]: nowMs, updatedAt: new Date(nowMs) });
      delete next._id;
      await t.collection(COLL.alert).doc('state').set({ data: next });
      return { ok: true };
    });
    return !!(res && res.ok);
  } catch (e) {
    const d = await getDoc(COLL.alert, 'state') || {};
    if (d[key] && nowMs - d[key] < LOCK_MS) return false;
    if (kind === 'high' && d.lastHighAt && nowMs - d.lastHighAt < L.HIGH_COOLDOWN_MS) return false;
    await setDoc(COLL.alert, 'state', Object.assign({}, d, { [key]: nowMs, updatedAt: new Date(nowMs) }));
    return true;
  }
}

async function finishAlert(kind, nowMs, extra, ok) {
  const d = await getDoc(COLL.alert, 'state') || {};
  const key = kind === 'high' ? 'highClaimAt' : (kind === 'digest' ? 'digestClaimAt' : 'failureClaimAt');
  const next = Object.assign({}, d, extra || {});
  if (!ok) delete next[key];
  else next[key] = 0;
  next.updatedAt = new Date(nowMs);
  delete next._id;
  await setDoc(COLL.alert, 'state', next);
}

async function processCandidates(doc, nowMs, nowSec) {
  const today = L.bjDate(nowSec);
  const sevenDaysDate = L.bjDate(nowSec - 7 * 86400);
  const observedDate = L.bjDate(Math.floor(Date.parse(doc.observedAt) / 1000));
  const sorted = (doc.candidates || []).map(L.validateCandidate).filter((x) => x.ok).map((x) => x.data)
    .sort((a, b) => (b.scoreNum - a.scoreNum) || a.canonicalKey.localeCompare(b.canonicalKey));
  let created = 0, updated = 0, skipped = 0;

  for (const c of sorted) {
    let recent = { data: [] };
    try { recent = await db.collection(COLL.cand).where({ canonicalKey: c.canonicalKey, date: _.gte(sevenDaysDate) }).limit(20).get(); } catch (e) {}
    const rows = recent.data || [];
    if (rows.some((r) => r.status === 'adopted' || r.status === 'ignored')) { skipped++; continue; }
    // 24h 内已有同词候选：只更新证据/分数，不改 status/date
    const recent24 = rows.find((r) => r.lastSeenAt && (nowMs - new Date(r.lastSeenAt).getTime()) < 24 * 3600 * 1000);
    if (recent24) {
      const keep = { evidence: c.evidence, signals: c.signals, score: c.score, scoreNum: c.scoreNum, lastSeenAt: new Date(nowMs) };
      if (recent24.status === 'new') keep.suggestedAction = c.suggestedAction;
      await updateCandidate(recent24._id, keep);
      updated++;
      continue;
    }
    let todayRows = { data: [] };
    try { todayRows = await db.collection(COLL.cand).where({ date: today, type: 'candidate' }).limit(100).get(); } catch (e) {}
    let todayList = todayRows.data || [];
    if (todayList.length >= L.MAX_DAILY) {
      const replaceable = todayList.filter((r) => r.status === 'new' && r.highAlerted !== true && r.digestDate !== today)
        .sort((a, b) => (a.scoreNum || 0) - (b.scoreNum || 0));
      if (!replaceable.length || c.scoreNum <= (replaceable[0].scoreNum || 0)) { skipped++; continue; }
      try { await db.collection(COLL.cand).doc(replaceable[0]._id).remove(); } catch (e) {}
      todayList = todayList.filter((r) => r._id !== replaceable[0]._id);
    }
    const id = L.sha1_40(c.canonicalKey + '|' + today);
    const existing = await getDoc(COLL.cand, id);
    if (existing) {
      await updateCandidate(id, { evidence: c.evidence, signals: c.signals, score: c.score, scoreNum: c.scoreNum, lastSeenAt: new Date(nowMs) });
      updated++;
      continue;
    }
    await setDoc(COLL.cand, id, {
      type: 'candidate', query: c.query, canonicalKey: c.canonicalKey, date: today, observedDate,
      score: c.score, scoreNum: c.scoreNum, status: 'new', signals: c.signals, evidence: c.evidence,
      suggestedAction: c.suggestedAction, createdAt: new Date(nowMs), lastSeenAt: new Date(nowMs),
      highAlerted: false, highAlertedAt: 0, digestDate: '',
    });
    created++;
  }

  // observing（独立命名空间，不占 20、不发邮件；按 canonicalKey upsert，避免每天重复堆积）
  for (const raw of (doc.observing || []).slice(0, L.MAX_OBSERVING)) {
    const o = L.validateObserving(raw);
    if (!o) continue;
    let obsRows = { data: [] };
    try {
      obsRows = await db.collection(COLL.cand).where({ type: 'observing', canonicalKey: o.canonicalKey }).limit(10).get();
    } catch (e) { logErr('obs_query', e.message); }
    const existing = obsRows.data || [];
    if (existing.length) {
      const keep = existing[0];
      await updateCandidate(keep._id, {
        query: o.query, date: today, observedDate, lastSeenAt: new Date(nowMs),
        source: o.source || 'openrouter', url: o.url,
      });
      // 清掉历史按日期重复的旧 observing 行
      for (let i = 1; i < existing.length; i++) {
        try { await db.collection(COLL.cand).doc(existing[i]._id).remove(); } catch (e) {}
      }
      updated++;
      continue;
    }
    const candId = L.sha1_40(o.canonicalKey + '|' + today);
    if (await getDoc(COLL.cand, candId)) continue;
    const id = L.sha1_40('obs|' + o.canonicalKey);
    await setDoc(COLL.cand, id, {
      type: 'observing', query: o.query, canonicalKey: o.canonicalKey, date: today, observedDate,
      score: 0, scoreNum: 0, status: 'observing', signals: [], evidence: [], suggestedAction: 'observe',
      source: o.source || 'openrouter', url: o.url, createdAt: new Date(nowMs), lastSeenAt: new Date(nowMs),
      highAlerted: false, digestDate: '',
    });
  }
  return { created, updated, skipped };
}

async function sendAlerts(nowMs, nowSec) {
  const cfg = emailReady();
  if (!cfg.ok) return { sent: 0, reason: cfg.reason };
  const today = L.bjDate(nowSec);
  const sevenDaysDate = L.bjDate(nowSec - 7 * 86400);
  let sent = 0;
  let rows = [];
  try {
    const r = await db.collection(COLL.cand).where({ date: _.gte(sevenDaysDate) }).limit(200).get();
    rows = r.data || [];
  } catch (e) { logErr('alert_query', e.message); }
  const candidates = rows.filter((r) => r.type === 'candidate' && r.status === 'new');
  const alertedKeys = {};
  rows.forEach((r) => { if (r.highAlerted === true) alertedKeys[r.canonicalKey] = true; });

  const alertState = await getDoc(COLL.alert, 'state') || {};
  const scanState = await getDoc(COLL.scan, 'scan') || {};

  // 优先级 1：连续读取失败告警
  if ((scanState.consecutiveFetchFailures || 0) >= 3 && alertState.lastFailureAlertDate !== today && sent < 2) {
    if (await claimAlert('failure', nowMs)) {
      const em = L.buildEmail('failure', [], { date: today });
      try {
        const mr = await sendMail(cfg.to, em.subject, em.text, em.html);
        await finishAlert('failure', nowMs, { lastFailureAlertDate: today, lastHighAt: alertState.lastHighAt || 0, lastDigestDate: alertState.lastDigestDate || '', lastEmailId: mr.id || '', lastEmailKind: 'failure', lastEmailAt: nowMs }, true);
        sent++;
      } catch (e) {
        await finishAlert('failure', nowMs, { lastHighAt: alertState.lastHighAt || 0, lastDigestDate: alertState.lastDigestDate || '' }, false);
        logErr('mail_failure_alert', e.message);
      }
    }
  }

  // 候选邮件默认不发（全自动监测，不需要管理员逐条决策）；仅显式 TREND_CANDIDATE_EMAILS=1 才发
  const sendCandidateMail = process.env.TREND_CANDIDATE_EMAILS === '1';
  // 优先级 2：高优先（新候选 score>=80，滚动 3600s，7 天同词不重复）
  const high = sendCandidateMail && candidates
    .filter((c) => !alertedKeys[c.canonicalKey] && L.isHighEligible(c, nowMs, { lastHighAt: alertState.lastHighAt || 0, today }))
    .sort((a, b) => (b.scoreNum || 0) - (a.scoreNum || 0))[0];
  if (sendCandidateMail && high && sent < 2) {
    if (await claimAlert('high', nowMs)) {
      const em = L.buildEmail('high', [high], { date: today });
      try {
        const mr = await sendMail(cfg.to, em.subject, em.text, em.html);
        await updateCandidate(high._id, { highAlerted: true, highAlertedAt: nowMs });
        high.highAlerted = true;
        alertedKeys[high.canonicalKey] = true;
        const st = await getDoc(COLL.alert, 'state') || {};
        await finishAlert('high', nowMs, { lastHighAt: nowMs, lastDigestDate: st.lastDigestDate || '', lastFailureAlertDate: st.lastFailureAlertDate || '', lastEmailId: mr.id || '', lastEmailKind: 'high', lastEmailAt: nowMs }, true);
        sent++;
        alertState.lastHighAt = nowMs;
      } catch (e) {
        const st = await getDoc(COLL.alert, 'state') || {};
        await finishAlert('high', nowMs, { lastHighAt: st.lastHighAt || 0, lastDigestDate: st.lastDigestDate || '', lastFailureAlertDate: st.lastFailureAlertDate || '' }, false);
        logErr('mail_high', e.message);
      }
    }
  }

  // 优先级 3：每日汇总（09:00 后，每天 1 封；排除已高优/已发/7天内高优提醒过的词）
  if (sendCandidateMail && sent < 2 && alertState.lastDigestDate !== today && L.bjHour(nowSec) >= 9) {
    const digest = candidates
      .filter((c) => !alertedKeys[c.canonicalKey] && L.isDigestEligible(c, nowSec, { today }))
      .sort((a, b) => (b.scoreNum || 0) - (a.scoreNum || 0))
      .slice(0, 20);
    if (digest.length && await claimAlert('digest', nowMs)) {
      const em = L.buildEmail('digest', digest, { date: today });
      try {
        const mr = await sendMail(cfg.to, em.subject, em.text, em.html);
        for (const c of digest) await updateCandidate(c._id, { digestDate: today });
        const st = await getDoc(COLL.alert, 'state') || {};
        await finishAlert('digest', nowMs, { lastDigestDate: today, lastHighAt: st.lastHighAt || 0, lastFailureAlertDate: st.lastFailureAlertDate || '', lastEmailId: mr.id || '', lastEmailKind: 'digest', lastEmailAt: nowMs }, true);
        sent++;
      } catch (e) {
        const st = await getDoc(COLL.alert, 'state') || {};
        await finishAlert('digest', nowMs, { lastDigestDate: st.lastDigestDate || '', lastHighAt: st.lastHighAt || 0, lastFailureAlertDate: st.lastFailureAlertDate || '' }, false);
        logErr('mail_digest', e.message);
      }
    }
  }
  return { sent };
}

async function applyLandingOverrides(doc, nowMs) {
  let applied = 0;
  for (const raw of (doc.candidates || []).slice(0, 20)) {
    const v = L.validateCandidate(raw);
    if (!v.ok) continue;
    const ov = L.buildLandingOverride(v.data);
    if (!ov) continue;
    try {
      await setDoc(COLL.overrides, ov.slug, ov);
      applied++;
    } catch (e) { logErr('override_write', e.message); }
  }
  return applied;
}

async function cleanup(nowSec) {
  const oldDate = L.bjDate(nowSec - 180 * 86400);
  try {
    await db.collection(COLL.cand).where({ date: _.lt(oldDate) }).limit(100).remove();
  } catch (e) { logErr('cleanup', e.message); }
}

exports.main = async (event) => {
  const action = event && event.action;
  if (action === 'init') {
    await ensureCollections();
    return { code: 0, msg: 'collections ready' };
  }
  if (action === 'probe') {
    const res = await probeDomains();
    return { code: res.some((x) => x.ok) ? 0 : -1, probe: res };
  }
  if (action === 'status') {
    const scan = await getDoc(COLL.scan, 'scan') || {};
    const alert = await getDoc(COLL.alert, 'state') || {};
    const pick = (o, keys) => { const out = {}; keys.forEach((k) => { out[k] = o[k]; }); return out; };
    return {
      code: 0,
      scan: pick(scan, ['lastSuccessAt', 'lastAttemptAt', 'lastTag', 'lastDomain', 'observedAt', 'consecutiveFetchFailures', 'lastError', 'lockUntil']),
      alert: pick(alert, ['lastHighAt', 'lastDigestDate', 'lastFailureAlertDate', 'lastEmailId', 'lastEmailKind', 'lastEmailAt', 'updatedAt']),
    };
  }
  if (action === 'emailStatus') {
    const alert = await getDoc(COLL.alert, 'state') || {};
    if (!alert.lastEmailId) return { code: -1, msg: 'no email id' };
    const url = 'https://api.resend.com/emails/' + encodeURIComponent(alert.lastEmailId);
    const raw = await new Promise((resolve, reject) => {
      const req = https.get(url, { headers: { 'Authorization': 'Bearer ' + process.env.RESEND_API_KEY } }, (res) => {
        let data = '';
        res.on('data', (c) => { data += c; });
        res.on('end', () => resolve({ status: res.statusCode, data }));
      });
      req.on('error', reject);
      req.setTimeout(8000, () => req.destroy(new Error('timeout')));
    });
    let info = {};
    try { info = JSON.parse(raw.data); } catch (e) {}
    const to = Array.isArray(info.to) ? info.to[0] : info.to;
    const masked = to ? String(to).replace(/^(.).*(@.*)$/, '$1***$2') : '';
    return { code: raw.status === 200 ? 0 : -1, http: raw.status, id: alert.lastEmailId, kind: alert.lastEmailKind, last_event: info.last_event || info.error || '', created_at: info.created_at || '', to_masked: masked };
  }
  if (action && action !== 'scan' && action !== 'test') {
    return { code: -2, msg: 'unknown action' };
  }
  const nowMs = Date.now();
  const nowSec = Math.floor(nowMs / 1000);
  const runId = L.sha1_40(nowMs + '|' + crypto.randomBytes(4).toString('hex'));
  try {
    if (!(await claimLock(nowMs, runId))) return { code: 0, skipped: 'locked' };

    const tagOverride = event && typeof event.tag === 'string' && /^sig-\d{8}-\d{2}$/.test(event.tag) ? event.tag : '';
    const fetched = await fetchSignals(nowSec, tagOverride);
    const scanDoc = await getDoc(COLL.scan, 'scan') || {};
    if (fetched.error) {
      const nextFail = (scanDoc.consecutiveFetchFailures || 0) + 1;
      const next = Object.assign({}, scanDoc, {
        consecutiveFetchFailures: nextFail, lastError: fetched.error, lastAttemptAt: new Date(nowMs),
        lockUntil: 0, lockRunId: '', updatedAt: new Date(nowMs),
      });
      delete next._id;
      await setDoc(COLL.scan, 'scan', next);
      await releaseLock(runId);
      const alert = await sendAlerts(nowMs, nowSec);
      const scanAfter = await getDoc(COLL.scan, 'scan') || {};
      const nextAfter = Object.assign({}, scanAfter, {
        consecutiveFetchFailures: nextFail, lastError: fetched.error, lockUntil: 0, lockRunId: '', updatedAt: new Date(nowMs),
      });
      delete nextAfter._id;
      await setDoc(COLL.scan, 'scan', nextAfter);
      return { code: 0, fetchError: fetched.error, attempts: fetched.attempts, consecutiveFetchFailures: nextFail, alert };
    }

    const result = await processCandidates(fetched.doc, nowMs, nowSec);
    const overrides = await applyLandingOverrides(fetched.doc, nowMs);
    const alert = await sendAlerts(nowMs, nowSec);
    await cleanup(nowSec);

    const after = await getDoc(COLL.scan, 'scan') || {};
    const next = Object.assign({}, after, {
      consecutiveFetchFailures: 0, lastError: '', lastSuccessAt: new Date(nowMs),
      lastTag: fetched.tag, lastDomain: fetched.domain, observedAt: fetched.doc.observedAt,
      lockUntil: 0, lockRunId: '', updatedAt: new Date(nowMs),
    });
    delete next._id;
    await setDoc(COLL.scan, 'scan', next);
    return {
      code: 0, tag: fetched.tag, domain: fetched.domain, attempts: fetched.attempts,
      observedAt: fetched.doc.observedAt, ...result, overrides, alert,
    };
  } catch (e) {
    logErr('fatal', e && e.message);
    await releaseLock(runId);
    return { code: -1, msg: String((e && e.message) || e).slice(0, 160) };
  }
};
