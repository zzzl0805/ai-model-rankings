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
const cloud = require('wx-server-sdk');
const crypto = require('crypto');
const https = require('https');
const quota = require('./quota.js');
const { buildUpdateEmail } = require('./email-template.js');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

const TOPICS = ['frontier_generalist', 'frontier_engineer', 'frontier_investor', 'ranking', 'weekly'];
const CHANNELS = ['email', 'wechat'];

function defaultPrefs() {
  return {
    topics: [],
    channels: [],
    preferredChannel: 'email',
    email: '',
    emailVerified: false,
    emailPending: false,
    wechatQuota: 0,
  };
}
function isActive(d) {
  if (!d) return false;
  const channels = Array.isArray(d.channels) ? d.channels : [];
  const hasEmail = channels.indexOf('email') >= 0 && !!d.emailVerified && !!cleanEmail(d.email);
  const hasWechat = channels.indexOf('wechat') >= 0 && quota.normalizeWechatQuota(d.wechatQuota) > 0;
  return hasEmail || hasWechat;
}

function cleanTopics(arr) {
  return (Array.isArray(arr) ? arr : []).filter(function (x, i, a) { return TOPICS.indexOf(x) >= 0 && a.indexOf(x) === i; });
}
function cleanChannels(arr) {
  return (Array.isArray(arr) ? arr : []).filter(function (x, i, a) { return CHANNELS.indexOf(x) >= 0 && a.indexOf(x) === i; });
}
function cleanEmail(s) {
  s = String(s || '').trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : '';
}
function mailConfigured() {
  return !!(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}
function sendMail(to, subject, text, html) {
  return new Promise(function (resolve, reject) {
    const payload = {
      from: process.env.EMAIL_FROM,
      to: [to],
      subject: subject,
      text: text,
    };
    if (html) payload.html = html;
    const body = JSON.stringify(payload);
    const req = https.request({
      host: 'api.resend.com',
      path: '/emails',
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + process.env.RESEND_API_KEY,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
      },
    }, function (res) {
      let data = '';
      res.on('data', function (c) { data += c; });
      res.on('end', function () {
        if (res.statusCode >= 200 && res.statusCode < 300) resolve({ ok: true });
        else reject(new Error('mail HTTP ' + res.statusCode + ' ' + data.slice(0, 200)));
      });
    });
    req.on('error', reject);
    req.setTimeout(10000, function () { req.destroy(new Error('mail timeout')); });
    req.write(body);
    req.end();
  });
}

let _wxToken = { token: '', exp: 0 };
function httpsJson(url, method, body) {
  return new Promise(function (resolve, reject) {
    const data = body ? JSON.stringify(body) : '';
    const req = https.request(url, {
      method: method || 'GET',
      headers: body ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {},
    }, function (res) {
      let buf = '';
      res.on('data', function (c) { buf += c; });
      res.on('end', function () {
        try {
          const j = JSON.parse(buf || '{}');
          if (res.statusCode >= 200 && res.statusCode < 300) resolve(j);
          else reject(new Error('http ' + res.statusCode));
        } catch (e) { reject(new Error('bad json')); }
      });
    });
    req.on('error', function () { reject(new Error('network')); });
    req.setTimeout(10000, function () { req.destroy(new Error('timeout')); });
    if (body) req.write(data);
    req.end();
  });
}
async function getWxAccessToken() {
  const appid = process.env.WX_APP_ID || 'wxa4d26fd9da38777a';
  const secret = process.env.WX_APP_SECRET || '';
  if (!secret) throw new Error('WX_APP_SECRET missing');
  const now = Date.now();
  if (_wxToken.token && _wxToken.exp - now > 120000) return _wxToken.token;
  const url = 'https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=' + encodeURIComponent(appid) + '&secret=' + encodeURIComponent(secret);
  const j = await httpsJson(url, 'GET');
  if (!j || !j.access_token) throw new Error('wx token err ' + (j && j.errcode ? j.errcode : 'unknown'));
  _wxToken = { token: j.access_token, exp: now + (Number(j.expires_in) || 7200) * 1000 };
  return _wxToken.token;
}
async function sendWechatNative(opts) {
  const appid = process.env.WX_APP_ID || 'wxa4d26fd9da38777a';
  const token = await getWxAccessToken();
  const payload = {
    touser: opts.touser,
    template_id: opts.templateId,
    page: opts.page,
    miniprogram_state: opts.miniprogramState,
    lang: opts.lang || 'zh_CN',
    data: opts.data,
  };
  const url = 'https://api.weixin.qq.com/cgi-bin/message/subscribe/send?access_token=' + encodeURIComponent(token);
  let j = await httpsJson(url, 'POST', payload);
  if (j && j.errcode === 40001) {
    _wxToken = { token: '', exp: 0 };
    const token2 = await getWxAccessToken();
    j = await httpsJson('https://api.weixin.qq.com/cgi-bin/message/subscribe/send?access_token=' + encodeURIComponent(token2), 'POST', payload);
  }
  if (!j || Number(j.errcode || 0) !== 0) {
    const err = new Error('wx ' + ((j && j.errcode) || '0') + ' ' + ((j && j.errmsg) || 'fail'));
    err.wxCode = j && j.errcode;
    throw err;
  }
  return { ok: true };
}

function isMissingCollection(e) {
  return e && (e.errCode === -502003 || String(e.message || '').indexOf('not exist') >= 0);
}
function normalizeDoc(doc) {
  if (!doc) return null;
  const d = Object.assign({}, doc);
  delete d._id; delete d._openid;
  if (Object.prototype.hasOwnProperty.call(d, 'wechatQuota')) d.wechatQuota = quota.normalizeWechatQuota(d.wechatQuota);
  return d;
}
async function getDocRaw(openid) {
  try {
    const r = await db.collection('subscriptions').doc(openid).get();
    if (r && r.data) {
      const d = Object.assign({}, r.data);
      delete d._id; delete d._openid;
      return d;
    }
    return null;
  } catch (e) {
    if (isMissingCollection(e)) {
      try { await db.createCollection('subscriptions'); } catch (e2) {}
    }
    return null;
  }
}
async function getDoc(openid) {
  return normalizeDoc(await getDocRaw(openid));
}
async function setDoc(openid, data) {
  const clean = normalizeDoc(data) || {};
  clean.wechatQuota = quota.normalizeWechatQuota(clean.wechatQuota);
  try {
    await db.collection('subscriptions').doc(openid).set({ data: clean });
  } catch (e) {
    if (isMissingCollection(e)) {
      try { await db.createCollection('subscriptions'); } catch (e2) {}
      await db.collection('subscriptions').doc(openid).set({ data: clean });
    } else throw e;
  }
}
async function updateDoc(openid, fields) {
  const patch = Object.assign({}, fields || {});
  if (Object.prototype.hasOwnProperty.call(patch, 'wechatQuota')) patch.wechatQuota = quota.normalizeWechatQuota(patch.wechatQuota);
  if (!Object.keys(patch).length) return { updated: 0 };
  try {
    const r = await db.collection('subscriptions').doc(openid).update({ data: patch });
    return { updated: (r && r.stats && Number(r.stats.updated)) || 0 };
  } catch (e) {
    if (isMissingCollection(e)) {
      try { await db.createCollection('subscriptions'); } catch (e2) {}
      return { updated: 0 };
    }
    throw e;
  }
}
async function mutateDoc(openid, mutator) {
  const applyResult = function (cur, res) {
    if (res && res.error && !res.data) return { error: res.error };
    if (res && res.delete) return { deleted: true };
    const next = normalizeDoc(res && res.data ? res.data : cur || {}) || {};
    if (next.wechatQuota === undefined) next.wechatQuota = 0;
    return { data: next, error: res && res.error };
  };
  try {
    return await db.runTransaction(async function (t) {
      let cur = null;
      try {
        const r = await t.collection('subscriptions').doc(openid).get();
        cur = r && r.data ? normalizeDoc(r.data) : null;
      } catch (e0) { cur = null; }
      const res = await mutator(cur);
      const applied = applyResult(cur, res);
      if (applied.error && !applied.data) return applied;
      if (applied.deleted) {
        if (cur) { try { await t.collection('subscriptions').doc(openid).remove(); } catch (e1) {} }
        return applied;
      }
      await t.collection('subscriptions').doc(openid).set({ data: applied.data });
      return applied;
    });
  } catch (e) {
    // 事务不可用时的回退：同样基于最新读取结果应用 mutator（保留其他字段）
    const cur = await getDoc(openid);
    const res = await mutator(cur);
    const applied = applyResult(cur, res);
    if (applied.error && !applied.data) return applied;
    if (applied.deleted) {
      if (cur) { try { await db.collection('subscriptions').doc(openid).remove(); } catch (e2) {} }
      return applied;
    }
    await setDoc(openid, applied.data);
    return applied;
  }
}
function publicPrefs(doc) {
  const d = Object.assign(defaultPrefs(), doc || {});
  const topics = Array.isArray(d.topics) ? d.topics : [];
  const channels = Array.isArray(d.channels) ? d.channels : [];
  const subscribed = !!(topics.length || channels.length);
  const q = quota.normalizeWechatQuota(d.wechatQuota);
  let wechatState = 'none';
  if (q > 0) wechatState = 'granted';
  else if (d.lastWechatResult === 'invalid') wechatState = 'invalid';
  else if (d.lastWechatResult === 'sent' || d.lastWechatDate) wechatState = 'sent';
  return {
    topics: topics,
    channels: channels,
    preferredChannel: d.preferredChannel || 'email',
    email: d.email || '',
    emailVerified: !!d.emailVerified,
    emailPending: !!d.emailPending,
    active: isActive(d),
    subscribed: subscribed,
    wechatQuota: q,
    wechatState: wechatState,
    lastWechatResult: d.lastWechatResult || '',
    lastEmailDate: d.lastEmailDate || '',
    lastWechatDate: d.lastWechatDate || '',
    lastWechatRevision: d.lastWechatRevision || '',
    lastDispatchRevision: d.lastDispatchRevision || '',
  };
}


function escHtml(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function buildFrontierEmail(opts) {
  return buildUpdateEmail(opts).html;
}

exports.main = async (event) => {
  try {
  const ctx = cloud.getWXContext();
  const openid = ctx.OPENID;
  const action = event && event.action;

  if (!openid && action !== 'dispatch') return { code: -1, msg: 'no openid' };

  if (action === 'get') {
    const raw = await getDocRaw(openid);
    if (raw && Object.prototype.hasOwnProperty.call(raw, 'wechatQuota')) {
      const rawNum = Number(raw.wechatQuota);
      const norm = quota.normalizeWechatQuota(raw.wechatQuota);
      if (!isFinite(rawNum) || norm !== rawNum) {
        try { await updateDoc(openid, { wechatQuota: norm }); } catch (e) {}
        raw.wechatQuota = norm;
      }
    }
    return {
      code: 0,
      data: publicPrefs(raw),
      config: {
        emailConfigured: mailConfigured(),
        wechatTemplateId: process.env.WX_TEMPLATE_ID || '',
      },
    };
  }

  if (action === 'save') {
    const res = await mutateDoc(openid, function (cur) {
      const doc = cur || {};
      const rawEmail = String(event.email == null ? (doc.email || '') : event.email).trim();
      const nextEmail = cleanEmail(rawEmail);
      if (rawEmail && !nextEmail) return { error: { code: -2, msg: '邮箱格式不正确' } };
      const topics = cleanTopics(event.topics);
      const channels = cleanChannels(event.channels);
      const wantsEmail = channels.indexOf('email') >= 0;
      if (wantsEmail && !nextEmail) return { error: { code: -2, msg: '请先填写邮箱再选择邮箱渠道' } };
      const emailChanged = nextEmail !== (doc.email || '');
      const emailVerified = emailChanged ? false : !!doc.emailVerified;
      // 空偏好不建记录；已有记录则删除
      if (!topics.length && !channels.length && !nextEmail) return { delete: true };
      const verifyReset = emailChanged ? {
        emailVerifyCode: '',
        emailVerifyExpires: 0,
        emailVerifySentAt: 0,
        emailVerifyAttempts: 0,
      } : {};
      const data = Object.assign({}, doc, verifyReset, {
        topics,
        channels,
        preferredChannel: event.preferredChannel === 'wechat' ? 'wechat' : 'email',
        email: nextEmail,
        emailVerified,
        emailPending: wantsEmail && !emailVerified,
        wechatQuota: quota.normalizeWechatQuota(doc.wechatQuota),
        createdAt: doc.createdAt || new Date(),
        updatedAt: new Date(),
      });
      return { data: data };
    });
    if (res.error) return res.error;
    return { code: 0, data: publicPrefs(res.deleted ? null : res.data) };
  }

  if (action === 'requestEmailVerify') {
    let sentCode = '';
    const res = await mutateDoc(openid, function (cur) {
      const doc = cur || {};
      const email = cleanEmail(event.email) || cleanEmail(doc.email);
      if (!email) return { error: { code: -2, msg: '请先填写邮箱' } };
      if (!mailConfigured()) return { error: { code: -3, msg: '邮箱服务未配置' } };
      if (doc.emailVerifySentAt && Date.now() - doc.emailVerifySentAt < 60 * 1000) return { error: { code: -5, msg: '验证码发送过于频繁，请稍后再试' } };
      const code = String(100000 + crypto.randomBytes(3).readUIntBE(0, 3) % 900000);
      sentCode = code;
      const channels = Array.isArray(doc.channels) ? doc.channels : [];
      const data = Object.assign({}, doc, {
        email: email,
        emailVerified: false,
        emailPending: channels.indexOf('email') >= 0,
        emailVerifyCode: code,
        emailVerifyExpires: Date.now() + 24 * 3600 * 1000,
        emailVerifySentAt: Date.now(),
        emailVerifyAttempts: 0,
        createdAt: doc.createdAt || new Date(),
        updatedAt: new Date(),
      });
      return { data: data };
    });
    if (res.error) return res.error;
    try {
      await sendMail(cleanEmail(event.email) || res.data.email, 'AI模型排行 · 邮箱验证码', '你的验证码是 ' + sentCode + '，24 小时内有效。如非本人操作请忽略。');
      return { code: 0, msg: '验证码已发送' };
    } catch (e) {
      return { code: -4, msg: '发送失败：' + (e.message || e) };
    }
  }

  if (action === 'verifyEmail') {
    const code = String(event.code || '').trim();
    const res = await mutateDoc(openid, function (cur) {
      const doc = cur || {};
      if (!doc.emailVerifyCode || !doc.emailVerifyExpires || Date.now() > doc.emailVerifyExpires) return { error: { code: -2, msg: '验证码已过期' } };
      if ((doc.emailVerifyAttempts || 0) >= 5) return { error: { code: -5, msg: '验证码错误次数过多，请重新获取' } };
      if (code !== String(doc.emailVerifyCode)) {
        return { data: Object.assign({}, doc, { emailVerifyAttempts: (doc.emailVerifyAttempts || 0) + 1, updatedAt: new Date() }), error: { code: -3, msg: '验证码不对' } };
      }
      const channels = Array.isArray(doc.channels) ? doc.channels.slice() : [];
      if (doc.emailPending && channels.indexOf('email') < 0) channels.push('email');
      const data = Object.assign({}, doc, {
        channels: channels,
        emailVerified: true,
        emailPending: false,
        emailVerifyCode: '',
        emailVerifyExpires: 0,
        emailVerifyAttempts: 0,
        createdAt: doc.createdAt || new Date(),
        updatedAt: new Date(),
      });
      return { data: data };
    });
    if (res.error) return res.error;
    return { code: 0, data: publicPrefs(res.data) };
  }

  if (action === 'grantWechat') {
    const res = await mutateDoc(openid, function (cur) {
      const doc = cur || {};
      const data = Object.assign({}, doc, {
        wechatQuota: quota.grantWechatQuota(),
        lastWechatResult: 'granted',
        wechatGrantSeq: (Number(doc.wechatGrantSeq) || 0) + 1,
        createdAt: doc.createdAt || new Date(),
        updatedAt: new Date(),
      });
      return { data: data };
    });
    if (res.error) return res.error;
    return { code: 0, data: publicPrefs(res.data) };
  }

  if (action === 'unsubscribe') {
    const res = await mutateDoc(openid, function (cur) {
      const doc = cur || {};
      const data = Object.assign({}, doc, { channels: [], emailPending: false, updatedAt: new Date() });
      return { data: data };
    });
    if (res.error) return res.error;
    return { code: 0, data: publicPrefs(res.data) };
  }

  if (action === 'cleanupInvalid') {
    // 只允许服务端调用；清理结构性无效记录（与 save 删除条件一致）
    if (openid && ctx.source !== 'wx_server' && ctx.SOURCE !== 'wx_server') {
      return { code: -3, msg: 'forbidden' };
    }
    let all = [], skip = 0;
    while (true) {
      const r = await db.collection('subscriptions').skip(skip).limit(100).get();
      const rows = r.data || [];
      all = all.concat(rows);
      if (rows.length < 100) break;
      skip += 100;
      if (skip > 1000) break;
    }
    let removed = 0, kept = 0, normalized = 0;
    for (const row of all) {
      const channels = Array.isArray(row.channels) ? row.channels : [];
      const topics = Array.isArray(row.topics) ? row.topics : [];
      const badEmpty = !channels.length && !topics.length && !cleanEmail(row.email);
      const badEmail = channels.indexOf('email') >= 0 && !cleanEmail(row.email);
      if (badEmpty || badEmail) {
        try { await db.collection('subscriptions').doc(row._id).remove(); removed++; } catch (e) {}
      } else {
        kept++;
        if (Object.prototype.hasOwnProperty.call(row, 'wechatQuota')) {
          const norm = quota.normalizeWechatQuota(row.wechatQuota);
          if (Number(row.wechatQuota) !== norm || !isFinite(Number(row.wechatQuota))) {
            try { await updateDoc(row._id, { wechatQuota: norm }); normalized++; } catch (e) {}
          }
        }
      }
    }
    return { code: 0, removed: removed, kept: kept, normalized: normalized };
  }

  if (action === 'dispatch') {
    // 只允许云函数服务端调用（syncRankings → subscription）；客户端直接调用拒绝，避免任意人触发群发
    if (openid && ctx.source !== 'wx_server' && ctx.SOURCE !== 'wx_server') {
      return { code: -3, msg: 'forbidden' };
    }
    const revision = String(event.revision || '');
    if (!revision) return { code: -2, msg: 'missing revision' };
    const kind = String(event.kind || 'frontier');
    const title = String(event.title || (kind === 'ranking' ? 'AI榜单今日更新，谁变了？' : 'AI能边看视频边对话了'));
    const summary = String(event.summary || (kind === 'ranking' ? '排名/价格/选型，点开看' : '4条新前沿，点开看能力/价格'));
    const page = String(event.page || (kind === 'ranking' ? 'pages/index/index' : 'pages/frontier/frontier'));
    const dateText = String(event.date || new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10));
    const today = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
    const tmpl = process.env.WX_TEMPLATE_ID || '';
    const limit = Math.min(100, Math.max(1, Number(event.limit) || 50));
    const cursor = Math.max(0, Number(event.cursor) || 0);
    let rawRows = [];
    try {
      const r = await db.collection('subscriptions').skip(cursor).limit(limit + 1).get();
      rawRows = r.data || [];
    } catch (e) { return { code: -1, msg: 'db read failed' }; }
    const hasMore = rawRows.length > limit;
    const rows = rawRows.slice(0, limit);

    const retryableMail = function (msg) {
      if (/mail HTTP (5\d\d|429|408)\b/i.test(msg)) return true;
      if (/mail HTTP 4\d\d\b/i.test(msg)) return false;
      return true;
    };
    const processOne = async function (raw) {
      const out = { sentEmail: 0, sentWechat: 0, skipped: 0, retryable: 0, permanent: 0, failed: 0, errors: [] };
      const oid = raw._id;
      if (!oid) return out;
      const d = normalizeDoc(raw) || {};
      const origGrantSeq = Number(raw.wechatGrantSeq) || 0;
      const topics = Array.isArray(d.topics) ? d.topics : [];
      const topicMatch = kind === 'ranking'
        ? topics.indexOf('ranking') >= 0
        : (kind === 'weekly' ? topics.indexOf('weekly') >= 0 : topics.some(function (t) { return String(t).indexOf('frontier_') === 0; }));
      if (!topicMatch) { out.skipped++; return out; }
      if (d.lastDispatchRevision === revision) { out.skipped++; return out; }
      let didAny = false, docRetryable = 0, docPermanent = 0, docErr = [];
      let emailSucceeded = false, emailPermanent = false;
      let wechatSucceeded = false, wechatPermanent = false, wechatRetryable = false;
      const hasEmail = Array.isArray(d.channels) && d.channels.indexOf('email') >= 0 && d.emailVerified && !!d.email;
      const hasWechat = Array.isArray(d.channels) && d.channels.indexOf('wechat') >= 0 && quota.normalizeWechatQuota(d.wechatQuota) > 0 && !!tmpl;
      const emailDoneRev = d.lastEmailRevision === revision;
      const wechatDoneRev = d.lastWechatRevision === revision;
      const emailEligible = hasEmail && !emailDoneRev && d.lastEmailDate !== today;
      const wechatEligible = hasWechat && !wechatDoneRev && d.lastWechatDate !== today;
      if (emailEligible) {
        try {
          const mail = buildUpdateEmail({ kind: kind, title: title, summary: summary, date: dateText, items: event.items || [], frontierItems: event.frontierItems || [] });
          await sendMail(d.email, mail.subject, mail.text, mail.html);
          d.lastEmailDate = today; d.lastEmailRevision = revision; emailSucceeded = true; out.sentEmail++; didAny = true;
        } catch (e) {
          const msg = (e && e.message) || String(e);
          if (retryableMail(msg)) docRetryable++; else { docPermanent++; emailPermanent = true; }
          docErr.push('email:' + msg.slice(0, 120));
        }
      }
      if (wechatEligible) {
        try {
          const wxOpts = {
            touser: oid,
            templateId: tmpl,
            page: page,
            data: {
              thing6: { value: title.slice(0, 20) },
              date4: { value: dateText },
              thing8: { value: summary.slice(0, 20) },
            },
            miniprogramState: process.env.MINIPROGRAM_STATE || 'formal',
            lang: 'zh_CN',
          };
          if (process.env.WX_APP_SECRET) await sendWechatNative(wxOpts);
          else await cloud.openapi.subscribeMessage.send(wxOpts);
          d.wechatQuota = quota.afterWechatSend(); d.lastWechatDate = today; d.lastWechatRevision = revision; d.lastWechatResult = 'sent';
          wechatSucceeded = true; out.sentWechat++; didAny = true;
        } catch (e) {
          const msg = (e && (e.errMsg || e.message)) || String(e);
          if (quota.isPermanentWxError(e, msg)) {
            d.wechatQuota = quota.afterWechatInvalid(); d.lastWechatResult = 'invalid';
            wechatPermanent = true; docPermanent++;
          } else {
            wechatRetryable = true; docRetryable++;
          }
          docErr.push('wechat:' + msg.slice(0, 120));
        }
      }
      const emailSettled = !hasEmail || emailDoneRev || d.lastEmailDate === today || (d.lastEmailRevision === revision);
      const wechatSettled = !hasWechat || wechatDoneRev || d.lastWechatDate === today || (d.lastWechatRevision === revision);
      const allSettled = emailSettled && wechatSettled && (hasEmail || hasWechat);
      const resolved = docRetryable === 0 && (didAny || allSettled || docPermanent > 0);
      if (didAny || docErr.length || resolved) {
        try {
          const applied = await mutateDoc(oid, function (cur) {
            // 并发删除（用户关闭全部主题/渠道保存）后不复活记录：直接返回 delete，不新建文档
            if (!cur) return { delete: true };
            const doc = cur || {};
            const next = Object.assign({}, doc);
            const seqChanged = (Number(doc.wechatGrantSeq) || 0) !== origGrantSeq;
            if (emailSucceeded) { next.lastEmailDate = today; next.lastEmailRevision = revision; }
            if (emailPermanent) { next.lastEmailRevision = revision; }
            if (wechatSucceeded) {
              next.lastWechatDate = today; next.lastWechatRevision = revision;
              if (!seqChanged) { next.wechatQuota = quota.afterWechatSend(); next.lastWechatResult = 'sent'; }
            } else if (wechatPermanent) {
              if (!seqChanged) { next.wechatQuota = quota.afterWechatInvalid(); next.lastWechatResult = 'invalid'; }
            } else if (wechatRetryable) {
              if (!seqChanged) next.wechatQuota = quota.normalizeWechatQuota(doc.wechatQuota);
            }
            if (resolved) next.lastDispatchRevision = revision;
            next.updatedAt = new Date();
            return { data: next };
          });
          if (applied && applied.error && !applied.data) throw new Error(applied.error.msg || 'mutate failed');
        } catch (e) { docRetryable++; docErr.push('db:' + ((e && e.message) || 'write failed').slice(0, 80)); }
      }
      out.retryable = docRetryable; out.permanent = docPermanent;
      out.failed = (docRetryable || docPermanent) ? 1 : 0;
      out.errors = docErr;
      return out;
    };

    let sentEmail = 0, sentWechat = 0, skipped = 0;
    let retryableErrors = 0, permanentErrors = 0, failedCount = 0, errors = [];
    for (let i = 0; i < rows.length; i += 5) {
      const results = await Promise.all(rows.slice(i, i + 5).map(processOne));
      for (const r of results) {
        sentEmail += r.sentEmail; sentWechat += r.sentWechat; skipped += r.skipped;
        retryableErrors += r.retryable; permanentErrors += r.permanent; failedCount += r.failed;
        errors = errors.concat(r.errors);
      }
    }
    return { code: 0, revision: revision, sentEmail: sentEmail, sentWechat: sentWechat, skipped: skipped,
             errors: errors.slice(0, 8), retryableErrors: retryableErrors, permanentErrors: permanentErrors, failedCount: failedCount,
             processed: rows.length, hasMore: hasMore, nextCursor: cursor + rows.length };
  }

  return { code: -1, msg: 'unknown action' };
  } catch (e) {
    return { code: -9, msg: (e && (e.stack || e.message)) || String(e) };
  }
};
