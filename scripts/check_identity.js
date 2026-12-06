#!/usr/bin/env node
var fs=require('fs'),path=require('path');var ROOT=path.resolve(__dirname,'..');
function arg(n){var i=process.argv.indexOf(n);return i>=0?process.argv[i+1]:''}
var FIX=arg('--fixture')||path.join(ROOT,'pipeline/fixtures/v2026-12-06');
var data=JSON.parse(fs.readFileSync(path.join(FIX,'rankings.json'),'utf8'));
var id=JSON.parse(fs.readFileSync(arg('--identity')||path.join(ROOT,'pipeline/output/identity-2026-12-06.json'),'utf8'));
var providers=JSON.parse(fs.readFileSync(path.join(ROOT,'pipeline/identity/providers.json'),'utf8')).providers;
var fallbacks=JSON.parse(fs.readFileSync(path.join(ROOT,'pipeline/identity/name-fallbacks.json'),'utf8')).names;
var allow=JSON.parse(fs.readFileSync(path.join(ROOT,'pipeline/identity/unknown-allowlist.json'),'utf8')).names;
var overrides=JSON.parse(fs.readFileSync(path.join(ROOT,'pipeline/identity/display-overrides.json'),'utf8'));
var names={};for(const c in data.data)for(const d in data.data[c])for(const m of data.data[c][d]||[])if(m.name)names[m.name]=1;
var fail=0;function ok(n,c){console.log(n,c?'OK':'FAIL');if(!c)fail++}
ok('total/names set',id.total===Object.keys(names).length&&id.items.length===id.total);
ok('item names set',id.items.every(m=>names[m.name])&&Object.keys(names).every(n=>id.items.some(m=>m.name===n)));
ok('status sum',id.counts.resolved+id.counts.fallback+id.counts.unknown===id.total);
ok('unknown allowlist',id.counts.unknown===allow.length&&id.items.filter(m=>m.identityStatus==='unknown').every(m=>allow.some(a=>a.name===m.name)));
ok('domestic counts',id.domesticAny===229&&id.domesticProvider===221&&id.domesticNameFallback===8&&id.textDomestic===133);
ok('providers 60/24',providers.length===60&&providers.filter(p=>p.isDomestic).length===24);
ok('six providers', ['Zeroone-ai','Opengvlab','Openbmb','Kwaikat','Synlan','Pixverse'].every(r=>providers.some(p=>p.raw.toLowerCase()===r.toLowerCase()&&p.isDomestic)));
ok('name fallback 50',fallbacks.length===50);
ok('display no hyphen',id.items.every(m=>m.displayName&&m.displayName.charAt(0)!=='-'));
ok('display override',Object.keys(overrides).every(n=>overrides[n]&&id.items.some(m=>m.name===n&&m.displayName===overrides[n])));
var focus=['MiniMax-M4','MiniMax-M3','MiniMax H3','MiniMax H3-Image','GLM-4.7','GLM-4 (0520)','Yi Lightning','InternLM2.5 20B Chat','ChatGLM3 6B','Hy3','Yi Vision','InternVL2 26B','MiniCPM-V 2.6','KAT-Coder-Pro V1','Spark-X2.6','PixVerse V5.6'];
ok('focus present',focus.every(n=>id.items.some(m=>m.name===n)));
var mm=id.items.filter(m=>m.name==='MiniMax-M4')[0];ok('MiniMax M4',mm&&mm.displayName==='MiniMax M4'&&mm.isDomestic);
if(fail)process.exit(1);console.log('OK identity');
