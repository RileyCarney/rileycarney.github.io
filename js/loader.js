/* Shared pixelated logo page loader controller */
(function () {
  'use strict';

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
