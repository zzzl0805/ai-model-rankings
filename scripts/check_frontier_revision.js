#!/usr/bin/env node
'use strict';
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const cloud = require(path.join(ROOT, 'miniprogram/cloudfunctions/syncRankings/decision.js'));
const client = require(path.join(ROOT, 'miniprogram/utils/frontier-source.js'));
let fail = 0;
function ok(name, cond, d) { if (cond) console.log('ok', name); else { fail++; console.error('FAIL', name, d || ''); } }
const p = (seq, date, hash) => '2.0.1e:' + date + '.' + seq + ':' + (hash || 'abcdef123456');
ok('cloud .10 > .9', cloud.compareFrontierRevision(p(10, '2026-12-22'), p(9, '2026-12-22')) > 0);
ok('cloud .2 < .10', cloud.compareFrontierRevision(p(2, '2026-12-22'), p(10, '2026-12-22')) < 0);
ok('cloud newer date', cloud.compareFrontierRevision(p(1, '2026-12-23'), p(99, '2026-12-22')) > 0);
ok('cloud equal', cloud.compareFrontierRevision(p(3, '2026-12-22'), p(3, '2026-12-22')) === 0);
ok('cloud downgrade true', cloud.isFrontierDowngrade(p(9, '2026-12-22'), p(10, '2026-12-22')) === true);
ok('cloud downgrade false', cloud.isFrontierDowngrade(p(10, '2026-12-22'), p(9, '2026-12-22')) === false);
ok('client comparator exported', typeof client.compareFrontierRevision === 'function');
ok('client .10 > .9', client.compareFrontierRevision(p(10, '2026-12-22'), p(9, '2026-12-22')) > 0);
ok('client .2 < .10', client.compareFrontierRevision(p(2, '2026-12-22'), p(10, '2026-12-22')) < 0);
ok('client newer date wins', client.compareFrontierRevision(p(1, '2026-12-23'), p(99, '2026-12-22')) > 0);
/* v2.9.1: frontier content date (content version date, never rankings data date / event publishedAt) */
const fs = require('fs');
ok('getContentDate exported', typeof client.getContentDate === 'function');
const cd = (x) => client.getContentDate(x);
ok('contentDate revision primary over contentReviewedAt', cd({ frontierRevision: '2.0.1e:2027-01-02.1:abcdef', contentReviewedAt: '2027-01-01', updated: '2026-12-31' }) === '2027-01-02');
ok('contentDate contentReviewedAt fallback', cd({ frontierRevision: 'bad', contentReviewedAt: '2026-12-22', updated: '2026-12-21' }) === '2026-12-22');
ok('contentDate updated fallback', cd({ updated: '2026-12-20' }) === '2026-12-20');
ok('contentDate ignores autoUpdatedAt/events', cd({ autoUpdatedAt: '2026-12-26', events: [{ publishedAt: '2026-12-21' }] }) === '');
ok('contentDate rejects invalid formats', cd({ contentReviewedAt: '2026-12-2' }) === '' && cd({ contentReviewedAt: '2026/12/22' }) === '' && cd({ contentReviewedAt: '2026-02-31' }) === '');
ok('contentDate empty/null safe', cd(null) === '' && cd({}) === '' && cd({ frontierRevision: '2.0.1e:bad.1:x' }) === '');

const seed = JSON.parse(fs.readFileSync(path.join(ROOT, 'miniprogram/data/frontier.js'), 'utf8').replace(/^module\.exports = /, '').replace(/;\s*$/, ''));
const approved = JSON.parse(fs.readFileSync(path.join(ROOT, 'pipeline/frontier.approved.json'), 'utf8'));
const seedDate = client.getContentDate(seed);
const apprDate = client.getContentDate(approved);
ok('seed/approved contentDate equal & valid', !!seedDate && seedDate === apprDate && /^\d{4}-\d{2}-\d{2}$/.test(seedDate), seedDate + '/' + apprDate);
ok('seed contentDate equals version date from frontierRevision', seedDate === String(seed.frontierRevision || '').match(/:(\d{4}-\d{2}-\d{2})\./)[1]);

let pageDef = null;
global.Page = function (o) { pageDef = o; };
delete require.cache[require.resolve(path.join(ROOT, 'miniprogram/pages/frontier/frontier.js'))];
require(path.join(ROOT, 'miniprogram/pages/frontier/frontier.js'));
ok('frontier page registered', !!(pageDef && typeof pageDef.load === 'function'));
function loadPageWith(cloudFrontier, lastUpdated) {
  global.getApp = function () { return { globalData: { cloudRankings: { lastUpdated: lastUpdated || '', frontier: cloudFrontier || null } } }; };
  const ctx = Object.create(pageDef);
  ctx.data = JSON.parse(JSON.stringify(pageDef.data));
  ctx.setData = function (p) { Object.assign(this.data, p); };
  pageDef.load.call(ctx);
  return ctx.data;
}
const d1 = loadPageWith(null, '2026-12-26');
ok('frontier load uses content date not rankings lastUpdated', d1.updated === '内容 ' + seedDate.slice(5) && d1.contentUpdated === seedDate && d1.updated.indexOf('2026-12-26') < 0, d1.updated + '/' + d1.contentUpdated);
const cloudNew = JSON.parse(JSON.stringify(seed));
cloudNew.frontierRevision = '2.0.1e:2027-01-02.1:' + cloudNew.contentHash;
cloudNew.contentReviewedAt = '2027-01-01';
const d2 = loadPageWith(cloudNew, '2026-12-26');
ok('frontier load follows newer cloud frontier (revision date)', d2.updated === '内容 01-02' && d2.contentUpdated === '2027-01-02', d2.updated + '/' + d2.contentUpdated);
const cloudNoDate = JSON.parse(JSON.stringify(seed));
delete cloudNoDate.frontierRevision; delete cloudNoDate.contentReviewedAt; delete cloudNoDate.updated; delete cloudNoDate.autoUpdatedAt;
const d3 = loadPageWith(cloudNoDate, '2026-12-26');
ok('frontier load hides date when none (no data-date fallback)', d3.updated === '' && d3.contentUpdated === '', JSON.stringify({ u: d3.updated, c: d3.contentUpdated }));
const wxml = fs.readFileSync(path.join(ROOT, 'miniprogram/pages/frontier/frontier.wxml'), 'utf8');
ok('frontier wxml hides date pill when no content date', wxml.indexOf('wx:if="{{updated}}"') >= 0 && wxml.indexOf("'内容 ' +") < 0);
const fjs = fs.readFileSync(path.join(ROOT, 'miniprogram/pages/frontier/frontier.js'), 'utf8');
ok('frontier js uses getContentDate slice(5) and no getDataDate', fjs.indexOf('getContentDate') >= 0 && fjs.indexOf("contentDate.slice(5)") >= 0 && fjs.indexOf('source.getDataDate()') < 0);

if (fail) { console.error('\nFRONTIER_REVISION_CHECK_FAILED ' + fail); process.exit(1); }
console.log('\nFRONTIER_REVISION_CHECK_OK');
