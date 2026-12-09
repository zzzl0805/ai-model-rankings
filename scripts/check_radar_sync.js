#!/usr/bin/env node
/* v1.18 日报同步门禁（行为测试 + 静态契约）
 *
 * 覆盖：
 * - merge-radar：fresh / fail / no-run / empty / disabled / snapshot hash
 * - decision.shouldUpload：单调、旧 revision、无 radar、模型数据优先
 * - 内容真值锚：seed / approved / snapshot 的 line-based contentHash
 * - CI / 云函数契约：--approved、--ci、--fallback、GITHUB_TOKEN、radarRevision、radarDisabled
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const MP = path.join(ROOT, 'miniprogram');
const SEED = path.join(ROOT, 'pipeline', 'radar_seed.json');
const APPROVED = path.join(ROOT, 'pipeline', 'radar.approved.json');
const SNAPSHOT = path.join(MP, 'package-radar', 'data', 'radar.js');
const WORKFLOW = path.join(ROOT, '.github', 'workflows', 'update-data.yml');
const SYNC = path.join(MP, 'cloudfunctions', 'syncRankings', 'index.js');
const GET = path.join(MP, 'cloudfunctions', 'getRankings', 'index.js');
const UPLOAD = path.join(MP, 'cloudfunctions', 'uploadRankings', 'index.js');
const FETCH = path.join(ROOT, 'pipeline', 'fetch_github_radar.py');

const { mergeRankings } = require(path.join(ROOT, 'scripts', 'lib', 'merge-radar.js'));
const { shouldUpload } = require(path.join(MP, 'cloudfunctions', 'syncRankings', 'decision.js'));

let failures = 0;
function ok(msg) { console.log('OK   ' + msg); }
function fail(msg) { failures++; console.error('FAIL ' + msg); }
function assert(cond, msg) { if (cond) ok(msg); else fail(msg); }

function read(file) { return fs.readFileSync(file, 'utf8'); }
function sha(s) { return crypto.createHash('sha256').update(s, 'utf8').digest('hex'); }

function itemHash(it) {
  return sha([it.repo, it.category, it.noteZh, it.introZh, it.reviewedAt].join('\t'));
}
function contentHash(seed) {
  const lines = ['radar-content-v1'];
  (seed.categories || []).slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .forEach(c => lines.push(['cat', c.id, c.name, c.desc || ''].join('\t')));
  (seed.items || []).slice().sort((a, b) => a.repo.toLowerCase() < b.repo.toLowerCase() ? -1 : 1)
    .forEach(it => lines.push(['item', it.repo, it.category, it.noteZh, it.introZh, it.reviewedAt].join('\t')));
  return sha(lines.join('\n'));
}

function main() {
  const d = { lastUpdated: '2026-12-09', data: { text: {} } };
  const radar = { contentHash: 'abc', updated: '2026-12-09', stale: false, items: [{ id: 1 }] };

  let out = mergeRankings(d, radar, { ok: true });
  assert(out.radar && out.radar.stale === false, 'fresh run -> radar, stale=false');
  assert(JSON.stringify(out).slice(0, 80).indexOf('lastUpdated') >= 0, 'lastUpdated 位于前 80 字节');
  assert(Object.keys(out)[Object.keys(out).length - 1] === 'radar', 'radar 位于末尾');

  out = mergeRankings(d, radar, null);
  assert(out.radar && out.radar.stale === true, 'no run -> stale=true');
  out = mergeRankings(d, radar, { ok: false });
  assert(out.radar && out.radar.stale === true, 'run.ok=false -> stale=true');
  out = mergeRankings(d, null, { ok: true });
  assert(!out.radar, 'no radar -> 不挂 radar');
  out = mergeRankings(d, { items: [] }, { ok: true });
  assert(!out.radar, 'empty radar -> 不挂 radar');
  out = mergeRankings(d, radar, { ok: true }, { disabled: true });
  assert(!out.radar, 'disabled -> 不挂 radar');
  out = mergeRankings(d, radar, { ok: true }, { snapshotHash: 'different' });
  assert(!out.radar, 'snapshot hash mismatch -> 不挂 radar');
  out = mergeRankings(d, radar, { ok: true }, { snapshotHash: 'abc' });
  assert(out.radar, 'snapshot hash match -> 挂 radar');

  assert(shouldUpload({ lastUpdated: '2026-12-09', radarRevision: '2026-12-09T10', hasRadar: true },
    { lastUpdated: '2026-12-09', radarRevision: '2026-12-09T09', hasRadar: true }) === false, '旧 revision 不上传');
  assert(shouldUpload({ lastUpdated: '2026-12-09', radarRevision: '2026-12-09T10', hasRadar: true },
    { lastUpdated: '2026-12-09', radarRevision: '2026-12-09T11', hasRadar: true }) === true, '新 revision 上传');
  assert(shouldUpload({ lastUpdated: '2026-12-09', hasRadar: false },
    { lastUpdated: '2026-12-09', radarRevision: 'x', hasRadar: true }) === true, 'current 无 radar -> 上传');
  assert(shouldUpload({ lastUpdated: '2026-12-09', hasRadar: true },
    { lastUpdated: '2026-12-09', hasRadar: false }) === false, '同日期无 radar -> 跳过');
  assert(shouldUpload({ lastUpdated: '2026-12-09', hasRadar: true },
    { lastUpdated: '2026-12-10', hasRadar: false }) === true, '模型数据更新优先 -> 上传');
  assert(shouldUpload({}, { lastUpdated: '2026-12-10', hasRadar: false }) === true, '空指针 -> 上传');

  const seed = JSON.parse(read(SEED));
  assert(seed.items.length === 60, 'seed items = 60');
  assert(seed.contentHash === contentHash(seed), 'seed contentHash = Node line-based 重算');
  let itemOk = true;
  seed.items.forEach(it => { if (it.contentHash !== itemHash(it)) itemOk = false; });
  assert(itemOk, 'seed 每条 item contentHash 正确');
  assert(seed.contentReviewedAt && seed.contentReviewedBy, 'seed 有内容复核记录');

  const approved = JSON.parse(read(APPROVED));
  assert(approved.contentHash === seed.contentHash, 'approved contentHash = seed');
  const seedBy = {};
  seed.items.forEach(x => { seedBy[x.repo.toLowerCase()] = x; });
  let contentOk = approved.items.length === seed.items.length;
  approved.items.forEach(ai => {
    const s = seedBy[ai.fullName.toLowerCase()];
    if (!s || s.category !== ai.category || s.noteZh !== ai.noteZh || s.introZh !== ai.introZh || s.reviewedAt !== ai.reviewedAt) contentOk = false;
  });
  assert(contentOk, 'approved 内容字段 = seed（repo/category/noteZh/introZh/reviewedAt）');

  delete require.cache[require.resolve(SNAPSHOT)];
  const snap = require(SNAPSHOT);
  assert(snap.contentHash === seed.contentHash, '分包快照 contentHash = seed');

  const wf = read(WORKFLOW);
  assert(wf.indexOf('--ci') >= 0, 'workflow 调用 --ci');
  assert(wf.indexOf('--approved') >= 0, 'workflow 使用 --approved 内容真值');
  assert(wf.indexOf('--fallback') >= 0, 'workflow 使用 --fallback');
  assert(wf.indexOf('merge-radar.js') >= 0, 'workflow 使用 merge-radar helper');
  assert(wf.indexOf('GITHUB_TOKEN') >= 0, 'workflow 注入 GITHUB_TOKEN');
  assert(wf.indexOf('radar.run.json') >= 0, 'workflow 读取 run marker');

  const sync = read(SYNC);
  assert(sync.indexOf('shouldUpload') >= 0, 'syncRankings 使用 shouldUpload');
  assert(sync.indexOf('radarRevision') >= 0, 'syncRankings 写 radarRevision');
  assert(sync.indexOf('radarDisabled') >= 0, 'syncRankings 支持 radarDisabled');
  const get = read(GET);
  assert(get.indexOf('radarUpdated') >= 0, 'getRankings 返回 radarUpdated');
  assert(get.indexOf('radarDisabled') >= 0, 'getRankings 返回 radarDisabled');
  const up = read(UPLOAD);
  assert(up.indexOf('radarRevision') >= 0, 'uploadRankings 接收 radarRevision');
  assert(up.indexOf('radarEnabled') >= 0, 'uploadRankings 接收 radarEnabled');

  const fetch = read(FETCH);
  assert(fetch.indexOf('--approved') >= 0, 'fetch 支持 --approved');
  assert(fetch.indexOf('--approve') >= 0, 'fetch 支持 --approve');
  assert(fetch.indexOf('RADAR_FETCH_FAIL') >= 0, 'fetch 支持故障注入');
  assert(fetch.indexOf('content_diffs') >= 0, 'fetch 校验 seed vs approved');

  if (failures) {
    console.error('\nRADAR_SYNC_FAILED ' + failures);
    process.exit(1);
  }
  console.log('\nRADAR_SYNC_OK');
}

main();
