# Peak Media — website

Static site for Peak Media, a performance marketing agency in Minneapolis, MN.

## Run

```bash
python3 -m venv .venv && ./.venv/bin/pip install jinja2 pillow
./.venv/bin/python build.py --serve     # http://127.0.0.1:8899, rebuilds on save
./.venv/bin/python build.py             # one-off build into dist/
```

Everything a human edits lives in **`content.json`**. Templates are Jinja2.
`css/tokens.css` holds the entire palette and type scale; a complete light theme
is already written at the bottom of it.

## ⚠️ This build contains demo content

`site.demo_mode` is `true`. Client names, testimonials, case studies, figures
and reporting panels are **invented** so the site can be reviewed as a finished
design. Every fabricated item carries `"demo": true`, and the build lists them
on each run.

```bash
./.venv/bin/python build.py --production   # exits 1 while demo_mode is true
```

To go live: replace the demo items with real, consented material, then set
`"demo_mode": false`.

While demo mode is on, the build emits a blocking `robots.txt`, adds
`noindex,nofollow` to every page, and omits the sitemap.

## The build validates content

It refuses to compile a case-study metric with no `method`, a named client with
no recorded `consent`, an unattributed testimonial, or a screenshot with no
consent. That is deliberate; the reasoning is in the project's `CLAIMS_POLICY`.
