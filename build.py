#!/usr/bin/env python3
"""
Peak Media static site builder.

  python build.py            -> build into dist/
  python build.py --serve    -> build, then serve dist/ on :8899 and rebuild on change

Everything a human needs to edit lives in content.json.
Templates in pages/ and partials/ are Jinja2.
"""
from __future__ import annotations
import json, os, re, shutil, sys, time, hashlib
from pathlib import Path
from jinja2 import Environment, FileSystemLoader, StrictUndefined

ROOT = Path(__file__).parent.resolve()
DIST = ROOT / "dist"
CONTENT = ROOT / "content.json"

# ---------------------------------------------------------------- helpers

def money(v):
    """4500000 -> $4.5M ; 125000 -> $125K ; 940 -> $940"""
    try: n = float(v)
    except (TypeError, ValueError): return v
    sign = "-" if n < 0 else ""
    n = abs(n)
    if n >= 1_000_000_000: return f"{sign}${n/1_000_000_000:.2f}".rstrip("0").rstrip(".") + "B"
    if n >= 1_000_000:     return f"{sign}${n/1_000_000:.1f}".rstrip("0").rstrip(".") + "M"
    if n >= 1_000:         return f"{sign}${n/1_000:.0f}K"
    return f"{sign}${n:,.0f}"

def comma(v):
    try: return f"{float(v):,.0f}"
    except (TypeError, ValueError): return v

def smartquote(s):
    """Typographer's quotes + dashes for body copy."""
    if not isinstance(s, str): return s
    s = re.sub(r'(^|[\s(\[])"', r'\1“', s)
    s = s.replace('"', '”')
    s = re.sub(r"(\w)'(\w)", r"\1’\2", s)
    s = re.sub(r"(^|[\s(\[])'", r"\1‘", s)
    s = s.replace("'", "’")
    return s

def sparkpath(values, w=100, h=28, pad=2, smooth=True, lo=None, hi=None):
    """Array of numbers -> smooth SVG path 'd' for a sparkline.

    lo/hi pin the Y domain. Two series drawn on one chart MUST share a
    domain or the smaller one is silently rescaled to look like the
    larger one, which is a lie dressed as a chart.
    """
    vals = [float(v) for v in values]
    if len(vals) < 2: return ""
    lo = min(vals) if lo is None else float(lo)
    hi = max(vals) if hi is None else float(hi)
    rng = (hi - lo) or 1.0
    n = len(vals) - 1
    pts = [((w - pad * 2) * i / n + pad,
            h - pad - (h - pad * 2) * ((v - lo) / rng)) for i, v in enumerate(vals)]
    if not smooth:
        return "M" + " L".join(f"{x:.2f} {y:.2f}" for x, y in pts)
    # Catmull-Rom -> cubic bezier, tension 0.5
    d = [f"M{pts[0][0]:.2f} {pts[0][1]:.2f}"]
    for i in range(len(pts) - 1):
        p0 = pts[i - 1] if i > 0 else pts[i]
        p1, p2 = pts[i], pts[i + 1]
        p3 = pts[i + 2] if i + 2 < len(pts) else p2
        c1 = (p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6)
        c2 = (p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6)
        d.append(f"C{c1[0]:.2f} {c1[1]:.2f} {c2[0]:.2f} {c2[1]:.2f} {p2[0]:.2f} {p2[1]:.2f}")
    return "".join(d)

def areapath(values, w=100, h=28, pad=2, lo=None, hi=None):
    """Closed area under the sparkline, for a gradient fill."""
    line = sparkpath(values, w, h, pad, True, lo, hi)
    if not line: return ""
    return f"{line} L{w-pad:.2f} {h} L{pad:.2f} {h} Z"

def bars(values, w=100, h=28, gap=0.22):
    """Array -> list of {x,y,w,h} rects for a mini bar chart."""
    vals = [float(v) for v in values]
    if not vals: return []
    hi = max(vals) or 1.0
    step = w / len(vals)
    bw = step * (1 - gap)
    out = []
    for i, v in enumerate(vals):
        bh = max(1.0, (v / hi) * h)
        out.append({"x": round(i * step + (step - bw) / 2, 2), "y": round(h - bh, 2),
                    "w": round(bw, 2), "h": round(bh, 2), "v": v})
    return out

_STAGE = None

def statfmt(entry):
    """Render a stat band value at BUILD time.

    This used to ship `0` in the DOM and animate up from a deferred script,
    so a slow load showed "0 ad spend managed". The number is the claim; it
    renders server-side or not at all.
    """
    v, kind = entry.get("value"), entry.get("fmt", "num")
    dp = entry.get("dp")
    if kind == "money":
        out = money(v)
        if dp is not None and "." in out and int(dp) == 0:
            out = out.split(".")[0] + out[-1] if out[-1].isalpha() else out
    elif kind == "x":
        out = f"{float(v):.1f}x"
    elif kind == "pct":
        out = f"{float(v):.{int(dp or 0)}f}%"
    else:
        out = comma(v)
    return out + (entry.get("suffix") or "")


def assethash(relpath):
    """Cache-busting query for a built asset."""
    f = (_STAGE or DIST) / relpath.lstrip("/")
    if not f.exists(): return ""
    return "?v=" + hashlib.md5(f.read_bytes()).hexdigest()[:8]

# ---------------------------------------------------------------- build

def reconcile_dashboard(data):
    """Derive the dashboard header KPIs from its campaign rows.

    Nothing in the sample dashboard is typed twice, so the header can never
    drift away from the table underneath it.
    """
    d = (data.get("proof") or {}).get("dashboard")
    if not d or not d.get("rows"):
        return

    def num(v):
        return float(str(v).replace("$", "").replace(",", "").replace("%", "") or 0)

    rows = d["rows"]
    spend = sum(num(r["spend"]) for r in rows)
    purchases = sum(int(num(r["purchases"])) for r in rows)
    revenue = sum(num(r["spend"]) * num(r["roas"]) for r in rows)

    # recompute each row's cost per purchase so it matches its own two numbers
    for r in rows:
        p = int(num(r["purchases"]))
        if p:
            r["cpa"] = f"${num(r['spend']) / p:,.2f}"

    roas = revenue / spend if spend else 0
    cpa = spend / purchases if purchases else 0

    # Keyed on a stable `metric`, never on the display label. An earlier
    # version matched on the label text, so shortening "Purchase ROAS" to
    # "ROAS" silently switched the derivation off and two stale typed values
    # shipped against a table that disagreed with them.
    health = {k.get("metric"): k for k in d.get("health", [])}
    impressions = num(health["impressions"]["value"]) if "impressions" in health else 0
    clicks = num(health["clicks"]["value"]) if "clicks" in health else 0
    derived = {
        "spend": f"${spend:,.0f}",
        "roas": f"{roas:.2f}",
        "cpa": f"${cpa:,.2f}",
        "purchases": f"{purchases:,}",
        "impressions": f"{impressions:,.0f}",
        "clicks": f"{clicks:,.0f}",
        "ctr": f"{(clicks / impressions * 100) if impressions else 0:.2f}%",
        "cpm": f"${(spend / impressions * 1000) if impressions else 0:,.2f}",
    }
    for k in list(d.get("kpis", [])) + list(d.get("health", [])):
        m = k.get("metric")
        if m not in derived:
            raise ContentError(
                f'dashboard KPI "{k.get("label")}" has no derivable `metric` '
                f'(got {m!r}). A typed dashboard number can drift from its table.')
        k["value"] = derived[m]

    # scale the trend series so the chart totals match the table totals
    ser = d.get("series") or {}
    for key, total in (("revenue", revenue), ("spend", spend)):
        arr = ser.get(key)
        if arr and sum(arr):
            f = total / sum(arr)
            ser[key] = [round(v * f, 2) for v in arr]


class ContentError(Exception):
    pass


def validate(data):
    """Refuse to build content that would be a legal or credibility problem.

    The FTC's 2023 Endorsement Guides (16 CFR 255.2(b)) and the 2024 Rule on
    Consumer Reviews (16 CFR 465) mean a results claim needs substantiation or
    a disclosed typical result. The FTC has specifically tested and REJECTED
    "results not typical" style disclaimers, so a footer hedge is not a fix.
    The fix is the method and the denominator next to the number.

    So: every case-study metric must carry a `method`, every named client must
    carry a `consent` note, and every testimonial must be attributable.
    """
    errors, warnings = [], []

    for i, case in enumerate(data.get("cases", [])):
        if case.get("placeholder"):
            continue
        who = case.get("client", f"case #{i+1}")
        if not case.get("consent"):
            errors.append(
                f'case "{who}": no `consent` recorded. Name a client or publish their '
                f'numbers only with written permission naming this specific asset.')
        for m in case.get("metrics", []):
            if not m.get("method"):
                errors.append(
                    f'case "{who}" metric "{m.get("figure","?")} {m.get("label","")}": '
                    f'missing `method`. Every figure needs its baseline, window and '
                    f'denominator in the same visual unit as the number.')

    for i, t in enumerate(data.get("testimonials", {}).get("items", [])):
        if t.get("placeholder"):
            warnings.append(f'testimonial #{i+1} is still a placeholder')
            continue
        missing = [k for k in ("quote", "name", "role") if not t.get(k)]
        if missing:
            errors.append(f'testimonial #{i+1}: missing {", ".join(missing)}. '
                          f'An unattributed quote is worth less than no quote.')

    for s_ in data.get("screenshots", {}).get("items", []):
        if s_.get("placeholder"):
            warnings.append(f'screenshot "{s_.get("caption","?")}" is still a placeholder')
        elif not s_.get("consent"):
            errors.append(f'screenshot "{s_.get("caption","?")}": no `consent` recorded. '
                          f'Ad-account metrics are normally the client\'s confidential '
                          f'business information.')

    site = data.get("site", {})

    # Demo content is allowed, but it must never reach the live domain by accident.
    if site.get("demo_mode"):
        fabricated = []
        if data.get("clients", {}).get("demo"):
            fabricated.append(f"{len(data['clients'].get('logos', []))} client wordmarks")
        n = sum(1 for t in data.get("testimonials", {}).get("items", []) if t.get("demo"))
        if n:
            fabricated.append(f"{n} testimonials (invented people and companies)")
        n = sum(1 for cs in data.get("cases", []) if cs.get("demo"))
        if n:
            fabricated.append(f"{n} case studies (invented clients and figures)")
        if data.get("screenshots", {}).get("demo"):
            fabricated.append(f"{len(data['screenshots'].get('panels', []))} reporting panels")
        if data.get("cases_meta", {}).get("demo"):
            fabricated.append("the portfolio-average line")
        warnings.insert(0, "DEMO MODE IS ON. Fabricated content on this build: "
                            + "; ".join(fabricated)
                            + ". Replace with Khalid's real material before launch.")

    for key, why in (
        ("founded_year", "copyright renders without the tenure range"),
        ("retainer_floor", "the FAQ cannot publish a price, the biggest conversion unlock"),
        ("street_address", "no postal address, the cheapest local-SEO credibility signal"),
    ):
        if not site.get(key):
            warnings.append(f"site.{key} is empty: {why}")
    if not any(site.get("tracking", {}).get(k) for k in ("ga4_id", "google_ads_id", "meta_pixel_id")):
        warnings.append("site.tracking has no IDs: the site will ship with NO ad tracking")
    if not site.get("form_endpoint"):
        warnings.append("site.form_endpoint is empty: falling back to Netlify Forms")

    if errors:
        raise ContentError(
            "content.json would publish an unsupported claim:\n  - " + "\n  - ".join(errors))
    return warnings


# matches href="/x  src="/x  (but not protocol-relative //)
_ABS_ATTR = re.compile(r'(\b(?:href|src|action|formaction|poster|data-src)=")/(?!/)')
_ABS_CSS = re.compile(r'url\((["\']?)/(?!/)')


def apply_base_path(text, base, is_css=False):
    """Prefix every root-absolute URL with the base path."""
    if not base:
        return text
    base = "/" + base.strip("/")
    if is_css:
        return _ABS_CSS.sub(lambda m: f"url({m.group(1)}{base}/", text)
    return _ABS_ATTR.sub(lambda m: f"{m.group(1)}{base}/", text)


def load_content():
    with open(CONTENT, encoding="utf-8") as fh:
        return json.load(fh)

def build():
    """Atomic, and serialized ACROSS PROCESSES.

    The --serve watcher runs in one process and a manual `python build.py`
    in another, so a threading.Lock is not enough: one process swapping
    dist/ while the other is mid-swap leaves a half-empty site being
    served. An flock on a lockfile serializes them properly.
    """
    import fcntl
    lock = ROOT / ".build.lock"
    lock.touch(exist_ok=True)
    with open(lock, "r+") as fh:
        fcntl.flock(fh, fcntl.LOCK_EX)
        try:
            return _build()
        finally:
            fcntl.flock(fh, fcntl.LOCK_UN)


def _build():
    t0 = time.time()
    data = load_content()
    reconcile_dashboard(data)
    warnings = validate(data)

    env = Environment(
        loader=FileSystemLoader([str(ROOT / "pages"), str(ROOT / "partials")]),
        undefined=StrictUndefined,
        trim_blocks=True, lstrip_blocks=True,
        autoescape=False,          # we author trusted HTML in content.json
    )
    env.filters.update(money=money, comma=comma, sq=smartquote, statfmt=statfmt,
                       sparkpath=sparkpath, areapath=areapath, bars=bars)
    env.globals.update(sparkpath=sparkpath, areapath=areapath, bars=bars)

    stage = ROOT / ".dist-stage"
    if stage.exists(): shutil.rmtree(stage)
    stage.mkdir(parents=True)

    # static passthrough
    for sub in ("css", "js", "assets"):
        src = ROOT / sub
        if src.exists():
            shutil.copytree(src, stage / sub)
    for extra in ("robots.txt", "_headers", "_redirects", "CNAME", "netlify.toml"):
        if extra == "robots.txt" and data.get("site", {}).get("demo_mode"):
            continue          # a demo build writes its own blocking robots.txt below
        p = ROOT / extra
        if p.exists(): shutil.copy2(p, stage / extra)

    base = data["site"].get("base_path", "")
    if base:
        for cssf in (stage / "css").glob("*.css"):
            cssf.write_text(apply_base_path(cssf.read_text(), base, is_css=True),
                            encoding="utf-8")

    globals()["_STAGE"] = stage
    env.globals["assethash"] = assethash

    pages = sorted(p for p in (ROOT / "pages").glob("**/*.html"))
    built = []
    for page in pages:
        rel = page.relative_to(ROOT / "pages")
        if rel.name.startswith("_"):      # _layout.html etc.
            continue
        key = str(rel.with_suffix("")).replace(os.sep, "/")
        # normalise page meta so templates can stay strict about typos
        # while optional keys are simply absent rather than exploding
        meta = {"title": data["site"]["name"], "description": "", "path": "/" + key + ".html",
                "noindex": False, "og_title": "", "body_class": ""}
        meta.update(data.get("pages", {}).get(key, {}))
        tpl = env.get_template(str(rel).replace(os.sep, "/"))
        html = tpl.render(c=data, page=meta, page_key=key,
                          site=data.get("site", {}), nav=data.get("nav", {}))
        html = apply_base_path(html, data["site"].get("base_path", ""))
        out = stage / rel
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(html, encoding="utf-8")
        built.append((key, len(html)))

    # sitemap
    base = data["site"]["url"].rstrip("/")
    urls = []
    for key, _ in built:
        if data.get("pages", {}).get(key, {}).get("noindex"): continue
        loc = f"{base}/" if key == "index" else f"{base}/{key}.html"
        urls.append(f"  <url><loc>{loc}</loc></url>")
    (stage / "sitemap.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "\n".join(urls) + "\n</urlset>\n", encoding="utf-8")

    if data.get("site", {}).get("demo_mode"):
        # a demo build carries invented clients and figures: block everything
        (stage / "robots.txt").write_text(
            "User-agent: *\nDisallow: /\n", encoding="utf-8")
        (stage / "sitemap.xml").unlink(missing_ok=True)
    elif not (stage / "robots.txt").exists():
        (stage / "robots.txt").write_text(
            f"User-agent: *\nAllow: /\n\nSitemap: {base}/sitemap.xml\n", encoding="utf-8")

    # atomic-ish swap: move the old tree aside, move the new one in, delete the old
    old = ROOT / ".dist-old"
    if old.exists(): shutil.rmtree(old)
    if DIST.exists(): os.replace(DIST, old)
    os.replace(stage, DIST)
    if old.exists(): shutil.rmtree(old, ignore_errors=True)
    globals()["_STAGE"] = None

    ms = (time.time() - t0) * 1000
    print(f"built {len(built)} pages in {ms:.0f}ms -> {DIST}")
    for key, size in built:
        print(f"   {key:<28} {size/1024:6.1f} KB")
    if warnings:
        print(f"\n  {len(warnings)} thing(s) still waiting on real content:")
        for w in warnings:
            print(f"   ! {w}")
    return built


def serve(port=8899):
    import http.server, socketserver, threading, functools
    build()

    def watch():
        snap = {}
        watched = [ROOT / d for d in ("pages", "partials", "css", "js", "assets")] + [CONTENT]
        while True:
            cur = {}
            for w in watched:
                if w.is_file(): cur[w] = w.stat().st_mtime
                elif w.is_dir():
                    for f in w.rglob("*"):
                        if f.is_file(): cur[f] = f.stat().st_mtime
            if snap and cur != snap:
                try:
                    print("\nchange detected -> rebuilding")
                    build()
                except Exception as e:
                    print(f"  BUILD ERROR: {e}")
            snap = cur
            time.sleep(0.6)

    threading.Thread(target=watch, daemon=True).start()
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(DIST))
    class Q(socketserver.TCPServer): allow_reuse_address = True
    with Q(("127.0.0.1", port), handler) as httpd:
        print(f"\nserving http://127.0.0.1:{port}  (ctrl-c to stop)")
        httpd.serve_forever()


def assert_production_ready():
    """Refuse a production build while any demo content is still in place."""
    data = load_content()
    if data.get("site", {}).get("demo_mode"):
        raise SystemExit(
            "\nREFUSING TO BUILD FOR PRODUCTION.\n"
            "site.demo_mode is true, so this site still contains invented\n"
            "testimonials, case studies, client names and figures.\n\n"
            "Before launch: replace them with Khalid's real, consented material,\n"
            "then set \"demo_mode\": false in content.json.\n")
    print("no demo content: safe to publish")


if __name__ == "__main__":
    if "--production" in sys.argv:
        assert_production_ready()
    if "--serve" in sys.argv:
        serve(int(sys.argv[sys.argv.index("--port") + 1]) if "--port" in sys.argv else 8899)
    else:
        build()
