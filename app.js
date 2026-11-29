/* SpendWise Main Application Controller — Vanilla JavaScript */
(function (global) {
  const Calc = global.SpendWiseCalc;
  const Data = global.SpendWiseData;
  const Charts = global.SpendWiseCharts;
  const Storage = global.SpendWiseStorage;
  const FB = global.SpendWiseFirebase;
  const AI = global.SpendWiseAI;
  const { icon } = global.SpendWiseIcons;

  const ROUTES = [
    { id: 'dashboard', label: 'Dashboard', icon: 'layoutDashboard', subtitle: 'Monthly financial overview & status' },
    { id: 'transactions', label: 'Transactions', icon: 'arrowLeftRight', subtitle: 'Track income, expenses, filters & CSV' },
    { id: 'planner', label: 'Purchase Planner', icon: 'shoppingBag', subtitle: 'Buy Now vs Save First affordability engine' },
    { id: 'alternatives', label: 'Price Alternatives', icon: 'sliders', subtitle: 'Compare Budget, Mid-Range & Premium tiers' },
    { id: 'goals', label: 'Savings Goals', icon: 'target', subtitle: 'Goal milestones, contributions & timelines' },
    { id: 'insights', label: 'Spending Insights', icon: 'barChart', subtitle: 'Data-driven patterns & monthly budgets' },
    { id: 'settings', label: 'Settings', icon: 'settings', subtitle: 'Currency, reserves, theme, Firebase & reset' },
  ];

  const appState = {
    uid: 'demo-user',
    user: null, // null in local demo mode, Firebase user object when signed in
    route: 'dashboard',
    selectedMonth: Calc.getCurrentMonthKey(),
    globalSearch: '',
    data: Storage.loadState('demo-user'),
    txFilters: {
      search: '',
      type: 'all',
      category: 'all',
      date: '',
      sortBy: 'date-desc',
    },
    plannerCompare: {
      aId: '',
      bId: '',
      oppPurchaseId: '',
      customOppAmount: 2000,
    },
    alternativesState: {
      categoryId: 'shoes',
      budget: 1500,
    },
    aiMessages: [
      {
        role: 'assistant',
        text: 'Hi! I am SpendWise AI. Ask me about your monthly spending, whether you can afford a planned purchase, or which category to trim to hit a savings goal.',
      },
    ],
    aiBusy: false,
  };

  /* ================= Utilities ================= */
  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function uidGen(prefix = 'id') {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }

  function getActiveBudget(monthKey = appState.selectedMonth) {
    const existing = appState.data.budgets[monthKey];
    if (existing) return existing;
    return {
      month: monthKey,
      warningThreshold: appState.data.settings.defaultWarningThreshold || 80,
      categories: Calc.createEmptyCategoryBudgets(0),
    };
  }

  function persistState() {
    Storage.saveState(appState.uid, appState.data);
  }

  function syncCloudDoc(subcollection, docId, payload) {
    if (appState.user && appState.uid !== 'demo-user') {
      FB.syncDoc(appState.uid, subcollection, docId, payload).catch((err) =>
        console.warn('Cloud sync warning:', err)
      );
    }
  }

  function removeCloudDoc(subcollection, docId) {
    if (appState.user && appState.uid !== 'demo-user') {
      FB.removeDoc(appState.uid, subcollection, docId).catch((err) =>
        console.warn('Cloud delete warning:', err)
      );
    }
  }

  function showToast(type, title, description = '') {
    const container = document.getElementById('sw-toasts');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.innerHTML = `<strong>${esc(title)}</strong>${description ? `<span class="text-xs text-muted">${esc(description)}</span>` : ''}`;
    container.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 3600);
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme === 'light' ? 'light' : 'dark');
    const btn = document.getElementById('theme-toggle-btn');
    if (btn) {
      btn.innerHTML = icon(theme === 'light' ? 'moon' : 'sun', 17);
    }
  }

  /* ================= Modals & Confirm Dialog ================= */
  function openModal(title, bodyHtml, onReady) {
    const overlay = document.getElementById('sw-modal-overlay');
    document.getElementById('sw-modal-title').textContent = title;
    const body = document.getElementById('sw-modal-body');
    body.innerHTML = bodyHtml;
    overlay.classList.remove('hidden');
    if (typeof onReady === 'function') onReady(body);
  }

  function closeModal() {
    document.getElementById('sw-modal-overlay').classList.add('hidden');
  }

  let confirmCallback = null;
  function openConfirm(title, message, onConfirm, confirmLabel = 'Confirm') {
    document.getElementById('sw-confirm-title').textContent = title;
    document.getElementById('sw-confirm-message').textContent = message;
    document.getElementById('sw-confirm-ok').textContent = confirmLabel;
    confirmCallback = onConfirm;
    document.getElementById('sw-confirm-overlay').classList.remove('hidden');
  }

  function closeConfirm() {
    confirmCallback = null;
    document.getElementById('sw-confirm-overlay').classList.add('hidden');
  }

  /* ================= Derived Context ================= */
  function getContextSnapshot() {
    const { transactions, purchases, goals, settings } = appState.data;
    const month = appState.selectedMonth;
    const budget = getActiveBudget(month);
    const currency = settings.currency || 'INR';
    const metrics = Calc.calculateMonthlyMetrics(transactions, budget, settings, month);
    const categoryStatuses = Calc.calculateCategoryBudgetStatuses(
      transactions,
      budget,
      month,
      settings.defaultWarningThreshold
    );
    const purchaseEvaluations = new Map();
    for (const p of purchases) {
      purchaseEvaluations.set(
        p.id,
        Calc.evaluatePurchase(p, metrics, categoryStatuses, currency)
      );
    }
    const insights = Calc.generateSpendingInsights(
      transactions,
      month,
      budget,
      goals,
      settings,
      currency
    );
    const trendSeries = Calc.buildMonthlyTrendSeries(transactions, month, 6);
    const alerts = categoryStatuses.filter(
      (s) => s.status === 'approaching' || s.status === 'exceeded'
    );

    return {
      month,
      budget,
      currency,
      metrics,
      categoryStatuses,
      purchaseEvaluations,
      insights,
      trendSeries,
      alerts,
    };
  }

  /* ================= Shell Rendering ================= */
  function renderShell() {
    const activeRoute = ROUTES.find((r) => r.id === appState.route) || ROUTES[0];
    const { settings, isDemoMode, bannerDismissed } = appState.data;
    const ctx = getContextSnapshot();

    // Sidebar Nav
    const navHtml = ROUTES.map((r) => {
      const badge =
        r.id === 'planner'
          ? `<span class="nav-pill">${appState.data.purchases.filter((p) => p.status === 'planned').length}</span>`
          : '';
      return `
        <a href="#${r.id}" class="nav-item ${r.id === appState.route ? 'active' : ''}" data-route="${r.id}">
          ${icon(r.icon, 17)}
          <span>${esc(r.label)}</span>
          ${badge}
        </a>
      `;
    }).join('');
    document.getElementById('sidebar-nav').innerHTML = navHtml;

    // Mobile Bottom Nav (top 5 quick routes)
    const mobileRoutes = ['dashboard', 'transactions', 'planner', 'goals', 'insights'];
    document.getElementById('mobile-bottom-nav').innerHTML = mobileRoutes
      .map((id) => {
        const r = ROUTES.find((item) => item.id === id);
        return `
          <a href="#${r.id}" class="mobile-tab ${r.id === appState.route ? 'active' : ''}" data-route="${r.id}">
            ${icon(r.icon, 17)}
            <span>${esc(r.label.split(' ')[0])}</span>
          </a>
        `;
      })
      .join('');

    // Topbar
    document.getElementById('page-title').textContent = activeRoute.label;
    document.getElementById('page-subtitle').textContent = `${activeRoute.subtitle} • ${Calc.formatMonthLabel(appState.selectedMonth)}`;
    document.getElementById('month-selector').value = appState.selectedMonth;
    document.getElementById('topbar-ai-btn').innerHTML = `${icon('sparkles', 15)} <span>SpendWise AI</span>`;

    // User Chip & Profile Pill
    const displayName = appState.user?.displayName || settings.userName || 'Student User';
    const initials = displayName
      .split(' ')
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();

    document.getElementById('sidebar-user-chip').innerHTML = `
      <span class="avatar-circle">${esc(initials || 'SW')}</span>
      <div class="user-chip-info">
        <strong>${esc(displayName)}</strong>
        <small>${appState.user ? 'Cloud Sync Active' : isDemoMode ? 'Local Demo Mode' : 'Local Workspace'}</small>
      </div>
    `;

    document.getElementById('profile-menu-btn').innerHTML = `
      <span class="avatar-circle" style="width:28px;height:28px;font-size:0.75rem;">${esc(initials || 'SW')}</span>
      <span class="hide-xs">${esc(displayName.split(' ')[0])}</span>
    `;

    // Notifications Badge & Popover
    const badgeEl = document.getElementById('notif-badge');
    if (ctx.alerts.length > 0 && settings.budgetAlertsEnabled) {
      badgeEl.textContent = String(ctx.alerts.length);
      badgeEl.classList.remove('hidden');
    } else {
      badgeEl.classList.add('hidden');
    }

    const notifPopover = document.getElementById('notifications-popover');
    notifPopover.innerHTML = `
      <div class="card-header" style="margin-bottom:8px;">
        <strong class="text-sm">Budget Alerts (${Calc.formatShortMonthLabel(ctx.month)})</strong>
      </div>
      ${
        ctx.alerts.length === 0
          ? `<p class="text-xs text-muted">All budgeted categories are within safe limits for ${esc(Calc.formatMonthLabel(ctx.month))}.</p>`
          : `<div class="list-stack">${ctx.alerts
              .map(
                (a) => `
              <div class="list-row" style="padding:8px 10px;">
                <div>
                  <strong class="text-xs">${esc(a.category)}</strong>
                  <div class="text-xs text-muted">${a.percentUsed.toFixed(0)}% used</div>
                </div>
                <span class="badge ${a.status === 'exceeded' ? 'badge-red' : 'badge-amber'}">
                  ${a.status === 'exceeded' ? 'Exceeded' : 'Approaching'}
                </span>
              </div>`
              )
              .join('')}</div>`
      }
    `;

    // Profile Popover
    document.getElementById('profile-popover').innerHTML = `
      <div style="padding-bottom:10px;border-bottom:1px solid var(--border-subtle);margin-bottom:8px;">
        <strong class="text-sm">${esc(displayName)}</strong>
        <div class="text-xs text-muted">${esc(appState.user?.email || settings.userSubtitle)}</div>
      </div>
      <div class="list-stack" style="gap:6px;">
        <button class="btn btn-outline btn-sm btn-full" type="button" data-action="go-settings">Open Settings</button>
        <button class="btn btn-outline btn-sm btn-full" type="button" data-action="export-csv">Export CSV</button>
        ${
          appState.user
            ? `<button class="btn btn-danger btn-sm btn-full" type="button" data-action="google-signout">Sign Out</button>`
            : `<button class="btn btn-primary btn-sm btn-full" type="button" data-action="reset-demo-quick">Reset Demo Data</button>`
        }
      </div>
    `;

    // Demo Banner
    const demoBanner = document.getElementById('demo-banner');
    if (isDemoMode && !bannerDismissed && !appState.user) {
      demoBanner.classList.remove('hidden');
      demoBanner.innerHTML = `
        <div>
          <strong>Demo Mode Active:</strong> Showing sample student data for <strong>${esc(settings.userName)}</strong>. All changes save automatically in your browser.
        </div>
        <div class="demo-banner-actions">
          <button class="btn btn-outline btn-sm" type="button" data-action="reset-demo-quick">Reset Demo</button>
          <button class="btn btn-ghost btn-sm" type="button" data-action="dismiss-banner">Dismiss</button>
        </div>
      `;
    } else {
      demoBanner.classList.add('hidden');
    }

    applyTheme(settings.theme);
  }

  /* ================= Page 1: Dashboard ================= */
  function renderDashboard(ctx) {
    const { metrics, currency, categoryStatuses, trendSeries } = ctx;
    const { transactions, goals, purchases, settings } = appState.data;
    const monthTxs = Calc.getTransactionsForMonth(transactions, ctx.month)
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 5);
    const activeGoals = goals.slice(0, 3);
    const upcomingPurchases = purchases.filter((p) => p.status === 'planned').slice(0, 3);
    const budgetedCats = categoryStatuses.filter((c) => c.limit > 0);

    return `
      <section class="card" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:14px;">
        <div>
          <span class="badge badge-green" style="margin-bottom:6px;">${esc(Calc.formatMonthLabel(ctx.month))}</span>
          <h2 style="font-size:1.35rem;">${esc(Calc.getTimeGreeting())}, ${esc(settings.userName.split(' ')[0])}</h2>
          <p class="text-sm text-muted" style="margin-top:4px;">
            Affordable spending margin is <strong class="text-green tabular-nums">${esc(Calc.formatCurrency(metrics.affordableSpendingBalance, currency))}</strong> after ${esc(Calc.formatCurrency(metrics.protectedSavings, currency))} protected savings &amp; ${esc(Calc.formatCurrency(metrics.reservedBudget, currency))} reserved budgets.
          </p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-primary btn-sm" type="button" data-action="new-transaction">${icon('plus', 15)} Add Transaction</button>
          <button class="btn btn-outline btn-sm" type="button" data-action="new-purchase">${icon('shoppingBag', 15)} Plan Purchase</button>
        </div>
      </section>

      <section class="metrics-grid">
        <div class="metric-card">
          <div class="metric-top"><span>Monthly Income</span>${icon('trendingUp', 16)}</div>
          <div class="metric-value text-green">${esc(Calc.formatCurrency(metrics.totalIncome, currency))}</div>
          <div class="metric-foot">Target: ${esc(Calc.formatCurrency(settings.monthlyIncomeTarget, currency))}</div>
        </div>
        <div class="metric-card">
          <div class="metric-top"><span>Monthly Expenses</span>${icon('trendingDown', 16)}</div>
          <div class="metric-value">${esc(Calc.formatCurrency(metrics.totalExpenses, currency))}</div>
          <div class="metric-foot">${Calc.getTransactionsForMonth(transactions, ctx.month).filter((t) => t.type === 'expense').length} expense entries</div>
        </div>
        <div class="metric-card">
          <div class="metric-top"><span>Available Balance</span>${icon('wallet', 16)}</div>
          <div class="metric-value ${metrics.availableBalance < 0 ? 'text-red' : ''}">${esc(Calc.formatCurrency(metrics.availableBalance, currency))}</div>
          <div class="metric-foot">Total income minus expenses</div>
        </div>
        <div class="metric-card">
          <div class="metric-top"><span>Savings &amp; Rate</span>${icon('shield', 16)}</div>
          <div class="metric-value text-green">${esc(Calc.formatCurrency(metrics.savingsAmount, currency))}</div>
          <div class="metric-foot">${metrics.savingsRate.toFixed(1)}% of monthly income</div>
        </div>
        <div class="metric-card">
          <div class="metric-top"><span>Budget Utilization</span>${icon('barChart', 16)}</div>
          <div class="metric-value ${metrics.budgetUtilization > 100 ? 'text-red' : metrics.budgetUtilization >= 80 ? 'text-amber' : ''}">${metrics.budgetUtilization.toFixed(1)}%</div>
          <div class="metric-foot">Limit: ${esc(Calc.formatCurrency(metrics.totalBudgetLimit, currency))}</div>
        </div>
      </section>

      <section class="grid-asymmetric">
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Monthly Income vs Expenses</h3>
              <p class="card-subtitle">6-month cashflow comparison ending ${esc(Calc.formatShortMonthLabel(ctx.month))}</p>
            </div>
          </div>
          <div class="chart-box">${Charts.renderIncomeExpenseBarChart(trendSeries, currency)}</div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Expense Breakdown</h3>
              <p class="card-subtitle">Category share for ${esc(Calc.formatMonthLabel(ctx.month))}</p>
            </div>
          </div>
          <div class="chart-box">${Charts.renderExpenseDonutChart(categoryStatuses, currency)}</div>
        </div>
      </section>

      <section class="grid-asymmetric">
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Monthly Spending &amp; Savings Trend</h3>
              <p class="card-subtitle">Track how expenses and retained savings evolve over time</p>
            </div>
          </div>
          <div class="chart-box">${Charts.renderSpendingTrendChart(trendSeries, currency)}</div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Budget Status Indicators</h3>
              <p class="card-subtitle">Warning alert at ${ctx.budget.warningThreshold}%</p>
            </div>
            <button class="btn btn-outline btn-sm" type="button" data-action="edit-budgets">Edit Limits</button>
          </div>
          ${
            budgetedCats.length === 0
              ? `<div class="empty-state"><p class="text-sm text-muted">No monthly category limits configured yet.</p><button class="btn btn-primary btn-sm" type="button" data-action="edit-budgets">Set Monthly Budget</button></div>`
              : `<div class="list-stack">
                  ${budgetedCats
                    .slice(0, 6)
                    .map((c) => {
                      const fillClass =
                        c.status === 'exceeded'
                          ? 'danger'
                          : c.status === 'approaching'
                            ? 'warning'
                            : '';
                      const badgeClass =
                        c.status === 'exceeded'
                          ? 'badge-red'
                          : c.status === 'approaching'
                            ? 'badge-amber'
                            : 'badge-green';
                      return `
                        <div>
                          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;">
                            <span class="text-sm" style="font-weight:600;">${esc(c.category)}</span>
                            <span class="text-xs tabular-nums">
                              ${esc(Calc.formatCurrency(c.spent, currency))} / ${esc(Calc.formatCurrency(c.limit, currency))}
                              <span class="badge ${badgeClass}" style="margin-left:6px;">${c.percentUsed.toFixed(0)}%</span>
                            </span>
                          </div>
                          <div class="progress-track"><div class="progress-fill ${fillClass}" style="width:${Math.min(100, c.percentUsed)}%"></div></div>
                        </div>
                      `;
                    })
                    .join('')}
                </div>`
          }
        </div>
      </section>

      <section class="grid-3">
        <div class="card">
          <div class="card-header">
            <div><h3 class="card-title">Recent Transactions</h3></div>
            <a href="#transactions" class="btn btn-ghost btn-sm" data-route="transactions">View all</a>
          </div>
          ${
            monthTxs.length === 0
              ? `<div class="empty-state"><p class="text-sm text-muted">No transactions in ${esc(Calc.formatMonthLabel(ctx.month))}.</p></div>`
              : `<div class="list-stack">
                  ${monthTxs
                    .map(
                      (t) => `
                    <div class="list-row">
                      <div style="min-width:0;">
                        <strong class="text-sm" style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(t.title)}</strong>
                        <span class="text-xs text-muted">${esc(t.category)} • ${esc(Calc.formatDisplayDate(t.date))}</span>
                      </div>
                      <strong class="tabular-nums text-sm ${t.type === 'income' ? 'text-green' : ''}">
                        ${t.type === 'income' ? '+' : '-'}${esc(Calc.formatCurrency(t.amount, currency))}
                      </strong>
                    </div>`
                    )
                    .join('')}
                </div>`
          }
        </div>

        <div class="card">
          <div class="card-header">
            <div><h3 class="card-title">Active Savings Goals</h3></div>
            <a href="#goals" class="btn btn-ghost btn-sm" data-route="goals">Manage</a>
          </div>
          ${
            activeGoals.length === 0
              ? `<div class="empty-state"><p class="text-sm text-muted">No savings goals yet.</p></div>`
              : `<div class="list-stack">
                  ${activeGoals
                    .map((g) => {
                      const ev = Calc.evaluateSavingsGoal(g, metrics.savingsAmount);
                      return `
                        <div class="list-row" style="flex-direction:column;align-items:stretch;gap:7px;">
                          <div style="display:flex;justify-content:space-between;gap:8px;">
                            <strong class="text-sm">${esc(g.name)}</strong>
                            <span class="text-xs text-green tabular-nums">${ev.completionPercentage.toFixed(0)}%</span>
                          </div>
                          <div class="progress-track"><div class="progress-fill" style="width:${ev.completionPercentage}%"></div></div>
                          <div class="text-xs text-muted tabular-nums">${esc(Calc.formatCurrency(g.currentAmount, currency))} of ${esc(Calc.formatCurrency(g.targetAmount, currency))}</div>
                        </div>
                      `;
                    })
                    .join('')}
                </div>`
          }
        </div>

        <div class="card">
          <div class="card-header">
            <div><h3 class="card-title">Upcoming Purchases</h3></div>
            <a href="#planner" class="btn btn-ghost btn-sm" data-route="planner">Planner</a>
          </div>
          ${
            upcomingPurchases.length === 0
              ? `<div class="empty-state"><p class="text-sm text-muted">No planned purchases queued.</p></div>`
              : `<div class="list-stack">
                  ${upcomingPurchases
                    .map((p) => {
                      const ev = ctx.purchaseEvaluations.get(p.id);
                      const badge =
                        ev.decision === 'BUY NOW'
                          ? 'badge-green'
                          : ev.decision === 'SAVE FIRST'
                            ? 'badge-red'
                            : 'badge-amber';
                      return `
                        <div class="list-row">
                          <div style="min-width:0;">
                            <strong class="text-sm" style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(p.name)}</strong>
                            <span class="text-xs text-muted tabular-nums">${esc(Calc.formatCurrency(p.estimatedPrice, currency))} • ${esc(p.category)}</span>
                          </div>
                          <span class="badge ${badge}">${esc(ev.decision)}</span>
                        </div>
                      `;
                    })
                    .join('')}
                </div>`
          }
        </div>
      </section>
    `;
  }

  /* ================= Page 2: Transactions ================= */
  function renderTransactions(ctx) {
    const { currency } = ctx;
    const f = appState.txFilters;
    const searchQuery = (f.search || appState.globalSearch || '').trim().toLowerCase();

    const monthTxs = Calc.getTransactionsForMonth(appState.data.transactions, ctx.month);
    const filtered = monthTxs
      .filter((t) => {
        if (f.type !== 'all' && t.type !== f.type) return false;
        if (f.category !== 'all' && t.category !== f.category) return false;
        if (f.date && t.date !== f.date) return false;
        if (searchQuery) {
          const hay = `${t.title} ${t.category} ${t.paymentMethod} ${t.notes || ''}`.toLowerCase();
          if (!hay.includes(searchQuery)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (f.sortBy === 'date-asc') return a.date.localeCompare(b.date);
        if (f.sortBy === 'amount-desc') return b.amount - a.amount;
        if (f.sortBy === 'amount-asc') return a.amount - b.amount;
        return b.date.localeCompare(a.date);
      });

    const allCategories = [...new Set([...Calc.EXPENSE_CATEGORIES, ...Calc.INCOME_CATEGORIES])];

    return `
      <section class="card" style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;">
        <div>
          <h2 class="card-title">Transactions — ${esc(Calc.formatMonthLabel(ctx.month))}</h2>
          <p class="card-subtitle">Showing ${filtered.length} of ${monthTxs.length} entries for this month</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-outline btn-sm" type="button" data-action="export-csv">${icon('download', 15)} Export CSV</button>
          <button class="btn btn-primary btn-sm" type="button" data-action="new-transaction">${icon('plus', 15)} Add Transaction</button>
        </div>
      </section>

      <section class="card">
        <div class="filter-bar">
          <input id="tx-search" class="input" type="search" placeholder="Search title or notes..." value="${esc(f.search)}" />
          <select id="tx-type-filter" class="select" aria-label="Filter by type">
            <option value="all" ${f.type === 'all' ? 'selected' : ''}>All Types</option>
            <option value="income" ${f.type === 'income' ? 'selected' : ''}>Income Only</option>
            <option value="expense" ${f.type === 'expense' ? 'selected' : ''}>Expenses Only</option>
          </select>
          <select id="tx-cat-filter" class="select" aria-label="Filter by category">
            <option value="all" ${f.category === 'all' ? 'selected' : ''}>All Categories</option>
            ${allCategories
              .map((c) => `<option value="${esc(c)}" ${f.category === c ? 'selected' : ''}>${esc(c)}</option>`)
              .join('')}
          </select>
          <input id="tx-date-filter" class="input" type="date" value="${esc(f.date)}" aria-label="Filter by exact date" />
          <select id="tx-sort" class="select" aria-label="Sort transactions">
            <option value="date-desc" ${f.sortBy === 'date-desc' ? 'selected' : ''}>Newest First</option>
            <option value="date-asc" ${f.sortBy === 'date-asc' ? 'selected' : ''}>Oldest First</option>
            <option value="amount-desc" ${f.sortBy === 'amount-desc' ? 'selected' : ''}>Highest Amount</option>
            <option value="amount-asc" ${f.sortBy === 'amount-asc' ? 'selected' : ''}>Lowest Amount</option>
          </select>
          <button class="btn btn-ghost btn-sm" type="button" data-action="clear-tx-filters">Reset</button>
        </div>
      </section>

      <section class="card">
        ${
          filtered.length === 0
            ? `<div class="empty-state">
                <div class="empty-icon">${icon('arrowLeftRight', 20)}</div>
                <h3>No matching transactions</h3>
                <p class="text-sm text-muted">Try adjusting your filters or add a new income/expense entry for ${esc(Calc.formatMonthLabel(ctx.month))}.</p>
                <button class="btn btn-primary btn-sm" type="button" data-action="new-transaction">${icon('plus', 15)} Add Transaction</button>
              </div>`
            : `<div class="table-wrap">
                <table class="sw-table">
                  <thead>
                    <tr>
                      <th>Title</th>
                      <th>Category</th>
                      <th>Date</th>
                      <th>Method</th>
                      <th>Type</th>
                      <th style="text-align:right;">Amount</th>
                      <th style="text-align:right;">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${filtered
                      .map(
                        (t) => `
                      <tr>
                        <td>
                          <strong>${esc(t.title)}</strong>
                          ${t.notes ? `<div class="text-xs text-muted">${esc(t.notes)}</div>` : ''}
                        </td>
                        <td><span class="badge badge-neutral">${esc(t.category)}</span></td>
                        <td class="text-muted">${esc(Calc.formatDisplayDate(t.date))}</td>
                        <td class="text-muted">${esc(t.paymentMethod)}</td>
                        <td><span class="badge ${t.type === 'income' ? 'badge-green' : 'badge-amber'}">${t.type === 'income' ? 'Income' : 'Expense'}</span></td>
                        <td style="text-align:right;font-weight:700;" class="tabular-nums ${t.type === 'income' ? 'text-green' : ''}">
                          ${t.type === 'income' ? '+' : '-'}${esc(Calc.formatCurrency(t.amount, currency))}
                        </td>
                        <td style="text-align:right;white-space:nowrap;">
                          <button class="btn btn-ghost btn-sm" type="button" data-action="edit-tx" data-id="${esc(t.id)}" aria-label="Edit transaction">${icon('edit', 15)}</button>
                          <button class="btn btn-ghost btn-sm text-red" type="button" data-action="delete-tx" data-id="${esc(t.id)}" aria-label="Delete transaction">${icon('trash', 15)}</button>
                        </td>
                      </tr>`
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>`
        }
      </section>
    `;
  }

  /* ================= Page 3: Smart Purchase Planner ================= */
  function renderPurchasePlanner(ctx) {
    const { purchases, goals } = appState.data;
    const { metrics, currency, purchaseEvaluations } = ctx;
    const activeItems = purchases.filter((p) => p.status === 'planned');
    const boughtItems = purchases.filter((p) => p.status === 'purchased');

    // Default Opportunity Cost & Compare selections
    const oppPurchase =
      activeItems.find((p) => p.id === appState.plannerCompare.oppPurchaseId) || activeItems[0];
    const oppAmount = oppPurchase
      ? oppPurchase.estimatedPrice
      : Calc.safeNumber(appState.plannerCompare.customOppAmount, 2000);

    const compA =
      purchases.find((p) => p.id === appState.plannerCompare.aId) || activeItems[0] || purchases[0];
    const compB =
      purchases.find((p) => p.id === appState.plannerCompare.bId) || activeItems[1] || purchases[1];

    const renderComparisonCol = (item) => {
      if (!item) return `<p class="text-sm text-muted">Select an item to compare.</p>`;
      const ev = purchaseEvaluations.get(item.id);
      const badge =
        ev.decision === 'BUY NOW' ? 'badge-green' : ev.decision === 'SAVE FIRST' ? 'badge-red' : 'badge-amber';
      return `
        <div class="list-stack">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong>${esc(item.name)}</strong>
            <span class="badge ${badge}">${esc(ev.decision)}</span>
          </div>
          <div class="stat-mini-grid">
            <div class="stat-mini"><small>Price</small><strong>${esc(Calc.formatCurrency(ev.purchasePrice, currency))}</strong></div>
            <div class="stat-mini"><small>Net Cost</small><strong>${esc(Calc.formatCurrency(ev.netOutOfPocketCost, currency))}</strong></div>
            <div class="stat-mini"><small>Remaining Affordable</small><strong class="${ev.balanceAfterPurchase < 0 ? 'text-red' : 'text-green'}">${esc(Calc.formatCurrency(ev.balanceAfterPurchase, currency))}</strong></div>
            <div class="stat-mini"><small>Priority</small><strong style="text-transform:capitalize;">${esc(item.priority)}</strong></div>
          </div>
          <p class="text-xs text-muted">${esc(ev.budgetImpactSummary)}</p>
        </div>
      `;
    };

    return `
      <section class="card" style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;">
        <div>
          <h2 class="card-title">Smart Purchase Planner — Core Decision Engine</h2>
          <p class="card-subtitle">
            Evaluates purchases against your <strong class="tabular-nums">${esc(Calc.formatCurrency(metrics.affordableSpendingBalance, currency))}</strong> affordable balance (respecting protected savings &amp; category limits).
          </p>
        </div>
        <button class="btn btn-primary btn-sm" type="button" data-action="new-purchase">${icon('plus', 15)} Add Planned Purchase</button>
      </section>

      <section class="grid-2">
        ${
          activeItems.length === 0
            ? `<div class="card" style="grid-column:1 / -1;">
                <div class="empty-state">
                  <div class="empty-icon">${icon('shoppingBag', 20)}</div>
                  <h3>No planned purchases yet</h3>
                  <p class="text-sm text-muted">Add something you want to buy to check whether you should Buy Now, Save First, or Review Budget.</p>
                  <button class="btn btn-primary btn-sm" type="button" data-action="new-purchase">${icon('plus', 15)} Add Planned Purchase</button>
                </div>
              </div>`
            : activeItems
                .map((p) => {
                  const ev = purchaseEvaluations.get(p.id);
                  const vClass =
                    ev.decision === 'BUY NOW' ? 'buy' : ev.decision === 'SAVE FIRST' ? 'save' : 'review';
                  const badge =
                    ev.decision === 'BUY NOW'
                      ? 'badge-green'
                      : ev.decision === 'SAVE FIRST'
                        ? 'badge-red'
                        : 'badge-amber';
                  return `
                    <article class="purchase-card">
                      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;">
                        <div style="display:flex;gap:12px;align-items:center;">
                          ${
                            p.imageUrl
                              ? `<img src="${esc(p.imageUrl)}" alt="${esc(p.name)}" style="width:48px;height:48px;border-radius:10px;object-fit:cover;border:1px solid var(--border-subtle);" />`
                              : `<span class="empty-icon" style="width:44px;height:44px;">${icon('shoppingBag', 18)}</span>`
                          }
                          <div>
                            <h3 class="card-title">${esc(p.name)}</h3>
                            <div class="text-xs text-muted">
                              ${esc(p.category)} • Priority: <strong style="text-transform:capitalize;">${esc(p.priority)}</strong>
                              ${p.deadline ? ` • Due ${esc(Calc.formatDisplayDate(p.deadline))}` : ''}
                            </div>
                          </div>
                        </div>
                        <span class="badge ${badge}">${esc(ev.decision)}</span>
                      </div>

                      <div class="purchase-verdict-box ${vClass}">
                        <strong class="text-sm">${esc(ev.decisionTitle)}</strong>
                        <p class="text-xs text-muted">${esc(ev.decisionReason)}</p>
                      </div>

                      <div class="stat-mini-grid">
                        <div class="stat-mini"><small>Purchase Price</small><strong>${esc(Calc.formatCurrency(ev.purchasePrice, currency))}</strong></div>
                        <div class="stat-mini"><small>Saved for Item</small><strong>${esc(Calc.formatCurrency(ev.alreadySavedForItem, currency))}</strong></div>
                        <div class="stat-mini"><small>Available Balance</small><strong>${esc(Calc.formatCurrency(ev.currentAvailableBalance, currency))}</strong></div>
                        <div class="stat-mini"><small>After Purchase (Safe)</small><strong class="${ev.balanceAfterPurchase < 0 ? 'text-red' : 'text-green'}">${esc(Calc.formatCurrency(ev.balanceAfterPurchase, currency))}</strong></div>
                        <div class="stat-mini"><small>Affordable Budget Used</small><strong>${ev.percentAvailableBudgetConsumed.toFixed(1)}%</strong></div>
                        <div class="stat-mini"><small>Amount Still Needed</small><strong class="${ev.amountStillNeeded > 0 ? 'text-amber' : 'text-green'}">${esc(Calc.formatCurrency(ev.amountStillNeeded, currency))}</strong></div>
                        <div class="stat-mini"><small>Est. Saving Duration</small><strong>${ev.estimatedSavingMonths === 0 ? 'Ready now' : ev.estimatedSavingMonths !== null ? `${ev.estimatedSavingMonths} month(s)` : 'Build surplus'}</strong></div>
                        <div class="stat-mini"><small>Monthly Saving Req.</small><strong>${ev.monthlySavingsRequired !== null ? `${esc(Calc.formatCurrency(ev.monthlySavingsRequired, currency))}/mo` : 'No deadline'}</strong></div>
                      </div>

                      <div class="text-xs text-muted">${esc(ev.budgetImpactSummary)}</div>
                      ${p.notes ? `<div class="text-xs text-muted">Note: ${esc(p.notes)}</div>` : ''}

                      <div style="display:flex;flex-wrap:wrap;gap:8px;padding-top:4px;">
                        <button class="btn btn-primary btn-sm" type="button" data-action="mark-purchased" data-id="${esc(p.id)}">${icon('checkCircle', 14)} Mark Purchased</button>
                        <button class="btn btn-outline btn-sm" type="button" data-action="edit-purchase" data-id="${esc(p.id)}">${icon('edit', 14)} Edit</button>
                        <button class="btn btn-ghost btn-sm text-red" type="button" data-action="delete-purchase" data-id="${esc(p.id)}">${icon('trash', 14)} Remove</button>
                      </div>
                    </article>
                  `;
                })
                .join('')
        }
      </section>

      <!-- Opportunity Cost Calculator & Side-by-Side Comparison -->
      <section class="grid-2">
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Opportunity Cost Calculator</h3>
              <p class="card-subtitle">What else could you accomplish with this same money?</p>
            </div>
            ${icon('scale', 18)}
          </div>
          <div class="form-field" style="margin-bottom:14px;">
            <label for="opp-purchase-select">Select Planned Purchase</label>
            <select id="opp-purchase-select" class="select">
              ${
                activeItems.length === 0
                  ? `<option value="">Custom ₹2,000 comparison</option>`
                  : activeItems
                      .map(
                        (p) =>
                          `<option value="${esc(p.id)}" ${oppPurchase && oppPurchase.id === p.id ? 'selected' : ''}>${esc(p.name)} (${esc(Calc.formatCurrency(p.estimatedPrice, currency))})</option>`
                      )
                      .join('')
              }
            </select>
          </div>
          <div class="list-stack">
            ${goals
              .slice(0, 3)
              .map((g) => {
                const boostPct = g.targetAmount > 0 ? Math.min(100, (oppAmount / g.targetAmount) * 100) : 0;
                return `
                  <div class="list-row">
                    <div>
                      <strong class="text-sm">Save toward "${esc(g.name)}"</strong>
                      <div class="text-xs text-muted">Covers ${boostPct.toFixed(1)}% of your ${esc(Calc.formatCurrency(g.targetAmount, currency))} target</div>
                    </div>
                    <strong class="text-green tabular-nums">+${esc(Calc.formatCurrency(oppAmount, currency))}</strong>
                  </div>
                `;
              })
              .join('')}
            <div class="list-row">
              <div>
                <strong class="text-sm">Boost Emergency Reserve</strong>
                <div class="text-xs text-muted">Increases safety cushion from ${esc(Calc.formatCurrency(appState.data.settings.emergencyReserve, currency))} to ${esc(Calc.formatCurrency(appState.data.settings.emergencyReserve + oppAmount, currency))}</div>
              </div>
              <strong class="text-green tabular-nums">+${esc(Calc.formatCurrency(oppAmount, currency))}</strong>
            </div>
            <div class="list-row">
              <div>
                <strong class="text-sm">Fund Monthly Essentials</strong>
                <div class="text-xs text-muted">Equals ${metrics.totalExpenses > 0 ? ((oppAmount / metrics.totalExpenses) * 100).toFixed(0) : 0}% of your current monthly spending</div>
              </div>
              <strong class="tabular-nums">${esc(Calc.formatCurrency(oppAmount, currency))}</strong>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Compare Two Purchase Decisions</h3>
              <p class="card-subtitle">Side-by-side cost, budget impact &amp; priority check</p>
            </div>
          </div>
          ${
            purchases.length < 2
              ? `<div class="empty-state"><p class="text-sm text-muted">Add at least two planned purchases to compare them side by side.</p></div>`
              : `<div class="form-grid" style="margin-bottom:14px;">
                  <div class="form-field">
                    <label for="compare-a">Purchase A</label>
                    <select id="compare-a" class="select">
                      ${purchases
                        .map(
                          (p) =>
                            `<option value="${esc(p.id)}" ${compA && compA.id === p.id ? 'selected' : ''}>${esc(p.name)}</option>`
                        )
                        .join('')}
                    </select>
                  </div>
                  <div class="form-field">
                    <label for="compare-b">Purchase B</label>
                    <select id="compare-b" class="select">
                      ${purchases
                        .map(
                          (p) =>
                            `<option value="${esc(p.id)}" ${compB && compB.id === p.id ? 'selected' : ''}>${esc(p.name)}</option>`
                        )
                        .join('')}
                    </select>
                  </div>
                </div>
                <div class="grid-2">
                  <div class="card" style="padding:13px;">${renderComparisonCol(compA)}</div>
                  <div class="card" style="padding:13px;">${renderComparisonCol(compB)}</div>
                </div>`
          }
        </div>
      </section>

      ${
        boughtItems.length > 0
          ? `<section class="card">
              <div class="card-header">
                <div>
                  <h3 class="card-title">Completed Purchases (${boughtItems.length})</h3>
                  <p class="card-subtitle">Linked to expense transactions (duplicate entry protected)</p>
                </div>
              </div>
              <div class="list-stack">
                ${boughtItems
                  .map(
                    (p) => `
                  <div class="list-row">
                    <div>
                      <strong class="text-sm">${esc(p.name)}</strong>
                      <div class="text-xs text-muted">${esc(p.category)} • Purchased ${esc(Calc.formatDisplayDate(p.purchasedAt?.slice(0, 10)))}</div>
                    </div>
                    <div style="display:flex;align-items:center;gap:10px;">
                      <strong class="tabular-nums">${esc(Calc.formatCurrency(p.estimatedPrice, currency))}</strong>
                      <span class="badge badge-green">Purchased</span>
                      <button class="btn btn-ghost btn-sm text-red" type="button" data-action="delete-purchase" data-id="${esc(p.id)}">${icon('trash', 14)}</button>
                    </div>
                  </div>`
                  )
                  .join('')}
              </div>
            </section>`
          : ''
      }
    `;
  }

  /* ================= Page 4: Price Alternatives ================= */
  function renderPriceAlternatives(ctx) {
    const guides = Data.ILLUSTRATIVE_ALTERNATIVES;
    const selectedGuide =
      guides.find((g) => g.id === appState.alternativesState.categoryId) || guides[0];
    const budget = Math.min(
      selectedGuide.maxBudget,
      Math.max(selectedGuide.minBudget, appState.alternativesState.budget)
    );
    const { metrics, currency } = ctx;
    const fitsAffordable = metrics.affordableSpendingBalance >= budget;

    return `
      <section class="card" style="display:flex;flex-direction:column;gap:14px;">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:12px;">
          <div>
            <h2 class="card-title">Price Alternatives — What Can I Get for This Budget?</h2>
            <p class="card-subtitle">${esc(Data.sourceDisclaimer)}</p>
          </div>
          <span class="badge ${fitsAffordable ? 'badge-green' : 'badge-amber'}">
            ${fitsAffordable ? 'Fits Affordable Balance' : 'Exceeds Affordable Balance'} (${esc(Calc.formatCurrency(metrics.affordableSpendingBalance, currency))} free)
          </span>
        </div>

        <div class="form-grid" style="align-items:end;">
          <div class="form-field">
            <label for="alt-category">Product Category</label>
            <select id="alt-category" class="select">
              ${guides
                .map(
                  (g) =>
                    `<option value="${esc(g.id)}" ${g.id === selectedGuide.id ? 'selected' : ''}>${esc(g.label)}</option>`
                )
                .join('')}
            </select>
          </div>
          <div class="form-field">
            <label for="alt-budget-input">Your Target Budget (${esc(currency)})</label>
            <input id="alt-budget-input" class="input tabular-nums" type="number" min="${selectedGuide.minBudget}" max="${selectedGuide.maxBudget}" step="${selectedGuide.step}" value="${budget}" />
          </div>
          <div class="form-field full">
            <div style="display:flex;justify-content:space-between;font-size:0.82rem;">
              <span class="text-muted">Adjust budget slider:</span>
              <strong class="text-green tabular-nums">${esc(Calc.formatCurrency(budget, currency))}</strong>
            </div>
            <input
              id="alt-budget-slider"
              class="range-slider"
              type="range"
              min="${selectedGuide.minBudget}"
              max="${selectedGuide.maxBudget}"
              step="${selectedGuide.step}"
              value="${budget}"
            />
            <div style="display:flex;justify-content:space-between;" class="text-xs text-muted tabular-nums">
              <span>${esc(Calc.formatCurrency(selectedGuide.minBudget, currency))}</span>
              <span>${esc(Calc.formatCurrency(selectedGuide.maxBudget, currency))}</span>
            </div>
          </div>
        </div>
      </section>

      <section class="grid-3">
        ${selectedGuide.tiers
          .map((tier, idx) => {
            const estLow = Math.round((budget * tier.minRatio) / 50) * 50;
            const estHigh = Math.round((budget * tier.maxRatio) / 50) * 50;
            const isSweetSpot = idx === 1 || (idx === 0 && budget <= selectedGuide.minBudget * 1.4);
            return `
              <article class="tier-card ${isSweetSpot ? 'highlighted' : ''}">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                  <h3 class="card-title">${esc(tier.tier)}</h3>
                  ${isSweetSpot ? '<span class="badge badge-green">Best Value Fit</span>' : '<span class="badge badge-neutral">Illustrative</span>'}
                </div>
                <div>
                  <div class="text-xs text-muted">Scaled around your slider:</div>
                  <strong class="text-green tabular-nums">${esc(Calc.formatCurrency(estLow, currency))} – ${esc(Calc.formatCurrency(estHigh, currency))}</strong>
                  <div class="text-xs text-muted" style="margin-top:2px;">Typical market bracket: ${esc(tier.rangeLabel)}</div>
                </div>
                <div>
                  <strong class="text-xs" style="text-transform:uppercase;color:var(--text-secondary);">Typical Features</strong>
                  <ul class="tier-list" style="margin-top:5px;">
                    ${tier.features.map((item) => `<li>${esc(item)}</li>`).join('')}
                  </ul>
                </div>
                <div>
                  <strong class="text-xs" style="text-transform:uppercase;color:var(--text-secondary);">Expected Trade-offs</strong>
                  <ul class="tier-list" style="margin-top:5px;">
                    ${tier.tradeOffs.map((item) => `<li>${esc(item)}</li>`).join('')}
                  </ul>
                </div>
                <div class="stat-mini">
                  <small>What you gain</small>
                  <div class="text-xs">${esc(tier.gain)}</div>
                </div>
                <div class="stat-mini">
                  <small>What you compromise on</small>
                  <div class="text-xs">${esc(tier.compromise)}</div>
                </div>
              </article>
            `;
          })
          .join('')}
      </section>
    `;
  }

  /* ================= Page 5: Savings Goals ================= */
  function renderSavingsGoals(ctx) {
    const { goals } = appState.data;
    const { metrics, currency } = ctx;
    const totalSaved = goals.reduce((s, g) => s + Calc.safeNumber(g.currentAmount), 0);
    const totalTarget = goals.reduce((s, g) => s + Calc.safeNumber(g.targetAmount), 0);

    return `
      <section class="card" style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;">
        <div>
          <h2 class="card-title">Savings Goals</h2>
          <p class="card-subtitle">
            Total allocated: <strong class="text-green tabular-nums">${esc(Calc.formatCurrency(totalSaved, currency))}</strong> across ${goals.length} goal(s) (Target: ${esc(Calc.formatCurrency(totalTarget, currency))})
          </p>
        </div>
        <button class="btn btn-primary btn-sm" type="button" data-action="new-goal">${icon('plus', 15)} Create Savings Goal</button>
      </section>

      <section class="grid-2">
        ${
          goals.length === 0
            ? `<div class="card" style="grid-column:1 / -1;">
                <div class="empty-state">
                  <div class="empty-icon">${icon('target', 20)}</div>
                  <h3>No savings goals created</h3>
                  <p class="text-sm text-muted">Start a goal for a laptop, emergency fund, travel, or semester fees.</p>
                  <button class="btn btn-primary btn-sm" type="button" data-action="new-goal">${icon('plus', 15)} Create Savings Goal</button>
                </div>
              </div>`
            : goals
                .map((g) => {
                  const ev = Calc.evaluateSavingsGoal(g, metrics.savingsAmount);
                  return `
                    <article class="card" style="display:flex;flex-direction:column;gap:13px;">
                      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;">
                        <div>
                          <h3 class="card-title">${esc(g.name)}</h3>
                          <div class="text-xs text-muted">
                            Priority: <strong style="text-transform:capitalize;">${esc(g.priority)}</strong> • ${esc(Calc.formatDisplayDate(g.targetDate))}
                          </div>
                        </div>
                        <span class="badge ${ev.isCompleted ? 'badge-green' : 'badge-blue'}">
                          ${ev.isCompleted ? 'Completed' : `${ev.completionPercentage.toFixed(0)}%`}
                        </span>
                      </div>

                      <div class="progress-track">
                        <div class="progress-fill" style="width:${ev.completionPercentage}%"></div>
                      </div>

                      <div class="stat-mini-grid">
                        <div class="stat-mini"><small>Saved So Far</small><strong class="text-green">${esc(Calc.formatCurrency(g.currentAmount, currency))}</strong></div>
                        <div class="stat-mini"><small>Target Amount</small><strong>${esc(Calc.formatCurrency(g.targetAmount, currency))}</strong></div>
                        <div class="stat-mini"><small>Remaining</small><strong>${esc(Calc.formatCurrency(ev.remainingAmount, currency))}</strong></div>
                        <div class="stat-mini"><small>Suggested Monthly</small><strong>${ev.suggestedMonthlyContribution !== null ? `${esc(Calc.formatCurrency(ev.suggestedMonthlyContribution, currency))}/mo` : 'Set target date'}</strong></div>
                      </div>

                      <div class="text-xs text-muted">Timeline: <strong>${esc(ev.estimatedCompletionLabel)}</strong>${g.notes ? ` • ${esc(g.notes)}` : ''}</div>

                      <div style="display:flex;flex-wrap:wrap;gap:8px;">
                        <button class="btn btn-primary btn-sm" type="button" data-action="goal-deposit" data-id="${esc(g.id)}">+ Add Money</button>
                        <button class="btn btn-outline btn-sm" type="button" data-action="goal-withdraw" data-id="${esc(g.id)}">Withdraw</button>
                        <button class="btn btn-ghost btn-sm" type="button" data-action="edit-goal" data-id="${esc(g.id)}">${icon('edit', 14)} Edit</button>
                        <button class="btn btn-ghost btn-sm text-red" type="button" data-action="delete-goal" data-id="${esc(g.id)}">${icon('trash', 14)}</button>
                      </div>
                    </article>
                  `;
                })
                .join('')
        }
      </section>
    `;
  }

  /* ================= Page 6: Spending Insights & Monthly Budgets ================= */
  function renderSpendingInsights(ctx) {
    const { insights, categoryStatuses, metrics, trendSeries, currency, budget } = ctx;
    const prevMonth = Calc.getPreviousMonthKey(ctx.month);
    const prevMetrics = Calc.calculateMonthlyMetrics(
      appState.data.transactions,
      getActiveBudget(prevMonth),
      appState.data.settings,
      prevMonth
    );

    return `
      <section class="card" style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;">
        <div>
          <h2 class="card-title">Spending Insights &amp; Monthly Budgets</h2>
          <p class="card-subtitle">Every insight is calculated directly from your real transaction &amp; budget history.</p>
        </div>
        <button class="btn btn-primary btn-sm" type="button" data-action="edit-budgets">${icon('sliders', 15)} Configure ${esc(Calc.formatShortMonthLabel(ctx.month))} Budgets</button>
      </section>

      <section class="grid-2">
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Actionable Insights (${esc(Calc.formatMonthLabel(ctx.month))})</h3>
              <p class="card-subtitle">Data-backed alerts and optimization suggestions</p>
            </div>
          </div>
          <div class="list-stack">
            ${insights
              .map((ins) => {
                const badge =
                  ins.severity === 'positive'
                    ? 'badge-green'
                    : ins.severity === 'danger'
                      ? 'badge-red'
                      : ins.severity === 'warning'
                        ? 'badge-amber'
                        : 'badge-blue';
                return `
                  <div class="list-row" style="align-items:flex-start;">
                    <div>
                      <strong class="text-sm">${esc(ins.title)}</strong>
                      <p class="text-xs text-muted" style="margin-top:3px;">${esc(ins.description)}</p>
                    </div>
                    ${ins.metricLabel ? `<span class="badge ${badge}" style="flex-shrink:0;">${esc(ins.metricLabel)}</span>` : ''}
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Month-over-Month Comparison</h3>
              <p class="card-subtitle">${esc(Calc.formatShortMonthLabel(prevMonth))} vs ${esc(Calc.formatShortMonthLabel(ctx.month))}</p>
            </div>
          </div>
          <div class="stat-mini-grid" style="margin-bottom:14px;">
            <div class="stat-mini"><small>Prev Month Expenses</small><strong>${esc(Calc.formatCurrency(prevMetrics.totalExpenses, currency))}</strong></div>
            <div class="stat-mini"><small>Current Month Expenses</small><strong>${esc(Calc.formatCurrency(metrics.totalExpenses, currency))}</strong></div>
            <div class="stat-mini"><small>Prev Savings Rate</small><strong>${prevMetrics.savingsRate.toFixed(1)}%</strong></div>
            <div class="stat-mini"><small>Current Savings Rate</small><strong class="text-green">${metrics.savingsRate.toFixed(1)}%</strong></div>
          </div>
          <div class="chart-box">${Charts.renderSpendingTrendChart(trendSeries, currency)}</div>
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Monthly Category Budgets (${esc(Calc.formatMonthLabel(ctx.month))})</h3>
            <p class="card-subtitle">Warning threshold set to ${budget.warningThreshold}% • Total utilization: ${metrics.budgetUtilization.toFixed(1)}%</p>
          </div>
          <button class="btn btn-outline btn-sm" type="button" data-action="edit-budgets">Edit All Limits</button>
        </div>
        <div class="grid-2">
          ${categoryStatuses
            .map((c) => {
              const fill =
                c.status === 'exceeded' ? 'danger' : c.status === 'approaching' ? 'warning' : '';
              const badge =
                c.status === 'exceeded'
                  ? 'badge-red'
                  : c.status === 'approaching'
                    ? 'badge-amber'
                    : c.status === 'unbudgeted'
                      ? 'badge-neutral'
                      : 'badge-green';
              const label =
                c.status === 'exceeded'
                  ? 'Budget Exceeded'
                  : c.status === 'approaching'
                    ? 'Approaching Limit'
                    : c.status === 'unbudgeted'
                      ? 'No Limit Set'
                      : 'Normal Spending';
              return `
                <div class="list-row" style="flex-direction:column;align-items:stretch;gap:7px;">
                  <div style="display:flex;justify-content:space-between;align-items:center;">
                    <strong>${esc(c.category)}</strong>
                    <span class="badge ${badge}">${label}</span>
                  </div>
                  <div class="progress-track"><div class="progress-fill ${fill}" style="width:${Math.min(100, c.percentUsed)}%"></div></div>
                  <div style="display:flex;justify-content:space-between;" class="text-xs text-muted tabular-nums">
                    <span>Spent: ${esc(Calc.formatCurrency(c.spent, currency))}</span>
                    <span>Limit: ${esc(Calc.formatCurrency(c.limit, currency))} (${c.remaining >= 0 ? `${esc(Calc.formatCurrency(c.remaining, currency))} left` : `${esc(Calc.formatCurrency(Math.abs(c.remaining), currency))} over`})</span>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      </section>
    `;
  }

  /* ================= Page 7: Settings ================= */
  function renderSettings(ctx) {
    const { settings } = appState.data;
    const fbCfg = FB.getStoredFirebaseConfig();

    return `
      <section class="grid-2">
        <form id="settings-form" class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Preferences &amp; Financial Guardrails</h2>
              <p class="card-subtitle">Controls INR formatting, protected savings, and budget warnings</p>
            </div>
          </div>
          <div class="form-grid">
            <div class="form-field">
              <label for="set-name">Display Name</label>
              <input id="set-name" class="input" type="text" required value="${esc(settings.userName)}" />
            </div>
            <div class="form-field">
              <label for="set-subtitle">Subtitle / College Role</label>
              <input id="set-subtitle" class="input" type="text" value="${esc(settings.userSubtitle)}" />
            </div>
            <div class="form-field">
              <label for="set-currency">Currency (Default INR)</label>
              <select id="set-currency" class="select">
                <option value="INR" ${settings.currency === 'INR' ? 'selected' : ''}>INR (₹ Indian Rupee)</option>
                <option value="USD" ${settings.currency === 'USD' ? 'selected' : ''}>USD ($ US Dollar)</option>
                <option value="EUR" ${settings.currency === 'EUR' ? 'selected' : ''}>EUR (€ Euro)</option>
                <option value="GBP" ${settings.currency === 'GBP' ? 'selected' : ''}>GBP (£ Pound)</option>
              </select>
            </div>
            <div class="form-field">
              <label for="set-theme">Appearance Theme</label>
              <select id="set-theme" class="select">
                <option value="dark" ${settings.theme === 'dark' ? 'selected' : ''}>Dark Navy (Default)</option>
                <option value="light" ${settings.theme === 'light' ? 'selected' : ''}>Light Clean</option>
              </select>
            </div>
            <div class="form-field">
              <label for="set-income-target">Monthly Income Target</label>
              <input id="set-income-target" class="input" type="number" min="0" step="100" value="${settings.monthlyIncomeTarget}" />
            </div>
            <div class="form-field">
              <label for="set-protected">Protected Monthly Savings</label>
              <input id="set-protected" class="input" type="number" min="0" step="100" value="${settings.protectedSavingsTarget}" />
            </div>
            <div class="form-field">
              <label for="set-emergency">Emergency Reserve</label>
              <input id="set-emergency" class="input" type="number" min="0" step="100" value="${settings.emergencyReserve}" />
            </div>
            <div class="form-field">
              <label for="set-threshold">Default Warning Threshold (%)</label>
              <input id="set-threshold" class="input" type="number" min="50" max="100" value="${settings.defaultWarningThreshold}" />
            </div>
            <div class="form-field full">
              <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
                <input id="set-alerts" type="checkbox" ${settings.budgetAlertsEnabled ? 'checked' : ''} />
                <span>Enable budget warning notifications in top bar</span>
              </label>
            </div>
          </div>
          <div style="margin-top:16px;">
            <button class="btn btn-primary" type="submit">Save Settings</button>
          </div>
        </form>

        <div class="list-stack" style="gap:16px;">
          <div class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">Data Management &amp; Demo Controls</h3>
                <p class="card-subtitle">Export records or reset sample college student data</p>
              </div>
            </div>
            <div class="list-stack">
              <button class="btn btn-outline btn-full" type="button" data-action="export-csv">${icon('download', 16)} Export All Transactions to CSV</button>
              <button class="btn btn-outline btn-full" type="button" data-action="reset-demo-confirm">${icon('refresh', 16)} Reset to Sample Demo Dataset</button>
              <button class="btn btn-danger btn-full" type="button" data-action="clear-all-confirm">${icon('trash', 16)} Clear All Financial Records</button>
            </div>
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">Firebase Authentication &amp; Firestore</h3>
                <p class="card-subtitle">Optional cloud persistence with user-isolated security rules</p>
              </div>
              <span class="badge ${appState.user ? 'badge-green' : fbCfg ? 'badge-blue' : 'badge-neutral'}">
                ${appState.user ? 'Signed In' : fbCfg ? 'Configured' : 'Demo Mode'}
              </span>
            </div>
            ${
              appState.user
                ? `<p class="text-sm text-muted" style="margin-bottom:12px;">Signed in as <strong>${esc(appState.user.email)}</strong>. Data syncs to <code>/users/${esc(appState.user.uid)}</code>.</p>
                   <button class="btn btn-outline btn-sm" type="button" data-action="google-signout">Sign Out</button>`
                : `<p class="text-xs text-muted" style="margin-bottom:12px;">Currently running in instant LocalStorage Demo Mode. To enable Google Sign-In &amp; Cloud Firestore, configure your Firebase web keys below:</p>
                   <div style="display:flex;gap:8px;flex-wrap:wrap;">
                     <button class="btn btn-outline btn-sm" type="button" data-action="configure-firebase">${fbCfg ? 'Update Firebase Config' : 'Configure Firebase Keys'}</button>
                     ${fbCfg ? `<button class="btn btn-primary btn-sm" type="button" data-action="google-signin">Sign in with Google</button>` : ''}
                   </div>`
            }
          </div>
        </div>
      </section>
    `;
  }

  /* ================= Main Render Cycle ================= */
  function render() {
    renderShell();
    const ctx = getContextSnapshot();
    const container = document.getElementById('page-content');

    switch (appState.route) {
      case 'transactions':
        container.innerHTML = renderTransactions(ctx);
        break;
      case 'planner':
        container.innerHTML = renderPurchasePlanner(ctx);
        break;
      case 'alternatives':
        container.innerHTML = renderPriceAlternatives(ctx);
        break;
      case 'goals':
        container.innerHTML = renderSavingsGoals(ctx);
        break;
      case 'insights':
        container.innerHTML = renderSpendingInsights(ctx);
        break;
      case 'settings':
        container.innerHTML = renderSettings(ctx);
        break;
      case 'dashboard':
      default:
        container.innerHTML = renderDashboard(ctx);
        break;
    }

    bindPageEvents(ctx);
  }

  /* ================= Interactive Modals (CRUD Forms) ================= */
  function openTransactionModal(existingTx = null) {
    const isEdit = Boolean(existingTx);
    const defaultDate = `${appState.selectedMonth}-${String(new Date().getDate()).padStart(2, '0')}`;
    const type = existingTx ? existingTx.type : 'expense';
    const categoriesForType = (t) =>
      t === 'income' ? Calc.INCOME_CATEGORIES : Calc.EXPENSE_CATEGORIES;

    openModal(
      isEdit ? 'Edit Transaction' : 'Add Transaction',
      `<form id="tx-form" class="form-grid" novalidate>
        <div class="form-field full">
          <label for="txf-title">Transaction Title *</label>
          <input id="txf-title" class="input" type="text" maxlength="100" required value="${esc(existingTx?.title || '')}" placeholder="e.g. Hostel Mess, Internship Stipend" />
        </div>
        <div class="form-field">
          <label for="txf-type">Type *</label>
          <select id="txf-type" class="select">
            <option value="expense" ${type === 'expense' ? 'selected' : ''}>Expense</option>
            <option value="income" ${type === 'income' ? 'selected' : ''}>Income</option>
          </select>
        </div>
        <div class="form-field">
          <label for="txf-amount">Amount (${esc(appState.data.settings.currency)}) *</label>
          <input id="txf-amount" class="input" type="number" min="1" step="0.01" required value="${existingTx ? existingTx.amount : ''}" placeholder="0" />
        </div>
        <div class="form-field">
          <label for="txf-category">Category *</label>
          <select id="txf-category" class="select">
            ${categoriesForType(type)
              .map(
                (c) =>
                  `<option value="${esc(c)}" ${existingTx?.category === c ? 'selected' : ''}>${esc(c)}</option>`
              )
              .join('')}
          </select>
        </div>
        <div class="form-field">
          <label for="txf-date">Date *</label>
          <input id="txf-date" class="input" type="date" required value="${esc(existingTx?.date || defaultDate)}" />
        </div>
        <div class="form-field full">
          <label for="txf-method">Payment Method</label>
          <select id="txf-method" class="select">
            ${Calc.PAYMENT_METHODS.map(
              (m) =>
                `<option value="${esc(m)}" ${existingTx?.paymentMethod === m ? 'selected' : ''}>${esc(m)}</option>`
            ).join('')}
          </select>
        </div>
        <div class="form-field full">
          <label for="txf-notes">Notes (Optional)</label>
          <textarea id="txf-notes" class="textarea" rows="2" placeholder="Optional details...">${esc(existingTx?.notes || '')}</textarea>
        </div>
        <div id="txf-error" class="form-error full hidden"></div>
        <div class="modal-actions full">
          <button class="btn btn-outline" type="button" data-action="close-modal">Cancel</button>
          <button class="btn btn-primary" type="submit">${isEdit ? 'Save Changes' : 'Add Transaction'}</button>
        </div>
      </form>`,
      (body) => {
        const typeEl = body.querySelector('#txf-type');
        const catEl = body.querySelector('#txf-category');
        typeEl.addEventListener('change', () => {
          const list = categoriesForType(typeEl.value);
          catEl.innerHTML = list.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
        });

        body.querySelector('#tx-form').addEventListener('submit', (e) => {
          e.preventDefault();
          const title = body.querySelector('#txf-title').value.trim();
          const amount = Number(body.querySelector('#txf-amount').value);
          const date = body.querySelector('#txf-date').value;
          const errEl = body.querySelector('#txf-error');

          if (!title) {
            errEl.textContent = 'Please enter a transaction title.';
            errEl.classList.remove('hidden');
            return;
          }
          if (!Number.isFinite(amount) || amount <= 0) {
            errEl.textContent = 'Amount must be a positive number greater than 0.';
            errEl.classList.remove('hidden');
            return;
          }
          if (!date) {
            errEl.textContent = 'Please select a valid date.';
            errEl.classList.remove('hidden');
            return;
          }

          const now = new Date().toISOString();
          const tx = {
            id: existingTx ? existingTx.id : uidGen('tx'),
            title,
            amount,
            type: typeEl.value,
            category: catEl.value,
            date,
            paymentMethod: body.querySelector('#txf-method').value,
            notes: body.querySelector('#txf-notes').value.trim(),
            linkedPurchaseId: existingTx?.linkedPurchaseId,
            createdAt: existingTx?.createdAt || now,
            updatedAt: now,
          };

          if (isEdit) {
            appState.data.transactions = appState.data.transactions.map((item) =>
              item.id === tx.id ? tx : item
            );
          } else {
            appState.data.transactions.unshift(tx);
            appState.selectedMonth = Calc.getMonthKeyFromDate(date) || appState.selectedMonth;
          }

          persistState();
          syncCloudDoc('transactions', tx.id, tx);
          closeModal();
          showToast('success', isEdit ? 'Transaction updated' : 'Transaction added', title);
          render();
        });
      }
    );
  }

  function openPurchaseModal(existing = null) {
    const isEdit = Boolean(existing);
    openModal(
      isEdit ? 'Edit Planned Purchase' : 'Plan a New Purchase',
      `<form id="pur-form" class="form-grid" novalidate>
        <div class="form-field full">
          <label for="pf-name">Product Name *</label>
          <input id="pf-name" class="input" type="text" required value="${esc(existing?.name || '')}" placeholder="e.g. Mechanical Keyboard, Running Shoes" />
        </div>
        <div class="form-field">
          <label for="pf-cat">Category *</label>
          <select id="pf-cat" class="select">
            ${Calc.EXPENSE_CATEGORIES.map(
              (c) =>
                `<option value="${esc(c)}" ${(existing?.category || 'Shopping') === c ? 'selected' : ''}>${esc(c)}</option>`
            ).join('')}
          </select>
        </div>
        <div class="form-field">
          <label for="pf-price">Estimated Price *</label>
          <input id="pf-price" class="input" type="number" min="1" step="1" required value="${existing ? existing.estimatedPrice : ''}" placeholder="2500" />
        </div>
        <div class="form-field">
          <label for="pf-priority">Priority</label>
          <select id="pf-priority" class="select">
            <option value="high" ${existing?.priority === 'high' ? 'selected' : ''}>High</option>
            <option value="medium" ${!existing || existing?.priority === 'medium' ? 'selected' : ''}>Medium</option>
            <option value="low" ${existing?.priority === 'low' ? 'selected' : ''}>Low</option>
          </select>
        </div>
        <div class="form-field">
          <label for="pf-saved">Already Saved for Item</label>
          <input id="pf-saved" class="input" type="number" min="0" step="1" value="${existing ? existing.savedAmount : 0}" />
        </div>
        <div class="form-field">
          <label for="pf-deadline">Target Deadline (Optional)</label>
          <input id="pf-deadline" class="input" type="date" value="${esc(existing?.deadline || '')}" />
        </div>
        <div class="form-field">
          <label for="pf-img">Product Image URL (Optional)</label>
          <input id="pf-img" class="input" type="url" value="${esc(existing?.imageUrl || '')}" placeholder="https://..." />
        </div>
        <div class="form-field full">
          <label for="pf-notes">Notes (Optional)</label>
          <textarea id="pf-notes" class="textarea" rows="2">${esc(existing?.notes || '')}</textarea>
        </div>
        <div id="pf-error" class="form-error full hidden"></div>
        <div class="modal-actions full">
          <button class="btn btn-outline" type="button" data-action="close-modal">Cancel</button>
          <button class="btn btn-primary" type="submit">${isEdit ? 'Save Changes' : 'Evaluate Purchase'}</button>
        </div>
      </form>`,
      (body) => {
        body.querySelector('#pur-form').addEventListener('submit', (e) => {
          e.preventDefault();
          const name = body.querySelector('#pf-name').value.trim();
          const estimatedPrice = Number(body.querySelector('#pf-price').value);
          const savedAmount = Number(body.querySelector('#pf-saved').value || 0);
          const errEl = body.querySelector('#pf-error');

          if (!name) {
            errEl.textContent = 'Product name is required.';
            errEl.classList.remove('hidden');
            return;
          }
          if (!Number.isFinite(estimatedPrice) || estimatedPrice <= 0) {
            errEl.textContent = 'Estimated price must be greater than 0.';
            errEl.classList.remove('hidden');
            return;
          }
          if (!Number.isFinite(savedAmount) || savedAmount < 0) {
            errEl.textContent = 'Saved amount cannot be negative.';
            errEl.classList.remove('hidden');
            return;
          }

          const now = new Date().toISOString();
          const item = {
            id: existing ? existing.id : uidGen('pur'),
            name,
            category: body.querySelector('#pf-cat').value,
            estimatedPrice,
            priority: body.querySelector('#pf-priority').value,
            deadline: body.querySelector('#pf-deadline').value || undefined,
            savedAmount,
            imageUrl: body.querySelector('#pf-img').value.trim() || undefined,
            notes: body.querySelector('#pf-notes').value.trim(),
            status: existing?.status || 'planned',
            purchasedAt: existing?.purchasedAt,
            linkedTransactionId: existing?.linkedTransactionId,
            createdAt: existing?.createdAt || now,
            updatedAt: now,
          };

          if (isEdit) {
            appState.data.purchases = appState.data.purchases.map((p) =>
              p.id === item.id ? item : p
            );
          } else {
            appState.data.purchases.unshift(item);
          }

          persistState();
          syncCloudDoc('purchases', item.id, item);
          closeModal();
          showToast('success', isEdit ? 'Purchase updated' : 'Purchase added to planner', name);
          render();
        });
      }
    );
  }

  function openGoalModal(existing = null) {
    const isEdit = Boolean(existing);
    openModal(
      isEdit ? 'Edit Savings Goal' : 'Create Savings Goal',
      `<form id="goal-form" class="form-grid" novalidate>
        <div class="form-field full">
          <label for="gf-name">Goal Name *</label>
          <input id="gf-name" class="input" type="text" required value="${esc(existing?.name || '')}" placeholder="e.g. Buy a Laptop, Emergency Fund" />
        </div>
        <div class="form-field">
          <label for="gf-target">Target Amount *</label>
          <input id="gf-target" class="input" type="number" min="1" required value="${existing ? existing.targetAmount : ''}" />
        </div>
        <div class="form-field">
          <label for="gf-current">Current Saved Amount</label>
          <input id="gf-current" class="input" type="number" min="0" value="${existing ? existing.currentAmount : 0}" />
        </div>
        <div class="form-field">
          <label for="gf-date">Target Date (Optional)</label>
          <input id="gf-date" class="input" type="date" value="${esc(existing?.targetDate || '')}" />
        </div>
        <div class="form-field">
          <label for="gf-priority">Priority</label>
          <select id="gf-priority" class="select">
            <option value="high" ${!existing || existing?.priority === 'high' ? 'selected' : ''}>High</option>
            <option value="medium" ${existing?.priority === 'medium' ? 'selected' : ''}>Medium</option>
            <option value="low" ${existing?.priority === 'low' ? 'selected' : ''}>Low</option>
          </select>
        </div>
        <div class="form-field full">
          <label for="gf-notes">Notes (Optional)</label>
          <textarea id="gf-notes" class="textarea" rows="2">${esc(existing?.notes || '')}</textarea>
        </div>
        <div id="gf-error" class="form-error full hidden"></div>
        <div class="modal-actions full">
          <button class="btn btn-outline" type="button" data-action="close-modal">Cancel</button>
          <button class="btn btn-primary" type="submit">${isEdit ? 'Save Changes' : 'Create Goal'}</button>
        </div>
      </form>`,
      (body) => {
        body.querySelector('#goal-form').addEventListener('submit', (e) => {
          e.preventDefault();
          const name = body.querySelector('#gf-name').value.trim();
          const targetAmount = Number(body.querySelector('#gf-target').value);
          const currentAmount = Number(body.querySelector('#gf-current').value || 0);
          const errEl = body.querySelector('#gf-error');

          if (!name) {
            errEl.textContent = 'Goal name is required.';
            errEl.classList.remove('hidden');
            return;
          }
          if (!Number.isFinite(targetAmount) || targetAmount <= 0) {
            errEl.textContent = 'Target amount must be greater than 0.';
            errEl.classList.remove('hidden');
            return;
          }
          if (!Number.isFinite(currentAmount) || currentAmount < 0) {
            errEl.textContent = 'Current saved amount cannot be negative.';
            errEl.classList.remove('hidden');
            return;
          }

          const now = new Date().toISOString();
          const goal = {
            id: existing ? existing.id : uidGen('goal'),
            name,
            targetAmount,
            currentAmount,
            targetDate: body.querySelector('#gf-date').value || undefined,
            priority: body.querySelector('#gf-priority').value,
            notes: body.querySelector('#gf-notes').value.trim(),
            createdAt: existing?.createdAt || now,
            updatedAt: now,
          };

          if (isEdit) {
            appState.data.goals = appState.data.goals.map((g) => (g.id === goal.id ? goal : g));
          } else {
            appState.data.goals.unshift(goal);
          }

          persistState();
          syncCloudDoc('goals', goal.id, goal);
          closeModal();
          showToast('success', isEdit ? 'Goal updated' : 'Savings goal created', name);
          render();
        });
      }
    );
  }

  function openGoalTransferModal(goal, mode) {
    const isDeposit = mode === 'deposit';
    openModal(
      isDeposit ? `Add Money to "${goal.name}"` : `Withdraw from "${goal.name}"`,
      `<form id="goal-tx-form" class="list-stack" novalidate>
        <p class="text-sm text-muted">Current saved: <strong class="tabular-nums">${esc(Calc.formatCurrency(goal.currentAmount, appState.data.settings.currency))}</strong></p>
        <div class="form-field">
          <label for="gtf-amount">Amount *</label>
          <input id="gtf-amount" class="input" type="number" min="1" step="1" required placeholder="500" />
        </div>
        <div id="gtf-error" class="form-error hidden"></div>
        <div class="modal-actions">
          <button class="btn btn-outline" type="button" data-action="close-modal">Cancel</button>
          <button class="btn ${isDeposit ? 'btn-primary' : 'btn-danger'}" type="submit">${isDeposit ? 'Add Contribution' : 'Record Withdrawal'}</button>
        </div>
      </form>`,
      (body) => {
        body.querySelector('#goal-tx-form').addEventListener('submit', (e) => {
          e.preventDefault();
          const amt = Number(body.querySelector('#gtf-amount').value);
          const errEl = body.querySelector('#gtf-error');
          if (!Number.isFinite(amt) || amt <= 0) {
            errEl.textContent = 'Enter a valid positive amount.';
            errEl.classList.remove('hidden');
            return;
          }
          if (!isDeposit && amt > goal.currentAmount) {
            errEl.textContent = 'Cannot withdraw more than the currently saved goal balance.';
            errEl.classList.remove('hidden');
            return;
          }

          const updated = {
            ...goal,
            currentAmount: isDeposit ? goal.currentAmount + amt : goal.currentAmount - amt,
            updatedAt: new Date().toISOString(),
          };
          appState.data.goals = appState.data.goals.map((g) =>
            g.id === updated.id ? updated : g
          );
          persistState();
          syncCloudDoc('goals', updated.id, updated);
          closeModal();
          showToast(
            'success',
            isDeposit ? 'Contribution added' : 'Withdrawal recorded',
            `${goal.name}`
          );
          render();
        });
      }
    );
  }

  function openBudgetEditorModal() {
    const budget = getActiveBudget(appState.selectedMonth);
    openModal(
      `Monthly Budget — ${Calc.formatMonthLabel(appState.selectedMonth)}`,
      `<form id="budget-form" class="form-grid" novalidate>
        <div class="form-field full">
          <label for="bf-threshold">Warning Threshold (%) — triggers "Approaching Limit"</label>
          <input id="bf-threshold" class="input" type="number" min="50" max="100" value="${budget.warningThreshold}" />
        </div>
        ${Calc.EXPENSE_CATEGORIES.map(
          (cat) => `
          <div class="form-field">
            <label for="bf-cat-${cat}">${cat} Limit</label>
            <input id="bf-cat-${cat}" data-cat="${cat}" class="input bf-cat-input" type="number" min="0" step="100" value="${budget.categories[cat] || 0}" />
          </div>`
        ).join('')}
        <div class="modal-actions full">
          <button class="btn btn-outline" type="button" data-action="close-modal">Cancel</button>
          <button class="btn btn-primary" type="submit">Save Monthly Budgets</button>
        </div>
      </form>`,
      (body) => {
        body.querySelector('#budget-form').addEventListener('submit', (e) => {
          e.preventDefault();
          const threshold = Math.min(
            100,
            Math.max(50, Number(body.querySelector('#bf-threshold').value) || 80)
          );
          const categories = {};
          body.querySelectorAll('.bf-cat-input').forEach((input) => {
            categories[input.dataset.cat] = Math.max(0, Number(input.value) || 0);
          });

          const updatedBudget = {
            month: appState.selectedMonth,
            warningThreshold: threshold,
            categories,
          };
          appState.data.budgets[appState.selectedMonth] = updatedBudget;
          persistState();
          syncCloudDoc('budgets', updatedBudget.month, updatedBudget);
          closeModal();
          showToast('success', 'Monthly budgets saved', Calc.formatMonthLabel(appState.selectedMonth));
          render();
        });
      }
    );
  }

  function openFirebaseConfigModal() {
    const current = FB.getStoredFirebaseConfig() || {};
    openModal(
      'Configure Firebase Web Project',
      `<form id="fb-form" class="list-stack">
        <p class="text-xs text-muted">Paste your Firebase Web App credentials from Firebase Console → Project Settings. Never paste server secrets here.</p>
        <div class="form-field"><label>apiKey</label><input id="fb-apiKey" class="input" required value="${esc(current.apiKey || '')}" /></div>
        <div class="form-field"><label>authDomain</label><input id="fb-authDomain" class="input" required value="${esc(current.authDomain || '')}" /></div>
        <div class="form-field"><label>projectId</label><input id="fb-projectId" class="input" required value="${esc(current.projectId || '')}" /></div>
        <div class="form-field"><label>appId</label><input id="fb-appId" class="input" required value="${esc(current.appId || '')}" /></div>
        <div class="modal-actions">
          <button class="btn btn-ghost" type="button" data-action="clear-firebase">Clear Config</button>
          <button class="btn btn-primary" type="submit">Save Firebase Config</button>
        </div>
      </form>`,
      (body) => {
        body.querySelector('#fb-form').addEventListener('submit', (e) => {
          e.preventDefault();
          FB.saveFirebaseConfig({
            apiKey: body.querySelector('#fb-apiKey').value.trim(),
            authDomain: body.querySelector('#fb-authDomain').value.trim(),
            projectId: body.querySelector('#fb-projectId').value.trim(),
            appId: body.querySelector('#fb-appId').value.trim(),
          });
          closeModal();
          showToast('success', 'Firebase config saved', 'You can now sign in with Google.');
          render();
        });
      }
    );
  }

  /* ================= Actions & Page Event Binding ================= */
  function markPurchaseAsBought(purchaseId) {
    const purchase = appState.data.purchases.find((p) => p.id === purchaseId);
    if (!purchase) return;
    if (purchase.status === 'purchased' || purchase.linkedTransactionId) {
      showToast('warning', 'Already marked as purchased', 'Duplicate transaction prevented.');
      return;
    }

    const now = new Date().toISOString();
    const txId = uidGen('tx');
    const txDate = `${appState.selectedMonth}-${String(new Date().getDate()).padStart(2, '0')}`;
    const newTx = {
      id: txId,
      title: `Purchased: ${purchase.name}`,
      amount: purchase.estimatedPrice,
      type: 'expense',
      category: purchase.category,
      date: txDate,
      paymentMethod: 'UPI',
      notes: 'Created automatically from Smart Purchase Planner',
      linkedPurchaseId: purchase.id,
      createdAt: now,
      updatedAt: now,
    };

    const updatedPurchase = {
      ...purchase,
      status: 'purchased',
      purchasedAt: now,
      linkedTransactionId: txId,
      updatedAt: now,
    };

    appState.data.transactions.unshift(newTx);
    appState.data.purchases = appState.data.purchases.map((p) =>
      p.id === purchase.id ? updatedPurchase : p
    );

    persistState();
    syncCloudDoc('transactions', newTx.id, newTx);
    syncCloudDoc('purchases', updatedPurchase.id, updatedPurchase);
    showToast('success', 'Marked as purchased', 'Expense transaction recorded without duplicates.');
    render();
  }

  function bindPageEvents(ctx) {
    // Transactions filter bindings
    const txSearch = document.getElementById('tx-search');
    if (txSearch) {
      txSearch.addEventListener('input', (e) => {
        appState.txFilters.search = e.target.value;
        render();
        const ref = document.getElementById('tx-search');
        if (ref) {
          ref.focus();
          ref.setSelectionRange(ref.value.length, ref.value.length);
        }
      });
      document.getElementById('tx-type-filter').addEventListener('change', (e) => {
        appState.txFilters.type = e.target.value;
        render();
      });
      document.getElementById('tx-cat-filter').addEventListener('change', (e) => {
        appState.txFilters.category = e.target.value;
        render();
      });
      document.getElementById('tx-date-filter').addEventListener('change', (e) => {
        appState.txFilters.date = e.target.value;
        render();
      });
      document.getElementById('tx-sort').addEventListener('change', (e) => {
        appState.txFilters.sortBy = e.target.value;
        render();
      });
    }

    // Planner selectors
    const oppSelect = document.getElementById('opp-purchase-select');
    if (oppSelect) {
      oppSelect.addEventListener('change', (e) => {
        appState.plannerCompare.oppPurchaseId = e.target.value;
        render();
      });
    }
    const compA = document.getElementById('compare-a');
    if (compA) {
      compA.addEventListener('change', (e) => {
        appState.plannerCompare.aId = e.target.value;
        render();
      });
      document.getElementById('compare-b').addEventListener('change', (e) => {
        appState.plannerCompare.bId = e.target.value;
        render();
      });
    }

    // Price Alternatives slider & category
    const altCat = document.getElementById('alt-category');
    if (altCat) {
      altCat.addEventListener('change', (e) => {
        const guide = Data.ILLUSTRATIVE_ALTERNATIVES.find((g) => g.id === e.target.value);
        appState.alternativesState.categoryId = e.target.value;
        if (guide) appState.alternativesState.budget = guide.defaultBudget;
        render();
      });
      document.getElementById('alt-budget-slider').addEventListener('input', (e) => {
        appState.alternativesState.budget = Number(e.target.value);
        render();
      });
      document.getElementById('alt-budget-input').addEventListener('change', (e) => {
        appState.alternativesState.budget = Number(e.target.value) || 500;
        render();
      });
    }

    // Settings form
    const settingsForm = document.getElementById('settings-form');
    if (settingsForm) {
      settingsForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const updated = {
          ...appState.data.settings,
          userName: document.getElementById('set-name').value.trim() || 'SpendWise User',
          userSubtitle: document.getElementById('set-subtitle').value.trim(),
          currency: document.getElementById('set-currency').value,
          theme: document.getElementById('set-theme').value,
          monthlyIncomeTarget: Math.max(0, Number(document.getElementById('set-income-target').value) || 0),
          protectedSavingsTarget: Math.max(0, Number(document.getElementById('set-protected').value) || 0),
          emergencyReserve: Math.max(0, Number(document.getElementById('set-emergency').value) || 0),
          defaultWarningThreshold: Math.min(100, Math.max(50, Number(document.getElementById('set-threshold').value) || 80)),
          budgetAlertsEnabled: document.getElementById('set-alerts').checked,
        };
        appState.data.settings = updated;
        persistState();
        syncCloudDoc('meta', 'settings', updated);
        showToast('success', 'Settings saved', `Currency: ${updated.currency} • Theme: ${updated.theme}`);
        render();
      });
    }
  }

  /* ================= AI Drawer Logic ================= */
  function renderAIMessages() {
    const container = document.getElementById('ai-messages');
    container.innerHTML = appState.aiMessages
      .map(
        (m) => `
      <div class="ai-bubble ${m.role === 'user' ? 'user' : 'assistant'}">
        ${esc(m.text)}
        ${m.meta ? `<div class="text-xs text-muted" style="margin-top:6px;">${esc(m.meta)}</div>` : ''}
      </div>`
      )
      .join('');
    container.scrollTop = container.scrollHeight;
  }

  async function handleAIQuestion(question) {
    if (!question.trim() || appState.aiBusy) return;
    appState.aiBusy = true;
    appState.aiMessages.push({ role: 'user', text: question.trim() });
    appState.aiMessages.push({ role: 'assistant', text: 'Analyzing your deterministic budget numbers...' });
    renderAIMessages();

    const ctx = getContextSnapshot();
    const summary = AI.buildFinancialSummary(
      ctx.month,
      ctx.currency,
      ctx.metrics,
      ctx.categoryStatuses,
      appState.data.purchases,
      ctx.purchaseEvaluations,
      appState.data.goals
    );
    const result = await AI.askQuestion(question.trim(), summary);

    appState.aiMessages.pop();
    appState.aiMessages.push({
      role: 'assistant',
      text: result.answer,
      meta:
        result.source === 'gemini'
          ? `Powered by Gemini (${result.model || 'server-side'})`
          : 'Deterministic local financial explanation',
    });
    appState.aiBusy = false;
    renderAIMessages();
  }

  /* ================= Global Delegated Event Listeners ================= */
  function initEventListeners() {
    // Route navigation
    window.addEventListener('hashchange', () => {
      const hash = window.location.hash.replace('#', '');
      if (ROUTES.some((r) => r.id === hash)) {
        appState.route = hash;
        render();
      }
    });

    // Global clicks
    document.addEventListener('click', async (e) => {
      const routeLink = e.target.closest('[data-route]');
      if (routeLink) {
        appState.route = routeLink.dataset.route;
        document.getElementById('sidebar').classList.remove('open');
        document.getElementById('sidebar-backdrop').classList.remove('open');
        render();
      }

      const actionBtn = e.target.closest('[data-action]');
      if (!actionBtn) {
        // Close popovers when clicking outside
        if (!e.target.closest('.popover-anchor')) {
          document.getElementById('notifications-popover').classList.add('hidden');
          document.getElementById('profile-popover').classList.add('hidden');
        }
        return;
      }

      const action = actionBtn.dataset.action;
      const id = actionBtn.dataset.id;

      switch (action) {
        case 'close-modal':
          closeModal();
          break;
        case 'new-transaction':
          openTransactionModal();
          break;
        case 'edit-tx':
          openTransactionModal(appState.data.transactions.find((t) => t.id === id));
          break;
        case 'delete-tx':
          openConfirm(
            'Delete Transaction',
            'Are you sure you want to delete this transaction? Dashboard calculations will update immediately.',
            () => {
              appState.data.transactions = appState.data.transactions.filter((t) => t.id !== id);
              persistState();
              removeCloudDoc('transactions', id);
              showToast('info', 'Transaction deleted');
              render();
            },
            'Delete'
          );
          break;
        case 'clear-tx-filters':
          appState.txFilters = { search: '', type: 'all', category: 'all', date: '', sortBy: 'date-desc' };
          appState.globalSearch = '';
          document.getElementById('global-search-input').value = '';
          render();
          break;
        case 'new-purchase':
          openPurchaseModal();
          break;
        case 'edit-purchase':
          openPurchaseModal(appState.data.purchases.find((p) => p.id === id));
          break;
        case 'delete-purchase':
          openConfirm(
            'Remove Planned Purchase',
            'Remove this item from your Purchase Planner?',
            () => {
              appState.data.purchases = appState.data.purchases.filter((p) => p.id !== id);
              persistState();
              removeCloudDoc('purchases', id);
              showToast('info', 'Planned purchase removed');
              render();
            },
            'Remove'
          );
          break;
        case 'mark-purchased':
          openConfirm(
            'Mark as Purchased',
            'This will mark the item as purchased and create a matching expense transaction in the selected month.',
            () => markPurchaseAsBought(id),
            'Confirm Purchase'
          );
          break;
        case 'new-goal':
          openGoalModal();
          break;
        case 'edit-goal':
          openGoalModal(appState.data.goals.find((g) => g.id === id));
          break;
        case 'delete-goal':
          openConfirm(
            'Delete Savings Goal',
            'Are you sure you want to remove this savings goal?',
            () => {
              appState.data.goals = appState.data.goals.filter((g) => g.id !== id);
              persistState();
              removeCloudDoc('goals', id);
              showToast('info', 'Savings goal deleted');
              render();
            },
            'Delete'
          );
          break;
        case 'goal-deposit': {
          const g = appState.data.goals.find((item) => item.id === id);
          if (g) openGoalTransferModal(g, 'deposit');
          break;
        }
        case 'goal-withdraw': {
          const g = appState.data.goals.find((item) => item.id === id);
          if (g) openGoalTransferModal(g, 'withdraw');
          break;
        }
        case 'edit-budgets':
          openBudgetEditorModal();
          break;
        case 'export-csv':
          Storage.exportTransactionsCsv(appState.data.transactions);
          showToast('success', 'CSV exported', `${appState.data.transactions.length} transactions downloaded`);
          break;
        case 'reset-demo-quick':
        case 'reset-demo-confirm':
          openConfirm(
            'Reset Demo Dataset',
            'Restore the realistic student demo data (transactions, budgets, goals, and planned purchases)?',
            () => {
              appState.data = Storage.resetToDemo(appState.uid);
              appState.selectedMonth = Calc.getCurrentMonthKey();
              showToast('success', 'Demo data restored');
              render();
            },
            'Reset Demo'
          );
          break;
        case 'clear-all-confirm':
          openConfirm(
            'Clear All Financial Records',
            'This removes all transactions, budgets, purchases, and goals so you can start completely fresh.',
            () => {
              appState.data = Storage.clearAllRecords(appState.uid, appState.data.settings.theme);
              showToast('warning', 'All financial records cleared');
              render();
            },
            'Clear Everything'
          );
          break;
        case 'dismiss-banner':
          appState.data.bannerDismissed = true;
          persistState();
          renderShell();
          break;
        case 'go-settings':
          document.getElementById('profile-popover').classList.add('hidden');
          window.location.hash = '#settings';
          break;
        case 'configure-firebase':
          openFirebaseConfigModal();
          break;
        case 'clear-firebase':
          FB.clearFirebaseConfig();
          closeModal();
          showToast('info', 'Firebase configuration cleared');
          render();
          break;
        case 'google-signin':
          try {
            const user = await FB.signInWithGoogle();
            appState.user = user;
            appState.uid = user.uid;
            const cloud = await FB.loadCloudSnapshot(user.uid);
            if (cloud && (cloud.transactions.length > 0 || cloud.settings)) {
              appState.data = {
                settings: cloud.settings || appState.data.settings,
                transactions: cloud.transactions,
                budgets: cloud.budgets,
                purchases: cloud.purchases,
                goals: cloud.goals,
                isDemoMode: false,
                bannerDismissed: true,
              };
            }
            showToast('success', 'Signed in with Google', user.email);
            render();
          } catch (err) {
            showToast('error', 'Google Sign-In failed', err.message);
          }
          break;
        case 'google-signout':
          await FB.signOutUser();
          appState.user = null;
          appState.uid = 'demo-user';
          appState.data = Storage.loadState('demo-user');
          showToast('info', 'Signed out', 'Returned to local demo workspace.');
          render();
          break;
      }
    });

    // Shell buttons
    document.getElementById('open-sidebar-btn').addEventListener('click', () => {
      document.getElementById('sidebar').classList.add('open');
      document.getElementById('sidebar-backdrop').classList.add('open');
    });
    const closeSidebar = () => {
      document.getElementById('sidebar').classList.remove('open');
      document.getElementById('sidebar-backdrop').classList.remove('open');
    };
    document.getElementById('close-sidebar-btn').addEventListener('click', closeSidebar);
    document.getElementById('sidebar-backdrop').addEventListener('click', closeSidebar);

    document.getElementById('month-selector').addEventListener('change', (e) => {
      if (e.target.value) {
        appState.selectedMonth = e.target.value;
        render();
      }
    });
    document.getElementById('prev-month-btn').addEventListener('click', () => {
      appState.selectedMonth = Calc.shiftMonthKey(appState.selectedMonth, -1);
      render();
    });
    document.getElementById('next-month-btn').addEventListener('click', () => {
      appState.selectedMonth = Calc.shiftMonthKey(appState.selectedMonth, 1);
      render();
    });

    document.getElementById('global-search-input').addEventListener('input', (e) => {
      appState.globalSearch = e.target.value;
      if (e.target.value.trim() && appState.route !== 'transactions') {
        appState.route = 'transactions';
        window.location.hash = '#transactions';
      } else {
        render();
      }
    });

    document.getElementById('theme-toggle-btn').addEventListener('click', () => {
      const nextTheme = appState.data.settings.theme === 'dark' ? 'light' : 'dark';
      appState.data.settings.theme = nextTheme;
      persistState();
      applyTheme(nextTheme);
      const setThemeEl = document.getElementById('set-theme');
      if (setThemeEl) setThemeEl.value = nextTheme;
    });

    window.addEventListener('resize', () => {
      if (window.innerWidth > 860) closeSidebar();
    });

    document.getElementById('notifications-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      document.getElementById('profile-popover').classList.add('hidden');
      document.getElementById('notifications-popover').classList.toggle('hidden');
    });

    document.getElementById('profile-menu-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      document.getElementById('notifications-popover').classList.add('hidden');
      document.getElementById('profile-popover').classList.toggle('hidden');
    });

    // Modal & Confirm close
    document.getElementById('sw-modal-close').addEventListener('click', closeModal);
    document.getElementById('sw-modal-overlay').addEventListener('click', (e) => {
      if (e.target.id === 'sw-modal-overlay') closeModal();
    });
    document.getElementById('sw-confirm-cancel').addEventListener('click', closeConfirm);
    document.getElementById('sw-confirm-ok').addEventListener('click', () => {
      const fn = confirmCallback;
      closeConfirm();
      if (typeof fn === 'function') fn();
    });

    // AI Drawer
    const toggleAI = (open) => {
      document.getElementById('sw-ai-drawer').classList.toggle('hidden', !open);
      if (open) renderAIMessages();
    };
    document.getElementById('topbar-ai-btn').addEventListener('click', () => toggleAI(true));
    document.getElementById('open-ai-sidebar-btn').addEventListener('click', () => toggleAI(true));
    document.getElementById('close-ai-drawer-btn').addEventListener('click', () => toggleAI(false));
    document.querySelectorAll('.ai-quick-prompt').forEach((btn) => {
      btn.addEventListener('click', () => handleAIQuestion(btn.dataset.prompt));
    });
    document.getElementById('ai-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('ai-question-input');
      const q = input.value;
      input.value = '';
      handleAIQuestion(q);
    });

    // Escape key closes overlays
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeModal();
        closeConfirm();
        toggleAI(false);
        document.getElementById('notifications-popover').classList.add('hidden');
        document.getElementById('profile-popover').classList.add('hidden');
      }
    });
  }

  /* ================= Boot ================= */
  function initIcons() {
    document.getElementById('close-sidebar-btn').innerHTML = icon('close', 18);
    document.getElementById('open-sidebar-btn').innerHTML = icon('menu', 18);
    document.getElementById('topbar-search-icon').innerHTML = icon('search', 15);
    document.getElementById('notifications-btn').innerHTML = icon('bell', 17);
    document.getElementById('sw-modal-close').innerHTML = icon('close', 18);
    document.getElementById('close-ai-drawer-btn').innerHTML = icon('close', 18);
    document.getElementById('sidebar-ai-icon').innerHTML = icon('sparkles', 16);
    document.getElementById('ai-drawer-logo').innerHTML = icon('sparkles', 18);
  }

  document.addEventListener('DOMContentLoaded', () => {
    const hash = window.location.hash.replace('#', '');
    if (ROUTES.some((r) => r.id === hash)) {
      appState.route = hash;
    }
    initIcons();
    initEventListeners();
    render();
  });
})(window);
