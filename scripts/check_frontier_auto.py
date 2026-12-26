#!/usr/bin/env python3
# -*- coding: utf-8 -*-
import copy, importlib.util, json, os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def loadm(n, p):
    s = importlib.util.spec_from_file_location(n, p); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
fa = loadm('fa', os.path.join(ROOT, 'pipeline', 'frontier_auto.py'))
FIX = os.path.join(ROOT, 'pipeline', 'fixtures', 'v2.7')
TODAY = '2026-12-22'
fails = []
def ok(name, cond, detail=''):
    if cond: print('ok', name)
    else: fails.append(name); print('FAIL', name, detail)

def collect_fixtures(today=TODAY):
    cands, statuses = {}, []
    for sid in fa.SOURCE_META:
        c, st = fa.fetch_source(sid, today, FIX)
        cands[sid] = c; statuses.append(st)
    return cands, statuses

approved = json.load(open(os.path.join(FIX, 'frontier_baseline.json'), encoding='utf-8'))

# 1 sanitizer
for raw in ['Introducing GPT‑6.2 Cyber', 'GPT-Live-1.2 brings full-duplex video to ChatGPT and the OpenAI API.', 'ChatGPT/GPT']:
    v = fa.san(raw)
    ok('sanitize ' + raw[:18], not re.search(r'gpt|chatgpt', v, re.I), v)
ok('sanitize keeps fullwidth colon', fa.san('OpenAI：测试') == 'OpenAI：测试')

# 2 model name extraction
cases = {
    'Introducing GPT‑6.2 Cyber and cyber-critical models in Daybreak': ('OpenAI-6.2 Cyber', 'openai62cyber'),
    'Introducing GPT-Live-1.2 with full-duplex video': ('OpenAI-Live-1.2', 'openailive12'),
    'Introducing Claude Opus 5.6 and Claude Sonnet 5.6': ('Claude Opus 5.6 & Sonnet 5.6', 'claudeopus56sonnet56'),
    'Introducing EmbeddingGemma for Biomedicine': ('EmbeddingGemma', 'embeddinggemma'),
    'Advancing frontier cyber defense with Gemini Titanium': ('Gemini Titanium', 'geminititanium'),
    'Create and edit images in Search with Nano Banana 3, our best image model yet.': ('Nano Banana 3', 'nanobanana3'),
    'DeepSeek-V4.1-Flash-1214: More Autonomy, Less Effort': ('DeepSeek-V4.1-Flash-1214', 'deepseekv41flash1214'),
    'Meet Skydive': ('Skydive', 'skydive'),
}
for raw, (model, key) in cases.items():
    got = fa.san(fa.model_name_from_title(raw))
    ok('model name ' + raw[:22], got == model and fa.key_of(got) == key, got + ' / ' + fa.key_of(got))

# 3 fixture classification
cands, statuses = collect_fixtures()
ok('all fixture sources ok', all(s['ok'] for s in statuses), str(statuses))
ot = [x['rawTitle'] for x in cands['openai']]
ok('openai accept Cyber', any('Cyber' in t for t in ot))
ok('openai accept Live', any('Live-1.2' in t for t in ot))
ok('openai accept Meet Skydive', any('Skydive' in t for t in ot))
ok('openai reject Voyager program', not any('Voyager' in t for t in ot))
ok('openai reject Safety partnership', not any('partner' in t.lower() for t in ot))
ok('openai reject customer story', not any('Astra' in t for t in ot))
ok('openai reject Academy/programs/courses', not any('Academy' in t or 'programs' in t for t in ot))
gt = [x['rawTitle'] for x in cands['google']]
ok('google accept EmbeddingGemma', any('EmbeddingGemma' in t for t in gt))
ok('google accept Gemini Titanium', any('Titanium' in t for t in gt))
ok('google accept Nano Banana 3', any('Nano Banana 3' in t for t in gt))
ok('google reject tips/Finance', not any('tips' in t.lower() or 'Finance app' in t for t in gt))
at = [x['rawTitle'] for x in cands['anthropic']]
ok('anthropic accept Opus/Sonnet only', len(at) == 1 and 'Opus 5.6' in at[0], str(at))
ok('anthropic reject old datePublished despite lastmod', not any('Archive Preview' in t for t in at))
ok('anthropic reject constitution', not any('constitution' in t.lower() for t in at))
ok('anthropic reject MHS arm', not any('Hardware' in t for t in at))
ok('anthropic date exact', cands['anthropic'][0]['publishedAt'] == '2026-12-21', str(cands['anthropic'][0]['publishedAt']))
dt = [x['rawTitle'] for x in cands['deepseek']]
ok('deepseek accept news261214', len(dt) == 1 and 'DeepSeek-V4.1-Flash-1214' in dt[0], str(dt))
ok('deepseek date exact', cands['deepseek'][0]['publishedAt'] == '2026-12-14')
ok('deepseek reject pricing update', not any('Pricing' in t for t in dt))
# root claude-* priority with >6 in-window candidates
sm='<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
sm+='<url><loc>https://www.anthropic.com/claude-opus-5-6-and-sonnet-5-6</loc><lastmod>2026-12-10T00:00:00Z</lastmod></url>'
pages2={'https://www.anthropic.com/claude-opus-5-6-and-sonnet-5-6':'<html><head><meta property="og:title" content="Introducing Claude Opus 5.6 and Claude Sonnet 5.6"/><meta property="og:description" content="New Claude models for coding and 3D design work."/></head><body><time dateTime="2026-12-20">Dec 20, 2026</time></body></html>'}
for i in range(1, 7):
    u='https://www.anthropic.com/news/claude-news-%d' % i
    sm+='<url><loc>%s</loc><lastmod>2026-12-21T00:00:00Z</lastmod></url>' % u
    pages2[u]='<html><head><meta property="og:title" content="Introducing Claude Model %d"/><meta property="og:description" content="New Claude model %d for coding."/></head><body><time dateTime="2026-12-21">Dec 21, 2026</time></body></html>' % (i, i)
sm+='</urlset>'
root_res=fa.collect_anthropic('2026-12-22', sm, pages2)
ok('anthropic root priority despite older lastmod', any('Opus 5.6' in x['rawTitle'] for x in root_res), str([x['rawTitle'] for x in root_res]))

# 4 full publish plan
plan = fa.compute_publish(copy.deepcopy(approved), cands, statuses, TODAY, {})
ok('full plan changed', plan.get('changed') is True, str(plan.get('reason')))
evs = plan['new_events']; prods = plan['products']
ok('5 events', len(evs) == 5, str(len(evs)))
auto = [e for e in evs if e.get('autoGenerated')]
ok('4 non-investor auto + 1 auto investor', len(auto) == 5 and sum(1 for e in auto if 'investor' not in e['audience']) == 4, str([e.get('id') for e in auto]))
ok('2 generalist + 2 engineer + 1 investor', sum(1 for e in evs if 'generalist' in e['audience']) == 2 and sum(1 for e in evs if 'engineer' in e['audience']) == 2 and sum(1 for e in evs if 'investor' in e['audience']) == 1)
ok('products auto-updated 15-20', 15 <= len(prods) <= 20 and any(str(p.get('id', '')).startswith('prod_auto_') for p in prods), str(len(prods)))
pids = {p['id'] for p in prods}
ok('relatedProductIds resolve', all(rid in pids for e in evs for rid in (e.get('relatedProductIds') or [])))
ok('state published has no productId', all('productId' not in v for v in (plan.get('new_state', {}).get('published') or {}).values()))
non_inv_auto = [e for e in auto if 'investor' not in e['audience']]
auto_evs = [e for e in plan.get('new_events', []) if e.get('autoGenerated')]
ok('auto titles Chinese', all(re.search(r'[\u4e00-\u9fff]', e.get('title', '')) for e in auto_evs))
ok('auto visible no absolute/lead fields', not any(re.search(r'最强|第一|唯一|最佳|最便宜|推荐|No\.1|number one|most capable|state-of-the-art|state of the art|\bSOTA\b|\bbest\b|leadScore|leadSignals|leadOnly', json.dumps({k: e.get(k) for k in ('title','summaryZh','what','whatsNew','whyFrontier','unique','lensCopy','investorLogic','marketSignal')}, ensure_ascii=False), re.I) for e in auto_evs))
ok('auto investor disclaimer + sourceUrl allowed', all(('不构成投资建议' in json.dumps(e, ensure_ascii=False)) and fa.allowed_raw_url((e.get('marketSignal') or {}).get('sourceUrl', '')) for e in auto_evs if 'investor' in (e.get('audience') or [])))
ok('exact non-investor selected ids', set(e['id'] for e in non_inv_auto) == {'evt_auto_claudeopus56sonnet56', 'evt_auto_openailive12', 'evt_auto_openai62cyber', 'evt_auto_embeddinggemma'}, str([e['id'] for e in non_inv_auto]))
ok('auto investor event', any(e['id'] == 'evt_auto_inv_claudeopus56sonnet56' and e['claimType'] == 'inference' and e.get('marketSignal') for e in auto), str([e['id'] for e in auto]))
for e in auto:
    vis = json.dumps({k: v for k, v in e.items() if k != 'verificationLog'}, ensure_ascii=False)
    ok(e['id'] + ' snapshot/status', e['contentStatus'] == 'snapshot' and e['verificationLevel'] == 'snapshot' and bool(e['snapshotAt']))
    ok(e['id'] + ' publishedAt exact', bool(e['publishedAt']) and e['publishedAt'] <= TODAY and e['snapshotAt'] == TODAY)
    ok(e['id'] + ' visible no GPT', not re.search(r'gpt|chatgpt', vis, re.I))
    ok(e['id'] + ' disclosure', '官方来源整理' in e['whySignature'] and e['limits'].startswith('据官方发布页整理') and bool(e['subtitle']) and len(e['tags']) >= 2 and e.get('localized') is True)
    ok(e['id'] + ' visible no 自动监测', '自动监测' not in vis)
    lc = e['lensCopy'].get(e['audience'][0]) or {}
    ok(e['id'] + ' lensCopy clean Chinese', bool(str(lc.get('headline','')).strip()) and bool(str(lc.get('why','')).strip()) and '自动监测' not in str(lc) and not re.search(r'gpt|chatgpt', str(lc), re.I), str(lc)[:80])
    ok(e['id'] + ' provenance', bool(e['verificationLog']['quote']) and re.match(r'^[0-9a-f]{64}$', e['verificationLog']['payloadHash']))
    if e['id'] in ('evt_auto_openailive12', 'evt_auto_openai62cyber'):
        ok(e['id'] + ' raw quote keeps GPT, display url safe', bool(re.search(r'GPT|ChatGPT', e['verificationLog']['quote'])) and e['evidenceSource']['url'] == 'https://openai.com/news/' and 'gpt' in e['verificationLog']['sourceUrl'].lower())
ok('Live date from Beijing pubDate', next(e for e in auto if e['id'] == 'evt_auto_openailive12')['publishedAt'] == '2026-12-18')
ok('Cyber publishedAt 2026-12-21', next(e for e in auto if e['id'] == 'evt_auto_openai62cyber')['publishedAt'] == '2026-12-21')
ok('EmbeddingGemma publishedAt Beijing 2026-12-18', next(e for e in auto if e['id'] == 'evt_auto_embeddinggemma')['publishedAt'] == '2026-12-18')

# 5 idempotence same day + day 2
appr2 = copy.deepcopy(approved); appr2['events'] = plan['new_events']; appr2['products'] = plan['products']
plan2 = fa.compute_publish(appr2, cands, statuses, TODAY, plan['new_state'])
ok('run twice changed=false', plan2.get('changed') is False, str(plan2.get('reason')))
plan3 = fa.compute_publish(copy.deepcopy(appr2), cands, statuses, '2026-12-23', plan['new_state'])
ok('day2 changed=false', plan3.get('changed') is False, str(plan3.get('reason')))
if plan3.get('new_events'):
    ok('timestamps frozen day2', all(e.get('snapshotAt') == TODAY for e in plan3['new_events'] if e.get('autoGenerated')))

# 6 N=0..4 slots
all_c = sum(cands.values(), [])
for n in range(0, 5):
    cc = {'openai': [], 'google': [], 'anthropic': [], 'deepseek': [], 'deepmind': []}
    for c in all_c[:n]:
        cc[c['sourceId']].append(c)
    st = [{'id': k, 'ok': True, 'count': len(v), 'error': '', 'required': k in fa.REQUIRED_SOURCES} for k, v in cc.items()]
    pl = fa.compute_publish(copy.deepcopy(approved), cc, st, TODAY, {})
    if n == 0:
        ok('N=0 unchanged', pl.get('changed') is False and pl.get('reason') == 'no_candidates')
    else:
        evs_n = pl.get('new_events') or []
        ok('N=%d valid 5/2/2/1' % n, pl.get('changed') is True and len(evs_n) == 5 and sum(1 for e in evs_n if 'generalist' in e['audience']) == 2 and sum(1 for e in evs_n if 'engineer' in e['audience']) == 2, str(pl.get('reason')))

# 7 fallback archive after window expiry + 1 new candidate
fb_state = plan['new_state']
ok('fallback archived 4 curated', len(fb_state.get('fallbackEvents') or []) == 4, str(len(fb_state.get('fallbackEvents') or [])))
newc = {'sourceId': 'anthropic', 'rawTitle': 'Introducing Claude Opus 9', 'rawDesc': 'Meet Claude Opus 9, our new frontier model for coding and reasoning.', 'url': 'https://www.anthropic.com/claude-opus-9', 'publishedAt': '2027-01-09', 'categories': []}
cc = {'openai': [], 'google': [], 'anthropic': [newc], 'deepseek': [], 'deepmind': []}
st = [{'id': k, 'ok': True, 'count': len(v), 'error': '', 'required': k in fa.REQUIRED_SOURCES} for k, v in cc.items()]
pl_fb = fa.compute_publish(copy.deepcopy(appr2), cc, st, '2027-01-10', fb_state)
evs_fb = pl_fb.get('new_events') or []
ok('fallback low-N after window', pl_fb.get('changed') is True and len(evs_fb) == 5 and sum(1 for e in evs_fb if 'generalist' in e['audience']) == 2 and sum(1 for e in evs_fb if 'engineer' in e['audience']) == 2, str(pl_fb.get('reason')))
ok('fallback uses curated archive + new auto', any(e['id'] == 'evt_auto_claudeopus9' for e in evs_fb) and any(e['id'] == 'evt_gpt63_astra' for e in evs_fb), str([e['id'] for e in evs_fb]))

# 8 source failure fail-closed
bad_cands, bad_status = collect_fixtures()
for st in bad_status:
    if st.get('id') == 'google':
        st['ok'] = False
pl_bad = fa.compute_publish(copy.deepcopy(appr2), bad_cands, bad_status, TODAY, fb_state)
ok('source failure keeps old', pl_bad.get('changed') is False and pl_bad.get('reason') == 'source_error')
ok('source failure keeps state archive', all(k in (pl_bad.get('new_state') or {}) for k in ('fallbackEvents', 'translations', 'published')))
opt_cands, opt_status = collect_fixtures()
for st in opt_status:
    if st.get('id') == 'deepmind':
        st['ok'] = False
pl_opt = fa.compute_publish(copy.deepcopy(approved), opt_cands, opt_status, TODAY, {})
ok('optional source failure does not block', pl_opt.get('reason') != 'source_error', str(pl_opt.get('reason')))

# 9 vendor cap & no >2 same vendor in final
fake = []
for i in range(4):
    fake.append({'sourceId': 'openai', 'rawTitle': 'Introducing GPT-%d Pro' % (7 + i), 'rawDesc': 'Meet GPT-%d Pro, our new frontier model for coding and reasoning.' % (7 + i), 'url': 'https://openai.com/index/introducing-gpt-%d-pro' % (7 + i), 'publishedAt': '2026-12-%02d' % (18 + i), 'categories': ['Release']})
st = [{'id': k, 'ok': True, 'count': 0, 'error': '', 'required': k in fa.REQUIRED_SOURCES} for k in fa.SOURCE_META]
st[0]['count'] = 4
pl_cap = fa.compute_publish(copy.deepcopy(approved), {'openai': fake, 'google': [], 'anthropic': [], 'deepseek': [], 'deepmind': []}, st, TODAY, {})
evs_cap = pl_cap.get('new_events') or []
auto_cap = [e for e in evs_cap if e.get('autoGenerated') and 'investor' not in e['audience']]
ok('vendor cap <=2', len(auto_cap) <= 2, str([e['id'] for e in auto_cap]))

# 10 source feed allowlist + final-url helper
ok('google canonical source url allowed', fa.allowed_source_url('https://blog.google/innovation-and-ai/technology/ai/rss/', fa.SOURCE_META['google']['url']))
ok('source url rejects foreign', not fa.allowed_source_url('https://evil.example/rss.xml', fa.SOURCE_META['google']['url']))
ok('raw url rejects query', not fa.allowed_raw_url('https://openai.com/index/x?foo=1'))
ok('display url openai news allowed', fa.allowed_raw_url('https://openai.com/news/'))
ok('anthropic top-level allowed', fa.allowed_raw_url('https://www.anthropic.com/claude-opus-5-6-and-sonnet-5-6'))

if fails:
    print('\nFRONTIER_AUTO_CHECK_FAILED', len(fails), fails[:10]); sys.exit(1)
print('\nFRONTIER_AUTO_CHECK_OK')
