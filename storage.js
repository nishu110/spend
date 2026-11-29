/* LocalStorage persistence, demo seeding, and CSV export */
(function (global) {
  const Data = global.SpendWiseData;
  const STORAGE_PREFIX = 'spendwise_html_v1_';

  function getKey(uid = 'demo-user') {
    return `${STORAGE_PREFIX}${uid}`;
  }

  function loadState(uid = 'demo-user') {
    try {
      const raw = localStorage.getItem(getKey(uid));
      if (raw) {
        const parsed = JSON.parse(raw);
        const fallback = Data.createDemoDataset();
        return {
          settings: { ...fallback.settings, ...(parsed.settings || {}) },
          transactions: Array.isArray(parsed.transactions) ? parsed.transactions : fallback.transactions,
          budgets: parsed.budgets && typeof parsed.budgets === 'object' ? parsed.budgets : fallback.budgets,
          purchases: Array.isArray(parsed.purchases) ? parsed.purchases : fallback.purchases,
          goals: Array.isArray(parsed.goals) ? parsed.goals : fallback.goals,
          isDemoMode: parsed.isDemoMode ?? true,
          bannerDismissed: parsed.bannerDismissed ?? false,
        };
      }
    } catch (err) {
      console.warn('Could not read local SpendWise state:', err);
    }

    const demo = Data.createDemoDataset();
    const initial = { ...demo, isDemoMode: true, bannerDismissed: false };
    saveState(uid, initial);
    return initial;
  }

  function saveState(uid, state) {
    try {
      localStorage.setItem(getKey(uid), JSON.stringify(state));
    } catch (err) {
      console.warn('Could not persist local SpendWise state:', err);
    }
  }

  function resetToDemo(uid = 'demo-user') {
    const demo = Data.createDemoDataset();
    const state = { ...demo, isDemoMode: true, bannerDismissed: false };
    saveState(uid, state);
    return state;
  }

  function clearAllRecords(uid = 'demo-user', theme = 'dark') {
    const base = Data.createDemoDataset().settings;
    const empty = {
      settings: {
        ...base,
        theme,
        userName: 'SpendWise User',
        userSubtitle: 'Personal Finance Workspace',
      },
      transactions: [],
      budgets: {},
      purchases: [],
      goals: [],
      isDemoMode: false,
      bannerDismissed: true,
    };
    saveState(uid, empty);
    return empty;
  }

  function csvEscape(val) {
    const s = val === undefined || val === null ? '' : String(val);
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  }

  function exportTransactionsCsv(transactions, filename = 'spendwise-transactions.csv') {
    const headers = ['ID', 'Title', 'Type', 'Category', 'Amount', 'Date', 'Payment Method', 'Notes'];
    const rows = (transactions || []).map((t) =>
      [
        csvEscape(t.id),
        csvEscape(t.title),
        csvEscape(t.type),
        csvEscape(t.category),
        csvEscape(t.amount),
        csvEscape(t.date),
        csvEscape(t.paymentMethod),
        csvEscape(t.notes || ''),
      ].join(',')
    );
    const csv = [headers.join(','), ...rows].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  global.SpendWiseStorage = {
    loadState,
    saveState,
    resetToDemo,
    clearAllRecords,
    exportTransactionsCsv,
  };
})(window);
