// Node 16 compatibility for newer wx-server-sdk dependencies
try {
  if (typeof globalThis.WritableStream === 'undefined') {
    var __sw = require('stream/web');
    globalThis.WritableStream = __sw.WritableStream;
    globalThis.ReadableStream = __sw.ReadableStream;
    globalThis.TransformStream = __sw.TransformStream;
  }
} catch (e) {}
// 云函数 syncRankings：每日定时从 GitHub Pages 拉取最新排行数据，
// 上传到云存储 rankings/rankings.json，并更新数据库指针（_id='current'）。
//
// 依赖链路：GitHub Actions 每天抓取构建 → 发布到 GitHub Pages →
// 本函数（定时触发器）拉取 → 上传云存储 → 小程序端自动拉到最新数据。
// 与 admin 页「一键上传」最终写入的云存储文件和指针完全一致。
const cloud = require('wx-server-sdk');
const https = require('https');
const { shouldUpload, isFrontierDowngrade, validFrontierCandidates, validFrontierLeadSignals, reconcileLeadSignals } = require('./decision.js');
const { buildPushCopy, buildRankingCopy, buildRankingItems, buildRankingSignature } = require('./push-copy.js');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

// 数据地址：用 jsDelivr 镜像 GitHub 仓库里的 dist/rankings.json
// （腾讯云函数在境内，访问 GitHub Pages 会超时/被墙；jsDelivr 国内可达）
// 多个镜像 + 重试：实测同一地址有时 3 秒、有时会挂起，必须做容错
// 用「日期 tag」而不是分支：tag 是不可变 URL，
// 每天一个新 tag 就是新地址，永远不会命中 CDN 的旧缓存
// （分支 URL 会被 jsDelivr 缓存 12 小时，导致数据看起来没更新）
function buildDataUrls() {
  const urls = [];
  // 优先 data 分支：CI 每次发布会 purge @data；日期 tag 会被 force-update，CDN tag 可能缓存旧内容
  urls.push('https://cdn.jsdelivr.net/gh/zzzl0805/ai-model-rankings@data/rankings.json');
  urls.push('https://fastly.jsdelivr.net/gh/zzzl0805/ai-model-rankings@data/rankings.json');
  const now = Date.now();
  for (let i = 0; i < 3; i++) {
    // 工作流按北京时间日期打 tag；这里 +8 小时后用 UTC 字段取北京日期
    const d = new Date(now - i * 86400000 + 8 * 3600000);
    const tag = 'v' + d.getUTCFullYear() + '-' +
      String(d.getUTCMonth() + 1).padStart(2, '0') + '-' +
      String(d.getUTCDate()).padStart(2, '0');
    urls.push('https://cdn.jsdelivr.net/gh/zzzl0805/ai-model-rankings@' + tag + '/rankings.json');
    urls.push('https://fastly.jsdelivr.net/gh/zzzl0805/ai-model-rankings@' + tag + '/rankings.json');
  }
  // 兜底：分支地址（可能被 CDN 缓存，但总比拿不到强）
  urls.push('https://cdn.jsdelivr.net/gh/zzzl0805/ai-model-rankings@data/rankings.json');
  urls.push('https://gcore.jsdelivr.net/gh/zzzl0805/ai-model-rankings@data/rankings.json');
  return urls;
}
const DATA_URLS = buildDataUrls();
const DATA_URL = DATA_URLS[0];

// 轮流尝试各镜像，直到拿到【完整且可解析】的数据或超出时间预算
// 实测镜像会间歇性返回截断文件（HTTP 200 但只有一半），所以必须校验 JSON
async function downloadWithRetry(budgetMs, urls) {
  const list = (urls && urls.length) ? urls : DATA_URLS;
  const start = Date.now();
  let lastErr = null;
  let i = 0;
  while (Date.now() - start < budgetMs) {
    const url = list[i % list.length];
    try {
      const text = await withTimeout(fetchUrl(url), 12000, '下载');
      if (!text || text.length < 200000) throw new Error('内容过短: ' + (text ? text.length : 0) + ' 字节');
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch (e) {
        throw new Error('JSON 不完整: ' + text.length + ' 字节');
      }
      if (!parsed.data || Object.keys(parsed.data).length === 0) throw new Error('数据为空');
      return { text: text, parsed: parsed, url: url, attempts: i + 1 };
    } catch (e) {
      lastErr = e;
    }
    i++;
  }
  throw (lastErr || new Error('下载超时'));
}

// 兼容 Node16：无全局 fetch，用 https 拉取（支持一次 3xx 重定向）
function fetchUrl(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { 'User-Agent': 'ai-model-rankings-sync/1.0' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        fetchUrl(res.headers.location).then(resolve, reject);
        return;
      }
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        if (res.statusCode !== 200) {
          reject(new Error('HTTP ' + res.statusCode));
        } else {
          resolve(data);
        }
      });
    });
    req.on('error', reject);
    req.setTimeout(30000, () => req.destroy(new Error('请求超时')));
  });
}

async function downloadCloudFile(fileID) {
  const res = await withTimeout(cloud.downloadFile({ fileID: fileID }), 30000, '下载云端文件');
  const buf = res && res.fileContent;
  if (!buf) throw new Error('云端文件为空');
  return JSON.parse(buf.toString('utf-8'));
}

async function updatePointer(fileID, lastUpdated, radarRevision, radarUpdated, radarDisabled, frontierRevision, frontierContentHash, frontierCandidatesRevision, frontierLeadSignalsRevision, pendingDispatchRevision, pendingRankingRevision, pendingDispatchCursor, pendingRankingCursor, rankingSignature) {
  const meta = {
    fileID: fileID,
    lastUpdated: lastUpdated || '',
    radarRevision: radarRevision || '',
    radarUpdated: radarUpdated || '',
    radarDisabled: radarDisabled === true,
    frontierRevision: frontierRevision || '',
    frontierContentHash: frontierContentHash || '',
    frontierCandidatesRevision: frontierCandidatesRevision || '',
    frontierLeadSignalsRevision: frontierLeadSignalsRevision || '',
    pendingDispatchRevision: pendingDispatchRevision || '',
    pendingRankingRevision: pendingRankingRevision || '',
    pendingDispatchCursor: Number(pendingDispatchCursor) || 0,
    pendingRankingCursor: Number(pendingRankingCursor) || 0,
    rankingSignature: rankingSignature || '',
    updateTime: new Date(),
    lastCheckedAt: new Date(),
  };
  try {
    await db.collection('rankings').doc('current').set({ data: meta });
  } catch (err) {
    if (err.errCode === -502003 || (err.message && err.message.indexOf('not exist') >= 0)) {
      await db.createCollection('rankings');
      await db.collection('rankings').doc('current').set({ data: meta });
    } else {
      throw err;
    }
  }
}

// 给 Promise 加硬超时，避免网络挂起时把整个函数拖到超时
function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error((label || '操作') + '超时 ' + ms + 'ms')), ms)),
  ]);
}

exports.main = async (event, context) => {
  // 诊断模式：分步计时，定位卡在哪一步
  if (event && event.diag) {
    // 支持自测任意 URL 的可达性：{diag:'url', url:'https://...'}
    if (event.diag === 'url' && event.url) {
      const t0u = Date.now();
      try {
        const t = await withTimeout(fetchUrl(event.url), 15000, '请求');
        return { diag: 'url', ok: true, ms: Date.now() - t0u, bytes: t.length, head: t.slice(0, 400), url: event.url };
      } catch (e) {
        return { diag: 'url', ok: false, ms: Date.now() - t0u, err: (e && e.message) || String(e), url: event.url };
      }
    }
    const t = {};
    let t0 = Date.now();
    let text;
    try {
      const r = await downloadWithRetry(40000);
      text = r.text;
      t.download = Date.now() - t0;
      t.url = r.url;
      t.attempts = r.attempts;
    } catch (e) {
      return { diag: true, step: 'download', ok: false, ms: Date.now() - t0, err: (e && e.message) || String(e), url: DATA_URL };
    }
    if (event.diag === 'upload' || event.diag === 'all') {
      t0 = Date.now();
      try {
        const up = await withTimeout(cloud.uploadFile({
          cloudPath: 'rankings/diag-' + Date.now() + '.json',
          fileContent: Buffer.from(text, 'utf-8'),
        }), 30000, '上传云存储');
        t.upload = Date.now() - t0;
        t.fileID = up && up.fileID ? up.fileID.split('/').pop() : null;
      } catch (e) {
        return { diag: true, step: 'upload', ok: false, timings: t, ms: Date.now() - t0, err: (e && e.message) || String(e) };
      }
    }
    return { diag: true, ok: true, timings: t, bytes: text.length, url: DATA_URL };
  }

  try {
    // 1. 拉取最新数据（多镜像 + 重试；已内含 JSON 完整性校验）
    let downloadUrls = DATA_URLS;
    try {
      const apiText = await withTimeout(fetchUrl('https://api.github.com/repos/zzzl0805/ai-model-rankings/branches/data'), 5000, 'GitHub API');
      const sha = (JSON.parse(apiText).commit || {}).sha || '';
      if (/^[0-9a-f]{40}$/.test(sha)) {
        downloadUrls = [
          'https://gcore.jsdelivr.net/gh/zzzl0805/ai-model-rankings@' + sha + '/rankings.json',
          'https://cdn.jsdelivr.net/gh/zzzl0805/ai-model-rankings@' + sha + '/rankings.json',
          'https://fastly.jsdelivr.net/gh/zzzl0805/ai-model-rankings@' + sha + '/rankings.json',
        ].concat(DATA_URLS);
      }
    } catch (e) {}
    const downloaded = await downloadWithRetry(40000, downloadUrls);
    const parsed = downloaded.parsed;
    if (!downloaded.text || !parsed) return { code: -1, msg: '拉取为空' };
    let text = downloaded.text;
    const lastUpdated = parsed.lastUpdated || '';

    let cur = null;
    try {
      const curRes = await db.collection('rankings').doc('current').get();
      cur = curRes && curRes.data ? curRes.data : null;
    } catch (e) { /* 指针不存在 */ }

    // 停用开关：云端不再分发 radar；已下发客户端回退本地快照。
    if (cur && cur.radarDisabled === true) {
      delete parsed.radar;
      text = JSON.stringify(parsed);
    } else if (!parsed.radar && cur && cur.fileID) {
      // 本次载荷缺 radar（admin 上传/旧 CI）时，尽量把云端已有 radar 合并回来，
      // 避免一次模型数据更新把雷达清空。
      try {
        const old = await downloadCloudFile(cur.fileID);
        if (old && old.radar && Array.isArray(old.radar.items) && old.radar.items.length > 0) {
          parsed.radar = old.radar;
          text = JSON.stringify(parsed);
        }
      } catch (e2) {}
    }

    // frontier：只保留通过 v2 schema 校验的新版；旧 5+5 不保留。
    function validFrontier(f) {
      if (!f || String(f.schemaVersion || '').indexOf('2.0.1e') !== 0) return false;
      if (!Array.isArray(f.events) || f.events.length !== 5) return false;
      if (!Array.isArray(f.products) || f.products.length < 15) return false;
      if (!/^[0-9a-f]{64}$/.test(String(f.contentHash || ''))) return false;
      return true;
    }
    // frontier 缺失/非法或降级时：fail closed，必须成功恢复云端旧 frontier，否则中止，绝不写空/旧 revision
    const cloudHasFrontier = !!(cur && (cur.frontierRevision || cur.frontierContentHash));
    if ((!parsed.frontier || !validFrontier(parsed.frontier)) && cloudHasFrontier) {
      if (!cur.fileID) return { code: -1, msg: 'frontier 缺失且无云端旧文件可恢复' };
      let old = null;
      try { old = await downloadCloudFile(cur.fileID); } catch (e3) { return { code: -1, msg: '恢复云端旧 frontier 失败' }; }
      if (!old || !validFrontier(old.frontier)) return { code: -1, msg: '云端旧 frontier 校验失败' };
      parsed.frontier = old.frontier;
      text = JSON.stringify(parsed);
    } else if (parsed.frontier && !validFrontier(parsed.frontier)) {
      delete parsed.frontier;
      text = JSON.stringify(parsed);
    }
    if (cur && parsed.frontier && validFrontier(parsed.frontier)) {
      const incRev = String(parsed.frontier.frontierRevision || parsed.frontier.revision || '');
      if (isFrontierDowngrade(incRev, cur.frontierRevision)) {
        if (!cur.fileID) return { code: -1, msg: 'frontier 降级且无云端旧文件可恢复' };
        let old = null;
        try { old = await downloadCloudFile(cur.fileID); } catch (e4) { return { code: -1, msg: 'frontier 降级恢复失败' }; }
        if (!old || !validFrontier(old.frontier)) return { code: -1, msg: 'frontier 降级恢复校验失败' };
        parsed.frontier = old.frontier;
        text = JSON.stringify(parsed);
      }
    }

    // frontierCandidates（线索雷达）：严格校验；非法/缺失且云端已有候选时 fail-closed 恢复旧候选，绝不写空覆盖
    const cloudHasCandidates = !!(cur && cur.frontierCandidatesRevision);
    let candValid = validFrontierCandidates(parsed.frontierCandidates);
    let candRestored = false;
    let oldFile = null;
    let oldCandValid = false;
    let oldSignalsValid = false;
    let oldCand = null;
    if (!candValid && cloudHasCandidates) {
      if (!cur.fileID) return { code: -1, msg: 'frontierCandidates 缺失且无云端旧文件可恢复' };
      try { oldFile = await downloadCloudFile(cur.fileID); } catch (e5) { return { code: -1, msg: '恢复云端旧候选失败' }; }
      if (!oldFile || !validFrontierCandidates(oldFile.frontierCandidates)) return { code: -1, msg: '云端旧候选校验失败' };
      parsed.frontierCandidates = oldFile.frontierCandidates;
      candValid = true;
      candRestored = true;
      oldCand = oldFile.frontierCandidates;
      oldCandValid = true;
      oldSignalsValid = validFrontierLeadSignals(oldFile.frontierLeadSignals);
    } else if (!candValid && parsed.frontierCandidates !== undefined) {
      delete parsed.frontierCandidates;
      text = JSON.stringify(parsed);
    }
    const hasIncomingSig = parsed.frontierLeadSignals !== undefined;
    const incomingSigValid = hasIncomingSig && validFrontierLeadSignals(parsed.frontierLeadSignals);
    if (cur && cur.fileID && !oldFile && candValid && hasIncomingSig && !incomingSigValid) {
      try { oldFile = await downloadCloudFile(cur.fileID); } catch (e6) {}
      if (oldFile) {
        oldCand = oldFile.frontierCandidates;
        oldCandValid = validFrontierCandidates(oldCand);
        oldSignalsValid = validFrontierLeadSignals(oldFile.frontierLeadSignals);
      }
    }
    const sigMode = reconcileLeadSignals({ candRestored: candRestored, candValid: candValid, hasIncoming: hasIncomingSig, incomingValid: incomingSigValid, oldCandValid: oldCandValid, oldSignalsValid: oldSignalsValid });
    let sigChanged = false;
    if (sigMode === 'delete') {
      if (parsed.frontierLeadSignals !== undefined) { delete parsed.frontierLeadSignals; sigChanged = true; }
    } else if (sigMode === 'restore_old') {
      if (oldFile && validFrontierLeadSignals(oldFile.frontierLeadSignals)) { parsed.frontierLeadSignals = oldFile.frontierLeadSignals; sigChanged = true; }
      else if (parsed.frontierLeadSignals !== undefined) { delete parsed.frontierLeadSignals; sigChanged = true; }
    } else if (sigMode === 'restore_old_pair') {
      if (oldCandValid) parsed.frontierCandidates = oldCand;
      if (oldFile && validFrontierLeadSignals(oldFile.frontierLeadSignals)) parsed.frontierLeadSignals = oldFile.frontierLeadSignals;
      else delete parsed.frontierLeadSignals;
      sigChanged = true;
    }
    if (candRestored || sigChanged) text = JSON.stringify(parsed);
    const frontierCandidates = validFrontierCandidates(parsed.frontierCandidates) ? parsed.frontierCandidates : null;
    const frontierCandidatesRevision = frontierCandidates ? String(frontierCandidates.revision || '') : '';
    const frontierLeadSignals = validFrontierLeadSignals(parsed.frontierLeadSignals) ? parsed.frontierLeadSignals : null;
    const frontierLeadSignalsRevision = frontierLeadSignals ? String(frontierLeadSignals.revision || '') : '';

    const radar = parsed.radar && Array.isArray(parsed.radar.items) ? parsed.radar : null;
    const hasRadar = !!(radar && radar.items.length > 0);
    const radarRevision = hasRadar ? String(radar.revision || radar.updated || '') : '';
    const radarUpdated = hasRadar ? String(radar.updated || '') : '';
    const frontier = validFrontier(parsed.frontier) ? parsed.frontier : null;
    const hasFrontier = !!frontier;
    const frontierRevision = hasFrontier ? String(frontier.frontierRevision || frontier.revision || '') : '';
    const frontierContentHash = hasFrontier ? String(frontier.contentHash || '') : '';
    const curInfo = {
      lastUpdated: cur ? (cur.lastUpdated || '') : '',
      radarRevision: cur ? (cur.radarRevision || '') : '',
      hasRadar: !!(cur && (cur.radarRevision || cur.radarUpdated)),
      frontierRevision: cur ? (cur.frontierRevision || '') : '',
      hasFrontier: !!(cur && (cur.frontierRevision || cur.frontierContentHash)),
      candidateRevision: cur ? (cur.frontierCandidatesRevision || '') : '',
      leadSignalsRevision: cur ? (cur.frontierLeadSignalsRevision || '') : '',
    };
    const rankingSignature = buildRankingSignature(parsed);
    const frontierDebug = parsed.frontier ? { schema: parsed.frontier.schemaVersion, events: (parsed.frontier.events || []).length, products: (parsed.frontier.products || []).length, hash: String(parsed.frontier.contentHash || '').slice(0, 8) } : { present: false };
    const incInfo = {
      lastUpdated: lastUpdated, radarRevision: radarRevision, hasRadar: hasRadar,
      frontierRevision: frontierRevision, hasFrontier: hasFrontier,
      candidateRevision: frontierCandidatesRevision,
      leadSignalsRevision: frontierLeadSignalsRevision,
    };

    const buildItems = function (f) {
      return ((f && f.events) || []).slice(0, 5).map(function (e) {
        const lens = (e.audience && e.audience[0]) || 'generalist';
        const copy = (e.lensCopy && e.lensCopy[lens]) || {};
        return { title: copy.headline || e.title || '', subtitle: e.subtitle || e.summaryZh || '', date: e.publishedAt || '' };
      });
    };
    const doDispatch = async function (rev, f, dateText, kind, extraItems, cursor) {
      kind = kind || 'frontier';
      try {
        const copy = kind === 'ranking' ? buildRankingCopy(dateText || lastUpdated) : buildPushCopy(f, dateText || lastUpdated);
        const dr = await cloud.callFunction({
          name: 'subscription',
          data: {
            action: 'dispatch',
            kind: kind,
            revision: rev,
            title: copy.title,
            summary: copy.summary,
            date: copy.date,
            page: copy.page,
            cursor: Number(cursor) || 0,
            limit: 50,
            items: kind === 'ranking' ? (extraItems || []) : buildItems(f),
            frontierItems: kind === 'ranking' ? buildItems(f) : [],
          },
        });
        const dres = (dr && dr.result) || {};
        const retryable = Number(dres.retryableErrors || 0);
        const info = {
          ok: dres.code === 0 && retryable === 0,
          code: dres.code, sentEmail: dres.sentEmail, sentWechat: dres.sentWechat,
          skipped: dres.skipped, retryableErrors: retryable,
          permanentErrors: Number(dres.permanentErrors || 0), failedCount: Number(dres.failedCount || 0),
          errors: dres.errors, processed: Number(dres.processed || 0),
          hasMore: !!dres.hasMore, nextCursor: Number(dres.nextCursor || 0),
        };
        if (!info.ok) console.error('[syncRankings] dispatch result:', JSON.stringify(info).slice(0, 300));
        return info;
      } catch (e) {
        console.error('[syncRankings] dispatch failed:', String((e && e.message) || e).slice(0, 300));
        return { ok: false, retryableErrors: 1, error: String((e && e.message) || e).slice(0, 200) };
      }
    };
    const clearPending = async function (field) {
      field = field || 'pendingDispatchRevision';
      const data = {};
      data[field] = '';
      data[field === 'pendingRankingRevision' ? 'pendingRankingCursor' : 'pendingDispatchCursor'] = 0;
      try { await db.collection('rankings').doc('current').update({ data: data }); } catch (e5) {}
    };
    const setCursor = async function (field, value) {
      const data = {}; data[field] = Number(value) || 0;
      try { await db.collection('rankings').doc('current').update({ data: data }); } catch (e6) {}
    };

    if (cur && !shouldUpload(curInfo, incInfo)) {
      let retryInfo = null;
      if (cur.pendingDispatchRevision && frontier && frontierRevision && cur.pendingDispatchRevision === frontierRevision) {
        retryInfo = await doDispatch(frontierRevision, frontier, lastUpdated, 'frontier', null, cur.pendingDispatchCursor || 0);
        if (retryInfo.ok && !retryInfo.hasMore) await clearPending('pendingDispatchRevision');
        else if (retryInfo.ok && retryInfo.hasMore) await setCursor('pendingDispatchCursor', retryInfo.nextCursor);
      } else if (cur.pendingRankingRevision) {
        retryInfo = await doDispatch(cur.pendingRankingRevision, frontier, lastUpdated, 'ranking', buildRankingItems(parsed), cur.pendingRankingCursor || 0);
        if (retryInfo.ok && !retryInfo.hasMore) await clearPending('pendingRankingRevision');
        else if (retryInfo.ok && retryInfo.hasMore) await setCursor('pendingRankingCursor', retryInfo.nextCursor);
      }
      try {
        const patch = { lastCheckedAt: new Date() };
        if (rankingSignature && (!cur.rankingSignature || cur.rankingSignature !== rankingSignature)) patch.rankingSignature = rankingSignature;
        await db.collection('rankings').doc('current').update({ data: patch });
      } catch (e2) {}
      return { code: 0, msg: '已是最新，跳过上传', lastUpdated: lastUpdated,
               radarRevision: radarRevision, radarUpdated: radarUpdated,
               frontierRevision: frontierRevision, frontierContentHash: frontierContentHash,
               frontierCandidatesRevision: frontierCandidatesRevision,
               frontierLeadSignalsRevision: frontierLeadSignalsRevision,
               frontierDebug: frontierDebug, dispatch: retryInfo };
    }

    // 3. 上传云存储（服务端有管理员权限）
    //    用「日期 + 时间戳」的唯一路径，彻底绕开 CDN 对同名文件的缓存
    const cloudPath = 'rankings/rankings-' + (lastUpdated || 'latest') + '-' + Date.now() + '.json';
    const up = await cloud.uploadFile({
      cloudPath: cloudPath,
      fileContent: Buffer.from(text, 'utf-8'),
    });
    if (!up.fileID) return { code: -1, msg: '上传云存储失败' };

    // 4. 更新数据库指针（小程序端 getRankings 据此拉取）
    const frontierChanged = !!(frontierRevision && (!cur || cur.frontierRevision !== frontierRevision));
    const rankingChanged = !!(cur && cur.lastUpdated && lastUpdated && cur.lastUpdated !== lastUpdated && cur.rankingSignature && rankingSignature !== cur.rankingSignature);
    const pendingRev = frontierChanged ? frontierRevision : ((cur && cur.pendingDispatchRevision) || '');
    const pendingRanking = frontierChanged ? '' : (rankingChanged ? ('ranking:' + lastUpdated) : ((cur && cur.pendingRankingRevision) || ''));
    const pendingCursor = frontierChanged ? 0 : Number((cur && cur.pendingDispatchCursor) || 0);
    const pendingRankingCursor = frontierChanged ? 0 : (rankingChanged ? 0 : Number((cur && cur.pendingRankingCursor) || 0));
    await updatePointer(up.fileID, lastUpdated, radarRevision, radarUpdated,
      cur ? cur.radarDisabled === true : false, frontierRevision, frontierContentHash, frontierCandidatesRevision, frontierLeadSignalsRevision, pendingRev, pendingRanking, pendingCursor, pendingRankingCursor, rankingSignature);

    // 前沿内容版本变化优先；否则排行/价格数据日期变化时触发榜单提醒；分批发送 + pending 重试
    let dispatchInfo = null;
    if (pendingRev && frontier) {
      dispatchInfo = await doDispatch(pendingRev, frontier, lastUpdated, 'frontier', null, pendingCursor);
      if (dispatchInfo.ok && !dispatchInfo.hasMore) await clearPending('pendingDispatchRevision');
      else if (dispatchInfo.ok && dispatchInfo.hasMore) await setCursor('pendingDispatchCursor', dispatchInfo.nextCursor);
    } else if (pendingRanking) {
      const rankingItems = buildRankingItems(parsed);
      dispatchInfo = await doDispatch(pendingRanking, frontier, lastUpdated, 'ranking', rankingItems, pendingRankingCursor);
      if (dispatchInfo.ok && !dispatchInfo.hasMore) await clearPending('pendingRankingRevision');
      else if (dispatchInfo.ok && dispatchInfo.hasMore) await setCursor('pendingRankingCursor', dispatchInfo.nextCursor);
    }

    return { code: 0, msg: '同步成功', lastUpdated: lastUpdated, fileID: up.fileID,
             radarRevision: radarRevision, radarUpdated: radarUpdated,
             frontierRevision: frontierRevision, frontierContentHash: frontierContentHash,
             frontierCandidatesRevision: frontierCandidatesRevision, frontierLeadSignalsRevision: frontierLeadSignalsRevision, frontierDebug: frontierDebug, dispatch: dispatchInfo };
  } catch (err) {
    return { code: -1, msg: (err && err.message) || String(err) };
  }
};
