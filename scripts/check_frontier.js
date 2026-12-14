#!/usr/bin/env node
/* v2.0 前沿 walking skeleton 门禁 */
'use strict';
const fs=require('fs'), path=require('path');
const ROOT=path.resolve(__dirname,'..');
const MP=path.join(ROOT,'miniprogram');
const APPR=path.join(ROOT,'pipeline','frontier.approved.json');
const LOCAL=path.join(MP,'data','frontier.js');
const APP=path.join(MP,'app.json');
const EVENT=path.join(MP,'package-frontier','pages','event','event.wxml');
const FRONTIER=path.join(MP,'pages','frontier','frontier.wxml');
let fail=0;
function ok(m){console.log('OK   '+m)}
function bad(m){fail++;console.error('FAIL '+m)}
function assert(c,m){c?ok(m):bad(m)}
const d=JSON.parse(fs.readFileSync(APPR,'utf8'));
const local=require(LOCAL);
assert(d.events.length===5,'5 events');
assert(d.products.length===5,'5 products');
assert(JSON.stringify(d)===JSON.stringify(local),'approved = local seed');
assert(d.contentHash && d.contentHash.length>=16,'contentHash');
assert(d.categories.length===6,'6 categories');
const hold=d.events.filter(e=>e.contentStatus!=='verified');
assert(hold.length===0,'no HOLD in feed');
let fieldsOk=true, layersOk=true;
d.events.forEach(e=>{
  ['id','title','summaryZh','whyZh','publishedAt','firstReportedAt','verifiedAt','cnAvailability','price','license','engineerNotes','investorNotes','evidenceSource','contentStatus'].forEach(k=>{if(!(k in e)){fieldsOk=false;bad('event missing '+k+': '+(e.id||''))}});
  if(!e.engineerNotes||!e.investorNotes){layersOk=false;bad('event layers missing: '+(e.id||''))}
  if(/某模型|某产品|示例/.test(e.title||'')) bad('placeholder title: '+e.title);
});
assert(fieldsOk,'event fields');
assert(layersOk,'event three layers');
d.products.forEach(p=>{
  ['id','name','vendor','type','category','cnAvailability','price','license','introZh','engineerNotes','investorNotes','evidenceSource'].forEach(k=>{if(!(k in p)){bad('product missing '+k+': '+(p.id||''))}});
});
const app=JSON.parse(fs.readFileSync(APP,'utf8'));
const tabs=(app.tabBar&&app.tabBar.list)||[];
assert(tabs.length===4,'4 tabs');
assert(tabs[0].pagePath==='pages/frontier/frontier','frontier first tab');
assert(tabs.map(x=>x.text).join(',')==='前沿,排行,选型,我的','tab labels');
const sub=(app.subpackages||[]).filter(s=>s.root==='package-frontier')[0];
assert(sub && sub.pages.length===4,'package-frontier 4 pages');
assert(app.preloadRule && app.preloadRule['pages/frontier/frontier'],'frontier preload');
const ev=fs.readFileSync(EVENT,'utf8');
const fr=fs.readFileSync(FRONTIER,'utf8');
assert(ev.indexOf('不构成投资建议')>=0,'investor disclaimer');
assert(ev.indexOf('复制引用')>=0,'copy citation');
assert(fr.indexOf('前沿雷达')>=0,'frontier page');
if(fail){console.error('\nFRONTIER_CHECK_FAILED '+fail);process.exit(1)}
console.log('\nFRONTIER_CHECK_OK events='+d.events.length+' products='+d.products.length);
