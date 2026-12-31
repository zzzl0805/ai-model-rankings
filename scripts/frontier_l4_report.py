#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v2.12 L4 前沿复盘报告（只读、确定性、不编造订阅数据、不含 URL/secrets）。"""
import argparse, datetime, json, os, re, sys, urllib.request
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BJ = datetime.timezone(datetime.timedelta(hours=8))
FORBIDDEN = re.compile(r'https?://|x-access-token|api[_-]?key|password|token\s*[:=]', re.I)

def load(p, d=None):
    try: return json.load(open(p, encoding='utf-8'))
    except Exception: return d

def sanitize(s):
    return re.sub(r'https?://\S+', '[url-redacted]', str(s or ''))[:160]

def build(today, api=False):
    ap = os.path.join(ROOT, 'pipeline/frontier.approved.json')
    stp = os.path.join(ROOT, 'pipeline/frontier_auto_state.json')
    cp = os.path.join(ROOT, 'pipeline/frontier_candidates.json')
    approved = load(ap, {}) or {}
    state = load(stp, {}) or {}
    cand = load(cp, None)
    events = approved.get('events') or []
    products = approved.get('products') or []
    src_counts = {}
    for e in events:
        vl = e.get('verificationLog') or {}
        host = ''
        m = re.match(r'https?://([^/]+)', str(vl.get('sourceUrl') or ''))
        if m: host = m.group(1)
        label = host or str((e.get('evidenceSource') or {}).get('name') or 'unknown')
        src_counts[label] = src_counts.get(label, 0) + 1
    sources = []
    for s in (state.get('sources') or []):
        sources.append({'id': s.get('id'), 'required': bool(s.get('required')), 'ok': bool(s.get('ok')), 'count': int(s.get('count') or 0), 'skipped': bool(s.get('skipped')), 'error': sanitize(s.get('error'))})
    cand_info = {'present': isinstance(cand, dict)}
    if isinstance(cand, dict):
        sm = cand.get('summary') or {}
        cand_info.update({'schemaVersion': cand.get('schemaVersion'), 'generatedAt': cand.get('generatedAt'), 'official': sm.get('official', 0), 'platformCandidate': sm.get('platformCandidate', 0), 'leadOnly': sm.get('leadOnly', 0), 'leadMatched': sm.get('leadMatched', 0), 'platformMatched': sm.get('platformMatched', 0), 'leadSource': next(({'ok': bool(s.get('ok')), 'skipped': bool(s.get('skipped')), 'observedAt': s.get('observedAt', '')} for s in (cand.get('sources') or []) if s.get('id') == 'lead'), None)})
    wf = {'available': False, 'status': 'not_queried', 'runs': []}
    if api:
        try:
            req = urllib.request.Request('https://api.github.com/repos/zzzl0805/ai-model-rankings/actions/workflows/frontier-auto.yml/runs?branch=main&per_page=10', headers={'User-Agent': 'ai-model-rankings-l4/2.12', 'Accept': 'application/vnd.github+json'})
            with urllib.request.urlopen(req, timeout=8) as r:
                data = json.loads(r.read().decode('utf-8'))
            runs = data.get('workflow_runs') or []
            wf = {'available': True, 'status': 'ok', 'runs': [{'number': x.get('run_number'), 'event': x.get('event'), 'conclusion': x.get('conclusion'), 'createdAt': x.get('created_at')} for x in runs[:10]], 'successCount': sum(1 for x in runs if x.get('conclusion') == 'success'), 'failureCount': sum(1 for x in runs if x.get('conclusion') == 'failure')}
        except Exception as e:
            wf = {'available': False, 'status': 'api_unavailable', 'error': sanitize(e)}
    sel = state.get('selected') or []
    gaps = []
    gaps.append('订阅 dispatch 送达/失败/退订等指标在云端数据库与云函数日志中，本本地报告不可读，未编造；需云控制台/用户侧观测。')
    gaps.append('L4 复盘需连续 14 天：候选池 official/platform/lead 数量、DeepMind/Mistral/Seed 新发布命中、required/optional 源成功率、lead 是否 0 次进入 approved/seed、订阅仅在真实 frontierRevision 变化时触发。')
    if not wf.get('available'):
        gaps.append('GitHub Actions 运行历史未读取（--api 未启用或 API 不可用）；真实 workflow 是否覆盖当前 HEAD 需另查。')
    rep = {
        'schemaVersion': '1.0', 'date': today,
        'content': {'frontierRevision': approved.get('frontierRevision', ''), 'contentDate': (approved.get('frontierRevision', '').split(':')[1] if ':' in str(approved.get('frontierRevision', '')) else ''), 'events': len(events), 'products': len(products), 'sourceCounts': src_counts, 'contentKinds': {k: sum(1 for e in events if (e.get('contentKind') or 'model_release') == k) for k in ('model_release', 'research', 'product_update', 'safety_policy')}},
        'state': {'lastRun': state.get('lastRun', ''), 'changed': state.get('changed'), 'reason': state.get('reason', ''), 'safetyAuto': bool(state.get('safetyAuto')), 'slotValidationFailed': state.get('reason') == 'slot_validation_failed', 'sources': sources, 'selected': [{'eventId': x.get('eventId'), 'source': x.get('source'), 'lens': x.get('lens'), 'contentKind': x.get('contentKind') or 'model_release'} for x in sel], 'publishedCount': len(state.get('published') or {}), 'fallbackEvents': len(state.get('fallbackEvents') or []), 'translations': len(state.get('translations') or {})},
        'candidates': cand_info,
        'workflow': wf,
        'gaps': gaps,
        'nextReview': '14 天后复核：候选池覆盖、官方新发布数、源成功率、订阅触发；若 7 天无新官方发布评估继续扩源或线索 UI。',
    }
    return rep

def to_md(r):
    lines = ['# 前沿 L4 复盘（%s）' % r['date'], '', '> 自动生成：`python3 scripts/frontier_l4_report.py --today %s`；只读本地可观测数据，不编造订阅数据，不含 URL/凭证。' % r['date'], '']
    c = r['content']; lines += ['## 内容', '', '- frontierRevision：`%s`' % c.get('frontierRevision', ''), '- 事件：%s 条；产品：%s 条；来源分布：%s；内容类型：%s' % (c.get('events'), c.get('products'), json.dumps(c.get('sourceCounts') or {}, ensure_ascii=False), json.dumps(c.get('contentKinds') or {}, ensure_ascii=False)), '']
    s = r['state']; lines += ['## 数据管道状态', '', '- 最近运行：%s；changed=%s；reason=%s；safetyAuto=%s；slotValidationFailed=%s' % (s.get('lastRun'), s.get('changed'), s.get('reason') or '-', s.get('safetyAuto'), s.get('slotValidationFailed')), '- 已发布记录：%s；fallback：%s；翻译缓存：%s' % (s.get('publishedCount'), s.get('fallbackEvents'), s.get('translations')), '']
    if s.get('sources'):
        lines += ['| 源 | required | ok | count | skipped | error |', '|---|---|---|---|---|---|']
        for x in s['sources']:
            lines.append('| %s | %s | %s | %s | %s | %s |' % (x.get('id'), x.get('required'), x.get('ok'), x.get('count'), x.get('skipped'), x.get('error') or ''))
        lines.append('')
    ca = r['candidates']; lines += ['## 候选池（线索雷达）', '', '- 存在：%s；schema：%s；生成：%s' % (ca.get('present'), ca.get('schemaVersion'), ca.get('generatedAt')), '- official %s / platformCandidate %s / leadOnly %s / leadMatched(official) %s / platformMatched %s' % (ca.get('official'), ca.get('platformCandidate'), ca.get('leadOnly'), ca.get('leadMatched'), ca.get('platformMatched')), '- lead 源：%s' % json.dumps(ca.get('leadSource'), ensure_ascii=False), '']
    w = r['workflow']; lines += ['## Workflow', '', '- API 可用：%s；状态：%s' % (w.get('available'), w.get('status')), '']
    if w.get('runs'):
        lines += ['| # | event | conclusion | createdAt |', '|---|---|---|---|']
        for x in w['runs'][:10]: lines.append('| %s | %s | %s | %s |' % (x.get('number'), x.get('event'), x.get('conclusion'), x.get('createdAt')))
        lines.append('')
    lines += ['## 缺口与下一步', ''] + ['- ' + g for g in r.get('gaps', [])] + ['', '## 14 天复盘清单', '', r.get('nextReview', ''), '']
    return '\n'.join(lines)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--today', default=datetime.datetime.now(BJ).strftime('%Y-%m-%d'))
    ap.add_argument('--api', action='store_true')
    ap.add_argument('--out-json', default=os.path.join(ROOT, 'reports/frontier_l4.json'))
    ap.add_argument('--out-md', default=os.path.join(ROOT, 'docs/ops/frontier-l4-review.md'))
    args = ap.parse_args()
    rep = build(args.today, args.api)
    text = json.dumps(rep, ensure_ascii=False, indent=2) + '\n'
    if FORBIDDEN.search(text) or FORBIDDEN.search(to_md(rep)):
        sys.exit('L4 report contains forbidden secret/url pattern')
    os.makedirs(os.path.dirname(args.out_json), exist_ok=True)
    os.makedirs(os.path.dirname(args.out_md), exist_ok=True)
    open(args.out_json, 'w', encoding='utf-8').write(text)
    open(args.out_md, 'w', encoding='utf-8').write(to_md(rep))
    print('FRONTIER_L4_OK', args.out_json, args.out_md)

if __name__ == '__main__':
    main()
