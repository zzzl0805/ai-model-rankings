#!/usr/bin/env python3
# -*- coding: utf-8 -*-
import json, os, subprocess, sys, tempfile
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
fails = []
def ok(n, c, d=''):
    if c: print('ok', n)
    else: fails.append(n); print('FAIL', n, d)
with tempfile.TemporaryDirectory() as td:
    j1=os.path.join(td,'r1.json'); m1=os.path.join(td,'r1.md'); j2=os.path.join(td,'r2.json'); m2=os.path.join(td,'r2.md')
    cmd=['python3',os.path.join(ROOT,'scripts/frontier_l4_report.py'),'--today','2026-12-27']
    r=subprocess.run(cmd+['--out-json',j1,'--out-md',m1],cwd=ROOT,capture_output=True,text=True)
    ok('l4 exits 0',r.returncode==0,r.stderr[-200:])
    rep=json.load(open(j1,encoding='utf-8'))
    ok('l4 fields',rep.get('date')=='2026-12-27' and 'content' in rep and 'state' in rep and rep.get('candidates',{}).get('present') is not None and 'contentKinds' in rep.get('content',{}) and 'slotValidationFailed' in rep.get('state',{}))
    ok('l4 no secrets/urls', ('http://' not in open(j1).read() and 'https://' not in open(j1).read() and 'secret' not in open(m1).read().lower().replace('不编造','')))
    ok('l4 gap mentions dispatch unavailable', any('订阅' in g for g in rep.get('gaps',[])))
    ok('l4 workflow not faked', rep.get('workflow',{}).get('status')=='not_queried' and rep['workflow'].get('available') is False)
    r2=subprocess.run(cmd+['--out-json',j2,'--out-md',m2],cwd=ROOT,capture_output=True,text=True)
    ok('l4 deterministic', r2.returncode==0 and open(j1).read()==open(j2).read() and open(m1).read()==open(m2).read())
print('FRONTIER_L4_CHECK_OK' if not fails else 'FRONTIER_L4_CHECK_FAILED %s' % fails)
sys.exit(1 if fails else 0)
