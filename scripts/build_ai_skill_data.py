#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v2.13 构建微信小微 SKILL 离线数据快照（只读公开榜单 + 官方前沿）。
严格输入：data 分支构建版 rankings.json（含 categories/dimensions/price）+ frontier.approved.json；
默认联网读取 data 分支；失败/原始 schema/过期默认 fail closed。测试用 --input 固定 fixture + --today/--generated-at。
"""
import argparse, datetime, hashlib, json, os, re, sys, urllib.request
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BJ = datetime.timezone(datetime.timedelta(hours=8))
DATA_URL = 'https://raw.githubusercontent.com/zzzl0805/ai-model-rankings/data/rankings.json'
OUT_DEFAULT = os.path.join(ROOT, 'miniprogram/package-ai/skills/model-rank/data/skill-data.js')

DOMESTIC = {'deepseek', 'qwen', 'alibaba', 'aliyun', 'alibaba cloud', 'moonshot', 'moonshot ai', 'kimi', 'zhipu', 'z.ai', 'zai', 'minimax', 'bytedance', 'byte dance', 'tencent', 'baidu', '01ai', 'stepfun', 'kuaishou', 'kling', 'meituan', 'xiaomi', 'ant-group', 'ant group', 'alibaba-cloud'}
PROVIDER_DISPLAY = {'openai': 'OpenAI', 'openai ': 'OpenAI', 'google': 'Google', 'anthropic': 'Anthropic', 'deepseek': 'DeepSeek', 'qwen': 'Alibaba', 'alibaba': 'Alibaba', 'meta': 'Meta', 'xai': 'xAI', 'x.ai': 'xAI', 'mistral': 'Mistral AI', 'moonshot': 'Moonshot AI', 'moonshot ai': 'Moonshot AI', 'zhipu': 'Zhipu', 'z.ai': 'Zhipu', 'zai': 'Zhipu', 'minimax': 'MiniMax', 'bytedance': 'ByteDance', 'bytedance seed': 'ByteDance', 'tencent': 'Tencent', 'baidu': 'Baidu'}
BANNED = re.compile(r'最强|第一|唯一|最佳|最便宜|推荐|领先|顶级|最先进|首个|首款|颠覆|必看|世界级|top-tier|leading|No\.1|number one|most capable|state-of-the-art|state of the art|\bSOTA\b|\bbest\b|下载|安装|免费下载|加微信|联系方式|稳赚|https?://|www\.', re.I)

def clean(s, n=120):
    s = re.sub(r'<[^>]+>', ' ', str(s or ''))
    s = re.sub(r'\s+', ' ', s).strip()
    s = s.replace('\u2011', '-').replace('\u2010', '-').replace('\u2013', '-').replace('\u2014', '-')
    return s[:n]

def san_model(name):
    """GPT/ChatGPT -> OpenAI；保留 (High)/(Max) 等括号变体；不产生 GPT 字面。"""
    s = clean(name)
    s = re.sub(r'OpenAI\s+GPT-', 'OpenAI-', s, flags=re.I)
    s = re.sub(r'ChatGPT', 'OpenAI', s, flags=re.I)
    s = re.sub(r'\bGPT[-\s]?(?=[0-9A-Za-z])', 'OpenAI-', s, flags=re.I)
    s = re.sub(r'\bGPT\b', 'OpenAI', s, flags=re.I)
    s = re.sub(r'OpenAI\s+OpenAI', 'OpenAI', s, flags=re.I)
    s = re.sub(r'OpenAI-OpenAI', 'OpenAI', s, flags=re.I)
    s = re.sub(r'gpt|chatgpt', 'OpenAI', s, flags=re.I)
    return s.strip()

def provider_norm(p):
    raw = clean(p, 60)
    key = raw.lower().strip()
    disp = PROVIDER_DISPLAY.get(key, raw)
    if not key:
        return '', 'unknown'
    grp = 'cn' if (key in DOMESTIC or disp in {'DeepSeek', 'Alibaba', 'Moonshot AI', 'Zhipu', 'MiniMax', 'ByteDance', 'Tencent', 'Baidu'}) else 'global'
    return disp, grp

def price_norm(rec):
    p = rec.get('price') if isinstance(rec.get('price'), dict) else None
    if not p:
        return {'known': False, 'free': False, 'source': '', 'currency': '', 'inputUSD': None, 'outputUSD': None, 'inputCNY': None, 'outputCNY': None}
    iu = p.get('input'); ou = p.get('output')
    ic = p.get('inputCNY'); oc = p.get('outputCNY')
    src = clean(p.get('source'), 40)
    cur = clean(p.get('currency'), 8)
    free = bool(re.search(r'免费|free', src, re.I)) or (isinstance(iu, (int, float)) and iu == 0 and isinstance(ou, (int, float)) and ou == 0 and bool(src))
    known = (isinstance(iu, (int, float)) and isinstance(ou, (int, float)) and (iu > 0 or ou > 0 or bool(src)))
    if not known and not free:
        return {'known': False, 'free': False, 'source': '', 'currency': '', 'inputUSD': None, 'outputUSD': None, 'inputCNY': None, 'outputCNY': None}
    return {'known': bool(known or free), 'free': free, 'source': src, 'currency': cur, 'inputUSD': iu if isinstance(iu, (int, float)) else None, 'outputUSD': ou if isinstance(ou, (int, float)) else None, 'inputCNY': ic if isinstance(ic, (int, float)) else None, 'outputCNY': oc if isinstance(oc, (int, float)) else None}

def compact_row(r, top_rank=None):
    name = san_model(r.get('name'))
    prov, grp = provider_norm(r.get('provider'))
    pr = price_norm(r)
    return {'rank': top_rank if top_rank is not None else int(r.get('rank') or 0), 'name': name, 'provider': prov, 'group': grp, 'elo': round(float(r.get('elo') or 0), 2), 'price': pr, 'context': clean(r.get('context'), 20), 'delta': int(r.get('delta') or 0)}

def median(vals):
    vals = sorted(v for v in vals if v is not None)
    return vals[len(vals) // 2] if vals else None

def load_rankings(args):
    if args.input:
        with open(args.input, encoding='utf-8') as f:
            data = json.load(f)
        src = args.input
    else:
        req = urllib.request.Request(DATA_URL, headers={'User-Agent': 'ai-model-rankings-skill/2.13'})
        with urllib.request.urlopen(req, timeout=30) as r:
            raw = r.read()
        data = json.loads(raw.decode('utf-8'))
        src = 'data-branch'
    if not isinstance(data, dict) or not isinstance(data.get('data'), dict) or not isinstance(data.get('categories'), list) or not isinstance(data.get('dimensions'), list):
        raise ValueError('enriched_schema_required')
    # reject raw pipeline schema: must have provider/price coverage in overall
    overall_total = overall_price = overall_provider = 0
    for cat in data['categories']:
        for r in ((data['data'].get(cat['id']) or {}).get('overall') or []):
            overall_total += 1
            if isinstance(r.get('price'), dict): overall_price += 1
            if r.get('provider'): overall_provider += 1
    if overall_total < 100 or overall_provider < overall_total * 0.5 or overall_price < overall_total * 0.2:
        raise ValueError('raw_or_incomplete_rankings_schema')
    last = str(data.get('lastUpdated') or '')
    try:
        d = datetime.datetime.strptime(last, '%Y-%m-%d').date()
        cut = (datetime.datetime.strptime(args.today, '%Y-%m-%d').date() - datetime.timedelta(days=args.max_age_days))
        if d < cut:
            if not args.allow_stale:
                raise ValueError('rankings_stale:%s' % last)
    except ValueError as e:
        if str(e).startswith('rankings_stale') and args.allow_stale:
            pass
        else:
            raise
    return data, src

def load_frontier(args):
    p = args.frontier
    if not os.path.exists(p):
        if args.allow_stale: return {'events': [], 'meta': {}}
        raise ValueError('frontier_missing')
    d = json.load(open(p, encoding='utf-8'))
    rev = str(d.get('frontierRevision') or '')
    evs = d.get('events') or []
    if len(evs) != 5 or not re.match(r'^2\.0\.1e:\d{4}-\d{2}-\d{2}\.\d+:[0-9a-f]{12}$', rev):
        raise ValueError('frontier_invalid')
    fdate = rev.split(':')[1][:10]
    try:
        fd = datetime.datetime.strptime(fdate, '%Y-%m-%d').date()
        cut = (datetime.datetime.strptime(args.today, '%Y-%m-%d').date() - datetime.timedelta(days=args.frontier_max_age_days))
        if fd < cut and not args.allow_stale:
            raise ValueError('frontier_stale:%s' % fdate)
    except ValueError as e:
        if str(e).startswith('frontier_stale') and args.allow_stale:
            pass
        else:
            raise
    out = []
    for e in evs:
        aud = e.get('audience') or []
        es = e.get('evidenceSource') or {}
        row = {
            'title': san_model(e.get('title') or ''),
            'summaryZh': san_model(e.get('summaryZh') or ''),
            'publishedAt': clean(e.get('publishedAt'), 10),
            'audience': [a for a in aud if a in ('generalist', 'engineer', 'investor')],
            'sourceName': clean(es.get('name') or '官方来源', 60),
            'claimType': clean(e.get('claimType') or 'fact', 20),
            'claimLabel': clean(e.get('claimLabel') or ('推断' if e.get('claimType') == 'inference' else ('叙事' if e.get('claimType') == 'narrative' else '事实')), 20),
            'snapshotAt': clean(e.get('snapshotAt') or e.get('verifiedAt') or '', 10),
            'autoGenerated': bool(e.get('autoGenerated')),
        }
        for k in ('title', 'summaryZh', 'sourceName'):
            if re.search(r'gpt|chatgpt|https?://', row[k], re.I):
                row[k] = re.sub(r'gpt|chatgpt', 'OpenAI', row[k], flags=re.I)
        out.append(row)
    # stable sort by publishedAt desc; preserve original order for same date
    out.sort(key=lambda x: x.get('publishedAt') or '', reverse=True)
    return {'events': out, 'meta': {'frontierRevision': rev, 'frontierDate': fdate, 'contentHash': d.get('contentHash'), 'contentVersion': d.get('contentVersion')}}

def build(args):
    data, source = load_rankings(args)
    fr = load_frontier(args)
    cats = [{'id': clean(c['id'], 30), 'name': clean(c['name'], 20)} for c in data['categories']]
    dims_all = {d['id']: clean(d['name'], 20) for d in data['dimensions']}
    ranking = {}
    region_ranking = {}
    avail = {}
    for c in cats:
        cid = c['id']
        cd = data['data'].get(cid) or {}
        ranking[cid] = {}
        region_ranking[cid] = {}
        avail[cid] = []
        for did, dname in dims_all.items():
            rows = cd.get(did) or []
            if not rows:
                continue
            limit = args.overall_top if did == 'overall' else args.dim_top
            picked = [compact_row(r) for r in rows[:limit]]
            ranking[cid][did] = picked
            rt = args.region_top if did == 'overall' else 2
            cn_rows = [compact_row(r) for r in rows if provider_norm(r.get('provider'))[1] == 'cn'][:rt]
            gl_rows = [compact_row(r) for r in rows if provider_norm(r.get('provider'))[1] == 'global'][:rt]
            region_ranking[cid][did] = {'all': picked, 'cn': cn_rows, 'global': gl_rows}
            avail[cid].append(did)
    generated = args.generated_at or datetime.datetime.now(BJ).isoformat(timespec='seconds')
    meta = {
        'lastUpdated': clean(data.get('lastUpdated'), 10),
        'priceUpdated': clean(data.get('priceUpdated') or data.get('lastUpdated'), 10),
        'exchangeRate': data.get('exchangeRate') or 0,
        'exchangeRateDate': clean(data.get('exchangeRateDate') or '', 10),
        'generatedAt': generated,
        'source': ('data-branch' if source == 'data-branch' else 'fixture'),
        'frontierRevision': fr['meta'].get('frontierRevision', ''),
        'frontierDate': fr['meta'].get('frontierDate', ''),
        'skillDataVersion': '1.0',
    }
    out = {'meta': meta, 'categories': cats, 'dimensions': [{'id': k, 'name': v} for k, v in dims_all.items()], 'availableDimensions': avail, 'ranking': ranking, 'regionRanking': region_ranking, 'frontier': fr['events']}
    js_obj = json.dumps(out, ensure_ascii=False, separators=(',', ':'))
    # safety scans
    if re.search(r'gpt|chatgpt|https?://', js_obj, re.I):
        raise ValueError('skill_data_forbidden_token')
    if BANNED.search(js_obj):
        # 允许固定投资免责里出现“不构成投资建议”？这里数据快照不含该句；模型名/摘要不应命中
        raise ValueError('skill_data_banned_word')
    if len(js_obj.encode('utf-8')) > args.max_bytes:
        raise ValueError('skill_data_too_large:%d' % len(js_obj.encode('utf-8')))
    return out, js_obj

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--input', default='')
    ap.add_argument('--frontier', default=os.path.join(ROOT, 'pipeline/frontier.approved.json'))
    ap.add_argument('--out', default=OUT_DEFAULT)
    ap.add_argument('--today', default=datetime.datetime.now(BJ).strftime('%Y-%m-%d'))
    ap.add_argument('--generated-at', default='')
    ap.add_argument('--overall-top', type=int, default=10)
    ap.add_argument('--dim-top', type=int, default=3)
    ap.add_argument('--region-top', type=int, default=5)
    ap.add_argument('--max-age-days', type=int, default=3)
    ap.add_argument('--frontier-max-age-days', type=int, default=14)
    ap.add_argument('--max-bytes', type=int, default=150 * 1024)
    ap.add_argument('--allow-stale', action='store_true')
    args = ap.parse_args()
    out, js_obj = build(args)
    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    tmp = args.out + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        f.write('// generated by scripts/build_ai_skill_data.py; do not edit\n')
        f.write('module.exports = ' + js_obj + ';\n')
    os.replace(tmp, args.out)
    size = os.path.getsize(args.out)
    print('AI_SKILL_DATA_OK', args.out, 'bytes=%d' % size, 'lastUpdated=%s' % out['meta']['lastUpdated'], 'frontier=%s' % out['meta']['frontierRevision'], 'cats=%d' % len(out['categories']))

if __name__ == '__main__':
    try:
        main()
    except Exception as e:
        print('AI_SKILL_DATA_FAILED:', e, file=sys.stderr); sys.exit(1)
