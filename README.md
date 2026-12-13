# Riley Carney — Official Professional Portfolio & Curriculum Vitae

> Source code for [carn.si](https://carn.si) (`rileycarney.github.io`)

Official curriculum vitae and engineering portfolio for **Riley Carney** — IT Systems Engineer & Principal Product Support Engineer based in Seattle, WA.

---

## Overview

A high-performance, accessible, and minimalist single-page static site engineered with semantic HTML5, modern CSS custom properties, and vanilla JavaScript. Built to provide an authoritative, executive-grade presentation of career history, technical implementations, architecture projects, and credentials.

- **Theme**: Minimalist Executive & Systems Engineering aesthetic (zero emojis, high-contrast typography, strict layout alignment).
- **Color Mode**: Dark profile (Executive Slate Obsidian).
- **Performance & Accessibility**: 100% vanilla, zero external JavaScript libraries, WCAG AAA compliant contrast, keyboard operable, responsive from 320px to ultrawide displays.
- **Print Optimization**: Native `@media print` rules allowing the page to be printed directly as an official executive curriculum vitae dossier (`window.print()`).

---

## Page Sections

1. **Top Masthead**: Sticky navigation with brand identity and semantic section links.
2. **Executive Dossier (Hero)**: Professional headshot (`assets/profile.jpg`), official title, location, direct contact links, executive summary, and primary call-to-action buttons.
3. **Key Impact Metrics**: Quantitative career metrics (8+ years experience, 40% incident acceleration, 500k+ IAM objects managed).
4. **Professional Profile**: Executive narrative and four foundational pillars of systems engineering.
5. **Professional Experience**: Chronological history detailing roles at **Zoetis**, **Direct Technology**, **Providence Health & Services**, and **Soundpath Health**.
6. **Technical Projects**: Flagship enterprise initiatives (**ZRL Infrastructure Project 2026**, **Internal Analytics Toolkit 2023**, **IAM Automation System 2019**).
7. **Technical Skills Matrix**: Categorical grid covering Languages & Scripting, Data & Infrastructure, Tools & Platforms, and Engineering Practices.
8. **Education & Certifications**: Academic degrees (**University of Washington** BS Mathematics, **Bellevue College** Mathematics DTA) and professional credentials (**Snowflake**, **Microsoft**, **Atlassian**, **Scrum Alliance CSPO**, and **The Walt Disney Company** certifications).
9. **Direct Contact**: Fast communication channels (Email with one-click clipboard copy, Telephone, LinkedIn, and GitHub).
10. **Site Footer**: Formal copyright and back-to-top navigation.

---

## Project Structure

```text
rileycarney.github.io/
├── .git/
├── CNAME                                    # Custom domain (carn.si)
├── index.html                               # Root landing page (white logo bg + Hilbert curve "carn.si")
├── css/
│   └── landing.css                          # Landing page styles
├── js/
│   └── landing.js                           # White logo processor & 1D -> 2D Hilbert curve animation
├── assets/
│   ├── LogoReduced.jpg                      # Emblem rendered in monochrome white on landing page
│   ├── profile.jpg                          # Official portrait photograph
│   └── AGY-CLI-Blog---Wide.png              # Footer banner image
├── portfolio/
│   ├── index.html                           # Official CV & portfolio (Schema.org JSON-LD)
│   ├── css/style.css                        # Complete design system & print stylesheet
│   └── js/main.js                           # Navigation controller & utilities
├── apps/
│   ├── index.html                           # Dynamic application hub (APPS.EXE)
│   ├── apps.css                             # Application hub styles
│   ├── apps.js                              # GitHub tree discovery & runner engine
│   ├── arrive.js                            # Pre-paint landing transition handoff
│   ├── .Archive/is-it-true/                 # Archived code truthiness quiz
│   ├── dashboard-design/                    # 100 Dashboard Designs
│   ├── har-analyzer/                        # Client-side HAR Analyzer & Sanitizer
│   ├── rc-travel/                           # Travel Planner
│   └── rc-typing/                           # WPM typing benchmark
└── README.md                                # Documentation
```

---

## Local Development & Preview

No build step or node package installation required. Simply serve the directory with any local static server:

```powershell
# Using Python
python -m http.server 8000

# Using Node.js
npx serve .

# Or open directly in your default browser
Start-Process index.html
```

---

## Deployment

Configured for continuous deployment via **GitHub Pages**:
- **Branch**: `main`
- **Folder**: `/ (root)`
- **URL**: `https://carn.si` (`https://carn.si/portfolio/`, `https://carn.si/apps/...`)

---

## License

&copy; Riley Carney. All rights reserved.
