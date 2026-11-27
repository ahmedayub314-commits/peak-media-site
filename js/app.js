/* ============================================================
   PEAK MEDIA — app.js
   No dependencies. Everything degrades without JS.
   ============================================================ */
(function () {
  'use strict';

  var $  = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* ---------------------------------------------------------
     1. STICKY HEADER
     --------------------------------------------------------- */
  (function () {
    var hdr = $('[data-header]');
    if (!hdr) return;
    var tick = false;
    function onScroll() {
      if (tick) return;
      tick = true;
      requestAnimationFrame(function () {
        hdr.classList.toggle('is-stuck', window.scrollY > 8);
        tick = false;
      });
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  })();

  /* ---------------------------------------------------------
     2. MOBILE NAV
     --------------------------------------------------------- */
  (function () {
    var burger = $('[data-burger]');
    var nav = $('[data-mobilenav]');
    if (!burger || !nav) return;

    function setOpen(open) {
      burger.setAttribute('aria-expanded', String(open));
      burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      document.body.classList.toggle('nav-open', open);
      if (open) {
        nav.hidden = false;
        requestAnimationFrame(function () { nav.classList.add('is-open'); });
      } else {
        nav.classList.remove('is-open');
        setTimeout(function () { if (!nav.classList.contains('is-open')) nav.hidden = true; }, 280);
      }
    }
    burger.addEventListener('click', function () {
      setOpen(burger.getAttribute('aria-expanded') !== 'true');
    });
    $$('a', nav).forEach(function (a) { a.addEventListener('click', function () { setOpen(false); }); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && burger.getAttribute('aria-expanded') === 'true') { setOpen(false); burger.focus(); }
    });
    // a resize past the breakpoint should never leave the body locked
    window.addEventListener('resize', function () {
      if (window.innerWidth > 1040 && document.body.classList.contains('nav-open')) setOpen(false);
    });
  })();

  /* ---------------------------------------------------------
     3. SCROLL REVEAL  (also triggers chart draw-in)
     --------------------------------------------------------- */
  (function () {
    var items = $$('[data-reveal]');
    if (!items.length) return;
    if (!('IntersectionObserver' in window)) {
      items.forEach(function (el) { el.classList.add('is-in'); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    items.forEach(function (el) { io.observe(el); });
  })();

  /* ---------------------------------------------------------
     4. CHART LINE LENGTHS
     Set --len per path so stroke-dasharray draw-in is exact.
     --------------------------------------------------------- */
  (function () {
    $$('.chart .line, .spark path.l').forEach(function (p) {
      try {
        var len = Math.ceil(p.getTotalLength()) + 2;
        p.style.setProperty('--len', len);
        p.style.strokeDasharray = len;
      } catch (_) { /* detached / display:none */ }
    });
  })();

  /* ---------------------------------------------------------
     5. COUNT-UP NUMBERS
     <span data-count="4500000" data-fmt="money" data-dp="1">
     --------------------------------------------------------- */
  (function () {
    var els = $$('[data-count]');
    if (!els.length) return;

    function fmt(n, kind, dp) {
      dp = dp == null ? 0 : +dp;
      if (kind === 'money') {
        if (n >= 1e9) return '$' + (n / 1e9).toFixed(dp || 2) + 'B';
        if (n >= 1e6) return '$' + (n / 1e6).toFixed(dp || 1) + 'M';
        if (n >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
        return '$' + n.toFixed(dp);
      }
      if (kind === 'x')   return n.toFixed(dp || 1) + 'x';
      if (kind === 'pct') return n.toFixed(dp) + '%';
      return n.toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
    }

    function run(el) {
      var target = parseFloat(el.getAttribute('data-count'));
      var kind = el.getAttribute('data-fmt') || 'num';
      var dp = el.getAttribute('data-dp');
      var dur = parseInt(el.getAttribute('data-dur') || '1500', 10);
      var start = performance.now();
      var prefix = el.getAttribute('data-prefix') || '';
      var suffix = el.getAttribute('data-suffix') || '';
      function frame(now) {
        var t = Math.min(1, (now - start) / dur);
        var eased = 1 - Math.pow(1 - t, 3);           // easeOutCubic
        el.textContent = prefix + fmt(target * eased, kind, dp) + suffix;
        if (t < 1) requestAnimationFrame(frame);
        else el.textContent = prefix + fmt(target, kind, dp) + suffix;
      }
      requestAnimationFrame(frame);
    }

    if (!('IntersectionObserver' in window)) { els.forEach(run); return; }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { run(e.target); io.unobserve(e.target); }
      });
    }, { threshold: 0.4 });
    els.forEach(function (el) { io.observe(el); });
  })();

  /* ---------------------------------------------------------
     6. FAQ ACCORDION
     --------------------------------------------------------- */
  (function () {
    $$('[data-faq] .faq__q').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var item = btn.closest('.faq__item');
        var open = btn.getAttribute('aria-expanded') === 'true';
        btn.setAttribute('aria-expanded', String(!open));
        item.classList.toggle('is-open', !open);
      });
    });
  })();

  /* ---------------------------------------------------------
     7. ATTRIBUTION  — the piece that makes a lead split auditable.
     Captures the FIRST touch (stored) and the LAST touch (current),
     so a lead that bounces around the site still reports the ad
     that actually paid for it.
     --------------------------------------------------------- */
  var Attribution = (function () {
    var KEY = 'pm_attr_v1';
    var PARAMS = ['utm_source','utm_medium','utm_campaign','utm_term','utm_content',
                  'utm_id','gclid','gbraid','wbraid','fbclid','ttclid','msclkid','li_fat_id'];

    function readQuery() {
      var out = {}, q = new URLSearchParams(window.location.search);
      PARAMS.forEach(function (p) { var v = q.get(p); if (v) out[p] = v.slice(0, 220); });
      return out;
    }

    function store() {
      var now = new Date().toISOString();
      var cur = readQuery();
      var hasTouch = Object.keys(cur).length > 0;
      var saved = null;
      try { saved = JSON.parse(sessionStorage.getItem(KEY) || localStorage.getItem(KEY) || 'null'); } catch (_) {}

      var rec = saved || {
        first_touch_at: now,
        first_referrer: document.referrer || '(direct)',
        first_landing: location.pathname + location.search,
        first: {}
      };
      if (!saved && hasTouch) rec.first = cur;
      // a later click with fresh params becomes the last touch
      rec.last_touch_at = now;
      rec.last = hasTouch ? cur : (rec.last || rec.first || {});
      rec.last_referrer = document.referrer || rec.last_referrer || '(direct)';

      try {
        localStorage.setItem(KEY, JSON.stringify(rec));
        sessionStorage.setItem(KEY, JSON.stringify(rec));
      } catch (_) {}
      return rec;
    }

    var record = store();

    function flatten() {
      var r = record || {};
      var f = r.first || {}, l = r.last || {};
      var out = {
        first_touch_at: r.first_touch_at || '',
        first_referrer: r.first_referrer || '',
        first_landing_page: r.first_landing || '',
        last_touch_at: r.last_touch_at || '',
        last_referrer: r.last_referrer || '',
        submitted_page: location.pathname,
        page_title: document.title,
        screen: window.innerWidth + 'x' + window.innerHeight,
        user_agent: navigator.userAgent.slice(0, 240),
        tz: (Intl.DateTimeFormat().resolvedOptions().timeZone || '')
      };
      PARAMS.forEach(function (p) {
        if (f[p]) out['first_' + p] = f[p];
        if (l[p]) out[p] = l[p];
      });
      return out;
    }

    return { flatten: flatten, record: record };
  })();

  /* fill any hidden attribution inputs present on the page */
  (function () {
    var data = Attribution.flatten();
    $$('form[data-lead-form]').forEach(function (form) {
      Object.keys(data).forEach(function (k) {
        var input = form.querySelector('[name="' + k + '"]');
        if (!input) {
          input = document.createElement('input');
          input.type = 'hidden';
          input.name = k;
          form.appendChild(input);
        }
        input.value = data[k];
      });
    });
  })();

  /* ---------------------------------------------------------
     8. CTA CLICK TRACKING
     --------------------------------------------------------- */
  (function () {
    document.addEventListener('click', function (e) {
      var el = e.target.closest ? e.target.closest('[data-cta]') : null;
      if (!el) return;
      var where = el.getAttribute('data-cta');
      if (window.gtag) window.gtag('event', 'cta_click', { cta_location: where });
      if (window.fbq) window.fbq('trackCustom', 'CTAClick', { location: where });
    }, true);

    // click-to-call is a conversion for an agency
    document.addEventListener('click', function (e) {
      var a = e.target.closest ? e.target.closest('a[href^="tel:"]') : null;
      if (!a) return;
      if (window.gtag) window.gtag('event', 'phone_call_click');
      if (window.fbq) window.fbq('track', 'Contact', { method: 'phone' });
    }, true);
  })();

  /* ---------------------------------------------------------
     9. MULTI-STEP LEAD FORM
     Progressive disclosure: easiest question first, contact last.
     Validates per step; never lets a step advance with bad data.
     --------------------------------------------------------- */
  $$('[data-multistep]').forEach(function (form) {
    var steps = $$('[data-step]', form);
    if (!steps.length) return;

    var bar       = $('[data-progress-bar]', form);
    var counter   = $('[data-progress-count]', form);
    var backBtn   = $('[data-back]', form);
    var current   = 0;
    var furthest  = 0;

    function show(i, focus) {
      current = Math.max(0, Math.min(i, steps.length - 1));
      furthest = Math.max(furthest, current);
      steps.forEach(function (s, n) {
        s.hidden = n !== current;
        s.setAttribute('aria-hidden', String(n !== current));
      });
      if (bar) bar.style.width = ((current + 1) / steps.length * 100) + '%';
      if (counter) counter.textContent = 'Step ' + (current + 1) + ' of ' + steps.length;
      $$('[data-progress-steps] li', form).forEach(function (li, n) {
        li.classList.toggle('is-now', n === current);
        li.classList.toggle('is-done', n < current);
      });
      if (backBtn) backBtn.hidden = current === 0;
      if (focus) {
        var f = steps[current].querySelector('input:not([type=hidden]),select,textarea,button');
        if (f) try { f.focus({ preventScroll: true }); } catch (_) { f.focus(); }
      }
      // keep the form head in view without yanking the page on first paint
      if (focus) {
        var top = form.getBoundingClientRect().top + window.scrollY - 110;
        if (window.scrollY > top + 40 || window.scrollY < top - 400) {
          window.scrollTo({ top: top, behavior: 'smooth' });
        }
      }
      if (window.gtag && focus) window.gtag('event', 'form_step', { step: current + 1, form: form.getAttribute('name') || '' });
    }

    function fieldOf(el) { return el.closest('.field') || el.closest('.field-block'); }

    function validateStep(i) {
      var ok = true, firstBad = null;
      $$('input,select,textarea', steps[i]).forEach(function (el) {
        if (el.type === 'hidden' || el.disabled) return;
        var wrap = fieldOf(el);
        var valid = el.checkValidity();

        // radio groups: required if any sibling carries required
        if (el.type === 'radio') {
          var group = $$('input[name="' + el.name + '"]', form);
          var req = group.some(function (g) { return g.required; });
          valid = !req || group.some(function (g) { return g.checked; });
        }
        if (!valid) {
          ok = false;
          if (wrap) {
            wrap.classList.add('is-error');
            var msg = $('.field__error', wrap);
            if (msg && !msg.dataset.custom) {
              msg.textContent = el.validationMessage || 'Please complete this field.';
            }
          }
          if (!firstBad) firstBad = el;
        } else if (wrap) {
          wrap.classList.remove('is-error');
        }
      });
      if (firstBad) { try { firstBad.focus({ preventScroll: false }); } catch (_) { firstBad.focus(); } }
      return ok;
    }

    $$('[data-next]', form).forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (validateStep(current)) show(current + 1, true);
      });
    });
    if (backBtn) backBtn.addEventListener('click', function () { show(current - 1, true); });

    // clicking a choice chip in a single-select step auto-advances
    $$('[data-autoadvance] input[type=radio]', form).forEach(function (radio) {
      radio.addEventListener('change', function () {
        var wrap = fieldOf(radio);
        if (wrap) wrap.classList.remove('is-error');
        setTimeout(function () { if (validateStep(current)) show(current + 1, true); }, 180);
      });
    });

    // Enter advances instead of submitting, except on the final step
    form.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      if (e.target.tagName === 'TEXTAREA') return;
      if (current < steps.length - 1) {
        e.preventDefault();
        if (validateStep(current)) show(current + 1, true);
      }
    });

    // clear the error state as soon as the user fixes it
    form.addEventListener('input', function (e) {
      var wrap = fieldOf(e.target);
      if (wrap && wrap.classList.contains('is-error') && e.target.checkValidity()) {
        wrap.classList.remove('is-error');
      }
    });

    show(0, false);
  });

  /* ---------------------------------------------------------
     10. FORM SUBMIT — validate, fire conversions, post, redirect
     --------------------------------------------------------- */
  $$('form[data-lead-form]').forEach(function (form) {
    form.addEventListener('submit', function (e) {
      // honeypot: silently accept and discard
      var pot = form.querySelector('[name="_gotcha"]');
      if (pot && pot.value) { e.preventDefault(); form.reset(); return; }

      if (!form.checkValidity()) {
        e.preventDefault();
        $$('input,select,textarea', form).forEach(function (el) {
          var wrap = el.closest('.field');
          if (wrap && !el.checkValidity() && el.type !== 'hidden') wrap.classList.add('is-error');
        });
        var bad = form.querySelector(':invalid:not(fieldset)');
        if (bad) try { bad.focus(); } catch (_) {}
        return;
      }

      var btn = form.querySelector('[type=submit]');
      if (btn) {
        btn.setAttribute('aria-disabled', 'true');
        btn.dataset.label = btn.textContent;
        btn.textContent = 'Sending…';
      }

      /* Demo preview with no backend: a static host cannot take the POST,
         so finish the journey client-side instead of 405-ing on the last step.
         Nothing is transmitted or stored. */
      if (window.PM_DEMO_FORMS) {
        e.preventDefault();
        try { sessionStorage.setItem('pm_demo_submitted', '1'); } catch (_) {}
        var b = window.PM_BASE || '';
        setTimeout(function () { window.location.href = b + '/thank-you.html'; }, 450);
      }

      var formName = form.getAttribute('name') || 'lead';
      if (window.gtag) {
        window.gtag('event', 'generate_lead', { form: formName, currency: 'USD', value: 1 });
      }
      if (window.fbq) {
        window.fbq('track', 'Lead', { content_name: formName });
      }
      // endpoint is configured in content.json; without one the form
      // falls through to its native action so nothing is silently lost.
    });
  });

  /* ---------------------------------------------------------
     11. FOOTER YEAR (belt and braces — build also stamps it)
     --------------------------------------------------------- */
  $$('[data-year]').forEach(function (el) { el.textContent = new Date().getFullYear(); });

})();

/* ---------------------------------------------------------
   12. STICKY MOBILE CTA
   Appears once the hero CTA has scrolled away, hides again
   near the footer so it never covers the real one.
   --------------------------------------------------------- */
(function () {
  var bar = document.querySelector('[data-sticky-cta]');
  if (!bar) return;
  var footer = document.querySelector('.ftr');
  var tick = false;
  function update() {
    if (tick) return;
    tick = true;
    requestAnimationFrame(function () {
      var past = window.scrollY > window.innerHeight * 0.85;
      var nearFooter = footer
        ? footer.getBoundingClientRect().top < window.innerHeight + 80
        : false;
      bar.classList.toggle('is-on', past && !nearFooter);
      tick = false;
    });
  }
  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update, { passive: true });
  update();
})();

/* ---------------------------------------------------------
   13. CURRENT PAGE IN NAV
   --------------------------------------------------------- */
(function () {
  var base = window.PM_BASE || '';
  var here = location.pathname.replace(/index\.html$/, '') || '/';
  if (base && here.indexOf(base) === 0) here = here.slice(base.length) || '/';
  Array.prototype.forEach.call(
    document.querySelectorAll('.hdr__link, .mnav__link'),
    function (a) {
      var href = a.getAttribute('href') || '';
      if (href.indexOf('#') === 0) return;
      var path = href.split('#')[0].replace(/index\.html$/, '') || '/';
      if (base && path.indexOf(base) === 0) path = path.slice(base.length) || '/';
      if (path === here && path !== '/') a.setAttribute('aria-current', 'page');
    }
  );
})();
