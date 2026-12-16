'use strict';
var rules = require('../../../utils/frontier-rules.js');
var source = require('../../../utils/frontier-source.js');

function typeLabel(t) { return ({ open_source: '开源项目', model: '模型', product: '产品', engineering: '工程' })[t] || '项目'; }
function categoryLabel(c) { return ({ product: '产品', model: '模型', engineering: '工程', agent: 'Agent', multimodal: '多模态', video: '视频', inference: '推理' })[c] || '项目'; }

Page({
  data: { product: null, notFound: false, tombstone: '' },
  onLoad: function (o) {
    this._id = decodeURIComponent((o && o.id) || '');
    this.load();
  },
  onShow: function () { if (this._id) this.load(); },
  onCloudDataReady: function () { if (this._id) this.load(); },
  load: function () {
    var found = source.findProduct(this._id);
    if (!found.item) {
      this.setData({ product: null, notFound: !found.tombstone, tombstone: found.tombstone || '' });
      return;
    }
    var p = found.item;
    var lenses = source.getFrontier().lenses || [];
    var v = rules.decorateProduct(p, 'engineer', lenses);
    v.typeLabel = typeLabel(p.type);
    v.categoryLabel = categoryLabel(p.category);
    v.displayName = p.displayName || p.name || '';
    v.licenseName = p.license && p.license.name ? p.license.name : '未标注';
    v.licenseStatus = p.license && p.license.status ? p.license.status : 'unknown';
    v.obligations = p.license && p.license.obligations ? p.license.obligations : '';
    v.generatedRights = p.license && p.license.generatedContentRights ? p.license.generatedContentRights : 'unknown';
    v.repoText = p.repoUrl || '';
    this.setData({ product: v, notFound: false, tombstone: '' });
  },
  onCopyRepo: function () {
    var p = this.data.product;
    if (!p || !p.repoUrl) return;
    wx.setClipboardData({ data: p.repoUrl, success: function () { wx.showToast({ title: '已复制仓库地址', icon: 'none' }); } });
  },
  onShareAppMessage: function () {
    var p = this.data.product;
    return { title: p ? (p.displayName + ' · 仓库快照') : '前沿雷达', path: '/pages/frontier/frontier' };
  }
});
