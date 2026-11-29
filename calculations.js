/* SpendWise Deterministic Financial Calculation Engine (Browser + Node UMD) */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.SpendWiseCalc = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  const EXPENSE_CATEGORIES = [
    'Food',
    'Travel',
    'Shopping',
    'Education',
    'Bills',
    'Entertainment',
    'Health',
    'Other',
  ];

  const INCOME_CATEGORIES = [
    'Allowance',
    'Internship',
    'Freelance',
    'Scholarship',
    'Gift',
    'Other',
  ];

  const PAYMENT_METHODS = ['UPI', 'Debit Card', 'Cash', 'Net Banking', 'Credit Card'];

  const CURRENCY_CONFIG = {
    INR: { locale: 'en-IN', symbol: '₹' },
    USD: { locale: 'en-US', symbol: '$' },
    EUR: { locale: 'de-DE', symbol: '€' },
    GBP: { locale: 'en-GB', symbol: '£' },
  };

  function safeNumber(value, fallback = 0) {
    const num = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(num) ? num : fallback;
  }

  function formatCurrency(amount, currency = 'INR', options = {}) {
    const value = safeNumber(amount, 0);
    const config = CURRENCY_CONFIG[currency] || CURRENCY_CONFIG.INR;
    const decimals =
      typeof options.decimals === 'number'
        ? options.decimals
        : Math.abs(value % 1) > 0.009
          ? 2
          : 0;

    if (options.compact && Math.abs(value) >= 100000 && currency === 'INR') {
      const lakhs = Math.abs(value) / 100000;
      return `${value < 0 ? '-' : ''}${config.symbol}${lakhs.toFixed(1)}L`;
    }

    try {
      return new Intl.NumberFormat(config.locale, {
        style: 'currency',
        currency,
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      }).format(value);
    } catch {
      const sign = value < 0 ? '-' : '';
      return `${sign}${config.symbol}${Math.abs(value).toFixed(decimals)}`;
    }
  }

  function getCurrentMonthKey(refDate = new Date()) {
    const year = refDate.getFullYear();
    const month = String(refDate.getMonth() + 1).padStart(2, '0');
    return `${year}-${month}`;
  }

  function getTodayDateString(refDate = new Date()) {
    const year = refDate.getFullYear();
    const month = String(refDate.getMonth() + 1).padStart(2, '0');
    const day = String(refDate.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function getMonthKeyFromDate(dateStr) {
    if (!dateStr || typeof dateStr !== 'string' || dateStr.length < 7) return '';
    return dateStr.slice(0, 7);
  }

  function shiftMonthKey(monthKey, deltaMonths) {
    const [y, m] = String(monthKey).split('-').map(Number);
    if (!Number.isFinite(y) || !Number.isFinite(m)) return getCurrentMonthKey();
    const dt = new Date(y, m - 1 + deltaMonths, 1);
    return getCurrentMonthKey(dt);
  }

  function getPreviousMonthKey(monthKey) {
    return shiftMonthKey(monthKey, -1);
  }

  function getRecentMonthKeys(anchorMonth, count = 6) {
    const keys = [];
    for (let i = count - 1; i >= 0; i--) {
      keys.push(shiftMonthKey(anchorMonth, -i));
    }
    return keys;
  }

  function formatMonthLabel(monthKey) {
    const [y, m] = String(monthKey).split('-').map(Number);
    if (!Number.isFinite(y) || !Number.isFinite(m)) return monthKey;
    return new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' }).format(
      new Date(y, m - 1, 1)
    );
  }

  function formatShortMonthLabel(monthKey) {
    const [y, m] = String(monthKey).split('-').map(Number);
    if (!Number.isFinite(y) || !Number.isFinite(m)) return monthKey;
    return new Intl.DateTimeFormat('en-IN', { month: 'short', year: '2-digit' }).format(
      new Date(y, m - 1, 1)
    );
  }

  function formatDisplayDate(dateStr) {
    if (!dateStr) return 'No target date';
    const dt = new Date(`${dateStr}T00:00:00`);
    if (Number.isNaN(dt.getTime())) return dateStr;
    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(dt);
  }

  function calculateMonthsRemaining(targetDate, fromDate = new Date()) {
    if (!targetDate) return null;
    const target = new Date(`${targetDate}T00:00:00`);
    if (Number.isNaN(target.getTime())) return null;
    const yearDiff = target.getFullYear() - fromDate.getFullYear();
    const monthDiff = target.getMonth() - fromDate.getMonth();
    const dayFraction = (target.getDate() - fromDate.getDate()) / 30;
    const raw = yearDiff * 12 + monthDiff + dayFraction;
    if (raw <= 0) return 0;
    return Math.max(1, Math.ceil(raw));
  }

  function getTimeGreeting(date = new Date()) {
    const h = date.getHours();
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  }

  function createEmptyCategoryBudgets(defaultLimit = 0) {
    const obj = {};
    for (const cat of EXPENSE_CATEGORIES) {
      obj[cat] = defaultLimit;
    }
    return obj;
  }

  function getTransactionsForMonth(transactions, monthKey) {
    return (transactions || []).filter((tx) => getMonthKeyFromDate(tx.date) === monthKey);
  }

  function calculateCategorySpending(transactions, monthKey) {
    const totals = createEmptyCategoryBudgets(0);
    for (const tx of getTransactionsForMonth(transactions, monthKey)) {
      if (tx.type !== 'expense') continue;
      const amt = Math.max(0, safeNumber(tx.amount, 0));
      if (EXPENSE_CATEGORIES.includes(tx.category)) {
        totals[tx.category] += amt;
      } else {
        totals.Other += amt;
      }
    }
    return totals;
  }

  function calculateCategoryBudgetStatuses(transactions, budget, monthKey, defaultThreshold = 80) {
    const spentMap = calculateCategorySpending(transactions, monthKey);
    const threshold = Math.min(
      100,
      Math.max(10, safeNumber(budget?.warningThreshold, defaultThreshold))
    );

    return EXPENSE_CATEGORIES.map((category) => {
      const spent = safeNumber(spentMap[category], 0);
      const limit = Math.max(0, safeNumber(budget?.categories?.[category], 0));
      const remaining = limit - spent;
      const percentUsed = limit > 0 ? (spent / limit) * 100 : 0;

      let status = 'normal';
      if (limit <= 0) {
        status = 'unbudgeted';
      } else if (spent > limit) {
        status = 'exceeded';
      } else if (percentUsed >= threshold) {
        status = 'approaching';
      }

      return { category, spent, limit, remaining, percentUsed, status };
    });
  }

  function calculateMonthlyMetrics(transactions, budget, settings, monthKey) {
    const monthTxs = getTransactionsForMonth(transactions, monthKey);
    let totalIncome = 0;
    let totalExpenses = 0;

    for (const tx of monthTxs) {
      const amt = Math.max(0, safeNumber(tx.amount, 0));
      if (tx.type === 'income') totalIncome += amt;
      else if (tx.type === 'expense') totalExpenses += amt;
    }

    const availableBalance = totalIncome - totalExpenses;
    const savingsAmount = Math.max(0, availableBalance);
    const savingsRate = totalIncome > 0 ? (savingsAmount / totalIncome) * 100 : 0;

    const statuses = calculateCategoryBudgetStatuses(
      transactions,
      budget,
      monthKey,
      settings?.defaultWarningThreshold ?? 80
    );

    const totalBudgetLimit = statuses.reduce((s, item) => s + item.limit, 0);
    const budgetUtilization = totalBudgetLimit > 0 ? (totalExpenses / totalBudgetLimit) * 100 : 0;
    const reservedBudget = statuses.reduce(
      (s, item) => s + (item.limit > 0 ? Math.max(0, item.limit - item.spent) : 0),
      0
    );

    const protectedSavings =
      Math.max(0, safeNumber(settings?.protectedSavingsTarget, 0)) +
      Math.max(0, safeNumber(settings?.emergencyReserve, 0));

    const affordableSpendingBalance = availableBalance - protectedSavings - reservedBudget;

    return {
      month: monthKey,
      totalIncome,
      totalExpenses,
      availableBalance,
      savingsAmount,
      savingsRate,
      totalBudgetLimit,
      budgetUtilization,
      reservedBudget,
      protectedSavings,
      affordableSpendingBalance,
    };
  }

  function evaluatePurchase(purchase, metrics, categoryStatuses, currency = 'INR') {
    const purchasePrice = Math.max(0, safeNumber(purchase.estimatedPrice, 0));
    const alreadySavedForItem = Math.min(
      purchasePrice,
      Math.max(0, safeNumber(purchase.savedAmount, 0))
    );
    const netOutOfPocketCost = Math.max(0, purchasePrice - alreadySavedForItem);

    const balanceAfterPurchase = metrics.affordableSpendingBalance - netOutOfPocketCost;
    const availableBalanceAfterPurchase = metrics.availableBalance - netOutOfPocketCost;

    let percentAvailableBudgetConsumed = 0;
    if (metrics.affordableSpendingBalance > 0) {
      percentAvailableBudgetConsumed =
        (netOutOfPocketCost / metrics.affordableSpendingBalance) * 100;
    } else if (netOutOfPocketCost > 0) {
      percentAvailableBudgetConsumed = 100;
    }

    const amountStillNeeded = Math.max(
      0,
      netOutOfPocketCost - Math.max(0, metrics.affordableSpendingBalance)
    );

    const monthlySurplus = Math.max(0, metrics.savingsAmount);
    const estimatedSavingMonths =
      amountStillNeeded <= 0
        ? 0
        : monthlySurplus > 0
          ? Math.ceil(amountStillNeeded / monthlySurplus)
          : null;

    const monthsToDeadline = calculateMonthsRemaining(purchase.deadline);
    let monthlySavingsRequired = null;
    if (monthsToDeadline !== null) {
      if (netOutOfPocketCost <= 0) monthlySavingsRequired = 0;
      else if (monthsToDeadline === 0) monthlySavingsRequired = netOutOfPocketCost;
      else monthlySavingsRequired = netOutOfPocketCost / monthsToDeadline;
    }

    const catStatus = (categoryStatuses || []).find((c) => c.category === purchase.category);
    const categoryLimit = catStatus ? catStatus.limit : 0;
    const categorySpentAfterPurchase = (catStatus ? catStatus.spent : 0) + netOutOfPocketCost;
    const exceedsCategoryBudget = categoryLimit > 0 && categorySpentAfterPurchase > categoryLimit;

    const budgetImpactSummary =
      categoryLimit > 0
        ? `${purchase.category} budget usage moves to ${((categorySpentAfterPurchase / categoryLimit) * 100).toFixed(0)}% (${formatCurrency(categorySpentAfterPurchase, currency)} / ${formatCurrency(categoryLimit, currency)})`
        : `No monthly limit set for ${purchase.category}; uses ${formatCurrency(netOutOfPocketCost, currency)} from net balance.`;

    let decision = 'REVIEW BUDGET';
    let decisionTitle = 'Review Budget';
    let decisionReason = '';

    if (metrics.totalIncome <= 0 || metrics.availableBalance <= 0) {
      decision = 'REVIEW BUDGET';
      decisionTitle = 'Review Budget Before Buying';
      decisionReason =
        metrics.totalIncome <= 0
          ? 'No monthly income is recorded for the selected month. Add your income and budget limits to evaluate affordability accurately.'
          : 'Your available balance is zero or negative this month. Review expenses before making this purchase.';
    } else if (metrics.affordableSpendingBalance >= netOutOfPocketCost && !exceedsCategoryBudget) {
      decision = 'BUY NOW';
      decisionTitle = 'Safe to Buy Now';
      decisionReason = `Covers the ${formatCurrency(netOutOfPocketCost, currency)} net cost safely within your affordable balance while keeping ${formatCurrency(metrics.protectedSavings, currency)} in protected savings and all category limits intact.`;
    } else if (
      (metrics.affordableSpendingBalance >= netOutOfPocketCost && exceedsCategoryBudget) ||
      (metrics.availableBalance >= netOutOfPocketCost &&
        metrics.affordableSpendingBalance < netOutOfPocketCost)
    ) {
      decision = 'REVIEW BUDGET';
      decisionTitle = 'Review Budget & Protected Savings';
      decisionReason = exceedsCategoryBudget
        ? `Cash is available, but this purchase pushes your ${purchase.category} spending past its ${formatCurrency(categoryLimit, currency)} monthly limit.`
        : `Your raw balance (${formatCurrency(metrics.availableBalance, currency)}) covers the item, but buying now dips into protected savings (${formatCurrency(metrics.protectedSavings, currency)}) or reserved category budgets (${formatCurrency(metrics.reservedBudget, currency)}).`;
    } else {
      decision = 'SAVE FIRST';
      decisionTitle = 'Save First Recommended';
      decisionReason = `Exceeds your affordable spending balance by ${formatCurrency(amountStillNeeded, currency)}. Saving gradually protects monthly essentials and goals.`;
    }

    return {
      purchaseId: purchase.id,
      decision,
      decisionTitle,
      decisionReason,
      currentAvailableBalance: metrics.availableBalance,
      affordableSpendingBalance: metrics.affordableSpendingBalance,
      purchasePrice,
      alreadySavedForItem,
      netOutOfPocketCost,
      balanceAfterPurchase,
      availableBalanceAfterPurchase,
      percentAvailableBudgetConsumed,
      amountStillNeeded,
      estimatedSavingMonths,
      monthlySavingsRequired,
      categorySpentAfterPurchase,
      categoryLimit,
      exceedsCategoryBudget,
      budgetImpactSummary,
    };
  }

  function evaluateSavingsGoal(goal, monthlySurplus = 0) {
    const targetAmount = Math.max(0, safeNumber(goal.targetAmount, 0));
    const currentAmount = Math.max(0, safeNumber(goal.currentAmount, 0));
    const remainingAmount = Math.max(0, targetAmount - currentAmount);
    const completionPercentage =
      targetAmount > 0 ? Math.min(100, (currentAmount / targetAmount) * 100) : 0;
    const isCompleted = targetAmount > 0 && currentAmount >= targetAmount;
    const monthsRemaining = calculateMonthsRemaining(goal.targetDate);

    let suggestedMonthlyContribution = null;
    if (isCompleted) {
      suggestedMonthlyContribution = 0;
    } else if (monthsRemaining !== null) {
      suggestedMonthlyContribution =
        monthsRemaining === 0 ? remainingAmount : remainingAmount / monthsRemaining;
    } else if (monthlySurplus > 0) {
      suggestedMonthlyContribution = Math.min(
        remainingAmount,
        Math.max(500, Math.round(monthlySurplus * 0.35))
      );
    }

    let estimatedCompletionLabel = 'Set target date to calculate';
    if (isCompleted) {
      estimatedCompletionLabel = 'Goal Completed';
    } else if (goal.targetDate && monthsRemaining !== null) {
      estimatedCompletionLabel =
        monthsRemaining === 0
          ? 'Target date reached'
          : `${monthsRemaining} month${monthsRemaining === 1 ? '' : 's'} remaining`;
    } else if (suggestedMonthlyContribution && suggestedMonthlyContribution > 0) {
      const est = Math.ceil(remainingAmount / suggestedMonthlyContribution);
      estimatedCompletionLabel = `~${est} month${est === 1 ? '' : 's'} at suggested pace`;
    }

    return {
      goalId: goal.id,
      remainingAmount,
      completionPercentage,
      isCompleted,
      monthsRemaining,
      suggestedMonthlyContribution,
      estimatedCompletionLabel,
    };
  }

  function buildMonthlyTrendSeries(transactions, anchorMonth, count = 6) {
    return getRecentMonthKeys(anchorMonth, count).map((monthKey) => {
      const txs = getTransactionsForMonth(transactions, monthKey);
      const income = txs
        .filter((t) => t.type === 'income')
        .reduce((s, t) => s + Math.max(0, safeNumber(t.amount)), 0);
      const expenses = txs
        .filter((t) => t.type === 'expense')
        .reduce((s, t) => s + Math.max(0, safeNumber(t.amount)), 0);
      return {
        monthKey,
        label: formatShortMonthLabel(monthKey),
        income,
        expenses,
        savings: Math.max(0, income - expenses),
      };
    });
  }

  function generateSpendingInsights(
    transactions,
    currentMonth,
    budget,
    goals,
    settings,
    currency = 'INR'
  ) {
    const insights = [];
    const currentMetrics = calculateMonthlyMetrics(transactions, budget, settings, currentMonth);
    const prevMonth = getPreviousMonthKey(currentMonth);
    const prevTxs = getTransactionsForMonth(transactions, prevMonth);

    const currentSpent = calculateCategorySpending(transactions, currentMonth);
    const prevSpent = calculateCategorySpending(transactions, prevMonth);
    const statuses = calculateCategoryBudgetStatuses(
      transactions,
      budget,
      currentMonth,
      settings?.defaultWarningThreshold ?? 80
    );

    const nonZero = statuses.filter((s) => s.spent > 0).sort((a, b) => b.spent - a.spent);

    if (nonZero.length === 0 && currentMetrics.totalIncome === 0) {
      return [
        {
          id: 'empty-month',
          severity: 'info',
          title: 'No financial activity for this month yet',
          description:
            'Add your income and expenses in Transactions to unlock category trends, budget warnings, and savings suggestions.',
          metricLabel: 'No data',
        },
      ];
    }

    if (nonZero.length > 0) {
      const top = nonZero[0];
      const share =
        currentMetrics.totalExpenses > 0 ? (top.spent / currentMetrics.totalExpenses) * 100 : 0;
      insights.push({
        id: 'highest-category',
        severity: 'info',
        title: `${top.category} is your highest spending category`,
        description: `You spent ${formatCurrency(top.spent, currency)} on ${top.category} (${share.toFixed(1)}% of total monthly expenses).`,
        metricLabel: formatCurrency(top.spent, currency),
      });

      if (nonZero.length > 1) {
        const low = nonZero[nonZero.length - 1];
        insights.push({
          id: 'lowest-category',
          severity: 'positive',
          title: `${low.category} is your lowest active spending category`,
          description: `Only ${formatCurrency(low.spent, currency)} was spent on ${low.category} this month.`,
          metricLabel: formatCurrency(low.spent, currency),
        });
      }
    }

    const prevTotalExpenses = prevTxs
      .filter((t) => t.type === 'expense')
      .reduce((s, t) => s + Math.max(0, safeNumber(t.amount)), 0);

    if (prevTotalExpenses > 0 && currentMetrics.totalExpenses > 0) {
      const deltaPct =
        ((currentMetrics.totalExpenses - prevTotalExpenses) / prevTotalExpenses) * 100;
      if (Math.abs(deltaPct) >= 3) {
        insights.push({
          id: 'mom-total',
          severity: deltaPct > 0 ? 'warning' : 'positive',
          title:
            deltaPct > 0
              ? `Monthly expenses increased ${deltaPct.toFixed(0)}% vs last month`
              : `Monthly expenses decreased ${Math.abs(deltaPct).toFixed(0)}% vs last month`,
          description: `Moved from ${formatCurrency(prevTotalExpenses, currency)} last month to ${formatCurrency(currentMetrics.totalExpenses, currency)} this month.`,
          metricLabel: `${deltaPct > 0 ? '+' : ''}${deltaPct.toFixed(0)}%`,
        });
      }
    }

    for (const cat of EXPENSE_CATEGORIES) {
      const cur = currentSpent[cat];
      const prev = prevSpent[cat];
      if (prev > 0 && cur > 0) {
        const pct = ((cur - prev) / prev) * 100;
        if (pct >= 15) {
          insights.push({
            id: `cat-rise-${cat}`,
            severity: 'warning',
            title: `You spent ${pct.toFixed(0)}% more on ${cat} than last month`,
            description: `${cat} went from ${formatCurrency(prev, currency)} to ${formatCurrency(cur, currency)}.`,
            metricLabel: `+${pct.toFixed(0)}%`,
          });
          break;
        }
      }
    }

    for (const item of statuses) {
      if (item.status === 'exceeded') {
        insights.push({
          id: `exceeded-${item.category}`,
          severity: 'danger',
          title: `${item.category} monthly budget exceeded`,
          description: `Spent ${formatCurrency(item.spent, currency)} out of ${formatCurrency(item.limit, currency)} (${item.percentUsed.toFixed(0)}% used).`,
          metricLabel: `${item.percentUsed.toFixed(0)}%`,
        });
      } else if (item.status === 'approaching') {
        insights.push({
          id: `approaching-${item.category}`,
          severity: 'warning',
          title: `Your ${item.category.toLowerCase()} expenses are approaching your monthly budget`,
          description: `${item.percentUsed.toFixed(0)}% used with ${formatCurrency(item.remaining, currency)} left.`,
          metricLabel: `${item.percentUsed.toFixed(0)}%`,
        });
      }
    }

    if (currentMetrics.totalIncome > 0) {
      insights.push({
        id: 'savings-rate-summary',
        severity: currentMetrics.savingsRate >= 20 ? 'positive' : 'warning',
        title: `Current savings rate is ${currentMetrics.savingsRate.toFixed(1)}%`,
        description: `You retained ${formatCurrency(currentMetrics.savingsAmount, currency)} out of ${formatCurrency(currentMetrics.totalIncome, currency)} income this month.`,
        metricLabel: `${currentMetrics.savingsRate.toFixed(1)}%`,
      });
    }

    const activeGoal = (goals || []).find((g) => g.currentAmount < g.targetAmount);
    const discretionary = nonZero.find((c) =>
      ['Entertainment', 'Shopping', 'Food'].includes(c.category)
    );
    if (activeGoal && discretionary && discretionary.spent >= 400) {
      const trim = Math.max(200, Math.round((discretionary.spent * 0.15) / 50) * 50);
      insights.push({
        id: 'trim-suggestion',
        severity: 'positive',
        title: `Redirect ${formatCurrency(trim, currency)} from ${discretionary.category} to ${activeGoal.name}`,
        description: `Reducing your ${discretionary.category.toLowerCase()} spending (${formatCurrency(discretionary.spent, currency)}) by ${formatCurrency(trim, currency)} helps reach "${activeGoal.name}" sooner.`,
        metricLabel: `+${formatCurrency(trim, currency)}/mo`,
      });
    }

    return insights;
  }

  return {
    EXPENSE_CATEGORIES,
    INCOME_CATEGORIES,
    PAYMENT_METHODS,
    safeNumber,
    formatCurrency,
    getCurrentMonthKey,
    getTodayDateString,
    getMonthKeyFromDate,
    shiftMonthKey,
    getPreviousMonthKey,
    getRecentMonthKeys,
    formatMonthLabel,
    formatShortMonthLabel,
    formatDisplayDate,
    calculateMonthsRemaining,
    getTimeGreeting,
    createEmptyCategoryBudgets,
    getTransactionsForMonth,
    calculateCategorySpending,
    calculateCategoryBudgetStatuses,
    calculateMonthlyMetrics,
    evaluatePurchase,
    evaluateSavingsGoal,
    buildMonthlyTrendSeries,
    generateSpendingInsights,
  };
});
