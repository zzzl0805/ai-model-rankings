'use strict';
var seed = require('../../../data/frontier.js');
Page({
  data:{query:'',events:[],products:[],hasQuery:false},
  onInput:function(e){
    var q=(e.detail.value||'').trim().toLowerCase();
    if(!q){this.setData({query:e.detail.value,events:[],products:[],hasQuery:false});return}
    var events=(seed.events||[]).filter(function(x){return (x.title+' '+x.summaryZh+' '+(x.tags||[]).join(' ')).toLowerCase().indexOf(q)>=0});
    var products=(seed.products||[]).filter(function(x){return (x.name+' '+x.vendor+' '+x.introZh+' '+(x.capabilities||[]).join(' ')).toLowerCase().indexOf(q)>=0});
    this.setData({query:e.detail.value,events:events,products:products,hasQuery:true});
  },
  openEvent:function(e){wx.navigateTo({url:'/package-frontier/pages/event/event?id='+encodeURIComponent(e.currentTarget.dataset.id)})},
  openProduct:function(e){wx.navigateTo({url:'/package-frontier/pages/product/product?id='+encodeURIComponent(e.currentTarget.dataset.id)})}
});
