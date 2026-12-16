'use strict';
var source = require('../../../utils/frontier-source.js');
var rules = require('../../../utils/frontier-rules.js');

Page({
  data: { updated: '', events: [] },
  onLoad: function () { this.load(); },
  onShow: function () { this.load(); },
  onCloudDataReady: function () { this.load(); },
  load: function () {
    var f = source.getFrontier();
    var lenses = f.lenses || [];
    var events = (f.events || []).filter(function (e) {
      return ({ verified: 1, snapshot: 1, repo: 1 })[e.contentStatus];
    }).sort(function (a, b) {
      var da = a.publishedAt || a.snapshotAt || a.fetchedAt || '';
      var db = b.publishedAt || b.snapshotAt || b.fetchedAt || '';
      return String(db).localeCompare(String(da));
    }).slice(0, 5).map(function (e) {
      var lensId = (e.audience && e.audience[0]) || 'generalist';
      var v = rules.decorateEvent(e, lensId, lenses);
      return { id: e.id, kindLabel: v.kindLabel, dateText: v.dateText, title: v.headline, whyText: v.whyText };
    });
    this.setData({ updated: f.updated || '', events: events });
  },
  openEvent: function (e) { wx.navigateTo({ url: '/package-frontier/pages/event/event?id=' + encodeURIComponent(e.currentTarget.dataset.id) }); },
  onShareAppMessage: function () {
    var n = this.data.events.length;
    return { title: '最近收录 · ' + n + ' 条 · 公开来源', path: '/pages/frontier/frontier' };
  }
});
