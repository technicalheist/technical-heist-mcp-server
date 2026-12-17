import { z } from 'zod';
import { api, ApiError } from '../api.js';
import { resolveUploadPayload } from '../lib/upload.js';
export function sanitizePasswordRecord(row) {
    return {
        id: String(row?.id ?? row?._id ?? ''),
        website_url: row?.website_url ?? '',
        username: row?.username ?? '',
        password: row?.password ?? '',
        remarks: row?.remarks ?? '',
        ...(row?.created_at ? { created_at: row.created_at } : {}),
    };
}
function passwordErrorResult(actionLabel, err) {
    const message = err instanceof ApiError ? err.message : String(err?.message || err);
    return {
        isError: true,
        content: [{ type: 'text', text: `Failed to ${actionLabel}: ${message}` }],
    };
}
function jsonResult(data) {
    return {
        content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
    };
}
export function registerPasswordsTools(server) {
    // 1. List Passwords
    server.tool('list_passwords', 'List all saved password entries from the encrypted Password Manager vault, with optional search across website, username, and remarks.', {
        search: z
            .string()
            .optional()
            .describe('Optional keyword to filter passwords by website URL, username, or remarks'),
    }, async ({ search }) => {
        try {
            const rows = (await api.get('/api/passwords'));
            let passwords = (Array.isArray(rows) ? rows : []).map(sanitizePasswordRecord);
            if (search && search.trim()) {
                const q = search.toLowerCase().trim();
                passwords = passwords.filter((item) => item.website_url.toLowerCase().includes(q) ||
                    item.username.toLowerCase().includes(q) ||
                    item.remarks.toLowerCase().includes(q));
            }
            return jsonResult({
                count: passwords.length,
                passwords,
            });
        }
        catch (err) {
            return passwordErrorResult('list passwords', err);
        }
    });
    // 2. Get Password by ID
    server.tool('get_password', 'Retrieve a single saved password entry with its decrypted password, username, website URL, and remarks by ID.', {
        id: z.string().min(1).describe('The unique password entry ID'),
    }, async ({ id }) => {
        try {
            const rows = (await api.get('/api/passwords'));
            const record = (Array.isArray(rows) ? rows : []).find((row) => String(row?.id ?? row?._id ?? '') === id);
            if (!record) {
                return {
                    isError: true,
                    content: [{ type: 'text', text: `Password entry with ID "${id}" was not found.` }],
                };
            }
            return jsonResult(sanitizePasswordRecord(record));
        }
        catch (err) {
            return passwordErrorResult(`get password "${id}"`, err);
        }
    });
    // 3. Create Password
    server.tool('create_password', 'Create a new password entry in the encrypted Password Manager vault.', {
        password: z.string().min(1).describe('The password value to store (encrypted server-side)'),
        website_url: z.string().optional().describe('Website URL or service name (e.g. "https://github.com")'),
        username: z.string().optional().describe('Username or email associated with the account'),
        remarks: z.string().optional().describe('Optional notes or remarks about the account'),
    }, async ({ password, website_url, username, remarks }) => {
        try {
            const created = await api.post('/api/passwords', {
                website_url: website_url ?? '',
                username: username ?? '',
                password,
                remarks: remarks ?? '',
            });
            return {
                content: [
                    {
                        type: 'text',
                        text: `Password created successfully!\n\n${JSON.stringify(sanitizePasswordRecord(created), null, 2)}`,
                    },
                ],
            };
        }
        catch (err) {
            return passwordErrorResult('create password', err);
        }
    });
    // 4. Update Password
    server.tool('update_password', 'Update an existing password entry in the Password Manager vault (website URL, username, password, or remarks).', {
        id: z.string().min(1).describe('The ID of the password entry to update'),
        website_url: z.string().optional().describe('New website URL or service name'),
        username: z.string().optional().describe('New username or email'),
        password: z.string().min(1).optional().describe('New password value (encrypted server-side)'),
        remarks: z.string().optional().describe('New notes or remarks (pass an empty string to clear)'),
    }, async ({ id, website_url, username, password, remarks }) => {
        try {
            const payload = {};
            if (website_url !== undefined)
                payload.website_url = website_url;
            if (username !== undefined)
                payload.username = username;
            if (password !== undefined)
                payload.password = password;
            if (remarks !== undefined)
                payload.remarks = remarks;
            if (Object.keys(payload).length === 0) {
                return {
                    isError: true,
                    content: [
                        {
                            type: 'text',
                            text: 'Specify at least one field to update: website_url, username, password, or remarks.',
                        },
                    ],
                };
            }
            const updated = await api.put(`/api/passwords/${encodeURIComponent(id)}`, payload);
            return {
                content: [
                    {
                        type: 'text',
                        text: `Password updated successfully!\n\n${JSON.stringify(sanitizePasswordRecord(updated), null, 2)}`,
                    },
                ],
            };
        }
        catch (err) {
            return passwordErrorResult(`update password "${id}"`, err);
        }
    });
    // 5. Delete Password
    server.tool('delete_password', 'Permanently delete a password entry from the Password Manager vault by ID.', {
        id: z.string().min(1).describe('The ID of the password entry to delete'),
    }, async ({ id }) => {
        try {
            const res = await api.delete(`/api/passwords/${encodeURIComponent(id)}`);
            return jsonResult({
                message: res?.message || 'Password deleted successfully.',
                deleted_id: id,
            });
        }
        catch (err) {
            return passwordErrorResult(`delete password "${id}"`, err);
        }
    });
    // 6. Export Passwords as CSV
    server.tool('export_passwords', 'Export all saved password entries as CSV text with Website, Username, Password, and Remarks columns.', {}, async () => {
        try {
            const csv = await api.get('/api/passwords/export');
            return {
                content: [
                    {
                        type: 'text',
                        text: typeof csv === 'string' ? csv : JSON.stringify(csv ?? '', null, 2),
                    },
                ],
            };
        }
        catch (err) {
            return passwordErrorResult('export passwords', err);
        }
    });
    // 7. Import Passwords from CSV
    server.tool('import_passwords', 'Import passwords into the Password Manager vault from a CSV file (columns such as Website/URL, Username, Password, and Remarks/notes are detected automatically).', {
        file_path: z
            .string()
            .optional()
            .describe('Absolute or relative local CSV file path on disk'),
        content: z.string().optional().describe('Raw CSV text content to import'),
        base64_data: z.string().optional().describe('Base64-encoded CSV file content'),
        filename: z
            .string()
            .optional()
            .describe('CSV filename (defaults to "passwords.csv" when using content or base64_data)'),
    }, async ({ file_path, content, base64_data, filename }) => {
        try {
            const resolved = resolveUploadPayload({
                file_path,
                content,
                base64_data,
                filename: filename ||
                    (file_path === undefined && (content !== undefined || base64_data !== undefined)
                        ? 'passwords.csv'
                        : undefined),
            });
            const uploadName = /\.csv$/i.test(resolved.filename)
                ? resolved.filename
                : `${resolved.filename || 'passwords'}.csv`;
            const form = new FormData();
            form.append('file', new Blob([new Uint8Array(resolved.buffer)], { type: 'text/csv' }), uploadName);
            const res = await api.post('/api/passwords/import', form);
            return jsonResult(res);
        }
        catch (err) {
            return passwordErrorResult('import passwords', err);
        }
    });
}
