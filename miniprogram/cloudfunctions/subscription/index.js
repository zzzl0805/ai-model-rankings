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
  const hasWechat = channels.indexOf('wechat') >= 0 && (d.wechatQuota || 0) > 0;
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

async function getDoc(openid) {
  try {
    const r = await db.collection('subscriptions').doc(openid).get();
    if (r && r.data) { const d = Object.assign({}, r.data); delete d._id; delete d._openid; return d; }
    return null;
  } catch (e) {
    if (e.errCode === -502003 || String(e.message || '').indexOf('not exist') >= 0) {
      try { await db.createCollection('subscriptions'); } catch (e2) {}
    }
    return null;
  }
}
async function setDoc(openid, data) {
  try {
    await db.collection('subscriptions').doc(openid).set({ data: data });
  } catch (e) {
    if (e.errCode === -502003 || String(e.message || '').indexOf('not exist') >= 0) {
      try { await db.createCollection('subscriptions'); } catch (e2) {}
      await db.collection('subscriptions').doc(openid).set({ data: data });
    } else throw e;
  }
}
function publicPrefs(doc) {
  const d = Object.assign(defaultPrefs(), doc || {});
  return {
    topics: d.topics || [],
    channels: d.channels || [],
    preferredChannel: d.preferredChannel || 'email',
    email: d.email || '',
    emailVerified: !!d.emailVerified,
    emailPending: !!d.emailPending,
    active: isActive(d),
    wechatQuota: d.wechatQuota || 0,
    lastEmailDate: d.lastEmailDate || '',
    lastWechatDate: d.lastWechatDate || '',
    lastDispatchRevision: d.lastDispatchRevision || '',
  };
}


function escHtml(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function buildFrontierEmail(opts) {
  const title = escHtml(opts.title || '前沿雷达已更新');
  const summary = escHtml(opts.summary || '前沿内容已更新');
  const date = escHtml(opts.date || '');
  const items = Array.isArray(opts.items) ? opts.items.slice(0, 5) : [];
  const itemsHtml = items.length ? items.map(function (it, i) {
    const n = (i + 1) < 10 ? '0' + (i + 1) : String(i + 1);
    return '<tr><td style="width:42px;vertical-align:top;padding:0 12px 18px 0;font:600 12px -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;color:#64748b;">' + n + '</td><td style="padding:0 0 18px 0;border-bottom:1px solid #edf1f6;"><div style="font:600 15px/1.5 -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;color:#0f172a;">' + escHtml(it.title || '') + '</div><div style="margin-top:4px;font:400 13px/1.6 -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;color:#64748b;">' + escHtml(it.subtitle || '') + '</div></td></tr>';
  }).join('') : '';
  const listHtml = itemsHtml ? '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin-top:8px;">' + itemsHtml + '</table>' : '';
  return '<!doctype html><html><body style="margin:0;padding:0;background:#f4f6fa;">' +
    '<div style="max-width:600px;margin:0 auto;padding:24px 12px;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;">' +
    '<div style="background:#0f172a;border-radius:14px 14px 0 0;padding:24px 24px 20px;color:#ffffff;">' +
    '<div style="font-size:11px;letter-spacing:1.2px;color:#93c5fd;font-weight:600;">FRONTIER RADAR</div>' +
    '<div style="margin-top:8px;font-size:22px;line-height:1.35;font-weight:700;color:#ffffff;">' + title + '</div>' +
    '<div style="margin-top:8px;font-size:13px;line-height:1.6;color:rgba(255,255,255,.68);">' + summary + '<span style="margin-left:8px;color:rgba(255,255,255,.45);">' + date + '</span></div>' +
    '</div>' +
    '<div style="background:#ffffff;border-radius:0 0 14px 14px;padding:24px 24px 22px;border:1px solid #e5eaf2;border-top:none;">' +
    listHtml +
    '<div style="margin-top:20px;padding:12px 16px;background:#f8fafc;border:1px solid #e5eaf2;border-radius:10px;font-size:12px;line-height:1.6;color:#475569;">打开小程序「AI模型排行」查看完整前沿内容。</div>' +
    '<div style="margin-top:18px;font-size:11px;line-height:1.6;color:#94a3b8;">你收到这封邮件，是因为你在 AI模型排行 订阅了前沿更新。如需取消，请在「我的 → 订阅设置」中关闭邮箱渠道。</div>' +
    '</div></div></body></html>';
}

exports.main = async (event) => {
  try {
  const ctx = cloud.getWXContext();
  const openid = ctx.OPENID;
  const action = event && event.action;

  if (!openid && action !== 'dispatch') return { code: -1, msg: 'no openid' };

  if (action === 'get') {
    const doc = await getDoc(openid);
    return {
      code: 0,
      data: publicPrefs(doc),
      config: {
        emailConfigured: mailConfigured(),
        wechatTemplateId: process.env.WX_TEMPLATE_ID || '',
      },
    };
  }

  if (action === 'save') {
    const doc = await getDoc(openid) || {};
    const rawEmail = String(event.email == null ? (doc.email || '') : event.email).trim();
    const nextEmail = cleanEmail(rawEmail);
    if (rawEmail && !nextEmail) return { code: -2, msg: '邮箱格式不正确' };
    const topics = cleanTopics(event.topics);
    const channels = cleanChannels(event.channels);
    const wantsEmail = channels.indexOf('email') >= 0;
    if (wantsEmail && !nextEmail) return { code: -2, msg: '请先填写邮箱再选择邮箱渠道' };
    const emailChanged = nextEmail !== (doc.email || '');
    const emailVerified = emailChanged ? false : !!doc.emailVerified;
    // 空偏好不建记录；已有记录则删除
    if (!topics.length && !channels.length && !nextEmail && !(doc.wechatQuota || 0)) {
      try { await db.collection('subscriptions').doc(openid).remove(); } catch (e) {}
      return { code: 0, data: publicPrefs(null) };
    }
    const data = Object.assign({}, doc, {
      topics,
      channels,
      preferredChannel: event.preferredChannel === 'wechat' ? 'wechat' : 'email',
      email: nextEmail,
      emailVerified,
      emailPending: wantsEmail && !emailVerified,
      wechatQuota: doc.wechatQuota || 0,
      createdAt: doc.createdAt || new Date(),
      updatedAt: new Date(),
    });
    await setDoc(openid, data);
    return { code: 0, data: publicPrefs(data) };
  }

  if (action === 'requestEmailVerify') {
    const doc = await getDoc(openid) || {};
    const email = cleanEmail(event.email) || doc.email;
    if (!email) return { code: -2, msg: '请先填写邮箱' };
    if (!mailConfigured()) return { code: -3, msg: '邮箱服务未配置' };
    const code = String(100000 + crypto.randomBytes(3).readUIntBE(0, 3) % 900000);
    const channels = Array.isArray(doc.channels) ? doc.channels : [];
    const data = Object.assign({}, doc, {
      email: email,
      emailVerified: false,
      emailPending: channels.indexOf('email') >= 0,
      emailVerifyCode: code,
      emailVerifyExpires: Date.now() + 24 * 3600 * 1000,
      createdAt: doc.createdAt || new Date(),
      updatedAt: new Date(),
    });
    await setDoc(openid, data);
    try {
      await sendMail(email, 'AI模型排行 · 邮箱验证码', '你的验证码是 ' + code + '，24 小时内有效。如非本人操作请忽略。');
      return { code: 0, msg: '验证码已发送' };
    } catch (e) {
      return { code: -4, msg: '发送失败：' + (e.message || e) };
    }
  }

  if (action === 'verifyEmail') {
    const doc = await getDoc(openid) || {};
    const code = String(event.code || '').trim();
    if (!doc.emailVerifyCode || !doc.emailVerifyExpires || Date.now() > doc.emailVerifyExpires) return { code: -2, msg: '验证码已过期' };
    if (code !== String(doc.emailVerifyCode)) return { code: -3, msg: '验证码不对' };
    const channels = Array.isArray(doc.channels) ? doc.channels.slice() : [];
    if (doc.emailPending && channels.indexOf('email') < 0) channels.push('email');
    const data = Object.assign({}, doc, {
      channels: channels,
      emailVerified: true,
      emailPending: false,
      emailVerifyCode: '',
      emailVerifyExpires: 0,
      createdAt: doc.createdAt || new Date(),
      updatedAt: new Date(),
    });
    await setDoc(openid, data);
    return { code: 0, data: publicPrefs(data) };
  }

  if (action === 'grantWechat') {
    const doc = await getDoc(openid) || {};
    const q = Math.min(3, (doc.wechatQuota || 0) + 1);
    const data = Object.assign({}, doc, { wechatQuota: q, updatedAt: new Date() });
    await setDoc(openid, data);
    return { code: 0, data: publicPrefs(data) };
  }

  if (action === 'unsubscribe') {
    const doc = await getDoc(openid) || {};
    const data = Object.assign({}, doc, { channels: [], emailPending: false, updatedAt: new Date() });
    await setDoc(openid, data);
    return { code: 0, data: publicPrefs(data) };
  }

  if (action === 'cleanupInvalid') {
    // 清理无效订阅：无主题无渠道，或选了邮箱渠道但邮箱为空；只删结构性无效记录
    let all = [], skip = 0;
    while (true) {
      const r = await db.collection('subscriptions').skip(skip).limit(100).get();
      const rows = r.data || [];
      all = all.concat(rows);
      if (rows.length < 100) break;
      skip += 100;
      if (skip > 1000) break;
    }
    let removed = 0, kept = 0;
    for (const row of all) {
      const channels = Array.isArray(row.channels) ? row.channels : [];
      const topics = Array.isArray(row.topics) ? row.topics : [];
      const badEmpty = !channels.length && !topics.length;
      const badEmail = channels.indexOf('email') >= 0 && !cleanEmail(row.email);
      if (badEmpty || badEmail) {
        try { await db.collection('subscriptions').doc(row._id).remove(); removed++; } catch (e) {}
      } else kept++;
    }
    return { code: 0, removed: removed, kept: kept };
  }

  if (action === 'dispatch') {
    // 只允许云函数服务端调用（syncRankings → subscription）；客户端直接调用拒绝，避免任意人触发群发
    if (openid && ctx.source !== 'wx_server' && ctx.SOURCE !== 'wx_server') {
      return { code: -3, msg: 'forbidden' };
    }
    const revision = String(event.revision || '');
    if (!revision) return { code: -2, msg: 'missing revision' };
    const title = String(event.title || '前沿更新（自动监测）');
    const summary = String(event.summary || '自动监测 · 官方发布，未人工实测');
    const dateText = String(event.date || new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10));
    const today = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
    const tmpl = process.env.WX_TEMPLATE_ID || '';
    let all = [];
    let skip = 0;
    while (true) {
      let r;
      try { r = await db.collection('subscriptions').skip(skip).limit(100).get(); }
      catch (e) { return { code: -1, msg: 'db read failed' }; }
      const rows = r.data || [];
      all = all.concat(rows);
      if (rows.length < 100) break;
      skip += 100;
      if (skip >= 2000) break;
    }
    const retryableMail = function (msg) {
      if (/mail HTTP (5\d\d|429|408)\b/i.test(msg)) return true;
      if (/mail HTTP 4\d\d\b/i.test(msg)) return false;
      return true;
    };
    const retryableWx = function (e, msg) {
      const code = e && e.wxCode;
      if (code === 43101) return false;
      if ([40003, 40037, 41028, 41030, 47003].indexOf(code) >= 0) return false;
      if (/wx (43101|40003|40037|41028|41030|47003)\b/.test(msg) || /invalid openid|invalid template|argument invalid/i.test(msg)) return false;
      return true;
    };
    let sentEmail = 0, sentWechat = 0, skipped = 0;
    let retryableErrors = 0, permanentErrors = 0, failedCount = 0, errors = [];
    for (const raw of all) {
      const oid = raw._id;
      if (!oid) continue;
      const d = Object.assign({}, raw);
      delete d._id; delete d._openid;
      const topics = Array.isArray(d.topics) ? d.topics : [];
      if (!topics.some(function (t) { return String(t).indexOf('frontier_') === 0; })) { skipped++; continue; }
      if (d.lastDispatchRevision === revision) { skipped++; continue; }
      let didAny = false, docRetryable = 0, docPermanent = 0, docErr = [];
      const hasEmail = Array.isArray(d.channels) && d.channels.indexOf('email') >= 0 && d.emailVerified && !!d.email;
      const hasWechat = Array.isArray(d.channels) && d.channels.indexOf('wechat') >= 0 && (d.wechatQuota || 0) > 0 && !!tmpl;
      const emailDoneRev = d.lastEmailRevision === revision;
      const wechatDoneRev = d.lastWechatRevision === revision;
      const emailEligible = hasEmail && !emailDoneRev && d.lastEmailDate !== today;
      const wechatEligible = hasWechat && !wechatDoneRev && d.lastWechatDate !== today;
      if (emailEligible) {
        try {
          const mailText = title + '\n\n' + summary + '\n\n打开小程序「AI模型排行」查看完整前沿。';
          const mailHtml = buildFrontierEmail({ title: title, summary: summary, date: dateText, items: event.items || [] });
          await sendMail(d.email, '[AI模型排行] 前沿雷达（自动监测）· ' + dateText + ' 更新', mailText, mailHtml);
          d.lastEmailDate = today; d.lastEmailRevision = revision; sentEmail++; didAny = true;
        } catch (e) {
          const msg = (e && e.message) || String(e);
          if (retryableMail(msg)) docRetryable++; else docPermanent++;
          docErr.push('email:' + msg.slice(0, 120));
        }
      }
      if (wechatEligible) {
        try {
          const wxOpts = {
            touser: oid,
            templateId: tmpl,
            page: 'pages/frontier/frontier',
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
          d.wechatQuota = Math.max(0, (d.wechatQuota || 0) - 1); d.lastWechatDate = today; d.lastWechatRevision = revision; sentWechat++; didAny = true;
        } catch (e) {
          const msg = (e && (e.errMsg || e.message)) || String(e);
          if ((e && e.wxCode === 43101) || String(msg).indexOf('43101') >= 0) d.wechatQuota = 0;
          if (retryableWx(e, msg)) docRetryable++; else docPermanent++;
          docErr.push('wechat:' + msg.slice(0, 120));
        }
      }
      const emailSettled = !hasEmail || emailDoneRev || d.lastEmailDate === today || (d.lastEmailRevision === revision);
      const wechatSettled = !hasWechat || wechatDoneRev || d.lastWechatDate === today || (d.lastWechatRevision === revision);
      const allSettled = emailSettled && wechatSettled && (hasEmail || hasWechat);
      const resolved = docRetryable === 0 && (didAny || allSettled || docPermanent > 0);
      if (resolved) d.lastDispatchRevision = revision;
      if (didAny || docErr.length || resolved) {
        try { await setDoc(oid, d); }
        catch (e) { docRetryable++; docErr.push('db:' + ((e && e.message) || 'write failed').slice(0, 80)); }
      }
      if (docRetryable || docPermanent) failedCount++;
      retryableErrors += docRetryable;
      permanentErrors += docPermanent;
      errors = errors.concat(docErr);
    }
    return { code: 0, revision: revision, sentEmail: sentEmail, sentWechat: sentWechat, skipped: skipped,
             errors: errors.slice(0, 8), retryableErrors: retryableErrors, permanentErrors: permanentErrors, failedCount: failedCount };
  }

  return { code: -1, msg: 'unknown action' };
  } catch (e) {
    return { code: -9, msg: (e && (e.stack || e.message)) || String(e) };
  }
};
