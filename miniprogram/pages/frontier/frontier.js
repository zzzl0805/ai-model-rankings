'use strict';
var rules=require('../../utils/frontier-rules.js');
var source=require('../../utils/frontier-source.js');
var subscription=require('../../utils/subscription.js');
var handoffUtil=require('../../utils/agent-handoff.js');
var TAB_LIGHT={color: '#556B72', selectedColor: '#225E8E', backgroundColor: '#FCFEFD', borderStyle: 'white'};
var TAB_HOME={color: '#5E6675', selectedColor: '#4B55B8', backgroundColor: '#FFFFFF', borderStyle: 'white'};
var TAB_ICONS=[
{index:0,name:'rank'},{index:1,name:'frontier'},
{index:2,name:'recommend'},{index:3,name:'mine'}
];
function safeCall(fn,arg){try{if(typeof fn==='function')fn(arg);}catch(e){}}
function applyTabTheme(home){
if(typeof wx==='undefined')return;
var style=home?TAB_HOME:TAB_LIGHT;
safeCall(wx.setTabBarStyle,Object.assign({},style,{success:function(){},fail:function(){}}));
TAB_ICONS.forEach(function(it){
var icon='assets/icons/tab-' + it.name + '.png';
var on=home?('assets/icons/tab-' + it.name + '-lav.png'):('assets/icons/tab-' + it.name + '-gold.png');
safeCall(wx.setTabBarItem,{index:it.index,iconPath:icon,selectedIconPath:on,success:function(){},fail:function(){}});
});
}
function restoreTabTheme(){applyTabTheme(false);}
var LENS_LABEL={generalist:'关注者',engineer:'工程师',investor:'投资人'};
function presetValidForView(preset,view,presets){
if(!preset||preset==='all')return true;
var p=(presets||[]).filter(function(x){return x.id===preset;})[0];
return!!(p&&p.lens===view);
}
function filterSummaryOf(view,preset,presets,onlySub){
var parts=[];
if(view&&view!=='generalist')parts.push(LENS_LABEL[view]||view);
if(preset&&preset!=='all'){
var p=(presets||[]).filter(function(x){return x.id===preset;})[0];
parts.push(p?p.name:preset);
}
if(onlySub)parts.push('只看订阅');
return{active:parts.length>0,text:parts.length===0?'筛选':(parts.length===1?parts[0]:'已筛 '+parts.length+' 项')};
}
var SIG_SRC={hf:'Hugging Face',hn:'Hacker News',github:'GitHub',news:'Google News',cn_media:'量子位',baidu_hot:'百度热搜',openrouter:'OpenRouter',ranking_diff:'榜单变化'};
var SIG_NAME={'hf:trending_new':'趋势分','hf:trendingScore_delta':'趋势分日增','hn:stories_24h':'24h 讨论','github:new_repo_stars_24h':'新库 Star','news:news_items_24h':'24h 提及','news:items_24h':'24h 提及','cn_media:qbitai_items_24h':'24h 提及','baidu_hot:baidu_hot_rank':'热搜名次','openrouter:new_model':'新上架模型','ranking_diff:new_model':'新进榜单','ranking_diff:new_top20':'新进前20','ranking_diff:rising':'排名上升'};
function sigRank(s){if(!s||typeof s!=='object')return 9;if(s.source==='openrouter'||(s.source==='ranking_diff'&&s.metric==='new_model'))return 9;if(s.metric==='new_top20'||s.metric==='rising')return 2;return 1;}
function leadSignalFirst(list){var a=Array.isArray(list)?list.slice():[];a.sort(function(x,y){return sigRank(x)-sigRank(y);});var n=0,first=null;for(var i=0;i<a.length;i++){var s=a[i];if(!s||typeof s!=='object')continue;var src=String(s.source||''),mk=String(s.metric||'');if(!Object.prototype.hasOwnProperty.call(SIG_SRC,src)||!/^[A-Za-z][A-Za-z0-9_]{1,39}$/.test(mk))continue;var v=s.value;if(typeof v!=='number'||!isFinite(v)||v<0)continue;n++;if(!first){var lb=Object.prototype.hasOwnProperty.call(SIG_NAME,src+':'+mk)?SIG_NAME[src+':'+mk]:mk;var vt=mk==='baidu_hot_rank'||mk==='new_top20'?'第 '+v+' 位':(mk==='rising'?'+'+v+' 位':(mk==='new_model'?'':(mk==='trendingScore_delta'?'+'+v:String(v))));first={name:SIG_SRC[src]+' · '+lb,val:vt};}}if(!first)return{name:'',val:''};if(n>1)first.name+=' 等 '+n+' 项';return first;}
Page({
data:{
updated:'',contentUpdated:'',events:[],products:[],filteredEvents:[],restEvents:[],leadEvent:null,filteredProducts:[],presets:[],lenses:[],preset:'all',view:'generalist',segment:'feed',query:'',showFilter:false,filterActive:false,filterSummary:'筛选',agentMode:false,eventCount:0,productCount:0,sourceLabel:'本地种子',onlySubscribed:false,subscribedLenses:[],wechatReminderEnabled:false,wechatQuota:0,wechatState:'none',wechatLastRevision:'',wechatTemplateId:'',wechatReminderBusy:false,investorEmpty:false,leadItems:[],filteredLeads:[],leadCount:0,leadObservedAt:'',leadUpdated:'',leadEmpty:true,statusBarHeight:20,menuRight:110
},consumeAgentHandoff:function(options){
var app=null;
try{app=getApp();}catch(e){}
var pageId=(typeof this.getPageId==='function')?this.getPageId():'';
var entry=handoffUtil.resolveAgentEntry(options||null,app,pageId);
if(entry&&entry.payload&&entry.payload.kind==='frontier'){
this._agentFrontier=entry.payload;
this.setData({view:'generalist',preset:'all',segment:'feed',query:'',onlySubscribed:false});
this.renderAgentFrontier();
return true;
}
return false;
},renderAgentFrontier:function(){
var payload=this._agentFrontier;
if(!payload)return;
var localEvents=(source.getFrontier().events||[]);
var events=handoffUtil.buildFrontierRows(payload,localEvents);
var leadEvent=events.length?events[0]:null;
var restEvents=leadEvent?events.slice(1):[];
var fdate=payload.frontierDate||'';
this.setData({
updated:fdate?'内容 '+fdate.slice(5):this.data.updated,contentUpdated:fdate||this.data.contentUpdated,filteredEvents:events,leadEvent:leadEvent,restEvents:restEvents,eventCount:events.length,investorEmpty:false,agentMode:true,showFilter:false,filterActive:false,filterSummary:'筛选'
});
},clearAgentFrontier:function(){
if(this._agentFrontier)this._agentFrontier=null;
if(this.data.agentMode)this.setData({agentMode:false,showFilter:false});
},_scheduleAgentRetry:function(){
var that=this;
if(this._agentRetryTimer||typeof setTimeout!=='function')return;
this._agentRetryTimer=setTimeout(function(){
that._agentRetryTimer=null;
var app=null;
try{app=getApp();}catch(e){}
var pageId=(typeof that.getPageId==='function')?that.getPageId():'';
var entry=handoffUtil.resolveAgentEntry(null,app,pageId);
if(!entry||!entry.payload||entry.payload.kind!=='frontier')return;
that._agentFrontier=entry.payload;
that.setData({view:'generalist',preset:'all',segment:'feed',query:'',onlySubscribed:false});
that.renderAgentFrontier();
},300);
},onLoad:function(options){
try{
var info=wx.getWindowInfo?wx.getWindowInfo():wx.getSystemInfoSync();
var menu=wx.getMenuButtonBoundingClientRect?wx.getMenuButtonBoundingClientRect():null;
this.setData({
statusBarHeight:info.statusBarHeight||20,menuRight:menu&&menu.left?(info.windowWidth-menu.left+8):110
});
}catch(e){}
if(!this.consumeAgentHandoff(options)&&options&&options.from==='agent'){
this._scheduleAgentRetry();
}
this.load();
},onShow:function(){
applyTabTheme(true);
if(this.consumeAgentHandoff(null))return;
if(this._agentFrontier){
this.renderAgentFrontier();
this.loadSubscription();
return;
}
var appS=null;
try{appS=getApp();}catch(e){}
var lq=appS&&appS.globalData&&appS.globalData.launch;
if(lq&&lq.at&&(Date.now()-lq.at<60000)&&lq.path&&lq.path.indexOf('pages/frontier/frontier')>=0&&lq.query&&lq.query.from==='agent'){
this._scheduleAgentRetry();
}
this.load();
this.loadSubscription();
},onHide:function(){
restoreTabTheme();
},onUnload:function(){
restoreTabTheme();
},onCloudDataReady:function(){this.load();this.loadSubscription();},loadSubscription:function(){
var that=this;
subscription.load().then(function(r){
var p=r.prefs||subscription.emptyPrefs();
var topics=p.topics||[];
var lenses=[];
if(topics.indexOf('frontier_generalist')>=0)lenses.push('generalist');
if(topics.indexOf('frontier_engineer')>=0)lenses.push('engineer');
if(topics.indexOf('frontier_investor')>=0)lenses.push('investor');
var channels=p.channels||[];
var cfg=r.config||{};
var f=source.getFrontier();
var q=subscription.clampWechatQuota(p.wechatQuota);
var state=p.wechatState||(q>0?'granted':(p.lastWechatDate?'sent':'none'));
if(state==='granted'&&q===0)state=(p.lastWechatResult==='invalid'?'invalid':(p.lastWechatDate?'sent':'none'));
if(state==='sent'&&p.lastWechatRevision&&f.frontierRevision&&p.lastWechatRevision!==f.frontierRevision)state='sent_stale';
var only=that.data.onlySubscribed;
var v=that.data.view;
var pr=that.data.preset;
if(only){
if(!lenses.length)only=false;
else if(lenses.indexOf(v)<0){v=lenses[0];pr='all';}
}
that.setData({
subscribedLenses:lenses,onlySubscribed:only,view:v,preset:pr,wechatReminderEnabled:channels.indexOf('wechat')>=0,wechatQuota:q,wechatState:state,wechatLastRevision:p.lastWechatRevision||'',wechatTemplateId:cfg.wechatTemplateId||'',
});
that.apply();
}).catch(function(){});
},onGrantWechat:function(){
var that=this;
if(this.data.wechatReminderBusy)return;
if(this.data.wechatQuota>=1)return;
var tmpl=this.data.wechatTemplateId;
if(!tmpl)return wx.showToast({title:'提醒暂不可用',icon:'none'});
if(!wx.requestSubscribeMessage)return wx.showToast({title:'当前版本不支持订阅消息',icon:'none'});
this.setData({wechatReminderBusy:true});
wx.requestSubscribeMessage({
tmplIds:[tmpl],success:function(res){
if(res[tmpl]==='accept'){
subscription.grantWechat().then(function(data){
var p=subscription.normalizePrefs(data);
var f=source.getFrontier();
var state=p.wechatState;
if(state==='sent'&&p.lastWechatRevision&&f.frontierRevision&&p.lastWechatRevision!==f.frontierRevision)state='sent_stale';
that.setData({wechatReminderBusy:false,wechatQuota:p.wechatQuota,wechatState:state,wechatLastRevision:p.lastWechatRevision});
wx.showToast({title:'已开启 1 次提醒',icon:'success'});
}).catch(function(){
that.setData({wechatReminderBusy:false});
wx.showToast({title:'记录失败，请重试',icon:'none'});
});
}else{
that.setData({wechatReminderBusy:false});
wx.showToast({title:'未授权，无法继续提醒',icon:'none'});
}
},fail:function(){
that.setData({wechatReminderBusy:false});
wx.showToast({title:'授权失败',icon:'none'});
},
});
},onToggleOnlySubscribed:function(){
this.clearAgentFrontier();
var next=!this.data.onlySubscribed;
var view=this.data.view;
var preset=this.data.preset;
var subs=this.data.subscribedLenses||[];
if(next){
if(!subs.length)next=false;
else if(subs.indexOf(view)<0){view=subs[0];preset='all';}
}
this.setData({onlySubscribed:next,view:view,preset:preset});
this.apply();
},openFilter:function(){this.setData({showFilter:true});},closeFilter:function(){this.setData({showFilter:false});},noop:function(){},goMine:function(){
this.setData({showFilter:false});
wx.switchTab({url:'/pages/mine/mine'});
},resetFilters:function(){
this.clearAgentFrontier();
this.setData({view:'generalist',preset:'all',onlySubscribed:false});
this.apply();
},load:function(){
var f=source.getFrontier();
var events=(f.events||[]).filter(function(e){
return({verified:1,snapshot:1,repo:1})[e.contentStatus];
});
var products=f.products||[];
var contentDate=source.getContentDate(f);
var leads=source.getLeadCandidates?source.getLeadCandidates():{items:[]};
var sigMap=(source.getLeadSignals?source.getLeadSignals():{items:{}}).items||{};
var leadItems=(leads.items||[]).map(function(it){
var statusLabel=it.status==='new'?'新线索':(it.status==='rising'?'升温':'观察');
var ids=it.sourceIds||[];
var obs=rules.leadObserved(it.observedAt);
var title=rules.leadTitle(it.query,ids),org=rules.leadOrg(it.query,ids);
var sf=leadSignalFirst(sigMap[it.key]);
return{
key:it.key,query:it.query,title:title,org:org,orgInTitle:!!(org&&title.toLowerCase().indexOf(org.toLowerCase())===0),score:Math.round(Number(it.score)||0),status:it.status,statusLabel:statusLabel,sources:(it.sourceLabels||[]).join(' · '),observedText:obs.short,matched:it.matched===true,platformMatched:it.platformMatched===true,matchLabel:it.matched===true?'已匹配官方候选':'待核实',signalName:sf.name,signalVal:sf.val
};
});
var leadDate=leads.observedAt?String(leads.observedAt).slice(5,10):'';
this.setData({
updated:contentDate?'内容 '+contentDate.slice(5):'',contentUpdated:contentDate,presets:f.presets||[],lenses:f.lenses||[],events:events,products:products,eventCount:events.length,productCount:products.length,sourceLabel:source.getSourceLabel(),leadItems:leadItems,leadCount:leadItems.length,leadObservedAt:leadDate,leadUpdated:leadDate?'更新 '+leadDate:''
});
this.apply();
},apply:function(){
if(this._agentFrontier){
this.renderAgentFrontier();
return;
}
var that=this;
var view=this.data.view;
var preset=this.data.preset;
var q=(this.data.query||'').trim().toLowerCase();
var lenses=this.data.lenses;
var presets=this.data.presets||[];
if(!presetValidForView(preset,view,presets))preset='all';
if(this.data.onlySubscribed){
var subs=this.data.subscribedLenses||[];
if(!subs.length){}
else if(subs.indexOf(view)<0){view=subs[0];preset='all';}
}
var events=this.data.events.filter(function(e){
if(that.data.onlySubscribed){
var allowed=that.data.subscribedLenses||[];
if(!allowed.length)return false;
var hit=(e.audience||[]).some(function(a){return allowed.indexOf(a)>=0;});
if(!hit)return false;
}
if(!rules.visibleInLens(e,view,preset,'feed',lenses))return false;
if(!q)return true;
var copy=(e.lensCopy&&(e.lensCopy[view]||{}))||{};
var blob=[copy.headline,copy.why,e.title,e.summaryZh,(e.tags||[]).join(' '),e.what||''].join(' ').toLowerCase();
return blob.indexOf(q)>=0;
});
events=rules.sortForLens(events,view).map(function(e){
return rules.decorateEvent(e,view,lenses);
});
var products=this.data.products.filter(function(p){
if(!q)return true;
var blob=[p.name,p.vendor,p.introZh,(p.capabilities||[]).join(' ')].join(' ').toLowerCase();
return blob.indexOf(q)>=0;
}).map(function(p){return rules.decorateProduct(p,view,lenses);});
var leadEvent=events.length?events[0]:null;
var restEvents=leadEvent?events.slice(1):[];
var filteredLeads=(this.data.leadItems||[]).filter(function(it){
if(!q)return true;
var blob=[it.query,it.title,it.org,it.sources,it.statusLabel,it.matchLabel].join(' ').toLowerCase();
return blob.indexOf(q)>=0;
});
var fs=filterSummaryOf(view,preset,presets,this.data.onlySubscribed);
this.setData({
view:view,preset:preset,filteredEvents:events,leadEvent:leadEvent,restEvents:restEvents,filteredProducts:products,filteredLeads:filteredLeads,leadEmpty:filteredLeads.length===0,investorEmpty:view==='investor'&&!q&&preset==='all'&&!this.data.onlySubscribed&&events.length===0,filterActive:fs.active,filterSummary:fs.text
});
},setView:function(e){
this.clearAgentFrontier();
var v=e.currentTarget.dataset.view;
if(['generalist','engineer','investor'].indexOf(v)<0)return;
var preset=this.data.preset;
if(!presetValidForView(preset,v,this.data.presets))preset='all';
var only=this.data.onlySubscribed;
var subs=this.data.subscribedLenses||[];
if(only&&subs.length&&subs.indexOf(v)<0)only=false;
this.setData({view:v,preset:preset,onlySubscribed:only});
this.apply();
},setPreset:function(e){
this.clearAgentFrontier();
var id=e.currentTarget.dataset.id;
if(id!=='all'&&!presetValidForView(id,this.data.view,this.data.presets))return;
this.setData({preset:id});
this.apply();
},setSegment:function(e){
this.clearAgentFrontier();
this.setData({segment:e.currentTarget.dataset.segment,showFilter:false});
this.apply();
},onSearchInput:function(e){
this.clearAgentFrontier();
this.setData({query:e.detail.value||''});
this.apply();
},onSearchClear:function(){
this.clearAgentFrontier();
this.setData({query:''});
this.apply();
},openLead:function(e){
wx.navigateTo({url:'/package-frontier/pages/lead/lead?key='+encodeURIComponent(e.currentTarget.dataset.key)});
},openEvent:function(e){
var id=e.currentTarget.dataset.id;
if(!id||String(id).indexOf('agent_')===0)return;
wx.navigateTo({url:'/package-frontier/pages/event/event?id='+encodeURIComponent(id)});
},openProduct:function(e){wx.navigateTo({url:'/package-frontier/pages/product/product?id='+encodeURIComponent(e.currentTarget.dataset.id)});},openSearch:function(){wx.navigateTo({url:'/package-frontier/pages/search/search'});},openWeekly:function(){wx.navigateTo({url:'/package-frontier/pages/weekly/weekly'});},openLibrary:function(){wx.navigateTo({url:'/package-radar/pages/radar/radar'});},onShareAppMessage:function(){return{title:'前沿雷达 · 公开来源与数据快照',path:'/pages/frontier/frontier'};}
});