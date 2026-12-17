import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
export interface PasswordItem {
    id: string;
    website_url: string;
    username: string;
    password: string;
    remarks: string;
    created_at?: string;
}
export declare function sanitizePasswordRecord(row: any): PasswordItem;
export declare function registerPasswordsTools(server: McpServer): void;
