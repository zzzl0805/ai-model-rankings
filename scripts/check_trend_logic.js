#!/usr/bin/env node
'use strict';
const path = require('path');
const fs = require('fs');
const L = require(path.join(__dirname, '..', 'miniprogram', 'cloudfunctions', 'trendScan', 'logic.js'));
let fail = 0;
function ok(name, cond, detail) {
  if (!cond) { fail++; console.log('FAIL', name, detail || ''); } else { console.log('ok', name); }
}
const vec = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'pipeline', 'fixtures', 'v2.4.0', 'normalize_vectors.json'), 'utf8')).vectors;
vec.forEach(([raw, expect]) => ok('canonical ' + raw, L.canonicalKey(raw) === expect, L.canonicalKey(raw) + ' != ' + expect));

// 跨日 tag（北京时间 2026-12-20 00:30 = UTC 2026-12-19 16:30）
const now = Math.floor(Date.parse('2026-12-20T00:30:00+08:00') / 1000);
const tags = L.tagCandidates(now);
ok('tag current', tags[0] === 'sig-20261220-00', tags[0]);
ok('tag cross midnight', tags[1] === 'sig-20261219-23', tags[1]);
ok('tag prev2', tags[2] === 'sig-20261219-22', tags[2]);
ok('bjDate', L.bjDate(now) === '2026-12-20');
ok('bjHour', L.bjHour(now) === 0);

// URL allowlist
[
  ['https://github.com/x/y', true], ['https://huggingface.co/openai/x', true],
  ['https://news.ycombinator.com/item?id=1', true], ['https://news.google.com/rss/search?q=x', true], ['https://openrouter.ai/models', true],
  ['https://cdn.jsdelivr.net/gh/a/b@data/rankings.json', true],
  ['http://github.com/x/y', false], ['https://github.com.evil.com/x', false],
  ['https://huggingface.co@evil.com/x', false], ['https://sub.github.com/x', false],
  ['https://github.com:8443/x', false], ['javascript:alert(1)', false], ['https://evil.com/x', false],
  ['https://github.com/x\r\nX: y', false],
].forEach(([u, e]) => ok('url ' + u, L.isAllowedUrl(u) === e, String(L.isAllowedUrl(u))));

// candidate validation
const good = {
  query: 'GPT-6.3 Astra (Max)', canonicalKey: 'gpt63astra', score: 88, scoreNum: 8800, status: 'new',
  signals: [{ source: 'hf', metric: 'trendingScore_delta', value: 250, subScore: 80, at: '2026-12-20T10:00:00+08:00', url: 'https://huggingface.co/openai/gpt-6.3-astra' }],
  evidence: ['hf: trendingScore_delta=250 (subScore 80) https://huggingface.co/openai/gpt-6.3-astra'], suggestedAction: 'create_page',
};
ok('valid candidate', L.validateCandidate(good).ok === true);
ok('bad canonical rejected', L.validateCandidate(Object.assign({}, good, { canonicalKey: 'wrong' })).ok === false);
ok('evil url rejected', L.validateCandidate(Object.assign({}, good, { signals: [Object.assign({}, good.signals[0], { url: 'https://github.com.evil.com/x' })] })).ok === false);
ok('no evidence rejected', L.validateCandidate(Object.assign({}, good, { evidence: [] })).ok === false);
ok('bad score rejected', L.validateCandidate(Object.assign({}, good, { scoreNum: 10001 })).ok === false);
ok('observing validate', L.validateObserving({ query: 'vendor/model-x', url: 'https://openrouter.ai/' }).canonicalKey === 'vendormodelx');
ok('observing hf', L.validateObserving({ query: 'org/model-y', source: 'hf', url: 'https://huggingface.co/org/model-y' }).source === 'hf');
ok('news candidate valid', L.validateCandidate(Object.assign({}, good, { signals: [Object.assign({}, good.signals[0], { source: 'news', url: 'https://news.google.com/rss/search?q=x' })] })).ok === true);

// emails / escaping
const em = L.buildEmail('high', [Object.assign({}, good, { query: '<script>alert(1)</script>' })], { date: '2026-12-20' });
ok('email escapes html', em.html.indexOf('<script>alert(1)</script>') < 0 && em.html.indexOf('&lt;script&gt;') >= 0);
ok('subject no crlf', em.subject.indexOf('\n') < 0 && em.subject.indexOf('\r') < 0);
ok('valid email', L.validSingleEmail('admin@pulsestudio.cn') === 'admin@pulsestudio.cn');
ok('multi email rejected', L.validSingleEmail('a@b.com,c@d.com') === '');
ok('crlf email rejected', L.validSingleEmail('a@b.com\r\nX: y') === '');

// high eligibility cooldown rolling 3600s
const nowMs = 1797732000000;
ok('high eligible', L.isHighEligible(good, nowMs, { lastHighAt: 0 }));
ok('high cooldown 3599s', !L.isHighEligible(good, nowMs, { lastHighAt: nowMs - 3599000 }));
ok('high after 3600s', L.isHighEligible(good, nowMs, { lastHighAt: nowMs - 3600000 }));
ok('high already alerted', !L.isHighEligible(Object.assign({}, good, { highAlerted: true }), nowMs, {}));
ok('high digest sent today', !L.isHighEligible(Object.assign({}, good, { digestDate: '2026-12-20' }), nowMs, { today: '2026-12-20' }));

// digest eligibility window
const t10 = Math.floor(Date.parse('2026-12-20T10:00:00+08:00') / 1000);
const t08 = Math.floor(Date.parse('2026-12-20T08:30:00+08:00') / 1000);
ok('digest after 9', L.isDigestEligible(good, t10, { today: '2026-12-20' }));
ok('digest before 9', !L.isDigestEligible(good, t08, { today: '2026-12-20' }));
ok('digest skips high alerted', !L.isDigestEligible(Object.assign({}, good, { highAlerted: true }), t10, { today: '2026-12-20' }));
ok('digest skips sent today', !L.isDigestEligible(Object.assign({}, good, { digestDate: '2026-12-20' }), t10, { today: '2026-12-20' }));


// auto landing override
const ov = L.buildLandingOverride(Object.assign({}, good, { query: 'GPT-6.3 Astra', canonicalKey: 'gpt63astra', scoreNum: 8000 }));
ok('override title OpenAI', ov && ov.title === 'OpenAI-6.3 Astra 排名与价格', JSON.stringify(ov));
ok('override slug', ov && ov.slug === 'gpt-6-3-astra', ov && ov.slug);
ok('override bad canonical skipped', L.buildLandingOverride(Object.assign({}, good, { canonicalKey: 'wrong' })) === null);

if (fail) { console.log('FAILED', fail); process.exit(1); }
console.log('ALL OK');
