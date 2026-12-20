#!/usr/bin/env python3
"""根据 pipeline/landing-pages.json 生成固定路径的模型/系列落地页，并注册到 app.json。"""
import json
import html
import re
import argparse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONF = json.loads((ROOT / 'pipeline' / 'landing-pages.json').read_text(encoding='utf-8'))
MP = ROOT / 'miniprogram'

def sanitize_gpt(s):
    s = str(s or '')
    s = s.replace('OpenAI GPT-', 'OpenAI-').replace('ChatGPT', 'OpenAI').replace('GPT', 'OpenAI')
    import re as _re
    return _re.sub(r'OpenAI\s+OpenAI', 'OpenAI', s)

def base_name(name):
    return re.sub(r'\s*\([^()]*\)\s*$', '', str(name)).strip()

def slugify(name):
    base = base_name(name)
    s = base.lower()
    s = s.replace('gpt-image', 'gpt-image')
    s = re.sub(r'[^a-z0-9]+', '-', s).strip('-')
    return s

def load_rankings(path):
    p = (ROOT / path).resolve() if not Path(path).is_absolute() else Path(path)
    if p.exists() and p.suffix == '.json':
        try:
            return json.loads(p.read_text(encoding='utf-8'))
        except Exception:
            pass
    # fallback: miniprogram/data/rankings.js
    js = MP / 'data' / 'rankings.js'
    if js.exists():
        t = js.read_text(encoding='utf-8')
        i = t.find('{')
        try:
            return json.loads(t[i:].rstrip().rstrip(';'))
        except Exception:
            pass
    return {}

def build_models(conf, rankings):
    rules = conf.get('modelRules') or {}
    if not rules:
        return conf.get('models', [])
    selected = []
    seen = set()
    def add(name, slug=None, title=None):
        if not name or base_name(name).lower() in seen:
            return
        seen.add(base_name(name).lower())
        selected.append({'name': name, 'slug': slug or slugify(name), 'title': sanitize_gpt(title) if title else sanitize_gpt(base_name(name) + ' 排名与价格')})
    for m in rules.get('pinned', []):
        add(m.get('name'), m.get('slug'), m.get('title'))
    data = rankings.get('data') or {}
    for cat, n in (rules.get('topN') or {}).items():
        rows = (data.get(cat) or {}).get('overall') or []
        for row in rows[:int(n)]:
            add(row.get('name'))
    # rising: text overall delta >= threshold
    if rules.get('risingMinDelta'):
        rows = (data.get('text') or {}).get('overall') or []
        risen = [r for r in rows if (r.get('delta') or 0) >= int(rules['risingMinDelta'])]
        for row in sorted(risen, key=lambda r: (-(r.get('delta') or 0), r.get('rank') or 999))[:int(rules.get('risingLimit') or 0)]:
            add(row.get('name'))
    maxn = int(rules.get('maxModels') or 31)
    return selected[:maxn]

ap = argparse.ArgumentParser()
ap.add_argument('--data', default=str(ROOT / 'pipeline' / 'rankings.json'))
args, _ = ap.parse_known_args()
rankings = load_rankings(args.data)
MODELS = build_models(CONF, rankings)
CONF['models'] = MODELS

# runtime config
js = '// 自动生成：pipeline/generate_landing_pages.py\nmodule.exports = ' + json.dumps(CONF, ensure_ascii=False) + ';\n'
(MP / 'utils' / 'landing-config.js').write_text(js, encoding='utf-8')

WXML = '<import src="../../templates/model-landing.wxml"/>\n<template is="model-landing" data="{{...landing}}"/>\n'
WXSS = '@import "../../styles/model-landing.wxss";\n'

def write_page(path, title, js_body):
    # path = pages/model-<slug>/model-<slug>
    parts = path.split('/')
    folder = MP / parts[0] / parts[1]
    folder.mkdir(parents=True, exist_ok=True)
    base = parts[2]
    (folder / (base + '.js')).write_text(js_body, encoding='utf-8')
    (folder / (base + '.json')).write_text(json.dumps({'navigationBarTitleText': title}, ensure_ascii=False, indent=2), encoding='utf-8')
    (folder / (base + '.wxml')).write_text(WXML, encoding='utf-8')
    (folder / (base + '.wxss')).write_text(WXSS, encoding='utf-8')

for m in MODELS:
    slug = m['slug']
    path = f'pages/model-{slug}/model-{slug}'
    js_body = ("var create = require('../../utils/landing-page.js');\n"
               "Page(create({ kind: 'model', name: " + json.dumps(m['name'], ensure_ascii=False) + ", slug: " + json.dumps(slug) + " }));\n")
    write_page(path, m['title'], js_body)

for f in CONF['families']:
    f['title'] = sanitize_gpt(f.get('title') or '') if not f.get('title', '').startswith('OpenAI') else f['title']
for f in CONF['families']:
    slug = f['slug']
    path = f'pages/family-{slug}/family-{slug}'
    js_body = ("var create = require('../../utils/landing-page.js');\n"
               "Page(create({ kind: 'family', familyId: " + json.dumps(f['id']) + ", slug: " + json.dumps(slug) + " }));\n")
    write_page(path, sanitize_gpt(f['title']), js_body)

# scene generation
for sc in CONF.get('scenes', []):
    if sc.get('generate') is False:
        continue
    slug = sc['slug']
    for _k in ('title', 'navTitle', 'subtitle', 'heroDesc'):
        if sc.get(_k): sc[_k] = sanitize_gpt(sc[_k])
    sc['paragraphs'] = [sanitize_gpt(x) for x in (sc.get('paragraphs') or [])]
    folder = MP / 'pages' / ('scene-' + slug)
    folder.mkdir(parents=True, exist_ok=True)
    base = 'scene-' + slug
    js_body = ("var create = require('../../utils/board-page.js');\n"
               "Page(create({ shareTitle: " + json.dumps(sc['title'], ensure_ascii=False) +
               ", path: " + json.dumps('/pages/scene-' + slug + '/scene-' + slug, ensure_ascii=False) +
               ", deepLink: " + json.dumps('/pages/index/index?category=' + sc['category'] + '&dim=' + sc['dim'], ensure_ascii=False) + " }));\n")
    (folder / (base + '.js')).write_text(js_body, encoding='utf-8')
    (folder / (base + '.json')).write_text(json.dumps({
        'navigationBarTitleText': sc['navTitle'],
        'usingComponents': {'board': '/components/board/board'}
    }, ensure_ascii=False, indent=2), encoding='utf-8')
    (folder / (base + '.wxss')).write_text('@import "../../styles/board-page.wxss";\n', encoding='utf-8')
    paras = sc.get('paragraphs', [])
    para_xml = '\n'.join('    <text class="scene-p">' + html.escape(x) + '</text>' for x in paras)
    related = [x for x in CONF.get('scenes', []) if x['slug'] != slug and x['slug'] in sc.get('related', [])]
    rel_xml = '\n'.join('      <navigator class="scene-link" url="' + html.escape(r.get('pagePath') or ('/pages/scene-' + r['slug'] + '/scene-' + r['slug'])) + '">' + html.escape(r['navTitle']) + '</navigator>' for r in related)
    wxml = ('<view class="page">\n'
            '  <view class="hero">\n'
            '    <text class="hero-title">' + html.escape(sc['title']) + '</text>\n'
            '    <text class="hero-sub">' + html.escape(sc['subtitle']) + '</text>\n'
            '    <text class="hero-desc">' + html.escape(sc['heroDesc']) + '</text>\n'
            '  </view>\n'
            '  <board id="board" category="' + html.escape(sc['category']) + '" dim="' + html.escape(sc['dim']) + '" limit="{{20}}" />\n'
            '  <view class="scene-body">\n' + para_xml + '\n  </view>\n'
            '  <view class="scene-links">\n'
            '    <text class="scene-links-label">相关场景</text>\n'
            '    <view class="scene-links-row">\n' + rel_xml + '\n' +
            ('      <navigator class="scene-link" url="/pages/board-image/board-image">AI画图模型排行</navigator>\n' if slug == 'vision' else '') +
            '      <navigator class="scene-link" url="/pages/methodology/methodology">评分方法论</navigator>\n' +
            '    </view>\n'
            '  </view>\n'
            '  <navigator class="more-link" open-type="switchTab" url="/pages/index/index">查看完整榜单 →</navigator>\n'
            '  <view class="page-foot"><text>数据来自 LMArena 人类盲测；名次为同榜点估计，不构成选型结论。</text></view>\n'
            '</view>\n')
    (folder / (base + '.wxml')).write_text(wxml, encoding='utf-8')

app_path = MP / 'app.json'
app = json.loads(app_path.read_text(encoding='utf-8'))
paths = []
for m in MODELS:
    paths.append(f"pages/model-{m['slug']}/model-{m['slug']}")
for f in CONF['families']:
    paths.append(f"pages/family-{f['slug']}/family-{f['slug']}")
for sc in CONF.get('scenes', []):
    if sc.get('generate') is not False:
        paths.append(f"pages/scene-{sc['slug']}/scene-{sc['slug']}")
for p in paths:
    if p not in app['pages']:
        app['pages'].append(p)
app_path.write_text(json.dumps(app, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
gen = {'source': str(args.data), 'lastUpdated': rankings.get('lastUpdated'), 'modelCount': len(MODELS), 'models': MODELS}
(ROOT / 'pipeline' / 'landing-pages.generated.json').write_text(json.dumps(gen, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print('generated', len(MODELS), 'model pages,', len(CONF['families']), 'family pages,', len(CONF.get('scenes', [])), 'scene pages')
