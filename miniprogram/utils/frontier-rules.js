'use strict';
var PRESET_TASKS={
try_new:['try_new'],select_launch:['select_launch']
};
var VISIBLE_STATUS={verified:true,snapshot:true,repo:true};
var KIND_LABEL={
snapshot:'定价快照',repo:'仓库快照',security:'安全',deprecation:'弃用',regression:'回归',spec:'规范',capability:'新能力',marketSignal:'市场信号',model_release:'新能力',research:'研究进展',product_update:'产品更新',safety_policy:'安全与政策'
};
var LENS_LABEL={generalist:'关注者',engineer:'工程师',investor:'投资人'};
function hasValue(v){
if(v===null||v===undefined)return false;
if(typeof v==='string'){
var t=v.trim();
if(!t)return false;
if(/^(待补|未公布|不适用|以官方为准|单位未公布|暂无)$/.test(t))return false;
return true;
}
if(Array.isArray(v))return v.length>0;
if(typeof v==='object')return Object.keys(v).length>0;
return true;
}
function getByPath(obj,path){
if(!obj||!path)return undefined;
var parts=String(path).split('.');
var cur=obj;
for(var i=0;i<parts.length;i++){
if(cur===null||cur===undefined)return undefined;
cur=cur[parts[i]];
}
return cur;
}
function fmtNum(n){
if(n===null||n===undefined||n==='')return'';
var x=Number(n);
if(!isFinite(x))return String(n);
if(x>=1000000)return(x/1000000).toFixed(1)+'M';
if(x>=1000)return(x/1000).toFixed(1)+'k';
return String(x);
}
function formatPrice(p){
if(!p)return'未公布';
if(p.unit==='open_source')return'开源许可（自建算力/服务成本另计）';
if(p.unit==='unknown')return'单位未公布';
if(p.unit==='per_second'){
if(p.currency==='USD'&&p.inputUSD!=null)return'$'+p.inputUSD+'/秒';
if(p.currency==='CNY'&&p.inputCNY!=null)return'¥'+p.inputCNY+'/秒';
return'单位未公布';
}
if(p.unit==='per_million_tokens'){
if(p.currency==='CNY'){
if(p.inputCNY==null&&p.outputCNY==null)return'未公布';
return'¥'+(p.inputCNY==null?'—':p.inputCNY)+'/¥'+(p.outputCNY==null?'—':p.outputCNY)+' 每百万 token';
}
if(p.currency==='USD'){
if(p.inputUSD==null&&p.outputUSD==null)return'未公布';
return'$'+(p.inputUSD==null?'—':p.inputUSD)+'/$'+(p.outputUSD==null?'—':p.outputUSD)+' 每百万 token';
}
}
return'未公布';
}
function cnText(c){
if(!c)return'未知';
return({web:'网页直用',api:'国内 API',mirror:'镜像',self_host:'仅自建',unavailable:'不可用'})[c.mode]||'未知';
}
function claimLabel(c){
return({fact:'事实',inference:'推断',narrative:'叙事'})[c]||'未标注';
}
function cardKindLabel(k){return KIND_LABEL[k]||k||'内容';}
function lensLabel(l){return LENS_LABEL[l]||l||'';}
var LEAD_REPO_RE=/^[A-Za-z0-9][A-Za-z0-9._-]*\/([A-Za-z0-9][A-Za-z0-9._-]*)$/;
var LEAD_REPO_SRC={hf:1,github:1};
function leadRepoName(q,ids){
var s=String(q||'').trim();
var m=LEAD_REPO_RE.exec(s);
if(!m||!ids||!ids.length)return'';
for(var i=0;i<ids.length;i++)if(!LEAD_REPO_SRC[ids[i]])return'';
return m[1];
}
function shortenLead(s,max){
var arr=typeof Array.from==='function'?Array.from(s):s.split('');
if(arr.length<=max)return s;
var str=arr.join('');
var m=/((?:^|[\s-])\([^)]{1,12}\)|-(?:instruct|thinking|preview|high|max|mini|flash|pro|lite|air|turbo)(?:[-_]\d{2,8})?)$/i.exec(str);
var suf=m?m[1]:'';
if(suf&&suf.length<max-1)return arr.slice(0,max-suf.length-1).join('')+'…'+suf;
return arr.slice(0,max-1).join('')+'…';
}
function leadTitle(q,ids){
var raw=String(q||'').trim();
if(!raw)return'线索';
var model=leadRepoName(raw,ids);
if(!model)return shortenLead(raw,20);
var org=raw.split('/')[0];
if(org&&model.toLowerCase().indexOf(org.toLowerCase())===0)return shortenLead(model,26);
var withOrg=org+' '+model;
if(Array.from(withOrg).length<=26)return shortenLead(withOrg,26);
return shortenLead(model,26);
}
function leadOrg(q,ids){
if(!leadRepoName(q,ids))return'';
return String(q||'').trim().split('/')[0];
}
function leadObserved(at){
var s=String(at||'').trim();
if(!s)return{short:'',text:'',label:'观测时间'};
if(/^\d{4}-\d{2}-\d{2}$/.test(s))return{short:s.slice(5),text:s,label:'观测日期'};
var ts=Date.parse(s);
if(isNaN(ts))return{short:s.slice(5,10),text:s.slice(0,10),label:'观测日期'};
var d=new Date(ts+8*3600000);
var p=function(n){return n<10?'0'+n:''+n;};
var text=d.getUTCFullYear()+'-'+p(d.getUTCMonth()+1)+'-'+p(d.getUTCDate())+' '+p(d.getUTCHours())+':'+p(d.getUTCMinutes());
return{short:text.slice(5,10),text:text,label:'观测时间（北京时间）'};
}
function verificationDate(item){
if(!item)return{label:'日期',value:''};
if(item.verificationLevel==='primary')return{label:'核实日期',value:item.verifiedAt||''};
if(item.verificationLevel==='snapshot')return{label:'数据快照',value:item.snapshotAt||''};
if(item.verificationLevel==='repo')return{label:'仓库快照',value:item.fetchedAt||''};
return{label:'日期',value:item.observedAt||''};
}
function findLens(lenses,id){
var arr=lenses||[];
for(var i=0;i<arr.length;i++)if(arr[i].id===id)return arr[i];
return null;
}
function valueForField(item,field){
if(field==='price.display')return formatPrice(item.price);
if(field==='cnAvailability.mode')return cnText(item.cnAvailability);
if(field==='stars')return fmtNum(item.stars);
if(field==='publishedAt'||field==='verifiedAt'||field==='snapshotAt'||field==='fetchedAt'||field==='pushedAt'){
return item[field]?String(item[field]).slice(0,10):'';
}
var v=getByPath(item,field);
if(Array.isArray(v))return v.join(' / ');
if(typeof v==='number')return String(v);
return v;
}
function resolveChips(item,lensId,lenses){
var lens=findLens(lenses,lensId);
if(!lens||!item)return[];
var fields=(lens.cardFieldsByKind||{})[item.cardKind]||[];
var out=[];
fields.forEach(function(f){
var v=valueForField(item,f);
if(hasValue(v))out.push({key:f,text:String(v)});
});
return out;
}
function visibleInLens(item,lensId,presetId,phase,lenses){
if(!item)return false;
if(!VISIBLE_STATUS[item.contentStatus])return false;
if(!Array.isArray(item.audience)||item.audience.indexOf(lensId)<0)return false;
var surfaces=item.surfaces||[];
if(phase==='feed'&&surfaces.indexOf('feed')<0)return false;
if(phase==='detail'&&surfaces.indexOf('detail')<0)return false;
if(!item.lensCopy||!item.lensCopy[lensId])return false;
if(presetId&&presetId!=='all'){
var tasks=PRESET_TASKS[presetId]||[];
var itemTasks=item.tasks||[];
var match=false;
tasks.forEach(function(t){if(itemTasks.indexOf(t)>=0)match=true;});
if(!match)return false;
}
var lens=findLens(lenses,lensId);
if(lens&&lens.blockingByKind&&lens.blockingByKind[item.cardKind]){
var blocking=lens.blockingByKind[item.cardKind];
for(var i=0;i<blocking.length;i++){
if(!hasValue(valueForField(item,blocking[i])))return false;
}
}
return true;
}
function sortForLens(events,lensId){
var arr=(events||[]).slice();
if(lensId==='generalist'){
var rank=function(e){
var m=e.cnAvailability&&e.cnAvailability.mode;
if(m==='api'||m==='web'||m==='mirror')return 0;
if(m==='self_host')return 1;
return 2;
};
arr.sort(function(a,b){
var d=rank(a)-rank(b);
if(d!==0)return d;
return String(b.observedAt||'').localeCompare(String(a.observedAt||''));
});
}else if(lensId==='engineer'){
var order={security:0,deprecation:1,regression:2,spec:3,repo:4};
arr.sort(function(a,b){
return(order[a.cardKind]==null?9:order[a.cardKind])-(order[b.cardKind]==null?9:order[b.cardKind]);
});
}
return arr;
}
function decorateEvent(item,lensId,lenses){
if(!item)return item;
var vd=verificationDate(item);
var copy=(item.lensCopy&&(item.lensCopy[lensId]||item.lensCopy[item.audience&&item.audience[0]]))||{};
return Object.assign({},item,{
headline:copy.headline||item.title||'',whyText:copy.why||item.whyZh||'',actionText:copy.action||'',skipIf:copy.skipIf||'',chips:resolveChips(item,lensId,lenses||[]),verifyLabel:vd.label,verifyDate:vd.value,cnText:cnText(item.cnAvailability),priceText:formatPrice(item.price),kindLabel:cardKindLabel(item.contentKind||item.cardKind),lensLabel:lensLabel(lensId),dateText:(item.publishedAt||vd.value||item.observedAt||'').slice(0,10),sourceName:item.evidenceSource&&item.evidenceSource.name||'来源',sourceUrl:item.evidenceSource&&item.evidenceSource.url||''
});
}
function decorateProduct(p,lensId,lenses){
if(!p)return p;
var vd=verificationDate(p);
return Object.assign({},p,{
initial:(p.name||'?').slice(0,1),verifyLabel:vd.label,verifyDate:vd.value,cnText:cnText(p.cnAvailability),priceText:formatPrice(p.price),kindLabel:cardKindLabel(p.verificationLevel==='repo'?'repo':'snapshot'),licenseText:p.license?(p.license.name||'未标注'):'未标注',dateText:(vd.value||p.snapshotAt||p.fetchedAt||'').slice(0,10)
});
}
module.exports={
hasValue:hasValue,getByPath:getByPath,formatPrice:formatPrice,cnText:cnText,claimLabel:claimLabel,cardKindLabel:cardKindLabel,lensLabel:lensLabel,leadTitle:leadTitle,leadOrg:leadOrg,leadObserved:leadObserved,verificationDate:verificationDate,resolveChips:resolveChips,visibleInLens:visibleInLens,sortForLens:sortForLens,decorateEvent:decorateEvent,decorateProduct:decorateProduct,PRESET_TASKS:PRESET_TASKS
};