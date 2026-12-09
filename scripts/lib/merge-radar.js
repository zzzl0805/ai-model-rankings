'use strict';
/**
 * v1.18 日报合并 helper（CI 与测试共用）
 *
 * 规则：
 * - 停用（opts.disabled / RADAR_DISABLED=1 / pipeline/radar.disabled）：不挂 radar。
 * - 无 run 或 run.ok !== true：radar 有 items 则强制 stale=true；空 items 不挂。
 * - radar.contentHash 与已发布分包快照不一致：不挂 radar（内容漂移）。
 * - radar 始终放在对象末尾，lastUpdated 保持在文件前 80 字节。
 */

const fs = require('fs');
const path = require('path');

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    return fallback;
  }
}

function readRankings(file) {
  if (/\.js$/.test(file)) {
    const abs = path.resolve(file);
    delete require.cache[require.resolve(abs)];
    return require(abs);
  }
  return readJson(file, null);
}

function snapshotHash(file) {
  try {
    const abs = path.resolve(file);
    delete require.cache[require.resolve(abs)];
    const snap = require(abs);
    return snap && snap.contentHash ? String(snap.contentHash) : '';
  } catch (e) {
    return '';
  }
}

function mergeRankings(d, radar, run, opts) {
  opts = opts || {};
  if (opts.disabled) return d;
  if (!radar || !Array.isArray(radar.items) || radar.items.length === 0) return d;

  var r = Object.assign({}, radar);
  if (!run || run.ok !== true) r.stale = true;

  if (opts.snapshotHash) {
    var incoming = r.contentHash ? String(r.contentHash) : '';
    if (incoming !== opts.snapshotHash) {
      // 内容与已发布版本不一致：不发布云端 radar，客户端继续用本地快照。
      return d;
    }
  }

  return Object.assign({}, d, { radar: r });
}

function mergeFiles(rankingsPath, radarPath, runPath, outPath, opts) {
  opts = opts || {};
  var disabled = opts.disabled;
  if (!disabled && process.env.RADAR_DISABLED === '1') disabled = true;
  if (!disabled && fs.existsSync(path.resolve('pipeline/radar.disabled'))) disabled = true;

  var d = readRankings(rankingsPath);
  if (!d) throw new Error('rankings 文件不可读: ' + rankingsPath);
  var radar = radarPath ? readJson(radarPath, null) : null;
  var run = runPath ? readJson(runPath, null) : null;
  var sh = opts.snapshotHash || (opts.snapshotPath ? snapshotHash(opts.snapshotPath) : '');

  var out = mergeRankings(d, radar, run, { disabled: disabled, snapshotHash: sh });
  var text = JSON.stringify(out);
  if (text.slice(0, 80).indexOf('lastUpdated') < 0) {
    throw new Error('lastUpdated 不在文件前 80 字节');
  }
  fs.writeFileSync(outPath, text);
  return out;
}

module.exports = { mergeRankings: mergeRankings, mergeFiles: mergeFiles, snapshotHash: snapshotHash };

if (require.main === module) {
  var args = process.argv.slice(2);
  if (args.length < 4) {
    console.error('usage: node merge-radar.js <rankings.json> <radar.json> <run.json> <out.json> [snapshot.js]');
    process.exit(2);
  }
  var out = mergeFiles(args[0], args[1], args[2], args[3], {
    snapshotPath: args[4] || '',
  });
  console.log('MERGED radar=' + (out.radar
    ? ('stale=' + out.radar.stale + ' items=' + (out.radar.items || []).length)
    : 'none'));
}
