#!/usr/bin/env python3
"""Copies the current firmware, SQL and link file into guide.html, so the guide always shows the real code.
Run after changing any of them:  python3 tools/build_guide.py"""
import pathlib, re

root = pathlib.Path(__file__).resolve().parent.parent
guide = root / 'guide.html'


def fill(m):
    text = (root / m[2]).read_text()
    if '</script' in text.lower():
        raise SystemExit(f'{m[2]} contains </script and cannot be put in the page')
    return f'{m[1]}\n{text}</script>'


html, n = re.subn(r'(<script type="text/plain" data-file="([^"]+)">).*?</script>', fill, guide.read_text(), flags=re.S)
guide.write_text(html)
print(f'guide.html: {n} files put in, {len(html) // 1024} KB')
