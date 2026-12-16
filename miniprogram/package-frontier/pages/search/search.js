'use strict';
var source = require('../../../utils/frontier-source.js');
var rules = require('../../../utils/frontier-rules.js');

Page({
  data: { query: '', events: [], products: [], hasQuery: false },
  onLoad: function () { this._loaded = true; },
  onCloudDataReady: function () { if (this.data.query) this.doSearch(this.data.query); },
  onInput: function (e) {
    var q = (e.detail.value || '').trim();
    if (!q) { this.setData({ query: e.detail.value, events: [], products: [], hasQuery: false }); return; }
    this.doSearch(q);
  },
  doSearch: function (q) {
    var f = source.getFrontier();
    var ql = q.toLowerCase();
    var lenses = f.lenses || [];
    var events = (f.events || []).filter(function (e) {
      return ({ verified: 1, snapshot: 1, repo: 1 })[e.contentStatus];
    }).filter(function (e) {
      var lensId = (e.audience && e.audience[0]) || 'generalist';
      var copy = (e.lensCopy && (e.lensCopy[lensId] || {})) || {};
      var blob = [copy.headline, copy.why, e.title, e.summaryZh, (e.tags || []).join(' ')].join(' ').toLowerCase();
      return blob.indexOf(ql) >= 0;
    }).map(function (e) {
      var lensId = (e.audience && e.audience[0]) || 'generalist';
      var v = rules.decorateEvent(e, lensId, lenses);
      return { id: e.id, title: v.headline, summaryZh: v.whyText };
    });
    var products = (f.products || []).filter(function (p) {
      var blob = [p.name, p.displayName, p.snapshotName, p.vendor, p.introZh].join(' ').toLowerCase();
      return blob.indexOf(ql) >= 0;
    }).map(function (p) {
      return { id: p.id, name: p.displayName || p.name, vendor: p.vendor, introZh: p.introZh };
    });
    this.setData({ query: q, events: events, products: products, hasQuery: true });
  },
  openEvent: function (e) { wx.navigateTo({ url: '/package-frontier/pages/event/event?id=' + encodeURIComponent(e.currentTarget.dataset.id) }); },
  openProduct: function (e) { wx.navigateTo({ url: '/package-frontier/pages/product/product?id=' + encodeURIComponent(e.currentTarget.dataset.id) }); }
});
