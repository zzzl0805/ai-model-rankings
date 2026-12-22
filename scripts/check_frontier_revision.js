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
if (fail) { console.error('\nFRONTIER_REVISION_CHECK_FAILED ' + fail); process.exit(1); }
console.log('\nFRONTIER_REVISION_CHECK_OK');
