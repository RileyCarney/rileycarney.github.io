    (() => {
    /* ========================================================================
       1. SHARED HYPOTHETICAL TECHNICAL RESEARCH DATASET (DASHBOARD UI DESIGN)
       ======================================================================== */
    const DATASET = {
      project: "Dashboard UI Design",
      subtitle: "Cryogenic Photonic Interconnect & Distributed Inference Lab",
      meta: "Q4 2026 • Rev 4.2 • Cryo-Photonics Group • Cryo-Bay 4.2 K",
      metrics: [
        { id: "throughput", label: "Peak Optical Throughput", value: "4.82", unit: "Tbps", delta: "+142%", deltaGood: true, target: 4.50, actual: 4.82, max: 6.0, sub: "vs 1.99 Tbps baseline • Target 4.50" },
        { id: "energy", label: "Energy per Bit", value: "0.38", unit: "pJ/bit", delta: "-38.7%", deltaGood: true, target: 0.45, actual: 0.38, max: 0.80, sub: "vs 0.62 pJ baseline • Target ≤0.45" },
        { id: "latency", label: "P99 Fabric Latency", value: "1.42", unit: "ms", delta: "-54.2%", deltaGood: true, target: 2.00, actual: 1.42, max: 3.5, sub: "All-to-all collective • Target ≤2.00" },
        { id: "noise", label: "Thermal Noise Floor", value: "-114.2", unit: "dBm", delta: "Nominal", deltaGood: true, target: 90, actual: 94, max: 100, sub: "Measured @ 4.2 K liquid He bath" },
        { id: "fidelity", label: "Quantum Bit Fidelity", value: "99.94", unit: "%", delta: "+0.31 pp", deltaGood: true, target: 99.8, actual: 99.94, max: 100, sub: "Coherent phase lock across 64λ" },
        { id: "nodes", label: "Active Cluster Nodes", value: "1,024", unit: "/ 1,024", delta: "100% Online", deltaGood: true, target: 1024, actual: 1024, max: 1024, sub: "Zero optical link flaps in 720h" }
      ],
      epochs: ["E01","E02","E03","E04","E05","E06","E07","E08","E09","E10","E11","E12"],
      series: {
        baseline:  [1.45, 1.52, 1.60, 1.68, 1.74, 1.81, 1.85, 1.89, 1.92, 1.95, 1.97, 1.99],
        cryoV4:    [1.82, 2.15, 2.48, 2.95, 3.38, 3.74, 4.02, 4.29, 4.48, 4.63, 4.74, 4.82],
        hybrid:    [1.65, 1.88, 2.12, 2.44, 2.71, 2.96, 3.18, 3.35, 3.51, 3.64, 3.75, 3.84],
        latencyMs: [3.10, 2.88, 2.64, 2.41, 2.18, 1.96, 1.82, 1.71, 1.60, 1.52, 1.47, 1.42]
      },
      subsystems: [
        { name: "Waveguide Core", share: 34.2, latency: 0.31, tempK: 4.18, variance: "+1.4%", status: "Optimal", spark: [3.4,3.6,3.9,4.1,4.4,4.6,4.7,4.82] },
        { name: "Cryo-Amplifier", share: 21.8, latency: 0.28, tempK: 4.22, variance: "-0.8%", status: "Optimal", spark: [2.1,2.2,2.4,2.5,2.6,2.6,2.7,2.8] },
        { name: "Kerr Modulator", share: 16.5, latency: 0.24, tempK: 4.35, variance: "+4.2%", status: "Watch",   spark: [1.8,1.9,2.1,2.0,2.3,2.5,2.4,2.6] },
        { name: "Error-Correction ASIC", share: 12.4, latency: 0.36, tempK: 4.80, variance: "-2.1%", status: "Nominal", spark: [4.2,4.0,3.8,3.6,3.5,3.4,3.3,3.2] },
        { name: "Optical Switch Matrix", share: 9.6, latency: 0.17, tempK: 4.21, variance: "+0.3%", status: "Optimal", spark: [1.1,1.2,1.2,1.3,1.3,1.4,1.4,1.42] },
        { name: "Thermal Shielding", share: 5.5, latency: 0.06, tempK: 4.15, variance: "-0.1%", status: "Nominal", spark: [4.3,4.25,4.22,4.20,4.19,4.18,4.16,4.15] }
      ],
      notes: [
        { title: "4.2 K Thermal Inflection", body: "Lowering waveguide substrate temperature below 4.4 K suppresses phonon-assisted scattering by 61%, unlocking the sharp throughput climb observed between E04 and E08." },
        { title: "Diminishing Returns > 5.1 Tbps", body: "Non-linear Kerr self-phase modulation introduces cross-channel crosstalk above 5.1 Tbps, requiring 2.3× FEC overhead unless dispersion-shifted rings are deployed." },
        { title: "Production Readiness", body: "All 1,024 nodes sustained zero link flaps across a 720-hour burn-in. Kerr Modulator (+4.2% variance) remains under watch for thermal drift during peak bursts." }
      ]
    };

    function escapeHtml(s) {
      return String(s == null ? '' : s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }
    let svgGradCounter = 0;

    /* ========================================================================
       2. ADAPTIVE INLINE SVG CHART RENDERING ENGINE
       ======================================================================== */
    const Charts = {
      // Inline word-sized or table sparkline
      sparkline(data, color, width = 76, height = 20, showDot = true) {
        const min = Math.min(...data), max = Math.max(...data);
        const span = (max - min) || 1;
        const pts = data.map((v, i) => {
          const x = (i / (data.length - 1)) * (width - 6) + 2;
          const y = height - 3 - ((v - min) / span) * (height - 6);
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        });
        const last = pts[pts.length - 1].split(',');
        return `<svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" style="vertical-align:middle;overflow:visible;">
          <polyline fill="none" stroke="${color}" stroke-width="1.6" points="${pts.join(' ')}" />
          ${showDot ? `<circle cx="${last[0]}" cy="${last[1]}" r="2.2" fill="${color}" />` : ''}
        </svg>`;
      },

      // 1. Tufte Range-Frame Line Chart (no box, no gridlines, direct end labels)
      tufteRangeFrame(t) {
        const W = 660, H = 250, padL = 44, padR = 172, padT = 20, padB = 34;
        const x = i => padL + (i / 11) * (W - padL - padR);
        const y = v => H - padB - ((v - 1.0) / 4.2) * (H - padT - padB);
        const path = arr => arr.map((v, i) => `${i===0?'M':'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
        const minV = 1.45, maxV = 4.82;
        return `<svg viewBox="0 0 ${W} ${H}">
          <!-- Range-frame axes only spanning data min..max -->
          <line x1="${padL-6}" y1="${y(maxV)}" x2="${padL-6}" y2="${y(minV)}" stroke="${t.text}" stroke-width="1" />
          <line x1="${x(0)}" y1="${H-padB+6}" x2="${x(11)}" y2="${H-padB+6}" stroke="${t.text}" stroke-width="1" />
          <!-- Target subtle reference -->
          <line x1="${padL}" y1="${y(4.5)}" x2="${x(11)}" y2="${y(4.5)}" stroke="${t.muted}" stroke-dasharray="2,4" stroke-width="1" />
          <text x="${x(11)+6}" y="${y(4.5)+3}" font-size="10" fill="${t.muted}" font-style="italic">Target 4.50</text>
          <!-- Series -->
          <path d="${path(DATASET.series.baseline)}" fill="none" stroke="${t.muted}" stroke-width="1.3" stroke-dasharray="4,3" />
          <path d="${path(DATASET.series.hybrid)}" fill="none" stroke="${t.accent2}" stroke-width="1.5" />
          <path d="${path(DATASET.series.cryoV4)}" fill="none" stroke="${t.accent}" stroke-width="2.2" />
          <!-- Direct end-of-line labels -->
          <text x="${x(11)+6}" y="${y(4.82)+4}" font-size="11.5" font-weight="700" fill="${t.accent}">Cryo-Waveguide 4.82 Tbps</text>
          <text x="${x(11)+6}" y="${y(3.84)+4}" font-size="11" fill="${t.accent2}">Hybrid Resonator 3.84</text>
          <text x="${x(11)+6}" y="${y(1.99)+4}" font-size="11" fill="${t.muted}">Si-Baseline 1.99</text>
          <!-- Range-frame tick labels -->
          <text x="${padL-11}" y="${y(maxV)+3}" text-anchor="end" font-size="10.5" fill="${t.text}">4.8</text>
          <text x="${padL-11}" y="${y(minV)+3}" text-anchor="end" font-size="10.5" fill="${t.text}">1.5</text>
          <text x="${x(0)}" y="${H-10}" text-anchor="middle" font-size="10.5" fill="${t.muted}">E01</text>
          <text x="${x(5)}" y="${H-10}" text-anchor="middle" font-size="10.5" fill="${t.muted}">E06 (4.2K)</text>
          <text x="${x(11)}" y="${H-10}" text-anchor="middle" font-size="10.5" fill="${t.muted}">E12</text>
        </svg>`;
      },

      // 2. Executive Annotated Bar Chart (Fortune 500)
      executiveBar(t) {
        const W = 580, H = 250, padL = 40, padR = 20, padT = 26, padB = 34;
        const vals = DATASET.series.cryoV4;
        const bw = (W - padL - padR) / vals.length;
        const y = v => H - padB - (v / 5.4) * (H - padT - padB);
        const bars = vals.map((v, i) => {
          const bx = padL + i * bw + 5;
          const bh = (H - padB) - y(v);
          const fill = i === 11 ? t.accent : (i >= 8 ? t.accent2 : t.border);
          return `<rect x="${bx}" y="${y(v)}" width="${bw-10}" height="${bh}" fill="${fill}" rx="2" />
                  <text x="${bx + (bw-10)/2}" y="${y(v)-5}" text-anchor="middle" font-size="10" font-weight="${i===11?'700':'500'}" fill="${t.text}">${v.toFixed(1)}</text>
                  <text x="${bx + (bw-10)/2}" y="${H-14}" text-anchor="middle" font-size="10" fill="${t.muted}">${DATASET.epochs[i]}</text>`;
        }).join('');
        return `<svg viewBox="0 0 ${W} ${H}">
          <line x1="${padL}" y1="${y(4.5)}" x2="${W-padR}" y2="${y(4.5)}" stroke="${t.accent}" stroke-width="1.5" stroke-dasharray="5,4" />
          <text x="${padL+4}" y="${y(4.5)-6}" font-size="10.5" font-weight="700" fill="${t.accent}">Q4 TARGET: 4.50 Tbps</text>
          ${bars}
          <line x1="${padL}" y1="${H-padB}" x2="${W-padR}" y2="${H-padB}" stroke="${t.text}" stroke-width="1.2" />
        </svg>`;
      },

      // 3. AI Slop Neon Area Chart + Glow
      neonArea(t) {
        const W = 600, H = 240, padL = 36, padR = 16, padT = 18, padB = 28;
        const x = i => padL + (i / 11) * (W - padL - padR);
        const y = v => H - padB - (v / 5.4) * (H - padT - padB);
        const pts = DATASET.series.cryoV4.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
        const area = `${x(0)},${H-padB} ${pts} ${x(11)},${H-padB}`;
        const uid = "g" + (++svgGradCounter);
        return `<svg viewBox="0 0 ${W} ${H}">
          <defs>
            <linearGradient id="${uid}" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="${t.accent}" stop-opacity="0.55" />
              <stop offset="100%" stop-color="${t.accent2}" stop-opacity="0.02" />
            </linearGradient>
          </defs>
          ${[1,2,3,4,5].map(v => `<line x1="${padL}" y1="${y(v)}" x2="${W-padR}" y2="${y(v)}" stroke="${t.border}" stroke-dasharray="3,3" />
            <text x="${padL-6}" y="${y(v)+3}" text-anchor="end" font-size="10" fill="${t.muted}">${v}.0</text>`).join('')}
          <polygon points="${area}" fill="url(#${uid})" />
          <polyline fill="none" stroke="${t.accent}" stroke-width="3.5" points="${pts}" style="filter:drop-shadow(0 0 8px ${t.accent});" />
          ${DATASET.series.cryoV4.map((v,i) => `<circle cx="${x(i)}" cy="${y(v)}" r="4" fill="${t.bg}" stroke="${t.accent2}" stroke-width="2.5" />`).join('')}
        </svg>`;
      },

      // 4. Glowing Donut Ring (AI Slop)
      glowDonut(pct, label, color, t) {
        const r = 38, c = 2 * Math.PI * r;
        const dash = (pct / 100) * c;
        return `<svg viewBox="0 0 100 100" width="96" height="96">
          <circle cx="50" cy="50" r="${r}" fill="none" stroke="${t.border}" stroke-width="10" />
          <circle cx="50" cy="50" r="${r}" fill="none" stroke="${color}" stroke-width="10"
            stroke-dasharray="${dash.toFixed(1)} ${c.toFixed(1)}" stroke-linecap="round"
            transform="rotate(-90 50 50)" style="filter:drop-shadow(0 0 6px ${color});" />
          <text x="50" y="53" text-anchor="middle" font-size="15" font-weight="800" fill="${t.text}">${pct}%</text>
          <text x="50" y="67" text-anchor="middle" font-size="8" fill="${t.muted}">${label}</text>
        </svg>`;
      },

      // 5. Bloomberg / Terminal Stepped Telemetry Chart
      steppedTelemetry(t) {
        const W = 560, H = 220, padL = 38, padR = 38, padT = 14, padB = 24;
        const x = i => padL + (i / 11) * (W - padL - padR);
        const y1 = v => H - padB - (v / 5.4) * (H - padT - padB);
        const y2 = v => H - padB - (v / 3.6) * (H - padT - padB);
        let step1 = "", step2 = "";
        DATASET.series.cryoV4.forEach((v, i) => {
          step1 += (i===0 ? `M${x(i)},${y1(v)}` : `H${x(i)}V${y1(v)}`);
        });
        DATASET.series.latencyMs.forEach((v, i) => {
          step2 += (i===0 ? `M${x(i)},${y2(v)}` : `H${x(i)}V${y2(v)}`);
        });
        return `<svg viewBox="0 0 ${W} ${H}">
          ${[1,2,3,4,5].map(v => `<line x1="${padL}" y1="${y1(v)}" x2="${W-padR}" y2="${y1(v)}" stroke="${t.border}" stroke-width="0.7" />
            <text x="${padL-4}" y="${y1(v)+3}" text-anchor="end" font-size="9.5" fill="${t.accent}">${v.toFixed(1)}</text>`).join('')}
          ${[1,2,3].map(v => `<text x="${W-padR+4}" y="${y2(v)+3}" font-size="9.5" fill="${t.accent2}">${v.toFixed(1)}ms</text>`).join('')}
          <path d="${step1}" fill="none" stroke="${t.accent}" stroke-width="2" />
          <path d="${step2}" fill="none" stroke="${t.accent2}" stroke-width="1.6" stroke-dasharray="3,2" />
          ${DATASET.epochs.map((e,i) => i%2===0 ? `<text x="${x(i)}" y="${H-6}" text-anchor="middle" font-size="9" fill="${t.muted}">${e}</text>` : '').join('')}
        </svg>`;
      },

      // 6. Stephen Few Horizontal Bullet Graph
      bulletGraph(m, t) {
        const W = 380, H = 30;
        const pct = v => Math.min(100, Math.max(0, (v / m.max) * 100));
        const pAct = pct(m.actual), pTgt = pct(m.target);
        return `<svg viewBox="0 0 ${W} ${H}" style="max-height:30px;">
          <rect x="0" y="4" width="${W}" height="22" fill="${t.border}" opacity="0.45" />
          <rect x="0" y="4" width="${W*0.78}" height="22" fill="${t.border}" opacity="0.7" />
          <rect x="0" y="4" width="${W*0.52}" height="22" fill="${t.muted}" opacity="0.28" />
          <rect x="0" y="10" width="${(W*pAct/100).toFixed(1)}" height="10" fill="${t.accent}" />
          <line x1="${(W*pTgt/100).toFixed(1)}" y1="3" x2="${(W*pTgt/100).toFixed(1)}" y2="27" stroke="${t.text}" stroke-width="2.5" />
        </svg>`;
      },

      // 7. Swiss Proportional Geometric Block Chart
      swissBlocks(t) {
        const W = 560, H = 200;
        return `<svg viewBox="0 0 ${W} ${H}">
          ${DATASET.subsystems.map((s, i) => {
            const y = i * 32 + 4;
            const bw = (s.share / 38) * (W - 230);
            return `<text x="0" y="${y+17}" font-size="12" font-weight="700" fill="${t.text}">${s.name.toUpperCase()}</text>
              <rect x="175" y="${y+2}" width="${bw.toFixed(1)}" height="22" fill="${i===0 ? t.accent : t.text}" />
              <text x="${182+bw}" y="${y+17}" font-size="12" font-weight="800" fill="${t.text}">${s.share}%</text>`;
          }).join('')}
        </svg>`;
      },

      // 8. Academic Error-Bar Plot (Nature / IEEE)
      academicErrorBars(t) {
        const W = 480, H = 220, padL = 46, padR = 16, padT = 16, padB = 34;
        const x = i => padL + (i / 11) * (W - padL - padR);
        const y = v => H - padB - (v / 5.5) * (H - padT - padB);
        const path = arr => arr.map((v, i) => `${i===0?'M':'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
        const errBars = DATASET.series.cryoV4.map((v, i) => {
          const e = 0.18;
          return `<line x1="${x(i)}" y1="${y(v+e)}" x2="${x(i)}" y2="${y(v-e)}" stroke="${t.text}" stroke-width="1" />
                  <line x1="${x(i)-3}" y1="${y(v+e)}" x2="${x(i)+3}" y2="${y(v+e)}" stroke="${t.text}" stroke-width="1" />
                  <line x1="${x(i)-3}" y1="${y(v-e)}" x2="${x(i)+3}" y2="${y(v-e)}" stroke="${t.text}" stroke-width="1" />
                  <circle cx="${x(i)}" cy="${y(v)}" r="3" fill="${t.accent}" />`;
        }).join('');
        return `<svg viewBox="0 0 ${W} ${H}">
          <rect x="${padL}" y="${padT}" width="${W-padL-padR}" height="${H-padT-padB}" fill="none" stroke="${t.text}" stroke-width="1" />
          <path d="${path(DATASET.series.cryoV4)}" fill="none" stroke="${t.accent}" stroke-width="1.6" />
          <path d="${path(DATASET.series.baseline)}" fill="none" stroke="${t.muted}" stroke-width="1.2" stroke-dasharray="3,3" />
          ${errBars}
          <text x="${W/2}" y="${H-6}" text-anchor="middle" font-size="11" fill="${t.text}">Calibration Epoch (E01–E12)</text>
          <text x="12" y="${H/2}" text-anchor="middle" font-size="11" fill="${t.text}" transform="rotate(-90 12 ${H/2})">Throughput (Tbps)</text>
        </svg>`;
      },

      // 9. Mission Control Radial Arc Gauge
      arcGauge(label, val, unit, pct, t) {
        const r = 42, c = Math.PI * r;
        const dash = (Math.min(100, pct) / 100) * c;
        return `<svg viewBox="0 0 120 78">
          <path d="M 18 64 A 42 42 0 0 1 102 64" fill="none" stroke="${t.border}" stroke-width="8" stroke-linecap="butt" />
          <path d="M 18 64 A 42 42 0 0 1 102 64" fill="none" stroke="${t.accent}" stroke-width="8"
            stroke-dasharray="${dash.toFixed(1)} ${c.toFixed(1)}" />
          <text x="60" y="54" text-anchor="middle" font-size="16" font-weight="700" fill="${t.text}">${val}</text>
          <text x="60" y="67" text-anchor="middle" font-size="9" fill="${t.muted}">${unit}</text>
          <text x="60" y="14" text-anchor="middle" font-size="8.5" font-weight="700" fill="${t.accent2}">${label.toUpperCase()}</text>
        </svg>`;
      },

      // 10. Blueprint Schematic Chart with Crosshairs
      blueprintChart(t) {
        const W = 600, H = 220, padL = 42, padR = 24, padT = 20, padB = 28;
        const x = i => padL + (i / 11) * (W - padL - padR);
        const y = v => H - padB - (v / 5.4) * (H - padT - padB);
        const pts = DATASET.series.cryoV4.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
        const cross = DATASET.series.cryoV4.map((v, i) => `
          <line x1="${x(i)-5}" y1="${y(v)}" x2="${x(i)+5}" y2="${y(v)}" stroke="${t.accent}" stroke-width="1" />
          <line x1="${x(i)}" y1="${y(v)-5}" x2="${x(i)}" y2="${y(v)+5}" stroke="${t.accent}" stroke-width="1" />
        `).join('');
        return `<svg viewBox="0 0 ${W} ${H}">
          ${[1,2,3,4,5].map(v => `<line x1="${padL}" y1="${y(v)}" x2="${W-padR}" y2="${y(v)}" stroke="${t.border}" stroke-width="0.6" stroke-dasharray="2,4" />`).join('')}
          <polyline fill="none" stroke="${t.text}" stroke-width="1.6" points="${pts}" />
          ${cross}
          <circle cx="${x(11)}" cy="${y(4.82)}" r="9" fill="none" stroke="${t.accent}" stroke-width="1.2" />
          <text x="${x(11)-12}" y="${y(4.82)-12}" text-anchor="end" font-size="10" fill="${t.accent}">PEAK 4.82 TBPS [NOM]</text>
        </svg>`;
      }
    };

    /* ========================================================================
       3. 14 DISTINCT STRUCTURAL LAYOUT ARCHETYPES
       ======================================================================== */
    const Layouts = {
      tufte(p) {
        const t = p.theme;
        return `
        <div class="arch-tufte">
          <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:${t.muted};">${DATASET.meta}</div>
          <h1 class="head-font" style="font-size:34px;font-weight:400;margin:8px 0 6px;">${DATASET.project}: Cryogenic Photonic Interconnect</h1>
          <p style="font-size:17px;color:${t.muted};margin:0 0 24px;max-width:680px;">An empirical evaluation of optical throughput, sub-picojoule switching efficiency, and thermal noise suppression at 4.2 K.</p>

          <div class="tufte-kpi-strip tabular">
            ${DATASET.metrics.map(m => `
              <div>
                <div style="font-size:12px;color:${t.muted};">${m.label}</div>
                <div style="font-size:26px;font-weight:600;margin:2px 0;">${m.value} <span style="font-size:13px;font-weight:400;color:${t.muted};">${m.unit}</span></div>
                <div style="font-size:12px;color:${t.accent};">${m.delta}</div>
              </div>`).join('')}
          </div>

          <div class="tufte-grid" style="margin-top:32px;">
            <div>
              <h2 class="head-font" style="font-size:21px;font-weight:400;margin:0 0 8px;">1. Throughput Scaling Across Calibration Epochs</h2>
              <p style="margin:0 0 14px;">Across twelve calibration epochs, the Cryo-Waveguide v4 fabric achieved <strong>4.82 Tbps</strong> ${Charts.sparkline(DATASET.series.cryoV4, t.accent, 54, 15)}, exceeding the 4.50 Tbps Q4 target by 7.1% while holding P99 collective latency at <strong>1.42 ms</strong> ${Charts.sparkline(DATASET.series.latencyMs, t.accent2, 54, 15)}.</p>
              <div class="svg-wrap">${Charts.tufteRangeFrame(t)}</div>

              <hr class="tufte-rule" />
              <h2 class="head-font" style="font-size:21px;font-weight:400;margin:0 0 8px;">2. Subsystem Attribution & Thermal Profile</h2>
              <table class="tufte-table tabular">
                <thead><tr><th>Subsystem</th><th>Share</th><th>Latency</th><th>Temp (K)</th><th>Variance</th><th>Trend (E05–E12)</th></tr></thead>
                <tbody>
                  ${DATASET.subsystems.map(s => `
                    <tr>
                      <td>${s.name}</td>
                      <td>${s.share}%</td>
                      <td>${s.latency} ms</td>
                      <td>${s.tempK} K</td>
                      <td style="color:${s.status==='Watch'?t.accent:'inherit'}">${s.variance}</td>
                      <td>${Charts.sparkline(s.spark, t.text, 72, 16)}</td>
                    </tr>`).join('')}
                </tbody>
              </table>
            </div>

            <aside>
              <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.1em;color:${t.muted};margin-bottom:10px;">Marginalia & Notes</div>
              ${DATASET.notes.map((n, i) => `
                <div class="tufte-sidenote" style="margin-bottom:20px;">
                  <strong style="color:${t.text};">${i+1}. ${n.title}.</strong> ${n.body}
                </div>`).join('')}
            </aside>
          </div>
        </div>`;
      },

      fortune500(p) {
        const t = p.theme;
        return `
        <div class="arch-fortune">
          <div class="f500-banner">
            <div>
              <div style="font-size:11px;letter-spacing:0.1em;text-transform:uppercase;opacity:0.85;">EXECUTIVE STEERING COMMITTEE BRIEF • ${p.name.toUpperCase()}</div>
              <div style="font-size:17px;font-weight:700;margin-top:2px;">${DATASET.project} — ${DATASET.subtitle}</div>
            </div>
            <div style="text-align:right;font-size:12px;opacity:0.9;">Q4 2026 | REV 4.2<br/>CONFIDENTIAL</div>
          </div>

          <h1 class="f500-action-title head-font">Cryo-Waveguide v4 exceeds Q4 throughput target by 7.1% (4.82 Tbps) while cutting energy-per-bit by 38.7%, clearing gate for 1,024-node production rollout.</h1>

          <div class="f500-sowhat">
            ${DATASET.notes.map((n, i) => `
              <div class="f500-callout">
                <div style="font-size:11px;font-weight:700;color:${t.accent};text-transform:uppercase;margin-bottom:4px;">Key Takeaway 0${i+1}</div>
                <div style="font-size:15px;font-weight:700;margin-bottom:5px;">${n.title}</div>
                <div style="font-size:13px;color:${t.muted};line-height:1.45;">${n.body}</div>
              </div>`).join('')}
          </div>

          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:12px;margin-bottom:20px;">
            ${DATASET.metrics.map(m => `
              <div class="f500-panel tabular" style="padding:13px 15px;">
                <div style="font-size:11.5px;color:${t.muted};font-weight:600;">${m.label}</div>
                <div style="font-size:26px;font-weight:800;margin:4px 0;color:${t.text};">${m.value} <span style="font-size:12px;font-weight:600;color:${t.muted};">${m.unit}</span></div>
                <div style="font-size:12px;font-weight:700;color:${t.accent};">${m.delta} <span style="font-weight:400;color:${t.muted};">• ${m.sub.split('•')[0]}</span></div>
              </div>`).join('')}
          </div>

          <div class="f500-main">
            <div class="f500-panel">
              <div style="font-size:14px;font-weight:700;margin-bottom:4px;">Throughput Progression vs. Q4 Target (Tbps)</div>
              <div style="font-size:12px;color:${t.muted};margin-bottom:12px;">Sustained climb post-E04 4.2K thermal inflection; target crossed at E09</div>
              <div class="svg-wrap">${Charts.executiveBar(t)}</div>
            </div>
            <div class="f500-panel">
              <div style="font-size:14px;font-weight:700;margin-bottom:10px;">Subsystem Operational Scorecard (RAG Status)</div>
              <table class="tufte-table tabular" style="font-size:12.5px;margin-top:0;">
                <thead><tr><th>Subsystem</th><th>Share</th><th>Latency</th><th>Status</th></tr></thead>
                <tbody>
                  ${DATASET.subsystems.map(s => {
                    const col = s.status==='Optimal'?'#16a34a':(s.status==='Watch'?'#d97706':'#0284c7');
                    return `<tr>
                      <td style="font-weight:600;">${s.name}</td>
                      <td>${s.share}%</td>
                      <td>${s.latency} ms</td>
                      <td><span class="rag-dot" style="background:${col};"></span>${s.status}</td>
                    </tr>`;
                  }).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>`;
      },

      'ai-slop'(p) {
        const t = p.theme;
        return `
        <div class="arch-aislop">
          <div class="slop-orb" style="width:420px;height:420px;background:${t.accent};top:-90px;left:-80px;"></div>
          <div class="slop-orb" style="width:380px;height:380px;background:${t.accent2};bottom:-80px;right:-60px;"></div>

          <div class="slop-content">
            <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-bottom:18px;">
              <div>
                <span class="slop-badge">✨ AI-Powered Telemetry Insights</span>
                <h1 class="head-font" style="font-size:30px;font-weight:800;margin:8px 0 4px;letter-spacing:-0.02em;">${DATASET.project} Command Hub</h1>
                <div style="font-size:13.5px;color:${t.muted};">${DATASET.subtitle} • Live Quantum Sync Active</div>
              </div>
              <div class="slop-card" style="padding:10px 16px;display:flex;align-items:center;gap:10px;">
                <span style="font-size:20px;">🚀</span>
                <div>
                  <div style="font-size:11px;color:${t.muted};">AI Health Score</div>
                  <div style="font-size:16px;font-weight:800;color:${t.accent2};">99.4 / 100 Optimal</div>
                </div>
              </div>
            </div>

            <div class="slop-grid-4 tabular">
              ${DATASET.metrics.slice(0,4).map((m, i) => `
                <div class="slop-card slop-kpi-card" style="border-left-color:${i%2===0?t.accent:t.accent2};">
                  <div style="display:flex;justify-content:space-between;align-items:center;">
                    <span style="font-size:12px;color:${t.muted};font-weight:600;">${m.label}</span>
                    <span style="font-size:16px;">${['⚡','🔋','⏱️','❄️'][i]}</span>
                  </div>
                  <div style="font-size:30px;font-weight:900;margin:8px 0 4px;">${m.value} <span style="font-size:13px;font-weight:600;color:${t.muted};">${m.unit}</span></div>
                  <span style="font-size:11.5px;font-weight:700;padding:2px 8px;border-radius:999px;background:rgba(56,189,248,0.16);color:${t.accent2};">${m.delta}</span>
                </div>`).join('')}
            </div>

            <div class="slop-grid-2">
              <div class="slop-card">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
                  <strong>✨ Cryo-Waveguide Throughput Velocity</strong>
                  <span style="font-size:11px;color:${t.muted};">Epochs E01–E12</span>
                </div>
                <div class="svg-wrap">${Charts.neonArea(t)}</div>
              </div>

              <div class="slop-card" style="display:flex;flex-direction:column;justify-content:space-between;">
                <strong>🎯 Target Attainment Rings</strong>
                <div style="display:flex;justify-content:space-around;align-items:center;flex-wrap:wrap;gap:10px;margin:14px 0;">
                  ${Charts.glowDonut(99.9, "FIDELITY", t.accent, t)}
                  ${Charts.glowDonut(100, "NODES", t.accent2, t)}
                  ${Charts.glowDonut(88, "HEADROOM", t.accent, t)}
                </div>
                <div style="font-size:12px;color:${t.muted};background:rgba(255,255,255,0.04);padding:10px;border-radius:8px;">
                  ✨ <strong>Copilot Summary:</strong> ${DATASET.notes[0].body}
                </div>
              </div>
            </div>

            <div class="slop-card">
              <strong style="display:block;margin-bottom:10px;">⚡ Subsystem Matrix</strong>
              <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;">
                ${DATASET.subsystems.map(s => `
                  <div style="padding:10px;border-radius:10px;border:1px solid ${t.border};background:rgba(255,255,255,0.02);">
                    <div style="font-weight:700;font-size:13px;">${s.name}</div>
                    <div style="font-size:12px;color:${t.muted};margin:3px 0;">${s.share}% share • ${s.latency}ms • ${s.tempK}K</div>
                    ${Charts.sparkline(s.spark, t.accent2, 120, 22)}
                  </div>`).join('')}
              </div>
            </div>
          </div>
        </div>`;
      },

      bloomberg(p) {
        const t = p.theme;
        return `
        <div class="arch-bloomberg tabular">
          <div class="bb-ticker">
            <span style="color:${t.accent};">DASHBOARD UI DESIGN:CRYO 4.82 ▲+142%</span>
            <span style="color:${t.accent2};">EPB:PJ 0.38 ▼-38.7%</span>
            <span style="color:${t.accent};">P99:LAT 1.42ms ▼-54.2%</span>
            <span>NOISE -114.2dBm [4.2K]</span>
            <span style="color:${t.accent2};">QBFID 99.94% ▲+0.31pp</span>
            <span>NODES 1024/1024 [ONLINE]</span>
          </div>
          <div class="bb-cmd">
            <div><span style="background:${t.accent};color:${t.bg};padding:2px 6px;font-weight:700;">DASHBOARD UI DESIGN &lt;GO&gt;</span> <span style="margin-left:8px;color:${t.muted};">CRYO-PHOTONICS LAB // REV 4.2 // LIVE TELEMETRY</span></div>
            <div style="color:${t.accent2};">SYS:NOMINAL | 4.20K | 1024N</div>
          </div>

          <div class="bb-grid">
            <div class="bb-pane">
              <div class="bb-pane-title">1) KEY TELEMETRY METRICS</div>
              ${DATASET.metrics.map(m => `
                <div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid ${t.border};">
                  <span style="color:${t.muted};">${m.label.slice(0,20)}</span>
                  <span style="font-weight:700;color:${t.text};">${m.value} <span style="color:${t.accent};">${m.delta}</span></span>
                </div>`).join('')}
              <div style="margin-top:12px;color:${t.muted};font-size:11px;line-height:1.45;">
                <div style="color:${t.accent};font-weight:700;margin-bottom:4px;">&gt; LOG NOTES</div>
                ${DATASET.notes.map(n => `<div style="margin-bottom:6px;">[${n.title.toUpperCase()}] ${n.body}</div>`).join('')}
              </div>
            </div>

            <div class="bb-pane">
              <div class="bb-pane-title">2) DUAL-AXIS STEPPED THROUGHPUT (TBPS) / LATENCY (MS)</div>
              <div class="svg-wrap">${Charts.steppedTelemetry(t)}</div>
              <div class="bb-pane-title" style="margin-top:12px;">3) SUBSYSTEM MATRIX</div>
              <table style="width:100%;border-collapse:collapse;font-size:11.5px;">
                <thead><tr style="color:${t.accent};border-bottom:1px solid ${t.border};text-align:left;">
                  <th style="padding:4px;">SUBSYS</th><th>SHR%</th><th>LAT</th><th>TEMP</th><th>VAR</th><th>STS</th>
                </tr></thead>
                <tbody>
                  ${DATASET.subsystems.map(s => `
                    <tr style="border-bottom:1px solid ${t.border};">
                      <td style="padding:4px;font-weight:600;">${s.name}</td>
                      <td>${s.share}</td>
                      <td>${s.latency}ms</td>
                      <td>${s.tempK}K</td>
                      <td style="color:${s.status==='Watch'?t.accent:t.accent2};">${s.variance}</td>
                      <td>${s.status.toUpperCase()}</td>
                    </tr>`).join('')}
                </tbody>
              </table>
            </div>

            <div class="bb-pane">
              <div class="bb-pane-title">4) EPOCH TAPE (E01–E12)</div>
              <table style="width:100%;border-collapse:collapse;font-size:11px;">
                <thead><tr style="color:${t.muted};border-bottom:1px solid ${t.border};text-align:right;">
                  <th style="text-align:left;padding:3px;">EP</th><th>CRYO</th><th>HYBR</th><th>BASE</th><th>LAT</th>
                </tr></thead>
                <tbody>
                  ${DATASET.epochs.map((e,i) => `
                    <tr style="border-bottom:1px solid ${t.border};text-align:right;">
                      <td style="text-align:left;padding:3px;color:${t.accent};">${e}</td>
                      <td style="font-weight:700;">${DATASET.series.cryoV4[i].toFixed(2)}</td>
                      <td>${DATASET.series.hybrid[i].toFixed(2)}</td>
                      <td style="color:${t.muted};">${DATASET.series.baseline[i].toFixed(2)}</td>
                      <td style="color:${t.accent2};">${DATASET.series.latencyMs[i].toFixed(2)}</td>
                    </tr>`).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>`;
      },

      'stephen-few'(p) {
        const t = p.theme;
        return `
        <div class="arch-few tabular">
          <div style="display:flex;justify-content:space-between;align-items:baseline;border-bottom:2px solid ${t.text};padding-bottom:8px;margin-bottom:16px;">
            <div>
              <h1 class="head-font" style="font-size:20px;margin:0;font-weight:700;">${DATASET.project} — Operational Performance Monitor</h1>
              <div style="font-size:12px;color:${t.muted};">${DATASET.meta}</div>
            </div>
            <div style="font-size:12px;color:${t.muted};">Single-Screen Quantitative Overview • Target Markers Shown as Vertical Bars</div>
          </div>

          <div class="few-grid">
            <div class="few-panel">
              <h2 class="few-panel-h">Key Performance Bullet Graphs (Actual vs. Target & Qualitative Ranges)</h2>
              ${DATASET.metrics.map(m => `
                <div class="few-bullet-row">
                  <div style="font-size:12.5px;font-weight:600;">${m.label}</div>
                  <div style="font-size:13px;font-weight:700;text-align:right;">${m.value}<span style="font-size:10.5px;color:${t.muted};"> ${m.unit}</span></div>
                  <div>${Charts.bulletGraph(m, t)}</div>
                </div>`).join('')}
            </div>

            <div class="few-panel">
              <h2 class="few-panel-h">Throughput Trajectory (E01–E12) vs. 4.50 Tbps Target</h2>
              <div class="svg-wrap">${Charts.tufteRangeFrame(t)}</div>
            </div>
          </div>

          <div class="few-panel" style="margin-top:16px;">
            <h2 class="few-panel-h">Subsystem Detail & Exception Alerts (1 Watch Item Flagged)</h2>
            <table class="tufte-table" style="font-size:12.5px;margin-top:0;">
              <thead><tr><th>Alert</th><th>Subsystem</th><th>Throughput Share</th><th>Latency</th><th>Temp</th><th>Variance</th><th>8-Epoch Trend</th></tr></thead>
              <tbody>
                ${DATASET.subsystems.map(s => `
                  <tr>
                    <td>${s.status==='Watch' ? `<span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:#dc2626;"></span>` : ''}</td>
                    <td style="font-weight:600;">${s.name}</td>
                    <td>${s.share}%</td>
                    <td>${s.latency} ms</td>
                    <td>${s.tempK} K</td>
                    <td>${s.variance}</td>
                    <td>${Charts.sparkline(s.spark, t.accent, 84, 18)}</td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>`;
      },

      swiss(p) {
        const t = p.theme;
        return `
        <div class="arch-swiss tabular">
          <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;">
            <span>01 / ${DATASET.project}</span>
            <span>CRYO-PHOTONICS GROUP</span>
            <span>Q4 2026 — REV 4.2</span>
          </div>
          <div class="swiss-rule-heavy"></div>

          <div class="swiss-hero">
            <div>
              <div style="font-size:13px;font-weight:700;text-transform:uppercase;color:${t.accent};margin-bottom:6px;">Peak Optical Throughput</div>
              <div class="swiss-giant head-font">4.82<span style="font-size:0.42em;font-weight:700;margin-left:8px;">TBPS</span></div>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;">
              <div><div style="font-size:11px;text-transform:uppercase;color:${t.muted};">Energy / Bit</div><div style="font-size:32px;font-weight:900;">0.38<span style="font-size:13px;"> pJ</span></div></div>
              <div><div style="font-size:11px;text-transform:uppercase;color:${t.muted};">P99 Latency</div><div style="font-size:32px;font-weight:900;">1.42<span style="font-size:13px;"> ms</span></div></div>
              <div><div style="font-size:11px;text-transform:uppercase;color:${t.muted};">Fidelity</div><div style="font-size:32px;font-weight:900;">99.94<span style="font-size:13px;">%</span></div></div>
              <div><div style="font-size:11px;text-transform:uppercase;color:${t.muted};">Noise Floor</div><div style="font-size:32px;font-weight:900;">-114.2</div></div>
            </div>
          </div>

          <div class="swiss-rule-thin"></div>

          <div class="swiss-cols">
            <div class="swiss-span-2">
              <div style="font-size:13px;font-weight:800;text-transform:uppercase;margin-bottom:12px;">Proportional Subsystem Attribution (%)</div>
              <div class="svg-wrap">${Charts.swissBlocks(t)}</div>
            </div>
            <div>
              <div style="font-size:13px;font-weight:800;text-transform:uppercase;margin-bottom:12px;">Technical Findings</div>
              ${DATASET.notes.map((n,i) => `
                <div style="margin-bottom:14px;padding-top:8px;border-top:2px solid ${t.text};">
                  <div style="font-weight:800;font-size:13px;">0${i+1}. ${n.title}</div>
                  <div style="font-size:12.5px;color:${t.muted};margin-top:4px;line-height:1.45;">${n.body}</div>
                </div>`).join('')}
            </div>
          </div>
        </div>`;
      },

      journal(p) {
        const t = p.theme;
        return `
        <div class="arch-journal">
          <div class="journal-header">
            <div style="font-size:11.5px;text-transform:uppercase;letter-spacing:0.1em;color:${t.muted};margin-bottom:6px;">Transactions on Cryogenic Photonics • Vol. 14, No. 4 (2026)</div>
            <h1 class="head-font" style="font-size:26px;font-weight:700;margin:0 0 8px;">Sub-Picojoule Optical Interconnects at 4.2 K: Empirical Benchmarks of the Dashboard UI Design Fabric</h1>
            <div style="font-size:13px;font-style:italic;color:${t.muted};">Cryo-Photonics Group, Distributed Inference Systems Laboratory</div>
          </div>

          <div class="journal-abstract">
            <strong>Abstract—</strong>We report empirical benchmark measurements from the 1,024-node Dashboard UI Design cryogenic photonic interconnect operating in a 4.2 K liquid helium bath. Peak optical throughput reached 4.82 Tbps (+142% over silicon-photonic baselines) at 0.38 pJ/bit energy efficiency and 1.42 ms P99 collective latency, with 99.94% coherent phase fidelity.
          </div>

          <div class="journal-2col">
            <div>
              <h2 class="head-font" style="font-size:16px;text-transform:uppercase;margin:0 0 8px;">I. Experimental Telemetry</h2>
              <p style="font-size:13.5px;margin:0 0 12px;text-align:justify;">${DATASET.notes[0].body} ${DATASET.notes[1].body}</p>
              <div class="journal-fig">
                <div class="svg-wrap">${Charts.academicErrorBars(t)}</div>
                <div class="journal-caption"><strong>Fig. 1.</strong> Optical throughput scaling across calibration epochs E01–E12 with ±0.18 Tbps 1σ error bars. Dashed line denotes room-temperature Si-Photonic baseline.</div>
              </div>
            </div>

            <div>
              <h2 class="head-font" style="font-size:16px;text-transform:uppercase;margin:0 0 8px;">II. Subsystem Characterization</h2>
              <p style="font-size:13.5px;margin:0 0 12px;text-align:justify;">Table I summarizes latency, thermal stability, and variance across all six optical subsystems during the 720-hour burn-in.</p>
              <div style="font-size:11.5px;font-weight:700;text-align:center;margin-bottom:6px;">TABLE I: DASHBOARD UI DESIGN SUBSYSTEM BENCHMARKS (N = 1,024)</div>
              <table class="tufte-table tabular" style="font-size:12px;">
                <thead><tr><th>Subsystem</th><th>Share</th><th>Lat. (ms)</th><th>Temp (K)</th><th>Var.</th></tr></thead>
                <tbody>
                  ${DATASET.subsystems.map(s => `<tr><td>${s.name}</td><td>${s.share}%</td><td>${s.latency}</td><td>${s.tempK}</td><td>${s.variance}</td></tr>`).join('')}
                </tbody>
              </table>
              <p style="font-size:13px;margin-top:14px;text-align:justify;"><strong>III. Conclusion—</strong>${DATASET.notes[2].body}</p>
            </div>
          </div>
        </div>`;
      },

      'mission-control'(p) {
        const t = p.theme;
        return `
        <div class="arch-mission tabular">
          <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid ${t.accent};padding-bottom:8px;margin-bottom:14px;">
            <div>
              <div style="font-size:11px;color:${t.accent};letter-spacing:0.12em;">FLIGHT TELEMETRY HUD // CRYO-BAY 04</div>
              <div style="font-size:20px;font-weight:700;">${DATASET.project} — INTERCONNECT TELEMETRY</div>
            </div>
            <div style="text-align:right;font-size:11.5px;color:${t.accent2};">T+720:00:00 | LINK: LOCKED | 4.20 K</div>
          </div>

          <div class="mc-annunciators">
            ${DATASET.subsystems.map(s => `
              <div class="mc-tile" style="border-left:4px solid ${s.status==='Watch'?'#f59e0b':t.accent};">
                <span>${s.name.split(' ')[0].toUpperCase()}</span>
                <span style="color:${s.status==='Watch'?'#f59e0b':t.accent};">${s.status.toUpperCase()}</span>
              </div>`).join('')}
          </div>

          <div class="mc-gauges">
            <div class="mc-panel">${Charts.arcGauge("Throughput", "4.82", "TBPS", 80, t)}</div>
            <div class="mc-panel">${Charts.arcGauge("Energy/Bit", "0.38", "PJ/BIT", 84, t)}</div>
            <div class="mc-panel">${Charts.arcGauge("P99 Latency", "1.42", "MS", 72, t)}</div>
            <div class="mc-panel">${Charts.arcGauge("Q-Fidelity", "99.94", "PERCENT", 99.9, t)}</div>
            <div class="mc-panel">${Charts.arcGauge("Cluster", "1024", "NODES", 100, t)}</div>
          </div>

          <div class="mc-main-grid">
            <div class="mc-panel">
              <div style="font-size:11px;color:${t.accent};margin-bottom:8px;letter-spacing:0.08em;">OSCILLOSCOPE // THROUGHPUT VS LATENCY WAVEFORM</div>
              <div class="svg-wrap">${Charts.steppedTelemetry(t)}</div>
            </div>
            <div class="mc-panel">
              <div style="font-size:11px;color:${t.accent};margin-bottom:8px;letter-spacing:0.08em;">MISSION LOG // ANOMALY WATCH</div>
              ${DATASET.notes.map(n => `
                <div style="border-left:2px solid ${t.accent2};padding-left:10px;margin-bottom:12px;font-size:12px;">
                  <div style="font-weight:700;color:${t.text};">${n.title.toUpperCase()}</div>
                  <div style="color:${t.muted};margin-top:2px;">${n.body}</div>
                </div>`).join('')}
            </div>
          </div>
        </div>`;
      },

      broadsheet(p) {
        const t = p.theme;
        return `
        <div class="arch-broadsheet">
          <div class="bs-masthead">
            <div>
              <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.12em;color:${t.accent};font-weight:700;">Science & Technology Briefing</div>
              <div class="head-font" style="font-size:32px;font-weight:800;letter-spacing:-0.02em;">THE PHOTONIC CHRONICLE</div>
            </div>
            <div style="text-align:right;font-size:12px;color:${t.muted};">Q4 2026 • Rev 4.2<br/>Cryo-Photonics Group</div>
          </div>

          <div class="bs-grid">
            <div>
              <h1 class="head-font" style="font-size:28px;line-height:1.15;margin:0 0 12px;">Chilling light to 4.2 Kelvin unlocks 4.82 Tbps interconnects</h1>
              <p class="bs-dropcap" style="font-size:14.5px;line-height:1.6;margin:0 0 14px;">Engineers at the Cryo-Photonics Group have demonstrated that cooling optical waveguides to liquid-helium temperatures eliminates 61% of phonon-assisted scattering, catapulting cluster throughput 142% above silicon baselines.</p>
              <div style="border-top:2px solid ${t.accent};border-bottom:1px solid ${t.border};padding:12px 0;margin:16px 0;">
                <div class="head-font" style="font-size:38px;font-weight:800;color:${t.accent};">0.38 pJ/bit</div>
                <div style="font-size:13px;color:${t.muted};">Energy consumed per transmitted bit—down 38.7% from room-temperature optical fabrics.</div>
              </div>
              <p style="font-size:13.5px;color:${t.muted};line-height:1.55;">${DATASET.notes[1].body}</p>
            </div>

            <div class="bs-col-rule">
              <div style="font-size:12px;font-weight:700;text-transform:uppercase;color:${t.accent};margin-bottom:4px;">Cryo-Waveguide Pulls Away</div>
              <div style="font-size:13px;color:${t.muted};margin-bottom:10px;">Optical throughput across 12 calibration epochs, Tbps</div>
              <div class="svg-wrap">${Charts.tufteRangeFrame(t)}</div>
              <div style="font-size:11px;color:${t.muted};margin-top:6px;">Source: Dashboard UI Design Telemetry Lab, Q4 2026</div>

              <h3 class="head-font" style="font-size:17px;margin:20px 0 8px;">Subsystem Breakdown</h3>
              <table class="tufte-table tabular" style="font-size:12.5px;">
                <thead><tr><th>Component</th><th>Share</th><th>Latency</th><th>Status</th></tr></thead>
                <tbody>
                  ${DATASET.subsystems.map(s => `<tr><td>${s.name}</td><td>${s.share}%</td><td>${s.latency} ms</td><td>${s.status}</td></tr>`).join('')}
                </tbody>
              </table>
            </div>

            <div class="bs-col-rule tabular">
              <div style="font-size:12px;font-weight:700;text-transform:uppercase;border-bottom:1px solid ${t.text};padding-bottom:6px;margin-bottom:12px;">By The Numbers</div>
              ${DATASET.metrics.map(m => `
                <div style="margin-bottom:14px;padding-bottom:10px;border-bottom:1px solid ${t.border};">
                  <div style="font-size:22px;font-weight:800;">${m.value} <span style="font-size:12px;font-weight:400;color:${t.muted};">${m.unit}</span></div>
                  <div style="font-size:12.5px;font-weight:600;">${m.label}</div>
                  <div style="font-size:11.5px;color:${t.muted};">${m.sub}</div>
                </div>`).join('')}
            </div>
          </div>
        </div>`;
      },

      bento(p) {
        const t = p.theme;
        return `
        <div class="arch-bento tabular">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
            <div>
              <h1 class="head-font" style="font-size:24px;font-weight:800;margin:0;letter-spacing:-0.02em;">${DATASET.project}</h1>
              <div style="font-size:13px;color:${t.muted};">${DATASET.subtitle}</div>
            </div>
            <span style="font-size:12px;font-weight:600;padding:5px 11px;border-radius:999px;border:1px solid ${t.border};background:${t.surface};">1,024 / 1,024 Nodes Online</span>
          </div>

          <div class="bento-grid">
            <div class="bento-tile bento-span-2">
              <div style="font-size:12px;font-weight:600;color:${t.muted};margin-bottom:8px;">Throughput Scaling (E01–E12)</div>
              <div class="svg-wrap">${Charts.executiveBar(t)}</div>
            </div>

            <div class="bento-tile" style="display:flex;flex-direction:column;justify-content:space-between;">
              <div style="font-size:12px;color:${t.muted};font-weight:600;">Peak Optical Throughput</div>
              <div style="font-size:44px;font-weight:900;letter-spacing:-0.03em;color:${t.accent};">4.82<span style="font-size:16px;color:${t.muted};"> Tbps</span></div>
              <div style="font-size:12px;color:${t.accent2};font-weight:700;">+142% vs baseline</div>
            </div>

            <div class="bento-tile" style="display:flex;flex-direction:column;justify-content:space-between;">
              <div style="font-size:12px;color:${t.muted};font-weight:600;">Energy per Bit</div>
              <div style="font-size:44px;font-weight:900;letter-spacing:-0.03em;">0.38<span style="font-size:16px;color:${t.muted};"> pJ</span></div>
              <div style="font-size:12px;color:${t.accent};font-weight:700;">-38.7% vs baseline</div>
            </div>

            <div class="bento-tile">
              <div style="font-size:12px;color:${t.muted};">P99 Fabric Latency</div>
              <div style="font-size:30px;font-weight:800;margin:6px 0;">1.42 ms</div>
              <div style="font-size:12px;color:${t.accent2};">-54.2% • Target ≤2.00</div>
            </div>

            <div class="bento-tile">
              <div style="font-size:12px;color:${t.muted};">Quantum Bit Fidelity</div>
              <div style="font-size:30px;font-weight:800;margin:6px 0;">99.94%</div>
              <div style="font-size:12px;color:${t.accent};">+0.31 pp @ 4.2 K</div>
            </div>

            <div class="bento-tile bento-span-2">
              <div style="font-size:12px;font-weight:700;margin-bottom:8px;">Research Synthesis</div>
              <div style="font-size:13px;color:${t.muted};line-height:1.5;">${DATASET.notes[0].body}</div>
            </div>

            <div class="bento-tile bento-span-4">
              <div style="font-size:13px;font-weight:700;margin-bottom:10px;">Subsystem Attribution</div>
              <table class="tufte-table" style="font-size:12.5px;margin-top:0;">
                <thead><tr><th>Subsystem</th><th>Share</th><th>Latency</th><th>Temp</th><th>Variance</th><th>Trend</th></tr></thead>
                <tbody>
                  ${DATASET.subsystems.map(s => `<tr><td style="font-weight:600;">${s.name}</td><td>${s.share}%</td><td>${s.latency}ms</td><td>${s.tempK}K</td><td>${s.variance}</td><td>${Charts.sparkline(s.spark, t.accent, 76, 16)}</td></tr>`).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>`;
      },

      brutalist(p) {
        const t = p.theme;
        return `
        <div class="arch-brutalist tabular">
          <div class="brut-box" style="background:${t.accent};color:${t.bg};">
            <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:10px;align-items:center;">
              <h1 class="head-font" style="font-size:34px;font-weight:900;margin:0;text-transform:uppercase;">${DATASET.project} // RAW TELEMETRY</h1>
              <span class="brut-tag" style="background:${t.bg};color:${t.text};">REV 4.2 • 4.2K</span>
            </div>
          </div>

          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:16px;margin-bottom:18px;">
            ${DATASET.metrics.map((m,i) => `
              <div class="brut-box" style="margin-bottom:0;background:${i===0?t.accent2:t.surface};">
                <span class="brut-tag">0${i+1}</span>
                <div style="font-size:12px;font-weight:800;text-transform:uppercase;margin-top:8px;">${m.label}</div>
                <div style="font-size:32px;font-weight:900;margin:4px 0;">${m.value} <span style="font-size:13px;">${m.unit}</span></div>
                <div style="font-size:12px;font-weight:800;">${m.delta}</div>
              </div>`).join('')}
          </div>

          <div class="brut-main-grid">
            <div class="brut-box">
              <div style="font-weight:900;text-transform:uppercase;margin-bottom:10px;">THROUGHPUT SCALING [E01–E12]</div>
              <div class="svg-wrap">${Charts.executiveBar(t)}</div>
            </div>
            <div class="brut-box">
              <div style="font-weight:900;text-transform:uppercase;margin-bottom:10px;">SUBSYSTEM TABLE</div>
              <table class="tufte-table" style="font-size:12px;">
                <thead><tr><th>NAME</th><th>SHR</th><th>LAT</th><th>STS</th></tr></thead>
                <tbody>
                  ${DATASET.subsystems.map(s => `<tr><td style="font-weight:800;">${s.name}</td><td>${s.share}%</td><td>${s.latency}ms</td><td>${s.status.toUpperCase()}</td></tr>`).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>`;
      },

      'hardware-scada'(p) {
        const t = p.theme;
        return `
        <div class="arch-hardware tabular">
          <div class="hw-chassis">
            <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid ${t.border};padding-bottom:12px;margin-bottom:18px;">
              <div>
                <div style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:${t.muted};">INSTRUMENT PANEL // DASHBOARD UI DESIGN</div>
                <div class="head-font" style="font-size:20px;font-weight:700;">CRYOGENIC PHOTONIC MONITOR</div>
              </div>
              <div style="display:flex;gap:14px;align-items:center;font-size:11.5px;font-weight:700;">
                <span><span class="hw-led" style="background:#22c55e;color:#22c55e;"></span> PWR</span>
                <span><span class="hw-led" style="background:${t.accent};color:${t.accent};"></span> 4.2K LOCK</span>
                <span><span class="hw-led" style="background:#f59e0b;color:#f59e0b;"></span> KERR WATCH</span>
              </div>
            </div>

            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:12px;margin-bottom:18px;">
              ${DATASET.metrics.map(m => `
                <div class="hw-bay">
                  <div style="font-size:10px;text-transform:uppercase;letter-spacing:0.08em;color:${t.muted};">${m.label}</div>
                  <div class="mono" style="font-size:26px;font-weight:700;margin:4px 0;color:${t.accent};">${m.value}<span style="font-size:12px;color:${t.muted};"> ${m.unit}</span></div>
                  <div style="font-size:11px;color:${t.muted};">${m.delta}</div>
                </div>`).join('')}
            </div>

            <div class="hw-main-grid">
              <div class="hw-bay">
                <div style="font-size:10.5px;text-transform:uppercase;letter-spacing:0.08em;color:${t.muted};margin-bottom:8px;">CHANNEL A/B — THROUGHPUT & LATENCY TRACE</div>
                <div class="svg-wrap">${Charts.steppedTelemetry(t)}</div>
              </div>
              <div class="hw-bay">
                <div style="font-size:10.5px;text-transform:uppercase;letter-spacing:0.08em;color:${t.muted};margin-bottom:8px;">SUBSYSTEM READOUT BAY</div>
                ${DATASET.subsystems.map(s => `
                  <div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid ${t.border};font-size:12px;">
                    <span><span class="hw-led" style="width:7px;height:7px;background:${s.status==='Watch'?'#f59e0b':'#22c55e'};color:#22c55e;margin-right:6px;"></span>${s.name}</span>
                    <span class="mono" style="font-weight:700;">${s.share}% | ${s.tempK}K</span>
                  </div>`).join('')}
              </div>
            </div>
          </div>
        </div>`;
      },

      'retro-os'(p) {
        const t = p.theme;
        return `
        <div class="arch-retro tabular">
          <div class="retro-win">
            <div class="retro-titlebar">
              <span>■ Dashboard UI Design — Cryogenic Optical Interconnect Monitor</span>
              <span>[ _ ] [ □ ] [ X ]</span>
            </div>
            <div class="retro-menubar">
              <span><u>F</u>ile</span><span><u>E</u>dit</span><span><u>V</u>iew</span><span><u>T</u>elemetry</span><span><u>H</u>elp</span>
            </div>
            <div style="padding:14px;">
              <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:10px;margin-bottom:14px;">
                ${DATASET.metrics.map(m => `
                  <div class="retro-inset">
                    <div style="font-size:11px;color:${t.muted};">${m.label}</div>
                    <div style="font-size:22px;font-weight:700;color:${t.text};margin:3px 0;">${m.value} ${m.unit}</div>
                    <div style="font-size:11px;color:${t.accent};">${m.delta}</div>
                  </div>`).join('')}
              </div>

              <div class="retro-main-grid">
                <div class="retro-inset">
                  <div style="font-size:12px;font-weight:700;margin-bottom:6px;">Throughput vs. Epoch (E01–E12)</div>
                  <div class="svg-wrap">${Charts.steppedTelemetry(t)}</div>
                </div>
                <div class="retro-inset">
                  <div style="font-size:12px;font-weight:700;margin-bottom:6px;">Subsystem Status</div>
                  <table style="width:100%;border-collapse:collapse;font-size:11.5px;">
                    <thead><tr style="border-bottom:1px solid ${t.border};text-align:left;"><th>Module</th><th>Share</th><th>Temp</th><th>State</th></tr></thead>
                    <tbody>
                      ${DATASET.subsystems.map(s => `<tr><td style="padding:3px 0;">${s.name}</td><td>${s.share}%</td><td>${s.tempK}K</td><td>${s.status}</td></tr>`).join('')}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
            <div style="border-top:1px solid ${t.border};padding:4px 10px;font-size:11px;display:flex;justify-content:space-between;color:${t.muted};">
              <span>Ready | 1,024 Nodes Connected</span>
              <span>MEM: 640K OK | 4.20 K</span>
            </div>
          </div>
        </div>`;
      },

      blueprint(p) {
        const t = p.theme;
        return `
        <div class="arch-blueprint tabular">
          <div class="bp-sheet">
            <div style="display:flex;justify-content:space-between;border-bottom:1px solid ${t.border};padding-bottom:8px;margin-bottom:14px;font-size:11.5px;">
              <span>SEC A-A // PHOTONIC INTERCONNECT FABRIC</span>
              <span>TOLERANCE: ±0.05 K // SCALE 1:100</span>
            </div>

            <div class="bp-main-grid">
              <div style="border:1px solid ${t.border};padding:12px;">
                <div style="font-size:11px;color:${t.accent};margin-bottom:6px;">FIG 1.0 — THROUGHPUT ENVELOPE (E01–E12)</div>
                <div class="svg-wrap">${Charts.blueprintChart(t)}</div>
              </div>
              <div style="border:1px solid ${t.border};padding:12px;">
                <div style="font-size:11px;color:${t.accent};margin-bottom:8px;">SPECIFICATION SCHEDULE</div>
                ${DATASET.metrics.map(m => `
                  <div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px dashed ${t.border};font-size:12px;">
                    <span>${m.label.toUpperCase()}</span>
                    <strong>${m.value} ${m.unit}</strong>
                  </div>`).join('')}
              </div>
            </div>

            <div style="border:1px solid ${t.border};padding:12px;margin-top:16px;">
              <div style="font-size:11px;color:${t.accent};margin-bottom:6px;">BILL OF SUBSYSTEMS & THERMAL SCHEDULE</div>
              <table class="tufte-table" style="font-size:11.5px;margin-top:0;">
                <thead><tr><th>ITEM</th><th>SUBSYSTEM</th><th>SHARE</th><th>LATENCY</th><th>TEMP</th><th>VAR</th><th>STATUS</th></tr></thead>
                <tbody>
                  ${DATASET.subsystems.map((s,i) => `<tr><td>0${i+1}</td><td>${s.name.toUpperCase()}</td><td>${s.share}%</td><td>${s.latency}ms</td><td>${s.tempK}K</td><td>${s.variance}</td><td>[${s.status.toUpperCase()}]</td></tr>`).join('')}
                </tbody>
              </table>
            </div>

            <div class="bp-titleblock">
              <div class="bp-tb-cell"><div style="color:${t.muted};font-size:9.5px;">PROJECT TITLE</div><strong>${DATASET.project} — CRYO PHOTONIC INTERCONNECT</strong></div>
              <div class="bp-tb-cell"><div style="color:${t.muted};font-size:9.5px;">DWG NO.</div><strong>DUI-2026-042</strong></div>
              <div class="bp-tb-cell"><div style="color:${t.muted};font-size:9.5px;">REVISION</div><strong>REV 4.2</strong></div>
              <div class="bp-tb-cell"><div style="color:${t.muted};font-size:9.5px;">APPROVED BY</div><strong>CRYO-PHOTONICS LAB</strong></div>
            </div>
          </div>
        </div>`;
      }
    };

    /* ========================================================================
       4. ALL 100 NAMED PRESETS (10 CATEGORIES x 10 VERSIONS)
       ======================================================================== */
    const ARCH_META = {
      'tufte':          { label: 'Tufte Narrative Monograph', rule: 'Wide right margin sidenotes, zero card borders, inline sparklines, range-frame axes.', chart: 'Direct end-of-line labels, no legend box, no gridlines.' },
      'fortune500':     { label: 'Executive Consulting Deck', rule: 'Top executive banner, Action Title synthesis, 3-column "So What?" callouts, RAG scorecard.', chart: 'Annotated vertical bars with dashed target benchmark.' },
      'ai-slop':        { label: 'Vibe-Coded Glassmorphic Grid', rule: 'Blurred neon radial orbs, frosted glass cards, 4px gradient borders, sparkle AI badges.', chart: 'Glowing neon area chart + thick glowing donut rings.' },
      'bloomberg':      { label: 'Ultra-Dense Terminal Grid', rule: '0px border radius, live ticker strip, command prompt, 3-pane high-contrast matrix.', chart: 'Dual-axis stepped telemetry trace with dense epoch tape.' },
      'stephen-few':    { label: 'Perceptual Efficiency Monitor', rule: 'Single-screen muted neutral layout, exception dot alerts, zero decorative chrome.', chart: 'Horizontal Bullet Graphs (actual vs. target vs. qualitative bands).' },
      'swiss':          { label: 'Swiss International Grid', rule: 'Massive grotesque display numerals, heavy black structural rules, asymmetric columns.', chart: 'Bold geometric proportional block bars.' },
      'journal':        { label: 'Two-Column Academic Paper', rule: 'Formal Abstract, two-column serif layout, numbered Figures, booktabs tables.', chart: 'Scientific scatter/line plot with ±1σ error bars.' },
      'mission-control':{ label: 'Aerospace Telemetry HUD', rule: 'Annunciator status tiles, radial arc gauges, monospace coordinates.', chart: 'Radial arc gauges + grid-lined oscilloscope waveform.' },
      'broadsheet':     { label: 'Editorial Print Broadsheet', rule: 'Masthead, drop-cap lead paragraph, pull-quote hero stat, vertical column rules.', chart: 'Crisp annotated editorial line chart with source line.' },
      'bento':          { label: 'Asymmetric Modular Bento', rule: '2x2 hero chart, 1x1 giant KPI tiles, hairline borders, generous whitespace.', chart: 'Clean bar chart paired with modular sparkline table.' },
      'brutalist':      { label: 'Neo-Brutalist Raw Blocks', rule: 'Thick 3px solid borders, hard 6px offset shadows, loud index tags.', chart: 'High-contrast stark bar chart inside heavy frames.' },
      'hardware-scada': { label: 'Industrial Instrument Panel', rule: 'Hardware bezel chassis, recessed readout bays, tactile glowing LED indicators.', chart: 'Recessed dual-channel oscilloscope trace.' },
      'retro-os':       { label: '1990s Desktop Window Chrome', rule: 'Title bar, menu bar, 3D beveled borders, inset panels, bottom status bar.', chart: 'Crisp stepped bitmap-style telemetry chart.' },
      'blueprint':      { label: 'Engineering CAD Drafting Sheet', rule: 'Coordinate grid background, formal bottom-right Title Block, specification schedule.', chart: 'Technical schematic linework with crosshair markers.' }
    };

    const FONT_SANS = "'Inter', -apple-system, sans-serif";
    const FONT_GROT = "'Space Grotesk', 'Inter', sans-serif";
    const FONT_SERIF = "'EB Garamond', 'Georgia', serif";
    const FONT_PLAY = "'Playfair Display', 'Georgia', serif";
    const FONT_BASK = "'Libre Baskerville', 'Georgia', serif";
    const FONT_MONO = "'JetBrains Mono', monospace";
    const FONT_IBM  = "'IBM Plex Mono', monospace";
    const FONT_VT   = "'VT323', monospace";

    // Compact builder for all 100 presets with distinct palettes, fonts, radii, densities, and philosophies
    const RAW_PRESETS = [
      // CAT 1: AI Slop & Trend Parodies (001–010)
      ["VibeCode Purple Slop","AI Slop & Trend Parodies","ai-slop","Med","#0b0718","rgba(30,20,58,0.68)","#1a1033","#f8fafc","#a5b4fc","#a855f7","#22d3ee","rgba(168,85,247,0.35)",FONT_GROT,FONT_SANS,FONT_MONO,"16px","0 10px 30px rgba(139,92,246,0.22)","","Maximize visual hype with glowing orbs and sparkle badges.","Prototypes meant to impress non-technical stakeholders in 5 seconds."],
      ["Glassmorphic Startup Pitch","AI Slop & Trend Parodies","ai-slop","Low","#0f172a","rgba(255,255,255,0.08)","rgba(255,255,255,0.04)","#ffffff","#cbd5e1","#38bdf8","#f472b6","rgba(255,255,255,0.2)",FONT_SANS,FONT_SANS,FONT_MONO,"20px","0 12px 40px rgba(0,0,0,0.3)","","Translucent frosted layers floating over vibrant gradients.","Pitch decks and consumer SaaS landing page previews."],
      ["Neon Bento SaaS","AI Slop & Trend Parodies","bento","Med","#09090b","#141418","#1c1c22","#fafafa","#a1a1aa","#22c55e","#a855f7","#27272a",FONT_GROT,FONT_SANS,FONT_MONO,"16px","0 0 24px rgba(34,197,94,0.12)","","Dark-mode modular tiles with electric neon accents.","Developer marketing pages and modern SaaS product tours."],
      ["Web3 Glow Dashboard","AI Slop & Trend Parodies","ai-slop","Med","#050814","rgba(14,23,46,0.78)","#0c152e","#e2e8f0","#94a3b8","#06b6d4","#ec4899","rgba(6,182,212,0.35)",FONT_GROT,FONT_SANS,FONT_MONO,"14px","0 0 28px rgba(6,182,212,0.2)","","Cyber-futuristic tokenomics aesthetic with cyan/magenta glow.","Crypto/DeFi analytics portals and speculative dashboards."],
      ["Linear-Clone Dark","AI Slop & Trend Parodies","bento","Med","#0d0e11","#14161b","#1b1e25","#f3f4f6","#8b92a5","#818cf8","#34d399","#242834",FONT_SANS,FONT_SANS,FONT_MONO,"12px","0 4px 20px rgba(0,0,0,0.4)","","Ultra-refined 1px dark borders and subtle purple-indigo highlights.","Issue trackers, engineering velocity tools, and modern dev apps."],
      ["VisionOS Frosted Glass","AI Slop & Trend Parodies","ai-slop","Low","#1e293b","rgba(255,255,255,0.16)","rgba(255,255,255,0.1)","#ffffff","#e2e8f0","#60a5fa","#34d399","rgba(255,255,255,0.35)",FONT_SANS,FONT_SANS,FONT_MONO,"24px","0 16px 40px rgba(0,0,0,0.25)","","Spatial computing glass panes with soft specular highlights.","Spatial UI concepts and ambient executive wall displays."],
      ["Dribbble Shot Overkill","AI Slop & Trend Parodies","ai-slop","Low","#120d26","rgba(39,28,74,0.75)","#231942","#ffffff","#c4b5fd","#fb7185","#fbbf24","rgba(251,113,133,0.35)",FONT_GROT,FONT_SANS,FONT_MONO,"22px","0 20px 45px rgba(251,113,133,0.18)","","Aesthetic-first showcase prioritizing gradients over data density.","Portfolio shots and design-system moodboards."],
      ["Tailwind Indigo Default","AI Slop & Trend Parodies","bento","Med","#f8fafc","#ffffff","#f1f5f9","#0f172a","#64748b","#4f46e5","#06b6d4","#e2e8f0",FONT_SANS,FONT_SANS,FONT_MONO,"12px","0 1px 3px rgba(0,0,0,0.08)","","Clean utility-first light dashboard with default indigo accents.","Rapid internal MVPs and standard React/Tailwind admin panels."],
      ["Mesh Gradient Overload","AI Slop & Trend Parodies","ai-slop","Low","#170b2b","rgba(255,255,255,0.1)","rgba(255,255,255,0.05)","#ffffff","#f5d0fe","#f43f5e","#8b5cf6","rgba(244,63,94,0.4)",FONT_GROT,FONT_SANS,FONT_MONO,"18px","0 14px 36px rgba(139,92,246,0.25)","","Saturated multi-point mesh gradients behind every surface.","High-energy marketing recaps and annual 'Wrapped' summaries."],
      ["Enterprise AI Copilot Wrapper","AI Slop & Trend Parodies","ai-slop","Med","#0f1117","rgba(24,28,38,0.88)","#1e2433","#f1f5f9","#94a3b8","#6366f1","#10b981","rgba(99,102,241,0.35)",FONT_SANS,FONT_SANS,FONT_MONO,"14px","0 8px 24px rgba(0,0,0,0.35)","","Standard SaaS metrics wrapped in 'AI Summary' sparkle badges.","B2B SaaS products adding generative AI overlays to existing BI."],

      // CAT 2: Fortune 500 & Consulting (011–020)
      ["McKinsey Executive Brief","Fortune 500 & Consulting","fortune500","Med","#f4f6f9","#ffffff","#eef2f6","#0f172a","#475569","#051c2c","#00a9f4","#d1d9e6",FONT_SANS,FONT_SANS,FONT_IBM,"4px","none","","Pyramid Principle: lead with the Action Title and 3 supporting pillars.","Board presentations and C-suite strategic decision memos."],
      ["BCG Strategy Matrix","Fortune 500 & Consulting","fortune500","Med","#f7f9f7","#ffffff","#edf4ef","#111827","#4b5563","#00843d","#14b8a6","#d1fae5",FONT_SANS,FONT_SANS,FONT_IBM,"4px","none","","Structured strategic synthesis with emerald corporate authority.","Portfolio reviews and quarterly business unit transformations."],
      ["Bain Results Scorecard","Fortune 500 & Consulting","fortune500","Med","#fafafa","#ffffff","#f5f5f5","#171717","#525252","#cc0000","#dc2626","#e5e5e5",FONT_SANS,FONT_SANS,FONT_IBM,"2px","none","","Direct, results-driven crimson accents highlighting target attainment.","Operational turnarounds and KPI accountability reviews."],
      ["Goldman Sachs Institutional","Fortune 500 & Consulting","fortune500","High","#f8fafc","#ffffff","#f1f5f9","#0f172a","#475569","#1e3a5f","#64748b","#cbd5e1",FONT_BASK,FONT_SANS,FONT_IBM,"2px","none","","Conservative institutional slate-blue with serif authority.","Institutional investor briefings and capital allocation decks."],
      ["Deloitte Risk & Audit","Fortune 500 & Consulting","fortune500","High","#f9fafb","#ffffff","#f3f4f6","#111827","#4b5563","#111827","#86bc25","#d1d5db",FONT_SANS,FONT_SANS,FONT_IBM,"3px","none","","High-contrast black & lime-green compliance and RAG governance.","Audit committees, risk registers, and regulatory sign-offs."],
      ["Gartner Analyst Report","Fortune 500 & Consulting","fortune500","Med","#f5f7fa","#ffffff","#eef2f7","#0f172a","#475569","#002856","#0072ce","#cbd5e1",FONT_SANS,FONT_SANS,FONT_IBM,"4px","none","","Structured analyst briefing with clear benchmark callouts.","Technology vendor evaluations and market readiness reports."],
      ["Wall Street Equity Note","Fortune 500 & Consulting","broadsheet","High","#ffffff","#ffffff","#f8fafc","#0f172a","#475569","#1d4ed8","#0f766e","#cbd5e1",FONT_BASK,FONT_SANS,FONT_IBM,"0px","none","","Dense equity research note combining thesis prose with crisp tables.","Sell-side research notes and quarterly earnings summaries."],
      ["Boardroom Quarterly Deck","Fortune 500 & Consulting","fortune500","Low","#f1f5f9","#ffffff","#e2e8f0","#0f172a","#475569","#1e293b","#2563eb","#cbd5e1",FONT_SANS,FONT_SANS,FONT_IBM,"8px","0 2px 8px rgba(0,0,0,0.05)","","Clean, scannable slide-ready hierarchy for projector viewing.","Quarterly board packets and executive all-hands slides."],
      ["Enterprise ERP Scorecard","Fortune 500 & Consulting","stephen-few","High","#f3f4f6","#ffffff","#e5e7eb","#111827","#4b5563","#0369a1","#0284c7","#d1d5db",FONT_SANS,FONT_SANS,FONT_IBM,"3px","none","","Neutral enterprise gray with target-vs-actual bullet bars.","Supply chain, manufacturing, and ERP operational reviews."],
      ["Big-4 Compliance Summary","Fortune 500 & Consulting","fortune500","High","#fafaf9","#ffffff","#f5f5f4","#1c1917","#57534e","#292524","#d97706","#d6d3d1",FONT_SANS,FONT_SANS,FONT_IBM,"2px","none","","Formal charcoal and amber risk-highlighting structure.","SOC2, ISO, and enterprise technical compliance audits."],

      // CAT 3: Tufte, Few & Info-Design Purists (021–030)
      ["Edward Tufte Monograph","Tufte, Few & Info-Design Purists","tufte","High","#fffff8","#fffff8","#f7f7ee","#111111","#555555","#a00000","#2b5c8f","#d4d4c8",FONT_SERIF,FONT_SERIF,FONT_IBM,"0px","none","fx-paper-grain","Maximize data-ink ratio; integrate prose, sparklines, and sidenotes.","Deep technical monographs and research reports read closely."],
      ["Tufte Small Multiples","Tufte, Few & Info-Design Purists","tufte","High","#fcfcf7","#fcfcf7","#f2f2e8","#1a1a1a","#5c5c5c","#1f4e79","#8c2d19","#d6d6ca",FONT_SERIF,FONT_SERIF,FONT_IBM,"0px","none","","Comparative visual literacy through minimal ink and direct labels.","Multi-experiment lab comparisons where precision matters."],
      ["Stephen Few Bullet Monitor","Tufte, Few & Info-Design Purists","stephen-few","High","#f4f5f7","#ffffff","#ebedf0","#1f2937","#6b7280","#374151","#2563eb","#d1d5db",FONT_SANS,FONT_SANS,FONT_IBM,"2px","none","","Perceptual efficiency: bullet graphs replace wasteful gauges.","Daily operational monitoring for analysts and SRE managers."],
      ["Jacques Bertin Semiology","Tufte, Few & Info-Design Purists","stephen-few","High","#ffffff","#ffffff","#f4f4f5","#09090b","#52525b","#18181b","#71717a","#d4d4d8",FONT_SANS,FONT_SANS,FONT_IBM,"0px","none","","Strict visual variables (position, length, value) in monochrome.","Pure analytical work where color must never distort magnitude."],
      ["William Playfair 1786 Atlas","Tufte, Few & Info-Design Purists","tufte","Med","#f6f0e1","#f6f0e1","#ece2cb","#2b2118","#6b5b4b","#8b2635","#2e5a44","#c8b99b",FONT_PLAY,FONT_SERIF,FONT_IBM,"0px","none","fx-paper-grain","18th-century engraved copperplate typography and parchment warmth.","Historical retrospectives and classic editorial data essays."],
      ["Cleveland Dot-Plot Study","Tufte, Few & Info-Design Purists","journal","High","#ffffff","#ffffff","#f8fafc","#0f172a","#475569","#0f172a","#2563eb","#cbd5e1",FONT_SANS,FONT_SANS,FONT_IBM,"0px","none","","Graphical perception focused on accurate position-along-scale.","Statistical research and benchmark validation papers."],
      ["Minard Annotated Flow","Tufte, Few & Info-Design Purists","tufte","High","#f9f6ef","#f9f6ef","#efe9dc","#1f1d1a","#665f55","#b85d19","#2c4c6b","#d6cebe",FONT_SERIF,FONT_SERIF,FONT_IBM,"0px","none","","Richly annotated multivariate narrative with historical poise.","Complex causal analyses combining time, temp, and throughput."],
      ["High-Density Sparkline Ledger","Tufte, Few & Info-Design Purists","stephen-few","Ultra","#ffffff","#ffffff","#f5f5f5","#111827","#6b7280","#0f766e","#0369a1","#e5e7eb",FONT_SANS,FONT_SANS,FONT_IBM,"0px","none","","Compact tabular ledger embedding word-sized trendlines in every row.","Financial/telemetry ledgers tracking dozens of subsystems."],
      ["Alberto Cairo Functional Art","Tufte, Few & Info-Design Purists","broadsheet","Med","#fafaf8","#ffffff","#f2f2ee","#1c1917","#57534e","#0d9488","#ea580c","#e7e5e4",FONT_GROT,FONT_SANS,FONT_IBM,"4px","none","","Balances rigorous visual encoding with inviting editorial clarity.","Public-facing technical reports and data journalism."],
      ["Shneiderman Overview+Detail","Tufte, Few & Info-Design Purists","stephen-few","High","#f8fafc","#ffffff","#f1f5f9","#0f172a","#475569","#2563eb","#0891b2","#cbd5e1",FONT_SANS,FONT_SANS,FONT_IBM,"4px","none","","Overview first, zoom and filter, then details-on-demand.","Interactive exploratory analytics workbenches."],

      // CAT 4: Editorial, Print & Academic (031–040)
      ["Financial Times Salmon","Editorial, Print & Academic","broadsheet","Med","#fff1e5","#fff1e5","#f2dfce","#33302e","#66605c","#990f3d","#0d7680","#ccc1b7",FONT_PLAY,FONT_SERIF,FONT_IBM,"0px","none","","Iconic FT salmon newsprint with claret/teal editorial charts.","Executive briefings that value readability and authority."],
      ["The Economist Red-Top","Editorial, Print & Academic","broadsheet","Med","#ffffff","#ffffff","#f3f4f6","#121212","#595959","#e3120b","#006ba2","#d9d9d9",FONT_BASK,FONT_SANS,FONT_IBM,"0px","none","","Signature red masthead rule, crisp blue charts, punchy prose.","Weekly technical synthesis and competitive intelligence."],
      ["NYT Upshot Interactive","Editorial, Print & Academic","tufte","Med","#ffffff","#ffffff","#f7f7f7","#121212","#666666","#326891","#d0021b","#e2e2e2",FONT_BASK,FONT_SANS,FONT_IBM,"0px","none","","Clean explanatory journalism with direct chart annotations.","Public research releases and stakeholder explainers."],
      ["WSJ Crisp Print","Editorial, Print & Academic","broadsheet","High","#ffffff","#ffffff","#f5f5f5","#111111","#555555","#0274b6","#333333","#cccccc",FONT_PLAY,FONT_SERIF,FONT_IBM,"0px","none","","Tight newspaper column rules and authoritative serif headlines.","Daily market or infrastructure status bulletins."],
      ["Bloomberg Businessweek Loud","Editorial, Print & Academic","brutalist","Med","#ffffff","#ffffff","#f4f4f5","#000000","#3f3f46","#ff4d00","#0000ff","#000000",FONT_GROT,FONT_SANS,FONT_MONO,"0px","none","","Oversized grotesque typography and unapologetic editorial energy.","Annual technology trend reports and bold internal launches."],
      ["Monocle Magazine Swiss-Print","Editorial, Print & Academic","broadsheet","Med","#f7f5f0","#f7f5f0","#edeae2","#1c1b18","#5e5b52","#b8860b","#2f4f4f","#d5d0c3",FONT_BASK,FONT_SANS,FONT_IBM,"0px","none","","Refined warm off-white print with disciplined Swiss typography.","Design-conscious executive briefings and lab yearbooks."],
      ["Wired 90s Acid Editorial","Editorial, Print & Academic","brutalist","Med","#111111","#18181b","#27272a","#f4f4f5","#a1a1aa","#ccff00","#ff00aa","#ccff00",FONT_GROT,FONT_MONO,FONT_MONO,"0px","none","","Fluorescent acid-lime and magenta cyber-magazine energy.","Hackathons, R&D showcases, and experimental tech demos."],
      ["Nature Scientific Paper","Editorial, Print & Academic","journal","High","#ffffff","#ffffff","#f8f9fa","#1a1a1a","#555555","#004c97","#c0392b","#d1d5db",FONT_SERIF,FONT_SERIF,FONT_IBM,"0px","none","","Formal two-column peer-reviewed paper with error-bar figures.","Peer-reviewed publications and formal lab benchmark reports."],
      ["IEEE LaTeX Two-Column","Editorial, Print & Academic","journal","Ultra","#ffffff","#ffffff","#f5f5f5","#000000","#444444","#000000","#333333","#000000",FONT_SERIF,FONT_SERIF,FONT_IBM,"0px","none","","Strict monochrome IEEE conference paper with booktabs tables.","Engineering conference proceedings and hardware specs."],
      ["ArXiv Preprint Monograph","Editorial, Print & Academic","journal","High","#fdfdfd","#fdfdfd","#f4f4f4","#111111","#555555","#b31b1b","#1d4ed8","#cccccc",FONT_SERIF,FONT_SERIF,FONT_IBM,"0px","none","","Classic LaTeX preprint aesthetic with crisp crimson ArXiv accent.","Pre-publication research notes and reproducible benchmarks."],

      // CAT 5: Terminals, Trading & DevOps (041–050)
      ["Bloomberg Terminal Amber","Terminals, Trading & DevOps","bloomberg","Ultra","#000000","#0a0a0a","#141414","#e5e5e5","#888888","#ff9900","#00d26a","#2a2a2a",FONT_MONO,FONT_MONO,FONT_MONO,"0px","none","","Maximum information density in iconic amber-on-black terminal.","Real-time trading desks and live infrastructure war rooms."],
      ["Refinitiv Eikon Slate","Terminals, Trading & DevOps","bloomberg","Ultra","#0b0f14","#111822","#1a2332","#e2e8f0","#7f8ea3","#38bdf8","#10b981","#263244",FONT_IBM,FONT_IBM,FONT_IBM,"0px","none","","Cool dark-slate institutional terminal with crisp cyan highlights.","Quantitative research desks and multi-cluster telemetry."],
      ["Grafana Observability","Terminals, Trading & DevOps","bento","High","#111217","#181b1f","#22252b","#d8d9da","#8e8e8e","#ff9830","#73bf69","#2c3235",FONT_SANS,FONT_SANS,FONT_MONO,"4px","none","","Dark observability panels with warm orange/green metric traces.","SRE dashboards, Prometheus metrics, and cluster health."],
      ["Datadog APM Dark","Terminals, Trading & DevOps","bento","High","#12101a","#1a1726","#242033","#ede9fe","#9ca3af","#a855f7","#22c55e","#312b45",FONT_SANS,FONT_SANS,FONT_MONO,"6px","none","","Purple-accented APM telemetry with tight tabular precision.","Distributed tracing and latency bottleneck monitoring."],
      ["Linux htop/btop TUI","Terminals, Trading & DevOps","bloomberg","Ultra","#0c0c0c","#121212","#1c1c1c","#d4d4d4","#737373","#22c55e","#06b6d4","#333333",FONT_MONO,FONT_MONO,FONT_MONO,"0px","none","","Text-user-interface system monitor with crisp ANSI colors.","SSH terminal sessions and headless server diagnostics."],
      ["Green Phosphor VT100 CRT","Terminals, Trading & DevOps","bloomberg","Ultra","#020a04","#041408","#07220e","#33ff66","#1a8c38","#33ff66","#88ffaa","#145224",FONT_VT,FONT_MONO,FONT_MONO,"0px","none","fx-scanlines","Monochrome P31 green phosphor CRT with subtle scanlines.","Retro lab terminals and distraction-free diagnostic feeds."],
      ["Cybersec SOC Radar","Terminals, Trading & DevOps","mission-control","High","#060913","#0c1222","#131c33","#e2e8f0","#64748b","#ef4444","#38bdf8","#1e293b",FONT_MONO,FONT_MONO,FONT_MONO,"2px","none","","Threat-center red/cyan annunciators for rapid anomaly triage.","Security Operations Centers and incident response walls."],
      ["Kubernetes Telemetry","Terminals, Trading & DevOps","bento","High","#0d1117","#161b22","#21262d","#c9d1d9","#8b949e","#326ce5","#3fb950","#30363d",FONT_SANS,FONT_SANS,FONT_MONO,"6px","none","","Cloud-native GitHub-dark palette with K8s blue accents.","Cluster orchestration and microservice fleet health."],
      ["Prometheus Alert View","Terminals, Trading & DevOps","bloomberg","Ultra","#16161a","#1e1e24","#26262e","#f4f4f5","#94a3b8","#e6522c","#22c55e","#32323e",FONT_MONO,FONT_MONO,FONT_MONO,"0px","none","","Alert-first orange/slate console tuned for threshold breaches.","On-call paging dashboards and SLO burn-rate monitors."],
      ["Quant HFT Orderbook","Terminals, Trading & DevOps","bloomberg","Ultra","#07090d","#0d1117","#151b24","#e6edf3","#7d8590","#00e5ff","#ff3b69","#21262d",FONT_IBM,FONT_IBM,FONT_IBM,"0px","none","","Sub-millisecond tape density with cyan/crimson delta encoding.","High-frequency telemetry and low-latency network fabrics."],

      // CAT 6: Aerospace, Hardware & Industrial (051–060)
      ["NASA Apollo Mission Control","Aerospace, Hardware & Industrial","mission-control","High","#0a0f14","#111921","#192430","#e6f1ff","#7a90a8","#00e5a0","#ffaa00","#243447",FONT_IBM,FONT_IBM,FONT_IBM,"2px","none","","Flight-director telemetry HUD with annunciator tiles and arcs.","Mission-critical operations where status must be unmistakable."],
      ["SpaceX Dragon Crew HUD","Aerospace, Hardware & Industrial","mission-control","Med","#05070a","#0b0f17","#121826","#f8fafc","#64748b","#38bdf8","#22c55e","#1e293b",FONT_SANS,FONT_SANS,FONT_MONO,"4px","none","","Minimalist touchscreen spacecraft telemetry in crisp cyan/white.","Modern hardware control consoles and autonomous fleet HUDs."],
      ["Fighter Jet Green HUD","Aerospace, Hardware & Industrial","mission-control","High","#030b06","#06170c","#0a2414","#4ade80","#22c55e","#4ade80","#86efac","#14532d",FONT_MONO,FONT_MONO,FONT_MONO,"0px","none","fx-grid-bg","Collimated avionics symbology in high-contrast HUD green.","Heads-up displays and real-time optical alignment rigs."],
      ["Braun Dieter Rams Instrument","Aerospace, Hardware & Industrial","hardware-scada","Med","#e6e4df","#f2f0eb","#e0ddd6","#1a1a1a","#66635c","#e65300","#2e7d32","#c7c3ba",FONT_SANS,FONT_SANS,FONT_IBM,"6px","none","","'Less, but better': warm matte aluminum, orange accent, zero fluff.","Physical-inspired lab instruments and precision audio/test UIs."],
      ["Teenage Engineering OP-1","Aerospace, Hardware & Industrial","hardware-scada","Med","#d9d9d9","#ececec","#1a1a1a","#111111","#666666","#ff4f00","#00a3ff","#bdbdbd",FONT_GROT,FONT_MONO,FONT_MONO,"8px","none","","Playful industrial minimalism with primary-color tactile encoders.","Creative hardware interfaces and modern lab bench controllers."],
      ["Architectural Cyan Blueprint","Aerospace, Hardware & Industrial","blueprint","High","#0b3d6b","#0e497e","#083259","#ffffff","#93c5fd","#38bdf8","#fde047","rgba(255,255,255,0.4)",FONT_IBM,FONT_IBM,FONT_IBM,"0px","none","fx-grid-bg","Classic cyanotype engineering sheet with formal title block.","Hardware architecture reviews and facility schematics."],
      ["Vellum Engineering Schematic","Aerospace, Hardware & Industrial","blueprint","High","#f7f5ee","#fbfaf5","#efece2","#1e293b","#64748b","#0369a1","#b91c1c","#94a3b8",FONT_IBM,FONT_IBM,FONT_IBM,"0px","none","fx-grid-bg","Drafting vellum paper with crisp ink linework and tolerances.","Printable engineering sign-off sheets and CAD exports."],
      ["Factory SCADA PLC Panel","Aerospace, Hardware & Industrial","hardware-scada","High","#2b3036","#353b42","#212529","#f1f5f9","#9aa5b1","#38bdf8","#22c55e","#495057",FONT_IBM,FONT_SANS,FONT_IBM,"3px","none","","Rugged industrial slate bezel with recessed LED telemetry bays.","Cryo-plant floor monitoring and industrial automation."],
      ["Tektronix Oscilloscope CRT","Aerospace, Hardware & Industrial","mission-control","High","#081414","#0c1f1f","#112b2b","#7df9ff","#4aa3a8","#facc15","#7df9ff","#1d4d4d",FONT_MONO,FONT_MONO,FONT_MONO,"2px","none","fx-grid-bg","Graticule-lined oscilloscope display with yellow/cyan traces.","Signal integrity testing and photonic waveform benches."],
      ["Nuclear Annunciator Wall","Aerospace, Hardware & Industrial","mission-control","High","#141414","#1f1f1f","#292929","#f5f5f5","#a3a3a3","#f59e0b","#22c55e","#404040",FONT_IBM,FONT_IBM,FONT_IBM,"0px","none","","High-contrast backlit alarm tiles designed for zero ambiguity.","Safety-critical facilities and thermal runaway monitoring."],

      // CAT 7: Modernist, Swiss & Art Movements (061–070)
      ["Swiss International Grid","Modernist, Swiss & Art Movements","swiss","Med","#f5f5f3","#f5f5f3","#e8e8e4","#111111","#555555","#e60000","#111111","#111111",FONT_SANS,FONT_SANS,FONT_IBM,"0px","none","","Mathematical grid, massive Helvetica-style numerals, signal red.","Design-led corporate reports and architectural exhibitions."],
      ["Bauhaus Dessau Primary","Modernist, Swiss & Art Movements","swiss","Med","#f4efe6","#f4efe6","#e8e0d2","#111111","#4a4a4a","#d62828","#003049","#111111",FONT_GROT,FONT_SANS,FONT_IBM,"0px","none","","Form follows function with primary red, blue, and heavy geometry.","Design system showcases and modernist research summaries."],
      ["De Stijl Mondrian","Modernist, Swiss & Art Movements","brutalist","Med","#ffffff","#ffffff","#f5f5f5","#000000","#333333","#d90429","#ffd60a","#000000",FONT_GROT,FONT_SANS,FONT_IBM,"0px","none","","Strict orthogonal black grid dividing primary color planes.","Bold visual posters and museum-style data displays."],
      ["Constructivist Rodchenko","Modernist, Swiss & Art Movements","swiss","Med","#f2e9dc","#f2e9dc","#e5d8c5","#1a1412","#5c4d44","#cc1100","#1a1412","#1a1412",FONT_GROT,FONT_SANS,FONT_MONO,"0px","none","","Bold poster-scale typography in stark crimson, black, and cream.","High-impact campaign summaries and manifesto-style decks."],
      ["Mid-Century Modern 1960","Modernist, Swiss & Art Movements","bento","Med","#f4f1ea","#fbf9f5","#eae5d9","#2c2a29","#6e6a64","#d95d39","#2a6f68","#d6cfc2",FONT_GROT,FONT_SANS,FONT_IBM,"8px","none","","Warm teak, burnt orange, and teal mid-century optimism.","Editorial dashboards and friendly product analytics."],
      ["Concrete Brutalist Web","Modernist, Swiss & Art Movements","brutalist","High","#d4d4d4","#e5e5e5","#c4c4c4","#000000","#333333","#000000","#ff3300","#000000",FONT_MONO,FONT_MONO,FONT_MONO,"0px","none","","Raw unpainted concrete gray with heavy unadorned black frames.","Developer tools that reject corporate polish for raw truth."],
      ["Neo-Brutalist Acid Pop","Modernist, Swiss & Art Movements","brutalist","Med","#fffbeb","#ffffff","#fef3c7","#000000","#3f3f46","#a3e635","#f472b6","#000000",FONT_GROT,FONT_SANS,FONT_MONO,"0px","none","","Playful high-contrast neo-brutalism with acid lime and hard shadows.","Gen-Z consumer products, creative studios, and hackathons."],
      ["Art Deco Gold & Obsidian","Modernist, Swiss & Art Movements","broadsheet","Med","#0c0e12","#13161d","#1b202b","#f3e5ab","#9ca3af","#d4af37","#e5c158","#4a3f22",FONT_PLAY,FONT_SANS,FONT_IBM,"0px","none","","Luxurious obsidian and metallic gold geometric symmetry.","Private wealth briefings and luxury brand analytics."],
      ["Japanese Wabi-Sabi Zen","Modernist, Swiss & Art Movements","tufte","Low","#f5f2eb","#f5f2eb","#ebe6dc","#2b2824","#78716c","#7c4d3a","#4a5d4e","#d6cfc2",FONT_SERIF,FONT_SERIF,FONT_IBM,"0px","none","fx-paper-grain","Quiet asymmetry, earth tones, and serene negative space.","Mindful executive summaries and calm research reading."],
      ["Scandinavian Nordic Paper","Modernist, Swiss & Art Movements","bento","Low","#f7f8f9","#ffffff","#eff1f3","#1e242b","#6c757d","#3b6e8c","#5c8a72","#e2e6ea",FONT_SANS,FONT_SANS,FONT_IBM,"10px","0 2px 10px rgba(0,0,0,0.03)","","Airy, calm Nordic minimalism with muted fjord-blue accents.","Internal company wikis and low-stress team dashboards."],

      // CAT 8: Retro Computing & OS Nostalgia (071–080)
      ["Macintosh System 7","Retro Computing & OS Nostalgia","retro-os","Med","#cccccc","#ffffff","#eeeeee","#000000","#444444","#000000","#333333","#000000",FONT_SANS,FONT_SANS,FONT_MONO,"0px","none","","Crisp 1-bit monochrome desktop window chrome from 1991.","Nostalgic demos and ultra-clean distraction-free tools."],
      ["Windows 95 Classic","Retro Computing & OS Nostalgia","retro-os","Med","#008080","#c0c0c0","#ffffff","#000000","#404040","#000080","#008000","#808080",FONT_SANS,FONT_SANS,FONT_MONO,"0px","none","","Iconic teal desktop, battleship-gray 3D bevels, navy titlebar.","Retro-themed apps and classic enterprise nostalgia."],
      ["SGI IRIX Motif","Retro Computing & OS Nostalgia","retro-os","High","#4c5c68","#b8c4cc","#d6dfe6","#111827","#475569","#4b3f72","#1f7a8c","#52606d",FONT_SANS,FONT_IBM,FONT_IBM,"0px","none","","90s Silicon Graphics workstation aesthetic in indigo & cool gray.","3D graphics labs and scientific workstation nostalgia."],
      ["NeXTSTEP Monochrome","Retro Computing & OS Nostalgia","retro-os","High","#555555","#cccccc","#e5e5e5","#000000","#333333","#000000","#444444","#333333",FONT_SANS,FONT_SANS,FONT_IBM,"0px","none","","Disciplined 4-shade grayscale workstation precision.","Academic UNIX workstations and minimalist dev tools."],
      ["Amiga Workbench 1.3","Retro Computing & OS Nostalgia","retro-os","Med","#0055aa","#0055aa","#003d7a","#ffffff","#aaccff","#ff8800","#ffffff","#ffffff",FONT_MONO,FONT_MONO,FONT_MONO,"0px","none","","Unmistakable royal blue, bright orange, and white pixel chrome.","Demoscene tributes and playful retro engineering."],
      ["IBM AS/400 Green Screen","Retro Computing & OS Nostalgia","bloomberg","Ultra","#000000","#000000","#0a140a","#00ff41","#008f11","#00ff41","#00ffff","#005511",FONT_MONO,FONT_MONO,FONT_MONO,"0px","none","fx-scanlines","Mainframe 5250 terminal precision with zero wasted pixels.","Legacy ERP emulators and ultra-fast keyboard-only ops."],
      ["Palm Pilot LCD","Retro Computing & OS Nostalgia","retro-os","Med","#9ea78c","#b4bd9f","#a8b194","#1f2419","#474f3d","#1f2419","#323a29","#5b634e",FONT_MONO,FONT_MONO,FONT_MONO,"2px","none","","Reflective olive-green monochrome PDA LCD screen.","Ultra-compact mobile-first status widgets."],
      ["Game Boy Dot Matrix","Retro Computing & OS Nostalgia","retro-os","Med","#8bac0f","#9bbc0f","#8bac0f","#0f380f","#306230","#0f380f","#306230","#0f380f",FONT_VT,FONT_MONO,FONT_MONO,"0px","none","","4-color pea-soup dot-matrix handheld display.","Gamified team leaderboards and fun sprint trackers."],
      ["BBC Ceefax Teletext","Retro Computing & OS Nostalgia","bloomberg","High","#000000","#000000","#111111","#ffffff","#00ffff","#ffff00","#00ff00","#333333",FONT_VT,FONT_MONO,FONT_MONO,"0px","none","","8-color broadcast teletext block typography from the 1980s.","Wall-mounted status TVs and broadcast news tickers."],
      ["1996 Raw HTML Table","Retro Computing & OS Nostalgia","retro-os","High","#ffffff","#ffffff","#f0f0f0","#000000","#555555","#0000ee","#800080","#808080",FONT_SERIF,FONT_SERIF,FONT_MONO,"0px","none","","Unstyled Times New Roman, default blue links, beveled borders.","Ultra-fast zero-overhead static benchmark dumps."],

      // CAT 9: Scientific Labs & Cartography (081–090)
      ["CERN LHC Control","Scientific Labs & Cartography","mission-control","Ultra","#0b1018","#121a26","#1a2536","#e2e8f0","#8496ab","#38bdf8","#f59e0b","#26354a",FONT_IBM,FONT_IBM,FONT_IBM,"2px","none","","Particle-physics control room telemetry with beam-lock indicators.","Accelerator labs, cryogenic rigs, and physics experiments."],
      ["Clinical Vital Signs Monitor","Scientific Labs & Cartography","mission-control","High","#05080a","#0b1116","#111a22","#ffffff","#7f8c8d","#00ff88","#00d8ff","#1e2c38",FONT_SANS,FONT_MONO,FONT_MONO,"2px","none","","Color-coded vital waveforms (green/cyan/amber) for instant glance.","Real-time health telemetry where anomalies must pop immediately."],
      ["Bioinformatics Genome Track","Scientific Labs & Cartography","stephen-few","Ultra","#ffffff","#ffffff","#f8fafc","#0f172a","#64748b","#7c3aed","#059669","#e2e8f0",FONT_SANS,FONT_IBM,FONT_IBM,"2px","none","","Horizontal track alignment comparing quantitative bands.","Genomics, sequence alignment, and multi-channel lab logs."],
      ["NOAA Weather Radar","Scientific Labs & Cartography","mission-control","High","#07131e","#0d2033","#132d47","#e0f2fe","#7dd3fc","#22c55e","#facc15","#1e4060",FONT_SANS,FONT_IBM,FONT_IBM,"3px","none","fx-grid-bg","Meteorological radar palette with storm-watch color thresholds.","Environmental sensor networks and geospatial telemetry."],
      ["Topographic Contour Atlas","Scientific Labs & Cartography","blueprint","Med","#f4efe6","#f8f4ec","#ebe4d6","#2c3531","#5c6b64","#2d6a4f","#b5651d","#c2b8a3",FONT_SERIF,FONT_IBM,FONT_IBM,"0px","none","fx-paper-grain","USGS cartographic earth tones, contour precision, neatlines.","Geospatial research, field surveys, and climate reports."],
      ["Seismograph Drum Plotter","Scientific Labs & Cartography","tufte","High","#faf8f2","#faf8f2","#f0ece1","#1c1917","#78716c","#b91c1c","#1c1917","#d6d3d1",FONT_IBM,FONT_IBM,FONT_IBM,"0px","none","fx-grid-bg","Continuous paper-drum trace with red ink anomaly spikes.","Continuous time-series monitoring and vibration analysis."],
      ["Electron Microscope Log","Scientific Labs & Cartography","hardware-scada","High","#141416","#1c1c20","#0e0e10","#e4e4e7","#888894","#ffffff","#a1a1aa","#2e2e36",FONT_IBM,FONT_IBM,FONT_IBM,"2px","none","","Monochrome micrograph darkroom UI with micron scale bars.","Materials science, photonics microscopy, and wafer inspection."],
      ["Lab Graph Paper Notebook","Scientific Labs & Cartography","blueprint","Med","#fbfcf8","#ffffff","#f2f5ec","#1e293b","#64748b","#1d4ed8","#dc2626","#cbd5e1",FONT_IBM,FONT_IBM,FONT_IBM,"0px","none","fx-grid-bg","Engineering computation pad with subtle grid and blue-pen ink.","Lab notebooks, experimental logs, and R&D bench notes."],
      ["USPTO Patent Filing Spec","Scientific Labs & Cartography","journal","High","#ffffff","#ffffff","#ffffff","#000000","#333333","#000000","#000000","#000000",FONT_SERIF,FONT_SERIF,FONT_IBM,"0px","none","","Strict black-and-white formal patent specification & figures.","IP filings, formal technical disclosures, and legal specs."],
      ["Darkroom Contact Sheet","Scientific Labs & Cartography","bento","Med","#121212","#1c1c1c","#242424","#f5f5f5","#9ca3af","#ef4444","#f59e0b","#333333",FONT_IBM,FONT_IBM,FONT_IBM,"0px","none","","Photographic darkroom contact sheet with safelight red accents.","Visual experiment comparisons and optical imaging runs."],

      // CAT 10: Modern Product & Hybrids (091–100)
      ["Notion Research Wiki","Modern Product & Hybrids","tufte","Med","#ffffff","#ffffff","#f7f6f3","#37352f","#787774","#2383e2","#d9730d","#e9e9e7",FONT_SANS,FONT_SANS,FONT_IBM,"4px","none","","Friendly collaborative document flow mixing narrative and tables.","Team research wikis and living engineering RFCs."],
      ["Stripe Docs Precision","Modern Product & Hybrids","bento","Med","#f6f9fc","#ffffff","#eef2f6","#0a2540","#425466","#635bff","#00d4ff","#e3e8ee",FONT_SANS,FONT_SANS,FONT_MONO,"10px","0 4px 16px rgba(10,37,64,0.06)","","Crisp slate typography, signature blurple accents, immaculate spacing.","API dashboards, billing telemetry, and developer portals."],
      ["Vercel Geist Monochrome","Modern Product & Hybrids","bento","Med","#000000","#0a0a0a","#111111","#ffffff","#888888","#ffffff","#0070f3","#222222",FONT_SANS,FONT_SANS,FONT_MONO,"8px","none","","Pure black & white developer minimalism with razor-sharp hairlines.","Edge deployment metrics and modern cloud infrastructure."],
      ["Figma Design Spec","Modern Product & Hybrids","blueprint","Med","#f5f5f5","#ffffff","#ebebeb","#1e1e1e","#666666","#0d99ff","#9747ff","#d9d9d9",FONT_SANS,FONT_SANS,FONT_MONO,"4px","none","fx-grid-bg","Canvas-style measurement guides with crisp blue/purple annotations.","Design-engineering handoffs and component telemetry."],
      ["E-Ink Kindle Reader","Modern Product & Hybrids","tufte","Low","#ecece6","#ecece6","#e2e2da","#1a1a1a","#525252","#1a1a1a","#404040","#c8c8be",FONT_BASK,FONT_SERIF,FONT_IBM,"0px","none","","Zero-glare matte e-paper contrast optimized for long reading.","Offline executive briefings and tablet-friendly reports."],
      ["Chalkboard Physics Lecture","Modern Product & Hybrids","tufte","Med","#1e2d24","#1e2d24","#17231c","#f0f4f1","#a8bdb0","#fde047","#93c5fd","rgba(255,255,255,0.22)",FONT_SERIF,FONT_SERIF,FONT_IBM,"0px","none","","Slate-green classroom chalkboard with chalk-white and yellow notes.","University lectures, seminar presentations, and teaching."],
      ["Zettelkasten Index Cards","Modern Product & Hybrids","bento","Med","#f4efe6","#fffdf9","#efe9dc","#2b2620","#786f64","#b45309","#0f766e","#d6ccb8",FONT_IBM,FONT_SANS,FONT_IBM,"3px","2px 2px 0 rgba(0,0,0,0.08)","","Atomic lined index cards linked by ID for modular synthesis.","Personal knowledge bases and literature-review dashboards."],
      ["Risograph 2-Color Print","Modern Product & Hybrids","swiss","Med","#fdf8f0","#fdf8f0","#f5ebd9","#1d3557","#457b9d","#e63946","#1d3557","#1d3557",FONT_GROT,FONT_SANS,FONT_IBM,"0px","none","fx-paper-grain","Overprinted fluorescent coral & soy-blue indie risograph charm.","Creative tech zines, conference handouts, and studio reports."],
      ["High-Contrast WCAG AAA","Modern Product & Hybrids","stephen-few","Med","#ffffff","#ffffff","#f0f0f0","#000000","#000000","#0000aa","#006600","#000000",FONT_SANS,FONT_SANS,FONT_IBM,"2px","none","","Maximum 21:1 text contrast, thick borders, zero ambiguity.","Public-sector dashboards and accessibility-first standards."],
      ["Ultra-Minimal Single-KPI Zen","Modern Product & Hybrids","swiss","Low","#ffffff","#ffffff","#fafafa","#111111","#737373","#111111","#525252","#e5e5e5",FONT_SANS,FONT_SANS,FONT_IBM,"0px","none","","Strips away everything except the single North Star metric.","Ambient lobby screens and hyper-focused team OKR boards."]
    ];

    const PRESETS = RAW_PRESETS.map((r, idx) => {
      const arch = ARCH_META[r[2]];
      return {
        id: idx + 1,
        code: String(idx + 1).padStart(3, '0'),
        name: r[0],
        category: r[1],
        archetype: r[2],
        density: r[3],
        theme: {
          bg: r[4], surface: r[5], surface2: r[6], text: r[7], muted: r[8],
          accent: r[9], accent2: r[10], border: r[11],
          fontHead: r[12], fontBody: r[13], fontMono: r[14],
          radius: r[15], shadow: r[16], extra: r[17]
        },
        philosophy: {
          core: r[18],
          layoutRule: `${arch.label} — ${arch.rule}`,
          chartRule: arch.chart,
          when: r[19]
        }
      };
    });

    function toHexColor(cssColor) {
      if (!cssColor) return '#000000';
      const s = String(cssColor).trim();
      const hexMatch = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
      if (hexMatch) {
        let h = hexMatch[1].toLowerCase();
        if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
        return '#' + h;
      }
      const rgbMatch = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(s);
      if (rgbMatch) {
        const toByte = n => Math.max(0, Math.min(255, Math.round(Number(n)))).toString(16).padStart(2, '0');
        return '#' + toByte(rgbMatch[1]) + toByte(rgbMatch[2]) + toByte(rgbMatch[3]);
      }
      const hslMatch = /^hsla?\(\s*([-\d.]+)(?:deg)?\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%/i.exec(s);
      if (hslMatch) {
        const h = (((Number(hslMatch[1]) % 360) + 360) % 360) / 360;
        const sat = Math.max(0, Math.min(1, Number(hslMatch[2]) / 100));
        const lit = Math.max(0, Math.min(1, Number(hslMatch[3]) / 100));
        const hue2rgb = (p, q, t) => {
          if (t < 0) t += 1;
          if (t > 1) t -= 1;
          if (t < 1 / 6) return p + (q - p) * 6 * t;
          if (t < 1 / 2) return q;
          if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
          return p;
        };
        let r, g, b;
        if (sat === 0) {
          r = g = b = lit;
        } else {
          const q = lit < 0.5 ? lit * (1 + sat) : lit + sat - lit * sat;
          const p = 2 * lit - q;
          r = hue2rgb(p, q, h + 1 / 3);
          g = hue2rgb(p, q, h);
          b = hue2rgb(p, q, h - 1 / 3);
        }
        const toByte = v => Math.max(0, Math.min(255, Math.round(v * 255))).toString(16).padStart(2, '0');
        return '#' + toByte(r) + toByte(g) + toByte(b);
      }
      return '#000000';
    }

    const COLOR_TOKENS = [
      { key: 'bg', short: 'BG', label: 'Background', cssVar: '--d-bg' },
      { key: 'surface', short: 'Srf', label: 'Surface', cssVar: '--d-surface' },
      { key: 'surface2', short: 'Srf2', label: 'Surface 2', cssVar: '--d-surface2' },
      { key: 'text', short: 'Txt', label: 'Text', cssVar: '--d-text' },
      { key: 'muted', short: 'Mut', label: 'Muted', cssVar: '--d-muted' },
      { key: 'accent', short: 'Acc', label: 'Accent', cssVar: '--d-accent' },
      { key: 'accent2', short: 'Acc2', label: 'Accent 2', cssVar: '--d-accent2' },
      { key: 'border', short: 'Bdr', label: 'Border', cssVar: '--d-border' }
    ];

    const COLOR_STYLES = [
      { id: 'architectural-cyan-blueprint', label: 'Architectural Cyan Blueprint (Dark)', colors: { bg: '#0b3d6b', surface: '#0e497e', surface2: '#083259', text: '#ffffff', muted: '#b8d8f8', accent: '#38bdf8', accent2: '#fde047', border: '#7395b4' } },
      { id: 'minimalism', label: 'Minimalism (Dark)', colors: { bg: '#0a0a0a', surface: '#151515', surface2: '#1e1e1e', text: '#f5f5f5', muted: '#9e9e9e', accent: '#c251ec', accent2: '#7a31c4', border: '#3a3a3a' } },
      { id: 'crisp-paper', label: 'Crisp Paper (Light)', colors: { bg: '#f8fafc', surface: '#ffffff', surface2: '#f1f5f9', text: '#0f172a', muted: '#64748b', accent: '#2563eb', accent2: '#0ea5e9', border: '#cbd5e1' } },
      { id: 'warm-editorial', label: 'Warm Editorial (Light)', colors: { bg: '#faf6f0', surface: '#fffdf9', surface2: '#f2ebe0', text: '#1f1b18', muted: '#6e645b', accent: '#b45309', accent2: '#0f766e', border: '#ddd3c5' } }
    ];

    const ORIGINAL_COLORS = PRESETS.map(p => Object.fromEntries(COLOR_TOKENS.map(tok => [tok.key, p.theme[tok.key]])));

    function isPresetCustomized(idx) {
      const orig = ORIGINAL_COLORS[idx], t = PRESETS[idx].theme;
      return COLOR_TOKENS.some(tok => t[tok.key] !== orig[tok.key]);
    }

    function resetPresetColors(idx) {
      const orig = ORIGINAL_COLORS[idx], t = PRESETS[idx].theme;
      COLOR_TOKENS.forEach(tok => { t[tok.key] = orig[tok.key]; });
    }

    function resetAllPresetColors() {
      PRESETS.forEach((_, idx) => resetPresetColors(idx));
    }

    /* ========================================================================
       5. CONTROLLER, PICKER, GALLERY & KEYBOARD NAVIGATION
       ======================================================================== */
    let currentIndex = 0;
    let hasRenderedInitial = false;
    const viewHistory = [];
    const MAX_VIEW_HISTORY = 100;
    let activeGalleryCat = "All";
    let galleryPage = 0;
    const GALLERY_PAGE_SIZE = 9;
    let autoFit = true;

    const ARCH_DESIGN_WIDTH = {
      'tufte': 1180,
      'fortune500': 1320,
      'ai-slop': 1360,
      'bloomberg': 1320,
      'stephen-few': 1280,
      'swiss': 1360,
      'journal': 1040,
      'mission-control': 1440,
      'broadsheet': 1200,
      'bento': 1340,
      'brutalist': 1320,
      'hardware-scada': 1280,
      'retro-os': 1240,
      'blueprint': 1380
    };

    const stage = document.getElementById('dashboard-stage');
    const scaleFrame = document.getElementById('dashboard-scale-frame');
    const contentEl = document.getElementById('dashboard-content');
    const selectEl = document.getElementById('style-select');
    const fitBtn = document.getElementById('btn-fit');
    const undoBtn = document.getElementById('btn-undo');
    const mobileUndoBtn = document.getElementById('btn-mobile-undo');
    const mobileExportBtn = document.getElementById('btn-mobile-export');
    const mobilePaletteBtn = document.getElementById('btn-mobile-palette');
    const mobileMediaQuery = window.matchMedia('(max-width: 640px)');
    function isMobileViewport() {
      return mobileMediaQuery.matches;
    }
    const galleryModal = document.getElementById('gallery-modal');
    const galleryGrid = document.getElementById('gallery-grid');
    const galleryCats = document.getElementById('gallery-cats');
    const gallerySearch = document.getElementById('gallery-search');
    const galleryPagerInfo = document.getElementById('gallery-pager-info');
    const galleryPrevBtn = document.getElementById('btn-gallery-prev');
    const galleryNextBtn = document.getElementById('btn-gallery-next');
    const explorerChrome = document.getElementById('explorer-chrome');
    const floatingConsole = document.getElementById('floating-console');
    const consoleHandle = document.getElementById('console-handle');
    const restoreBtn = document.getElementById('restore-chrome-btn');
    const chromePaletteEl = document.getElementById('chrome-palette');
    const paletteModal = document.getElementById('palette-modal');
    const paletteListEl = document.getElementById('palette-list');
    const paletteResetBtn = document.getElementById('btn-palette-reset');
    const paletteConfirmBtn = document.getElementById('btn-palette-confirm');
    const paletteCancelBtn = document.getElementById('btn-palette-cancel');
    const galleryColorStyleEl = document.getElementById('gallery-color-style');
    const galleryColorSwatchesEl = document.getElementById('gallery-color-swatches');

    const paletteDraftControls = {};
    let draftColors = {};
    let chromePaletteBtn = null;
    let colorRenderRaf = null;

    function initChromePalette() {
      chromePaletteEl.innerHTML = '';
      chromePaletteBtn = document.createElement('button');
      chromePaletteBtn.type = 'button';
      chromePaletteBtn.id = 'btn-open-palette';
      chromePaletteBtn.className = 'chrome-btn chrome-palette-btn';
      chromePaletteBtn.title = 'Customize Dashboard Colors';
      chromePaletteBtn.setAttribute('aria-label', 'Customize Dashboard Colors');
      chromePaletteBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"></circle><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"></circle><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"></circle><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"></circle><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"></path></svg>';
      chromePaletteBtn.addEventListener('click', openPaletteModal);
      chromePaletteEl.appendChild(chromePaletteBtn);

      paletteListEl.innerHTML = '';
      COLOR_TOKENS.forEach(tok => {
        const li = document.createElement('li');
        const label = document.createElement('label');
        label.className = 'palette-row';
        label.title = `Click to customize ${tok.label} color`;

        const name = document.createElement('span');
        name.className = 'palette-row-name';
        name.textContent = tok.label;

        const control = document.createElement('span');
        control.className = 'palette-row-control';

        const hexEl = document.createElement('span');
        hexEl.className = 'palette-row-hex';

        const dot = document.createElement('span');
        dot.className = 'palette-row-dot';

        const input = document.createElement('input');
        input.type = 'color';
        input.className = 'color-chip-input';
        input.setAttribute('aria-label', `${tok.label} color`);
        input.addEventListener('input', e => {
          draftColors[tok.key] = e.target.value;
          syncPaletteDraft();
        });

        control.append(hexEl, dot);
        label.append(name, control, input);
        li.appendChild(label);
        paletteListEl.appendChild(li);
        paletteDraftControls[tok.key] = { label, dot, hexEl, input, tok };
      });

      paletteResetBtn.addEventListener('click', () => {
        const orig = ORIGINAL_COLORS[currentIndex];
        COLOR_TOKENS.forEach(tok => { draftColors[tok.key] = orig[tok.key]; });
        syncPaletteDraft();
      });

      paletteConfirmBtn.addEventListener('click', confirmPaletteModal);
      paletteCancelBtn.addEventListener('click', closePaletteModal);
      paletteModal.addEventListener('click', e => {
        if (e.target === paletteModal) closePaletteModal();
      });
    }

    function openPaletteModal() {
      const t = PRESETS[currentIndex].theme;
      draftColors = {};
      COLOR_TOKENS.forEach(tok => { draftColors[tok.key] = t[tok.key]; });
      syncPaletteDraft();
      paletteModal.classList.add('open');
    }

    function closePaletteModal() {
      paletteModal.classList.remove('open');
    }

    function confirmPaletteModal() {
      const p = PRESETS[currentIndex], t = p.theme;
      COLOR_TOKENS.forEach(tok => {
        if (draftColors[tok.key] !== undefined) {
          t[tok.key] = draftColors[tok.key];
          stage.style.setProperty(tok.cssVar, t[tok.key]);
          if (tok.key === 'border') stage.style.setProperty('--d-grid-line', t[tok.key]);
        }
      });
      closePaletteModal();
      syncChromePalette();

      if (colorRenderRaf) cancelAnimationFrame(colorRenderRaf);
      colorRenderRaf = requestAnimationFrame(() => {
        colorRenderRaf = null;
        const activeP = PRESETS[currentIndex];
        const renderer = Layouts[activeP.archetype] || Layouts.bento;
        contentEl.innerHTML = renderer(activeP);
        contentEl.querySelectorAll('table').forEach(tbl => {
          if (!tbl.parentElement || !tbl.parentElement.classList.contains('table-scroll')) {
            const wrap = document.createElement('div');
            wrap.className = 'table-scroll';
            tbl.parentNode.insertBefore(wrap, tbl);
            wrap.appendChild(tbl);
          }
        });
        scheduleFit();
      });
      showExportToast(`Updated colors for ${p.name}`);
    }

    function syncPaletteDraft() {
      const orig = ORIGINAL_COLORS[currentIndex];
      let hasDiff = false;
      COLOR_TOKENS.forEach(tok => {
        const ctrl = paletteDraftControls[tok.key];
        if (!ctrl) return;
        const val = draftColors[tok.key];
        const hex = toHexColor(val);
        if (val !== orig[tok.key]) hasDiff = true;
        ctrl.dot.style.background = val;
        ctrl.hexEl.textContent = hex;
        if (ctrl.input.value !== hex) ctrl.input.value = hex;
        ctrl.label.title = `${tok.label}: ${val} (click to edit)`;
      });
      if (paletteResetBtn) paletteResetBtn.disabled = !hasDiff;
    }

    function syncChromePalette() {
      const customized = isPresetCustomized(currentIndex);
      const titleText = customized
        ? 'Customize Dashboard Colors (modified)'
        : 'Customize Dashboard Colors';
      if (chromePaletteBtn) {
        chromePaletteBtn.classList.toggle('active', customized);
        chromePaletteBtn.title = titleText;
      }
      if (mobilePaletteBtn) {
        mobilePaletteBtn.classList.toggle('active', customized);
        mobilePaletteBtn.title = titleText;
      }
    }

    let fitRaf = null;
    function scheduleFit() {
      if (fitRaf) cancelAnimationFrame(fitRaf);
      fitRaf = requestAnimationFrame(() => {
        fitRaf = null;
        fitDashboard();
      });
    }

    function fitDashboard() {
      const chromeH = explorerChrome.classList.contains('hidden-bar') ? 0 : Math.ceil(explorerChrome.getBoundingClientRect().height);

      if (!autoFit || isMobileViewport()) {
        document.body.classList.remove('auto-fit-active');
        stage.classList.remove('auto-fit');
        stage.style.minHeight = `${Math.max(200, window.innerHeight - chromeH)}px`;
        scaleFrame.style.height = '';
        contentEl.style.position = '';
        contentEl.style.left = '';
        contentEl.style.top = '';
        contentEl.style.width = '100%';
        contentEl.style.transform = '';
        if (!isMobileViewport()) {
          fitBtn.classList.remove('active');
          fitBtn.innerHTML = '⛶ 100% <span class="chrome-kbd">F</span>';
        }
        return;
      }

      document.body.classList.add('auto-fit-active');
      stage.classList.add('auto-fit');
      stage.style.minHeight = '';
      scaleFrame.style.height = '';
      fitBtn.classList.add('active');

      const stageRect = stage.getBoundingClientRect();
      const availW = Math.max(240, stageRect.width > 0 ? Math.floor(stageRect.width) : document.documentElement.clientWidth);
      const availH = Math.max(200, stageRect.height > 0 ? Math.floor(stageRect.height) : (window.innerHeight - chromeH));

      const p = PRESETS[currentIndex];
      const designW = ARCH_DESIGN_WIDTH[p.archetype] || 1320;
      const maxAdaptiveW = Math.max(availW, Math.round(designW * 1.45));

      contentEl.style.position = 'absolute';
      contentEl.style.top = '0';
      contentEl.style.left = '50%';
      contentEl.style.transform = 'translateX(-50%) scale(1)';

      // Pass 1: measure at full viewport width (or archetype minimum width)
      let targetW = Math.max(designW, availW);
      contentEl.style.width = `${targetW}px`;
      let naturalW = Math.max(targetW, contentEl.scrollWidth);
      let naturalH = Math.max(1, contentEl.scrollHeight);

      // Pass 2: if height-constrained, widen the canvas toward the viewport aspect ratio
      // so the dashboard fills the screen cleanly without shrinking into a narrow column
      if (naturalH > availH) {
        const provisionalScaleH = availH / naturalH;
        const idealW = Math.min(maxAdaptiveW, Math.max(targetW, Math.floor(availW / provisionalScaleH)));
        if (idealW > targetW + 24) {
          targetW = idealW;
          contentEl.style.width = `${targetW}px`;
          naturalW = Math.max(targetW, contentEl.scrollWidth);
          naturalH = Math.max(1, contentEl.scrollHeight);
        }
      }

      const scaleW = availW / naturalW;
      const scaleH = availH / naturalH;
      const scale = Math.min(scaleW, scaleH, 1.15);

      const renderedH = naturalH * scale;
      const offsetY = Math.max(0, Math.floor((availH - renderedH) / 2));

      contentEl.style.top = `${offsetY}px`;
      contentEl.style.transform = `translateX(-50%) scale(${scale.toFixed(4)})`;
      scaleFrame.style.height = `${availH}px`;

      const pct = Math.round(scale * 100);
      fitBtn.innerHTML = `⛶ ${escapeHtml(pct)}% <span class="chrome-kbd">F</span>`;
    }

    // Populate grouped <select>
    function initDropdown() {
      const categories = [...new Set(PRESETS.map(p => p.category))];
      categories.forEach(cat => {
        const grp = document.createElement('optgroup');
        grp.label = cat;
        PRESETS.filter(p => p.category === cat).forEach(p => {
          const opt = document.createElement('option');
          opt.value = p.id - 1;
          opt.textContent = `${p.code} — ${p.name}`;
          grp.appendChild(opt);
        });
        selectEl.appendChild(grp);
      });
    }

    function updateUndoButton() {
      const isEmpty = viewHistory.length === 0;
      const title = isEmpty
        ? 'Undo to Previous Viewed Style (Z)'
        : `Undo to ${PRESETS[viewHistory[viewHistory.length - 1]].code} — ${PRESETS[viewHistory[viewHistory.length - 1]].name} (Z)`;
      if (undoBtn) {
        undoBtn.disabled = isEmpty;
        undoBtn.title = title;
      }
      if (mobileUndoBtn) {
        mobileUndoBtn.disabled = isEmpty;
        mobileUndoBtn.title = title;
      }
    }

    function undoLastView() {
      if (viewHistory.length === 0) return;
      const prevIndex = viewHistory.pop();
      renderPreset(prevIndex, false);
    }

    // Apply active preset to DOM stage
    function renderPreset(index, recordHistory = true) {
      const nextIndex = (index + PRESETS.length) % PRESETS.length;
      if (hasRenderedInitial && recordHistory && nextIndex !== currentIndex) {
        viewHistory.push(currentIndex);
        if (viewHistory.length > MAX_VIEW_HISTORY) {
          viewHistory.shift();
        }
      }
      hasRenderedInitial = true;
      currentIndex = nextIndex;
      const p = PRESETS[currentIndex];
      const t = p.theme;

      // Update CSS variables on #dashboard-stage
      stage.className = [t.extra || '', autoFit ? 'auto-fit' : ''].filter(Boolean).join(' ');
      stage.style.setProperty('--d-bg', t.bg);
      stage.style.setProperty('--d-surface', t.surface);
      stage.style.setProperty('--d-surface2', t.surface2);
      stage.style.setProperty('--d-text', t.text);
      stage.style.setProperty('--d-muted', t.muted);
      stage.style.setProperty('--d-accent', t.accent);
      stage.style.setProperty('--d-accent2', t.accent2);
      stage.style.setProperty('--d-border', t.border);
      stage.style.setProperty('--d-font-head', t.fontHead);
      stage.style.setProperty('--d-font-body', t.fontBody);
      stage.style.setProperty('--d-font-mono', t.fontMono);
      stage.style.setProperty('--d-radius', t.radius);
      stage.style.setProperty('--d-shadow', t.shadow);
      stage.style.setProperty('--d-grid-line', t.border);

      // Render structural layout HTML
      const renderer = Layouts[p.archetype] || Layouts.bento;
      contentEl.innerHTML = renderer(p);

      // Ensure all tables can scroll cleanly when not in Auto-Fit mode
      contentEl.querySelectorAll('table').forEach(tbl => {
        if (!tbl.parentElement || !tbl.parentElement.classList.contains('table-scroll')) {
          const wrap = document.createElement('div');
          wrap.className = 'table-scroll';
          tbl.parentNode.insertBefore(wrap, tbl);
          wrap.appendChild(tbl);
        }
      });

      // Sync toolbar
      selectEl.value = currentIndex;
      document.getElementById('badge-arch').textContent = p.archetype.toUpperCase();
      document.getElementById('badge-density').textContent = p.density.toUpperCase();
      const styleCell = document.getElementById('cell-style');
      if (styleCell && ARCH_META[p.archetype]) {
        styleCell.title = `Layout Archetype: ${ARCH_META[p.archetype].label}`;
      }
      const exportBtn = document.getElementById('btn-export-skill');
      if (exportBtn) {
        exportBtn.title = `Download ${getSkillFilename(p)} (E)`;
      }
      if (mobileExportBtn) {
        mobileExportBtn.title = `Download ${getSkillFilename(p)}`;
      }
      syncChromePalette();
      updateUndoButton();

      scheduleFit();
    }

    /* ========================================================================
       6. UI SKILL TEMPLATE ENGINE & MARKDOWN EXPORTER
       ======================================================================== */
    const GOOGLE_FONT_FAMILIES = {
      'Inter': 'Inter:wght@400;500;600;700;800;900',
      'Space Grotesk': 'Space+Grotesk:wght@500;700',
      'EB Garamond': 'EB+Garamond:ital,wght@0,400;0,600;1,400',
      'Playfair Display': 'Playfair+Display:ital,wght@0,600;0,800;1,500',
      'Libre Baskerville': 'Libre+Baskerville:ital,wght@0,400;0,700;1,400',
      'JetBrains Mono': 'JetBrains+Mono:wght@400;600;700',
      'IBM Plex Mono': 'IBM+Plex+Mono:wght@400;500;600;700',
      'VT323': 'VT323'
    };

    const FX_CSS_SNIPPETS = {
      'fx-scanlines': `/* Subtle CRT scanline overlay */
.dashboard-stage::after {
  content: "";
  position: fixed;
  inset: 0;
  pointer-events: none;
  background: repeating-linear-gradient(
    0deg,
    rgba(0, 0, 0, 0.14) 0px,
    rgba(0, 0, 0, 0.14) 1px,
    transparent 1px,
    transparent 3px
  );
  z-index: 50;
}`,
      'fx-grid-bg': `/* Precision engineering coordinate grid */
.dashboard-stage {
  background-image:
    linear-gradient(to right, var(--d-border) 1px, transparent 1px),
    linear-gradient(to bottom, var(--d-border) 1px, transparent 1px);
  background-size: 28px 28px;
}`,
      'fx-paper-grain': `/* Tactile print paper dot grain */
.dashboard-stage {
  background-image: radial-gradient(rgba(0, 0, 0, 0.03) 1px, transparent 0);
  background-size: 16px 16px;
}`
    };

    const DENSITY_GUIDE = {
      Low: 'Generous whitespace (24-32px gaps), large hero KPIs, minimal simultaneous widgets, and scannable hierarchy.',
      Med: 'Balanced breathing room (14-20px gaps), clear primary-vs-secondary visual weight, and structured multi-panel scannability.',
      High: 'Tight margins (10-14px gaps), compact typography (12-13.5px tables), and multiple aligned metrics visible above the fold.',
      Ultra: 'Zero-waste telemetry density (1px grid separators, 11-12px monospace, 0px radii) maximizing simultaneous signal per pixel.'
    };

    const ARCH_SKILL_SPECS = {
      'tufte': {
        structure: 'Two-column asymmetric reading grid (`minmax(0, 1fr) 280px`) pairing main analytical narrative, inline sparklines, and booktabs tables with right-margin sidenotes.',
        gridCss: `.arch-tufte { max-width: 1180px; margin: 0 auto; padding: 44px 32px 72px; line-height: 1.65; }
.tufte-grid { display: grid; grid-template-columns: minmax(0, 1fr) 280px; gap: 44px; align-items: start; }
.tufte-sidenote { font-size: 13px; color: var(--d-muted); border-left: 1px solid var(--d-border); padding-left: 14px; }`,
        components: 'Horizontal hairline KPI strip (`border-top: 1.5px solid var(--d-text)`), inline word-sized sparklines, right-margin sidenotes, and borderless booktabs tables.',
        dos: [
          'Use direct end-of-line labels instead of separate chart legend boxes.',
          'Keep card containers borderless and rely on whitespace and crisp horizontal rules.',
          'Embed word-sized sparklines directly inside prose and table rows.'
        ],
        donts: [
          'Do not wrap metrics in drop-shadowed cards or heavy tinted boxes.',
          'Do not add background chart gridlines or decorative icons.',
          'Do not separate explanatory notes into distant footnotes when margin sidenotes fit.'
        ]
      },
      'fortune500': {
        structure: 'Executive briefing layout with a full-width top accent banner, a bold "Action Title" synthesis headline, a 3-column "So What?" callout row, and a 1.25fr / 1fr chart-and-scorecard body.',
        gridCss: `.arch-fortune { max-width: 1320px; margin: 0 auto; padding: 24px 28px 56px; }
.f500-sowhat { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; margin-bottom: 22px; }
.f500-main { display: grid; grid-template-columns: 1.25fr 1fr; gap: 20px; }`,
        components: 'Top corporate header banner, Pyramid-Principle Action Title with thick bottom border, 4px top-accented callout cards, and RAG (Red/Amber/Green) status scorecard.',
        dos: [
          'Lead with a single declarative Action Title stating the conclusion, not just a topic.',
          'Structure key takeaways into three parallel "So What?" pillars.',
          'Annotate charts with explicit target benchmark lines and direct bar value labels.'
        ],
        donts: [
          'Do not bury the conclusion below raw tables or multi-step exploratory controls.',
          'Do not use neon glows or playful gradients that undermine boardroom authority.',
          'Do not omit target-vs-actual framing on executive KPIs.'
        ]
      },
      'ai-slop': {
        structure: 'Ambient dark canvas with blurred radial glow orbs, frosted glassmorphic cards (`backdrop-filter: blur(18px)`), a 4-column KPI strip with 4px left accent bars, and a 1.5fr / 1fr chart + donut showcase.',
        gridCss: `.arch-aislop { position: relative; max-width: 1360px; margin: 0 auto; padding: 28px 24px 60px; overflow: hidden; }
.slop-card { background: var(--d-surface); backdrop-filter: blur(18px); border: 1px solid var(--d-border); border-radius: var(--d-radius); box-shadow: var(--d-shadow); }
.slop-grid-2 { display: grid; grid-template-columns: 1.5fr 1fr; gap: 18px; }`,
        components: 'Blurred radial orbs, pill gradient badges, glassmorphic KPI cards with hover lift, glowing neon area charts, and rounded-cap donut rings.',
        dos: [
          'Layer translucent surfaces (`rgba`) with `backdrop-filter: blur(18px)` over subtle ambient gradients.',
          'Use high-radius rounded corners, luminous drop-shadows, and gradient pill badges.',
          'Pair primary glowing area charts with circular progress/donut rings.'
        ],
        donts: [
          'Do not collapse into flat monochrome tables without luminous contrast accents.',
          'Do not use harsh 0px square corners unless explicitly overridden by preset tokens.',
          'Do not let background orbs reduce text legibility below readable contrast.'
        ]
      },
      'bloomberg': {
        structure: 'Edge-to-edge 0px-radius terminal workspace with a horizontal live ticker strip, a command bar (`border-bottom: 2px solid var(--d-accent)`), and a 3-pane 1px-ruled matrix (`280px / 1fr / 320px`).',
        gridCss: `.arch-bloomberg { padding: 0 0 28px; font-family: var(--d-font-mono); font-size: 12px; }
.bb-grid { display: grid; grid-template-columns: minmax(240px, 280px) minmax(0, 1fr) minmax(260px, 320px); gap: 1px; background: var(--d-border); }
.bb-pane { background: var(--d-bg); padding: 10px 12px; }`,
        components: 'Live monospace ticker tape, command-line header bar, inverted pane title bars, dual-axis stepped telemetry chart, and ultra-dense tabular matrices.',
        dos: [
          'Keep every container at `0px` border radius with crisp 1px grid dividers.',
          'Render all numbers in monospace with `font-variant-numeric: tabular-nums`.',
          'Use high-contrast accent hues for live values, alerts, and pane headers.'
        ],
        donts: [
          'Do not waste viewport height on decorative hero banners or large margins.',
          'Do not round corners or apply soft drop shadows.',
          'Do not use smooth curved splines when stepped discrete telemetry communicates state changes better.'
        ]
      },
      'stephen-few': {
        structure: 'Single-screen perceptual monitor (`max-width: 1280px`) with muted neutral panels, a 1fr / 1.2fr split placing horizontal bullet graphs beside exception-focused tables and sparklines.',
        gridCss: `.arch-few { max-width: 1280px; margin: 0 auto; padding: 20px 24px 44px; }
.few-grid { display: grid; grid-template-columns: 1fr 1.2fr; gap: 18px; }
.few-bullet-row { display: grid; grid-template-columns: minmax(110px, 145px) 68px minmax(0, 1fr); gap: 10px; align-items: center; }`,
        components: 'Muted panel headers with hairline rules, horizontal bullet graphs (qualitative background bands + actual bar + vertical target marker), and restrained exception indicators.',
        dos: [
          'Use horizontal bullet graphs instead of radial gauges to compare actuals against targets and qualitative ranges.',
          'Keep backgrounds and chrome muted so color is reserved strictly for data and exceptions.',
          'Fit the primary operational view onto a single screen without scrolling.'
        ],
        donts: [
          'Do not use 3D effects, glowing shadows, or decorative chrome.',
          'Do not color every metric brightly; highlight only out-of-range states.',
          'Do not use pie charts or thick donut rings for quantitative comparisons.'
        ]
      },
      'swiss': {
        structure: 'International Typographic Style grid (`max-width: 1360px`) anchored by heavy 6px structural rules, an asymmetric `1.4fr / 1fr` giant-numeral hero, and a 3-column modular breakdown.',
        gridCss: `.arch-swiss { max-width: 1360px; margin: 0 auto; padding: 28px 28px 60px; }
.swiss-rule-heavy { height: 6px; background: var(--d-text); margin: 14px 0; }
.swiss-hero { display: grid; grid-template-columns: 1.4fr 1fr; gap: 24px; align-items: end; }
.swiss-cols { display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px; }`,
        components: 'Oversized grotesque display numerals (`clamp(44px, 7vw, 88px)`), heavy black horizontal dividers, uppercase section labels, and stark geometric proportional bar blocks.',
        dos: [
          'Use scale contrast—pair massive display numerals with disciplined small metadata.',
          'Align every element strictly to an explicit column grid separated by solid horizontal rules.',
          'Use a single high-impact accent color against stark monochrome typography.'
        ],
        donts: [
          'Do not center-align body blocks; prefer crisp flush-left asymmetric alignment.',
          'Do not soften geometry with rounded corners or drop shadows.',
          'Do not dilute visual tension with excessive secondary colors.'
        ]
      },
      'journal': {
        structure: 'Formal two-column academic manuscript (`max-width: 1040px`) with centered title/authors header, ruled Abstract box, two-column prose + numbered Figures, and booktabs statistical tables.',
        gridCss: `.arch-journal { max-width: 1040px; margin: 0 auto; padding: 36px 32px 64px; line-height: 1.55; }
.journal-header { text-align: center; border-bottom: 2px solid var(--d-text); padding-bottom: 18px; }
.journal-2col { display: grid; grid-template-columns: 1fr 1fr; gap: 32px; }`,
        components: 'Centered paper masthead, ruled Abstract summary, framed numbered Figures (`Fig. 1.`) with explanatory captions, ±1σ error-bar plots, and booktabs tables.',
        dos: [
          'Number every figure and table explicitly with concise analytical captions.',
          'Display uncertainty/variance (e.g., error bars or confidence intervals) on empirical plots.',
          'Use classic serif body copy paired with tabular-aligned numeric tables.'
        ],
        donts: [
          'Do not use dashboard cards, glowing badges, or marketing jargon.',
          'Do not omit units, sample conditions, or axis ticks.',
          'Do not use decorative background colors behind figure plots.'
        ]
      },
      'mission-control': {
        structure: 'Aerospace telemetry HUD (`max-width: 1440px`) in monospace with a top annunciator status tile strip, a row of radial arc gauges, and a `1.4fr / 1fr` waveform + subsystem readout grid.',
        gridCss: `.arch-mission { max-width: 1440px; margin: 0 auto; padding: 18px 20px 48px; font-family: var(--d-font-mono); }
.mc-annunciators { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; }
.mc-main-grid { display: grid; grid-template-columns: 1.4fr 1fr; gap: 14px; }`,
        components: 'Backlit annunciator status tiles (`NOMINAL` / `WATCH`), semicircular SVG arc gauges, graticule-lined oscilloscope traces, and uppercase telemetry labels.',
        dos: [
          'Use unambiguous uppercase status annunciators with clear semantic color coding.',
          'Display radial arc gauges with exact numeric readouts and engineering units.',
          'Keep borders sharp and coordinates monospace for instant operator scanning.'
        ],
        donts: [
          'Do not obscure live status behind nested tabs or vague narrative prose.',
          'Do not use low-contrast muted text for critical system states.',
          'Do not mix casual rounded consumer styling with flight-console telemetry.'
        ]
      },
      'broadsheet': {
        structure: 'Editorial print newspaper layout (`max-width: 1200px`) with a heavy accent-topped masthead and a 3-column grid (`1.1fr / 1.4fr / 0.9fr`) separated by vertical hairline column rules.',
        gridCss: `.arch-broadsheet { max-width: 1200px; margin: 0 auto; padding: 24px 28px 60px; }
.bs-masthead { border-top: 4px solid var(--d-accent); border-bottom: 2px solid var(--d-text); padding: 12px 0; }
.bs-grid { display: grid; grid-template-columns: 1.1fr 1.4fr 0.9fr; gap: 26px; }`,
        components: 'Editorial masthead, drop-cap lead paragraph, ruled pull-quote hero statistic, annotated editorial chart with source attribution, and "By The Numbers" right rail.',
        dos: [
          'Pair authoritative serif headlines with structured multi-column editorial hierarchy.',
          'Include a prominent pull-quote metric and explicit chart source lines.',
          'Separate vertical columns with crisp 1px rules rather than boxed cards.'
        ],
        donts: [
          'Do not use rounded card containers or heavy drop shadows.',
          'Do not omit editorial context (subheads, source lines, lead copy).',
          'Do not crowd columns without clear vertical rule separation.'
        ]
      },
      'bento': {
        structure: 'Asymmetric 4-column modular tile grid (`max-width: 1340px`, `repeat(4, 1fr)`, `14px` gap) combining a 2-column hero chart tile, 1-column oversized KPI tiles, and a full-width attribution table tile.',
        gridCss: `.arch-bento { max-width: 1340px; margin: 0 auto; padding: 24px 24px 56px; }
.bento-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; }
.bento-tile { background: var(--d-surface); border: 1px solid var(--d-border); border-radius: var(--d-radius); padding: 18px; }`,
        components: 'Header with pill status badge, 2-span hero chart tile, giant-value 1-span KPI tiles, 2-span synthesis note tile, and 4-span sparkline attribution table.',
        dos: [
          'Vary tile spans (`span 1`, `span 2`, `span 4`) to create clear visual hierarchy.',
          'Use consistent internal padding, hairline borders, and unified corner radius across all tiles.',
          'Give each tile one clear focus (one chart, one giant KPI, or one structured table).'
        ],
        donts: [
          'Do not cram multiple competing charts inside a single small tile.',
          'Do not break grid alignment with mismatched gaps or inconsistent radii.',
          'Do not overload tiles with redundant sub-headers.'
        ]
      },
      'brutalist': {
        structure: 'Neo-brutalist block layout (`max-width: 1320px`) using thick `3px` solid borders, hard `6px 6px 0` offset shadows, inverted accent banner, and a `1.3fr / 1fr` chart-and-table main grid.',
        gridCss: `.arch-brutalist { max-width: 1320px; margin: 0 auto; padding: 24px 24px 56px; }
.brut-box { background: var(--d-surface); border: 3px solid var(--d-border); box-shadow: 6px 6px 0 var(--d-border); padding: 16px; }
.brut-main-grid { display: grid; grid-template-columns: 1.3fr 1fr; gap: 18px; }`,
        components: 'Full-width inverted header box, numbered index tags (`01`–`06`), loud uppercase bold headings, stark bar charts, and high-contrast unsoftened tables.',
        dos: [
          'Use thick 2–3px solid borders and hard unblurred offset shadows (`6px 6px 0`).',
          'Use bold uppercase labels, stark contrast, and numbered index badges.',
          'Keep corners strictly sharp (`0px` radius) to preserve raw physicality.'
        ],
        donts: [
          'Do not apply soft blurred drop shadows or subtle translucent glass effects.',
          'Do not use low-contrast pastel text on light surfaces.',
          'Do not dilute heavy structural frames with delicate hairline accents.'
        ]
      },
      'hardware-scada': {
        structure: 'Physical instrument chassis (`max-width: 1280px`) enclosing recessed inset readout bays (`box-shadow: inset 0 2px 5px rgba(0,0,0,0.16)`), glowing hardware LEDs, and a `1.35fr / 1fr` trace + bay readout.',
        gridCss: `.arch-hardware { max-width: 1280px; margin: 0 auto; padding: 28px 24px 56px; }
.hw-chassis { background: var(--d-surface); border: 2px solid var(--d-border); border-radius: var(--d-radius); padding: 22px; }
.hw-bay { background: var(--d-surface2); border: 1px solid var(--d-border); border-radius: 4px; box-shadow: inset 0 2px 5px rgba(0,0,0,0.16); }`,
        components: 'Outer hardware bezel chassis, tactile glowing status LEDs (`PWR`, `LOCK`, `WATCH`), recessed digital readout bays, and dual-channel oscilloscope trace.',
        dos: [
          'Distinguish outer instrument chassis (`--d-surface`) from recessed readout bays (`--d-surface2`) with inset shadows.',
          'Use small glowing LED dots paired with crisp uppercase hardware labels.',
          'Display numeric readouts in monospace inside recessed display windows.'
        ],
        donts: [
          'Do not flatten the tactile depth between chassis and recessed readout bays.',
          'Do not use editorial serif prose or loose magazine spacing.',
          'Do not omit physical status indicators next to subsystem channels.'
        ]
      },
      'retro-os': {
        structure: '1990s desktop application window (`max-width: 1240px`) with 3D outset bevels, solid accent titlebar with window controls, menu bar (`File Edit View`), inset metric panels, and bottom status bar.',
        gridCss: `.arch-retro { max-width: 1240px; margin: 0 auto; padding: 22px 18px 48px; }
.retro-win { background: var(--d-surface); border-top: 2px solid #fff; border-left: 2px solid #fff; border-right: 2px solid var(--d-border); border-bottom: 2px solid var(--d-border); }
.retro-inset { background: var(--d-surface2); border-top: 2px solid var(--d-border); border-left: 2px solid var(--d-border); border-right: 2px solid #fff; border-bottom: 2px solid #fff; }`,
        components: 'Classic window titlebar with `[ _ ] [ □ ] [ X ]`, underlined mnemonic menu bar, 3D inset data wells, stepped bitmap-style telemetry chart, and status bar footer.',
        dos: [
          'Use authentic 2px directional bevels (light top/left for raised chrome, dark top/left for inset wells).',
          'Include a recognizable window titlebar, menu bar, and bottom status bar.',
          'Keep corners sharp (`0px`–`2px`) and shadows hard-edged.'
        ],
        donts: [
          'Do not mix modern blur glassmorphism or large pill buttons into retro OS chrome.',
          'Do not use smooth anti-aliased gradients where solid classic fills belong.',
          'Do not drop the inset/outset border hierarchy.'
        ]
      },
      'blueprint': {
        structure: 'Engineering CAD drafting sheet (`max-width: 1380px`) over a coordinate grid with a formal 2px sheet border, `1.5fr / 1fr` schematic + spec schedule, bill of subsystems, and 4-cell bottom Title Block.',
        gridCss: `.arch-blueprint { max-width: 1380px; margin: 0 auto; padding: 20px; font-family: var(--d-font-mono); }
.bp-sheet { border: 2px solid var(--d-border); padding: 18px; background: var(--d-surface); }
.bp-titleblock { border: 2px solid var(--d-border); margin-top: 18px; display: grid; grid-template-columns: 2fr 1fr 1fr 1fr; }`,
        components: 'Section/tolerance header strip, schematic linework plot with crosshair markers, dashed-rule specification schedule, indexed Bill of Subsystems, and formal CAD Title Block.',
        dos: [
          'Frame the entire dashboard inside a formal drafting sheet border with a bottom Title Block.',
          'Use uppercase monospace labels, figure numbers (`FIG 1.0`), and tolerance/scale metadata.',
          'Render charts as crisp schematic linework with crosshair data markers.'
        ],
        donts: [
          'Do not use decorative drop shadows, soft rounded corners, or casual copy.',
          'Do not omit formal drawing metadata (project title, drawing number, revision).',
          'Do not use filled gradient area charts that obscure drafting linework.'
        ]
      }
    };

    function slugifyDesignName(name) {
      return name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
    }

    function getSkillFilename(preset) {
      return `${slugifyDesignName(preset.name)}-SKILL.md`;
    }

    function yamlQuote(str) {
      return `"${String(str).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
    }

    function buildGoogleFontsSnippet(theme) {
      const combined = `${theme.fontHead} ${theme.fontBody} ${theme.fontMono}`;
      const families = [];
      Object.entries(GOOGLE_FONT_FAMILIES).forEach(([name, query]) => {
        if (combined.includes(name)) families.push(`family=${query}`);
      });
      if (!families.length) return '<!-- Uses system fonts only; no external font import required. -->';
      const names = Object.keys(GOOGLE_FONT_FAMILIES).filter(name => combined.includes(name));
      return `<!-- Self-hosted fonts (${names.join(', ')}): served locally from assets/fonts/google-fonts.css -->\n<link rel="stylesheet" href="../../assets/fonts/google-fonts.css" />`;
    }

    /**
     * Reusable UI Skill Template:
     * Applies preset-specific design tokens, typography, archetype structure,
     * chart encoding rules, surface effects, and Do/Don't guidelines.
     */
    function buildDesignSkillMarkdown(p) {
      const t = p.theme;
      const arch = ARCH_META[p.archetype];
      const spec = ARCH_SKILL_SPECS[p.archetype] || ARCH_SKILL_SPECS.bento;
      const slug = slugifyDesignName(p.name);
      const designWidth = ARCH_DESIGN_WIDTH[p.archetype] || 1320;
      const densityNote = DENSITY_GUIDE[p.density] || DENSITY_GUIDE.Med;
      const fxBlock = t.extra && FX_CSS_SNIPPETS[t.extra]
        ? `This preset enables the \`${t.extra}\` surface effect:\n\n\`\`\`css\n${FX_CSS_SNIPPETS[t.extra]}\n\`\`\``
        : 'No background texture or CRT overlay is used; keep surfaces clean and crisp.';

      const description = `Apply the "${p.name}" (${p.category}) dashboard UI design philosophy: ${p.philosophy.core} Best for: ${p.philosophy.when}`;

      return `---
name: ${slug}-dashboard-ui
description: ${yamlQuote(description)}
---

# ${p.name} — Dashboard UI Skill

> **Preset #${p.code}** · **Category:** ${p.category} · **Archetype:** ${arch.label} (\`${p.archetype}\`) · **Density:** ${p.density}

Use this UI skill whenever the user asks to design, build, or restyle a dashboard, analytics view, or telemetry interface in the **${p.name}** visual philosophy.

---

## 1. Design Philosophy & Intent

- **Core Philosophy:** ${p.philosophy.core}
- **When to Use:** ${p.philosophy.when}
- **Information Density (${p.density}):** ${densityNote}
- **Target Desktop Canvas Width:** \`${designWidth}px\` (scale or stack cleanly on narrower viewports).

---

## 2. Visual Design Tokens (CSS Custom Properties)

Bind these exact tokens to the dashboard root container (\`:root\` or \`.dashboard-stage\`):

\`\`\`css
:root {
  --d-bg: ${t.bg};
  --d-surface: ${t.surface};
  --d-surface2: ${t.surface2};
  --d-text: ${t.text};
  --d-muted: ${t.muted};
  --d-accent: ${t.accent};
  --d-accent2: ${t.accent2};
  --d-border: ${t.border};
  --d-font-head: ${t.fontHead};
  --d-font-body: ${t.fontBody};
  --d-font-mono: ${t.fontMono};
  --d-radius: ${t.radius};
  --d-shadow: ${t.shadow};
}
\`\`\`

| Token | Value | Semantic Role |
| :--- | :--- | :--- |
| \`--d-bg\` | \`${t.bg}\` | Primary stage / canvas background |
| \`--d-surface\` | \`${t.surface}\` | Primary panel, card, or window surface |
| \`--d-surface2\` | \`${t.surface2}\` | Secondary inset well, table header, or recessed bay |
| \`--d-text\` | \`${t.text}\` | Primary foreground text and high-emphasis values |
| \`--d-muted\` | \`${t.muted}\` | Secondary labels, captions, timestamps, and axis ticks |
| \`--d-accent\` | \`${t.accent}\` | Primary highlight, focal series, and active chrome |
| \`--d-accent2\` | \`${t.accent2}\` | Secondary series, comparison delta, or supporting highlight |
| \`--d-border\` | \`${t.border}\` | Structural rules, dividers, and container outlines |
| \`--d-radius\` | \`${t.radius}\` | Corner radius for panels and controls |
| \`--d-shadow\` | \`${t.shadow}\` | Elevation or hard-offset shadow treatment |

---

## 3. Typography & Numeric Formatting

- **Display / Headings:** \`${t.fontHead}\`
- **Body / Prose / Labels:** \`${t.fontBody}\`
- **Telemetry / Code / Tabular Data:** \`${t.fontMono}\`
- **Numeric Alignment:** Always apply \`font-variant-numeric: tabular-nums;\` to KPI figures, tables, deltas, and axis ticks so digits align vertically without jitter.

### Font Import

\`\`\`html
${buildGoogleFontsSnippet(t)}
\`\`\`

---

## 4. Layout Architecture — ${arch.label}

- **Layout Rule:** ${arch.rule}
- **Structural Skeleton:** ${spec.structure}
- **Signature Components:** ${spec.components}

### Reference Layout CSS

\`\`\`css
${spec.gridCss}
\`\`\`

---

## 5. Data Visualization & Chart Encoding

- **Chart Rule:** ${arch.chart}
- **Series Color Mapping:**
  - Primary series / focal metric: \`var(--d-accent)\` (\`${t.accent}\`)
  - Secondary comparison series: \`var(--d-accent2)\` (\`${t.accent2}\`)
  - Baseline / reference series: \`var(--d-muted)\` (\`${t.muted}\`)
  - Axes, rules, and subtle reference bands: \`var(--d-border)\` (\`${t.border}\`) and \`var(--d-text)\` (\`${t.text}\`)
- **Responsive SVGs:** Render charts with clean \`viewBox\` scaling (\`width: 100%; height: auto;\`) and wrap wide data tables in horizontal scroll containers on narrow viewports.

---

## 6. Surface Styling & Special Effects

- **Corner Radius:** \`${t.radius}\`
- **Elevation / Shadow:** \`${t.shadow}\`
- **Special Surface Effect:** ${t.extra ? `\`${t.extra}\`` : 'None'}

${fxBlock}

---

## 7. Implementation Guidelines

### Do
${spec.dos.map(item => `- ${item}`).join('\n')}

### Don't
${spec.donts.map(item => `- ${item}`).join('\n')}

### Pre-Delivery Verification Checklist
- [ ] All CSS custom properties in Section 2 are applied verbatim without drifting to generic default colors.
- [ ] Primary typography (\`${t.fontHead}\` / \`${t.fontBody}\` / \`${t.fontMono}\`) and \`tabular-nums\` are active on all metrics and tables.
- [ ] Layout structure follows the **${arch.label}** (\`${p.archetype}\`) architecture and **${p.density}** density profile.
- [ ] Charts follow the encoding rules (\`${arch.chart}\`) and remain legible across desktop (\`${designWidth}px\`) and mobile viewports.
`;
    }

    /**
     * Master UI Skill Generator for "Download All as Skill" under All 100.
     * Bundles the reusable UI skill template, all 14 layout archetypes,
     * and the complete specification catalog for all 100 dashboard presets.
     */
    function buildAllDesignsSkillMarkdown() {
      const categories = [...new Set(PRESETS.map(p => p.category))];
      const archSections = Object.entries(ARCH_META).map(([key, meta]) => {
        const spec = ARCH_SKILL_SPECS[key];
        const width = ARCH_DESIGN_WIDTH[key] || 1320;
        return `### \`${key}\` — ${meta.label}
- **Target Width:** \`${width}px\`
- **Layout Rule:** ${meta.rule}
- **Chart Encoding:** ${meta.chart}
- **Structure:** ${spec.structure}
- **Signature Components:** ${spec.components}
- **Do:** ${spec.dos.join(' ')}
- **Don't:** ${spec.donts.join(' ')}`;
      }).join('\n\n');

      const categorySections = categories.map((cat, catIdx) => {
        const items = PRESETS.filter(p => p.category === cat);
        const rows = items.map(p => {
          const t = p.theme;
          const slug = slugifyDesignName(p.name);
          const fx = t.extra ? ` · **FX:** \`${t.extra}\`` : '';
          return `#### ${p.code}. ${p.name} (\`${slug}\`)
- **Archetype:** \`${p.archetype}\` · **Density:** ${p.density}${fx}
- **Philosophy:** ${p.philosophy.core}
- **When to Use:** ${p.philosophy.when}
- **Palette:** \`bg: ${t.bg}\` | \`surface: ${t.surface}\` | \`surface2: ${t.surface2}\` | \`text: ${t.text}\` | \`muted: ${t.muted}\` | \`accent: ${t.accent}\` | \`accent2: ${t.accent2}\` | \`border: ${t.border}\`
- **Typography & Chrome:** \`head: ${t.fontHead}\` | \`body: ${t.fontBody}\` | \`mono: ${t.fontMono}\` | \`radius: ${t.radius}\` | \`shadow: ${t.shadow}\``;
        }).join('\n\n');
        return `### Category ${catIdx + 1}: ${cat}\n\n${rows}`;
      }).join('\n\n---\n\n');

      return `---
name: 100-dashboard-designs-ui
description: "Master dashboard UI design skill containing the reusable UI skill template, all 14 structural layout archetypes, and all 100 named dashboard design philosophies (palettes, typography, radii, shadows, densities, and chart rules) from Dashboard UI Design. Use when designing, theming, comparing, or switching between dashboard UI styles."
---

# 100 Dashboard Design Philosophies — Master UI Skill

This master skill packages all **100 dashboard design philosophies** across **10 categories** and **14 structural layout archetypes** into a single reusable UI specification.

---

## 1. How to Use This Skill

1. **Select a Preset (001–100):** Match the user's domain, audience, and tone to one of the 100 presets below (or let the user name a preset directly).
2. **Apply Its Layout Archetype:** Build the page skeleton using the preset's \`archetype\` from Section 3 (e.g., \`tufte\`, \`bloomberg\`, \`stephen-few\`, \`bento\`, \`blueprint\`).
3. **Bind the Preset's CSS Custom Properties:** Inject the preset's exact \`--d-*\` tokens into \`:root\` using the template in Section 2.
4. **Enforce Density, Typography & Chart Encoding:** Apply \`font-variant-numeric: tabular-nums;\`, the archetype's chart style, and any special surface effect (\`fx-scanlines\`, \`fx-grid-bg\`, or \`fx-paper-grain\`).

---

## 2. Reusable UI Skill Token Template

\`\`\`css
:root {
  --d-bg: /* preset bg */;
  --d-surface: /* preset surface */;
  --d-surface2: /* preset surface2 */;
  --d-text: /* preset text */;
  --d-muted: /* preset muted */;
  --d-accent: /* preset accent */;
  --d-accent2: /* preset accent2 */;
  --d-border: /* preset border */;
  --d-font-head: /* preset fontHead */;
  --d-font-body: /* preset fontBody */;
  --d-font-mono: /* preset fontMono */;
  --d-radius: /* preset radius */;
  --d-shadow: /* preset shadow */;
}
\`\`\`

### Special Surface Effects (Apply When Preset Specifies \`FX\`)

\`\`\`css
${Object.values(FX_CSS_SNIPPETS).join('\n\n')}
\`\`\`

### Information Density Profiles
- **Low:** ${DENSITY_GUIDE.Low}
- **Med:** ${DENSITY_GUIDE.Med}
- **High:** ${DENSITY_GUIDE.High}
- **Ultra:** ${DENSITY_GUIDE.Ultra}

---

## 3. The 14 Structural Layout Archetypes

${archSections}

---

## 4. All 100 Dashboard Design Presets

${categorySections}
`;
    }

    let toastTimer = null;
    function showExportToast(message) {
      const toast = document.getElementById('export-toast');
      if (!toast) return;
      toast.textContent = `✓ ${message}`;
      toast.classList.add('visible');
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        toast.classList.remove('visible');
      }, 2600);
    }

    function downloadBlobFile(filename, blob, toastMessage) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      try { if (window.parent && window.parent !== window) window.parent.postMessage({ type: 'carnsi:achievement-event', app: 'dashboard-design', event: 'export' }, (!window.location.origin || window.location.origin === 'null') ? '*' : window.location.origin); } catch (_err) {}
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showExportToast(toastMessage || `Downloaded ${filename}`);
    }

    function downloadMarkdownFile(filename, content) {
      const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
      downloadBlobFile(filename, blob);
    }

    const CRC32_TABLE = (() => {
      const table = new Uint32Array(256);
      for (let i = 0; i < 256; i++) {
        let c = i;
        for (let j = 0; j < 8; j++) {
          c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        }
        table[i] = c >>> 0;
      }
      return table;
    })();

    function crc32(bytes) {
      let crc = 0xFFFFFFFF;
      for (let i = 0; i < bytes.length; i++) {
        crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
      }
      return (crc ^ 0xFFFFFFFF) >>> 0;
    }

    /**
     * Minimal zero-dependency ZIP builder (STORE method, UTF-8 filenames)
     * so "Download All as Skill" works offline and on file:// URLs.
     */
    function buildZipBlob(entries) {
      const encoder = new TextEncoder();
      const now = new Date();
      const dosTime = ((now.getHours() & 0x1F) << 11) | ((now.getMinutes() & 0x3F) << 5) | ((now.getSeconds() >> 1) & 0x1F);
      const dosDate = (((Math.max(1980, now.getFullYear()) - 1980) & 0x7F) << 9) | (((now.getMonth() + 1) & 0x0F) << 5) | (now.getDate() & 0x1F);

      const localParts = [];
      const centralParts = [];
      let offset = 0;

      for (const entry of entries) {
        const nameBytes = encoder.encode(entry.path);
        const dataBytes = encoder.encode(entry.content);
        const checksum = crc32(dataBytes);

        const localHeader = new Uint8Array(30 + nameBytes.length);
        const lv = new DataView(localHeader.buffer);
        lv.setUint32(0, 0x04034b50, true); // Local file header signature
        lv.setUint16(4, 20, true);         // Version needed (2.0)
        lv.setUint16(6, 0x0800, true);     // UTF-8 filename flag
        lv.setUint16(8, 0, true);          // Compression method: STORE
        lv.setUint16(10, dosTime, true);
        lv.setUint16(12, dosDate, true);
        lv.setUint32(14, checksum, true);
        lv.setUint32(18, dataBytes.length, true);
        lv.setUint32(22, dataBytes.length, true);
        lv.setUint16(26, nameBytes.length, true);
        lv.setUint16(28, 0, true);         // Extra field length
        localHeader.set(nameBytes, 30);

        const centralHeader = new Uint8Array(46 + nameBytes.length);
        const cv = new DataView(centralHeader.buffer);
        cv.setUint32(0, 0x02014b50, true); // Central file header signature
        cv.setUint16(4, 20, true);         // Version made by
        cv.setUint16(6, 20, true);         // Version needed
        cv.setUint16(8, 0x0800, true);     // UTF-8 filename flag
        cv.setUint16(10, 0, true);         // Compression method: STORE
        cv.setUint16(12, dosTime, true);
        cv.setUint16(14, dosDate, true);
        cv.setUint32(16, checksum, true);
        cv.setUint32(20, dataBytes.length, true);
        cv.setUint32(24, dataBytes.length, true);
        cv.setUint16(28, nameBytes.length, true);
        cv.setUint16(30, 0, true);         // Extra field length
        cv.setUint16(32, 0, true);         // Comment length
        cv.setUint16(34, 0, true);         // Disk number start
        cv.setUint16(36, 0, true);         // Internal file attributes
        cv.setUint32(38, 0, true);         // External file attributes
        cv.setUint32(42, offset, true);    // Relative offset of local header
        centralHeader.set(nameBytes, 46);

        localParts.push(localHeader, dataBytes);
        centralParts.push(centralHeader);
        offset += localHeader.length + dataBytes.length;
      }

      let centralSize = 0;
      for (const part of centralParts) centralSize += part.length;

      const eocd = new Uint8Array(22);
      const ev = new DataView(eocd.buffer);
      ev.setUint32(0, 0x06054b50, true); // End of central directory signature
      ev.setUint16(4, 0, true);          // Disk number
      ev.setUint16(6, 0, true);          // Disk where CD starts
      ev.setUint16(8, entries.length, true);
      ev.setUint16(10, entries.length, true);
      ev.setUint32(12, centralSize, true);
      ev.setUint32(16, offset, true);
      ev.setUint16(20, 0, true);         // Comment length

      return new Blob([...localParts, ...centralParts, eocd], { type: 'application/zip' });
    }

    function exportPresetSkill(index) {
      const preset = PRESETS[(index + PRESETS.length) % PRESETS.length];
      if (!preset) return;
      downloadMarkdownFile(getSkillFilename(preset), buildDesignSkillMarkdown(preset));
    }

    function exportAllPresetsSkill() {
      const entries = PRESETS.map(preset => ({
        path: `${slugifyDesignName(preset.name)}/SKILL.md`,
        content: buildDesignSkillMarkdown(preset)
      }));
      const zipBlob = buildZipBlob(entries);
      const filename = '100-dashboard-designs-skills.zip';
      downloadBlobFile(filename, zipBlob, `Downloaded ${filename} (${entries.length} folders)`);
    }

    // Render 100-Style Gallery Modal (3x3 Phone-App Pages)
    function getFilteredGalleryPresets() {
      const q = gallerySearch.value.trim().toLowerCase();
      return PRESETS.filter(p => {
        const matchCat = activeGalleryCat === "All" || p.category === activeGalleryCat;
        const matchQ = !q ||
          p.name.toLowerCase().includes(q) ||
          p.code.includes(q) ||
          p.archetype.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.philosophy.core.toLowerCase().includes(q);
        return matchCat && matchQ;
      });
    }

    function renderGallery() {
      const filtered = getFilteredGalleryPresets();
      const totalPages = Math.max(1, Math.ceil(filtered.length / GALLERY_PAGE_SIZE));
      if (galleryPage >= totalPages) galleryPage = totalPages - 1;
      if (galleryPage < 0) galleryPage = 0;

      const start = galleryPage * GALLERY_PAGE_SIZE;
      const pageItems = filtered.slice(start, start + GALLERY_PAGE_SIZE);

      if (galleryPagerInfo) {
        galleryPagerInfo.textContent = filtered.length ? `${galleryPage + 1} / ${totalPages}` : '0 / 0';
      }
      if (galleryPrevBtn) galleryPrevBtn.disabled = galleryPage <= 0 || filtered.length === 0;
      if (galleryNextBtn) galleryNextBtn.disabled = galleryPage >= totalPages - 1 || filtered.length === 0;

      if (!pageItems.length) {
        galleryGrid.innerHTML = `<div class="gallery-empty">No matching styles found.</div>`;
        return;
      }

      galleryGrid.innerHTML = pageItems.map(p => {
        const t = p.theme;
        const isCurr = (p.id - 1) === currentIndex;
        return `
        <div class="swatch-card ${isCurr ? 'current' : ''}" data-idx="${p.id - 1}">
          <div class="swatch-preview" style="background:${escapeHtml(t.bg)};border-color:${escapeHtml(t.border)};">
            <span style="font-family:${escapeHtml(t.fontHead)};color:${escapeHtml(t.text)};font-weight:800;font-size:15px;">4.82</span>
            <div class="swatch-bars">
              <div class="swatch-bar" style="height:10px;background:${escapeHtml(t.muted)};"></div>
              <div class="swatch-bar" style="height:16px;background:${escapeHtml(t.accent2)};"></div>
              <div class="swatch-bar" style="height:24px;background:${escapeHtml(t.accent)};"></div>
            </div>
          </div>
          <div class="swatch-title">${escapeHtml(p.code)} · ${escapeHtml(p.name)}</div>
          <div class="swatch-footer">
            <div class="swatch-meta">
              <span>${escapeHtml(p.archetype)}</span>
              <span>·</span>
              <span>${escapeHtml(p.density)}</span>
            </div>
            <button type="button" class="swatch-export-btn" data-export-idx="${p.id - 1}" title="Download ${escapeHtml(getSkillFilename(p))}" aria-label="Download ${escapeHtml(getSkillFilename(p))}">⬇ SKILL</button>
          </div>
        </div>`;
      }).join('');

      galleryGrid.scrollTop = 0;

      galleryGrid.querySelectorAll('.swatch-card').forEach(card => {
        card.addEventListener('click', () => {
          renderPreset(Number(card.dataset.idx));
          galleryModal.classList.remove('open');
        });
      });

      galleryGrid.querySelectorAll('.swatch-export-btn').forEach(btn => {
        btn.addEventListener('click', e => {
          e.stopPropagation();
          exportPresetSkill(Number(btn.dataset.exportIdx));
        });
      });
    }

    function openCategoryPopup(cat) {
      const catModal = document.getElementById('gallery-cat-modal');
      const catTitle = document.getElementById('gallery-cat-title');
      const catGrid = document.getElementById('gallery-cat-grid');
      if (!catModal || !catTitle || !catGrid) return;
      const items = cat === "All" ? PRESETS : PRESETS.filter(p => p.category === cat);
      catTitle.textContent = `${cat} (${items.length})`;
      if (!items.length) {
        catGrid.innerHTML = `<div class="gallery-empty">No matching styles found.</div>`;
      } else {
        catGrid.innerHTML = items.map(p => {
          const t = p.theme;
          const isCurr = (p.id - 1) === currentIndex;
          return `
          <div class="swatch-card ${isCurr ? 'current' : ''}" data-idx="${p.id - 1}">
            <div class="swatch-preview" style="background:${escapeHtml(t.bg)};border-color:${escapeHtml(t.border)};">
              <span style="font-family:${escapeHtml(t.fontHead)};color:${escapeHtml(t.text)};font-weight:800;font-size:15px;">4.82</span>
              <div class="swatch-bars">
                <div class="swatch-bar" style="height:10px;background:${escapeHtml(t.muted)};"></div>
                <div class="swatch-bar" style="height:16px;background:${escapeHtml(t.accent2)};"></div>
                <div class="swatch-bar" style="height:24px;background:${escapeHtml(t.accent)};"></div>
              </div>
            </div>
            <div class="swatch-title">${escapeHtml(p.code)} · ${escapeHtml(p.name)}</div>
            <div class="swatch-footer">
              <button type="button" class="swatch-export-btn" data-export-idx="${p.id - 1}" title="Download ${escapeHtml(getSkillFilename(p))}" aria-label="Download ${escapeHtml(getSkillFilename(p))}">⬇ SKILL</button>
            </div>
          </div>`;
        }).join('');
        catGrid.scrollTop = 0;
        catGrid.querySelectorAll('.swatch-card').forEach(card => {
          card.addEventListener('click', () => {
            renderPreset(Number(card.dataset.idx));
            closeCategoryPopup();
            galleryModal.classList.remove('open');
          });
        });
        catGrid.querySelectorAll('.swatch-export-btn').forEach(btn => {
          btn.addEventListener('click', e => {
            e.stopPropagation();
            exportPresetSkill(Number(btn.dataset.exportIdx));
          });
        });
      }
      catModal.classList.add('open');
    }

    function closeCategoryPopup() {
      const catModal = document.getElementById('gallery-cat-modal');
      if (catModal) catModal.classList.remove('open');
      const catSel = document.getElementById('gallery-cat-select');
      if (catSel) catSel.value = '';
    }

    function initGalleryCats() {
      const cats = ["All", ...new Set(PRESETS.map(p => p.category))];
      galleryCats.innerHTML = cats.map(c =>
        `<button class="cat-pill ${c==='All'?'active':''}" data-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>`
      ).join('') +
      `<select id="gallery-cat-select" class="chrome-select gallery-cat-select" aria-label="Select category to browse designs">` +
      `<option value="" selected disabled>Select Category...</option>` +
      cats.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('') +
      `</select>`;
      galleryCats.querySelectorAll('.cat-pill').forEach(btn => {
        btn.addEventListener('click', () => {
          activeGalleryCat = btn.dataset.cat;
          galleryPage = 0;
          galleryCats.querySelectorAll('.cat-pill').forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          renderGallery();
        });
      });
      const catSel = document.getElementById('gallery-cat-select');
      if (catSel) {
        catSel.addEventListener('change', () => {
          if (catSel.value) openCategoryPopup(catSel.value);
        });
      }
      const closeCatBtn = document.getElementById('btn-close-cat-modal');
      if (closeCatBtn) closeCatBtn.addEventListener('click', closeCategoryPopup);
      const catModal = document.getElementById('gallery-cat-modal');
      if (catModal) catModal.addEventListener('click', e => { if (e.target === catModal) closeCategoryPopup(); });
    }

    let draftGlobalColors = { ...COLOR_STYLES[0].colors };
    const galleryColorInputs = {};

    function syncGalleryColorSwatches() {
      COLOR_TOKENS.forEach(tok => {
        const ctrl = galleryColorInputs[tok.key];
        if (!ctrl) return;
        const val = draftGlobalColors[tok.key] || '#000000';
        const hex = toHexColor(val);
        ctrl.dot.style.background = val;
        if (ctrl.input.value !== hex) ctrl.input.value = hex;
        ctrl.label.title = `${tok.label}: ${val} (click to edit)`;
      });
    }

    function applyColorStyleToAll(colors, labelText) {
      PRESETS.forEach(p => {
        COLOR_TOKENS.forEach(tok => {
          if (colors[tok.key]) p.theme[tok.key] = colors[tok.key];
        });
      });
      renderPreset(currentIndex, false);
      renderGallery();
      showExportToast(`Applied "${labelText}" color style to all ${PRESETS.length} dashboards`);
    }

    function initGalleryColorBar() {
      const removeStyleBtn = document.getElementById('btn-remove-style');
      function refreshColorStyleSelect(selectedId) {
        galleryColorStyleEl.innerHTML = '';
        COLOR_STYLES.forEach(st => {
          const opt = document.createElement('option');
          opt.value = st.id;
          opt.textContent = st.label;
          galleryColorStyleEl.appendChild(opt);
        });
        const customOpt = document.createElement('option');
        customOpt.value = 'custom';
        customOpt.textContent = 'Custom Palette';
        galleryColorStyleEl.appendChild(customOpt);
        galleryColorStyleEl.value = selectedId || (COLOR_STYLES[0] ? COLOR_STYLES[0].id : 'custom');
        if (removeStyleBtn) {
          removeStyleBtn.disabled = galleryColorStyleEl.value === 'custom' || COLOR_STYLES.length <= 1;
        }
      }

      refreshColorStyleSelect(COLOR_STYLES[0].id);

      galleryColorSwatchesEl.innerHTML = '';
      COLOR_TOKENS.forEach(tok => {
        const label = document.createElement('label');
        label.className = 'color-chip';

        const dot = document.createElement('span');
        dot.className = 'color-chip-dot';

        const text = document.createElement('span');
        text.className = 'color-chip-label label-desktop';
        text.textContent = tok.short;

        const fullText = document.createElement('span');
        fullText.className = 'color-chip-label label-mobile';
        fullText.textContent = tok.label;

        const input = document.createElement('input');
        input.type = 'color';
        input.className = 'color-chip-input';
        input.setAttribute('aria-label', `Global ${tok.label} color`);
        input.addEventListener('input', e => {
          draftGlobalColors[tok.key] = e.target.value;
          galleryColorStyleEl.value = 'custom';
          if (removeStyleBtn) removeStyleBtn.disabled = true;
          syncGalleryColorSwatches();
        });

        label.append(dot, text, fullText, input);
        galleryColorSwatchesEl.appendChild(label);
        galleryColorInputs[tok.key] = { label, dot, input };
      });

      galleryColorStyleEl.addEventListener('change', () => {
        const found = COLOR_STYLES.find(s => s.id === galleryColorStyleEl.value);
        if (found) {
          draftGlobalColors = { ...found.colors };
          syncGalleryColorSwatches();
        }
        if (removeStyleBtn) {
          removeStyleBtn.disabled = !found || COLOR_STYLES.length <= 1;
        }
      });

      document.getElementById('btn-apply-all-colors').addEventListener('click', () => {
        const selOpt = galleryColorStyleEl.options[galleryColorStyleEl.selectedIndex];
        applyColorStyleToAll(draftGlobalColors, selOpt ? selOpt.textContent : 'Custom');
      });

      document.getElementById('btn-copy-current-all').addEventListener('click', () => {
        const t = PRESETS[currentIndex].theme;
        COLOR_TOKENS.forEach(tok => { draftGlobalColors[tok.key] = toHexColor(t[tok.key]); });
        galleryColorStyleEl.value = 'custom';
        if (removeStyleBtn) removeStyleBtn.disabled = true;
        syncGalleryColorSwatches();
      });

      document.getElementById('btn-add-style').addEventListener('click', async () => {
        const rawName = await window.RCDialog.prompt('Name for the new color style:', '', { title: 'New Color Style', okText: 'Add' });
        if (rawName === null) return;
        const name = rawName.trim();
        if (!name) return;
        const baseId = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'style';
        const id = COLOR_STYLES.some(s => s.id === baseId) ? `${baseId}-${Date.now()}` : baseId;
        COLOR_STYLES.push({ id, label: name, colors: { ...draftGlobalColors } });
        refreshColorStyleSelect(id);
        showExportToast(`Added style "${name}"`);
      });

      removeStyleBtn.addEventListener('click', () => {
        const idx = COLOR_STYLES.findIndex(s => s.id === galleryColorStyleEl.value);
        if (idx === -1 || COLOR_STYLES.length <= 1) return;
        const removed = COLOR_STYLES.splice(idx, 1)[0];
        const next = COLOR_STYLES[Math.min(idx, COLOR_STYLES.length - 1)];
        draftGlobalColors = { ...next.colors };
        refreshColorStyleSelect(next.id);
        syncGalleryColorSwatches();
        showExportToast(`Removed style "${removed.label}"`);
      });

      document.getElementById('btn-reset-all-colors').addEventListener('click', () => {
        resetAllPresetColors();
        renderPreset(currentIndex, false);
        renderGallery();
        showExportToast(`Restored original colors for all ${PRESETS.length} dashboards`);
      });

      syncGalleryColorSwatches();
    }

    // Event Listeners
    selectEl.addEventListener('change', e => renderPreset(Number(e.target.value)));
    document.getElementById('btn-prev').addEventListener('click', () => renderPreset(currentIndex - 1));
    document.getElementById('btn-next').addEventListener('click', () => renderPreset(currentIndex + 1));
    document.getElementById('btn-random').addEventListener('click', () => {
      let r = Math.floor(Math.random() * PRESETS.length);
      if (r === currentIndex) r = (r + 1) % PRESETS.length;
      renderPreset(r);
      stage.scrollTop = 0;
      window.scrollTo(0, 0);
    });
    undoBtn.addEventListener('click', undoLastView);
    fitBtn.addEventListener('click', () => {
      autoFit = !autoFit;
      scheduleFit();
    });
    document.getElementById('btn-gallery').addEventListener('click', () => {
      const filtered = getFilteredGalleryPresets();
      const currPos = filtered.findIndex(p => (p.id - 1) === currentIndex);
      galleryPage = currPos >= 0 ? Math.floor(currPos / GALLERY_PAGE_SIZE) : 0;
      galleryModal.classList.add('open');
      renderGallery();
      if (!isMobileViewport()) gallerySearch.focus();
    });
    if (galleryPrevBtn) galleryPrevBtn.addEventListener('click', () => {
      if (galleryPage > 0) {
        galleryPage -= 1;
        renderGallery();
      }
    });
    if (galleryNextBtn) galleryNextBtn.addEventListener('click', () => {
      galleryPage += 1;
      renderGallery();
    });
    document.getElementById('btn-export-skill').addEventListener('click', () => exportPresetSkill(currentIndex));
    document.getElementById('btn-mobile-random').addEventListener('click', () => document.getElementById('btn-random').click());
    if (mobileUndoBtn) mobileUndoBtn.addEventListener('click', undoLastView);
    document.getElementById('btn-mobile-gallery').addEventListener('click', () => document.getElementById('btn-gallery').click());
    if (mobileExportBtn) mobileExportBtn.addEventListener('click', () => exportPresetSkill(currentIndex));
    if (mobilePaletteBtn) mobilePaletteBtn.addEventListener('click', openPaletteModal);
    document.getElementById('btn-download-all-skill').addEventListener('click', exportAllPresetsSkill);
    document.getElementById('btn-close-gallery').addEventListener('click', () => galleryModal.classList.remove('open'));
    galleryModal.addEventListener('click', e => { if (e.target === galleryModal) galleryModal.classList.remove('open'); });
    gallerySearch.addEventListener('input', () => {
      galleryPage = 0;
      renderGallery();
    });

    document.getElementById('btn-hide').addEventListener('click', () => {
      explorerChrome.classList.add('hidden-bar');
      floatingConsole.classList.add('hidden-bar');
      restoreBtn.classList.add('visible');
      scheduleFit();
    });
    restoreBtn.addEventListener('click', () => {
      explorerChrome.classList.remove('hidden-bar');
      floatingConsole.classList.remove('hidden-bar');
      restoreBtn.classList.remove('visible');
      scheduleFit();
    });

    // Draggable Floating Console
    let consoleCustomPos = false;
    function clampFloatingConsole() {
      if (!consoleCustomPos || floatingConsole.classList.contains('hidden-bar')) return;
      const rect = floatingConsole.getBoundingClientRect();
      const maxX = Math.max(8, window.innerWidth - rect.width - 8);
      const maxY = Math.max(8, window.innerHeight - rect.height - 8);
      const nextX = Math.min(Math.max(8, rect.left), maxX);
      const nextY = Math.min(Math.max(8, rect.top), maxY);
      floatingConsole.style.left = `${nextX}px`;
      floatingConsole.style.top = `${nextY}px`;
    }

    if (consoleHandle) {
      let dragState = null;

      consoleHandle.addEventListener('pointerdown', e => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        const rect = floatingConsole.getBoundingClientRect();
        consoleCustomPos = true;
        floatingConsole.style.left = `${rect.left}px`;
        floatingConsole.style.top = `${rect.top}px`;
        floatingConsole.style.bottom = 'auto';
        floatingConsole.style.transform = 'none';
        floatingConsole.classList.add('dragging');
        consoleHandle.setPointerCapture(e.pointerId);
        dragState = {
          pointerId: e.pointerId,
          offsetX: e.clientX - rect.left,
          offsetY: e.clientY - rect.top,
          width: rect.width,
          height: rect.height
        };
      });

      consoleHandle.addEventListener('pointermove', e => {
        if (!dragState || e.pointerId !== dragState.pointerId) return;
        const maxX = Math.max(8, window.innerWidth - dragState.width - 8);
        const maxY = Math.max(8, window.innerHeight - dragState.height - 8);
        const nextX = Math.min(Math.max(8, e.clientX - dragState.offsetX), maxX);
        const nextY = Math.min(Math.max(8, e.clientY - dragState.offsetY), maxY);
        floatingConsole.style.left = `${nextX}px`;
        floatingConsole.style.top = `${nextY}px`;
      });

      const endDrag = e => {
        if (!dragState || e.pointerId !== dragState.pointerId) return;
        floatingConsole.classList.remove('dragging');
        if (consoleHandle.hasPointerCapture(e.pointerId)) {
          consoleHandle.releasePointerCapture(e.pointerId);
        }
        dragState = null;
      };

      consoleHandle.addEventListener('pointerup', endDrag);
      consoleHandle.addEventListener('pointercancel', endDrag);

      consoleHandle.addEventListener('dblclick', () => {
        consoleCustomPos = false;
        floatingConsole.style.left = '';
        floatingConsole.style.top = '';
        floatingConsole.style.bottom = '';
        floatingConsole.style.transform = '';
      });
    }

    window.addEventListener('resize', () => {
      clampFloatingConsole();
      scheduleFit();
    });
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(scheduleFit).observe(explorerChrome);
    }

    // Keyboard Shortcuts
    document.addEventListener('keydown', e => {
      if (paletteModal.classList.contains('open')) {
        if (e.key === 'Escape') closePaletteModal();
        return;
      }
      const catModal = document.getElementById('gallery-cat-modal');
      if (catModal && catModal.classList.contains('open')) {
        if (e.key === 'Escape') closeCategoryPopup();
        return;
      }
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') {
        if (e.key === 'Escape') { closeCategoryPopup(); galleryModal.classList.remove('open'); }
        return;
      }
      if (galleryModal.classList.contains('open')) {
        if (e.key === 'Escape') galleryModal.classList.remove('open');
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'ArrowRight') renderPreset(currentIndex + 1);
      else if (e.key === 'ArrowLeft') renderPreset(currentIndex - 1);
      else if (e.key.toLowerCase() === 'r') document.getElementById('btn-random').click();
      else if (e.key.toLowerCase() === 'z') undoLastView();
      else if (e.key.toLowerCase() === 'a') document.getElementById('btn-gallery').click();
      else if (e.key.toLowerCase() === 'e') exportPresetSkill(currentIndex);
      else if (e.key.toLowerCase() === 'f') fitBtn.click();
      else if (e.key === 'Escape') galleryModal.classList.remove('open');
    });

    // Boot
    window.addEventListener('DOMContentLoaded', () => {
      initDropdown();
      initChromePalette();
      initGalleryCats();
      initGalleryColorBar();
      renderPreset(0);
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(scheduleFit);
      }
    });
    })();
  
