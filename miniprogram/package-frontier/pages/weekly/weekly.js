'use strict';
var seed = require('../../../data/frontier.js');
function typeLabel(t){return ({model_release:'新模型',product_update:'新产品/更新',engineering_update:'工程',benchmark:'基准',ecosystem:'生态',workflow:'工作流'})[t]||t}
Page({
  data:{updated:'',events:[]},
  onLoad:function(){
    var events=(seed.events||[]).slice().sort(function(a,b){return a.publishedAt<b.publishedAt?1:-1}).slice(0,5);
    this.setData({updated:seed.updated,events:events.map(function(e){return Object.assign({},e,{typeLabel:typeLabel(e.type)})})});
  },
  openEvent:function(e){wx.navigateTo({url:'/package-frontier/pages/event/event?id='+encodeURIComponent(e.currentTarget.dataset.id)})},
  onShareAppMessage:function(){return{title:'本周 AI 前沿 · 5 条',path:'/pages/frontier/frontier'}}
});
