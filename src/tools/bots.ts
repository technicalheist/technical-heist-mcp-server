import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { api, ApiError } from '../api.js';
import { config } from '../config.js';

export const BOT_COLORS = ['emerald', 'cyan', 'blue', 'purple', 'amber', 'pink'] as const;
export const BOT_AI_PROVIDERS = ['gemini', 'openai', 'anthropic', 'custom'] as const;
export const BOT_MESSAGE_KINDS = ['text', 'markdown', 'code', 'alert'] as const;

export interface BotSummary {
  id: string;
  name: string;
  handle: string;
  description?: string;
  webhook_url?: string;
  token?: string;
  [key: string]: any;
}

function describeBotList(bots: BotSummary[]): string {
  return bots
    .map((bot) => `${bot.name} (@${bot.handle || 'no-handle'}, id: ${bot.id})`)
    .join(', ');
}

export function selectBotByReference(bots: BotSummary[], reference: string): BotSummary {
  const ref = String(reference || '').trim();
  if (!ref) {
    throw new Error('Bot name, handle, or ID cannot be empty.');
  }

  const byId = bots.find((bot) => bot.id === ref);
  if (byId) return byId;

  const needle = ref.replace(/^@+/, '').toLowerCase();
  if (!needle) {
    throw new Error('Bot name, handle, or ID cannot be empty.');
  }

  const exact = bots.filter((bot) => {
    const handle = String(bot.handle || '').replace(/^@+/, '').toLowerCase();
    const name = String(bot.name || '').trim().toLowerCase();
    return handle === needle || name === needle;
  });

  if (exact.length === 1) return exact[0];
  if (exact.length > 1) {
    throw new Error(
      `Multiple bots match "${ref}": ${describeBotList(exact)}. Please use a bot ID or handle.`
    );
  }

  const partial = bots.filter((bot) => {
    const handle = String(bot.handle || '').replace(/^@+/, '').toLowerCase();
    const name = String(bot.name || '').trim().toLowerCase();
    return (name && name.includes(needle)) || (handle && handle.includes(needle));
  });

  if (partial.length === 1) return partial[0];
  if (partial.length > 1) {
    throw new Error(
      `Multiple bots partially match "${ref}": ${describeBotList(partial)}. Please use the exact bot name, handle, or ID.`
    );
  }

  const available =
    bots.length > 0
      ? ` Available bots: ${describeBotList(bots)}.`
      : ' No bots exist yet. Create one with create_bot.';
  throw new Error(`No bot found matching "${ref}".${available}`);
}

export function buildBotEndpoints(
  bot: { token?: string; webhook_url?: string },
  apiBaseUrl: string = config.apiBaseUrl
) {
  const base = String(apiBaseUrl || '').replace(/\/+$/, '');
  const token = String(bot.token || '');
  const tokenBase = `${base}/api/bot-api/${encodeURIComponent(token)}`;

  return {
    base_url: base,
    token,
    bot_api_base: tokenBase,
    endpoints: {
      send_message: `${tokenBase}/sendMessage`,
      reply: `${tokenBase}/reply`,
      get_updates: `${tokenBase}/getUpdates`,
      get_me: `${tokenBase}/getMe`,
      get_webhook_info: `${tokenBase}/getWebhookInfo`,
      set_webhook: `${tokenBase}/setWebhook`,
      delete_webhook: `${tokenBase}/deleteWebhook`,
    },
    webhook_urls: {
      incoming: `${base}/api/bots/webhook`,
      outgoing: bot.webhook_url || '',
    },
    headers: {
      authorization: `Authorization: Bot ${token}`,
      x_bot_token: `X-Bot-Token: ${token}`,
      webhook_event: 'X-TechnicalHeist-Event: bot.message',
    },
  };
}

function stripBotToken(bot: any): any {
  if (!bot || typeof bot !== 'object') return bot;
  const { token, ...rest } = bot;
  return rest;
}

function botErrorResult(actionLabel: string, err: any) {
  const message = err instanceof ApiError ? err.message : String(err?.message || err);
  return {
    isError: true as const,
    content: [{ type: 'text' as const, text: `Failed to ${actionLabel}: ${message}` }],
  };
}

function jsonResult(data: any) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
  };
}

async function resolveBotReference(reference: string): Promise<BotSummary> {
  const rows = (await api.get('/api/bots')) as BotSummary[];
  return selectBotByReference(Array.isArray(rows) ? rows : [], reference);
}

async function fetchBotWithToken(reference: string): Promise<BotSummary> {
  const summary = await resolveBotReference(reference);
  const full = (await api.get(
    `/api/bots/${encodeURIComponent(summary.id)}?include_token=true`
  )) as BotSummary;

  if (!full?.token) {
    throw new Error(
      `Bot "${summary.name}" has no retrievable token. Regenerate its token with regenerate_bot_token and try again.`
    );
  }

  return full;
}

const botReferenceSchema = z
  .string()
  .min(1)
  .describe('Bot ID, @handle, or name (e.g. "Server Alerts", "server_alerts_bot", or a bot ID). Exact matches are preferred; a unique partial name also works.');

export function registerBotsTools(server: McpServer): void {
  // 1. List Bots
  server.tool(
    'list_bots',
    'List all bots owned by the authenticated user, with optional search across name, handle, and description. Use a bot name, @handle, or ID in the other bot tools.',
    {
      search: z
        .string()
        .optional()
        .describe('Optional keyword to filter bots by name, handle, or description'),
    },
    async ({ search }) => {
      try {
        const rows = (await api.get('/api/bots')) as BotSummary[];
        let bots = Array.isArray(rows) ? rows : [];

        if (search && search.trim()) {
          const q = search.toLowerCase().trim();
          bots = bots.filter(
            (bot) =>
              String(bot.name || '').toLowerCase().includes(q) ||
              String(bot.handle || '').toLowerCase().includes(q) ||
              String(bot.description || '').toLowerCase().includes(q)
          );
        }

        return jsonResult({
          count: bots.length,
          bots,
        });
      } catch (err: any) {
        return botErrorResult('list bots', err);
      }
    }
  );

  // 2. Get Bot Details
  server.tool(
    'get_bot',
    'Retrieve a specific bot by ID, @handle, or name, including its settings, AI configuration, webhook URL, and message stats. Set include_token to reveal the full Bot API token.',
    {
      bot: botReferenceSchema,
      include_token: z
        .boolean()
        .optional()
        .describe('Include the full Bot API token in the response (defaults to false)'),
    },
    async ({ bot: botRef, include_token = false }) => {
      try {
        const target = await resolveBotReference(botRef);
        const bot = await api.get(
          `/api/bots/${encodeURIComponent(target.id)}?include_token=${include_token ? 'true' : 'false'}`
        );
        return jsonResult(bot);
      } catch (err: any) {
        return botErrorResult(`get bot "${botRef}"`, err);
      }
    }
  );

  // 3. Create Bot
  server.tool(
    'create_bot',
    'Create a new bot with its own conversation thread, Bot API token, optional AI auto-reply settings, and optional outgoing webhook URL. Returns the created bot plus all endpoint and webhook URLs.',
    {
      name: z.string().min(1).max(80).describe('Bot display name (e.g. "Server Alerts", "Code Helper")'),
      handle: z
        .string()
        .optional()
        .describe('Optional Telegram-style handle; auto-generated from the name if omitted'),
      description: z.string().optional().describe('Optional description of what the bot handles'),
      avatar_color: z.enum(BOT_COLORS).optional().describe('Accent color for the bot avatar'),
      ai_enabled: z
        .boolean()
        .optional()
        .describe('Enable automatic AI replies to user messages (defaults to false server-side)'),
      ai_provider: z.enum(BOT_AI_PROVIDERS).optional().describe('AI provider for auto-replies'),
      ai_model: z.string().optional().describe('AI model name (defaults to the provider default)'),
      ai_base_url: z
        .string()
        .optional()
        .describe('Base URL for a custom OpenAI-compatible AI provider'),
      ai_api_key: z
        .string()
        .optional()
        .describe('Provider API key to store encrypted with the bot'),
      ai_system_prompt: z.string().optional().describe('System prompt or persona for AI replies'),
      webhook_url: z
        .string()
        .optional()
        .describe('Optional outgoing webhook URL (HTTP/HTTPS) that receives POST events when users message the bot'),
    },
    async ({
      name,
      handle,
      description,
      avatar_color,
      ai_enabled,
      ai_provider,
      ai_model,
      ai_base_url,
      ai_api_key,
      ai_system_prompt,
      webhook_url,
    }) => {
      try {
        const payload: Record<string, any> = { name: name.trim() };
        if (handle !== undefined) payload.handle = handle.trim();
        if (description !== undefined) payload.description = description.trim();
        if (avatar_color !== undefined) payload.avatar_color = avatar_color;
        if (ai_enabled !== undefined) payload.ai_enabled = ai_enabled;
        if (ai_provider !== undefined) payload.ai_provider = ai_provider;
        if (ai_model !== undefined) payload.ai_model = ai_model.trim();
        if (ai_base_url !== undefined) payload.ai_base_url = ai_base_url.trim();
        if (ai_api_key !== undefined && ai_api_key.trim()) payload.ai_api_key = ai_api_key.trim();
        if (ai_system_prompt !== undefined) payload.ai_system_prompt = ai_system_prompt.trim();
        if (webhook_url !== undefined) payload.webhook_url = webhook_url.trim();

        const created = (await api.post('/api/bots', payload)) as BotSummary;
        const result: Record<string, any> = { bot: created };
        if (created?.token) {
          Object.assign(result, buildBotEndpoints(created));
        }

        return jsonResult(result);
      } catch (err: any) {
        return botErrorResult('create bot', err);
      }
    }
  );

  // 4. Update Bot
  server.tool(
    'update_bot',
    'Edit an existing bot by ID, @handle, or name. Update its name, handle, description, avatar color, AI settings, API key, system prompt, or outgoing webhook URL.',
    {
      bot: botReferenceSchema,
      name: z.string().min(1).max(80).optional().describe('New bot display name'),
      handle: z.string().optional().describe('New bot handle (auto-generated from the name if blank)'),
      description: z.string().optional().describe('New description (empty string clears it)'),
      avatar_color: z.enum(BOT_COLORS).optional().describe('New accent color'),
      ai_enabled: z.boolean().optional().describe('Enable or disable AI auto-replies'),
      ai_provider: z.enum(BOT_AI_PROVIDERS).optional().describe('New AI provider'),
      ai_model: z.string().optional().describe('New AI model name'),
      ai_base_url: z.string().optional().describe('New custom OpenAI-compatible base URL'),
      ai_api_key: z.string().optional().describe('New provider API key to store encrypted'),
      clear_ai_api_key: z.boolean().optional().describe('Set true to remove the saved AI API key'),
      ai_system_prompt: z.string().optional().describe('New system prompt or persona'),
      webhook_url: z
        .string()
        .optional()
        .describe('New outgoing webhook URL (HTTP/HTTPS; pass an empty string to remove it)'),
    },
    async ({
      bot: botRef,
      name,
      handle,
      description,
      avatar_color,
      ai_enabled,
      ai_provider,
      ai_model,
      ai_base_url,
      ai_api_key,
      clear_ai_api_key,
      ai_system_prompt,
      webhook_url,
    }) => {
      try {
        const target = await resolveBotReference(botRef);
        const payload: Record<string, any> = {};

        if (name !== undefined) payload.name = name.trim();
        if (handle !== undefined) payload.handle = handle.trim();
        if (description !== undefined) payload.description = description.trim();
        if (avatar_color !== undefined) payload.avatar_color = avatar_color;
        if (ai_enabled !== undefined) payload.ai_enabled = ai_enabled;
        if (ai_provider !== undefined) payload.ai_provider = ai_provider;
        if (ai_model !== undefined) payload.ai_model = ai_model.trim();
        if (ai_base_url !== undefined) payload.ai_base_url = ai_base_url.trim();
        if (ai_api_key !== undefined && ai_api_key.trim()) payload.ai_api_key = ai_api_key.trim();
        if (clear_ai_api_key !== undefined) payload.clear_ai_api_key = clear_ai_api_key;
        if (ai_system_prompt !== undefined) payload.ai_system_prompt = ai_system_prompt.trim();
        if (webhook_url !== undefined) payload.webhook_url = webhook_url.trim();

        if (Object.keys(payload).length === 0) {
          return {
            isError: true,
            content: [
              {
                type: 'text',
                text: 'Specify at least one field to update: name, handle, description, avatar_color, ai_enabled, ai_provider, ai_model, ai_base_url, ai_api_key, clear_ai_api_key, ai_system_prompt, or webhook_url.',
              },
            ],
          };
        }

        const updated = await api.patch(`/api/bots/${encodeURIComponent(target.id)}`, payload);
        return jsonResult(stripBotToken(updated));
      } catch (err: any) {
        return botErrorResult(`update bot "${botRef}"`, err);
      }
    }
  );

  // 5. Delete Bot
  server.tool(
    'delete_bot',
    'Permanently delete a bot by ID, @handle, or name, including its entire conversation history and Bot API token.',
    {
      bot: botReferenceSchema,
    },
    async ({ bot: botRef }) => {
      try {
        const target = await resolveBotReference(botRef);
        const res = await api.delete(`/api/bots/${encodeURIComponent(target.id)}`);
        return jsonResult({
          message: res?.message || 'Bot deleted successfully.',
          deleted_bot: {
            id: target.id,
            name: target.name,
            handle: target.handle,
          },
        });
      } catch (err: any) {
        return botErrorResult(`delete bot "${botRef}"`, err);
      }
    }
  );

  // 6. Get Bot Endpoints & Webhook URLs
  server.tool(
    'get_bot_endpoints',
    'Get all endpoint URLs and webhook URLs for a bot by ID, @handle, or name: inbound sendMessage/reply, getUpdates, getMe, setWebhook, deleteWebhook, getWebhookInfo, the header-auth webhook URL, and the bot outgoing webhook URL. Includes the full bot token needed for these URLs.',
    {
      bot: botReferenceSchema,
    },
    async ({ bot: botRef }) => {
      try {
        const full = await fetchBotWithToken(botRef);
        return jsonResult({
          bot: {
            id: full.id,
            name: full.name,
            handle: full.handle,
            description: full.description || '',
            webhook_url: full.webhook_url || '',
            ai_enabled: Boolean(full.ai_enabled),
            token_preview: full.token_preview || '',
          },
          ...buildBotEndpoints(full),
        });
      } catch (err: any) {
        return botErrorResult(`get endpoints for bot "${botRef}"`, err);
      }
    }
  );

  // 7. Set Bot Webhook
  server.tool(
    'set_bot_webhook',
    'Set or update the outgoing webhook URL for a bot by ID, @handle, or name. Technical Heist sends POST events to this URL when users message the bot.',
    {
      bot: botReferenceSchema,
      webhook_url: z
        .string()
        .min(1)
        .describe('Outgoing webhook URL (HTTP/HTTPS) to receive bot.message events'),
    },
    async ({ bot: botRef, webhook_url }) => {
      try {
        const target = await resolveBotReference(botRef);
        const updated = await api.patch(`/api/bots/${encodeURIComponent(target.id)}`, {
          webhook_url: webhook_url.trim(),
        });
        return jsonResult({
          message: 'Bot webhook URL saved successfully.',
          bot: stripBotToken(updated),
        });
      } catch (err: any) {
        return botErrorResult(`set webhook for bot "${botRef}"`, err);
      }
    }
  );

  // 8. Delete Bot Webhook
  server.tool(
    'delete_bot_webhook',
    'Remove the saved outgoing webhook URL from a bot by ID, @handle, or name.',
    {
      bot: botReferenceSchema,
    },
    async ({ bot: botRef }) => {
      try {
        const target = await resolveBotReference(botRef);
        const updated = await api.patch(`/api/bots/${encodeURIComponent(target.id)}`, {
          webhook_url: '',
        });
        return jsonResult({
          message: 'Bot webhook URL removed successfully.',
          bot: stripBotToken(updated),
        });
      } catch (err: any) {
        return botErrorResult(`delete webhook for bot "${botRef}"`, err);
      }
    }
  );

  // 9. Test Bot Webhook
  server.tool(
    'test_bot_webhook',
    'Send a test bot.message POST event to a bot outgoing webhook URL (or to an optional override URL without saving it) and return the HTTP status, latency, and response preview.',
    {
      bot: botReferenceSchema,
      webhook_url: z
        .string()
        .optional()
        .describe('Optional webhook URL to test instead of the saved outgoing webhook URL (not saved)'),
    },
    async ({ bot: botRef, webhook_url }) => {
      try {
        const target = await resolveBotReference(botRef);
        const body = webhook_url && webhook_url.trim() ? { webhook_url: webhook_url.trim() } : {};
        const result = await api.post(
          `/api/bots/${encodeURIComponent(target.id)}/webhook-test`,
          body
        );
        return jsonResult(result);
      } catch (err: any) {
        return botErrorResult(`test webhook for bot "${botRef}"`, err);
      }
    }
  );

  // 10. Regenerate Bot Token
  server.tool(
    'regenerate_bot_token',
    'Regenerate (rotate) a bot Bot API token by ID, @handle, or name. The old token is revoked immediately; returns the new token and updated endpoint URLs.',
    {
      bot: botReferenceSchema,
    },
    async ({ bot: botRef }) => {
      try {
        const target = await resolveBotReference(botRef);
        const rotated = (await api.post(
          `/api/bots/${encodeURIComponent(target.id)}/token`
        )) as BotSummary;
        return jsonResult({
          bot: rotated,
          ...buildBotEndpoints(rotated),
        });
      } catch (err: any) {
        return botErrorResult(`regenerate token for bot "${botRef}"`, err);
      }
    }
  );

  // 11. Send Bot Message
  server.tool(
    'send_bot_message',
    'Send a message to any bot by name, @handle, or ID. By default sends as the user (triggers the bot outgoing webhook and AI auto-reply when enabled); set as_bot true to post as the bot itself.',
    {
      bot: botReferenceSchema,
      message: z.string().min(1).describe('Message content to send to the bot'),
      kind: z
        .enum(BOT_MESSAGE_KINDS)
        .optional()
        .describe('Message format: text, markdown, code, or alert (defaults to text)'),
      reply_to_message_id: z
        .string()
        .optional()
        .describe('Optional message ID in the same bot conversation to reply to'),
      as_bot: z
        .boolean()
        .optional()
        .describe('Post as the bot itself instead of the user (defaults to false)'),
      ask_ai: z
        .boolean()
        .optional()
        .describe('Set true to request an AI reply or false to skip it for this message; omit to follow the bot ai_enabled setting'),
      metadata: z
        .record(z.string(), z.any())
        .optional()
        .describe('Optional JSON metadata to attach to the message'),
    },
    async ({
      bot: botRef,
      message,
      kind,
      reply_to_message_id,
      as_bot,
      ask_ai,
      metadata,
    }) => {
      try {
        const target = await resolveBotReference(botRef);
        const payload: Record<string, any> = { content: message };
        if (kind !== undefined) payload.kind = kind;
        if (reply_to_message_id !== undefined) payload.reply_to_id = reply_to_message_id;
        if (as_bot !== undefined) payload.as_bot = as_bot;
        if (ask_ai !== undefined) payload.ask_ai = ask_ai;
        if (metadata !== undefined) payload.metadata = metadata;

        const res = (await api.post(
          `/api/bots/${encodeURIComponent(target.id)}/messages`,
          payload
        )) as Record<string, any>;

        return jsonResult({
          ...res,
          bot: stripBotToken(res?.bot),
        });
      } catch (err: any) {
        return botErrorResult(`send message to bot "${botRef}"`, err);
      }
    }
  );

  // 12. List Bot Messages
  server.tool(
    'list_bot_messages',
    'List messages in a bot conversation by ID, @handle, or name, with optional limit, timestamp cursor, thread filter, and mark-read control.',
    {
      bot: botReferenceSchema,
      limit: z
        .number()
        .int()
        .min(1)
        .max(300)
        .optional()
        .describe('Maximum number of messages to return (1-300, defaults to 150)'),
      after: z
        .string()
        .optional()
        .describe('Only return messages created after this ISO timestamp'),
      thread_of: z
        .string()
        .optional()
        .describe('Message ID whose thread (parent message plus replies) should be returned'),
      mark_read: z
        .boolean()
        .optional()
        .describe('Mark the bot conversation as read (defaults to false)'),
    },
    async ({ bot: botRef, limit, after, thread_of, mark_read = false }) => {
      try {
        const target = await resolveBotReference(botRef);
        const params = new URLSearchParams();
        if (limit !== undefined) params.set('limit', String(limit));
        if (after && after.trim()) params.set('after', after.trim());
        if (thread_of && thread_of.trim()) params.set('thread_of', thread_of.trim());
        params.set('mark_read', mark_read ? 'true' : 'false');

        const res = (await api.get(
          `/api/bots/${encodeURIComponent(target.id)}/messages?${params.toString()}`
        )) as Record<string, any>;
        const messages = Array.isArray(res?.messages) ? res.messages : [];

        return jsonResult({
          bot: stripBotToken(res?.bot),
          count: messages.length,
          messages,
        });
      } catch (err: any) {
        return botErrorResult(`list messages for bot "${botRef}"`, err);
      }
    }
  );

  // 13. Delete Bot Message
  server.tool(
    'delete_bot_message',
    'Delete a single message from a bot conversation by message ID.',
    {
      bot: botReferenceSchema,
      message_id: z.string().min(1).describe('The unique ID of the message to delete'),
    },
    async ({ bot: botRef, message_id }) => {
      try {
        const target = await resolveBotReference(botRef);
        const res = await api.delete(
          `/api/bots/${encodeURIComponent(target.id)}/messages/${encodeURIComponent(message_id)}`
        );
        return jsonResult({
          message: res?.message || 'Message deleted successfully.',
          message_id,
          bot: {
            id: target.id,
            name: target.name,
            handle: target.handle,
          },
        });
      } catch (err: any) {
        return botErrorResult(`delete message "${message_id}" from bot "${botRef}"`, err);
      }
    }
  );

  // 14. Clear Bot Messages
  server.tool(
    'clear_bot_messages',
    'Clear the entire conversation history of a bot by ID, @handle, or name.',
    {
      bot: botReferenceSchema,
    },
    async ({ bot: botRef }) => {
      try {
        const target = await resolveBotReference(botRef);
        const res = (await api.delete(
          `/api/bots/${encodeURIComponent(target.id)}/messages`
        )) as Record<string, any>;
        return jsonResult({
          message: res?.message || 'Conversation cleared successfully.',
          cleared: Number(res?.cleared || 0),
          bot: {
            id: target.id,
            name: target.name,
            handle: target.handle,
          },
        });
      } catch (err: any) {
        return botErrorResult(`clear messages for bot "${botRef}"`, err);
      }
    }
  );
}
