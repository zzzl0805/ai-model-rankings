var localRankings = require('./data/rankings.js');
var handoffUtil = require('./utils/agent-handoff.js');

App({
  globalData: {
    favorites: [],
    compareList: [],
    cloudRankings: null, // 云端数据（有则用，无则用本地）
    cloudState: 'local', // loading | local | ready | failed
    _syncAttemptDay: '',
    _cloudLoadedAt: 0,
    launchSeq: 0,       // 每次 onShow 自增：区分「热启动带新参数」
    launch: null,       // { path, query } 最近一次启动/唤醒的参数
    agentHandoffs: {},  // 小微 handoff 缓存：pageId -> { path, query, payload, at }
  },

  // 热启动（小程序在后台时点分享卡片）只会触发 onShow，不会走页面 onLoad。
  // 把入口参数缓存下来，由 index/compare 的 onShow 消费。
  // 注意：普通切前台时平台可能沿用上次入口的 path/query，必须按入口指纹去重，
  // 否则每次回前台都会把页面拉回上次分享的榜单。
  onShow: function (options) {
    // 前台恢复时若云端数据已超过 5 分钟未刷新，重新拉取一次，避免长期后台后仍看到旧前沿
    try {
      if (wx.cloud && this.globalData.cloudState !== 'loading' && Date.now() - (this.globalData._cloudLoadedAt || 0) > 5 * 60 * 1000) {
        this.loadCloudData();
      }
    } catch (e) {}
    if (!options || !options.path) return;
    var query = options.query || {};
    var fp = options.path + '|' + JSON.stringify(query) + '|' + (options.scene || '');
    if (fp === this.globalData._lastLaunchFp) return;
    this.globalData._lastLaunchFp = fp;
    this.globalData.launchSeq = (this.globalData.launchSeq || 0) + 1;
    this.globalData.launch = {
      path: options.path,
      query: query,
      at: Date.now(),
    };
  },

  registerAgentHandoff: function () {
    var that = this;
    if (typeof wx === 'undefined' || typeof wx.onAgentHandoff !== 'function') return;
    try {
      wx.onAgentHandoff(function (payload) {
        if (!payload || payload.pageId === undefined || payload.pageId === null || payload.pageId === '') return;
        var now = Date.now();
        that.globalData.agentHandoffs = that.globalData.agentHandoffs || {};
        handoffUtil.pruneHandoffs(that.globalData.agentHandoffs, now);
        that.globalData.agentHandoffs[payload.pageId] = {
          path: payload.path || '',
          query: payload.query || '',
          payload: payload.payload,
          at: now,
        };
      });
    } catch (e) {}
  },

  takeAgentHandoff: function (pageId) {
    if (pageId === undefined || pageId === null || pageId === '') return null;
    var map = this.globalData.agentHandoffs || {};
    var h = map[pageId];
    if (!h) return null;
    delete map[pageId];
    if (typeof h.at === 'number' && Date.now() - h.at > handoffUtil.TTL_MS) return null;
    return h;
  },

  onLaunch: function () {
    this.registerAgentHandoff();
    try {
      this.globalData.favorites = wx.getStorageSync('favorites') || [];
      this.globalData.compareList = wx.getStorageSync('compareList') || [];
    } catch (e) {}

    // 后台加载云端数据（不阻塞页面）
    if (wx.cloud) {
      wx.cloud.init({ env: 'cloud1-d7g5tmh916383e8b5' });
      this.loadCloudData();
    }
  },

  loadCloudData: function () {
    var that = this;
    if (that.globalData.cloudState === 'loading') return;
    that.globalData.cloudState = 'loading';
    that.globalData._cloudLoadedAt = Date.now();
    wx.cloud.callFunction({
      name: 'getRankings',
      success: function (res) {
        if (res.result && res.result.code === 0) {
          that.globalData.landingOverrides = res.result.landingOverrides || {};
          that.maybeSyncStale(res.result.lastUpdated);
          if (res.result.url) {
            that.downloadCloudData(res.result.url); // 新方案：签名链接
          } else if (res.result.fileID) {
            that.downloadCloudData('', res.result.fileID); // 兼容旧云函数
          } else {
            that.globalData.cloudState = 'failed';
            that.notifyCloudDataReady();
          }
        } else {
          that.globalData.cloudState = 'failed';
          that.notifyCloudDataReady();
        }
      },
      fail: function () {
        that.globalData.cloudState = 'failed';
        console.log('[App] 云端数据未加载，使用本地');
        that.notifyCloudDataReady();
      },
    });
  },

  // 云端数据落后北京时间今天时，客户端兜底触发一次 syncRankings（每小时触发器之外的第二道保险）
  maybeSyncStale: function (lastUpdated) {
    var that = this;
    try {
      var today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
      if (!lastUpdated || lastUpdated >= today) return;
      if (that.globalData._syncAttemptDay === today) return;
      that.globalData._syncAttemptDay = today;
      wx.cloud.callFunction({
        name: 'syncRankings',
        success: function (r) {
          if (r && r.result && r.result.code === 0) {
            that.maybeSyncStale(r.result.lastUpdated);
            that.loadCloudData();
          }
        },
        fail: function () {},
      });
    } catch (e) {}
  },

  // 新方案：云函数服务端生成签名链接，客户端用 wx.downloadFile 下载，
  // 绕开存储「仅创建者可读写」权限（旧方案 downloadFile 只有上传者能读到）
  downloadCloudData: function (url, fileID) {
    var that = this;
    var onSuccess = function (tempFilePath) {
      try {
        var fs = wx.getFileSystemManager();
        var content = fs.readFileSync(tempFilePath, 'utf-8');
        var data = JSON.parse(content);
        if (data && data.data) {
          // 分类/维度属于本地配置，云端旧文件可能带损坏缓存：始终以本地配置为准
          try {
            if (localRankings && localRankings.categories && localRankings.categories.length) data.categories = localRankings.categories;
            if (localRankings && localRankings.dimensions && localRankings.dimensions.length) data.dimensions = localRankings.dimensions;
          } catch (e0) {}
          that.globalData.cloudRankings = data;
          that.globalData.cloudState = 'ready';
          console.log('[App] 云端数据已加载');
          that.notifyCloudDataReady();
        } else {
          that.globalData.cloudState = 'failed';
          that.notifyCloudDataReady();
        }
      } catch (e) {
        that.globalData.cloudState = 'failed';
        console.log('[App] 云端数据解析失败，使用本地:', e);
        that.notifyCloudDataReady();
      }
    };
    var onFail = function (err) {
      that.globalData.cloudState = 'failed';
      console.log('[App] 云端文件下载失败，使用本地:', err);
      that.notifyCloudDataReady();
    };

    if (url) {
      wx.downloadFile({
        url: url,
        success: function (res) {
          if (res.statusCode === 200) {
            onSuccess(res.tempFilePath);
          } else {
            console.log('[App] 云端文件下载失败 HTTP', res.statusCode);
          }
        },
        fail: onFail,
      });
    } else if (fileID) {
      // 旧方案兜底
      wx.cloud.downloadFile({
        fileID: fileID,
        success: function (res) { onSuccess(res.tempFilePath); },
        fail: onFail,
      });
    }
  },

  // 云端数据就绪/失败后，通知所有存活页面刷新
  notifyCloudDataReady: function () {
    var pages = getCurrentPages();
    for (var i = 0; i < pages.length; i++) {
      var p = pages[i];
      if (p && typeof p.onCloudDataReady === 'function') {
        try { p.onCloudDataReady(); } catch (e) {}
      }
    }
  },
});
