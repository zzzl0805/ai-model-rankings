'use strict';
var source = require('../../../utils/frontier-source.js');
var view = require('./lead-view.js');
Page({
  data: { lead: null, notFound: false, unavailable: false },
  onLoad: function (o) {
    var raw = (o && o.key) || '';
    try { this._key = decodeURIComponent(raw); } catch (e) { this._key = String(raw || ''); }
    this.load();
  },
  onShow: function () { if (this._key) this.load(); },
  onCloudDataReady: function () { if (this._key) this.load(); },
  load: function () {
    if (!this._key) { this.setData({ lead: null, notFound: true, unavailable: false }); return; }
    var leads = source.getLeadCandidates();
    if (leads.source !== '云端') { this.setData({ lead: null, notFound: false, unavailable: true }); return; }
    var key = this._key;
    var found = (leads.items || []).filter(function (it) { return it.key === key; })[0];
    if (!found) { this.setData({ lead: null, notFound: true, unavailable: false }); return; }
    var sigPayload = source.getLeadSignals ? source.getLeadSignals() : { items: {} };
    var sigs = (sigPayload.items || {})[found.key] || [];
    this.setData({ lead: view.decorateLead(found, sigs), notFound: false, unavailable: false });
  }
});
