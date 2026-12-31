#!/usr/bin/env python3
"""Publish one finished guide that has been waiting off-site (see .github/workflows/publish-scheduled-guide.yml).

Usage: python3 scripts/publish_scheduled.py HOLDING_FOLDER
The holding folder has guide.html, entry.json (its data/articles.json entry) and images/.
Dates in the page and listing are set to the actual publication day (US Eastern).
Does nothing if the guide is already published. Never touches other guides.
"""
import datetime, json, os, re, shutil, subprocess, sys
from zoneinfo import ZoneInfo

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)
src = os.path.abspath(sys.argv[1])
entry = json.load(open(os.path.join(src, 'entry.json'), encoding='utf-8'))
reg = json.load(open('data/articles.json', encoding='utf-8'))
if any(a['slug'] == entry['slug'] for a in reg['articles']):
    print('already published:', entry['slug']); sys.exit(0)

today = datetime.datetime.now(ZoneInfo('America/New_York')).date()
iso, long = today.isoformat(), f'{today:%B} {today.day}, {today.year}'
page = open(os.path.join(src, 'guide.html'), encoding='utf-8').read()
old = datetime.date.fromisoformat(entry['published'])
page = page.replace(old.isoformat(), iso).replace(f'{old:%B} {old.day}, {old.year}', long)
assert 'noindex' not in page and f'"datePublished": "{iso}"' in page
open(f"guides/{entry['slug']}.html", 'w', encoding='utf-8').write(page)
for f in os.listdir(os.path.join(src, 'images')):
    shutil.copy(os.path.join(src, 'images', f), os.path.join('images/guides', f))

entry.update(status='published', published=iso, updated=iso)
last = max(i for i, a in enumerate(reg['articles']) if a['collection'] == entry['collection'])
reg['articles'].insert(last + 1, entry)
open('data/articles.json', 'w', encoding='utf-8').write(json.dumps(reg, indent=2, ensure_ascii=False) + '\n')
subprocess.run([sys.executable, 'scripts/build_editorial.py'], check=True)

# keep a single /guides line in the sitemap
lines, seen = [], False
for l in open('sitemap.xml', encoding='utf-8'):
    if '/guides</loc>' in l:
        if seen: continue
        seen = True
    lines.append(l)
open('sitemap.xml', 'w', encoding='utf-8').write(''.join(lines))
print('prepared', entry['slug'], 'for', iso)
