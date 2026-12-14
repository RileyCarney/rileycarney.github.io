/* Shared pixelated logo page loader controller */
(function () {
  'use strict';

  var isAppsSubpage = /\/apps\/[^/]+\//i.test(window.location.pathname || '');
  if (isAppsSubpage) {
    var isBackToAppsHref = function (rawHref) {
      if (!rawHref) return false;
      return /^(?:\.\.\/(?:index\.html)?|\/apps\/(?:index\.html)?)$/i.test(rawHref.trim());
    };

    var buildAppsOpenTransition = function () {
      var existing = document.getElementById('apps-open-transition');
      if (existing) return existing;

      var overlay = document.createElement('div');
      overlay.id = 'apps-open-transition';
      overlay.className = 'apps-open-transition';
      overlay.setAttribute('aria-hidden', 'true');

      var backdrop = document.createElement('div');
      backdrop.className = 'apps-open-transition-backdrop';

      var aperture = document.createElement('div');
      aperture.className = 'apps-open-transition-aperture';

      var win = document.createElement('div');
      win.className = 'apps-open-transition-win';

      var bar = document.createElement('div');
      bar.className = 'apps-open-transition-bar';

      var barLeft = document.createElement('div');
      barLeft.className = 'apps-open-transition-bar-left';

      var glyph = document.createElement('img');
      glyph.className = 'apps-open-transition-glyph';
      glyph.src = '../../assets/apps-icon.png';
      glyph.alt = '';
      glyph.width = 12;
      glyph.height = 12;
      glyph.setAttribute('aria-hidden', 'true');

      var title = document.createElement('span');
      title.className = 'apps-open-transition-title';
      title.textContent = 'carn.si/apps';

      barLeft.appendChild(glyph);
      barLeft.appendChild(title);

      var controls = document.createElement('div');
      controls.className = 'apps-open-transition-controls';

      ['-', '\u25A1', 'X'].forEach(function (sym) {
        var ctrl = document.createElement('span');
        ctrl.className = 'apps-open-transition-ctrl';
        ctrl.textContent = sym;
        controls.appendChild(ctrl);
      });

      bar.appendChild(barLeft);
      bar.appendChild(controls);
      win.appendChild(bar);
      aperture.appendChild(win);
      overlay.appendChild(backdrop);
      overlay.appendChild(aperture);

      document.body.appendChild(overlay);
      return overlay;
    };

    var isNavigatingBackToApps = false;
    var backFallbackTimer = null;

    document.addEventListener('click', function (e) {
      if (
        isNavigatingBackToApps ||
        e.defaultPrevented ||
        e.button !== 0 ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey
      ) {
        return;
      }

      var link = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (!link || link.target === '_blank') return;

      var rawHref = (link.getAttribute('href') || '').trim();
      if (!isBackToAppsHref(rawHref)) return;

      var prefersReducedMotion =
        window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (prefersReducedMotion) {
        var rmPayload = { ts: Date.now() };
        try {
          sessionStorage.setItem('carnsi_enter_transition', JSON.stringify(rmPayload));
        } catch (_err) {
          // Ignore storage errors
        }
        try {
          window.name = 'carnsi_enter_transition:' + JSON.stringify(rmPayload);
        } catch (_err2) {
          // Ignore window.name errors
        }
        return;
      }

      e.preventDefault();
      isNavigatingBackToApps = true;

      var overlay = buildAppsOpenTransition();
      var aperture = overlay.querySelector('.apps-open-transition-aperture');
      var didNavigate = false;

      var onTransitionEnd = function (te) {
        if (te.target !== aperture) return;
        if (te.propertyName === 'width' || te.propertyName === 'height' || te.propertyName === 'top') {
          navigateNow();
        }
      };

      var navigateNow = function () {
        if (didNavigate) return;
        didNavigate = true;
        if (backFallbackTimer !== null) {
          clearTimeout(backFallbackTimer);
          backFallbackTimer = null;
        }
        if (aperture) {
          aperture.removeEventListener('transitionend', onTransitionEnd);
        }
        var rect = aperture ? aperture.getBoundingClientRect() : null;
        var payload = {
          ts: Date.now(),
          rect: rect
            ? {
                left: rect.left,
                top: rect.top,
                width: rect.width,
                height: rect.height
              }
            : null
        };
        var encoded = JSON.stringify(payload);
        try {
          sessionStorage.setItem('carnsi_enter_transition', encoded);
        } catch (_err3) {
          // Ignore storage errors
        }
        try {
          window.name = 'carnsi_enter_transition:' + encoded;
        } catch (_err4) {
          // Ignore window.name errors
        }
        window.location.href =
          window.location.protocol === 'file:' && rawHref.endsWith('/')
            ? rawHref + 'index.html'
            : rawHref;
      };

      if (aperture) {
        aperture.addEventListener('transitionend', onTransitionEnd);
      }

      void overlay.offsetWidth;
      overlay.classList.add('is-active');

      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          overlay.classList.add('is-expanding');
        });
      });

      backFallbackTimer = window.setTimeout(navigateNow, 760);
    });

    window.addEventListener('pageshow', function () {
      isNavigatingBackToApps = false;
      if (backFallbackTimer !== null) {
        clearTimeout(backFallbackTimer);
        backFallbackTimer = null;
      }
      var overlay = document.getElementById('apps-open-transition');
      if (overlay) {
        overlay.classList.remove('is-active', 'is-expanding');
      }
    });
  }

  if (window.location.protocol === 'file:') {
    var resolveFileDirHref = function (rawHref) {
      if (!rawHref || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(rawHref)) return null;
      var match = rawHref.match(/^([^?#]*\/)([?#].*)?$/);
      return match ? match[1] + 'index.html' + (match[2] || '') : null;
    };

    var rewriteFileDirLinks = function () {
      var links = document.querySelectorAll('a[href]');
      for (var i = 0; i < links.length; i++) {
        var rawHref = (links[i].getAttribute('href') || '').trim();
        var resolved = resolveFileDirHref(rawHref);
        if (resolved) links[i].setAttribute('href', resolved);
      }
    };

    rewriteFileDirLinks();
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', rewriteFileDirLinks, { once: true });
    }

    document.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
        return;
      }
      var link = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (!link) return;
      var rawHref = (link.getAttribute('href') || '').trim();
      var resolvedHref = resolveFileDirHref(rawHref);
      if (!resolvedHref) return;
      e.preventDefault();
      if (link.target === '_blank') {
        window.open(resolvedHref, '_blank', 'noopener,noreferrer');
      } else {
        window.location.href = resolvedHref;
      }
    });
  }

  var loader = document.getElementById('site-loader');
  if (!loader) return;

  var dismissed = false;
  var minShowMs = loader.hasAttribute('data-min-ms')
    ? parseInt(loader.getAttribute('data-min-ms'), 10) || 0
    : 0;
  var startTs = Date.now();
  var timer = null;

  function finalizeHide() {
    if (dismissed) return;
    dismissed = true;
    loader.classList.add('is-loaded');
    loader.setAttribute('aria-hidden', 'true');
    if (timer) {
      window.clearTimeout(timer);
      timer = null;
    }
  }

  function scheduleHide() {
    if (dismissed) return;
    var elapsed = Date.now() - startTs;
    var remaining = minShowMs - elapsed;
    if (remaining <= 0) {
      finalizeHide();
    } else if (!timer) {
      timer = window.setTimeout(finalizeHide, remaining);
    }
  }

  function showLoader(labelText) {
    dismissed = false;
    startTs = Date.now();
    if (timer) {
      window.clearTimeout(timer);
      timer = null;
    }
    if (labelText) {
      var label = loader.querySelector('.site-loader-label');
      if (label) label.textContent = labelText;
    }
    loader.classList.remove('is-loaded');
    loader.setAttribute('aria-hidden', 'false');
  }

  function setStepState(stepId, state, statusText) {
    var item = loader.querySelector('[data-loader-step="' + stepId + '"]');
    if (!item) return;
    item.classList.toggle('is-active', state === 'active');
    item.classList.toggle('is-done', state === 'done');
    var st = item.querySelector('.site-loader-item-status');
    if (st) {
      st.textContent = statusText || (state === 'done' ? 'ready' : state === 'active' ? 'loading' : 'queued');
    }
  }

  function setStatusLine(text) {
    var el = loader.querySelector('.site-loader-status-line');
    if (el) el.textContent = text;
  }

  function setAllSteps(state, statusText) {
    var items = loader.querySelectorAll('[data-loader-step]');
    for (var i = 0; i < items.length; i++) {
      var id = items[i].getAttribute('data-loader-step');
      if (id) setStepState(id, state, statusText);
    }
  }

  window.SiteLoader = {
    el: loader,
    show: showLoader,
    hide: finalizeHide,
    scheduleHide: scheduleHide,
    setStepState: setStepState,
    setAllSteps: setAllSteps,
    setStatusLine: setStatusLine
  };

  if (document.documentElement.classList.contains('skip-site-loader')) {
    finalizeHide();
    return;
  }

  if (loader.getAttribute('data-manual-hide') !== 'true') {
    if (document.readyState === 'complete') {
      scheduleHide();
    } else {
      window.addEventListener('load', scheduleHide, { once: true });
      // Safety cap so a blocked external stylesheet/font never traps the user
      window.setTimeout(finalizeHide, 6000);
    }
  }
})();
