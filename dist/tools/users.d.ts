import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
export interface AdminUserSummary {
    id: string;
    email: string;
    name?: string | null;
    phone?: string | null;
    role: 'admin' | 'user' | string;
    is_verified: boolean;
    is_active: boolean;
    created_at?: string;
}
export interface ToolTextResult {
    [key: string]: unknown;
    isError?: boolean;
    content: Array<{
        type: 'text';
        text: string;
    }>;
}
/**
 * Verifies the current authenticated user holds the admin role before running user management actions.
 */
export declare function runWithAdminCheck(actionLabel: string, handler: (adminProfile: AdminUserSummary) => Promise<ToolTextResult>, fetchCurrentUser?: () => Promise<AdminUserSummary>): Promise<ToolTextResult>;
export declare function registerUsersTools(server: McpServer): void;
