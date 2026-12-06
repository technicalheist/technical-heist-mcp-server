import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { api, ApiError } from '../api.js';
import { session } from '../session.js';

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
  content: Array<{ type: 'text'; text: string }>;
}

/**
 * Verifies the current authenticated user holds the admin role before running user management actions.
 */
export async function runWithAdminCheck(
  actionLabel: string,
  handler: (adminProfile: AdminUserSummary) => Promise<ToolTextResult>,
  fetchCurrentUser?: () => Promise<AdminUserSummary>
): Promise<ToolTextResult> {
  try {
    const usingDefaultFetch = !fetchCurrentUser;
    const profile = usingDefaultFetch
      ? ((await api.get('/api/auth/me')) as AdminUserSummary)
      : await fetchCurrentUser();

    if (!profile || typeof profile !== 'object') {
      return {
        isError: true,
        content: [
          {
            type: 'text',
            text: `Authentication error: Unable to verify current user profile to ${actionLabel}. Please sign in with an admin account using the "login" tool.`,
          },
        ],
      };
    }

    if (usingDefaultFetch) {
      session.setUser({
        id: profile.id,
        email: profile.email,
        name: profile.name ?? undefined,
        role: profile.role,
        is_verified: profile.is_verified,
      });
    }

    if (profile.role !== 'admin') {
      return {
        isError: true,
        content: [
          {
            type: 'text',
            text: `Access denied: Admin privileges are required to ${actionLabel}. Currently signed in as "${profile.email || 'unknown'}" with role "${profile.role || 'user'}".`,
          },
        ],
      };
    }

    return await handler(profile);
  } catch (err: any) {
    if (err instanceof ApiError) {
      if (err.statusCode === 401) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: `Authentication required to ${actionLabel}: ${err.message}`,
            },
          ],
        };
      }
      if (err.statusCode === 403) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: `Access denied: Admin privileges are required to ${actionLabel}.`,
            },
          ],
        };
      }
      return {
        isError: true,
        content: [{ type: 'text', text: `Failed to ${actionLabel}: ${err.message}` }],
      };
    }

    return {
      isError: true,
      content: [{ type: 'text', text: `Failed to ${actionLabel}: ${String(err?.message || err)}` }],
    };
  }
}

export function registerUsersTools(server: McpServer): void {
  // 1. List Users (Admin only)
  server.tool(
    'list_users',
    'List user accounts with pagination and role/status/search filters. Requires admin role; returns an access denied error for non-admin users.',
    {
      search: z.string().optional().describe('Search query matching email or name'),
      role: z.enum(['admin', 'user']).optional().describe('Filter by user role'),
      status: z
        .enum(['active', 'blocked', 'verified', 'unverified'])
        .optional()
        .describe('Filter by account activation or verification status'),
      page: z.number().int().min(1).optional().describe('Page number (default 1)'),
      limit: z.number().int().min(1).max(100).optional().describe('Results per page (1-100, default 25)'),
    },
    async ({ search, role, status, page = 1, limit = 25 }) =>
      runWithAdminCheck('list users', async () => {
        const params = new URLSearchParams({
          page: String(page),
          limit: String(limit),
        });
        if (search && search.trim()) params.set('search', search.trim());
        if (role) params.set('role', role);
        if (status) params.set('status', status);

        const res = (await api.get(`/api/admin/users?${params.toString()}`)) as {
          users: AdminUserSummary[];
          total: number;
          page: number;
          limit: number;
        };

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(res, null, 2),
            },
          ],
        };
      })
  );

  // 2. Get User Details & Stats (Admin only)
  server.tool(
    'get_user',
    'Retrieve a specific user profile and vault record counts by user ID. Requires admin role.',
    {
      id: z.string().min(1).describe('Unique user ID'),
    },
    async ({ id }) =>
      runWithAdminCheck(`retrieve user "${id}"`, async () => {
        const res = await api.get(`/api/admin/users/${encodeURIComponent(id)}`);
        return {
          content: [{ type: 'text', text: JSON.stringify(res, null, 2) }],
        };
      })
  );

  // 3. Update User Role, Verification, or Active Status (Admin only)
  server.tool(
    'update_user',
    'Update a user role ("admin" or "user"), email verification status, or active/blocked status. Requires admin role.',
    {
      id: z.string().min(1).describe('Unique user ID'),
      role: z.enum(['admin', 'user']).optional().describe('New role for the user'),
      is_verified: z.boolean().optional().describe('Set verified (true) or unverified (false)'),
      is_active: z.boolean().optional().describe('Set active (true) or blocked (false)'),
    },
    async ({ id, role, is_verified, is_active }) =>
      runWithAdminCheck(`update user "${id}"`, async () => {
        const payload: Record<string, unknown> = {};
        if (role !== undefined) payload.role = role;
        if (is_verified !== undefined) payload.isVerified = is_verified;
        if (is_active !== undefined) payload.isActive = is_active;

        if (Object.keys(payload).length === 0) {
          return {
            isError: true,
            content: [{ type: 'text', text: 'Specify at least one field to update: role, is_verified, or is_active.' }],
          };
        }

        const res = await api.patch(`/api/admin/users/${encodeURIComponent(id)}`, payload);
        return {
          content: [{ type: 'text', text: JSON.stringify(res, null, 2) }],
        };
      })
  );

  // 4. Delete Single User (Admin only)
  server.tool(
    'delete_user',
    'Permanently delete a single user account and their owned vault data by ID. Blocks self-deletion and last-admin deletion. Requires admin role.',
    {
      id: z.string().min(1).describe('Unique user ID to permanently delete'),
    },
    async ({ id }) =>
      runWithAdminCheck(`delete user "${id}"`, async () => {
        const res = await api.delete(`/api/admin/users/${encodeURIComponent(id)}`);
        return {
          content: [{ type: 'text', text: JSON.stringify(res, null, 2) }],
        };
      })
  );

  // 5. Batch Delete Selected Users (Admin only)
  server.tool(
    'batch_delete_users',
    'Permanently hard-delete multiple user accounts and all of their owned vault data at once. Requires admin role.',
    {
      ids: z.array(z.string().min(1)).min(1).describe('Array of user IDs to hard-delete'),
    },
    async ({ ids }) =>
      runWithAdminCheck('batch delete users', async () => {
        const res = await api.post('/api/admin/users/batch-delete', { ids });
        return {
          content: [{ type: 'text', text: JSON.stringify(res, null, 2) }],
        };
      })
  );

  // 6. Purge Non-Admin Users (Admin only)
  server.tool(
    'purge_non_admin_users',
    'Preview (dry_run: true, default) or permanently hard-delete (dry_run: false) all non-admin user accounts while preserving admin accounts. Requires admin role.',
    {
      dry_run: z
        .boolean()
        .optional()
        .describe('When true (default), previews accounts to delete without modifying data. Set false to execute hard delete.'),
    },
    async ({ dry_run = true }) =>
      runWithAdminCheck('purge non-admin users', async () => {
        const res = await api.post('/api/admin/users/purge-non-admin', { dryRun: dry_run });
        return {
          content: [{ type: 'text', text: JSON.stringify(res, null, 2) }],
        };
      })
  );

  // 7. Send Direct Email to User (Admin only)
  server.tool(
    'send_user_email',
    'Send an administrative email directly to a specific user account. Requires admin role.',
    {
      id: z.string().min(1).describe('Target user ID'),
      subject: z.string().min(1).max(150).describe('Email subject'),
      message: z.string().min(1).max(5000).describe('Email message body'),
    },
    async ({ id, subject, message }) =>
      runWithAdminCheck(`send email to user "${id}"`, async () => {
        const res = await api.post(`/api/admin/users/${encodeURIComponent(id)}/email`, {
          subject,
          message,
        });
        return {
          content: [{ type: 'text', text: JSON.stringify(res, null, 2) }],
        };
      })
  );

  // 8. Send Password Reset Link to User (Admin only)
  server.tool(
    'send_user_password_reset',
    'Send a 1-hour password reset email link to a specific user account. Requires admin role.',
    {
      id: z.string().min(1).describe('Target user ID'),
    },
    async ({ id }) =>
      runWithAdminCheck(`send password reset to user "${id}"`, async () => {
        const res = await api.post(`/api/admin/users/${encodeURIComponent(id)}/reset-password`, {});
        return {
          content: [{ type: 'text', text: JSON.stringify(res, null, 2) }],
        };
      })
  );
}
