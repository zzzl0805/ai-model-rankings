'use strict';
var seed=require('../data/frontier.js');
var meta=require('./model-meta.js');
function getAppSafe(){
try{return getApp();}catch(e){return null;}
}
function validFrontier(f){
if(!f||typeof f!=='object')return false;
if(String(f.schemaVersion||'').indexOf('2.0.1e')!==0)return false;
if(f.enabled===false)return false;
if(!Array.isArray(f.events)||f.events.length!==5)return false;
if(!Array.isArray(f.products)||f.products.length<15)return false;
if(!/^[0-9a-f]{64}$/.test(String(f.contentHash||'')))return false;
return true;
}
function getCloudFrontier(){
var app=getAppSafe();
var f=app&&app.globalData&&app.globalData.cloudRankings&&app.globalData.cloudRankings.frontier;
return validFrontier(f)?f:null;
}
var LEAD_SOURCES={hf:1,hn:1,github:1,news:1,cn_media:1,baidu_hot:1,openrouter:1,ranking_diff:1};
var LEAD_STATUS={new:1,rising:1,observing:1};
function validLeadCandidates(p){
if(!p||typeof p!=='object'||Array.isArray(p))return false;
var ks=Object.keys(p).sort();
var want=['generatedAt','items','observedAt','revision','schemaVersion','summary'];
if(ks.length!==want.length)return false;
for(var i=0;i<want.length;i++)if(ks[i]!==want[i])return false;
if(p.schemaVersion!=='1.0')return false;
if(!/^[0-9a-f]{64}$/.test(String(p.revision||'')))return false;
if(!/^20\d{2}-\d{2}-\d{2}/.test(String(p.observedAt||''))||!/^20\d{2}-\d{2}-\d{2}/.test(String(p.generatedAt||'')))return false;
if(!Array.isArray(p.items)||p.items.length>20)return false;
var itemKeys=['key','query','score','status','observedAt','sourceIds','sourceLabels','matched','platformMatched'].sort();
var seen=Object.create(null);
for(var j=0;j<p.items.length;j++){
var it=p.items[j];
if(!it||typeof it!=='object')return false;
var ik=Object.keys(it).sort();
if(ik.length!==itemKeys.length)return false;
for(var z=0;z<itemKeys.length;z++)if(ik[z]!==itemKeys[z])return false;
if(!/^[a-z0-9\u4e00-\u9fff]{1,60}$/.test(String(it.key||''))||seen[it.key])return false;
seen[it.key]=1;
if(!it.query||typeof it.query!=='string'||it.query.length>80)return false;
if(!(typeof it.score==='number'&&isFinite(it.score)&&it.score>=0&&it.score<=100))return false;
if(!LEAD_STATUS[it.status])return false;
if(!/^20\d{2}-\d{2}-\d{2}/.test(String(it.observedAt||'')))return false;
if(!Array.isArray(it.sourceIds)||!it.sourceIds.length||it.sourceIds.length>3)return false;
for(var q=0;q<it.sourceIds.length;q++)if(!LEAD_SOURCES[it.sourceIds[q]])return false;
if(!Array.isArray(it.sourceLabels)||it.sourceLabels.length!==it.sourceIds.length)return false;
for(var l=0;l<it.sourceLabels.length;l++)if(typeof it.sourceLabels[l]!=='string'||!it.sourceLabels[l])return false;
if(typeof it.matched!=='boolean'||typeof it.platformMatched!=='boolean')return false;
if(JSON.stringify(it).indexOf('http')>=0)return false;
}
var sm=p.summary;
if(!sm||typeof sm!=='object'||Array.isArray(sm))return false;
if(sm.count!==p.items.length)return false;
if(sm.matched!==p.items.filter(function(x){return x.matched;}).length)return false;
if(!Array.isArray(sm.sources)||sm.sources.some(function(id){return!LEAD_SOURCES[id];}))return false;
return true;
}
function getLeadCandidates(){
var empty={items:[],observedAt:'',generatedAt:'',revision:'',source:'none'};
var app=getAppSafe();
var p=app&&app.globalData&&app.globalData.cloudRankings&&app.globalData.cloudRankings.frontierCandidates;
if(!validLeadCandidates(p))return empty;
var clean=meta.sanitizeVisible(p);
return{items:clean.items||[],observedAt:clean.observedAt||'',generatedAt:clean.generatedAt||'',revision:clean.revision,source:'云端'};
}
function parseRev(r){
var parts=String(r||'').split(':');
var content=parts.length>=2?parts[1]:'';
var m=content.match(/^(\d{4}-\d{2}-\d{2})\.(\d+)$/);
if(m)return{date:m[1],seq:Number(m[2]),hash:parts[2]||'',raw:String(r||'')};
return{date:'',seq:NaN,hash:'',raw:String(r||'')};
}
function compareFrontierRevision(a,b){
var x=parseRev(a),y=parseRev(b);
if(isFinite(x.seq)&&isFinite(y.seq)){
if(x.date!==y.date)return x.date>y.date?1:-1;
if(x.seq!==y.seq)return x.seq>y.seq?1:-1;
if(x.hash!==y.hash)return x.hash>y.hash?1:-1;
return 0;
}
return x.raw===y.raw?0:(x.raw>y.raw?1:-1);
}
function pickNewer(){
var cloud=getCloudFrontier();
if(!cloud)return{data:seed,source:'本版'};
var cr=String(cloud.frontierRevision||'');
var sr=String(seed.frontierRevision||'');
if(sr&&cr&&compareFrontierRevision(sr,cr)>0)return{data:seed,source:'本版'};
return{data:cloud,source:'云端'};
}
function validYmd(s){
var v=String(s||'');
if(!/^\d{4}-\d{2}-\d{2}$/.test(v))return'';
var parts=v.split('-');
var d=new Date(Date.UTC(Number(parts[0]),Number(parts[1])-1,Number(parts[2])));
if(d.getUTCFullYear()!==Number(parts[0])||d.getUTCMonth()!==Number(parts[1])-1||d.getUTCDate()!==Number(parts[2]))return'';
return v;
}
function getContentDate(f){
f=f||{};
var rev=String(f.frontierRevision||'');
var m=rev.match(/:(\d{4}-\d{2}-\d{2})\./);
var d=m?validYmd(m[1]):'';
if(d)return d;
d=validYmd(f.contentReviewedAt);
if(d)return d;
d=validYmd(f.updated);
if(d)return d;
return'';
}
function getFrontier(){
return meta.sanitizeVisible(pickNewer().data);
}
function getDataDate(){
var app=getAppSafe();
var d=app&&app.globalData&&app.globalData.cloudRankings&&app.globalData.cloudRankings.lastUpdated;
return d?String(d).slice(0,10):'';
}
function getSourceLabel(){
return pickNewer().source;
}
function getCloudState(){
var app=getAppSafe();
return(app&&app.globalData&&app.globalData.cloudState)||'local';
}
function findEvent(id){
var f=getFrontier();
var events=f.events||[];
for(var i=0;i<events.length;i++){
if(events[i].id===id){
if(!({verified:1,snapshot:1,repo:1})[events[i].contentStatus])return{item:null,tombstone:'内容待核实'};
return{item:events[i],tombstone:''};
}
}
if(f.tombstones&&f.tombstones[id])return{item:null,tombstone:f.tombstones[id]};
return{item:null,tombstone:''};
}
function findProduct(id){
var f=getFrontier();
var products=f.products||[];
var aliases=f.legacyAliases||{};
var realId=aliases[id]||id;
for(var i=0;i<products.length;i++){
if(products[i].id===realId){
if(products[i].productDetail===false)return{item:null,tombstone:'产品详情暂未开放'};
return{item:products[i],tombstone:''};
}
}
if(f.tombstones&&f.tombstones[id])return{item:null,tombstone:f.tombstones[id]};
return{item:null,tombstone:''};
}
function validObs(s){var t=String(s||'');if(t.length<10||t.length>40)return false;if(!/^20\d{2}-\d{2}-\d{2}$/.test(t.slice(0,10)))return false;var a=t.slice(0,10).split('-').map(Number);var d=new Date(Date.UTC(a[0],a[1]-1,a[2]));if(d.getUTCFullYear()!==a[0]||d.getUTCMonth()!==a[1]-1||d.getUTCDate()!==a[2])return false;if(t.length===10)return true;return !isNaN(Date.parse(t));}
function validLeadSignals(p){
if(!p||typeof p!=='object'||Array.isArray(p))return false;
var ks=Object.keys(p).sort();
var want=['generatedAt','items','observedAt','revision','schemaVersion'];
if(ks.length!==want.length||ks.some(function(k,i){return k!==want[i];}))return false;
if(p.schemaVersion!=='1.0')return false;
if(!/^[0-9a-f]{64}$/.test(String(p.revision||'')))return false;
if(!validObs(p.observedAt)||!validObs(p.generatedAt))return false;
if(!p.items||typeof p.items!=='object'||Array.isArray(p.items))return false;
if(JSON.stringify(p).indexOf('http')>=0)return false;
var keys=Object.keys(p.items);
for(var i=0;i<keys.length;i++){
var key=keys[i];
if(!/^[a-z0-9\u4e00-\u9fff]{1,60}$/.test(key))return false;
var arr=p.items[key];
if(!Array.isArray(arr)||!arr.length||arr.length>3)return false;
var seen={};
for(var j=0;j<arr.length;j++){
var sg=arr[j];
if(!sg||typeof sg!=='object'||Array.isArray(sg))return false;
var sk=Object.keys(sg).sort();
if(sk.length!==3||sk[0]!=='metric'||sk[1]!=='source'||sk[2]!=='value')return false;
if(!Object.prototype.hasOwnProperty.call(LEAD_SOURCES,sg.source))return false;
if(typeof sg.metric!=='string'||!/^[A-Za-z][A-Za-z0-9_]{1,39}$/.test(sg.metric))return false;
if(typeof sg.value!=='number'||!isFinite(sg.value)||sg.value<0)return false;
var dk=sg.source+'|'+sg.metric+'|'+String(sg.value);
if(seen[dk])return false;seen[dk]=1;
}
}
return true;
}
function getLeadSignals(){
var empty={items:{},observedAt:'',generatedAt:'',revision:'',source:'none'};
var app=getAppSafe();
var p=app&&app.globalData&&app.globalData.cloudRankings&&app.globalData.cloudRankings.frontierLeadSignals;
if(!validLeadSignals(p))return empty;
var clean=meta.sanitizeVisible(p);
return{items:clean.items||{},observedAt:clean.observedAt||'',generatedAt:clean.generatedAt||'',revision:clean.revision,source:'云端'};
}
module.exports={
compareFrontierRevision:compareFrontierRevision,validFrontier:validFrontier,getFrontier:getFrontier,validLeadCandidates:validLeadCandidates,getLeadCandidates:getLeadCandidates,validLeadSignals:validLeadSignals,getLeadSignals:getLeadSignals,getContentDate:getContentDate,getSourceLabel:getSourceLabel,getDataDate:getDataDate,getCloudState:getCloudState,findEvent:findEvent,findProduct:findProduct
};