#!/usr/bin/env node
var fs=require('fs'),path=require('path');var ROOT=path.resolve(__dirname,'..');
var meta=require(path.join(ROOT,'miniprogram/utils/model-meta.js'));
function arg(n){var i=process.argv.indexOf(n);return i>=0?process.argv[i+1]:''}
var FIX=arg('--fixture')||path.join(ROOT,'pipeline/fixtures/v2026-12-06');
var CAT=arg('--catalog')||path.join(FIX,'catalog/model-catalog.json');
var WRITE=process.argv.indexOf('--write-allowlist')>=0;
var data=JSON.parse(fs.readFileSync(path.join(FIX,'rankings.json'),'utf8'));
var catalog=JSON.parse(fs.readFileSync(CAT,'utf8'));
var prov=JSON.parse(fs.readFileSync(path.join(ROOT,'pipeline/identity/providers.json'),'utf8')).providers;
var fall=JSON.parse(fs.readFileSync(path.join(ROOT,'pipeline/identity/name-fallbacks.json'),'utf8')).names;
var over=JSON.parse(fs.readFileSync(path.join(ROOT,'pipeline/identity/display-overrides.json'),'utf8'));
var pByRaw={},fByName={};prov.forEach(p=>pByRaw[p.raw.toLowerCase()]=p);fall.forEach(f=>fByName[f.name]=f);
function baseVariant(n){var m=String(n).match(/^(.*?)\s*\(([^)]+)\)\s*$/);return m?{base:m[1],variant:m[2]}:{base:n,variant:''}}
var names={};var dup={};for(const c in data.data)for(const d in data.data[c])for(const m of data.data[c][d]||[]){if(!names[m.name])names[m.name]={name:m.name,providers:{}};if(m.provider)names[m.name].providers[m.provider]=1;var dk=m.name+'|'+c+'|'+d;dup[dk]=(dup[dk]||0)+1}
var list=Object.keys(names).map(function(name){
 var x=names[name];var variants=Object.keys(x.providers);var raw=variants[0]||'';
 var p=raw?pByRaw[raw.toLowerCase()]:fByName[name];
 var pid=p?p.providerId:'unknown', pname=p?p.providerName:'未知厂商';
 var dom=!!(p&&p.isDomestic), basis=p?(raw?'provider':'name-fallback'):'none';
 var profileId=(catalog.aliases&&catalog.aliases[name])||'';
 var bv=baseVariant(name);var display=over[name]||'';
 if(!display&&profileId&&catalog.models[profileId]){var base=catalog.models[profileId].displayName||bv.base;display=bv.variant?base+' ('+bv.variant+')':base}
 if(!display){display=meta.getDisplayName(name);if(!display||display.charAt(0)==='-')display=name}
 var recognized=!!profileId || (raw ? !!(p&&p.recognized) || meta.getProviderDisplay(raw,name)!=='未知厂商' : !!(p&&p.recognized));
 var status=profileId?'resolved':(recognized?'fallback':'unknown');
 return {name:name,providerRaw:raw,providerVariants:variants,providerId:pid,providerName:pname,isDomestic:dom,domesticBasis:dom?basis:'none',displayName:display,profileId:profileId,identityStatus:status,recognized:recognized};
});
var counts={resolved:0,fallback:0,unknown:0};list.forEach(m=>counts[m.identityStatus]++);
var unknown=list.filter(m=>m.identityStatus==='unknown');
var allowPath=path.join(ROOT,'pipeline/identity/unknown-allowlist.json');
if(WRITE)fs.writeFileSync(allowPath,JSON.stringify({tag:data.lastUpdated,names:unknown.map(m=>({name:m.name,providerRaw:m.providerRaw,reason:m.providerRaw?'provider 未识别':'provider 为空且名称不可识别'}))},null,2)+'\n');
fs.mkdirSync(path.join(ROOT,'pipeline/output'),{recursive:true});
var byName={};list.forEach(function(m){byName[m.name]=m});
var duplicateRows=Object.keys(dup).filter(function(k){return dup[k]>1}).map(function(k){return {key:k,count:dup[k]}});
var out={tag:data.lastUpdated,duplicateRows:duplicateRows,dataVersion:JSON.parse(fs.readFileSync(path.join(FIX,'fixture-meta.json'))).dataVersion,total:list.length,counts:counts,domesticAny:list.filter(m=>m.isDomestic).length,domesticProvider:list.filter(m=>m.domesticBasis==='provider').length,domesticNameFallback:list.filter(m=>m.domesticBasis==='name-fallback').length,textDomestic:((data.data.text||{}).overall||[]).filter(m=>byName[m.name]&&byName[m.name].isDomestic).length,items:list};
fs.writeFileSync(path.join(ROOT,'pipeline/output/identity-'+data.lastUpdated+'.json'),JSON.stringify(out,null,2)+'\n');
console.log(JSON.stringify({tag:data.lastUpdated,total:list.length,counts:counts,domesticAny:out.domesticAny,domesticProvider:out.domesticProvider,domesticNameFallback:out.domesticNameFallback,textDomestic:out.textDomestic}));
