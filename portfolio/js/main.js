/* ============================================================
   RILEY CARNEY — Official Portfolio & Engineering Resume
   main.js — ArXiv Preprint Monograph Navigation & Utilities
   ============================================================ */

(function () {
  'use strict';

  /* ------------------------------------------------------------
     2. NAVIGATION SCROLL & ACTIVE SECTION HIGHLIGHT
     ------------------------------------------------------------ */
  const siteHeader = document.getElementById('site-header');
  const sidebarLinks = document.querySelectorAll('.sidebar-link');
  const desktopLinks = document.querySelectorAll('.desktop-nav .nav-link');
  const mobileLinks = document.querySelectorAll('.mobile-nav .mobile-nav-link');
  const trackedSections = document.querySelectorAll('section[id]');

  function updateHeaderOnScroll() {
    if (!siteHeader) return;
    if (window.scrollY > 15) {
      siteHeader.classList.add('scrolled');
    } else {
      siteHeader.classList.remove('scrolled');
    }
  }

  window.addEventListener('scroll', updateHeaderOnScroll, { passive: true });
  updateHeaderOnScroll();

  function setActiveNavLink(sectionId) {
    if (!sectionId) return;
    const targetHref = `#${sectionId}`;

    sidebarLinks.forEach((link) => {
      const matches = link.getAttribute('href') === targetHref;
      link.classList.toggle('active', matches);
      if (matches) {
        link.setAttribute('aria-current', 'true');
      } else {
        link.removeAttribute('aria-current');
      }
    });

    desktopLinks.forEach((link) => {
      link.classList.toggle('active', link.getAttribute('href') === targetHref);
    });

    mobileLinks.forEach((link) => {
      link.classList.toggle('active', link.getAttribute('href') === targetHref);
    });
  }

  if ('IntersectionObserver' in window) {
    const sectionObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setActiveNavLink(entry.target.getAttribute('id'));
          }
        });
      },
      {
        rootMargin: '-25% 0px -65% 0px',
        threshold: 0,
      }
    );

    trackedSections.forEach((section) => {
      sectionObserver.observe(section);
    });
  }

  function updateActiveOnScroll() {
    const scrollPos = window.scrollY + Math.min(300, window.innerHeight * 0.35);
    let currentId = '';

    // Check if at the bottom or top of the page
    if ((window.innerHeight + window.scrollY) >= (document.documentElement.scrollHeight - 60)) {
      currentId = 'contact';
    } else if (window.scrollY < 80) {
      currentId = 'hero';
    } else {
      trackedSections.forEach((section) => {
        const top = section.offsetTop;
        const height = section.offsetHeight;
        if (scrollPos >= top && scrollPos < top + height) {
          currentId = section.getAttribute('id');
        }
      });
    }

    setActiveNavLink(currentId);
  }

  window.addEventListener('scroll', updateActiveOnScroll, { passive: true });
  updateActiveOnScroll();

  sidebarLinks.forEach((link) => {
    link.addEventListener('click', (e) => {
      const targetId = link.getAttribute('href');
      if (targetId && targetId.startsWith('#')) {
        const targetElement = document.querySelector(targetId);
        if (targetElement) {
          e.preventDefault();
          if (targetId === '#hero') {
            window.scrollTo({ top: 0, behavior: 'smooth' });
          } else {
            targetElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
          sidebarLinks.forEach((l) => {
            l.classList.remove('active');
            l.removeAttribute('aria-current');
          });
          link.classList.add('active');
          link.setAttribute('aria-current', 'true');
          if (history.pushState) {
            history.pushState(null, '', targetId);
          }
        }
      }
    });
  });

  /* ------------------------------------------------------------
     3. MOBILE DRAWER NAVIGATION
     ------------------------------------------------------------ */
  const mobileMenuBtn = document.getElementById('mobile-menu-btn');
  const mobileNavDrawer = document.getElementById('mobile-nav');

  function closeMobileNav() {
    if (!mobileMenuBtn || !mobileNavDrawer) return;
    mobileMenuBtn.classList.remove('open');
    mobileNavDrawer.classList.remove('open');
    mobileMenuBtn.setAttribute('aria-expanded', 'false');
  }

  function openMobileNav() {
    if (!mobileMenuBtn || !mobileNavDrawer) return;
    mobileMenuBtn.classList.add('open');
    mobileNavDrawer.classList.add('open');
    mobileMenuBtn.setAttribute('aria-expanded', 'true');
  }

  if (mobileMenuBtn && mobileNavDrawer) {
    mobileMenuBtn.addEventListener('click', () => {
      const isOpen = mobileNavDrawer.classList.contains('open');
      if (isOpen) {
        closeMobileNav();
      } else {
        openMobileNav();
      }
    });

    mobileLinks.forEach((link) => {
      link.addEventListener('click', (e) => {
        const targetHref = link.getAttribute('href');
        if (targetHref === '#hero') {
          e.preventDefault();
          window.scrollTo({ top: 0, behavior: 'smooth' });
          if (history.pushState) {
            history.pushState(null, '', targetHref);
          }
        }
        closeMobileNav();
      });
    });

    // Close on Escape key press
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && mobileNavDrawer.classList.contains('open')) {
        closeMobileNav();
        mobileMenuBtn.focus();
      }
    });
  }

  /* ------------------------------------------------------------
     6. SCROLL TO TOP & EXPORT UTILITIES
     ------------------------------------------------------------ */
  const exportBtn = document.getElementById('export-btn');
  const mobileExportBtn = document.getElementById('mobile-export-btn');
  [exportBtn, mobileExportBtn].forEach((btn) => {
    if (btn) {
      btn.addEventListener('click', () => {
        closeMobileNav();
        window.print();
      });
    }
  });

  /* Shared clipboard helper with pixel icon feedback */
  function copyToClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise((resolve) => {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (e) { /* ignore */ }
      document.body.removeChild(ta);
      resolve();
    });
  }

  function flashCopied(btn, idleTitle) {
    const icon = btn.querySelector('img');
    btn.setAttribute('title', 'Copied!');
    if (icon) icon.src = 'assets/check-icon.svg';
    setTimeout(() => {
      btn.setAttribute('title', idleTitle);
      if (icon) icon.src = 'assets/copy-icon.svg';
    }, 1500);
  }

  const copySkillsBtn = document.getElementById('copy-skills-btn');
  const skillsTable = document.querySelector('#skills table');
  if (copySkillsBtn && skillsTable) {
    copySkillsBtn.addEventListener('click', async () => {
      const rows = Array.from(skillsTable.querySelectorAll('tbody tr')).map((tr) => {
        const cells = tr.querySelectorAll('td');
        return {
          category: cells[0].textContent.trim(),
          skills: cells[1].textContent.split(',').map((s) => s.trim()).filter(Boolean),
          experience: cells[2].textContent.trim(),
        };
      });
      const json = JSON.stringify({ engineeringSkillsMatrix: rows }, null, 2);
      try { await copyToClipboard(json); } catch (e) { /* ignore */ }
      flashCopied(copySkillsBtn, 'Copy as JSON');
    });
  }

  const copyEducationBtn = document.getElementById('copy-education-btn');
  const educationTables = document.querySelectorAll('#education table');
  if (copyEducationBtn && educationTables.length >= 2) {
    copyEducationBtn.addEventListener('click', async () => {
      const text = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
      const degrees = Array.from(educationTables[0].querySelectorAll('tbody tr')).map((tr) => {
        const c = tr.querySelectorAll('td');
        return {
          degree: text(c[0]),
          institution: text(c[1]),
          fieldsOfInterest: text(c[2]),
          graduated: text(c[3]),
        };
      });
      const certifications = Array.from(educationTables[1].querySelectorAll('tbody tr')).map((tr) => {
        const c = tr.querySelectorAll('td');
        const idEl = c[0].querySelector('.cert-id-string');
        const idText = text(idEl).replace(/^ID:\s*/i, '');
        const issued = c[2].innerHTML
          .replace(/<br\s*\/?>/gi, ' | ')
          .replace(/<[^>]+>/g, '')
          .replace(/&mdash;|\u2014/g, '')
          .replace(/\s+/g, ' ')
          .trim();
        return {
          certification: text(c[0].querySelector('strong')),
          credentialId: idText || null,
          issuer: text(c[1]),
          issuedStatus: issued || null,
        };
      });
      const json = JSON.stringify({ education: degrees, certifications }, null, 2);
      try { await copyToClipboard(json); } catch (e) { /* ignore */ }
      flashCopied(copyEducationBtn, 'Copy as JSON');
    });
  }

  const copyExperienceBtn = document.getElementById('copy-experience-btn');
  const experienceEntries = document.querySelectorAll('#experience .exp-entry');
  if (copyExperienceBtn && experienceEntries.length) {
    copyExperienceBtn.addEventListener('click', async () => {
      const text = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
      const jobs = Array.from(experienceEntries).map((entry) => ({
        role: text(entry.querySelector('.entry-role')),
        organization: text(entry.querySelector('.entry-org')),
        period: text(entry.querySelector('.entry-period')),
        location: text(entry.querySelector('.entry-location')),
        highlights: Array.from(entry.querySelectorAll('.academic-bullets li')).map((li) => text(li)),
      }));
      const json = JSON.stringify({ professionalExperience: jobs }, null, 2);
      try { await copyToClipboard(json); } catch (e) { /* ignore */ }
      flashCopied(copyExperienceBtn, 'Copy as JSON');
    });
  }

  const copyBtn = document.getElementById('copy-keywords-btn');
  const keywordsList = document.querySelector('.keywords-list');
  if (copyBtn && keywordsList) {
    const copyIcon = copyBtn.querySelector('img');
    copyBtn.addEventListener('click', async () => {
      const text = keywordsList.textContent
        .split('\u00b7')
        .map((s) => s.trim())
        .filter(Boolean)
        .join(', ');
      try {
        await navigator.clipboard.writeText(text);
      } catch (err) {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); } catch (e) { /* ignore */ }
        document.body.removeChild(ta);
      }
      copyBtn.setAttribute('title', 'Copied!');
      if (copyIcon) copyIcon.src = 'assets/check-icon.svg';
      setTimeout(() => {
        copyBtn.setAttribute('title', 'Copy keywords');
        if (copyIcon) copyIcon.src = 'assets/copy-icon.svg';
      }, 1500);
    });
  }

  const scrollToTopBtn = document.getElementById('scroll-to-top');
  if (scrollToTopBtn) {
    scrollToTopBtn.addEventListener('click', () => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  /* ------------------------------------------------------------
     7. COPYRIGHT YEAR AUTO-UPDATE
     ------------------------------------------------------------ */
  const yearEl = document.getElementById('current-year');
  if (yearEl) {
    yearEl.textContent = new Date().getFullYear();
  }

})();
