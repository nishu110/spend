# SpendWise — Smart Budget & Purchase Planner

SpendWise is a full-stack personal finance and purchase-decision web application designed for college students and young adults. It is built with **HTML5, CSS3, and Vanilla JavaScript**, backed by an optional **Node.js / Express** server-side Gemini AI proxy, **Firebase Authentication & Cloud Firestore**, and instant **LocalStorage Demo Mode**.

> *"When a user wants to buy something, SpendWise helps them understand whether they can afford it, what alternatives fit their budget, how the purchase affects their savings, and whether they should buy now or save first."*

## Key Features

1. **Financial Dashboard** — Real-time monthly income, expenses, available balance, savings rate, budget utilization, interactive SVG charts (Income vs Expenses, Expense Donut, 6-Month Spending & Savings Trend), recent transactions, active goals, and budget status indicators.
2. **Transaction Management** — Add, edit, delete, search, filter (type, category, date), sort (date/amount), strict validation, CSV export, and empty states.
3. **Smart Purchase Planner (Flagship Feature)** — Evaluates planned purchases against available balance, protected savings, emergency reserve, and category budget limits to produce deterministic **BUY NOW**, **SAVE FIRST**, or **REVIEW BUDGET** verdicts, plus **Mark as Purchased** (duplicate-safe) and an **Opportunity Cost Calculator** & **Side-by-Side Comparison**.
4. **Price Alternatives Explorer** — Interactive budget slider comparing clearly labeled illustrative **Budget**, **Mid-Range**, and **Premium** tiers across student product categories (adapter-ready for live e-commerce APIs).
5. **Savings Goals & Monthly Budgets** — Track multiple goals with deposits/withdrawals and monthly contribution guidance; configure per-category monthly budgets with customizable warning thresholds.
6. **Spending Insights** — Month-over-month spending deltas, highest/lowest category breakdowns, budget warning alerts, and data-backed savings suggestions.
7. **Optional SpendWise AI & Cloud Sync** — Server-side Gemini API proxy (`server.js`) that never exposes secrets to the browser, with a deterministic offline fallback, plus Firebase Auth + user-isolated `firestore.rules`.

## Project Structure

```text
spendwise/
├── index.html                 # Application shell, top bar, modals, AI drawer
├── css/styles.css             # Dark navy & light SaaS responsive theme
├── js/
│   ├── icons.js               # Zero-dependency inline SVG icons
│   ├── calculations.js        # Deterministic financial calculation engine (UMD)
│   ├── data.js                # Realistic college demo dataset & price tier guides
│   ├── charts.js              # Responsive SVG bar, donut, and trend charts
│   ├── storage.js             # LocalStorage persistence & CSV export
│   ├── firebase-sync.js       # Optional Firebase Auth & Firestore integration
│   ├── ai.js                  # SpendWise AI client + deterministic fallback
│   └── app.js                 # Hash router, state store & 7 page renderers
├── server.js                  # Express static server + /api/ai/chat Gemini proxy
├── firestore.rules            # Strict per-user Firestore security rules
├── tests/calculations.test.js # Automated Node unit tests for all formulas
├── docs/                      # 100+ page college project report (MD, HTML, PDF)
├── .env.example
└── package.json
```

## Quick Start

### Option 1: Run with Node.js (Recommended)
```bash
npm install
npm test
npm start
```
Then open `http://localhost:8787` in your browser.

### Option 2: Static Open
You can also open `index.html` using VS Code **Live Server** or directly in a modern browser — Demo Mode works immediately with LocalStorage!

### Optional: Enable Server-Side Gemini AI
1. Copy `.env.example` to `.env`.
2. Add your `GEMINI_API_KEY` inside `.env`.
3. Restart `npm start`.

## Automated Tests
```bash
npm test
```
Runs unit tests covering Indian Rupee (`₹1,25,000`) formatting, monthly metrics, zero-income/empty states, category warning thresholds, purchase planner verdicts (`BUY NOW`, `SAVE FIRST`, `REVIEW BUDGET`), and completed savings goal edge cases.
