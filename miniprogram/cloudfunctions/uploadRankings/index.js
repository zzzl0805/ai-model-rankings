// Node 16 compatibility for newer wx-server-sdk dependencies
try {
  if (typeof globalThis.WritableStream === 'undefined') {
    var __sw = require('stream/web');
    globalThis.WritableStream = __sw.WritableStream;
    globalThis.ReadableStream = __sw.ReadableStream;
    globalThis.TransformStream = __sw.TransformStream;
  }
} catch (e) {}
// 云函数 uploadRankings：保存云端数据文件的指针（fileID + 更新时间）
// 实际数据文件由小程序端 wx.cloud.uploadFile 上传到云存储
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event, context) => {
  const { fileID, lastUpdated, radarRevision, radarUpdated, radarEnabled, frontierRevision, frontierContentHash } = event;
  if (!fileID) {
    return { code: -1, msg: '缺少 fileID 参数' };
  }

  let cur = null;
  // 需要保留旧 radar/frontier 时读取当前指针；admin 带 radarEnabled 且未带 frontier 时也读取。
  if (radarEnabled === undefined || frontierRevision === undefined) {
    try {
      const r = await db.collection('rankings').doc('current').get();
      cur = r && r.data ? r.data : null;
    } catch (e) {}
  }

  const disabled = radarEnabled === false ? true
    : radarEnabled === true ? false
    : !!(cur && cur.radarDisabled === true);
  const meta = {
    fileID: fileID,
    lastUpdated: lastUpdated || '',
    updateTime: new Date(),
    radarRevision: disabled ? '' : (radarRevision !== undefined ? radarRevision : ((cur && cur.radarRevision) || '')),
    radarUpdated: disabled ? '' : (radarUpdated !== undefined ? radarUpdated : ((cur && cur.radarUpdated) || '')),
    radarDisabled: disabled,
    // frontier 指针只由 syncRankings 的 full approved 上云路径写入；admin/uploadRankings 只保留旧值，不接受外部覆盖
    frontierRevision: (cur && cur.frontierRevision) || '',
    frontierContentHash: (cur && cur.frontierContentHash) || '',
  };

  try {
    await db.collection('rankings').doc('current').set({ data: meta });
    return { code: 0, msg: '上传成功', lastUpdated: meta.lastUpdated };
  } catch (err) {
    if (err.errCode === -502003 || (err.message && err.message.indexOf('not exist') >= 0)) {
      try {
        await db.createCollection('rankings');
        await db.collection('rankings').doc('current').set({ data: meta });
        return { code: 0, msg: '创建并上传成功', lastUpdated: meta.lastUpdated };
      } catch (e2) {
        return { code: -1, msg: '创建失败: ' + e2.message };
      }
    }
    return { code: -1, msg: err.message };
  }
};
