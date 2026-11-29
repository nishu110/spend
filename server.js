const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 8787;
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

app.use(cors());
app.use(express.json({ limit: '64kb' }));

// Health endpoint
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()),
    model: GEMINI_MODEL,
  });
});

// Server-side Gemini AI proxy (keeps GEMINI_API_KEY strictly off the frontend)
app.post('/api/ai/chat', async (req, res) => {
  const { question, financialSummary } = req.body || {};

  if (typeof question !== 'string' || question.trim().length === 0 || question.trim().length > 600) {
    return res.status(400).json({ available: false, error: 'Invalid question.' });
  }

  const apiKey = process.env.GEMINI_API_KEY ? process.env.GEMINI_API_KEY.trim() : '';
  if (!apiKey) {
    return res.json({ available: false, reason: 'not_configured' });
  }

  const safeSummary = {
    month: typeof financialSummary?.month === 'string' ? financialSummary.month : 'current',
    currency: typeof financialSummary?.currency === 'string' ? financialSummary.currency : 'INR',
    monthlyIncome: Number(financialSummary?.monthlyIncome) || 0,
    monthlyExpenses: Number(financialSummary?.monthlyExpenses) || 0,
    availableBalance: Number(financialSummary?.availableBalance) || 0,
    affordableSpendingBalance: Number(financialSummary?.affordableSpendingBalance) || 0,
    protectedSavings: Number(financialSummary?.protectedSavings) || 0,
    reservedBudget: Number(financialSummary?.reservedBudget) || 0,
    savingsRate: Number(financialSummary?.savingsRate) || 0,
    budgetUtilization: Number(financialSummary?.budgetUtilization) || 0,
    topCategories: Array.isArray(financialSummary?.topCategories)
      ? financialSummary.topCategories.slice(0, 6)
      : [],
    plannedPurchases: Array.isArray(financialSummary?.plannedPurchases)
      ? financialSummary.plannedPurchases.slice(0, 5)
      : [],
    savingsGoals: Array.isArray(financialSummary?.savingsGoals)
      ? financialSummary.savingsGoals.slice(0, 5)
      : [],
  };

  const systemInstruction = [
    'You are SpendWise AI, a helpful personal budgeting assistant for students and young adults.',
    'Explain the deterministic financial summary below in simple, practical language.',
    'RULES:',
    '1. Never invent numbers or contradict the provided deterministic figures.',
    '2. Never recommend investments, loans, credit cards, or promise returns.',
    '3. Keep answers concise (3-5 bullet points max).',
  ].join('\n');

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      GEMINI_MODEL
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `Deterministic Financial Summary:\n${JSON.stringify(
                  safeSummary,
                  null,
                  2
                )}\n\nQuestion: ${question.trim()}`,
              },
            ],
          },
        ],
        generationConfig: { temperature: 0.35, maxOutputTokens: 420 },
      }),
    });

    if (!response.ok) {
      return res.status(502).json({ available: false, reason: 'upstream_error' });
    }

    const data = await response.json();
    const answer =
      data?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || '')
        .join('')
        .trim() || '';

    if (!answer) {
      return res.json({ available: false, reason: 'empty_response' });
    }

    return res.json({ available: true, answer, model: GEMINI_MODEL });
  } catch (err) {
    console.error('Gemini proxy error:', err);
    return res.status(502).json({ available: false, reason: 'network_error' });
  }
});

// Serve static HTML/CSS/JS frontend
app.use(express.static(path.resolve(__dirname)));

app.get('/', (_req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`SpendWise server running at http://localhost:${PORT}`);
  });
}

module.exports = app;
