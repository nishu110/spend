/* Zero-dependency responsive SVG charts for SpendWise */
(function (global) {
  const Calc = global.SpendWiseCalc;

  const CATEGORY_COLORS = {
    Food: '#10b981',
    Travel: '#38bdf8',
    Shopping: '#a78bfa',
    Education: '#f59e0b',
    Bills: '#fb7185',
    Entertainment: '#2dd4bf',
    Health: '#60a5fa',
    Other: '#94a3b8',
  };

  function escapeXml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderIncomeExpenseBarChart(series, currency) {
    if (!series || series.length === 0 || series.every((d) => d.income === 0 && d.expenses === 0)) {
      return `<div class="empty-state"><p class="text-muted text-sm">Add income or expenses to display the monthly comparison chart.</p></div>`;
    }

    const width = 560;
    const height = 225;
    const pad = { top: 18, right: 16, bottom: 32, left: 54 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const maxVal = Math.max(1000, ...series.map((d) => Math.max(d.income, d.expenses)));
    const groupW = plotW / series.length;
    const barW = Math.min(20, groupW * 0.28);

    const gridLines = [0, 0.25, 0.5, 0.75, 1]
      .map((ratio) => {
        const y = pad.top + plotH - ratio * plotH;
        const val = Math.round(maxVal * ratio);
        const label = Calc.formatCurrency(val, currency, { compact: true });
        return `
          <line x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}" stroke="currentColor" stroke-opacity="0.09" />
          <text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" fill="var(--text-secondary)" font-size="10">${escapeXml(label)}</text>
        `;
      })
      .join('');

    const bars = series
      .map((pt, idx) => {
        const cx = pad.left + idx * groupW + groupW / 2;
        const incH = (pt.income / maxVal) * plotH;
        const expH = (pt.expenses / maxVal) * plotH;
        const incY = pad.top + plotH - incH;
        const expY = pad.top + plotH - expH;

        return `
          <g>
            <rect x="${cx - barW - 2}" y="${incY}" width="${barW}" height="${Math.max(2, incH)}" rx="4" fill="#10b981">
              <title>${escapeXml(pt.label)} Income: ${escapeXml(Calc.formatCurrency(pt.income, currency))}</title>
            </rect>
            <rect x="${cx + 2}" y="${expY}" width="${barW}" height="${Math.max(2, expH)}" rx="4" fill="#38bdf8">
              <title>${escapeXml(pt.label)} Expenses: ${escapeXml(Calc.formatCurrency(pt.expenses, currency))}</title>
            </rect>
            <text x="${cx}" y="${height - 10}" text-anchor="middle" fill="var(--text-secondary)" font-size="11">${escapeXml(pt.label)}</text>
          </g>
        `;
      })
      .join('');

    return `
      <svg viewBox="0 0 ${width} ${height}" width="100%" height="225" role="img" aria-label="Monthly Income vs Expenses Chart">
        ${gridLines}
        ${bars}
      </svg>
      <div class="chart-legend">
        <span class="legend-item"><span class="legend-dot" style="background:#10b981"></span>Income</span>
        <span class="legend-item"><span class="legend-dot" style="background:#38bdf8"></span>Expenses</span>
      </div>
    `;
  }

  function renderExpenseDonutChart(categoryStatuses, currency) {
    const active = (categoryStatuses || []).filter((c) => c.spent > 0);
    const total = active.reduce((s, c) => s + c.spent, 0);

    if (total <= 0) {
      return `<div class="empty-state"><p class="text-muted text-sm">No expenses recorded for this month yet.</p></div>`;
    }

    const size = 210;
    const cx = size / 2;
    const cy = size / 2;
    const radius = 74;
    const strokeWidth = 24;
    const circumference = 2 * Math.PI * radius;

    let offset = 0;
    const slices = active
      .map((item) => {
        const fraction = item.spent / total;
        const dash = fraction * circumference;
        const color = CATEGORY_COLORS[item.category] || '#94a3b8';
        const el = `
          <circle
            cx="${cx}" cy="${cy}" r="${radius}"
            fill="transparent"
            stroke="${color}"
            stroke-width="${strokeWidth}"
            stroke-dasharray="${dash} ${circumference - dash}"
            stroke-dashoffset="${-offset}"
            transform="rotate(-90 ${cx} ${cy})"
          >
            <title>${escapeXml(item.category)}: ${escapeXml(Calc.formatCurrency(item.spent, currency))} (${(fraction * 100).toFixed(1)}%)</title>
          </circle>
        `;
        offset += dash;
        return el;
      })
      .join('');

    const legend = active
      .sort((a, b) => b.spent - a.spent)
      .map((item) => {
        const color = CATEGORY_COLORS[item.category] || '#94a3b8';
        const pct = ((item.spent / total) * 100).toFixed(0);
        return `
          <div class="legend-item" style="justify-content:space-between;width:100%;">
            <span class="legend-item">
              <span class="legend-dot" style="background:${color}"></span>
              <span>${escapeXml(item.category)}</span>
            </span>
            <strong class="tabular-nums text-xs">${escapeXml(Calc.formatCurrency(item.spent, currency))} (${pct}%)</strong>
          </div>
        `;
      })
      .join('');

    return `
      <div style="display:flex;flex-wrap:wrap;align-items:center;gap:18px;justify-content:center;">
        <svg viewBox="0 0 ${size} ${size}" width="195" height="195" role="img" aria-label="Expense Category Donut Chart">
          <circle cx="${cx}" cy="${cy}" r="${radius}" fill="transparent" stroke="var(--bg-elevated)" stroke-width="${strokeWidth}" />
          ${slices}
          <text x="${cx}" y="${cy - 5}" text-anchor="middle" fill="var(--text-secondary)" font-size="11">Total Spent</text>
          <text x="${cx}" y="${cy + 16}" text-anchor="middle" fill="var(--text-primary)" font-size="15" font-weight="700">${escapeXml(Calc.formatCurrency(total, currency, { compact: true }))}</text>
        </svg>
        <div style="flex:1;min-width:170px;display:flex;flex-direction:column;gap:8px;">
          ${legend}
        </div>
      </div>
    `;
  }

  function renderSpendingTrendChart(series, currency) {
    if (!series || series.length === 0 || series.every((d) => d.expenses === 0 && d.savings === 0)) {
      return `<div class="empty-state"><p class="text-muted text-sm">Not enough monthly history to render spending trend.</p></div>`;
    }

    const width = 560;
    const height = 210;
    const pad = { top: 18, right: 18, bottom: 30, left: 54 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const maxVal = Math.max(1000, ...series.map((d) => Math.max(d.expenses, d.savings)));
    const stepX = series.length > 1 ? plotW / (series.length - 1) : plotW;

    const expPoints = series.map((d, i) => ({
      x: pad.left + i * stepX,
      y: pad.top + plotH - (d.expenses / maxVal) * plotH,
      label: d.label,
      val: d.expenses,
    }));

    const savPoints = series.map((d, i) => ({
      x: pad.left + i * stepX,
      y: pad.top + plotH - (d.savings / maxVal) * plotH,
      label: d.label,
      val: d.savings,
    }));

    const expPath = expPoints.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
    const savPath = savPoints.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
    const expArea = `${expPath} L ${expPoints[expPoints.length - 1].x} ${pad.top + plotH} L ${expPoints[0].x} ${pad.top + plotH} Z`;

    const grid = [0, 0.5, 1]
      .map((r) => {
        const y = pad.top + plotH - r * plotH;
        return `
          <line x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}" stroke="currentColor" stroke-opacity="0.09" />
          <text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" fill="var(--text-secondary)" font-size="10">${escapeXml(Calc.formatCurrency(Math.round(maxVal * r), currency, { compact: true }))}</text>
        `;
      })
      .join('');

    const dots = [
      ...expPoints.map(
        (p) =>
          `<circle cx="${p.x}" cy="${p.y}" r="4" fill="#f59e0b"><title>${escapeXml(p.label)} Expenses: ${escapeXml(Calc.formatCurrency(p.val, currency))}</title></circle>`
      ),
      ...savPoints.map(
        (p) =>
          `<circle cx="${p.x}" cy="${p.y}" r="4" fill="#10b981"><title>${escapeXml(p.label)} Savings: ${escapeXml(Calc.formatCurrency(p.val, currency))}</title></circle>`
      ),
    ].join('');

    const xLabels = expPoints
      .map(
        (p) =>
          `<text x="${p.x}" y="${height - 9}" text-anchor="middle" fill="var(--text-secondary)" font-size="11">${escapeXml(p.label)}</text>`
      )
      .join('');

    return `
      <svg viewBox="0 0 ${width} ${height}" width="100%" height="210" role="img" aria-label="Monthly Spending and Savings Trend">
        <defs>
          <linearGradient id="expGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#f59e0b" stop-opacity="0.24" />
            <stop offset="100%" stop-color="#f59e0b" stop-opacity="0.01" />
          </linearGradient>
        </defs>
        ${grid}
        <path d="${expArea}" fill="url(#expGrad)" />
        <path d="${expPath}" fill="none" stroke="#f59e0b" stroke-width="2.5" stroke-linecap="round" />
        <path d="${savPath}" fill="none" stroke="#10b981" stroke-width="2.5" stroke-linecap="round" />
        ${dots}
        ${xLabels}
      </svg>
      <div class="chart-legend">
        <span class="legend-item"><span class="legend-dot" style="background:#f59e0b"></span>Monthly Expenses</span>
        <span class="legend-item"><span class="legend-dot" style="background:#10b981"></span>Monthly Savings</span>
      </div>
    `;
  }

  global.SpendWiseCharts = {
    CATEGORY_COLORS,
    renderIncomeExpenseBarChart,
    renderExpenseDonutChart,
    renderSpendingTrendChart,
  };
})(window);
