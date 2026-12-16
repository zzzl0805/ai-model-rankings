// pages/admin/admin.js
var localData = require('../../data/rankings.js');

Page({
  data: {
    uploading: false,
    result: '',
    cloudStatus: '未检测',
  },

  onLoad: function () {
    this.checkCloud();
  },

  checkCloud: function () {
    var that = this;
    if (!wx.cloud) { that.setData({ cloudStatus: '不支持' }); return; }
    wx.cloud.callFunction({
      name: 'getRankings',
      success: function (res) {
        if (res.result && res.result.code === 0 && res.result.fileID) {
          var time = (res.result.lastUpdated || '').toString().split('T')[0];
          that.cloudFileID = res.result.fileID;
          that.cloudLastUpdated = res.result.lastUpdated || '';
          var radar = res.result.radarUpdated ? (' · 雷达 ' + res.result.radarUpdated) : '';
          that.setData({ cloudStatus: '已上传 (' + time + ')' + radar });
        } else {
          that.setData({ cloudStatus: '云端未上传' });
        }
      },
      fail: function () { that.setData({ cloudStatus: '云函数未部署' }); },
    });
  },

  uploadData: function () {
    var that = this;
    wx.showModal({
      title: '确认上传',
      content: '上传到云存储（需要等待10-20秒）？',
      success: function (res) { if (res.confirm) that.doUpload(); },
    });
  },

  doUpload: function () {
    var that = this;
    that.setData({ uploading: true, result: '上传中（请耐心等待）...' });
    wx.showLoading({ title: '上传中...', mask: true });

    that.fetchCloudRadar(function (radar) {
      try {
        var payload = Object.assign({}, localData);
        if (!payload.radar && radar && radar.contentHash) payload.radar = radar;
        // v2.0.1e: admin 不注入 frontier，避免 slim seed 覆盖云端 full approved；frontier 只由 syncRankings 上云。

        var fs = wx.getFileSystemManager();
        var tempPath = wx.env.USER_DATA_PATH + '/rankings.json';
        fs.writeFileSync(tempPath, JSON.stringify(payload), 'utf-8');

        var cloudPath = 'rankings/rankings-' + (payload.lastUpdated || 'latest') + '-' + Date.now() + '.json';
        wx.cloud.uploadFile({
          cloudPath: cloudPath,
          filePath: tempPath,
          success: function (up) {
            if (up.fileID) {
              that.saveCloudMeta(up.fileID, payload.lastUpdated || '', payload.radar);
            } else {
              wx.hideLoading();
              that.setData({ result: '❌ 上传失败: ' + (up.errMsg || '未知错误'), uploading: false });
            }
          },
          fail: function (err) {
            wx.hideLoading();
            that.setData({ result: '❌ ' + (err.errMsg || '上传失败'), uploading: false });
          },
        });
      } catch (e) {
        wx.hideLoading();
        that.setData({ result: '❌ ' + (e.message || '上传失败'), uploading: false });
      }
    });
  },

  // 上传前取云端 radar，避免 admin 上传把雷达字段清空；取不到则降级（uploadRankings 会保留指针）
  fetchCloudRadar: function (cb) {
    wx.cloud.callFunction({
      name: 'getRankings',
      success: function (res) {
        var r = res.result || {};
        if (r.code !== 0 || !r.url) return cb(null);
        wx.downloadFile({
          url: r.url,
          success: function (dl) {
            try {
              var fs = wx.getFileSystemManager();
              var data = JSON.parse(fs.readFileSync(dl.tempFilePath, 'utf-8'));
              cb(data.radar || null);
            } catch (e) { cb(null); }
          },
          fail: function () { cb(null); },
        });
      },
      fail: function () { cb(null); },
    });
  },

  disableRadar: function () {
    var that = this;
    if (!this.cloudFileID) {
      this.setData({ result: '❌ 先检测云端状态' });
      return;
    }
    wx.showModal({
      title: '停用云端雷达',
      content: '云端将不再分发开源雷达数据；已安装客户端会回退本地快照。确定？',
      success: function (res) {
        if (!res.confirm) return;
        wx.cloud.callFunction({
          name: 'uploadRankings',
          data: { fileID: that.cloudFileID, lastUpdated: that.cloudLastUpdated, radarEnabled: false },
          success: function (r) {
            var ok = r.result && r.result.code === 0;
            that.setData({ result: ok ? '✅ 云端雷达已停用（下一次 syncRankings 起不携带 radar）' : '❌ 停用失败' });
            that.checkCloud();
          },
          fail: function () { that.setData({ result: '❌ 停用失败' }); },
        });
      },
    });
  },

  // 3. 保存云存储 fileID 到数据库（云函数），供 getRankings 返回给小程序
  saveCloudMeta: function (fileID, lastUpdated, radar) {
    var that = this;
    var data = { fileID: fileID, lastUpdated: lastUpdated };
    if (radar) {
      data.radarRevision = radar.revision || '';
      data.radarUpdated = radar.updated || '';
      data.radarEnabled = true;
    }
    wx.cloud.callFunction({
      name: 'uploadRankings',
      data: data,
      success: function (res) {
        wx.hideLoading();
        if (res.result && res.result.code === 0) {
          that.setData({ result: '✅ 上传成功（' + lastUpdated + '）', uploading: false });
          that.checkCloud();
        } else {
          that.setData({ result: '❌ ' + (res.result ? res.result.msg : '保存元信息失败'), uploading: false });
        }
      },
      fail: function (err) {
        wx.hideLoading();
        that.setData({ result: '❌ ' + (err.errMsg || '保存失败'), uploading: false });
      },
    });
  },
});
