#!/usr/bin/env python3
# -*- coding: utf-8 -*-
import importlib.util, json, os, sys, tempfile, subprocess
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def loadm(n,p):
    s=importlib.util.spec_from_file_location(n,p); m=importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
si=loadm('si',os.path.join(ROOT,'pipeline','strategy_input.py'))
ls=loadm('ls',os.path.join(ROOT,'pipeline','llm_strategy.py'))
rules=json.load(open(os.path.join(ROOT,'pipeline','llm_rules.json'),encoding='utf-8'))
fails=[]
def ok(n,c,d=''):
    if not c: fails.append(n); print('FAIL',n,d)
    else: print('ok',n)

# 1 forbidden key / sentinel
hits=si.scan_forbidden({'report':{'uv':1},'raw_query':'张三 13800138000','openid':'o_sentinel'})
ok('forbidden key scan', len(hits)>=2, str(hits))
# 2 PII value scan
dto={'report':{'date':'2026-12-19','uv':3,'searchStatus':'no_data'},'sources':[],'actions':[],'pages':[{'slug':'gpt-6-astra','title':'OpenAI-6 Astra 排名与价格'},{'slug':'x','title':'联系 13800138000'}],'policy':{},'outcomesSummary':{'total':0,'measured':0,'byAction':{}},'previousProposal':None,'domains':['content_gap']}
ok('pii phone detected', len(si.scan_pii(dto))>=1, str(si.scan_pii(dto)))
# clean dto for validation
dto2=json.loads(json.dumps(dto)); dto2['pages']=[{'slug':'gpt-6-astra','title':'OpenAI-6 Astra 排名与价格'}]
# 3 validate mock valid
raw=ls.mock_proposal(dto2); cleaned,errs=ls.validate_proposal(raw,dto2,rules)
ok('mock proposal valid', cleaned is not None and cleaned['summaryZh'], str(errs))
# 4 evidenceRefs empty -> invalid / summary required
bad=json.loads(json.dumps(raw)); bad['themes'][0]['evidenceRefs']=[]; bad['summaryZh']=''
cleaned,errs=ls.validate_proposal(bad,dto2,rules)
ok('empty evidence/summary rejected', cleaned is None, str(errs))
# 5 ungrounded number in summary
bad=json.loads(json.dumps(raw)); bad['summaryZh']='本周 UV 999，增长 888%'
cleaned,errs=ls.validate_proposal(bad,dto2,rules)
ok('ungrounded number drops', cleaned is None, str(errs))
# 6 banned word
bad=json.loads(json.dumps(raw)); bad['opportunities'][0]['title']='顶级第一模型'; bad['themes']=[]; bad['experiments']=[]
cleaned,errs=ls.validate_proposal(bad,dto2,rules)
ok('banned word drops item', cleaned is None or cleaned['opportunities']==[], str(errs))
# 7 evidence pointer outside / previous
ok('pointer previous rejected', ls.resolve_pointer({'previousProposal':{'x':1}}, '/previousProposal/x')[1] is False)
ok('pointer valid', ls.resolve_pointer(dto2,'/report/uv')[0]==3)
# 8 main disabled keeps last-good unchanged
tmp=tempfile.mkdtemp(); inp=os.path.join(tmp,'in.json'); out=os.path.join(tmp,'prop.json'); md=os.path.join(tmp,'prop.md'); arch=os.path.join(tmp,'arch'); run=os.path.join(tmp,'run.json')
json.dump({'status':'ok','reason':'','inputTruncated':False,'inputDigest':'abc','dto':dto2},open(inp,'w'))
env=dict(os.environ); env.pop('LLM_ENABLED',None)
r=subprocess.run([sys.executable,os.path.join(ROOT,'pipeline','llm_strategy.py'),'--input',inp,'--out-json',out,'--out-md',md,'--archive-dir',arch,'--run-status',run],capture_output=True,text=True,env=env)
ok('disabled zero call no proposal', r.returncode==0 and json.load(open(run))['status']=='disabled' and not os.path.exists(out), r.stdout+r.stderr)
# 9 mock ok writes last-good+archive
r=subprocess.run([sys.executable,os.path.join(ROOT,'pipeline','llm_strategy.py'),'--input',inp,'--mock','--out-json',out,'--out-md',md,'--archive-dir',arch,'--run-status',run],capture_output=True,text=True)
ok('mock ok writes proposal', r.returncode==0 and os.path.exists(out) and os.path.exists(md) and len(os.listdir(arch))==2, r.stdout+r.stderr)
before=open(out).read()
# 10 degraded keeps last-good
env2=dict(os.environ); env2['LLM_ENABLED']='1'; env2.pop('LLM_API_KEY',None)
r=subprocess.run([sys.executable,os.path.join(ROOT,'pipeline','llm_strategy.py'),'--input',inp,'--out-json',out,'--out-md',md,'--archive-dir',arch,'--run-status',run],capture_output=True,text=True,env=env2)
ok('missing config disabled keeps last-good', r.returncode==0 and open(out).read()==before and json.load(open(run))['status']=='disabled', r.stdout)
# 11 input truncation deterministic
big={'report':{'date':'2026-12-19','uv':1,'searchStatus':'ok'},'sources':[],'actions':[],'pages':[{'slug':'p%03d'%i,'title':'T%d'%i} for i in range(80)],'policy':{},'outcomesSummary':{'total':0,'measured':0,'byAction':{}},'previousProposal':None,'domains':['content_gap']}
d,tr=si.build_dto({}, {'actions':[]}, {'entries':[]}, {'models':[{'slug':p['slug'],'title':p['title']} for p in big['pages']]}, {}, {}, {})
ok('pages capped 40', len(d['pages'])==40 and tr is True)
# 12 date-like digits allowed, phone blocked
ok('date digits allowed', si.scan_pii({'t':'kling-4-0-20261103'})==[])
ok('phone blocked', len(si.scan_pii({'t':'138-0013-8000'}))>0)
if fails: print('FAILED',len(fails)); sys.exit(1)
print('ALL OK')
