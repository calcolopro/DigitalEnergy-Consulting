import Anthropic from '@anthropic-ai/sdk'
import { jsonSchemaOutputFormat } from '@anthropic-ai/sdk/helpers/json-schema'
import { checkForm, checkLead, cleanMessage, ownerNotice, type Lead } from './lead.ts'
import { MODEL, OUTPUT_SCHEMA, SYSTEM } from './prompt.ts'

/* Minimal shapes of the Cloudflare bindings we use, so the site needs no extra type package. */
type D1Result = { meta: { changes: number } }
type D1Statement = { bind(...values: unknown[]): D1Statement; first<T>(): Promise<T | null>; run(): Promise<D1Result> }
type D1 = { prepare(sql: string): D1Statement }

export type Env = {
  DB?: D1
  ANTHROPIC_API_KEY?: string
  TURNSTILE_SECRET_KEY?: string
  TELEGRAM_BOT_TOKEN?: string
  TELEGRAM_CHAT_ID?: string
  CHAT_MAX_TURNS?: string
  CHAT_DAY_CAP?: string
  CHAT_MONTH_CAP?: string
  CHAT_IP_DAY_CAP?: string
}

/** Ceilings on spend. Each can be changed with a variable in Cloudflare, without a deploy. */
export function limits(env: Env) {
  const n = (v: string | undefined, d: number) => { const x = Number(v); return Number.isInteger(x) && x > 0 ? x : d }
  return {
    turns: n(env.CHAT_MAX_TURNS, 16),      // visitor messages in one conversation
    day: n(env.CHAT_DAY_CAP, 40),          // conversations per day, all visitors
    month: n(env.CHAT_MONTH_CAP, 400),     // conversations per calendar month
    ipDay: n(env.CHAT_IP_DAY_CAP, 3),      // conversations per visitor address per day
  }
}

const LOCALES = ['it', 'en', 'es', 'bg']
const KEEP_DAYS = 30            // conversation text is erased after this; saved requests are not
const ROW_DAYS = 62             // the emptied row stays this long, so the monthly count stays true
const MAX_AGE = 2 * 60 * 60     // a conversation accepts messages for two hours
const BUSY = 60                 // longer than the one model call it covers (40 s, no retry)

type Turn = { role: 'user' | 'assistant'; content: string }
type Row = { id: string; created_at: number; locale: string; turns: number; messages: string; pending: string | null; confirmed: number }
type Out = { reply: string; lead_ready: boolean; lead: Lead; thanks: string }

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })
const fail = (error: string, status: number) => json({ error }, status)
const now = () => Math.floor(Date.now() / 1000)
const today = () => new Date().toISOString().slice(0, 10)

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('')
}

/** Browsers send Origin on every POST; a page on another site cannot spend our budget. */
function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin')
  if (!origin) return false
  try { return new URL(origin).host === new URL(request.url).host } catch { return false }
}

async function body(request: Request): Promise<Record<string, unknown> | null> {
  if (Number(request.headers.get('content-length') ?? 0) > 8000) return null
  try {
    const v: unknown = await request.json()
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : null
  } catch { return null }
}

function ready(env: Env): env is Env & { DB: D1; ANTHROPIC_API_KEY: string; TURNSTILE_SECRET_KEY: string } {
  return Boolean(env.DB && env.ANTHROPIC_API_KEY && env.TURNSTILE_SECRET_KEY)
}

async function turnstile(secret: string, token: string, ip: string): Promise<boolean> {
  const form = new URLSearchParams({ secret, response: token })
  if (ip) form.set('remoteip', ip)
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form, signal: AbortSignal.timeout(8000) })
    const data = (await res.json()) as { success?: boolean }
    return data.success === true
  } catch { return false }
}

/** POST /api/chat/start {token, locale} → {id}. Turnstile and every ceiling are checked before a conversation exists. */
export async function start(request: Request, env: Env): Promise<Response> {
  if (!sameOrigin(request)) return fail('forbidden', 403)
  if (!ready(env)) return fail('unavailable', 503)
  const b = await body(request)
  const token = typeof b?.token === 'string' ? b.token : ''
  if (!token || token.length > 4000) return fail('bad_request', 400)
  const locale = LOCALES.includes(b?.locale as string) ? (b!.locale as string) : 'en'

  const ip = request.headers.get('cf-connecting-ip') ?? ''
  if (!(await turnstile(env.TURNSTILE_SECRET_KEY, token, ip))) return fail('verification', 403)

  const lim = limits(env), day = today(), t = now()
  // An IPv6 visitor owns a whole /64, so the ceiling is on the network, not on one address.
  const who = ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip
  const ipHash = await sha256(`${day}:${who}:${env.TURNSTILE_SECRET_KEY}`)

  // Old conversation text goes; rows in `leads` are never touched here.
  await env.DB.prepare("UPDATE conversations SET messages = '[]', pending = NULL WHERE created_at < ? AND messages != '[]'").bind(t - KEEP_DAYS * 86400).run()
  await env.DB.prepare('DELETE FROM conversations WHERE created_at < ?').bind(t - ROW_DAYS * 86400).run()

  // The three ceilings and the insert are one statement: a burst of parallel requests cannot all slip under a count.
  const id = Array.from(crypto.getRandomValues(new Uint8Array(24)), x => x.toString(16).padStart(2, '0')).join('')
  const made = await env.DB.prepare(
    `INSERT INTO conversations (id, created_at, day, ip_hash, locale)
     SELECT ?, ?, ?, ?, ?
     WHERE (SELECT COUNT(*) FROM conversations WHERE ip_hash = ? AND day = ?) < ?
       AND (SELECT COUNT(*) FROM conversations WHERE day = ?) < ?
       AND (SELECT COUNT(*) FROM conversations WHERE day LIKE ?) < ?`,
  ).bind(id, t, day, ipHash, locale, ipHash, day, lim.ipDay, day, lim.day, `${day.slice(0, 7)}-%`, lim.month).run()
  if (made.meta.changes !== 1) return fail('busy', 429)
  return json({ id })
}

async function load(env: { DB: D1 }, id: unknown): Promise<Row | null> {
  if (typeof id !== 'string' || !/^[0-9a-f]{48}$/.test(id)) return null
  return env.DB.prepare('SELECT id, created_at, locale, turns, messages, pending, confirmed FROM conversations WHERE id = ?').bind(id).first<Row>()
}

async function ask(apiKey: string, history: Turn[]): Promise<Out | null> {
  const client = new Anthropic({ apiKey, maxRetries: 0, timeout: 40_000 })
  const res = await client.messages.parse({
    model: MODEL,
    max_tokens: 1200,
    system: SYSTEM,
    messages: history,
    output_config: { effort: 'low', format: jsonSchemaOutputFormat(OUTPUT_SCHEMA) },
  })
  if (res.stop_reason !== 'end_turn' || !res.parsed_output) return null
  return res.parsed_output as Out
}

/** POST /api/chat/message {id, text} → {reply, lead?, left}. */
export async function message(request: Request, env: Env): Promise<Response> {
  if (!sameOrigin(request)) return fail('forbidden', 403)
  if (!ready(env)) return fail('unavailable', 503)
  const b = await body(request)
  const text = cleanMessage(b?.text)
  if (!text) return fail('bad_request', 400)
  const row = await load(env, b?.id)
  if (!row) return fail('not_found', 404)
  const lim = limits(env), t = now()
  if (row.confirmed || t - row.created_at > MAX_AGE) return fail('closed', 409)
  if (row.turns >= lim.turns) return fail('limit', 429)

  // The turn is counted and the conversation locked in one statement: two tabs cannot both get through.
  const claim = await env.DB.prepare('UPDATE conversations SET turns = turns + 1, busy_until = ?, pending = NULL WHERE id = ? AND busy_until < ? AND turns < ? AND confirmed = 0')
    .bind(t + BUSY, row.id, t, lim.turns).run()
  if (claim.meta.changes !== 1) return fail('wait', 409)

  const history: Turn[] = [...(JSON.parse(row.messages) as Turn[]), { role: 'user', content: text }]
  let out: Out | null = null
  try {
    out = await ask(env.ANTHROPIC_API_KEY, history)
  } catch (e) {
    console.error('chat: model call failed', e instanceof Anthropic.APIError ? e.status : String(e))
  }
  if (!out || !out.reply.trim()) {
    await env.DB.prepare('UPDATE conversations SET busy_until = 0 WHERE id = ?').bind(row.id).run()
    return fail('error', 502)
  }

  let pending: { lead: Lead; thanks: string } | null = null
  let retry: 'contact' | 'again' | null = null
  if (out.lead_ready) {
    const c = checkLead(out.lead)
    if (c.ok && out.thanks.trim()) pending = { lead: c.lead, thanks: out.thanks.trim().slice(0, 600) }
    else {
      // The model believed it had everything; the server disagrees, so no summary is shown.
      retry = !c.ok && c.reason === 'contact' ? 'contact' : 'again'
      const told = retry === 'contact' ? 'asked the visitor to write a valid phone number or email again' : 'could not show the summary because a field was empty; ask for what is missing'
      out = { ...out, lead_ready: false, reply: `(The page ${told}.)` }
    }
  }
  history.push({ role: 'assistant', content: JSON.stringify(out) })
  await env.DB.prepare('UPDATE conversations SET messages = ?, pending = ?, busy_until = 0 WHERE id = ?')
    .bind(JSON.stringify(history), pending ? JSON.stringify(pending) : null, row.id).run()

  const left = lim.turns - row.turns - 1
  if (retry) return json({ retry, left })
  return json({ reply: out.reply.trim().slice(0, 1200), lead: pending?.lead, left })
}

/** POST /api/chat/confirm {id} → {thanks}. The request is written before the visitor is told anything. */
export async function confirm(request: Request, env: Env): Promise<Response> {
  if (!sameOrigin(request)) return fail('forbidden', 403)
  if (!ready(env)) return fail('unavailable', 503)
  const b = await body(request)
  const row = await load(env, b?.id)
  if (!row) return fail('not_found', 404)
  if (!row.pending) return fail(row.confirmed ? 'closed' : 'nothing_pending', 409)
  const { lead, thanks } = JSON.parse(row.pending) as { lead: Lead; thanks: string }
  // The answer to the first confirm may have been lost on the way; the request is saved, so say so again.
  if (row.confirmed) return json({ thanks })
  const again = checkLead(lead)
  if (!again.ok) return fail('nothing_pending', 409)

  const t = now()
  const saved = await env.DB.prepare('INSERT OR IGNORE INTO leads (conversation_id, created_at, locale, language, name, contact, business, need) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(row.id, t, row.locale, lead.language, lead.name, lead.contact, lead.business, lead.need).run()
  await env.DB.prepare('UPDATE conversations SET confirmed = 1 WHERE id = ?').bind(row.id).run()
  if (saved.meta.changes !== 1) return json({ thanks }) // a repeated click: already saved, already notified

  await notify(env, row.id, ownerNotice(lead, row.id.slice(0, 8), row.locale))
  return json({ thanks })
}

/** Telegram is only a notice. If it fails the request is still in the database, marked as not notified. */
async function notify(env: Env & { DB: D1 }, key: string, text: string): Promise<void> {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return
  try {
    const res = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(8000),
    })
    if (res.ok) await env.DB.prepare('UPDATE leads SET notified = 1 WHERE conversation_id = ?').bind(key).run()
    else console.error('chat: telegram refused the notice', res.status)
  } catch (e) {
    console.error('chat: telegram notice failed', String(e))
  }
}

/**
 * POST /api/chat/contact {id? | token, name, phone, email, company, message, locale} → {ok}.
 * The form the page shows when the assistant cannot go on. No model call. A visitor who was
 * already in a conversation sends its id (one request per conversation); anyone else passes
 * Turnstile again and is held to the per-address and daily ceilings.
 */
export async function contact(request: Request, env: Env): Promise<Response> {
  if (!sameOrigin(request)) return fail('forbidden', 403)
  if (!env.DB || !env.TURNSTILE_SECRET_KEY) return fail('unavailable', 503)
  const db = env as Env & { DB: D1; TURNSTILE_SECRET_KEY: string }
  const b = await body(request)
  const locale = LOCALES.includes(b?.locale as string) ? (b!.locale as string) : 'en'
  const form = checkForm(b, locale)
  if (!form.ok) return fail(form.reason === 'contact' ? 'contact' : 'bad_request', 400)
  const { lead } = form
  const lim = limits(env), day = today(), t = now()
  const insert = 'INSERT OR IGNORE INTO leads (conversation_id, created_at, locale, language, name, contact, business, need, source, ip_hash, day)'

  const row = b?.id ? await load(db, b.id) : null
  let key: string
  if (row) {
    key = row.id
    const saved = await db.DB.prepare(`${insert} VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'form', '', ?)`)
      .bind(key, t, row.locale, lead.language, lead.name, lead.contact, lead.business, lead.need, day).run()
    await db.DB.prepare('UPDATE conversations SET confirmed = 1 WHERE id = ?').bind(key).run()
    if (saved.meta.changes !== 1) return json({ ok: true }) // this conversation already left a request
  } else {
    const token = typeof b?.token === 'string' ? b.token : ''
    const ip = request.headers.get('cf-connecting-ip') ?? ''
    if (!token || token.length > 4000 || !(await turnstile(db.TURNSTILE_SECRET_KEY, token, ip))) return fail('verification', 403)
    const who = ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip
    const ipHash = await sha256(`${day}:${who}:${db.TURNSTILE_SECRET_KEY}`)
    key = 'form-' + Array.from(crypto.getRandomValues(new Uint8Array(12)), x => x.toString(16).padStart(2, '0')).join('')
    const saved = await db.DB.prepare(
      `${insert} SELECT ?, ?, ?, ?, ?, ?, ?, ?, 'form', ?, ?
       WHERE (SELECT COUNT(*) FROM leads WHERE source = 'form' AND ip_hash = ? AND day = ?) < ?
         AND (SELECT COUNT(*) FROM leads WHERE source = 'form' AND day = ?) < ?`,
    ).bind(key, t, locale, lead.language, lead.name, lead.contact, lead.business, lead.need, ipHash, day, ipHash, day, lim.ipDay, day, lim.day).run()
    if (saved.meta.changes !== 1) return fail('busy', 429)
  }
  await notify(db, key, ownerNotice(lead, key.slice(0, 13), row?.locale ?? locale, 'form'))
  return json({ ok: true })
}
