/* Shared file:// directory-link helper */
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

  var autoLoader = document.querySelector('#app-loader[data-auto-loader]');
  if (autoLoader) {
    var isMobileView = Boolean(window.matchMedia && window.matchMedia('(max-width: 640px)').matches);
    if (isMobileView) {
      autoLoader.hidden = true;
      if (autoLoader.parentNode) autoLoader.parentNode.removeChild(autoLoader);
    } else {
      var parsedDelay = parseInt(autoLoader.getAttribute('data-auto-loader'), 10);
      var delayMs = Number.isFinite(parsedDelay) && parsedDelay >= 0 ? parsedDelay : 500;
      var closing = false;
      var closeAutoLoader = function () {
        if (closing) return;
        closing = true;
        window.setTimeout(function () {
          autoLoader.classList.add('is-done');
          window.setTimeout(function () {
            autoLoader.hidden = true;
            if (autoLoader.parentNode) autoLoader.parentNode.removeChild(autoLoader);
          }, 260);
        }, delayMs);
      };

      if (document.readyState === 'complete') {
        closeAutoLoader();
      } else {
        window.addEventListener('load', closeAutoLoader, { once: true });
        window.setTimeout(closeAutoLoader, 4000);
      }
    }
  }

})();
