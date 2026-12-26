#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""外部信号名称（HF/OpenRouter org/model、带 :free/:tee 后缀）→ 榜单模型名称归一匹配。"""
import re, unicodedata

def normalize_model_name(s):
    s = str(s or '').strip().lstrip('~')
    s = re.sub(r'^[A-Za-z0-9_.-]+/', '', s)   # 去掉 org/ 前缀
    s = re.sub(r':[A-Za-z0-9_-]+$', '', s)    # 去掉 :free / :tee / :batch 后缀
    s = re.sub(r'\s+', ' ', s)
    return s.strip()

def canonical(s):
    s = unicodedata.normalize('NFKC', str(s or '')).lower()
    return re.sub(r'[^a-z0-9一-鿿]+', '', s)

def query_keys(s):
    raw = normalize_model_name(s)
    keys = {canonical(s), canonical(raw)}
    cleaned = re.sub(r'\b(preview|beta|latest|free|tee|batch)\b', '', raw, flags=re.I)
    keys.add(canonical(cleaned))
    return {k for k in keys if k}

def rankings_index(rankings):
    idx = {}
    for _, dims in ((rankings or {}).get('data') or {}).items():
        for _, rows in (dims or {}).items():
            if not isinstance(rows, list):
                continue
            for r in rows:
                if not isinstance(r, dict) or not r.get('name'):
                    continue
                for k in query_keys(r['name']):
                    idx.setdefault(k, r['name'])
    return idx

def find_rankings_model(rankings, query):
    idx = rankings_index(rankings)
    keys = [k for k in query_keys(query) if k]
    for k in keys:
        if k in idx:
            return idx[k]
    # 版本/日期后缀的保守前缀匹配（至少 10 字符，避免短名误配）
    for k in keys:
        if len(k) < 10:
            continue
        for rk, name in idx.items():
            if len(rk) >= 10 and (k.startswith(rk) or rk.startswith(k)):
                return name
    return None
