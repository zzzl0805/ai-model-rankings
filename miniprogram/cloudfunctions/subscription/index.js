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
    wechatQuota: 0,
  };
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
function sendMail(to, subject, text) {
  return new Promise(function (resolve, reject) {
    const body = JSON.stringify({
      from: process.env.EMAIL_FROM,
      to: [to],
      subject: subject,
      text: text,
    });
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
    wechatQuota: d.wechatQuota || 0,
  };
}

exports.main = async (event) => {
  try {
  const ctx = cloud.getWXContext();
  const openid = ctx.OPENID;
  if (!openid) return { code: -1, msg: 'no openid' };
  const action = event && event.action;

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
    const nextEmail = cleanEmail(event.email);
    const emailChanged = nextEmail !== (doc.email || '');
    const data = Object.assign({}, doc, {
      topics: cleanTopics(event.topics),
      channels: cleanChannels(event.channels),
      preferredChannel: event.preferredChannel === 'wechat' ? 'wechat' : 'email',
      email: nextEmail,
      emailVerified: emailChanged ? false : !!doc.emailVerified,
      wechatQuota: doc.wechatQuota || 0,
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
    const data = Object.assign({}, doc, {
      email: email,
      emailVerified: false,
      emailVerifyCode: code,
      emailVerifyExpires: Date.now() + 24 * 3600 * 1000,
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
    const data = Object.assign({}, doc, {
      emailVerified: true,
      emailVerifyCode: '',
      emailVerifyExpires: 0,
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
    const data = Object.assign({}, doc, { channels: [], updatedAt: new Date() });
    await setDoc(openid, data);
    return { code: 0, data: publicPrefs(data) };
  }

  if (action === 'dispatch') {
    const revision = String(event.revision || '');
    if (!revision) return { code: -2, msg: 'missing revision' };
    const title = String(event.title || '前沿雷达已更新');
    const summary = String(event.summary || '前沿内容已更新，点击查看');
    const dateText = String(event.date || new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10));
    const today = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
    const tmpl = process.env.WX_TEMPLATE_ID || '';
    let docs = { data: [] };
    try { docs = await db.collection('subscriptions').limit(100).get(); } catch (e) {}
    let sentEmail = 0, sentWechat = 0, skipped = 0, errors = [];
    for (const raw of (docs.data || [])) {
      const openid = raw._id;
      if (!openid) continue;
      const d = Object.assign({}, raw);
      delete d._id; delete d._openid;
      if (d.lastDispatchRevision === revision) { skipped++; continue; }
      let did = false;
      if (Array.isArray(d.channels) && d.channels.indexOf('email') >= 0 && d.emailVerified && d.email && d.lastEmailDate !== today) {
        try {
          await sendMail(d.email, '[AI模型排行] 前沿更新 · ' + dateText, title + '\n\n' + summary + '\n\n打开小程序「AI模型排行」查看完整前沿。');
          d.lastEmailDate = today; sentEmail++; did = true;
        } catch (e) { errors.push('email:' + (e.message || e)); }
      }
      if (Array.isArray(d.channels) && d.channels.indexOf('wechat') >= 0 && (d.wechatQuota || 0) > 0 && d.lastWechatDate !== today && tmpl) {
        try {
          await cloud.openapi.subscribeMessage.send({
            touser: openid,
            templateId: tmpl,
            page: 'pages/frontier/frontier',
            data: {
              thing6: { value: title.slice(0, 20) },
              date4: { value: dateText },
              thing8: { value: summary.slice(0, 20) },
            },
            miniprogramState: process.env.MINIPROGRAM_STATE || 'formal',
            lang: 'zh_CN',
          });
          d.wechatQuota = Math.max(0, (d.wechatQuota || 0) - 1); d.lastWechatDate = today; sentWechat++; did = true;
        } catch (e) {
          const msg = (e && (e.errMsg || e.message)) || String(e);
          if (String(msg).indexOf('43101') >= 0) d.wechatQuota = 0;
          errors.push('wechat:' + msg.slice(0, 120));
        }
      }
      if (did) d.lastDispatchRevision = revision;
      if (did || errors.length) await setDoc(openid, d);
    }
    return { code: 0, revision: revision, sentEmail: sentEmail, sentWechat: sentWechat, skipped: skipped, errors: errors.slice(0, 5) };
  }

  return { code: -1, msg: 'unknown action' };
  } catch (e) {
    return { code: -9, msg: (e && (e.stack || e.message)) || String(e) };
  }
};
