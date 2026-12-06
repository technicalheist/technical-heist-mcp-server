import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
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
export declare function summarizeFinanceByCurrency(accounts: FinanceAccountSummary[]): Record<string, {
    total_income: number;
    total_expense: number;
    balance: number;
    accounts: number;
}>;
export declare function registerFinanceTools(server: McpServer): void;
