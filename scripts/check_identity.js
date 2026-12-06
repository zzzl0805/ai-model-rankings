#!/usr/bin/env node
/* Independent identity check: recomputes from fixture + frozen artifacts. */
var fs=require('fs'),path=require('path');var ROOT=path.resolve(__dirname,'..');
var meta=require(path.join(ROOT,'miniprogram/utils/model-meta.js'));
function arg(n){var i=process.argv.indexOf(n);return i>=0?process.argv[i+1]:''}
var FIX=arg('--fixture')||path.join(ROOT,'pipeline/fixtures/v2026-12-06');
var data=JSON.parse(fs.readFileSync(path.join(FIX,'rankings.json'),'utf8'));
var cat=JSON.parse(fs.readFileSync(path.join(FIX,'catalog/model-catalog.json'),'utf8'));
var prov=JSON.parse(fs.readFileSync(path.join(ROOT,'pipeline/identity/providers.json'),'utf8')).providers;
var fall=JSON.parse(fs.readFileSync(path.join(ROOT,'pipeline/identity/name-fallbacks.json'),'utf8')).names;
var over=JSON.parse(fs.readFileSync(path.join(ROOT,'pipeline/identity/display-overrides.json'),'utf8'));
var allow=JSON.parse(fs.readFileSync(path.join(ROOT,'pipeline/identity/unknown-allowlist.json'),'utf8'));
var id=JSON.parse(fs.readFileSync(arg('--identity')||path.join(ROOT,'pipeline/output/identity-2026-12-06.json'),'utf8'));
var pBy={},fBy={};prov.forEach(p=>pBy[p.raw.toLowerCase()]=p);fall.forEach(f=>fBy[f.name]=f);
function bv(n){var m=String(n).match(/^(.*?)\s*\(([^)]+)\)\s*$/);return m?{b:m[1],v:m[2]}:{b:n,v:''}}
var names={},dups={};for(const c in data.data)for(const d in data.data[c])for(const m of data.data[c][d]||[]){if(!names[m.name])names[m.name]={p:{},rows:[]};if(m.provider)names[m.name].p[m.provider]=1;names[m.name].rows.push({c:c,d:d,rank:m.rank,elo:m.elo});var k=m.name+'|'+c+'|'+d;dups[k]=(dups[k]||0)+1}
var recomputed=Object.keys(names).map(function(name){var x=names[name],raw=Object.keys(x.p)[0]||'',p=raw?pBy[raw.toLowerCase()]:fBy[name],profile=(cat.aliases&&cat.aliases[name])||'',v=bv(name),disp=over[name]||'';if(!disp&&profile&&cat.models[profile])disp=v.v?(cat.models[profile].displayName||v.b)+' ('+v.v+')':(cat.models[profile].displayName||v.b);if(!disp){disp=meta.getDisplayName(name);if(!disp||disp.charAt(0)==='-')disp=name}var recognized=!!profile||(raw?!!(p&&p.recognized)||meta.getProviderDisplay(raw,name)!=='未知厂商':!!(p&&p.recognized));return {name:name,providerRaw:raw,providerVariants:Object.keys(x.p),providerId:p?p.providerId:'unknown',providerName:p?p.providerName:'未知厂商',isDomestic:!!(p&&p.isDomestic),domesticBasis:p&&p.isDomestic?(raw?'provider':'name-fallback'):'none',displayName:disp,profileId:profile,identityStatus:profile?'resolved':(recognized?'fallback':'unknown')}});
var counts={resolved:0,fallback:0,unknown:0};recomputed.forEach(m=>counts[m.identityStatus]++);
var fail=0;function ok(n,c){console.log(n,c?'OK':'FAIL');if(!c)fail++}
ok('names set',recomputed.length===id.total&&id.items.length===id.total&&recomputed.every(m=>id.items.some(x=>x.name===m.name))&&id.items.every(x=>names[x.name]));
var recDup=Object.keys(dups).filter(function(k){return dups[k]>1}).map(function(k){return {key:k,count:dups[k]}}).sort(function(a,b){return a.key<b.key?-1:1});
ok('duplicate rows',JSON.stringify(id.duplicateRows.slice().sort(function(a,b){return a.key<b.key?-1:1}))===JSON.stringify(recDup));
ok('providers 60/24',prov.length===60&&prov.filter(p=>p.isDomestic).length===24);
ok('six domestic', ['zeroone-ai','opengvlab','openbmb','kwaikat','synlan','pixverse'].every(function(r){return prov.some(p=>p.raw.toLowerCase()===r&&p.isDomestic)}));
ok('name fallback 50',fall.length===50);
var expectedOver={'MiniMax-M4':'MiniMax M4','MiniMax-M3':'MiniMax M3','MiniMax H3':'MiniMax H3','MiniMax H3-Image':'MiniMax H3 Image'};
ok('overrides exact',Object.keys(expectedOver).every(function(n){var m=id.items.filter(x=>x.name===n)[0];return m&&m.displayName===expectedOver[n]}));
ok('variants conflict 0',id.items.every(m=>new Set(m.providerVariants).size<=1));
var fieldOk=recomputed.every(function(m){var x=id.items.filter(y=>y.name===m.name)[0];return x&&x.providerRaw===m.providerRaw&&x.providerId===m.providerId&&x.providerName===m.providerName&&x.isDomestic===m.isDomestic&&x.domesticBasis===m.domesticBasis&&x.displayName===m.displayName&&x.profileId===m.profileId&&x.identityStatus===m.identityStatus});
ok('per-model fields',fieldOk);
ok('counts',JSON.stringify(counts)===JSON.stringify(id.counts));
ok('domestic counts',recomputed.filter(m=>m.isDomestic).length===id.domesticAny&&recomputed.filter(m=>m.domesticBasis==='provider').length===id.domesticProvider&&recomputed.filter(m=>m.domesticBasis==='name-fallback').length===id.domesticNameFallback);
ok('text domestic',((data.data.text||{}).overall||[]).filter(m=>recomputed.filter(x=>x.name===m.name)[0].isDomestic).length===id.textDomestic);
ok('unknown allowlist',id.counts.unknown===allow.names.length&&id.items.filter(m=>m.identityStatus==='unknown').every(m=>allow.names.some(a=>a.name===m.name&&a.reason)));
ok('provider ids fk',id.items.every(m=>m.providerId==='unknown'||prov.some(p=>p.providerId===m.providerId)));
ok('display no hyphen',id.items.every(m=>m.displayName&&m.displayName.charAt(0)!=='-'));
ok('focus',['MiniMax-M4','MiniMax-M3','MiniMax H3','MiniMax H3-Image','GLM-4.7','GLM-4 (0520)','Yi Lightning','InternLM2.5 20B Chat','ChatGLM3 6B','Hy3','Yi Vision','InternVL2 26B','MiniCPM-V 2.6','KAT-Coder-Pro V1','Spark-X2.6','PixVerse V5.6'].every(n=>id.items.some(m=>m.name===n)));
if(fail)process.exit(1);console.log('OK identity independent',id.total,JSON.stringify(counts),'domestic',id.domesticAny,id.domesticProvider,id.domesticNameFallback,'text',id.textDomestic);
