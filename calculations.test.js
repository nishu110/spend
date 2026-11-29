const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const Calc = require('./calculations.js');

const baseSettings = {
  currency: 'INR',
  theme: 'dark',
  monthlyIncomeTarget: 20000,
  protectedSavingsTarget: 3000,
  emergencyReserve: 2000,
  defaultWarningThreshold: 80,
};

const baseBudget = {
  month: '2026-11',
  warningThreshold: 80,
  categories: {
    ...Calc.createEmptyCategoryBudgets(0),
    Food: 4000,
    Travel: 1500,
    Shopping: 2000,
    Entertainment: 1000,
    Bills: 2000,
  },
};

describe('SpendWise Indian Currency Formatting', () => {
  it('formats INR with Indian grouping and handles NaN safely', () => {
    assert.equal(Calc.formatCurrency(125000, 'INR'), '₹1,25,000');
    assert.equal(Calc.formatCurrency(0, 'INR'), '₹0');
    assert.equal(Calc.formatCurrency(Number.NaN, 'INR'), '₹0');
  });
});

describe('SpendWise Monthly Metrics & Budget Calculations', () => {
  const transactions = [
    { id: 't1', title: 'Allowance', amount: 15000, type: 'income', category: 'Allowance', date: '2026-11-01' },
    { id: 't2', title: 'Freelance', amount: 5000, type: 'income', category: 'Freelance', date: '2026-11-05' },
    { id: 't3', title: 'Mess', amount: 3400, type: 'expense', category: 'Food', date: '2026-11-08' },
    { id: 't4', title: 'Wi-Fi', amount: 1000, type: 'expense', category: 'Bills', date: '2026-11-10' },
  ];

  it('computes available balance, protected savings, reserved budget, and savings rate', () => {
    const m = Calc.calculateMonthlyMetrics(transactions, baseBudget, baseSettings, '2026-11');
    assert.equal(m.totalIncome, 20000);
    assert.equal(m.totalExpenses, 4400);
    assert.equal(m.availableBalance, 15600);
    assert.equal(m.protectedSavings, 5000);
    assert.equal(m.reservedBudget, 6100);
    assert.equal(m.affordableSpendingBalance, 4500);
    assert.equal(Math.round(m.savingsRate), 78);
  });

  it('handles zero income and empty transactions without NaN', () => {
    const m = Calc.calculateMonthlyMetrics([], baseBudget, baseSettings, '2026-11');
    assert.equal(m.totalIncome, 0);
    assert.equal(m.savingsRate, 0);
    assert.equal(Number.isNaN(m.budgetUtilization), false);
  });

  it('detects approaching and exceeded category warning states', () => {
    const statuses = Calc.calculateCategoryBudgetStatuses(transactions, baseBudget, '2026-11', 80);
    const food = statuses.find((s) => s.category === 'Food');
    assert.equal(food.status, 'approaching');
    assert.equal(food.percentUsed, 85);
  });
});

describe('SpendWise Smart Purchase Planner Decisions', () => {
  const transactions = [
    { id: 't1', title: 'Stipend', amount: 20000, type: 'income', category: 'Internship', date: '2026-11-01' },
    { id: 't2', title: 'Food', amount: 3500, type: 'expense', category: 'Food', date: '2026-11-04' },
  ];

  it('returns BUY NOW when affordable balance and category limit pass', () => {
    const m = Calc.calculateMonthlyMetrics(transactions, baseBudget, baseSettings, '2026-11');
    const st = Calc.calculateCategoryBudgetStatuses(transactions, baseBudget, '2026-11', 80);
    const res = Calc.evaluatePurchase(
      { id: 'p1', name: 'Backpack', category: 'Shopping', estimatedPrice: 1500, savedAmount: 0 },
      m,
      st,
      'INR'
    );
    assert.equal(res.decision, 'BUY NOW');
    assert.equal(res.amountStillNeeded, 0);
  });

  it('returns REVIEW BUDGET when purchase exceeds category budget', () => {
    const m = Calc.calculateMonthlyMetrics(transactions, baseBudget, baseSettings, '2026-11');
    const st = Calc.calculateCategoryBudgetStatuses(transactions, baseBudget, '2026-11', 80);
    const res = Calc.evaluatePurchase(
      { id: 'p2', name: 'Sneakers', category: 'Shopping', estimatedPrice: 3200, savedAmount: 0 },
      m,
      st,
      'INR'
    );
    assert.equal(res.decision, 'REVIEW BUDGET');
    assert.equal(res.exceedsCategoryBudget, true);
  });

  it('returns SAVE FIRST when purchase exceeds available balance', () => {
    const m = Calc.calculateMonthlyMetrics(transactions, baseBudget, baseSettings, '2026-11');
    const st = Calc.calculateCategoryBudgetStatuses(transactions, baseBudget, '2026-11', 80);
    const res = Calc.evaluatePurchase(
      { id: 'p3', name: 'Laptop', category: 'Education', estimatedPrice: 55000, savedAmount: 10000 },
      m,
      st,
      'INR'
    );
    assert.equal(res.decision, 'SAVE FIRST');
    assert.equal(res.netOutOfPocketCost, 45000);
  });
});

describe('SpendWise Savings Goals & Insights Edge Cases', () => {
  it('handles completed goals and empty insights cleanly', () => {
    const evalDone = Calc.evaluateSavingsGoal(
      { id: 'g1', name: 'Headphones', targetAmount: 3000, currentAmount: 3500 },
      4000
    );
    assert.equal(evalDone.isCompleted, true);
    assert.equal(evalDone.remainingAmount, 0);
    assert.equal(evalDone.completionPercentage, 100);
    assert.equal(evalDone.suggestedMonthlyContribution, 0);

    const insights = Calc.generateSpendingInsights([], '2026-11', baseBudget, [], baseSettings, 'INR');
    assert.ok(insights.length > 0);
  });
});
