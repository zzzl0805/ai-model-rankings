'use strict';
var seed = require('../../../data/frontier.js');
function cnText(c){if(!c)return '未知';return ({web:'网页直用',api:'官方 API',mirror:'镜像',self_host:'仅自建',unavailable:'不可用'})[c.mode]||c.mode}
function priceText(p){if(!p)return '价格待补';if(p.unit==='open_source')return p.freeQuota||'开源';return p.freeQuota||'待补'}
function typeLabel(t){return ({open_source:'开源项目',model:'模型',product:'产品',engineering:'工程'})[t]||t}
function categoryLabel(c){return ({product:'产品',model:'模型',engineering:'工程',agent:'Agent',multimodal:'多模态',video:'视频',inference:'推理'})[c]||c}
Page({
  data:{product:null,notFound:false},
  onLoad:function(o){
    var id=decodeURIComponent(o.id||'');
    var p=(seed.products||[]).filter(function(x){return x.id===id})[0];
    if(!p){this.setData({notFound:true});return}
    this.setData({product:Object.assign({},p,{
      typeLabel:typeLabel(p.type),categoryLabel:categoryLabel(p.category),
      cnText:cnText(p.cnAvailability),priceText:priceText(p.price),
      tagsText:(p.capabilities||[]).join(' · '),eng:p.engineerNotes||{},inv:p.investorNotes||{},source:p.evidenceSource||{}
    })});
  },
  onCopyOfficial:function(){var p=this.data.product;if(!p||!p.officialUrl)return;wx.setClipboardData({data:p.officialUrl,success:function(){wx.showToast({title:'已复制官方地址',icon:'none'})}})},
  onCopyRepo:function(){var p=this.data.product;if(!p||!p.repoUrl)return;wx.setClipboardData({data:p.repoUrl,success:function(){wx.showToast({title:'已复制仓库地址',icon:'none'})}})},
  onShareAppMessage:function(){var p=this.data.product;return{title:p?p.name:'前沿雷达',path:'/pages/frontier/frontier'}}
});
