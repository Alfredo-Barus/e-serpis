/**
 * Modul Grafik Vektor Interaktif (Zero-Dependency SVG)
 * Mendukung tooltip hover/sentuh, tema pemerintahan, cetak PDF tajam,
 * dan tata letak adaptif (vertikal di desktop, horizontal untuk 16 RW di mobile).
 */
(function (global) {
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function ensureTooltip(host) {
    var tip = host.querySelector('.chart-tip');
    if (!tip) {
      tip = document.createElement('div');
      tip.className = 'chart-tip';
      tip.hidden = true;
      host.appendChild(tip);
    }
    return tip;
  }

  function bindInteractions(host) {
    var tip = ensureTooltip(host);
    var items = host.querySelectorAll('[data-tip]');
    function show(el) {
      tip.innerHTML = el.getAttribute('data-tip');
      tip.hidden = false;
      var hr = host.getBoundingClientRect();
      var er = el.getBoundingClientRect();
      var left = er.left - hr.left + er.width / 2;
      var top = er.top - hr.top - 8;
      tip.style.left = Math.max(68, Math.min(hr.width - 68, left)) + 'px';
      tip.style.top = Math.max(8, top) + 'px';
    }
    function hide() { tip.hidden = true; }
    items.forEach(function (el) {
      el.addEventListener('mouseenter', function () { show(el); });
      el.addEventListener('mouseleave', hide);
      el.addEventListener('focus', function () { show(el); });
      el.addEventListener('blur', hide);
      el.addEventListener('click', function (e) {
        e.stopPropagation();
        show(el);
      });
    });
    if (!host._tipBound) {
      host._tipBound = true;
      document.addEventListener('click', function (e) {
        if (!host.contains(e.target)) hide();
      });
    }
  }

  /**
   * Grafik Tren Bulanan (batang + garis tren + garis ambang batas opsional)
   * points: [{ label, fullLabel, value, formatted, sub, isLast, isDemo }]
   */
  function renderTrendChart(host, points, opts) {
    if (!host) return;
    opts = opts || {};
    if (!points || !points.length) {
      host.innerHTML = '<p class="empty-msg">Belum ada data bulanan untuk ditampilkan pada grafik.</p>';
      return;
    }

    var isMobile = (host.clientWidth || window.innerWidth) < 560;
    var W = isMobile ? 520 : 860;
    var H = isMobile ? 250 : 270;
    var pad = { t: 26, r: 22, b: 36, l: 46 };
    var pw = W - pad.l - pad.r;
    var ph = H - pad.t - pad.b;

    var vals = points.map(function (p) { return p.value; });
    if (typeof opts.threshold === 'number') vals.push(opts.threshold);
    var rawMax = Math.max.apply(null, vals);
    var maxV = opts.isPct ? Math.min(100, Math.max(10, Math.ceil((rawMax || 10) / 10) * 10)) : Math.max(5, Math.ceil((rawMax || 5) * 1.15));
    if (opts.isPct && maxV < rawMax) maxV = Math.ceil(rawMax);

    var n = points.length;
    var slot = pw / Math.max(n, 1);
    var bw = Math.min(44, Math.max(16, slot * 0.56));

    var svg = [];
    svg.push('<svg class="vchart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(opts.ariaLabel || 'Grafik tren bulanan') + '">');

    // Gridlines (4 steps)
    for (var g = 0; g <= 4; g++) {
      var gy = pad.t + ph - (g / 4) * ph;
      var gv = (maxV * g / 4);
      var glbl = opts.isPct ? Math.round(gv) + '%' : Math.round(gv);
      svg.push('<line x1="' + pad.l + '" y1="' + gy.toFixed(1) + '" x2="' + (W - pad.r) + '" y2="' + gy.toFixed(1) + '" stroke="#E2E8F0" stroke-width="1"/>');
      svg.push('<text x="' + (pad.l - 8) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="end" font-size="11" fill="#64748B">' + esc(glbl) + '</text>');
    }

    // Threshold line
    if (typeof opts.threshold === 'number' && opts.threshold <= maxV) {
      var ty = pad.t + ph - (opts.threshold / maxV) * ph;
      svg.push('<line x1="' + pad.l + '" y1="' + ty.toFixed(1) + '" x2="' + (W - pad.r) + '" y2="' + ty.toFixed(1) + '" stroke="#C79A12" stroke-width="1.5" stroke-dasharray="5 4"/>');
      svg.push('<text x="' + (W - pad.r) + '" y="' + (ty - 5).toFixed(1) + '" text-anchor="end" font-size="10.5" font-weight="600" fill="#9A7208">' + esc(opts.thresholdLabel || 'Ambang') + '</text>');
    }

    var linePts = [];
    points.forEach(function (p, i) {
      var cx = pad.l + slot * (i + 0.5);
      var h = Math.max(2, (p.value / maxV) * ph);
      var y = pad.t + ph - h;
      var x = cx - bw / 2;
      linePts.push(cx.toFixed(1) + ',' + y.toFixed(1));
      var fill = p.isLast ? '#0B4A55' : (p.isDemo ? '#94B8BF' : '#5E9CA8');
      var tip = '<strong>' + esc(p.fullLabel) + (p.isDemo ? ' (Simulasi)' : '') + '</strong><br>' + esc(p.formatted) + (p.sub ? '<br><span>' + esc(p.sub) + '</span>' : '');
      svg.push('<g class="bar-hit" tabindex="0" data-tip="' + esc(tip) + '">');
      svg.push('<rect x="' + (cx - slot / 2).toFixed(1) + '" y="' + pad.t + '" width="' + slot.toFixed(1) + '" height="' + ph + '" fill="transparent"/>');
      svg.push('<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="3" fill="' + fill + '"/>');
      svg.push('<text x="' + cx.toFixed(1) + '" y="' + (y - 6).toFixed(1) + '" text-anchor="middle" font-size="11" font-weight="' + (p.isLast ? '700' : '600') + '" fill="' + (p.isLast ? '#0B4A55' : '#334155') + '">' + esc(p.formatted) + '</text>');
      svg.push('<text x="' + cx.toFixed(1) + '" y="' + (H - 12) + '" text-anchor="middle" font-size="11.5" font-weight="' + (p.isLast ? '700' : '400') + '" fill="' + (p.isLast ? '#0B4A55' : '#475569') + '">' + esc(p.label) + '</text>');
      svg.push('</g>');
    });

    if (points.length > 1) {
      svg.push('<polyline fill="none" stroke="#C79A12" stroke-width="2" stroke-linejoin="round" points="' + linePts.join(' ') + '" pointer-events="none"/>');
      points.forEach(function (p, i) {
        var cx = pad.l + slot * (i + 0.5);
        var h = Math.max(2, (p.value / maxV) * ph);
        var y = pad.t + ph - h;
        svg.push('<circle cx="' + cx.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="3.5" fill="#fff" stroke="#C79A12" stroke-width="2" pointer-events="none"/>');
      });
    }

    svg.push('</svg>');
    host.innerHTML = svg.join('') + '<div class="chart-tip" hidden></div>';
    bindInteractions(host);
  }

  /**
   * Grafik Capaian Kehadiran per RW (RW 01 - RW 16)
   * Otomatis horizontal di layar kecil (< 700px) dan vertikal di desktop.
   * items: [{ rwLabel, filled, pct, measured, registered, statusColor, note }]
   */
  function renderRwChart(host, items, opts) {
    if (!host) return;
    opts = opts || {};
    if (!items || !items.length) {
      host.innerHTML = '<p class="empty-msg">Belum ada data RW terverifikasi pada periode ini.</p>';
      return;
    }

    var isMobile = (host.clientWidth || window.innerWidth) < 660;
    var svg = [];

    if (isMobile) {
      // Horizontal Bar Chart untuk kenyamanan layar HP
      var rowH = 26, padL = 52, padR = 48, padT = 10, padB = 14;
      var W = 380, H = padT + padB + items.length * rowH;
      var pw = W - padL - padR;
      svg.push('<svg class="vchart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(opts.ariaLabel || 'Grafik kehadiran per RW') + '">');
      [50, 80, 100].forEach(function (g) {
        var gx = padL + (g / 100) * pw;
        svg.push('<line x1="' + gx.toFixed(1) + '" y1="' + padT + '" x2="' + gx.toFixed(1) + '" y2="' + (H - padB) + '" stroke="' + (g === 80 ? '#C79A12' : '#E2E8F0') + '" stroke-width="1"' + (g === 80 ? ' stroke-dasharray="4 3"' : '') + '/>');
      });
      items.forEach(function (it, idx) {
        var y = padT + idx * rowH;
        var w = it.filled ? Math.max(4, Math.min(100, it.pct) / 100 * pw) : pw;
        var color = !it.filled ? '#E2E8F0' : (it.pct < 50 ? '#B42318' : (it.pct < 80 ? '#C79A12' : '#0B4A55'));
        var lblVal = it.filled ? it.pct.toFixed(1).replace('.', ',') + '%' : 'Belum';
        var tip = '<strong>' + esc(it.rwLabel) + '</strong><br>' + (it.filled ? esc(it.measured + ' dari ' + it.registered + ' (' + lblVal + ')') : 'Belum ada kiriman final');
        svg.push('<g class="bar-hit" tabindex="0" data-tip="' + esc(tip) + '">');
        svg.push('<rect x="0" y="' + y + '" width="' + W + '" height="' + rowH + '" fill="transparent"/>');
        svg.push('<text x="' + (padL - 8) + '" y="' + (y + 17) + '" text-anchor="end" font-size="11.5" font-weight="600" fill="#334155">' + esc(it.rwLabel) + '</text>');
        svg.push('<rect x="' + padL + '" y="' + (y + 5) + '" width="' + pw + '" height="15" rx="3" fill="#F1F5F9"/>');
        if (it.filled) {
          svg.push('<rect x="' + padL + '" y="' + (y + 5) + '" width="' + w.toFixed(1) + '" height="15" rx="3" fill="' + color + '"/>');
        }
        svg.push('<text x="' + (padL + pw + 6) + '" y="' + (y + 16.5) + '" font-size="11" font-weight="' + (it.filled ? '600' : '400') + '" fill="' + (it.filled ? '#1E293B' : '#94A3B8') + '">' + esc(lblVal) + '</text>');
        svg.push('</g>');
      });
      svg.push('</svg>');
    } else {
      // Vertical Bar Chart 16 RW untuk Desktop
      var W = 860, H = 240;
      var pad = { t: 22, r: 16, b: 36, l: 42 };
      var pw = W - pad.l - pad.r;
      var ph = H - pad.t - pad.b;
      var slot = pw / items.length;
      var bw = Math.min(30, slot * 0.62);

      svg.push('<svg class="vchart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(opts.ariaLabel || 'Grafik kehadiran per RW') + '">');
      [0, 25, 50, 75, 100].forEach(function (g) {
        var gy = pad.t + ph - (g / 100) * ph;
        svg.push('<line x1="' + pad.l + '" y1="' + gy.toFixed(1) + '" x2="' + (W - pad.r) + '" y2="' + gy.toFixed(1) + '" stroke="#E2E8F0" stroke-width="1"/>');
        svg.push('<text x="' + (pad.l - 8) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="end" font-size="11" fill="#64748B">' + g + '%</text>');
      });
      var ty = pad.t + ph - (80 / 100) * ph;
      svg.push('<line x1="' + pad.l + '" y1="' + ty.toFixed(1) + '" x2="' + (W - pad.r) + '" y2="' + ty.toFixed(1) + '" stroke="#C79A12" stroke-width="1.5" stroke-dasharray="5 4"/>');
      svg.push('<text x="' + (W - pad.r) + '" y="' + (ty - 5).toFixed(1) + '" text-anchor="end" font-size="10.5" font-weight="600" fill="#9A7208">Target 80%</text>');

      items.forEach(function (it, i) {
        var cx = pad.l + slot * (i + 0.5);
        var x = cx - bw / 2;
        var pctClamped = Math.min(100, Math.max(0, it.pct || 0));
        var h = it.filled ? Math.max(4, (pctClamped / 100) * ph) : 8;
        var y = pad.t + ph - h;
        var color = !it.filled ? '#E2E8F0' : (it.pct < 50 ? '#B42318' : (it.pct < 80 ? '#C79A12' : '#0B4A55'));
        var lblVal = it.filled ? it.pct.toFixed(1).replace('.', ',') + '%' : 'Belum';
        var tip = '<strong>' + esc(it.rwLabel) + '</strong><br>' + (it.filled ? esc(it.measured + ' dari ' + it.registered + ' (' + lblVal + ')') : 'Belum ada kiriman final');
        svg.push('<g class="bar-hit" tabindex="0" data-tip="' + esc(tip) + '">');
        svg.push('<rect x="' + (cx - slot / 2).toFixed(1) + '" y="' + pad.t + '" width="' + slot.toFixed(1) + '" height="' + ph + '" fill="transparent"/>');
        svg.push('<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="3" fill="' + color + '"/>');
        if (it.filled) {
          svg.push('<text x="' + cx.toFixed(1) + '" y="' + (y - 5).toFixed(1) + '" text-anchor="middle" font-size="10" font-weight="600" fill="#334155">' + Math.round(it.pct) + '%</text>');
        }
        svg.push('<text x="' + cx.toFixed(1) + '" y="' + (H - 12) + '" text-anchor="middle" font-size="11" font-weight="600" fill="' + (it.filled ? '#334155' : '#94A3B8') + '">' + esc(it.rwLabel.replace('RW ', '')) + '</text>');
        svg.push('</g>');
      });
      svg.push('</svg>');
    }

    host.innerHTML = svg.join('') + '<div class="chart-tip" hidden></div>';
    bindInteractions(host);
  }

  global.PortalCharts = {
    renderTrendChart: renderTrendChart,
    renderRwChart: renderRwChart
  };
})(window);
