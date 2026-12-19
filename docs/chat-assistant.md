# Chat with the AI assistant

Status: **built, not live.** The page and the server code are in the repo; the
chat answers "not available" until the Cloudflare side below is set up.

The contact form is gone. Every "contact us" on the site leads to a text chat
at the bottom of the home page (`#parla`) and on `/contatti`. The assistant
(Claude, `claude-sonnet-5-5`) says it is an AI, answers in the visitor's
language, asks what the business is and what it needs, takes a name and a
phone/email/WhatsApp, and never gives prices or timelines.

## Flow

1. The greeting is fixed text in the page (`messages/*.json`, `chat.hello`). No request is made.
2. First message: Cloudflare Turnstile runs in the browser, then `POST /api/chat/start`
   verifies it and creates a conversation.
3. `POST /api/chat/message` sends the conversation to Claude. The model answers in a fixed
   JSON shape (`server/chat/prompt.ts`). When it has business, need, name and contact, the
   server re-checks them (`server/chat/lead.ts`) and returns a summary for the visitor to confirm.
4. `POST /api/chat/confirm` writes the request to the `leads` table, **then** sends the Telegram
   notice, **then** answers. The page prints "we will contact you" only on that answer.
   If Telegram fails the request stays saved with `notified = 0`.

When a ceiling stops the assistant (the conversation's message limit, or the day's or month's
limit), the page shows a short form instead: name, phone, email, optional company and message.
`POST /api/chat/contact` saves it to `leads` with `source = 'form'` and sends the same Telegram
notice. It makes no model call, so it works with the assistant's budget spent. A visitor without a
conversation passes Turnstile again and is held to three forms a day per address.

## Where things are

| What | Where |
|---|---|
| Browser side | `src/components/Chat.tsx` |
| Routes | `functions/api/chat/{start,message,confirm,contact}.ts` (Cloudflare Pages Functions) |
| Logic | `server/chat/handlers.ts`, `lead.ts`, `prompt.ts` |
| Database schema | `server/chat/schema.sql` (D1) |
| Tests | `npm test` (needs Node 22.18 or newer; runs against a real in-memory SQLite) |

## Ceilings

Defaults are in `limits()` in `handlers.ts`; each has a variable to change it without a deploy.

| Ceiling | Default | Variable |
|---|---|---|
| Visitor messages in one conversation | 16 | `CHAT_MAX_TURNS` |
| Conversations per day, everyone | 40 | `CHAT_DAY_CAP` |
| Conversations per calendar month | 400 | `CHAT_MONTH_CAP` |
| Conversations per visitor address per day | 3 | `CHAT_IP_DAY_CAP` |

Also: one message is at most 1000 characters, a conversation accepts messages for two hours,
one model call at a time per conversation, requests from another origin are refused, and one
request can be saved per conversation (a unique index, not only code). The ceilings are checked
in the same statement that creates the conversation, so a burst cannot slip under them. The last
stop on money is still the spend limit on the Anthropic workspace.

## What is stored

- `conversations`: the text of the conversation, a salted hash of the visitor's address that
  changes every day, the page language. The text is erased after 30 days (`KEEP_DAYS`) and the
  empty row after 62 (`ROW_DAYS`), both when a new conversation starts.
- `leads`: name, contact, business, need, language. Never deleted by the code.

How long requests are kept, the notice under the chat (`chat.note`) and the new line in the
privacy page are for the lawyer; the privacy page still describes the old form.

## Cloudflare setup (each step needs the owner's yes)

1. D1 database, then `wrangler d1 execute <name> --remote --file server/chat/schema.sql`.
2. Pages project → Settings → Bindings: D1 binding named `DB`.
3. Turnstile widget for the site's domains. Site key → build variable
   `NEXT_PUBLIC_TURNSTILE_SITE_KEY`; secret → `TURNSTILE_SECRET_KEY` (encrypted).
4. Anthropic key in its own workspace with a monthly spend limit → `ANTHROPIC_API_KEY` (encrypted).
5. Telegram: `TELEGRAM_BOT_TOKEN` (encrypted) and `TELEGRAM_CHAT_ID`. Optional: without them
   requests are saved and nobody is notified.

Without 1–4 the three routes answer `503 unavailable` and the page shows the email address.

## Check after it goes live

One real conversation in each of two languages, through to the summary and "confirm"; a row in
`leads` with `notified = 1`; the Telegram message arrived; asking for a price gets no price.
