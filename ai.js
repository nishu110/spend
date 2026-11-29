/* SpendWise AI Financial Assistant (Server-side Gemini Proxy + Deterministic Offline Fallback) */
(function (global) {
  const Calc = global.SpendWiseCalc;

  function buildFinancialSummary(month, currency, metrics, statuses, purchases, evalMap, goals) {
    return {
      month,
      currency,
      monthlyIncome: Math.round(metrics.totalIncome),
      monthlyExpenses: Math.round(metrics.totalExpenses),
      availableBalance: Math.round(metrics.availableBalance),
      affordableSpendingBalance: Math.round(metrics.affordableSpendingBalance),
      protectedSavings: Math.round(metrics.protectedSavings),
      reservedBudget: Math.round(metrics.reservedBudget),
      savingsRate: Number(metrics.savingsRate.toFixed(1)),
      budgetUtilization: Number(metrics.budgetUtilization.toFixed(1)),
      topCategories: [...statuses]
        .filter((s) => s.spent > 0 || s.limit > 0)
        .sort((a, b) => b.spent - a.spent)
        .slice(0, 6)
        .map((s) => ({
          category: s.category,
          spent: Math.round(s.spent),
          limit: Math.round(s.limit),
        })),
      plannedPurchases: purchases
        .filter((p) => p.status === 'planned')
        .slice(0, 5)
        .map((p) => {
          const ev = evalMap.get(p.id);
          return {
            name: p.name,
            price: Math.round(p.estimatedPrice),
            decision: ev ? ev.decision : 'REVIEW BUDGET',
            shortfall: Math.round(ev ? ev.amountStillNeeded : 0),
          };
        }),
      savingsGoals: goals.slice(0, 5).map((g) => ({
        name: g.name,
        current: Math.round(g.currentAmount),
        target: Math.round(g.targetAmount),
      })),
    };
  }

  function deterministicFallback(question, summary) {
    const q = question.toLowerCase();
    const c = summary.currency;
    const topCat = summary.topCategories[0];
    const topPurchase = summary.plannedPurchases[0];
    const topGoal = summary.savingsGoals[0];

    if (q.includes('afford') || q.includes('buy') || q.includes('headphone') || q.includes('purchase')) {
      const target =
        summary.plannedPurchases.find((p) =>
          q.includes(p.name.toLowerCase().split(' ')[0])
        ) || topPurchase;
      if (target) {
        return [
          `• Purchase Check (${target.name} — ${Calc.formatCurrency(target.price, c)}): Status is ${target.decision}.`,
          `• Affordable Balance: You have ${Calc.formatCurrency(summary.affordableSpendingBalance, c)} left after setting aside ${Calc.formatCurrency(summary.protectedSavings, c)} in protected savings and ${Calc.formatCurrency(summary.reservedBudget, c)} for remaining budgets.`,
          target.shortfall > 0
            ? `• Shortfall: Save ${Calc.formatCurrency(target.shortfall, c)} more before buying so your essentials remain protected.`
            : `• Verdict: Safe to buy without violating category limits or protected savings.`,
        ].join('\n');
      }
    }

    if (q.includes('reduce') || q.includes('cut') || q.includes('save') || q.includes('category')) {
      const trimHint =
        topCat && topCat.spent > 0
          ? `Your highest expense is ${topCat.category} (${Calc.formatCurrency(topCat.spent, c)}). Cutting 15% saves about ${Calc.formatCurrency(Math.round(topCat.spent * 0.15), c)} this month.`
          : 'Add expense transactions first so SpendWise can pinpoint which category to trim.';
      const goalHint = topGoal
        ? `Putting that toward "${topGoal.name}" (${Calc.formatCurrency(topGoal.current, c)} / ${Calc.formatCurrency(topGoal.target, c)}) speeds up completion.`
        : 'Create a Savings Goal to allocate your freed surplus.';
      return [
        `• Category Opportunity: ${trimHint}`,
        `• Monthly Surplus: ${Calc.formatCurrency(summary.availableBalance, c)} (${summary.savingsRate}% savings rate).`,
        `• Goal Impact: ${goalHint}`,
      ].join('\n');
    }

    return [
      `• Monthly Summary (${summary.month}): Income ${Calc.formatCurrency(summary.monthlyIncome, c)}, Expenses ${Calc.formatCurrency(summary.monthlyExpenses, c)}, Available ${Calc.formatCurrency(summary.availableBalance, c)}.`,
      `• Safe Margin: After ${Calc.formatCurrency(summary.protectedSavings, c)} protected savings and ${Calc.formatCurrency(summary.reservedBudget, c)} reserved budgets, your affordable spending balance is ${Calc.formatCurrency(summary.affordableSpendingBalance, c)}.`,
      topCat
        ? `• Top Spending Category: ${topCat.category} at ${Calc.formatCurrency(topCat.spent, c)}.`
        : `• Categories: No expenses logged yet for ${summary.month}.`,
      topPurchase
        ? `• Priority Purchase: ${topPurchase.name} is evaluated as ${topPurchase.decision}.`
        : `• Planner: Add a planned item to get a Buy Now / Save First verdict.`,
    ].join('\n');
  }

  async function askQuestion(question, summary) {
    try {
      const resp = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question, financialSummary: summary }),
      });
      if (resp.ok) {
        const data = await resp.json();
        if (data && data.available && data.answer) {
          return { source: 'gemini', answer: data.answer, model: data.model };
        }
      }
    } catch {
      // Server offline or unconfigured — fall back cleanly
    }

    return {
      source: 'deterministic-fallback',
      answer: deterministicFallback(question, summary),
    };
  }

  global.SpendWiseAI = {
    buildFinancialSummary,
    askQuestion,
  };
})(window);
