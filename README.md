# Technical Heist MCP Server

[![Publish to GitHub Packages](https://github.com/technicalheist/technical-heist-mcp-server/actions/workflows/publish.yml/badge.svg)](https://github.com/technicalheist/technical-heist-mcp-server/actions/workflows/publish.yml)

Model Context Protocol (MCP) server providing programmatic access to the **Technical Heist** platform: encrypted passwords, bots with Bot API and webhooks, encrypted notes, tasks/todos, 2FA authenticator (TOTP), blog management with media uploads, finance, and tenant-isolated documentation.

## Features

- **Authentication Management**:
  - Headless **API Key** authentication via `TECHNICALHEIST_API_KEY` (0 popups, 0 prompts, sub-second startup).
  - Interactive Browser OAuth loopback and direct email/password login tools.
  - Automatic token generation and refresh.
- **Tenant-Isolated Documentation (Docs)**: Full CRUD document tree, 50 MB file/media upload, and content management with strict user-level isolation (`list_docs`, `get_doc`, `create_doc`, `upload_doc`, `update_doc`, `rename_doc`, `delete_doc`). Documents are strictly scoped to the authenticated account's private storage path (`docs/<user_email>/`).
- **Blog Content Management & Media Uploads**: Complete authoring suite (`list_blog_articles`, `get_blog_article`, `create_blog_article`, `update_blog_article`, `delete_blog_article`, `list_blog_categories`, `create_blog_category`, `list_blog_tags`) combined with automated photo/document attachments (`upload_blog_media`, `list_blog_media`, `delete_blog_media`).
- **Encrypted Notes Vault**: Transparent client-side notes operations with server-side AES-256 encryption (`list_notes`, `get_note`, `create_note`, `update_note`, `delete_note`).
- **Tasks & Todos**: Priority, status, and category-aware task management (`list_tasks`, `get_task`, `create_task`, `update_task`, `delete_task`).
- **2FA Authenticator (TOTP)**: Secure 2FA token generation with live 6-digit codes and expiration countdowns (`list_authenticator_accounts`, `get_totp_code`, `create_authenticator_account`, `delete_authenticator_account`).
- **Admin User Management (Admin Role Required)**: Detect admin access and manage user accounts (`list_users`, `get_user`, `update_user`, `delete_user`, `batch_delete_users`, `purge_non_admin_users`, `send_user_email`, `send_user_password_reset`). Automatically returns a clear access-denied error if signed in as a non-admin user.
- **Finance Accounts & Transactions**: Track wallets, balances, and income/expense transactions with encrypted descriptions (`get_finance_summary`, `create_finance_account`, `update_finance_account`, `delete_finance_account`, `list_finance_transactions`, `create_finance_transaction`, `update_finance_transaction`, `delete_finance_transaction`).
- **Passwords Vault**: Full password manager CRUD with searchable listing and CSV import/export (`list_passwords`, `get_password`, `create_password`, `update_password`, `delete_password`, `export_passwords`, `import_passwords`). Passwords are encrypted server-side and returned decrypted only to the authenticated vault owner.
- **Bots & Bot API**: Full bot management and messaging by bot name, @handle, or ID (`list_bots`, `get_bot`, `create_bot`, `update_bot`, `delete_bot`, `get_bot_endpoints`, `set_bot_webhook`, `delete_bot_webhook`, `test_bot_webhook`, `regenerate_bot_token`, `send_bot_message`, `list_bot_messages`, `delete_bot_message`, `clear_bot_messages`). Send messages directly to any bot by name, configure AI auto-replies, and retrieve all Bot API endpoint URLs, incoming webhook URLs, and outgoing webhook URLs.

## Security & Privacy Scope

By design, this MCP server enforces strict boundaries regarding sensitive user data:
- **Included**: Authenticated user session management, **Encrypted Passwords Vault**, **Bots & Bot API**, **Tenant-Isolated Documentation**, **Encrypted Notes**, **Tasks/Todos**, **2FA Authenticator (TOTP)**, **Blog Management with Media Uploads**, **Finance Accounts & Transactions**, and **Admin User Management (admin role only)**.
- **Tenant Isolation Policy**: Passwords, bots, documentation, and media are strictly isolated per authenticated user identity. Cross-tenant folder or file traversal (`..`) is blocked.
- **Excluded by Policy**: **Secrets Vault** remains deliberately excluded from AI agent tools for user security.

## Running with MCP Clients (Headless with API Key)

Add `TECHNICALHEIST_API_KEY` to your MCP configuration for instant, headless authentication:

```json
{
  "mcpServers": {
    "technical-heist": {
      "command": "node",
      "args": [
        "/Users/nix/Documents/Projects/TechnicalHeist-App/technical-heist-mcp-server/dist/index.js"
      ],
      "env": {
        "TECHNICALHEIST_AUTH_URL": "https://auth.technicalheist.com",
        "TECHNICALHEIST_API_URL": "https://www.technicalheist.com",
        "TECHNICALHEIST_API_KEY": "th_live_your_key_here"
      }
    }
  }
}
```

Or using `npx`:

```json
{
  "mcpServers": {
    "technical-heist": {
      "command": "npx",
      "args": [
        "-y",
        "github:technicalheist/technical-heist-mcp-server"
      ],
      "env": {
        "TECHNICALHEIST_AUTH_URL": "https://auth.technicalheist.com",
        "TECHNICALHEIST_API_URL": "https://www.technicalheist.com",
        "TECHNICALHEIST_API_KEY": "th_live_your_key_here"
      }
    }
  }
}
```

## Available Tools (72 Tools)

### Authentication
- `login(api_key?, email?, password?)`: Authenticate and store access token.
- `get_current_user()`: View active session details and user profile.
- `logout()`: Invalidate active session.

### Documentation (Docs - Strict Tenant Isolation)
- `list_docs(subfolder?)`: List document and directory hierarchy scoped strictly to authenticated user's workspace.
- `get_doc(path, raw?)`: Read document text or Markdown content by relative path.
- `create_doc(path, type?, content?)`: Create a new file or folder with optional initial content.
- `upload_doc(path?, folder?, file_path?, base64_data?, content?, filename?, content_type?, visibility?)`: Upload any file or media asset (images, videos, audio, PDFs, Office docs, archives, text, Markdown; up to 50 MB) to the user's docs workspace via presigned upload URL.
- `update_doc(path, content)`: Overwrite or update document content.
- `rename_doc(old_path, new_path)`: Move or rename a file or folder.
- `delete_doc(path)`: Delete a document or entire directory tree.

### Blog Management & Media
- `list_blog_articles(status?, page?, limit?, search?)`: List articles by publication state (published, draft, all).
- `get_blog_article(id)`: Retrieve full article markdown and metadata.
- `create_blog_article(title, content, excerpt?, published?, cover_image?, category_id?, tag_ids?, media_ids?)`: Author a new article.
- `update_blog_article(id, title?, content?, excerpt?, published?, cover_image?, category_id?, tag_ids?, media_ids?)`: Modify article content, status, or attached media.
- `delete_blog_article(id)`: Delete article.
- `upload_blog_media(file_path?, base64_data?, content?, filename?, content_type?, alt?)`: Upload images, diagrams, or documentation attachments (PDF, DOCX, TXT, JSON, MD, ZIP) to cloud storage, automatically generating ready-to-embed markdown snippets.
- `list_blog_media()`: List all media assets and attachments in library.
- `delete_blog_media(id)`: Permanently delete an uploaded media asset.
- `list_blog_categories()`: Discover categories for tagging articles.
- `create_blog_category(name, description?)`: Create a new blog category.
- `list_blog_tags()`: Discover tags for labeling articles.

### Notes Vault
- `list_notes(search?, favorites_only?)`: List decrypted notes with search and favorite filters.
- `get_note(id)`: Retrieve specific note content.
- `create_note(title, content)`: Add note to vault.
- `update_note(id, title?, content?, is_favorite?)`: Edit existing note.
- `delete_note(id)`: Remove note from vault.

### Tasks (Todos)
- `list_tasks(is_completed?, category?, priority?, search?)`: Query tasks with multi-dimensional filtering.
- `get_task(id)`: Fetch single task by ID.
- `create_task(title, priority?, category?, is_completed?)`: Add new task.
- `update_task(id, title?, is_completed?, priority?, category?)`: Update status or metadata.
- `delete_task(id)`: Permanently delete task.

### Authenticator (2FA / TOTP)
- `list_authenticator_accounts(search?, reveal_secrets?)`: List all 2FA accounts with live 6-digit codes and expiration countdowns.
- `get_totp_code(id_or_service)`: Generate instant live 6-digit TOTP code for a service (e.g. "GitHub", "AWS").
- `create_authenticator_account(service_name, account_name, secret)`: Add new 2FA Base32 secret.
- `delete_authenticator_account(id)`: Remove 2FA secret from vault.

### Admin User Management (Admin Role Required)
- `list_users(search?, role?, status?, page?, limit?)`: List user accounts with filtering and pagination.
- `get_user(id)`: Retrieve user profile details and vault record statistics.
- `update_user(id, role?, is_verified?, is_active?)`: Update role (`admin`/`user`), verification, or active/blocked state.
- `delete_user(id)`: Permanently delete a single user account and their vault data.
- `batch_delete_users(ids)`: Permanently hard-delete multiple selected accounts by IDs.
- `purge_non_admin_users(dry_run?)`: Preview (`dry_run: true`) or hard-delete all non-admin accounts while preserving admins.
- `send_user_email(id, subject, message)`: Send an email directly to a user.
- `send_user_password_reset(id)`: Send a 1-hour password reset email link to a user.

### Finance (Wallets & Transactions)
- `get_finance_summary()`: List all wallets/accounts with income, expenses, balances, and per-currency totals.
- `create_finance_account(name, type?, currency?)`: Create a new finance wallet/account.
- `update_finance_account(id, name?, type?, currency?)`: Edit a finance wallet's name, type, or currency.
- `delete_finance_account(id)`: Permanently delete a wallet/account and its transactions.
- `list_finance_transactions(account_id, type?, category?, search?, limit?)`: List transactions (with decrypted descriptions) for a wallet.
- `create_finance_transaction(account_id, type, amount, category, date?, description?)`: Record a new income or expense transaction.
- `update_finance_transaction(id, type?, amount?, category?, date?, description?)`: Edit an existing transaction.
- `delete_finance_transaction(id)`: Permanently delete a transaction.

### Passwords Vault
- `list_passwords(search?)`: List all stored passwords with optional search across website URL, username, and remarks.
- `get_password(id)`: Retrieve a single password entry with its decrypted password by ID.
- `create_password(password, website_url?, username?, remarks?)`: Save a new encrypted password entry.
- `update_password(id, website_url?, username?, password?, remarks?)`: Update an existing password entry.
- `delete_password(id)`: Permanently delete a password entry by ID.
- `export_passwords()`: Export all password entries as CSV text.
- `import_passwords(file_path?, content?, base64_data?, filename?)`: Import password entries from a CSV file or raw CSV content.

### Bots & Bot API
All bot tools accept a bot ID, `@handle`, or bot name (case-insensitive exact match, with unique partial-name fallback), so you can send a message by simply naming the bot.
- `list_bots(search?)`: List bots with optional search across name, handle, and description.
- `get_bot(bot, include_token?)`: Retrieve a bot's settings, AI configuration, webhook URL, and stats.
- `create_bot(name, handle?, description?, avatar_color?, ai_enabled?, ai_provider?, ai_model?, ai_base_url?, ai_api_key?, ai_system_prompt?, webhook_url?)`: Create a bot and return its Bot API token and endpoint URLs.
- `update_bot(bot, name?, handle?, description?, avatar_color?, ai_enabled?, ai_provider?, ai_model?, ai_base_url?, ai_api_key?, clear_ai_api_key?, ai_system_prompt?, webhook_url?)`: Edit a bot's details, AI settings, or webhook URL.
- `delete_bot(bot)`: Permanently delete a bot and its conversation history.
- `get_bot_endpoints(bot)`: Retrieve all Bot API endpoint URLs (sendMessage, reply, getUpdates, getMe, getWebhookInfo, setWebhook, deleteWebhook), the incoming header-auth webhook URL, the outgoing webhook URL, and auth headers.
- `set_bot_webhook(bot, webhook_url)`: Set or update a bot's outgoing webhook URL.
- `delete_bot_webhook(bot)`: Remove a bot's outgoing webhook URL.
- `test_bot_webhook(bot, webhook_url?)`: Send a test webhook event and return status, latency, and response preview.
- `regenerate_bot_token(bot)`: Rotate and revoke the bot's API token, returning the new token and endpoint URLs.
- `send_bot_message(bot, message, kind?, reply_to_message_id?, as_bot?, ask_ai?, metadata?)`: Send a message to any bot by name, @handle, or ID; returns the saved message, optional AI reply, and bot state.
- `list_bot_messages(bot, limit?, after?, thread_of?, mark_read?)`: List messages in a bot conversation with pagination, timestamp cursor, thread, and mark-read filters.
- `delete_bot_message(bot, message_id)`: Delete a single message from a bot conversation.
- `clear_bot_messages(bot)`: Clear a bot's entire conversation history.

## Local Development & Build

```bash
cd technical-heist-mcp-server
npm install
npm run build
npm start
```

## License

MIT
