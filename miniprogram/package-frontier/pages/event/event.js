'use strict';
var rules = require('../../../utils/frontier-rules.js');
var source = require('../../../utils/frontier-source.js');

Page({
  data: { event: null, notFound: false, tombstone: '', sourceNote: '' },
  onLoad: function (o) {
    this._id = decodeURIComponent((o && o.id) || '');
    this.load();
  },
  onShow: function () { if (this._id) this.load(); },
  onCloudDataReady: function () { if (this._id) this.load(); },
  load: function () {
    var found = source.findEvent(this._id);
    if (!found.item) {
      this.setData({ event: null, notFound: !found.tombstone, tombstone: found.tombstone || '' });
      return;
    }
    var e = found.item;
    var lensId = (e.audience && e.audience[0]) || 'generalist';
    var lenses = source.getFrontier().lenses || [];
    var v = rules.decorateEvent(e, lensId, lenses);
    v.isEngineer = !!(e.audience && e.audience.indexOf('engineer') >= 0);
    v.isInvestor = !!(e.audience && e.audience.indexOf('investor') >= 0);
    v.marketSignal = e.marketSignal || null;
    v.secondaryEvidence = e.secondaryEvidence || [];
    v.priceNote = e.price && e.price.priceSource ? ('价格来源：' + e.price.priceSource) : '';
    v.sourceLevelLabel = e.verificationLevel === 'primary' ? '一手来源' : (e.verificationLevel === 'snapshot' ? '数据快照' : '仓库快照');
    v.claimLabel = rules.claimLabel(e.claimType);
    v.licenseName = e.license && e.license.name ? e.license.name : '未标注';
    v.licenseStatus = e.license && e.license.status ? e.license.status : 'unknown';
    v.breakingText = (e.breakingChanges || []).join('；');
    v.deprecatedModulesText = (e.deprecatedModules || []).join(' / ');
    v.deprecatedBackendsText = (e.deprecatedBackends || []).join(' / ');
    v.cveText = (e.cveIds || []).join(' / ');
    v.affectedText = (e.affectedVersions || []).join(' / ');
    v.fixedText = (e.fixedVersions || []).join(' / ');
    v.badBuild = e.badBuild || '';
    v.goodBuild = e.goodBuild || '';
    v.culprit = e.culpritCommit ? (e.culpritCommit + (e.culpritRef ? '（' + e.culpritRef + '）' : '')) : '';
    v.perfDelta = e.perfDelta || '';
    v.repro = e.repro || '';
    v.rollback = e.rollback || '';
    v.affectedSpec = e.affectedSpec || '';
    v.fixedSpec = e.fixedSpec || '';
    v.citation = v.headline + '（' + v.verifyLabel + ' ' + v.verifyDate + '，' + v.sourceName + '）';
    this.setData({ event: v, notFound: false, tombstone: '', sourceNote: source.getSourceLabel() });
  },
  onCopyCitation: function () {
    var e = this.data.event;
    if (!e) return;
    wx.setClipboardData({ data: e.citation, success: function () { wx.showToast({ title: '已复制引用', icon: 'none' }); } });
  },
  onCopySource: function () {
    var e = this.data.event;
    if (!e || !e.sourceUrl) return;
    wx.setClipboardData({ data: e.sourceUrl, success: function () { wx.showToast({ title: '已复制来源地址', icon: 'none' }); } });
  },
  onShareAppMessage: function () {
    var e = this.data.event;
    return { title: e ? e.headline : '前沿雷达', path: '/pages/frontier/frontier' };
  }
});
