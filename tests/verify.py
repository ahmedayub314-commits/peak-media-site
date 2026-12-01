#!/usr/bin/env python3
"""Verify the built site: links, headings, a11y basics, meta, weight."""
import re, pathlib, sys, json
from html.parser import HTMLParser

SITE = pathlib.Path(__file__).resolve().parent.parent
DIST = SITE / "dist"
# the build can serve from a subpath (GitHub Pages project site); strip it
# before resolving links, otherwise every internal link reads as broken
_c = json.loads((DIST.parent / "content.json").read_text())
BASE = (_c.get("site", {}).get("base_path") or "").strip("/")

pages = sorted(DIST.glob("*.html"))
problems, notes = [], []


class Scan(HTMLParser):
    def __init__(self):
        super().__init__()
        self.h = []           # heading levels in order
        self.imgs_no_alt = 0
        self.imgs = 0
        self.links = []
        self.inputs_unlabelled = []
        self.ids = set()
        self.labels_for = set()
        self.aria_labelledby = set()
        self.buttons_empty = 0
        self.lang = None
        self.title = False
        self._in_title = False
        self.title_text = ""
        self.iframes_no_title = 0

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if a.get("id"):
            self.ids.add(a["id"])
        if tag == "html":
            self.lang = a.get("lang")
        if tag == "title":
            self._in_title = True
            self.title = True
        if tag in ("h1", "h2", "h3", "h4", "h5", "h6"):
            self.h.append(int(tag[1]))
        if tag == "img":
            self.imgs += 1
            if "alt" not in a:
                self.imgs_no_alt += 1
        if tag == "iframe" and not a.get("title"):
            self.iframes_no_title += 1
        if tag == "a" and a.get("href"):
            self.links.append(a["href"])
        if tag == "label" and a.get("for"):
            self.labels_for.add(a["for"])
        if tag in ("input", "select", "textarea"):
            if a.get("type") in ("hidden", "submit", "button"):
                return
            if not (a.get("aria-label") or a.get("aria-labelledby") or a.get("id")):
                self.inputs_unlabelled.append(tag + ":" + str(a.get("name")))

    def handle_endtag(self, tag):
        if tag == "title":
            self._in_title = False

    def handle_data(self, d):
        if self._in_title:
            self.title_text += d


for pg in pages:
    html = pg.read_text()
    s = Scan()
    s.feed(html)
    name = pg.name

    # one h1, and it must be first
    h1s = [x for x in s.h if x == 1]
    if len(h1s) != 1:
        problems.append(f"{name}: {len(h1s)} <h1> (want exactly 1)")
    elif s.h and s.h[0] != 1:
        problems.append(f"{name}: first heading is h{s.h[0]}, not h1")

    # heading levels must not skip
    for a, b in zip(s.h, s.h[1:]):
        if b > a + 1:
            problems.append(f"{name}: heading jumps h{a} -> h{b}")
            break

    if s.lang != "en":
        problems.append(f"{name}: html lang={s.lang!r}")
    if not s.title_text.strip():
        problems.append(f"{name}: empty <title>")
    if s.imgs_no_alt:
        problems.append(f"{name}: {s.imgs_no_alt}/{s.imgs} <img> without alt")
    if s.iframes_no_title:
        problems.append(f"{name}: {s.iframes_no_title} <iframe> without title")

    # every labelled input id should exist; every visible input should be reachable
    for fid in s.labels_for:
        if fid not in s.ids:
            problems.append(f"{name}: <label for='{fid}'> has no matching element")

    # a Jinja key that collides with a dict method (copy, items, keys, get)
    # renders the bound method instead of the value, silently
    for leak in ("built-in method", "&lt;bound method", "<generator object", "Undefined"):
        if leak in html:
            problems.append(f"{name}: template leaked a Python object ({leak})")

    # meta
    if 'name="description"' not in html:
        problems.append(f"{name}: no meta description")
    desc = re.search(r'name="description" content="([^"]*)"', html)
    if desc and not (50 <= len(desc.group(1)) <= 300):
        notes.append(f"{name}: description is {len(desc.group(1))} chars")
    if 'property="og:image"' not in html:
        problems.append(f"{name}: no og:image")

    # internal links resolve
    for href in s.links:
        if href.startswith(("http", "mailto:", "tel:", "#")):
            continue
        path = href.split("#")[0].split("?")[0]
        if BASE and path.lstrip("/").startswith(BASE + "/"):
            path = "/" + path.lstrip("/")[len(BASE) + 1:]
        elif BASE and path.strip("/") == BASE:
            path = "/"
        if not path or path == "/":
            continue
        target = DIST / path.lstrip("/")
        if not target.exists():
            problems.append(f"{name}: broken link -> {href}")

    notes.append(f"{name:<18} {len(html)/1024:5.1f} KB   h1={len(h1s)}  imgs={s.imgs}  links={len(s.links)}")

# CSS math: + and - inside clamp()/calc()/min()/max() need whitespace on both
# sides. Without it the browser discards the whole declaration and says
# nothing. Fifteen of these shipped from the first build, which is why the
# stat numbers, the hero padding and the pull quote all rendered at defaults.
_fn = re.compile(r"\b(clamp|calc|min|max)\(([^;{}]*)\)")
for cssf in sorted((SITE / "css").glob("*.css")):
    for n, line in enumerate(cssf.read_text().split("\n"), 1):
        for m in _fn.finditer(line):
            if re.search(r"[0-9a-z%)][+][.0-9(a-z]", m.group(2)):
                problems.append(f"css/{cssf.name}:{n}: unspaced + in {m.group(0)[:48]} (declaration is dropped)")

# asset weight
total = sum(f.stat().st_size for f in DIST.rglob("*") if f.is_file())
css = sum(f.stat().st_size for f in (DIST / "css").glob("*.css"))
js = sum(f.stat().st_size for f in (DIST / "js").glob("*.js"))
fonts = sum(f.stat().st_size for f in (DIST / "assets/fonts").glob("*")) if (DIST / "assets/fonts").exists() else 0

print("PAGES")
for n in notes:
    print("  " + n)
print(f"\nWEIGHT   css {css/1024:.0f} KB   js {js/1024:.0f} KB   fonts {fonts/1024:.0f} KB   total dist {total/1024:.0f} KB")

print(f"\nPROBLEMS ({len(problems)})")
if not problems:
    print("  none")
for p in problems:
    print("  x " + p)
sys.exit(1 if problems else 0)
