#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v2.11 L2 frontier multi-source + lead radar checks (offline fixtures only)."""
import copy, gzip, importlib.util, io, json, os, re, shutil, subprocess, sys, tempfile
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FIX27 = os.path.join(ROOT, 'pipeline', 'fixtures', 'v2.7')
FIX211 = os.path.join(ROOT, 'pipeline', 'fixtures', 'v2.11')
TODAY = '2026-12-26'
fails = []

def loadm(n, p):
    s = importlib.util.spec_from_file_location(n, p); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m

fa = loadm('fa', os.path.join(ROOT, 'pipeline', 'frontier_auto.py'))

def ok(name, cond, detail=''):
    if cond: print('ok', name)
    else: fails.append(name); print('FAIL', name, detail)

BASELINE = json.load(open(os.path.join(ROOT, 'tests', 'baselines', 'frontier_multisource_baseline.json'), encoding='utf-8'))
ok('multisource baseline loaded', BASELINE.get('schemaVersion') == '1.0' and 'slotInvariants' in (BASELINE.get('metrics') or {}) and BASELINE['metrics']['candidatePoolMaxBytes']['threshold'] == fa.MAX_POOL_BYTES and BASELINE['metrics']['vendorCapFinal5']['value'] == 1.0)

def statuses_for(cands, today=TODAY):
    return [{'id': k, 'ok': True, 'count': len(v), 'error': '', 'required': k in fa.REQUIRED_SOURCES} for k, v in cands.items()]

# ---------- DeepMind rules ----------
for title, expected in [
    ('Advancing frontier cyber defense with Gemini Titanium', 'Gemini Titanium'),
    ('Pushing the frontier of natural conversations with Gemini Live 1 and Gemini Live Duplex 1', 'Gemini Live 1 & Gemini Live Duplex 1'),
    ('Nano Banana 3 brings precise creative control to your images', 'Nano Banana 3'),
    ('Gemini Decision 2: A frontier decision model', 'Gemini Decision 2'),
    ('Gemini 4 Carbon is now available', 'Gemini 4 Carbon'),
    ('Gemini Robotics 2.5 accelerates discovery', 'Gemini Robotics 2.5'),
    ('Introducing Gemini 4 Neon', 'Gemini 4 Neon'),
    ('Introducing Gemini Helium', 'Gemini Helium'),
]:
    got = fa.deepmind_model_name(title)
    ok('dm model ' + title[:28], got == expected, got + ' != ' + expected)

dm_cands, dm_st = fa.fetch_source('deepmind', TODAY, FIX211)
ok('deepmind fixture ok', dm_st.get('ok') and dm_st.get('count') == 6, str(dm_st))
ok('deepmind accepts safety/research candidates', all(any(x.get('contentKind') == k for x in dm_cands) for k in ('safety_policy', 'research')), str([(x.get('contentKind'), x['rawTitle']) for x in dm_cands]))
ok('deepmind model releases exact', set(x['modelOverride'] for x in dm_cands if x.get('contentKind') == 'model_release') == {'Gemini Live 1 & Gemini Live Duplex 1', 'Gemini Titanium', 'Gemini Decision 2', 'Lyria 4'}, str([(x.get('contentKind'), x.get('modelOverride')) for x in dm_cands]))
ok('qwen official source removed', 'qwen' not in fa.SOURCE_META)
dm_live = next(x for x in dm_cands if (x.get('modelOverride') or '').startswith('Gemini Live'))
dm_ti = next(x for x in dm_cands if x.get('modelOverride') == 'Gemini Titanium')
ok('deepmind dates BJ 12-17', dm_live['publishedAt'] == '2026-12-17' and dm_ti['publishedAt'] == '2026-12-17', dm_live['publishedAt'] + '/' + dm_ti['publishedAt'])
ok('deepmind quote non-empty', all(len(x['rawDesc']) >= 10 for x in dm_cands))
ok('deepmind canonical URL allowed', all(fa.allowed_raw_url(x['url']) for x in dm_cands), str([x['url'] for x in dm_cands]))
ok('deepmind Titanium cyber defense accepted', 'cyber defense' in dm_ti['rawTitle'].lower())

def rss_one(title, desc=''):
    return ('<?xml version="1.0"?><rss version="2.0"><channel><item><title>%s</title><link>https://deepmind.google/blog/test-item/</link>'
            '<description>%s</description><pubDate>Sat, 20 Dec 2026 10:00:00 +0000</pubDate></item></channel></rss>') % (title, desc)
neg_pages = {'https://deepmind.google/blog/test-item/': {'final': 'https://blog.google/innovation-and-ai/models-and-research/gemini-models/test-item/', 'title': 'Introducing Gemini 4 Neon', 'description': 'Google introduces Gemini 4 Neon for developers.', 'date': '2026-12-20T10:00:00+00:00'}}
for title, want_kind in [
    ('Advancing scientific discovery with Gemini', 'research'),
    ('Introducing Gemini security evaluation', 'safety_policy'),
    ('Gemini 3 Pro is here — our most capable model yet', 'model_release'),
    ('Gemini 3 Pro is now available for research', 'research'),
    ('Introducing Gemini security update', 'safety_policy'),
]:
    got = fa.collect_deepmind(TODAY, rss_one(title, 'Today we announce Gemini 4 Neon.'), neg_pages)
    ok('deepmind classify ' + title[:26] + ' -> ' + want_kind, len(got) == 1 and got[0].get('contentKind') == want_kind, str([(x.get('contentKind'), x['rawTitle']) for x in got]))
for bad_title in ['Gemini 4 Pro customer story', 'Gemini 4 Pro pricing update', 'Gemini 4 Pro year in review', 'Gemini 4 Pro tips and prompts', 'Gemini 4 Pro military defense partnership']:
    got = fa.collect_deepmind(TODAY, rss_one(bad_title, 'Today we announce Gemini 4 Neon.'), neg_pages)
    ok('deepmind reject low-signal ' + bad_title[:26], got == [], str([x['rawTitle'] for x in got]))
got = fa.collect_deepmind(TODAY, rss_one('Introducing Gemini 4 Neon', ''), neg_pages)
ok('deepmind accept Introducing Gemini 4 Neon', len(got) == 1 and got[0]['modelOverride'] == 'Gemini 4 Neon', str(got))
cue_only_page = {'https://deepmind.google/blog/test-item/': {'final': 'https://blog.google/innovation-and-ai/models-and-research/gemini-models/test-item/', 'title': 'Introducing Gemini 4 Neon', 'description': 'A new model for developers and creators.', 'date': '2026-12-20T10:00:00+00:00'}}
got2 = fa.collect_deepmind(TODAY, rss_one('Introducing Gemini 4 Neon', ''), cue_only_page)
ok('deepmind cue from title Introducing only', len(got2) == 1 and got2[0]['modelOverride'] == 'Gemini 4 Neon', str(got2))
empty_page = {'https://deepmind.google/blog/test-item/': {'final': 'https://blog.google/innovation-and-ai/models-and-research/gemini-models/test-item/', 'title': 'Introducing Gemini 4 Neon', 'description': '', 'date': '2026-12-20T10:00:00+00:00'}}
ok('deepmind empty desc falls back to title quote', len(fa.collect_deepmind(TODAY, rss_one('Introducing Gemini 4 Neon', ''), empty_page)) == 1)
bad_redir = {'https://deepmind.google/blog/test-item/': {'final': 'https://evil.example/x', 'title': 'Introducing Gemini 4 Neon', 'description': 'Google introduces Gemini 4 Neon for developers.', 'date': '2026-12-20T10:00:00+00:00'}}
ok('deepmind reject non-allowlist redirect', fa.collect_deepmind(TODAY, rss_one('Introducing Gemini 4 Neon', ''), bad_redir) == [])
utm_page = {'https://deepmind.google/blog/test-item/': {'final': 'https://blog.google/innovation-and-ai/models-and-research/gemini-models/test-item/?utm_source=deepmind.google&utm_medium=referral', 'title': 'Introducing Gemini 4 Neon', 'description': 'Google introduces Gemini 4 Neon for developers.', 'date': '2026-12-20T10:00:00+00:00'}}
got_utm = fa.collect_deepmind(TODAY, rss_one('Introducing Gemini 4 Neon', ''), utm_page)
ok('deepmind canonical strips UTM', len(got_utm) == 1 and '?' not in got_utm[0]['url'] and got_utm[0]['url'].endswith('/test-item/'), str(got_utm))
squoted_page = {'https://deepmind.google/blog/test-item/': {'final': 'https://blog.google/innovation-and-ai/models-and-research/gemini-models/test-item/', 'title': "Google's Gemini 4 Neon", 'description': "Google's Gemini 4 Neon brings new capabilities for developers and creators.", 'date': '2026-12-20T10:00:00+00:00'}}
got_sq = fa.collect_deepmind(TODAY, rss_one("Google's Gemini 4 Neon brings new capabilities", ''), squoted_page)
ok('deepmind meta single-quote inside double attr', len(got_sq) == 1 and 'brings' in got_sq[0]['rawDesc'], str(got_sq))
# meta_from_html direct quote test
mt, md = fa.meta_from_html('<meta property="og:title" content="Google\'s Gemini 4 Neon"><meta property="og:description" content="Google\'s Gemini 4 Neon brings ...">')
ok('meta_from_html handles apostrophe', mt == "Google's Gemini 4 Neon" and md.startswith("Google's Gemini 4 Neon"), mt + ' / ' + md)
ok('deepmind bare Gemini rejected', fa.collect_deepmind(TODAY, rss_one('Introducing Gemini for Business', 'Introducing Gemini for Business.'), {'https://deepmind.google/blog/test-item/': {'final': 'https://blog.google/innovation-and-ai/models-and-research/gemini-models/test-item/', 'title': 'Introducing Gemini for Business', 'description': 'Introducing Gemini for Business.', 'date': '2026-12-20T10:00:00+00:00'}}) == [])
# deflate decode test
class FakeRespDef:
    def __init__(self, data):
        self._b = io.BytesIO(data); self.headers = {'Content-Encoding': 'deflate', 'Content-Type': 'text/xml; charset=utf-8'}; self._u = 'https://example.com/rss'
    def read(self, n=-1): return self._b.read(n)
    def geturl(self): return self._u
    def __enter__(self): return self
    def __exit__(self, *a): return False
import zlib
raw_def = zlib.compress(b'<rss><channel><item><title>Deflate OK</title></item></channel></rss>')
with mock.patch('urllib.request.urlopen', return_value=FakeRespDef(raw_def)):
    text, _ = fa.http_get('https://example.com/rss', timeout=1)
ok('http_get deflate decode', 'Deflate OK' in text)
ok('clean_text strips URLs', 'http' not in fa.clean_text('See https://example.com/x for <b>details</b>'))

# gzip decode
class FakeResp:
    def __init__(self, data):
        self._b = io.BytesIO(data); self.headers = {'Content-Encoding': 'gzip', 'Content-Type': 'text/xml; charset=utf-8'}; self._u = 'https://example.com/rss'
    def read(self, n=-1): return self._b.read(n)
    def geturl(self): return self._u
    def __enter__(self): return self
    def __exit__(self, *a): return False
raw_gz = gzip.compress(b'<rss><channel><item><title>Gzip OK</title></item></channel></rss>')
with mock.patch('urllib.request.urlopen', return_value=FakeResp(raw_gz)):
    text, _ = fa.http_get('https://example.com/rss', timeout=1)
ok('http_get gzip decode', 'Gzip OK' in text)

# ---------- HF candidate pool (never publish) ----------
hf_rows, hf_st = fa.collect_hf_candidates(TODAY, fixtures_dir=FIX211)
ok('hf fixture ok', hf_st.get('ok') and hf_st.get('count') == 3, str(hf_st))
hf_ids = [p['org'] + '/' + p['model'] for p in hf_rows]
ok('hf excludes gpt/gguf/gated/private/old/fp8', 'openai/gpt-oss-120b' not in hf_ids and 'Qwen/Qwen3-8B-GGUF' not in hf_ids and all('FP8' not in x for x in hf_ids) and len(hf_rows) == 3, str(hf_ids))
ok('hf BJ boundary date', any(p['org'] == 'google' and p['createdAtBj'] == '2026-12-12' for p in hf_rows), str([(p['org'], p['createdAtBj']) for p in hf_rows]))
ok('hf autoPublishEligible false', all(p['autoPublishEligible'] is False and p['tier'] == 'platform-candidate' for p in hf_rows))
ok('hf url allowed form', all(re.match(r'^https://huggingface\.co/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$', p['url']) for p in hf_rows))
ok('hf Qwen vendor Alibaba', all(p['vendor'] == 'Alibaba' for p in hf_rows if p['org'] == 'Qwen'))
hf_tag_row = {'Qwen': [{'id': 'Qwen/Qwen4-35B-A3B', 'createdAt': '2026-12-20T18:00:00Z', 'tags': ['transformers', 'gguf'], 'private': False}]}
hf_tagged, hf_tag_st = fa.collect_hf_candidates(TODAY, fixture=hf_tag_row)
ok('hf multi-tag derived filtered', hf_tagged == [] and hf_tag_st.get('count') == 0, str(hf_tagged))
with mock.patch.object(fa, 'http_get', side_effect=RuntimeError('http_429')):
    slow_rows, slow_st = fa.collect_hf_candidates(TODAY, fixture=None, fixtures_dir=None, budget=0.5)
ok('hf 429/error optional not crash', slow_rows == [] and slow_st.get('ok') is False and slow_st.get('error'), str(slow_st))
hf_missing, hf_missing_st = fa.collect_hf_candidates(TODAY, fixtures_dir='/tmp/nonexistent-v211-fixtures')
ok('hf missing fixture skipped', hf_missing == [] and hf_missing_st.get('skipped') is True and hf_missing_st.get('ok') is True)

# ---------- lead radar ----------
cases = {
    'GPT-6.3 Astra': 'openai63astra', 'gpt63astra': 'openai63astra', 'OpenAI-6.3 Astra': 'openai63astra',
    'Qwen/Qwen3-8B': 'qwen38b', 'Qwen3-8B': 'qwen38b',
    'Claude Opus 4.6 (High)': 'claudeopus46', 'Claude Opus 4.6 (Max)': 'claudeopus46',
    'GPT-4o': 'openai4o', 'GPT-4o-mini': 'openai4omini',
}
for raw, exp in cases.items():
    ok('lead_match_key ' + raw, fa.lead_match_key(raw) == exp, fa.lead_match_key(raw) + ' != ' + exp)
ok('merged lead keys', 'claudeopus56' in fa.lead_keys_for_model('Claude Opus 5.6 & Sonnet 5.6'))
lead_rows, lead_st = fa.load_lead_signals(os.path.join(FIX211, 'lead-signals.json'), TODAY)
ok('lead fixture ok', lead_st.get('ok') and lead_st.get('count') == 5, str(lead_st))
lead_keys = [r['key'] for r in lead_rows]
ok('lead exact generic filtered, real kept', 'gpt' not in lead_keys and 'openai63astra' in lead_keys and 'gemini4carbon' in lead_keys, str(lead_keys))
ok('lead top score normalized 0-100', lead_rows[0]['score'] == 100.0 and any(r['score'] == 90.0 for r in lead_rows) and all(0 <= r['score'] <= 100 for r in lead_rows), str([(r['query'], r['score']) for r in lead_rows]))
ok('lead rawValue preserved', any(r['key'] == 'nemochonknano95ba7bpreview' and r['rawValue'] == 980.0 for r in lead_rows))
ok('lead sanitized GPT query', any(r['query'] == 'OpenAI-6.3 Astra' for r in lead_rows))
ok('lead URLs preserved', all(r['urls'] and all(u.startswith('http') for u in r['urls']) for r in lead_rows) and any(u == 'https://news.ycombinator.com/item?id=1' for r in lead_rows for u in r['urls']), str([r['urls'] for r in lead_rows]))
bad_rows, bad_st = fa.load_lead_signals(os.path.join(FIX211, 'lead-bad.json'), TODAY)
ok('lead bad sources rejected', bad_rows == [] and bad_st.get('ok') is False and bad_st.get('error') == 'lead_source_not_allowed', str(bad_st))
# nested source bad
with tempfile.TemporaryDirectory() as td:
    p = os.path.join(td, 'nested.json')
    d = json.load(open(os.path.join(FIX211, 'lead-signals.json')))
    d['candidates'] = [{'query': 'Claude Opus 5.6', 'canonicalKey': 'claudeopus56', 'score': 10, 'scoreNum': 1000, 'signals': [{'source': 'app_search', 'metric': 'queries', 'value': 1, 'url': 'https://example.com/x'}]}]
    d['observing'] = []
    json.dump(d, open(p, 'w'))
    r, st = fa.load_lead_signals(p, TODAY)
    ok('lead nested source rejected', r == [] and st.get('ok') is False, str(st))
    d2 = json.load(open(os.path.join(FIX211, 'lead-signals.json'))); d2['observedAt'] = '2026-12-20T10:00:00+08:00'
    json.dump(d2, open(p, 'w'))
    r2, st2 = fa.load_lead_signals(p, TODAY)
    ok('lead stale rejected', r2 == [] and st2.get('ok') is False and st2.get('error') == 'signals_stale', str(st2))
    for obs_ts, want in [('2026-12-24T00:01:00+08:00', False), ('2026-12-27T23:59:00+08:00', False), ('2026-12-25T00:00:00+08:00', True)]:
        d3 = json.load(open(os.path.join(FIX211, 'lead-signals.json'))); d3['observedAt'] = obs_ts
        json.dump(d3, open(p, 'w'))
        r3, st3 = fa.load_lead_signals(p, TODAY)
        ok('lead freshness boundary ' + obs_ts, (st3.get('ok') is True) == want, str(st3))
    r3, st3 = fa.load_lead_signals(os.path.join(td, 'missing.json'), TODAY)
    ok('lead missing skipped', r3 == [] and st3.get('ok') is True and st3.get('skipped') is True)

# source priority / same model dedupe
same_google = {'sourceId': 'google', 'rawTitle': 'Advancing frontier cyber defense with Gemini Titanium', 'rawDesc': 'Google introduces Gemini Titanium for cyber defense.', 'url': 'https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-titanium-frontier-cyber-defense/', 'publishedAt': '2026-12-17', 'categories': []}
same_dm = {'sourceId': 'deepmind', 'rawTitle': 'Advancing frontier cyber defense with Gemini Titanium', 'rawDesc': 'Google introduces Gemini Titanium for cyber defense.', 'url': 'https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-titanium-frontier-cyber-defense/', 'publishedAt': '2026-12-17', 'categories': [], 'modelOverride': 'Gemini Titanium'}
prio = fa.normalize_candidates({'google': [same_google], 'deepmind': [same_dm]}, [], TODAY)
ok('source priority keeps google over deepmind same model', len(prio) == 1 and prio[0]['sourceId'] == 'google', str([(x['sourceId'], x['model']) for x in prio]))

# ---------- v2.12 Mistral / Seed optional sources ----------
FIX212 = os.path.join(ROOT, 'pipeline', 'fixtures', 'v2.12')
TODAY212 = '2026-12-22'
for sid in ('mistral', 'seed'):
    c212, st212 = fa.fetch_source(sid, TODAY212, FIX212)
    ok('v212 ' + sid + ' fixture ok', st212.get('ok') is True and st212.get('count', 0) > 0, str(st212))
    ok('v212 ' + sid + ' optional', st212.get('required') is False)
m212, mst = fa.fetch_source('mistral', TODAY212, FIX212)
ok('v212 mistral model override', len(m212) == 1 and m212[0]['modelOverride'] == 'Mistral Medium 3.5' and m212[0]['publishedAt'] == '2026-12-08', str(m212))
s212, sst = fa.fetch_source('seed', TODAY212, FIX212)
ok('v212 seed models + research candidate, reject Recruit', len(s212) == 5 and any(x.get('contentKind') == 'research' and 'EdgeBench' in x['rawTitle'] for x in s212) and all('Recruit' not in x['rawTitle'] for x in s212), str([(x.get('contentKind'), x.get('modelOverride'), x['rawTitle']) for x in s212]))
ok('v212 seed allowlist en blog', all(fa.allowed_raw_url(x['url']) for x in s212) and any('/en/blog/' in x['url'] for x in s212))
# missing fixture optional stays ok+skipped for v2.7 compat
for sid in ('mistral', 'seed'):
    _, stx = fa.fetch_source(sid, TODAY, FIX27)
    ok('v212 ' + sid + ' missing fixture skipped', stx.get('ok') is True and stx.get('skipped') is True and stx.get('required') is False)
# vendor mapping/domestic for seed
ok('v212 seed vendor ByteDance + domestic', fa.SOURCE_META['seed']['vendor'] == 'ByteDance' and any(x in fa.DOMESTIC for x in ('bytedance',)))
ok('v212 per-org model regex no broad Mistral/Seed false positive', fa.mistral_model_name('From seed to scale with Large businesses') == '' and fa.seed_model_name('From seed to scale, our best platform') == '')

# ---------- full selection with core + deepmind + pool ----------
core_cands, core_status = {}, []
for sid in fa.REQUIRED_SOURCES:
    c, st = fa.fetch_source(sid, TODAY, FIX27)
    core_cands[sid] = c; core_status.append(st)
all_cands = dict(core_cands); all_cands['deepmind'] = dm_cands
all_status = core_status + [dm_st]
approved = json.load(open(os.path.join(FIX27, 'frontier_baseline.json'), encoding='utf-8'))
plan = fa.compute_publish(copy.deepcopy(approved), all_cands, all_status, TODAY, {})
evs = plan.get('new_events') or []
ok('v211 plan changed 5 events', plan.get('changed') is True and len(evs) == 5, str(plan.get('reason')))
ok('v211 plan 2/2/1 slots', sum(1 for e in evs if 'generalist' in e['audience']) == 2 and sum(1 for e in evs if 'engineer' in e['audience']) == 2 and sum(1 for e in evs if 'investor' in e['audience']) == 1)
final_vc = {}
for e in evs:
    blob = json.dumps({'n': (e.get('evidenceSource') or {}).get('name'), 'u': (e.get('evidenceSource') or {}).get('url'), 't': e.get('title')}, ensure_ascii=False).lower()
    v = 'OpenAI' if 'openai' in blob else ('Anthropic' if 'anthropic' in blob or 'claude' in blob else ('Google' if 'google' in blob or 'deepmind' in blob or 'gemini' in blob else ('DeepSeek' if 'deepseek' in blob else '')))
    if v: final_vc[v] = final_vc.get(v, 0) + 1
ok('v211 final vendor <=2', all(n <= 2 for n in final_vc.values()), str(final_vc))
ok('v211 auto provenance allowed', all(fa.allowed_raw_url((e.get('verificationLog') or {}).get('sourceUrl', '')) for e in evs if e.get('autoGenerated')))
ok('v211 no lead fields in events', not re.search(r'leadScore|leadSignals|leadOnly', json.dumps(evs, ensure_ascii=False)))
ok('v211 visible no GPT/ChatGPT/absolute', not re.search(r'gpt|chatgpt|自动监测|最强|第一|唯一|最佳|最便宜|推荐|No\.1|number one|most capable|state-of-the-art|state of the art|\bSOTA\b|\bbest\b', json.dumps([{k: e.get(k) for k in ('title','summaryZh','what','whatsNew','whyFrontier','unique','lensCopy','investorLogic','marketSignal')} for e in evs], ensure_ascii=False), re.I))
ok('v211 products 15-20', 15 <= len(plan.get('products') or []) <= 20, str(len(plan.get('products') or [])))

pool = fa.build_candidate_pool(all_cands, all_status, hf_rows, hf_st, lead_rows, lead_st, TODAY)
ok('pool schema', pool.get('schemaVersion') == '1.1' and isinstance(pool.get('summary'), dict) and isinstance(pool.get('leadOnly'), list) and isinstance(pool.get('platformCandidates'), list), str(list(pool.keys())))
ok('pool official publishable by kind', all(c.get('tier') == 'official' for c in pool['candidates']) and all((c.get('autoPublishEligible') is True) if c.get('contentKind') != 'safety_policy' else (c.get('autoPublishEligible') is False) for c in pool['candidates']) and all(p.get('autoPublishEligible') is False for p in pool['platformCandidates']))
ok('pool lead matched official-only (platform separate)', any(l['key'] == 'qwen435ba3b' and l.get('matched') is False and l.get('platformMatched') is True for l in pool['leadOnly']) and not any(l.get('matched') for l in pool['leadOnly']), str([(l['key'], l.get('matched'), l.get('platformMatched')) for l in pool['leadOnly']]))
ok('pool sources includes hf/lead skipped flag', all(any(s.get('id') == k for s in pool['sources']) and all('skipped' in s and 'required' in s for s in pool['sources']) for k in ('hf', 'lead', 'deepmind')))
def _strip_urls(o):
    if isinstance(o, dict): return {k: _strip_urls(v) for k, v in o.items() if k not in ('url', 'urls')}
    if isinstance(o, list): return [_strip_urls(x) for x in o]
    if isinstance(o, str): return re.sub(r'https?://\S+', 'URL', o)
    return o
ok('pool non-URL fields no GPT/ChatGPT', not re.search(r'gpt|chatgpt', json.dumps(_strip_urls(pool), ensure_ascii=False), re.I))
raw_official_urls = {r['url'].rstrip('/') for rows in all_cands.values() for r in rows}
ok('pool official URLs preserved valid', all(c['url'].rstrip('/') in raw_official_urls for c in pool['candidates']) and any('introducing-gpt-6-2-cyber' in c['url'].lower() for c in pool['candidates']), str([c['url'] for c in pool['candidates']][:3]))
ok('pool lead URLs preserved', all(l['urls'] and all(u.startswith('http') for u in l['urls']) for l in pool['leadOnly']) and all(any(sg.get('url', '').startswith('http') for sg in l['sources']) for l in pool['leadOnly']), str([(l['key'], l['urls']) for l in pool['leadOnly'][:3]]))
pool_json = json.dumps(pool, ensure_ascii=False).encode('utf-8')
ok('pool <= 100KB', len(pool_json) <= 100 * 1024, str(len(pool_json)))
bad_pool = fa.build_candidate_pool(all_cands, all_status, hf_rows, hf_st, bad_rows, bad_st, TODAY)
ok('bad signals keeps official/HF pool + lead error', bad_pool['summary']['official'] > 0 and bad_pool['leadOnly'] == [] and any(s['id'] == 'lead' and s['ok'] is False for s in bad_pool['sources']))
huge = copy.deepcopy(pool)
for i in range(80):
    huge['leadOnly'].append({'tier': 'lead', 'key': 'k%d' % i, 'query': ('测' * 200), 'score': 1, 'rawValue': 1, 'status': 'new', 'sources': [{'source': 'hn', 'metric': 'x', 'value': 1, 'url': 'https://example.com/' + ('a' * 250)}], 'urls': ['https://example.com/' + ('a' * 250)], 'matched': False})
trimmed = fa.trim_candidate_pool(huge)
ok('pool trim hard <=100KB', len(json.dumps(trimmed, ensure_ascii=False, indent=2).encode('utf-8')) <= 100 * 1024)
# trim tags no infinite loop / indent size
trim_tags = copy.deepcopy(pool)
for i in range(60):
    trim_tags['platformCandidates'].append({'tier': 'platform-candidate', 'org': 'Qwen', 'model': '测'*40, 'vendor': 'Alibaba', 'url': 'https://huggingface.co/Qwen/' + 'a'*80, 'createdAtBj': '2026-12-20', 'tags': ['测试'*20]*8, 'reason': 'ok', 'autoPublishEligible': False})
trimmed2 = fa.trim_candidate_pool(trim_tags)
ok('pool trim platform tags bounded', len(json.dumps(trimmed2, ensure_ascii=False, indent=2).encode('utf-8')) + 1 <= 100 * 1024)
with tempfile.TemporaryDirectory() as td:
    fp = os.path.join(td, 'pool.json'); fa.write_json_atomic(fp, trimmed2)
    ok('pool actual file bytes <= 100KB', os.path.getsize(fp) <= 100 * 1024, str(os.path.getsize(fp)))

# ---------- 2+2 vendor / investor + state preservation ----------
fake_oa = []
for i, d in enumerate(['2026-12-20', '2026-12-19']):
    fake_oa.append({'sourceId': 'openai', 'rawTitle': 'Introducing GPT-7.%d Pro' % i, 'rawDesc': 'Meet GPT-7.%d Pro, our new frontier model for coding and reasoning.' % i, 'url': 'https://openai.com/index/introducing-gpt-7-%d-pro' % i, 'publishedAt': d, 'categories': ['Release']})
fake_gg = []
for i, d in enumerate(['2026-12-18', '2026-12-17']):
    fake_gg.append({'sourceId': 'google', 'rawTitle': 'Introducing Gemini 9.%d Flash' % i, 'rawDesc': 'Meet Gemini 9.%d Flash, our new model for developers and creators.' % i, 'url': 'https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-9-%d/' % i, 'publishedAt': d, 'categories': []})
c22 = {'openai': fake_oa, 'google': fake_gg, 'anthropic': [], 'deepseek': [], 'deepmind': []}
st22 = statuses_for(c22)
pl22 = fa.compute_publish(copy.deepcopy(approved), c22, st22, TODAY, {})
evs22 = pl22.get('new_events') or []
ok('2+2 success with old third-vendor investor', pl22.get('changed') is True and len(evs22) == 5, str(pl22.get('reason')))
if evs22:
    vc22 = {}
    for e in evs22:
        blob = json.dumps({'n': (e.get('evidenceSource') or {}).get('name'), 'u': (e.get('evidenceSource') or {}).get('url'), 't': e.get('title')}, ensure_ascii=False).lower()
        v = 'OpenAI' if 'openai' in blob else ('Anthropic' if 'anthropic' in blob or 'claude' in blob else ('Google' if 'google' in blob or 'gemini' in blob else ''))
        if v: vc22[v] = vc22.get(v, 0) + 1
    ok('2+2 final vendor <=2', all(n <= 2 for n in vc22.values()), str(vc22))
    inv22 = next((e for e in evs22 if 'investor' in (e.get('audience') or [])), None)
    ok('reused investor not bound to new candidate product', inv22 is not None and not any(str(rid).startswith('prod_auto_openai7') or str(rid).startswith('prod_auto_gemini9') for rid in (inv22.get('relatedProductIds') or [])), str(inv22.get('relatedProductIds') if inv22 else None))
    sm22 = next((m for m in (pl22.get('new_state') or {}).get('selected', []) if m.get('lens') == 'investor'), None)
    ok('reused investor selected_meta not wrong source', sm22 is not None and sm22.get('source') == 'reused', str(sm22))
# fail closed when no third vendor anywhere and investor same vendor as 2
approved_fc = copy.deepcopy(approved)
inv = next(e for e in approved_fc['events'] if 'investor' in (e.get('audience') or []))
inv['evidenceSource'] = {'name': 'OpenAI News', 'url': 'https://openai.com/news/'}; inv['title'] = 'OpenAI-7.0 Pro：市场信号'
for e in approved_fc['events']:
    if 'investor' not in (e.get('audience') or []):
        e['evidenceSource'] = {'name': 'OpenAI News', 'url': 'https://openai.com/news/'}; e['title'] = 'OpenAI-6.2 Cyber：新模型'
pl_fc = fa.compute_publish(approved_fc, c22, st22, TODAY, {})
ok('2+2 no third vendor fail closed', pl_fc.get('changed') is False and pl_fc.get('reason') == 'slot_validation_failed', str(pl_fc.get('reason')))
# 2+2 with many same-vendor older candidates + one older third vendor candidate must succeed
many_gg = list(fake_gg)
for i in range(9):
    many_gg.append({'sourceId': 'google', 'rawTitle': 'Introducing Gemini 8.%d Flash' % i, 'rawDesc': 'Meet Gemini 8.%d Flash, our new model for developers and creators.' % i, 'url': 'https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-8-%d/' % i, 'publishedAt': '2026-12-%02d' % (10 + (i % 5)), 'categories': []})
third = {'sourceId': 'anthropic', 'rawTitle': 'Introducing Claude Opus 8', 'rawDesc': 'Meet Claude Opus 8, our new frontier model for coding and reasoning.', 'url': 'https://www.anthropic.com/claude-opus-8', 'publishedAt': '2026-12-12', 'categories': []}
c3 = {'openai': fake_oa, 'google': many_gg, 'anthropic': [third], 'deepseek': [], 'deepmind': []}
appr3 = copy.deepcopy(approved)
for e in appr3['events']:
    e['evidenceSource'] = {'name': 'OpenAI News', 'url': 'https://openai.com/news/'}; e['title'] = 'OpenAI：旧事件'
pl3 = fa.compute_publish(appr3, c3, statuses_for(c3), TODAY, {})
ok('2+2 third-vendor candidate chosen despite many same-vendor', pl3.get('changed') is True and len(pl3.get('new_events') or []) == 5, str(pl3.get('reason')))
if pl3.get('new_events'):
    ok('2+2 third-vendor event included', any(e.get('id') == 'evt_auto_claudeopus8' for e in pl3['new_events']), str([e.get('id') for e in pl3['new_events']]))
# state archive preserved on required failure / early returns
st_fail = copy.deepcopy(all_status)
for s in st_fail:
    if s['id'] == 'openai': s['ok'] = False
state_arch = {'fallbackEvents': [{'id': 'evt_fb'}], 'translations': {'h:x': {'summary_zh': '中文'}}, 'published': {'https://x': {'eventId': 'evt_x'}}}
pl_fail = fa.compute_publish(copy.deepcopy(approved), all_cands, st_fail, TODAY, state_arch)
ns = pl_fail.get('new_state') or {}
ok('required failure fail closed + state archive preserved', pl_fail.get('changed') is False and pl_fail.get('reason') == 'source_error' and len(ns.get('fallbackEvents') or []) == 1 and ns.get('published') == state_arch['published'] and ns.get('translations') == state_arch['translations'], str(pl_fail.get('reason')))
st_opt = copy.deepcopy(all_status)
for s in st_opt:
    if s['id'] == 'deepmind': s['ok'] = False
pl_opt = fa.compute_publish(copy.deepcopy(approved), all_cands, st_opt, TODAY, {})
ok('optional deepmind failure does not block', pl_opt.get('reason') != 'source_error', str(pl_opt.get('reason')))
for rid in fa.REQUIRED_SOURCES:
    st_r = copy.deepcopy(all_status)
    for s in st_r:
        if s['id'] == rid: s['ok'] = False
    pl_r = fa.compute_publish(copy.deepcopy(approved), all_cands, st_r, TODAY, {})
    ok('required fail closed ' + rid, pl_r.get('changed') is False and pl_r.get('reason') == 'source_error' and 'fallbackEvents' in (pl_r.get('new_state') or {}), str(pl_r.get('reason')))
st_missing = [s for s in all_status if s['id'] != 'openai']
pl_m = fa.compute_publish(copy.deepcopy(approved), all_cands, st_missing, TODAY, {})
ok('missing required status fail closed', pl_m.get('changed') is False and pl_m.get('reason') == 'source_error', str(pl_m.get('reason')))

# ---------- gate: new-source approved + seed passes check_frontier --phase=c ----------
with tempfile.TemporaryDirectory() as td:
    tmp_appr = os.path.join(td, 'approved.json'); tmp_seed = os.path.join(td, 'frontier.js')
    na = copy.deepcopy(approved); na['events'] = evs; na['products'] = plan.get('products'); na['contentVersion'] = fa.next_content_version(na.get('contentVersion'), TODAY); na['updated'] = ''; na['contentReviewedAt'] = TODAY; na['contentReviewedBy'] = 'auto-official'; na['autoUpdatedAt'] = TODAY
    json.dump(na, open(tmp_appr, 'w'), ensure_ascii=False, indent=2)
    r = subprocess.run(['node', os.path.join(ROOT, 'scripts', 'build_frontier_seed.js'), '--approved', tmp_appr, '--out', tmp_seed], cwd=ROOT, capture_output=True, text=True)
    ok('build temp seed', r.returncode == 0, r.stderr[-200:])
    r2 = subprocess.run(['node', os.path.join(ROOT, 'scripts', 'check_frontier.js'), '--phase=c', '--approved', tmp_appr, '--seed', tmp_seed], cwd=ROOT, capture_output=True, text=True)
    ok('new-source approved+seed passes check_frontier', r2.returncode == 0, (r2.stdout + r2.stderr)[-400:])
    r_mismatch = subprocess.run(['node', os.path.join(ROOT, 'scripts', 'check_frontier.js'), '--phase=c', '--approved', tmp_appr], cwd=ROOT, capture_output=True, text=True)
    ok('default seed mismatch still fails gate', r_mismatch.returncode != 0, 'default seed mismatch unexpectedly passed')
    # DeepMind event itself through gate
    dm_only = {k: [] for k in fa.SOURCE_META}; dm_only['deepmind'] = dm_cands
    pl_dm = fa.compute_publish(copy.deepcopy(approved), dm_only, statuses_for(dm_only), TODAY, {})
    dm_evs = pl_dm.get('new_events') or []
    has_dm = any('deepmind' in json.dumps(e.get('verificationLog') or {}, ensure_ascii=False).lower() or 'blog.google' in str((e.get('verificationLog') or {}).get('sourceUrl') or '') for e in dm_evs if e.get('autoGenerated'))
    ok('deepmind candidate selected in dm-only plan', pl_dm.get('changed') is True and has_dm, str([e.get('id') for e in dm_evs]))
    if dm_evs:
        dma = copy.deepcopy(approved); dma['events'] = dm_evs; dma['products'] = pl_dm.get('products'); dma['contentVersion'] = fa.next_content_version(dma.get('contentVersion'), TODAY); dma['updated'] = ''; dma['contentReviewedAt'] = TODAY; dma['contentReviewedBy'] = 'auto-official'; dma['autoUpdatedAt'] = TODAY
        dmp = os.path.join(td, 'dm_approved.json'); dms = os.path.join(td, 'dm_frontier.js')
        json.dump(dma, open(dmp, 'w'), ensure_ascii=False, indent=2)
        rb = subprocess.run(['node', os.path.join(ROOT, 'scripts', 'build_frontier_seed.js'), '--approved', dmp, '--out', dms], cwd=ROOT, capture_output=True, text=True)
        rg = subprocess.run(['node', os.path.join(ROOT, 'scripts', 'check_frontier.js'), '--phase=c', '--approved', dmp, '--seed', dms], cwd=ROOT, capture_output=True, text=True)
        ok('deepmind event passes gate', rb.returncode == 0 and rg.returncode == 0, (rb.stderr + rg.stdout + rg.stderr)[-400:])
        # deepmind.google/blog/<slug>/ URL allowed in gate (Python + JS)
        ok('deepmind blog url allowed python', fa.allowed_raw_url('https://deepmind.google/blog/test-gemini-live/'))
        dma2 = copy.deepcopy(dma)
        for e in dma2['events']:
            if e.get('autoGenerated') and isinstance(e.get('verificationLog'), dict):
                e['verificationLog']['sourceUrl'] = 'https://deepmind.google/blog/test-gemini-live/'
                e['evidenceSource'] = {'name': 'Google DeepMind', 'url': 'https://deepmind.google/blog/test-gemini-live/'}
                break
        dmp2 = os.path.join(td, 'dm_approved2.json'); dms2 = os.path.join(td, 'dm_frontier2.js')
        json.dump(dma2, open(dmp2, 'w'), ensure_ascii=False, indent=2)
        rb2 = subprocess.run(['node', os.path.join(ROOT, 'scripts', 'build_frontier_seed.js'), '--approved', dmp2, '--out', dms2], cwd=ROOT, capture_output=True, text=True)
        rg2 = subprocess.run(['node', os.path.join(ROOT, 'scripts', 'check_frontier.js'), '--phase=c', '--approved', dmp2, '--seed', dms2], cwd=ROOT, capture_output=True, text=True)
        ok('deepmind.google blog URL passes gate', rb2.returncode == 0 and rg2.returncode == 0, (rb2.stderr + rg2.stdout + rg2.stderr)[-400:])
    # gate negative: absolute claim / non-allowlist URL / lead field
    bad = copy.deepcopy(na); bad['events'][0]['summaryZh'] = '这是最强模型'
    json.dump(bad, open(tmp_appr, 'w'), ensure_ascii=False, indent=2)
    rbn = subprocess.run(['node', os.path.join(ROOT, 'scripts', 'build_frontier_seed.js'), '--approved', tmp_appr, '--out', tmp_seed], cwd=ROOT, capture_output=True, text=True)
    r3 = subprocess.run(['node', os.path.join(ROOT, 'scripts', 'check_frontier.js'), '--phase=c', '--approved', tmp_appr, '--seed', tmp_seed], cwd=ROOT, capture_output=True, text=True)
    ok('gate rejects absolute claim in auto event', rbn.returncode == 0 and r3.returncode != 0, 'gate unexpectedly passed; build=' + str(rbn.returncode))

# existing curated fallback with GPT in ids must still pass gate (curated exemption)
state_cur = json.load(open(os.path.join(ROOT, 'pipeline', 'frontier_auto_state.json'), encoding='utf-8'))
cur_fb = next((e for e in state_cur.get('fallbackEvents') or [] if e.get('id') == 'evt_gpt63_astra'), None)
ok('curated fallback fixture exists', cur_fb is not None)
if cur_fb is not None:
    with tempfile.TemporaryDirectory() as td:
        ap = os.path.join(td, 'approved.json'); sp = os.path.join(td, 'frontier.js')
        ca = copy.deepcopy(approved)
        aud = cur_fb.get('audience') or ['generalist']
        # swap out one event with same primary lens, keep 5 events/2-2-1
        for i, e in enumerate(ca['events']):
            if 'investor' not in (e.get('audience') or []) and (e.get('audience') or [None])[0] == aud[0]:
                ca['events'][i] = copy.deepcopy(cur_fb); break
        json.dump(ca, open(ap, 'w'), ensure_ascii=False, indent=2)
        rb = subprocess.run(['node', os.path.join(ROOT, 'scripts', 'build_frontier_seed.js'), '--approved', ap, '--out', sp], cwd=ROOT, capture_output=True, text=True)
        rg = subprocess.run(['node', os.path.join(ROOT, 'scripts', 'check_frontier.js'), '--phase=c', '--approved', ap, '--seed', sp], cwd=ROOT, capture_output=True, text=True)
        ok('curated fallback evt_gpt63_astra passes gate (exempt from auto scan)', rb.returncode == 0 and rg.returncode == 0, (rb.stderr + rg.stdout + rg.stderr)[-400:])

# ---------- dry-run writes nothing ----------
with tempfile.TemporaryDirectory() as td:
    ap = os.path.join(td, 'approved.json'); stp = os.path.join(td, 'state.json'); cp = os.path.join(td, 'candidates.json'); sp = os.path.join(td, 'seed.js')
    shutil.copy(os.path.join(FIX27, 'frontier_baseline.json'), ap)
    json.dump({'translations': {}, 'published': {}}, open(stp, 'w'))
    before = open(ap, 'rb').read(), open(stp, 'rb').read()
    r = subprocess.run([sys.executable, os.path.join(ROOT, 'pipeline', 'frontier_auto.py'), '--approved', ap, '--state', stp, '--seed-out', sp, '--candidates-out', cp, '--fixtures-dir', FIX27, '--today', '2026-12-22', '--dry-run'], cwd=ROOT, capture_output=True, text=True)
    ok('dry-run exits 0', r.returncode == 0, r.stderr[-300:])
    ok('dry-run writes nothing', (open(ap, 'rb').read(), open(stp, 'rb').read()) == before and not os.path.exists(cp) and not os.path.exists(sp))

# seed build failure: approved/state/candidates untouched
with tempfile.TemporaryDirectory() as td:
    fx = os.path.join(td, 'fixtures'); os.makedirs(fx)
    for fn in os.listdir(FIX27):
        shutil.copy(os.path.join(FIX27, fn), os.path.join(fx, fn))
    for fn in ('deepmind.rss', 'deepmind_pages.json'):
        shutil.copy(os.path.join(FIX211, fn), os.path.join(fx, fn))
    ap = os.path.join(td, 'approved.json'); stp = os.path.join(td, 'state.json'); cp = os.path.join(td, 'cand.json')
    shutil.copy(os.path.join(FIX27, 'frontier_baseline.json'), ap)
    json.dump({'translations': {}, 'published': {}}, open(stp, 'w'))
    before_a = open(ap, 'rb').read(); before_s = open(stp, 'rb').read()
    r = subprocess.run([sys.executable, os.path.join(ROOT, 'pipeline', 'frontier_auto.py'), '--approved', ap, '--state', stp, '--candidates-out', cp, '--seed-out', os.path.join(td, 'no_such_dir', 'frontier.js'), '--fixtures-dir', fx, '--today', TODAY], cwd=ROOT, capture_output=True, text=True)
    ok('seed failure exits nonzero', r.returncode != 0, r.stderr[-200:])
    ok('seed failure leaves approved/state/candidates untouched', open(ap, 'rb').read() == before_a and open(stp, 'rb').read() == before_s and not os.path.exists(cp))
# atomic write
with tempfile.TemporaryDirectory() as td:
    fp = os.path.join(td, 'x.json'); fa.write_json_atomic(fp, {'a': 1})
    ok('atomic write valid & no tmp', json.load(open(fp)) == {'a': 1} and not os.path.exists(fp + '.tmp'))

print('\nFRONTIER_MULTISOURCE_CHECK_OK' if not fails else '\nFRONTIER_MULTISOURCE_CHECK_FAILED %d %s' % (len(fails), fails[:12]))
sys.exit(1 if fails else 0)
