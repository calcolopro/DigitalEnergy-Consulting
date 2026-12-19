# Chat with the AI assistant

Status: **built, not live.** On the branch `feat/home-system-chat` and its preview address;
`main` and the public site still have the old contact form. What is set up in Cloudflare and
what is missing: see "Cloudflare setup" below.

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

The privacy, terms and cookie pages describe the chat since 19.12.2026 (who processes the
messages, the 30 days, the assistant's answers not being an offer). The wording was written
from the code and has not been reviewed by the lawyer. If what is stored or for how long changes
here, those pages change in the same commit.

## Cloudflare setup

The Pages project `digitalenergy-consulting` is in the ory-x.com Cloudflare account
(`b5c4324699ce68675380bd44c9898e23`), not in the digital.energy111 one.

Done on 19.12.2026, for both the production and the preview environment:

1. D1 database `de-site-chat` (WEUR, id `3c31a731-bc7e-4539-b76e-f236d46c7d48`) with
   `server/chat/schema.sql` applied, bound to the project as `DB`.
2. Turnstile widget `de-site-chat` for `digitalenergy.solutions` and
   `digitalenergy-consulting.pages.dev`. Site key in the build variable
   `NEXT_PUBLIC_TURNSTILE_SITE_KEY`; secret in `TURNSTILE_SECRET_KEY` (encrypted).
3. `TELEGRAM_BOT_TOKEN` (encrypted): the bot is @DeWeb1_bot.

Still missing:

4. `TELEGRAM_CHAT_ID`: the owner's chat with the bot. Until it is set, requests are saved
   and nobody is notified.
5. `ANTHROPIC_API_KEY` (encrypted), from its own workspace with a monthly spend limit.
   Until it is set the assistant answers `503 unavailable` and the page shows the email
   address; the fallback form (`/api/chat/contact`) does not need it.

Set a secret with:
`CLOUDFLARE_ACCOUNT_ID=b5c4324699ce68675380bd44c9898e23 npx wrangler pages secret put <NAME> --project-name digitalenergy-consulting`
(once more with `--env preview`). A change takes effect on the next deployment.

## Check after it goes live

One real conversation in each of two languages, through to the summary and "confirm"; a row in
`leads` with `notified = 1`; the Telegram message arrived; asking for a price gets no price.
