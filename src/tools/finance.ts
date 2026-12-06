import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { api, ApiError } from '../api.js';

export interface FinanceAccountSummary {
  id: string;
  name: string;
  type: string;
  currency: string;
  total_income: number;
  total_expense: number;
  balance: number;
}

export interface FinanceTransaction {
  id: string;
  account_id: string;
  type: 'income' | 'expense' | string;
  amount: number;
  category: string;
  date: string;
  description?: string;
  created_at?: string;
}

function financeErrorResult(actionLabel: string, err: any) {
  const message = err instanceof ApiError ? err.message : String(err?.message || err);
  return {
    isError: true as const,
    content: [{ type: 'text' as const, text: `Failed to ${actionLabel}: ${message}` }],
  };
}

export function summarizeFinanceByCurrency(accounts: FinanceAccountSummary[]) {
  const byCurrency: Record<string, { total_income: number; total_expense: number; balance: number; accounts: number }> = {};
  for (const acc of accounts) {
    const cur = (acc.currency || 'USD').toUpperCase();
    if (!byCurrency[cur]) {
      byCurrency[cur] = { total_income: 0, total_expense: 0, balance: 0, accounts: 0 };
    }
    byCurrency[cur].total_income += Number(acc.total_income || 0);
    byCurrency[cur].total_expense += Number(acc.total_expense || 0);
    byCurrency[cur].balance += Number(acc.balance || 0);
    byCurrency[cur].accounts += 1;
  }
  return byCurrency;
}

export function registerFinanceTools(server: McpServer): void {
  // 1. Get Finance Summary (Wallets/Accounts + Totals)
  server.tool(
    'get_finance_summary',
    'Get all finance accounts (wallets) with income, expenses, and current balances, plus per-currency totals.',
    {},
    async () => {
      try {
        const accounts = (await api.get('/api/finance/summary')) as FinanceAccountSummary[];
        const list = Array.isArray(accounts) ? accounts : [];
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  account_count: list.length,
                  totals_by_currency: summarizeFinanceByCurrency(list),
                  accounts: list,
                },
                null,
                2
              ),
            },
          ],
        };
      } catch (err: any) {
        return financeErrorResult('fetch finance summary', err);
      }
    }
  );

  // 2. Create Finance Account / Wallet
  server.tool(
    'create_finance_account',
    'Create a new finance account or wallet (e.g. Bank, Cash, Card, Savings).',
    {
      name: z.string().min(1).describe('Account/wallet name (e.g. "Main Checking", "Travel Wallet")'),
      type: z
        .string()
        .optional()
        .describe('Account type (e.g. "Bank", "Cash", "Card", "Savings", "General"; defaults to "General")'),
      currency: z
        .string()
        .optional()
        .describe('3-letter currency code (e.g. "USD", "INR", "EUR"; defaults to "USD")'),
    },
    async ({ name, type = 'General', currency = 'USD' }) => {
      try {
        const res = await api.post('/api/finance/accounts', {
          name: name.trim(),
          type: type.trim() || 'General',
          currency: currency.trim().toUpperCase() || 'USD',
        });
        return {
          content: [{ type: 'text', text: JSON.stringify(res, null, 2) }],
        };
      } catch (err: any) {
        return financeErrorResult('create finance account', err);
      }
    }
  );

  // 3. Update Finance Account / Wallet
  server.tool(
    'update_finance_account',
    'Update an existing finance account/wallet name, type, or currency.',
    {
      id: z.string().min(1).describe('Finance account ID'),
      name: z.string().optional().describe('Updated account name'),
      type: z.string().optional().describe('Updated account type'),
      currency: z.string().optional().describe('Updated currency code (e.g. "USD", "INR")'),
    },
    async ({ id, name, type, currency }) => {
      try {
        const payload: Record<string, string> = {};
        if (name !== undefined && name.trim()) payload.name = name.trim();
        if (type !== undefined && type.trim()) payload.type = type.trim();
        if (currency !== undefined && currency.trim()) payload.currency = currency.trim().toUpperCase();

        if (Object.keys(payload).length === 0) {
          return {
            isError: true,
            content: [{ type: 'text', text: 'Specify at least one field to update: name, type, or currency.' }],
          };
        }

        const res = await api.put(`/api/finance/accounts/${encodeURIComponent(id)}`, payload);
        return {
          content: [{ type: 'text', text: JSON.stringify(res, null, 2) }],
        };
      } catch (err: any) {
        return financeErrorResult(`update finance account "${id}"`, err);
      }
    }
  );

  // 4. Delete Finance Account / Wallet
  server.tool(
    'delete_finance_account',
    'Permanently delete a finance account/wallet and all of its transactions.',
    {
      id: z.string().min(1).describe('Finance account ID to delete'),
    },
    async ({ id }) => {
      try {
        const res = await api.delete(`/api/finance/accounts/${encodeURIComponent(id)}`);
        return {
          content: [{ type: 'text', text: JSON.stringify(res, null, 2) }],
        };
      } catch (err: any) {
        return financeErrorResult(`delete finance account "${id}"`, err);
      }
    }
  );

  // 5. List Transactions for an Account
  server.tool(
    'list_finance_transactions',
    'List transactions (with decrypted descriptions) for a finance account, with optional type, category, search, and limit filters.',
    {
      account_id: z.string().min(1).describe('Finance account ID'),
      type: z.enum(['income', 'expense']).optional().describe('Filter by transaction type'),
      category: z.string().optional().describe('Filter by category name (case-insensitive)'),
      search: z.string().optional().describe('Filter by category or description keyword'),
      limit: z.number().int().min(1).max(500).optional().describe('Maximum number of transactions to return'),
    },
    async ({ account_id, type, category, search, limit }) => {
      try {
        const rows = (await api.get(
          `/api/finance/accounts/${encodeURIComponent(account_id)}/transactions`
        )) as FinanceTransaction[];
        let filtered = Array.isArray(rows) ? rows : [];

        if (type) {
          filtered = filtered.filter((tx) => tx.type === type);
        }
        if (category && category.trim()) {
          const cat = category.trim().toLowerCase();
          filtered = filtered.filter((tx) => (tx.category || '').toLowerCase() === cat);
        }
        if (search && search.trim()) {
          const q = search.trim().toLowerCase();
          filtered = filtered.filter(
            (tx) =>
              (tx.category || '').toLowerCase().includes(q) ||
              (tx.description || '').toLowerCase().includes(q)
          );
        }
        if (limit) {
          filtered = filtered.slice(0, limit);
        }

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  account_id,
                  count: filtered.length,
                  transactions: filtered,
                },
                null,
                2
              ),
            },
          ],
        };
      } catch (err: any) {
        return financeErrorResult(`list transactions for account "${account_id}"`, err);
      }
    }
  );

  // 6. Create Transaction
  server.tool(
    'create_finance_transaction',
    'Record a new income or expense transaction in a finance account (description is encrypted server-side).',
    {
      account_id: z.string().min(1).describe('Target finance account ID'),
      type: z.enum(['income', 'expense']).describe('Transaction type: "income" or "expense"'),
      amount: z.number().positive().describe('Positive transaction amount (e.g. 49.99)'),
      category: z.string().min(1).describe('Transaction category (e.g. "Salary", "Food", "Bills", "Rent")'),
      date: z
        .string()
        .optional()
        .describe('Optional ISO date or YYYY-MM-DD string (defaults to current date/time)'),
      description: z.string().optional().describe('Optional transaction note/description'),
    },
    async ({ account_id, type, amount, category, date, description }) => {
      try {
        const res = await api.post('/api/finance/transactions', {
          account_id,
          type,
          amount,
          category: category.trim(),
          date: date || undefined,
          description: description ?? '',
        });
        return {
          content: [{ type: 'text', text: JSON.stringify(res, null, 2) }],
        };
      } catch (err: any) {
        return financeErrorResult('create finance transaction', err);
      }
    }
  );

  // 7. Update Transaction
  server.tool(
    'update_finance_transaction',
    'Edit an existing finance transaction (type, amount, category, date, or encrypted description).',
    {
      id: z.string().min(1).describe('Transaction ID to update'),
      type: z.enum(['income', 'expense']).optional().describe('Updated transaction type'),
      amount: z.number().positive().optional().describe('Updated positive amount'),
      category: z.string().optional().describe('Updated category'),
      date: z.string().optional().describe('Updated ISO date or YYYY-MM-DD string'),
      description: z.string().optional().describe('Updated description (pass empty string "" to clear)'),
    },
    async ({ id, type, amount, category, date, description }) => {
      try {
        const payload: Record<string, unknown> = {};
        if (type !== undefined) payload.type = type;
        if (amount !== undefined) payload.amount = amount;
        if (category !== undefined && category.trim()) payload.category = category.trim();
        if (date !== undefined && date.trim()) payload.date = date.trim();
        if (description !== undefined) payload.description = description;

        if (Object.keys(payload).length === 0) {
          return {
            isError: true,
            content: [
              {
                type: 'text',
                text: 'Specify at least one field to update: type, amount, category, date, or description.',
              },
            ],
          };
        }

        const res = await api.put(`/api/finance/transactions/${encodeURIComponent(id)}`, payload);
        return {
          content: [{ type: 'text', text: JSON.stringify(res, null, 2) }],
        };
      } catch (err: any) {
        return financeErrorResult(`update finance transaction "${id}"`, err);
      }
    }
  );

  // 8. Delete Transaction
  server.tool(
    'delete_finance_transaction',
    'Permanently delete a finance transaction by ID.',
    {
      id: z.string().min(1).describe('Transaction ID to delete'),
    },
    async ({ id }) => {
      try {
        const res = await api.delete(`/api/finance/transactions/${encodeURIComponent(id)}`);
        return {
          content: [{ type: 'text', text: JSON.stringify(res, null, 2) }],
        };
      } catch (err: any) {
        return financeErrorResult(`delete finance transaction "${id}"`, err);
      }
    }
  );
}
