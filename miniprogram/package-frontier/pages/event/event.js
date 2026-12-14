'use strict';
var seed = require('../../../data/frontier.js');
function typeLabel(t){return ({model_release:'新模型',product_update:'新产品/更新',engineering_update:'工程',benchmark:'基准',ecosystem:'生态',workflow:'工作流'})[t]||t}
function cnText(c){if(!c)return '未知';return ({web:'网页直用',api:'官方 API',mirror:'镜像',self_host:'仅自建',unavailable:'不可用'})[c.mode]||c.mode}
function priceText(p){if(!p)return '价格待补';if(p.unit==='open_source')return p.freeQuota||'开源';if(p.unit==='per_million_tokens'&&(p.input!=null||p.output!=null))return '$'+(p.input==null?'?':p.input)+'/'+(p.output==null?'?':p.output)+' 每百万 token';return p.freeQuota||'价格待补'}
function claimLabel(c){return ({fact:'事实',inference:'推断',narrative:'叙事'})[c]||'事实'}
Page({
  data:{event:null,notFound:false},
  onLoad:function(o){
    var id=decodeURIComponent(o.id||'');
    var e=(seed.events||[]).filter(function(x){return x.id===id})[0];
    if(!e){this.setData({notFound:true});return}
    this.setData({event:Object.assign({},e,{
      typeLabel:typeLabel(e.type),claimLabel:claimLabel(e.claimType),cnText:cnText(e.cnAvailability),priceText:priceText(e.price),
      dateText:String(e.publishedAt||'').slice(0,10),tagsText:(e.tags||[]).join(' · '),
      eng:e.engineerNotes||{},inv:e.investorNotes||{},source:e.evidenceSource||{}
    })});
  },
  onCopyCitation:function(){
    var e=this.data.event; if(!e)return;
    var s=e.title+'（'+e.dateText+'，'+((e.source&&e.source.name)||'来源')+'）';
    wx.setClipboardData({data:s,success:function(){wx.showToast({title:'已复制引用',icon:'none'})}});
  },
  onCopySource:function(){
    var e=this.data.event; if(!e||!e.source||!e.source.url)return;
    wx.setClipboardData({data:e.source.url,success:function(){wx.showToast({title:'已复制来源地址',icon:'none'})}});
  },
  onShareAppMessage:function(){var e=this.data.event;return{title:e?e.title:'前沿雷达',path:'/pages/frontier/frontier'}}
});
