#!/usr/bin/env python3
import importlib.util, os, sys
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def loadm(name,path):
    spec=importlib.util.spec_from_file_location(name,path); m=importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m
go=loadm('go',os.path.join(ROOT,'pipeline','growth_outcomes.py'))
gc=loadm('gc',os.path.join(ROOT,'pipeline','growth_calibrate.py'))
fails=[]
def ok(n,c,d=''):
    if not c: fails.append(n); print('FAIL',n,d)
    else: print('ok',n)
# outcomes: new auto action recorded pending; non-auto skipped
act={"actions":[{"query":"GPT-6.3 Astra","canonicalKey":"gpt63astra","action":"rewrite_title","reason":"low_ctr","autoApplicable":True,"sources":["search_daily"]},{"query":"X","canonicalKey":"x","action":"monitor","autoApplicable":False}]}
out=go.update(act,{"entries":[]},{},'2026-12-20')
ok('auto action recorded',len(out['actions'])==1 and out['actions'][0]['status']=='pending')
# measured after search data arrives
sd={"entries":[{"date":"2026-12-20","status":"ok","queries":[{"query":"gpt-6.3 astra","impressions":100,"clicks":1,"ctr":0.01}]},{"date":"2026-12-22","status":"ok","queries":[{"query":"gpt-6.3 astra","impressions":200,"clicks":8,"ctr":0.04}]}]}
out=go.update({"actions":[]},sd,out,'2026-12-22')
a=out['actions'][0]
ok('measured effect',a['status']=='measured' and a['effect']['delta']>0 and a['before']['impressions']==100 and a['after']['impressions']==200,str(a))
# calibration insufficient samples -> keep
pol={"blend":{"search":0.5,"external":0.5},"actionBoosts":{"create_page":20,"rewrite_title":10},"limits":{"maxDailyChangeRatio":0.05,"minSamplesForCalibration":5},"history":[]}
p2,diff=gc.calibrate(pol,out,'2026-12-22')
ok('insufficient samples keep',diff['changed'] is False and p2['actionBoosts']['rewrite_title']==10,str(diff))
# enough samples positive -> +5% capped (10 -> 11)
out2={"actions":[{"action":"rewrite_title","status":"measured","effect":{"delta":1.0}} for _ in range(5)]}
p3,diff=gc.calibrate(pol,out2,'2026-12-22')
ok('positive calibrates within cap',p3['actionBoosts']['rewrite_title']==11 and diff['changed'] is True and p3['actionBoosts']['rewrite_title']<=10*1.05+0.6,str(diff))
out3={"actions":[{"action":"rewrite_title","status":"measured","effect":{"delta":-1.0}} for _ in range(5)]}
p4,diff=gc.calibrate(pol,out3,'2026-12-22')
ok('negative calibrates down',p4['actionBoosts']['rewrite_title']==9,str(p4['actionBoosts']))
if fails: print('FAILED',len(fails)); sys.exit(1)
print('ALL OK')
