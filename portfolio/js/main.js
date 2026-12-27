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

  function setActiveNavLink(sectionId) {
    if (!sectionId) return;
    const targetHref = `#${sectionId}`;

    desktopLinks.forEach((link) => {
      link.classList.toggle('active', link.getAttribute('href') === targetHref);
    });

    mobileLinks.forEach((link) => {
      link.classList.toggle('active', link.getAttribute('href') === targetHref);
    });
  }

  function updateActiveOnScroll() {
    const scrollPos = window.scrollY + Math.min(300, window.innerHeight * 0.35);
    let currentId = '';

    // Check if at the bottom or top of the page
    if ((window.innerHeight + window.scrollY) >= (document.documentElement.scrollHeight - 60)) {
      currentId = trackedSections.length ? trackedSections[trackedSections.length - 1].getAttribute('id') : '';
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

  function handleScroll() {
    updateHeaderOnScroll();
    updateActiveOnScroll();
  }

  let scrollTicking = false;
  window.addEventListener('scroll', () => {
    if (scrollTicking) return;
    scrollTicking = true;
    window.requestAnimationFrame(() => {
      scrollTicking = false;
      handleScroll();
    });
  }, { passive: true });
  handleScroll();

  /* ------------------------------------------------------------
     6. SCROLL TO TOP & EXPORT UTILITIES
     ------------------------------------------------------------ */
  const exportBtn = document.getElementById('export-btn');
  const mobileExportBtn = document.getElementById('mobile-export-btn');
  [exportBtn, mobileExportBtn].forEach((btn) => {
    if (btn) {
      btn.addEventListener('click', () => {
        window.print();
      });
    }
  });

  /* Shared clipboard helper with pixel icon feedback */
  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }

  async function copyToClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (e) {
        return fallbackCopy(text);
      }
    }
    return fallbackCopy(text);
  }

  function flashCopied(btn, idleTitle) {
    const icon = btn.querySelector('img');
    btn.setAttribute('title', 'Copied!');
    if (icon) icon.src = 'assets/check-icon.svg';
    if (btn._copyTimer) clearTimeout(btn._copyTimer);
    btn._copyTimer = setTimeout(() => {
      btn._copyTimer = null;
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
      if (await copyToClipboard(json)) flashCopied(copySkillsBtn, 'Copy as JSON');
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
        const issued = text(c[2])
          .replace(/—|\u2014/g, '')
          .trim();
        return {
          certification: text(c[0].querySelector('strong')),
          credentialId: idText || null,
          issuer: text(c[1]),
          issuedStatus: issued || null,
        };
      });
      const json = JSON.stringify({ education: degrees, certifications }, null, 2);
      if (await copyToClipboard(json)) flashCopied(copyEducationBtn, 'Copy as JSON');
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
      if (await copyToClipboard(json)) flashCopied(copyExperienceBtn, 'Copy as JSON');
    });
  }

  const copyBtn = document.getElementById('copy-keywords-btn');
  const keywordsList = document.querySelector('.keywords-list');
  if (copyBtn && keywordsList) {
    copyBtn.addEventListener('click', async () => {
      const text = keywordsList.textContent
        .split('\u00b7')
        .map((s) => s.trim())
        .filter(Boolean)
        .join(', ');
      if (await copyToClipboard(text)) flashCopied(copyBtn, 'Copy keywords');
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
