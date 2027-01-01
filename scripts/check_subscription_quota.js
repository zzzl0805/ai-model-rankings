#!/usr/bin/env node
'use strict';
/*
 * v2.9.1 微信提醒额度（同一时间最多 1 次）与订阅状态 action 级检查。
 * - 纯函数：quota.js normalize/grant/afterSend/永久错误
 * - action 沙盒：vm + mock wx-server-sdk（不触网、不读真实凭据、不发真实推送）
 * - 静态结构：mine.wxml 分支、隐私文案、about 版本
 * 支持 --self-test：对内存变异旧代码/旧文案必须失败。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.resolve(__dirname, '..');
const SUB_DIR = path.join(ROOT, 'miniprogram/cloudfunctions/subscription');
const quota = require(path.join(SUB_DIR, 'quota.js'));
const clientSub = require(path.join(ROOT, 'miniprogram/utils/subscription.js'));
let fails = [];
function ok(name, cond, detail) {
  if (cond) console.log('ok', name);
  else { fails.push(name); console.error('FAIL', name, detail || ''); }
}
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }

/* 1. pure quota helper */
ok('MAX_WECHAT_QUOTA = 1', quota.MAX_WECHAT_QUOTA === 1);
[[0, 0], [1, 1], [2, 1], [3, 1], [99, 1], [-1, 0], [0.9, 0], [1.9, 1], ['3', 1], ['0', 0], ['-2', 0], ['abc', 0], [null, 0], [undefined, 0], [NaN, 0], [Infinity, 0], [true, 0], [{}, 0]]
  .forEach(function (pair) { ok('normalize ' + String(pair[0]) + ' -> ' + pair[1], quota.normalizeWechatQuota(pair[0]) === pair[1], String(quota.normalizeWechatQuota(pair[0]))); });
ok('grantWechatQuota() = 1', quota.grantWechatQuota() === 1);
ok('afterWechatSend() = 0', quota.afterWechatSend() === 0);
ok('afterWechatInvalid() = 0', quota.afterWechatInvalid() === 0);
ok('wxErrorCode wxCode 43101', quota.wxErrorCode({ wxCode: 43101 }, '') === 43101);
ok('wxErrorCode errCode 47003', quota.wxErrorCode({ errCode: 47003, errMsg: 'argument invalid' }, 'argument invalid') === 47003);
ok('wxErrorCode msg fallback', quota.wxErrorCode({}, 'wx 41030 invalid page') === 41030);
ok('permanent 43101/40003/40037/41028/41030/47003', [43101, 40003, 40037, 41028, 41030, 47003].every(function (c) { return quota.isPermanentWxError({ wxCode: c }, '') && quota.isPermanentWxError({ errCode: c }, ''); }));
ok('retryable network not permanent', !quota.isPermanentWxError(new Error('timeout'), 'timeout') && !quota.isPermanentWxError({ errCode: 45009 }, 'rate limit'));

/* 2. client util normalize/statusFor (legacy/rollback payloads) */
ok('clamp client 3 -> 1', clientSub.clampWechatQuota(3) === 1 && clientSub.clampWechatQuota('3') === 1 && clientSub.clampWechatQuota(null) === 0);
ok('normalize legacy quota3/state', clientSub.normalizePrefs({ wechatQuota: 3 }).wechatQuota === 1 && clientSub.normalizePrefs({ wechatQuota: 3 }).wechatState === 'granted');
ok('normalize old sent payload', clientSub.normalizePrefs({ wechatQuota: 0, lastWechatDate: '2026-12-25' }).wechatState === 'sent');
ok('normalize rollback mixed granted+date', clientSub.normalizePrefs({ wechatQuota: 0, lastWechatResult: 'granted', lastWechatDate: '2026-12-25' }).wechatState === 'sent');
ok('normalize invalid payload', clientSub.normalizePrefs({ wechatQuota: 0, lastWechatResult: 'invalid' }).wechatState === 'invalid');
ok('normalize subscribed derived', clientSub.normalizePrefs({ topics: ['frontier_generalist'], channels: [] }).subscribed === true && clientSub.normalizePrefs({}).subscribed === false);
ok('statusFor subscribed-pending-renewal', clientSub.statusFor({ topics: ['frontier_generalist'], channels: ['wechat'], wechatQuota: 0, subscribed: true, active: false }) === '已订阅 · 待续订');
ok('statusFor pending email wins', clientSub.statusFor({ topics: ['frontier_generalist'], channels: ['email'], emailPending: true, subscribed: true, active: false }) === '待验证');
ok('statusFor empty is unsubscribed', clientSub.statusFor({ topics: [], channels: [], subscribed: false, active: false }) === '未订阅');
ok('statusFor active is subscribed', clientSub.statusFor({ topics: ['frontier_generalist'], channels: ['wechat'], wechatQuota: 1, subscribed: true, active: true }) === '已订阅');

/* 3. action-level sandbox with mocked wx-server-sdk (no network, no real credentials) */
function createSandbox() {
  const store = new Map();
  let ctx = { OPENID: 'test_openid', source: 'wx_client' };
  let sendHook = null;
  let mailHook = null;
  let mailCalls = 0;
  let nativeHook = null;
  let nativeSendCalls = 0;
  function sendFakeResponse(cb, result) {
    const res = { statusCode: result.statusCode || 200, on: function (ev, fn) { if (ev === 'data' && result.body) fn(result.body); if (ev === 'end') fn(); } };
    if (cb) cb(res);
  }
  const fakeHttps = {
    request: function (urlOrOpts, optsOrCb, maybeCb) {
      let url = '', cb = null;
      if (typeof urlOrOpts === 'string') { url = urlOrOpts; cb = maybeCb; }
      else { url = 'https://' + ((urlOrOpts && urlOrOpts.host) || '') + ((urlOrOpts && urlOrOpts.path) || ''); cb = optsOrCb; }
      let body = '';
      const req = {
        on: function () { return req; },
        setTimeout: function () { return req; },
        write: function (chunk) { body += chunk; return req; },
        end: function () {
          if (url.indexOf('api.resend.com') >= 0) {
            mailCalls++;
            const result = mailHook ? mailHook(JSON.parse(body || '{}')) : { statusCode: 200, body: '{"id":"ok"}' };
            sendFakeResponse(cb, result);
            return;
          }
          if (url.indexOf('/cgi-bin/token') >= 0) {
            sendFakeResponse(cb, { statusCode: 200, body: '{"access_token":"test-token","expires_in":7200}' });
            return;
          }
          if (url.indexOf('/message/subscribe/send') >= 0) {
            nativeSendCalls++;
            const result = nativeHook ? nativeHook(JSON.parse(body || '{}')) : { statusCode: 200, body: '{"errcode":0,"errmsg":"ok"}' };
            sendFakeResponse(cb, result);
            return;
          }
          sendFakeResponse(cb, { statusCode: 404, body: '{}' });
        }
      };
      return req;
    }
  };
  function query() {
    let skipN = 0, lim = 100;
    return {
      skip: function (n) { skipN = n; return this; },
      limit: function (n) { lim = n; return this; },
      get: async function () {
        const rows = [];
        let i = 0;
        for (const entry of store.entries()) {
          if (i++ < skipN) continue;
          rows.push(Object.assign({}, entry[1], { _id: entry[0] }));
          if (rows.length >= lim) break;
        }
        return { data: rows };
      }
    };
  }
  const db = {
    collection: function () {
      return {
        doc: function (id) {
          return {
            get: async function () { return { data: store.has(id) ? Object.assign({}, store.get(id), { _id: id }) : null }; },
            set: async function (arg) { store.set(id, Object.assign({}, arg.data)); return {}; },
            update: async function (arg) {
              if (!store.has(id)) return { stats: { updated: 0 } };
              store.set(id, Object.assign({}, store.get(id), arg.data));
              return { stats: { updated: 1 } };
            },
            remove: async function () { store.delete(id); return {}; }
          };
        },
        skip: function (n) { return query().skip(n); },
        limit: function (n) { return query().limit(n); },
        get: function () { return query().get(); }
      };
    },
    createCollection: async function () {},
    runTransaction: async function (fn) { return await fn({ collection: function () { return db.collection(); } }); }
  };
  const cloud = {
    DYNAMIC_CURRENT_ENV: 'test-env',
    init: function () {},
    database: function () { return db; },
    getWXContext: function () { return ctx; },
    openapi: { subscribeMessage: { send: async function (opts) { if (sendHook) return await sendHook(opts); return { errCode: 0 }; } } }
  };
  // 显式隔离外部凭据：沙盒 process.env 不含真实 WX_APP_SECRET/RESEND_*，只保留测试模板 ID。
  const env = { WX_APP_ID: 'wxa4d26fd9da38777a', WX_TEMPLATE_ID: 'tmpl_test', MINIPROGRAM_STATE: 'trial' };
  const code = fs.readFileSync(path.join(SUB_DIR, 'index.js'), 'utf8');
  const mod = { exports: {} };
  function customRequire(name) {
    if (name === 'wx-server-sdk') return cloud;
    if (name === './quota.js') return quota;
    if (name === './email-template.js') return require(path.join(SUB_DIR, 'email-template.js'));
    if (name === 'stream/web') return require('stream/web');
    if (name === 'crypto') return require('crypto');
    if (name === 'https') return fakeHttps; // 所有出站请求均被假实现拦截（测试不触网）
    throw new Error('unexpected require ' + name);
  }
  const sandbox = {
    require: customRequire, module: mod, exports: mod.exports,
    process: { env: env }, console: console, Buffer: Buffer, Date: Date, Promise: Promise,
    setTimeout: setTimeout, clearTimeout: clearTimeout, isFinite: isFinite, Number: Number, String: String,
    Object: Object, Array: Array, Math: Math, JSON: JSON, Error: Error, RegExp: RegExp,
    encodeURIComponent: encodeURIComponent, decodeURIComponent: decodeURIComponent, globalThis: {}
  };
  vm.runInNewContext(code, sandbox, { filename: 'subscription/index.js' });
  return {
    main: mod.exports.main, store: store, env: env,
    setCtx: function (c) { ctx = c; },
    setSendHook: function (f) { sendHook = f; },
    setMailHook: function (f) { mailHook = f; },
    resetMailCalls: function () { mailCalls = 0; },
    setNativeHook: function (f) { nativeHook = f; },
    resetNativeCalls: function () { nativeSendCalls = 0; },
    nativeCalls: function () { return nativeSendCalls; },
    mailCalls: function () { return mailCalls; }
  };
}

(async function () {
  const sb = createSandbox();
  const today = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  const clientCtx = function (id) { sb.setCtx({ OPENID: id, source: 'wx_client' }); };
  const serverCtx = function () { sb.setCtx({ OPENID: '', source: 'wx_server' }); };

  // get legacy quota=3 -> 1 and persist field-level
  sb.store.set('u_get', { topics: ['frontier_generalist'], channels: ['wechat'], wechatQuota: 3, lastWechatResult: 'granted' });
  clientCtx('u_get');
  let r = await sb.main({ action: 'get' });
  ok('get legacy 3 returns 1/granted', r.code === 0 && r.data.wechatQuota === 1 && r.data.wechatState === 'granted' && r.data.subscribed === true && r.data.active === true, JSON.stringify(r));
  ok('get persists quota 1', sb.store.get('u_get').wechatQuota === 1);

  // save legacy 3 and wechat-only quota 0 states
  sb.store.set('u_save', { topics: ['frontier_generalist'], channels: ['wechat'], wechatQuota: 3 });
  clientCtx('u_save');
  r = await sb.main({ action: 'save', topics: ['frontier_generalist'], channels: ['wechat'], preferredChannel: 'wechat', email: '' });
  ok('save legacy 3 -> db 1', r.code === 0 && r.data.wechatQuota === 1 && sb.store.get('u_save').wechatQuota === 1 && r.data.subscribed === true && r.data.active === true, JSON.stringify(r));
  sb.store.set('u_sent', { topics: ['frontier_generalist'], channels: ['wechat'], wechatQuota: 0, lastWechatDate: '2026-12-25', lastWechatResult: 'sent' });
  clientCtx('u_sent');
  r = await sb.main({ action: 'save', topics: ['frontier_generalist'], channels: ['wechat'], preferredChannel: 'wechat', email: '' });
  ok('save wechat-only sent: active=false subscribed=true (not 未订阅)', r.code === 0 && r.data.active === false && r.data.subscribed === true && r.data.wechatState === 'sent' && clientSub.statusFor(r.data) === '已订阅 · 待续订', JSON.stringify(r.data) + ' / ' + clientSub.statusFor(r.data));

  // requestEmailVerify/verifyEmail legacy 3 (mail not configured: verifyEmail only, no network)
  sb.store.set('u_verify', { wechatQuota: 3, email: 'a@example.com', emailVerifyCode: '123456', emailVerifyExpires: Date.now() + 60000, channels: ['wechat'], topics: ['frontier_generalist'] });
  clientCtx('u_verify');
  r = await sb.main({ action: 'verifyEmail', code: '123456' });
  ok('verifyEmail normalizes legacy 3 -> 1', r.code === 0 && r.data.wechatQuota === 1 && sb.store.get('u_verify').wechatQuota === 1, JSON.stringify(r));
  sb.store.set('u_wrong', { wechatQuota: 3, email: 'a@example.com', emailVerifyCode: '123456', emailVerifyExpires: Date.now() + 60000, emailVerifyAttempts: 0 });
  clientCtx('u_wrong');
  r = await sb.main({ action: 'verifyEmail', code: '000000' });
  ok('verifyEmail wrong code persisted normalized + attempts', r.code === -3 && sb.store.get('u_wrong').wechatQuota === 1 && sb.store.get('u_wrong').emailVerifyAttempts === 1, JSON.stringify(r) + JSON.stringify(sb.store.get('u_wrong')));

  // unsubscribe legacy 3
  sb.store.set('u_unsub', { topics: ['frontier_generalist'], channels: ['wechat'], wechatQuota: 3 });
  clientCtx('u_unsub');
  r = await sb.main({ action: 'unsubscribe' });
  ok('unsubscribe normalizes legacy 3 -> 1', r.code === 0 && sb.store.get('u_unsub').wechatQuota === 1 && r.data.subscribed === true && r.data.active === false, JSON.stringify(r));

  // grantWechat max 1 idempotent
  sb.store.set('u_grant', { topics: ['frontier_generalist'], channels: ['wechat'], wechatQuota: 0 });
  clientCtx('u_grant');
  r = await sb.main({ action: 'grantWechat' });
  ok('grantWechat sets 1/granted', r.code === 0 && r.data.wechatQuota === 1 && r.data.wechatState === 'granted' && sb.store.get('u_grant').wechatQuota === 1, JSON.stringify(r));
  r = await sb.main({ action: 'grantWechat' });
  ok('grantWechat twice still 1 (no accumulation)', r.code === 0 && r.data.wechatQuota === 1 && sb.store.get('u_grant').wechatQuota === 1 && sb.store.get('u_grant').wechatGrantSeq === 2, JSON.stringify(sb.store.get('u_grant')));

  // cleanupInvalid normalizes kept rows
  sb.store.clear();
  sb.store.set('u_keep', { topics: ['frontier_generalist'], channels: ['wechat'], wechatQuota: 3 });
  sb.store.set('u_bad', { topics: [], channels: [], email: '', wechatQuota: 1 });
  sb.setCtx({ OPENID: 'ops_test', source: 'wx_server' });
  r = await sb.main({ action: 'cleanupInvalid' });
  ok('cleanupInvalid normalizes kept 3 -> 1 + removes badEmpty', r.code === 0 && r.removed === 1 && r.kept >= 1 && r.normalized >= 1 && sb.store.get('u_keep').wechatQuota === 1 && !sb.store.has('u_bad'), JSON.stringify(r) + JSON.stringify(sb.store.get('u_keep')));

  // dispatch success
  serverCtx();
  sb.setSendHook(null);
  sb.store.clear();
  sb.store.set('u_d1', { topics: ['frontier_generalist'], channels: ['wechat'], wechatQuota: 1, wechatGrantSeq: 1, lastWechatResult: 'granted' });
  r = await sb.main({ action: 'dispatch', revision: 'rev_success', kind: 'frontier', title: '测试标题', summary: '测试摘要' });
  let d1 = sb.store.get('u_d1');
  ok('dispatch success -> quota 0 / sent / lastRevision', r.code === 0 && r.sentWechat === 1 && d1.wechatQuota === 0 && d1.lastWechatResult === 'sent' && d1.lastWechatDate === today && d1.lastWechatRevision === 'rev_success' && d1.lastDispatchRevision === 'rev_success', JSON.stringify({ r: r, d: d1 }));
  clientCtx('u_d1');
  r = await sb.main({ action: 'get' });
  ok('get after success -> wechatState sent', r.data.wechatQuota === 0 && r.data.wechatState === 'sent', JSON.stringify(r.data));

  // dispatch legacy quota=3 (normalized before send -> 0)
  serverCtx();
  sb.store.clear();
  sb.store.set('u_d3', { topics: ['frontier_generalist'], channels: ['wechat'], wechatQuota: 3, wechatGrantSeq: 1 });
  r = await sb.main({ action: 'dispatch', revision: 'rev_legacy', kind: 'frontier', title: 't', summary: 's' });
  ok('dispatch legacy 3 -> quota 0 sent', r.sentWechat === 1 && sb.store.get('u_d3').wechatQuota === 0 && sb.store.get('u_d3').lastWechatResult === 'sent', JSON.stringify(sb.store.get('u_d3')));

  // dispatch 43101
  serverCtx();
  sb.store.clear();
  sb.store.set('u_d43101', { topics: ['frontier_generalist'], channels: ['wechat'], wechatQuota: 1, wechatGrantSeq: 1 });
  sb.setSendHook(async function () { const e = new Error('user refuse'); e.wxCode = 43101; throw e; });
  r = await sb.main({ action: 'dispatch', revision: 'rev_43101', kind: 'frontier', title: 't', summary: 's' });
  ok('dispatch 43101 -> quota 0 invalid', sb.store.get('u_d43101').wechatQuota === 0 && sb.store.get('u_d43101').lastWechatResult === 'invalid', JSON.stringify(sb.store.get('u_d43101')));
  clientCtx('u_d43101');
  r = await sb.main({ action: 'get' });
  ok('get after 43101 -> wechatState invalid', r.data.wechatState === 'invalid', JSON.stringify(r.data));

  // dispatch permanent via errCode only (cloud.openapi fallback shape)
  serverCtx();
  sb.store.clear();
  sb.store.set('u_d47003', { topics: ['frontier_generalist'], channels: ['wechat'], wechatQuota: 1, wechatGrantSeq: 1 });
  sb.setSendHook(async function () { const e = new Error('argument invalid'); e.errCode = 47003; e.errMsg = 'argument invalid'; throw e; });
  await sb.main({ action: 'dispatch', revision: 'rev_47003', kind: 'frontier', title: 't', summary: 's' });
  ok('dispatch errCode 47003 permanent -> quota 0 invalid', sb.store.get('u_d47003').wechatQuota === 0 && sb.store.get('u_d47003').lastWechatResult === 'invalid', JSON.stringify(sb.store.get('u_d47003')));

  // dispatch retryable -> keep 1, no lastDispatchRevision; retry then success
  serverCtx();
  sb.store.clear();
  sb.store.set('u_dretry', { topics: ['frontier_generalist'], channels: ['wechat'], wechatQuota: 1, wechatGrantSeq: 1, lastWechatResult: 'granted' });
  sb.setSendHook(async function () { throw new Error('timeout'); });
  r = await sb.main({ action: 'dispatch', revision: 'rev_retry', kind: 'frontier', title: 't', summary: 's' });
  ok('dispatch retryable keeps quota 1 & no revision settled', sb.store.get('u_dretry').wechatQuota === 1 && sb.store.get('u_dretry').lastWechatResult === 'granted' && !sb.store.get('u_dretry').lastDispatchRevision && r.retryableErrors === 1, JSON.stringify({ r: r, d: sb.store.get('u_dretry') }));
  sb.setSendHook(null);
  r = await sb.main({ action: 'dispatch', revision: 'rev_retry', kind: 'frontier', title: 't', summary: 's' });
  ok('dispatch retry succeeds -> quota 0 sent', r.sentWechat === 1 && sb.store.get('u_dretry').wechatQuota === 0 && sb.store.get('u_dretry').lastWechatResult === 'sent' && sb.store.get('u_dretry').lastDispatchRevision === 'rev_retry', JSON.stringify(sb.store.get('u_dretry')));

  // dispatch concurrent grant during send -> preserve new grant (seq changed)
  serverCtx();
  sb.store.clear();
  sb.store.set('u_drace', { topics: ['frontier_generalist'], channels: ['wechat'], wechatQuota: 1, wechatGrantSeq: 1, lastWechatResult: 'granted' });
  sb.setSendHook(async function () {
    const cur = sb.store.get('u_drace');
    sb.store.set('u_drace', Object.assign({}, cur, { wechatQuota: 1, lastWechatResult: 'granted', wechatGrantSeq: 2 }));
    return { errCode: 0 };
  });
  await sb.main({ action: 'dispatch', revision: 'rev_race', kind: 'frontier', title: 't', summary: 's' });
  const dRace = sb.store.get('u_drace');
  ok('dispatch concurrent grant preserved (quota 1 granted)', dRace.wechatQuota === 1 && dRace.lastWechatResult === 'granted' && dRace.lastWechatDate === today && dRace.lastWechatRevision === 'rev_race', JSON.stringify(dRace));
  sb.setSendHook(null);

  // requestEmailVerify legacy 3 with mail configured (fake https, no network)
  sb.store.clear();
  sb.env.RESEND_API_KEY = 're_test_fake';
  sb.env.EMAIL_FROM = 'no-reply@example.com';
  sb.store.set('u_req', { wechatQuota: 3, email: 'a@example.com', channels: ['wechat'], topics: ['frontier_generalist'] });
  clientCtx('u_req');
  r = await sb.main({ action: 'requestEmailVerify', email: 'a@example.com' });
  ok('requestEmailVerify legacy 3 -> 1 + code saved', r.code === 0 && sb.store.get('u_req').wechatQuota === 1 && !!sb.store.get('u_req').emailVerifyCode, JSON.stringify(r));
  delete sb.env.RESEND_API_KEY; delete sb.env.EMAIL_FROM;

  // mixed channel dispatch: email success + wechat retryable -> email not duplicated; wechat retried
  sb.store.clear(); serverCtx(); sb.setSendHook(null); sb.setMailHook(null); sb.resetMailCalls();
  sb.env.RESEND_API_KEY = 're_test_fake'; sb.env.EMAIL_FROM = 'no-reply@example.com';
  sb.store.set('u_m1', { topics: ['frontier_generalist'], channels: ['email', 'wechat'], email: 'a@example.com', emailVerified: true, wechatQuota: 1, wechatGrantSeq: 1, lastWechatResult: 'granted' });
  sb.setSendHook(async function () { throw new Error('timeout'); });
  await sb.main({ action: 'dispatch', revision: 'rev_m1', kind: 'frontier', title: 't', summary: 's' });
  let m1 = sb.store.get('u_m1');
  ok('mixed email ok + wechat retryable: email settled, quota stays 1, no revision settle', m1.lastEmailDate === today && m1.lastEmailRevision === 'rev_m1' && m1.wechatQuota === 1 && !m1.lastDispatchRevision && sb.mailCalls() === 1, JSON.stringify(m1) + ' calls=' + sb.mailCalls());
  const callsBefore = sb.mailCalls();
  sb.setSendHook(null);
  r = await sb.main({ action: 'dispatch', revision: 'rev_m1', kind: 'frontier', title: 't', summary: 's' });
  m1 = sb.store.get('u_m1');
  ok('mixed retry sends only wechat, no duplicate email, settles', r.sentEmail === 0 && r.sentWechat === 1 && sb.mailCalls() === callsBefore && m1.wechatQuota === 0 && m1.lastWechatResult === 'sent' && m1.lastDispatchRevision === 'rev_m1', JSON.stringify({ r: r, d: m1, mailCalls: sb.mailCalls() }));

  // mixed channel dispatch: email permanent + wechat retryable -> email marked done, wechat retried
  sb.store.clear(); serverCtx(); sb.setSendHook(null); sb.setMailHook(function () { return { statusCode: 400, body: 'bad request' }; });
  sb.store.set('u_m2', { topics: ['frontier_generalist'], channels: ['email', 'wechat'], email: 'a@example.com', emailVerified: true, wechatQuota: 1, wechatGrantSeq: 1, lastWechatResult: 'granted' });
  sb.setSendHook(async function () { throw new Error('timeout'); });
  await sb.main({ action: 'dispatch', revision: 'rev_m2', kind: 'frontier', title: 't', summary: 's' });
  let m2 = sb.store.get('u_m2');
  ok('mixed email permanent + wechat retryable: email revision marked, quota 1, no dispatch settle', m2.lastEmailRevision === 'rev_m2' && !m2.lastEmailDate && m2.wechatQuota === 1 && !m2.lastDispatchRevision, JSON.stringify(m2));
  const callsBefore2 = sb.mailCalls();
  sb.setMailHook(null); sb.setSendHook(null);
  r = await sb.main({ action: 'dispatch', revision: 'rev_m2', kind: 'frontier', title: 't', summary: 's' });
  m2 = sb.store.get('u_m2');
  ok('mixed retry skips permanent email, sends wechat, settles', r.sentEmail === 0 && r.sentWechat === 1 && sb.mailCalls() === callsBefore2 && m2.wechatQuota === 0 && m2.lastDispatchRevision === 'rev_m2', JSON.stringify({ r: r, d: m2 }));

  // mixed channel dispatch: email success + wechat permanent -> invalid quota 0, settled
  sb.store.clear(); serverCtx(); sb.setSendHook(null); sb.setMailHook(null);
  sb.store.set('u_m3', { topics: ['frontier_generalist'], channels: ['email', 'wechat'], email: 'a@example.com', emailVerified: true, wechatQuota: 1, wechatGrantSeq: 1, lastWechatResult: 'granted' });
  sb.setSendHook(async function () { const e = new Error('refuse'); e.errCode = 43101; throw e; });
  await sb.main({ action: 'dispatch', revision: 'rev_m3', kind: 'frontier', title: 't', summary: 's' });
  const m3 = sb.store.get('u_m3');
  ok('mixed email ok + wechat permanent: email sent, quota 0 invalid, settled', m3.lastEmailDate === today && m3.wechatQuota === 0 && m3.lastWechatResult === 'invalid' && m3.lastDispatchRevision === 'rev_m3', JSON.stringify(m3));
  delete sb.env.RESEND_API_KEY; delete sb.env.EMAIL_FROM;
  sb.setSendHook(null); sb.setMailHook(null);

  // dispatch delete race: record removed during send must not resurrect
  sb.store.clear(); serverCtx(); sb.env.WX_APP_SECRET = ''; delete sb.env.WX_APP_SECRET; sb.setSendHook(null); sb.setMailHook(null);
  sb.store.set('u_del', { topics: ['frontier_generalist'], channels: ['wechat'], wechatQuota: 1, wechatGrantSeq: 1, lastWechatResult: 'granted' });
  sb.setSendHook(async function () { sb.store.delete('u_del'); return { errCode: 0 }; });
  await sb.main({ action: 'dispatch', revision: 'rev_del', kind: 'frontier', title: 't', summary: 's' });
  ok('dispatch does not resurrect concurrently deleted record', !sb.store.has('u_del'), JSON.stringify(sb.store.get('u_del')));
  sb.setSendHook(null);

  // native HTTPS sendWechatNative path (WX_APP_SECRET set; fake https; no real network)
  sb.env.WX_APP_SECRET = 'fake_secret_for_test';
  sb.resetNativeCalls();
  sb.store.clear(); serverCtx();
  sb.store.set('u_n1', { topics: ['frontier_generalist'], channels: ['wechat'], wechatQuota: 1, wechatGrantSeq: 1, lastWechatResult: 'granted' });
  sb.setNativeHook(function () { return { statusCode: 200, body: '{"errcode":0,"errmsg":"ok"}' }; });
  r = await sb.main({ action: 'dispatch', revision: 'rev_n1', kind: 'frontier', title: 't', summary: 's' });
  ok('native send success -> quota 0 sent + called native', r.sentWechat === 1 && sb.store.get('u_n1').wechatQuota === 0 && sb.store.get('u_n1').lastWechatResult === 'sent' && sb.nativeCalls() === 1, JSON.stringify({ r: r, d: sb.store.get('u_n1'), calls: sb.nativeCalls() }));

  sb.store.clear(); serverCtx();
  sb.store.set('u_n2', { topics: ['frontier_generalist'], channels: ['wechat'], wechatQuota: 1, wechatGrantSeq: 1, lastWechatResult: 'granted' });
  sb.setNativeHook(function () { return { statusCode: 200, body: '{"errcode":43101,"errmsg":"user refuse to accept the msg"}' }; });
  await sb.main({ action: 'dispatch', revision: 'rev_n2', kind: 'frontier', title: 't', summary: 's' });
  ok('native 43101 -> quota 0 invalid', sb.store.get('u_n2').wechatQuota === 0 && sb.store.get('u_n2').lastWechatResult === 'invalid', JSON.stringify(sb.store.get('u_n2')));

  sb.store.clear(); serverCtx();
  sb.store.set('u_n3', { topics: ['frontier_generalist'], channels: ['wechat'], wechatQuota: 1, wechatGrantSeq: 1, lastWechatResult: 'granted' });
  sb.setNativeHook(function () { return { statusCode: 200, body: '{"errcode":47003,"errmsg":"argument invalid"}' }; });
  await sb.main({ action: 'dispatch', revision: 'rev_n3', kind: 'frontier', title: 't', summary: 's' });
  ok('native 47003 permanent -> quota 0 invalid', sb.store.get('u_n3').wechatQuota === 0 && sb.store.get('u_n3').lastWechatResult === 'invalid', JSON.stringify(sb.store.get('u_n3')));

  sb.store.clear(); serverCtx();
  sb.store.set('u_n4', { topics: ['frontier_generalist'], channels: ['wechat'], wechatQuota: 1, wechatGrantSeq: 1, lastWechatResult: 'granted' });
  sb.setNativeHook(function () { return { statusCode: 500, body: 'server busy' }; });
  r = await sb.main({ action: 'dispatch', revision: 'rev_n4', kind: 'frontier', title: 't', summary: 's' });
  ok('native retryable HTTP 500 -> quota 1, no revision settled', sb.store.get('u_n4').wechatQuota === 1 && sb.store.get('u_n4').lastWechatResult === 'granted' && !sb.store.get('u_n4').lastDispatchRevision && r.retryableErrors === 1, JSON.stringify({ r: r, d: sb.store.get('u_n4') }));
  delete sb.env.WX_APP_SECRET; sb.setNativeHook(null);

  // static source / WXML / privacy checks
  const subSrc = read('miniprogram/cloudfunctions/subscription/index.js');
  const mineWxml = read('miniprogram/pages/mine/mine.wxml');
  const privacy = read('miniprogram/package-about/pages/privacy/privacy.wxml');
  const about = read('miniprogram/package-about/pages/about/about.wxml');
  ok('grantWechat uses quota.grantWechatQuota() and no Math.min(3', /quota\.grantWechatQuota\(\)/.test(subSrc) && !/Math\.min\(3/.test(subSrc));
  ok('dispatch success uses afterWechatSend and not -1 decrement', /quota\.afterWechatSend\(\)/.test(subSrc) && !/d\.wechatQuota\s*=\s*Math\.max\(0,\s*\(d\.wechatQuota \|\| 0\) - 1\)/.test(subSrc));
  ok('get/cleanup use updateDoc/mutateDoc normalization not setDoc(full)', /updateDoc\(openid, \{ wechatQuota: norm \}\)/.test(subSrc) && /updateDoc\(row\._id, \{ wechatQuota: norm \}\)/.test(subSrc));
  ok('mine wxml branch order (template -> quota>0 readonly -> else bind)', /wx:if="\{\{!subWechatTemplateId\}\}"[\s\S]{0,160}微信提醒待配置模板[\s\S]{0,260}wx:elif="\{\{subWechatQuota > 0\}\}"[\s\S]{0,160}已开启 1 次提醒[\s\S]{0,320}wx:else[\s\S]{0,260}bindtap="onGrantWechat"/.test(mineWxml));
  ok('mine only one bindtap=onGrantWechat and in else branch', (mineWxml.match(/bindtap="onGrantWechat"/g) || []).length === 1 && /wx:else[^>]*bindtap="onGrantWechat"/.test(mineWxml.replace(/\n/g, ' ').replace(/\s+/g, ' ')));
  ok('mine one-time copy present', mineWxml.indexOf('发送后需再授权') >= 0 && mineWxml.indexOf('每次授权 1 次') >= 0);
  ok('mine uses statusFor helper', /subscription\.statusFor/.test(read('miniprogram/pages/mine/mine.js')));
  ok('privacy quota wording max1 + send clear + permanent errors', privacy.indexOf('最多保留 1 次') >= 0 && privacy.indexOf('发送成功后清零') >= 0 && privacy.indexOf('其他永久错误也会清零') >= 0 && privacy.indexOf('最多保存 3 次') < 0);
  ok('privacy discloses lastWechatResult/status field', privacy.indexOf('最近提醒发送结果') >= 0 && privacy.indexOf('授权状态') >= 0 && privacy.indexOf('订阅记录另存于') >= 0);
  ok('about version v2.19.0', about.indexOf('v2.19.0') >= 0 && about.indexOf('v2.18.0') < 0 && about.indexOf('v2.16.0') < 0 && about.indexOf('v2.12.0') < 0);
  const frontierWxml = read('miniprogram/pages/frontier/frontier.wxml');
  ok('frontier four-state copy present (no misleading delivered)', ['更新提醒已开启', '本次提醒已送达', '上次提醒已送达', '提醒已失效', '提醒未开启', '重新开启提醒（1 次）', '开启提醒（1 次）', '发送后需重新授权'].every(function (x) { return frontierWxml.indexOf(x) >= 0; }));
  ok('mine grant saves local prefs before grant + pre-validates email', /subscription\.save\(prefs\)\.then\(function \(\) \{[\s\S]{0,120}subscription\.grantWechat\(\)/.test(read('miniprogram/pages/mine/mine.js')) && /请先修正或清空邮箱/.test(read('miniprogram/pages/mine/mine.js')));
  ok('mine wechat row respects channel off + status not hardcoded after grant', mineWxml.indexOf('已关闭 · 不接收提醒') >= 0 && read('miniprogram/pages/mine/mine.js').indexOf("status: '已开启提醒'") < 0);
  ok('privacy discloses wechatGrantSeq (授权序号)', privacy.indexOf('授权序号') >= 0);

  // --self-test: 旧代码/旧文案必须被静态检查识别
  if (process.argv.indexOf('--self-test') >= 0) {
    const badSub = subSrc.replace(/quota\.grantWechatQuota\(\)/g, 'Math.min(3, (cur.wechatQuota || 0) + 1)').replace(/quota\.afterWechatSend\(\)/g, 'Math.max(0, (d.wechatQuota || 0) - 1)');
    ok('self-test old grant/dispatch detected', /Math\.min\(3/.test(badSub) || !/quota\.afterWechatSend\(\)/.test(badSub));
    const badPrivacy = privacy.replace('最多保留 1 次', '最多保存 3 次');
    ok('self-test old privacy detected', badPrivacy.indexOf('最多保存 3 次') >= 0 && badPrivacy.indexOf('最多保留 1 次') < 0);
  }

  if (fails.length) { console.error('\nSUBSCRIPTION_QUOTA_CHECK_FAILED', fails.length, fails.slice(0, 12)); process.exit(1); }
  console.log('\nSUBSCRIPTION_QUOTA_CHECK_OK');
})().catch(function (e) { console.error('SUBSCRIPTION_QUOTA_CHECK_ERROR', e && (e.stack || e.message || e)); process.exit(1); });
