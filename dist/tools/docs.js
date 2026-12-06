import { z } from 'zod';
import { api, ApiError } from '../api.js';
import { inferMimeType, MAX_UPLOAD_BYTES, resolveUploadPayload } from '../lib/upload.js';
export function registerDocsTools(server) {
    // 1. List Docs (Tree)
    server.tool('list_docs', 'List the document tree (folders and files) for the authenticated user with strict tenant isolation. Only documentation belonging to the authenticated account is returned.', {
        subfolder: z
            .string()
            .optional()
            .describe('Optional subfolder path to filter documents (e.g. "architecture" or "guides")'),
    }, async ({ subfolder }) => {
        try {
            const tree = (await api.get('/api/docs/tree'));
            let result = Array.isArray(tree) ? tree : [];
            if (subfolder && subfolder.trim()) {
                const cleanSub = subfolder.replace(/^\/+|\/+$/g, '').toLowerCase();
                const findInTree = (nodes) => {
                    for (const node of nodes) {
                        if (node.type === 'folder' && node.path.toLowerCase() === cleanSub) {
                            return node.children || [];
                        }
                        if (node.children) {
                            const found = findInTree(node.children);
                            if (found.length > 0)
                                return found;
                        }
                    }
                    return [];
                };
                result = findInTree(result);
            }
            const countNodes = (nodes) => {
                let files = 0;
                let folders = 0;
                for (const n of nodes) {
                    if (n.type === 'file')
                        files++;
                    if (n.type === 'folder') {
                        folders++;
                        if (n.children) {
                            const sub = countNodes(n.children);
                            files += sub.files;
                            folders += sub.folders;
                        }
                    }
                }
                return { files, folders };
            };
            const counts = countNodes(result);
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify({
                            tenant_isolation: 'Enforced (Scoped strictly to authenticated user workspace)',
                            total_files: counts.files,
                            total_folders: counts.folders,
                            tree: result,
                        }, null, 2),
                    },
                ],
            };
        }
        catch (err) {
            const message = err instanceof ApiError ? err.message : String(err?.message || err);
            return {
                isError: true,
                content: [{ type: 'text', text: `Failed to list documents: ${message}` }],
            };
        }
    });
    // 2. Get Single Doc
    server.tool('get_doc', 'Retrieve the text or Markdown content of a document by relative path within the authenticated user isolated documentation workspace.', {
        path: z
            .string()
            .min(1)
            .describe('Relative path of the document (e.g. "architecture/overview.md" or "notes.txt")'),
        raw: z
            .boolean()
            .optional()
            .describe('Whether to return raw text content directly (defaults to true)'),
    }, async ({ path: docPath, raw = true }) => {
        try {
            const cleanPath = docPath.replace(/^\/+|\/+$/g, '');
            const query = raw ? '?raw=1' : '';
            const res = await api.get(`/api/docs/file/${cleanPath}${query}`);
            const textContent = typeof res === 'string' ? res : (res && res.text) || JSON.stringify(res, null, 2);
            return {
                content: [
                    {
                        type: 'text',
                        text: textContent,
                    },
                ],
            };
        }
        catch (err) {
            const message = err instanceof ApiError ? err.message : String(err?.message || err);
            return {
                isError: true,
                content: [{ type: 'text', text: `Failed to get document "${docPath}": ${message}` }],
            };
        }
    });
    // 3. Create Doc or Folder
    server.tool('create_doc', 'Create a new document or folder in the authenticated user isolated documentation workspace.', {
        path: z
            .string()
            .min(1)
            .describe('Relative path for the new item (e.g. "specs/api-spec.md" or "blueprints")'),
        type: z
            .enum(['file', 'folder'])
            .optional()
            .describe('Type of item to create: "file" (default) or "folder"'),
        content: z
            .string()
            .optional()
            .describe('Initial text or Markdown content to write to the file'),
    }, async ({ path: reqPath, type = 'file', content }) => {
        try {
            const cleanPath = reqPath.replace(/^\/+|\/+$/g, '');
            await api.post('/api/docs/files', {
                reqPath: cleanPath,
                type,
            });
            if (type === 'file' && content !== undefined) {
                await api.put('/api/docs/files', {
                    reqPath: cleanPath,
                    content,
                });
            }
            return {
                content: [
                    {
                        type: 'text',
                        text: `Successfully created ${type} "${cleanPath}" in authenticated user documentation workspace.`,
                    },
                ],
            };
        }
        catch (err) {
            const message = err instanceof ApiError ? err.message : String(err?.message || err);
            return {
                isError: true,
                content: [{ type: 'text', text: `Failed to create ${type} "${reqPath}": ${message}` }],
            };
        }
    });
    // 4. Update Doc Content
    server.tool('update_doc', 'Update or overwrite the text or Markdown content of an existing document in the authenticated user isolated workspace.', {
        path: z
            .string()
            .min(1)
            .describe('Relative path of the document to update (e.g. "architecture/overview.md")'),
        content: z.string().describe('Full updated text or Markdown content'),
    }, async ({ path: reqPath, content }) => {
        try {
            const cleanPath = reqPath.replace(/^\/+|\/+$/g, '');
            await api.put('/api/docs/files', {
                reqPath: cleanPath,
                content,
            });
            return {
                content: [
                    {
                        type: 'text',
                        text: `Document "${cleanPath}" updated successfully.`,
                    },
                ],
            };
        }
        catch (err) {
            const message = err instanceof ApiError ? err.message : String(err?.message || err);
            return {
                isError: true,
                content: [{ type: 'text', text: `Failed to update document "${reqPath}": ${message}` }],
            };
        }
    });
    // 5. Rename or Move Doc / Folder
    server.tool('rename_doc', 'Rename or move a document or folder within the authenticated user isolated documentation workspace.', {
        old_path: z.string().min(1).describe('Current relative path of the file or folder'),
        new_path: z.string().min(1).describe('New relative path of the file or folder'),
    }, async ({ old_path, new_path }) => {
        try {
            const cleanOld = old_path.replace(/^\/+|\/+$/g, '');
            const cleanNew = new_path.replace(/^\/+|\/+$/g, '');
            await api.patch('/api/docs/files/rename', {
                oldPath: cleanOld,
                newPath: cleanNew,
            });
            return {
                content: [
                    {
                        type: 'text',
                        text: `Successfully moved/renamed "${cleanOld}" to "${cleanNew}".`,
                    },
                ],
            };
        }
        catch (err) {
            const message = err instanceof ApiError ? err.message : String(err?.message || err);
            return {
                isError: true,
                content: [{ type: 'text', text: `Failed to rename "${old_path}": ${message}` }],
            };
        }
    });
    // 6. Delete Doc or Folder
    server.tool('delete_doc', 'Permanently delete a document or an entire folder tree from the authenticated user isolated workspace.', {
        path: z.string().min(1).describe('Relative path of the document or folder to delete'),
    }, async ({ path: reqPath }) => {
        try {
            const cleanPath = reqPath.replace(/^\/+|\/+$/g, '');
            await api.delete('/api/docs/files', {
                reqPath: cleanPath,
            });
            return {
                content: [
                    {
                        type: 'text',
                        text: `Document or folder "${cleanPath}" deleted successfully.`,
                    },
                ],
            };
        }
        catch (err) {
            const message = err instanceof ApiError ? err.message : String(err?.message || err);
            return {
                isError: true,
                content: [{ type: 'text', text: `Failed to delete "${reqPath}": ${message}` }],
            };
        }
    });
    // 7. Upload Doc / Media File (up to 50 MB) via Presigned URL
    server.tool('upload_doc', 'Upload any file, document, or media asset (images, videos, audio, PDFs, Office docs, archives, text, Markdown; up to 50 MB) into the authenticated user isolated documentation workspace.', {
        path: z
            .string()
            .optional()
            .describe('Destination relative path in the docs workspace (e.g. "architecture/diagram.png" or "notes.pdf"). Defaults to folder + filename if omitted'),
        folder: z
            .string()
            .optional()
            .describe('Optional folder prefix in docs workspace (e.g. "assets/2026") used when path is omitted'),
        file_path: z
            .string()
            .optional()
            .describe('Absolute or relative local file path on disk to upload'),
        base64_data: z
            .string()
            .optional()
            .describe('Base64-encoded file content to upload'),
        content: z
            .string()
            .optional()
            .describe('Raw UTF-8 text or Markdown content to upload as a document'),
        filename: z
            .string()
            .optional()
            .describe('Filename (required when using base64_data or content without path; optional override for file_path)'),
        content_type: z
            .string()
            .optional()
            .describe('Optional MIME type (auto-detected from extension if omitted)'),
        visibility: z
            .enum(['private', 'public'])
            .optional()
            .describe('Document visibility after upload: "private" (default) or "public"'),
    }, async ({ path: targetPath, folder, file_path, base64_data, content, filename, content_type, visibility = 'private' }) => {
        try {
            const cleanTargetPath = targetPath?.replace(/^\/+|\/+$/g, '').trim() || '';
            const cleanFolder = folder?.replace(/^\/+|\/+$/g, '').trim() || '';
            const fallbackName = filename?.trim() || (cleanTargetPath ? cleanTargetPath.split('/').pop() : undefined);
            const resolved = resolveUploadPayload({
                file_path,
                base64_data,
                content,
                filename: fallbackName,
            });
            if (resolved.buffer.length > MAX_UPLOAD_BYTES) {
                return {
                    isError: true,
                    content: [{ type: 'text', text: `File exceeds the 50 MB upload limit (${resolved.buffer.length} bytes).` }],
                };
            }
            const reqPath = cleanTargetPath
                ? cleanTargetPath
                : cleanFolder
                    ? `${cleanFolder}/${resolved.filename}`
                    : resolved.filename;
            if (!reqPath) {
                return {
                    isError: true,
                    content: [{ type: 'text', text: 'Destination path or filename is required.' }],
                };
            }
            const mime = inferMimeType(reqPath, content_type);
            // Step 1: Request presigned upload URL
            const presignRes = (await api.post('/api/docs/files/presign', {
                reqPath,
                size: resolved.buffer.length,
                contentType: mime,
            }));
            const finalContentType = presignRes.contentType || mime;
            // Step 2: Upload bytes directly to storage via PUT
            const uploadRes = await fetch(presignRes.uploadUrl, {
                method: 'PUT',
                headers: {
                    'Content-Type': finalContentType,
                },
                body: new Uint8Array(resolved.buffer),
            });
            if (!uploadRes.ok) {
                const uploadText = await uploadRes.text();
                throw new Error(`Cloud storage upload failed (${uploadRes.status}): ${uploadText}`);
            }
            // Step 3: Optionally set public visibility
            let shareResult = null;
            if (visibility === 'public') {
                shareResult = (await api.patch('/api/docs/files/visibility', {
                    reqPath: presignRes.path || reqPath,
                    visibility: 'public',
                }));
            }
            const storedPath = presignRes.path || reqPath;
            const encodedFilePath = storedPath
                .split('/')
                .map((seg) => encodeURIComponent(seg))
                .join('/');
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify({
                            success: true,
                            path: storedPath,
                            key: presignRes.key,
                            content_type: finalContentType,
                            size_bytes: resolved.buffer.length,
                            visibility: shareResult?.visibility || visibility,
                            file_url: `/api/docs/file/${encodedFilePath}`,
                            share_id: shareResult?.shareId || null,
                            public_url: shareResult?.publicUrl || null,
                        }, null, 2),
                    },
                ],
            };
        }
        catch (err) {
            const message = err instanceof ApiError ? err.message : String(err?.message || err);
            return {
                isError: true,
                content: [{ type: 'text', text: `Failed to upload document: ${message}` }],
            };
        }
    });
}
