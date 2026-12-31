#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v2.12 frontier workflow 静态契约 + 本地等价验证（只读/临时目录，不写工作区）。
无 gh/token 时不伪造 workflow_dispatch；--check-actions 只读 GitHub 公共 API 报告真实状态。
"""
import argparse, datetime, json, os, re, shutil, subprocess, sys, tempfile, urllib.request
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BJ = datetime.timezone(datetime.timedelta(hours=8))

def read(p): return open(os.path.join(ROOT, p), encoding='utf-8').read()

def static_checks():
    out = []
    def add(name, cond, detail=''):
        out.append({'name': name, 'ok': bool(cond), 'detail': '' if cond else detail})
    fa = read('.github/workflows/frontier-auto.yml')
    fp = read('.github/workflows/frontier-publish.yml')
    ud = read('.github/workflows/update-data.yml')
    add('auto signals nonfatal', 'set +e' in fa and 'SIGNALS_PATH' in fa and 'signals 分支不可用' in fa and 'exit 0' in fa)
    add('auto signals token extraheader', 'extraheader' in fa and 'https://x-access-token' not in fa)
    add('auto candidates both commit paths', fa.count('pipeline/frontier_candidates.json') >= 3 and 'FILES="pipeline/frontier.approved.json miniprogram/data/frontier.js pipeline/frontier_auto_state.json pipeline/frontier_candidates.json"' in fa)
    add('auto push retries', 'state push failed after retries' in fa)
    add('publish merges candidates', 'mergeIntoRankings' in fp and 'candidates_changed' in fp and 'any_changed' in fp)
    add('publish data concurrency shared', 'group: data-branch-publish' in fp and 'group: data-branch-publish' in ud)
    add('update-data preserves candidates', 'prev.frontierCandidates' in ud)
    sync = read('miniprogram/cloudfunctions/syncRankings/index.js')
    add('sync candidate revision/fail-closed', 'validFrontierCandidates' in sync and 'frontierCandidatesRevision' in sync and '恢复云端旧候选失败' in sync)
    add('getRankings candidate revision', 'frontierCandidatesRevision' in read('miniprogram/cloudfunctions/getRankings/index.js'))
    add('client radar source candidate', 'getLeadCandidates' in read('miniprogram/utils/frontier-source.js'))
    add('frontier radar segment', 'data-segment="radar"' in read('miniprogram/pages/frontier/frontier.wxml'))
    add('v2.15 auto timeout 15m', bool(re.search(r'timeout-minutes:\s*15', fa)))
    add('v2.15 safety env passthrough', 'FRONTIER_SAFETY_AUTO' in fa and 'vars.FRONTIER_SAFETY_AUTO' in fa)
    add('v2.15 fixtures present', os.path.exists(os.path.join(ROOT, 'pipeline', 'fixtures', 'v2.15', 'google.xml')) and os.path.exists(os.path.join(ROOT, 'pipeline', 'fixtures', 'v2.15', 'openai.xml')))
    return out

def check_actions(limit=8):
    res = {'checkedAt': datetime.datetime.now(BJ).isoformat(timespec='seconds'), 'repo': 'zzzl0805/ai-model-rankings'}
    def api(url):
        req = urllib.request.Request(url, headers={'User-Agent': 'ai-model-rankings-verify/2.12', 'Accept': 'application/vnd.github+json'})
        with urllib.request.urlopen(req, timeout=15) as r:
            return json.loads(r.read().decode('utf-8'))
    try:
        head = api('https://api.github.com/repos/zzzl0805/ai-model-rankings/commits/main')
        head_sha = head.get('sha', '')
        head_time = (head.get('commit') or {}).get('committer', {}).get('date', '')
        res['head'] = {'sha': head_sha, 'committedAt': head_time}
        for wf in ('frontier-auto.yml', 'frontier-publish.yml'):
            runs = api('https://api.github.com/repos/zzzl0805/ai-model-rankings/actions/workflows/%s/runs?branch=main&per_page=%d' % (wf, limit)).get('workflow_runs', [])
            res[wf] = []
            for r in runs[:5]:
                res[wf].append({'id': r.get('run_number'), 'event': r.get('event'), 'status': r.get('status'), 'conclusion': r.get('conclusion'), 'createdAt': r.get('created_at'), 'headSha': (r.get('head_sha') or '')[:12], 'url': r.get('html_url')})
        auto_runs = res.get('frontier-auto.yml', [])
        if not auto_runs:
            res['status'] = 'no_runs'
        else:
            latest = auto_runs[0]
            res['latest'] = latest
            if latest.get('conclusion') != 'success' and latest.get('conclusion') != 'failure':
                res['status'] = 'pending_or_running'
            elif latest.get('conclusion') == 'failure':
                res['status'] = 'latest_failed'
            else:
                # run push 新 commit 后 HEAD 会前移：用 run 时间 >= HEAD 提交时间近似“已覆盖当前代码”
                try:
                    rt = datetime.datetime.fromisoformat(latest['createdAt'].replace('Z', '+00:00'))
                    ht = datetime.datetime.fromisoformat(head_time.replace('Z', '+00:00'))
                    res['status'] = 'verified_after_head' if rt >= ht else 'latest_success_before_head_pending_new_run'
                except Exception:
                    res['status'] = 'latest_success_head_relation_unknown'
        res['ok'] = True
    except Exception as e:
        res['ok'] = False
        res['status'] = 'api_unavailable'
        res['error'] = re.sub(r'https?://\S+', '', str(e))[:160]
    return res

def local_sim():
    checks = static_checks()
    # 固定时钟：与 fixtures 日期（2026-12-08..22）和 lead observedAt 对齐，不随墙上时间漂移
    today = '2026-12-27'
    fixed_obs = '2026-12-27T12:00:00+08:00'
    with tempfile.TemporaryDirectory() as td:
        fx = os.path.join(td, 'fixtures'); os.makedirs(fx)
        for d in ('v2.7', 'v2.11', 'v2.12'):
            src = os.path.join(ROOT, 'pipeline', 'fixtures', d)
            for fn in os.listdir(src):
                shutil.copy(os.path.join(src, fn), os.path.join(fx, fn))
        lp = os.path.join(fx, 'lead-signals.json')
        ld = json.load(open(lp, encoding='utf-8'))
        ld['observedAt'] = fixed_obs
        json.dump(ld, open(lp, 'w', encoding='utf-8'), ensure_ascii=False)
        ap = os.path.join(td, 'approved.json'); st = os.path.join(td, 'state.json'); cp = os.path.join(td, 'candidates.json'); sp = os.path.join(td, 'frontier.js')
        shutil.copy(os.path.join(ROOT, 'pipeline/fixtures/v2.7/frontier_baseline.json'), ap)
        json.dump({'translations': {}, 'published': {}}, open(st, 'w'))
        env = dict(os.environ)
        r = subprocess.run([sys.executable, os.path.join(ROOT, 'pipeline/frontier_auto.py'), '--approved', ap, '--state', st, '--candidates-out', cp, '--seed-out', sp, '--fixtures-dir', fx, '--today', today], cwd=ROOT, env=env, capture_output=True, text=True)
        sim = {'exit': r.returncode, 'stderr': r.stderr[-300:]}
        if r.returncode == 0:
            pool = json.load(open(cp, encoding='utf-8'))
            sim['candidatesSchema'] = pool.get('schemaVersion')
            sim['candidateSummary'] = pool.get('summary')
            sim['sources'] = {s['id']: {'ok': s['ok'], 'skipped': s['skipped'], 'count': s['count']} for s in pool.get('sources', [])}
            gate = subprocess.run(['node', os.path.join(ROOT, 'scripts/check_frontier.js'), '--phase=c', '--approved', ap, '--seed', sp], cwd=ROOT, capture_output=True, text=True)
            sim['gate'] = {'exit': gate.returncode, 'tail': (gate.stdout + gate.stderr)[-200:]}
            node = r'''
const fs=require('fs');
const fc=require('./scripts/lib/frontier-candidates.js');
const doc=JSON.parse(fs.readFileSync(process.argv[1],'utf8')); doc.generatedAt='2026-12-27T13:00:00+08:00';
const base=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const approved=JSON.parse(fs.readFileSync(process.argv[3],'utf8'));
const p1=fc.buildClientPayload(doc);
const doc2=JSON.parse(JSON.stringify(doc)); doc2.generatedAt='2026-12-27T14:00:00+08:00';
const p2=fc.buildClientPayload(doc2);
const res=fc.mergeIntoRankings(JSON.parse(JSON.stringify(base)), approved, doc);
console.log(JSON.stringify({valid:!!p1&&fc.validClientPayload(p1),revisionStable:!!p1&&!!p2&&p1.revision===p2.revision,mergeChanged:res.changed,changedFrontier:res.changedFrontier,changedCandidates:res.changedCandidates,frontierRevisionUnchanged:!res.base.frontier||res.base.frontier.frontierRevision===base.frontierRevision,officialCount:(doc.summary&&doc.summary.official)||0}));
'''
            sim_node = subprocess.run(['node', '-e', node, cp, os.path.join(td, 'approved.json'), os.path.join(td, 'approved.json')], cwd=ROOT, capture_output=True, text=True)
            try:
                sim['merge'] = json.loads(sim_node.stdout.strip().split('\n')[-1])
            except Exception:
                sim['merge'] = {'error': (sim_node.stderr or sim_node.stdout)[-200:]}
        return {'checks': checks, 'simulation': sim}

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--check-actions', action='store_true')
    ap.add_argument('--json', action='store_true')
    args = ap.parse_args()
    if args.check_actions:
        res = check_actions()
        print(json.dumps(res, ensure_ascii=False, indent=2))
        return 0 if res.get('ok') else 0  # API 不可用不算本地失败；状态字段明确 api_unavailable
    res = local_sim()
    failed = [c['name'] for c in res['checks'] if not c['ok']]
    sim = res['simulation']
    if sim.get('exit') != 0 or (sim.get('gate') or {}).get('exit') != 0:
        failed.append('local_sim')
    m = sim.get('merge') or {}
    if m.get('valid') is not True or m.get('revisionStable') is not True or m.get('frontierRevisionUnchanged') is not True or m.get('mergeChanged') is not True or not (m.get('officialCount', 0) > 0):
        failed.append('merge_semantics')
    print('== static checks ==')
    for c in res['checks']:
        print(('ok   ' if c['ok'] else 'FAIL ') + c['name'] + ((' ' + c['detail']) if c['detail'] else ''))
    print('== local simulation ==')
    print(json.dumps(sim, ensure_ascii=False, indent=2))
    if failed:
        print('FRONTIER_WORKFLOW_VERIFY_FAILED', failed); return 1
    print('FRONTIER_WORKFLOW_VERIFY_OK')
    return 0

if __name__ == '__main__':
    sys.exit(main())
