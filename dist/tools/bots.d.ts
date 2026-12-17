import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
export declare const BOT_COLORS: readonly ["emerald", "cyan", "blue", "purple", "amber", "pink"];
export declare const BOT_AI_PROVIDERS: readonly ["gemini", "openai", "anthropic", "custom"];
export declare const BOT_MESSAGE_KINDS: readonly ["text", "markdown", "code", "alert"];
export interface BotSummary {
    id: string;
    name: string;
    handle: string;
    description?: string;
    webhook_url?: string;
    token?: string;
    [key: string]: any;
}
export declare function selectBotByReference(bots: BotSummary[], reference: string): BotSummary;
export declare function buildBotEndpoints(bot: {
    token?: string;
    webhook_url?: string;
}, apiBaseUrl?: string): {
    base_url: string;
    token: string;
    bot_api_base: string;
    endpoints: {
        send_message: string;
        reply: string;
        get_updates: string;
        get_me: string;
        get_webhook_info: string;
        set_webhook: string;
        delete_webhook: string;
    };
    webhook_urls: {
        incoming: string;
        outgoing: string;
    };
    headers: {
        authorization: string;
        x_bot_token: string;
        webhook_event: string;
    };
};
export declare function registerBotsTools(server: McpServer): void;
