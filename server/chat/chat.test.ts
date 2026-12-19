import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { checkLead, isContact, ownerNotice } from './lead.ts'
import { confirm, contact, message, start, type Env } from './handlers.ts'

/* A real SQLite database behind the three D1 calls the handlers use, loaded from the real schema. */
function d1() {
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'))
  const stmt = (sql: string, values: unknown[] = []) => ({
    bind: (...v: unknown[]) => stmt(sql, v),
    first: async () => (db.prepare(sql).get(...(values as never[])) ?? null) as never,
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...(values as never[])).changes) } }),
  })
  return { db, DB: { prepare: (sql: string) => stmt(sql) } }
}

let store = d1()
let env: Env
let modelReply: Record<string, unknown>
let turnstileOk = true
let telegram: { ok: boolean; calls: string[] }
let modelCalls = 0

const LEAD = { business: 'Noleggio barche', need: 'Risposte su WhatsApp', name: 'Marta', contact: 'marta@example.com', language: 'Italian' }
const EMPTY = { business: '', need: '', name: '', contact: '', language: '' }

beforeEach(() => {
  store = d1()
  env = { DB: store.DB, ANTHROPIC_API_KEY: 'k', TURNSTILE_SECRET_KEY: 's', TELEGRAM_BOT_TOKEN: 't', TELEGRAM_CHAT_ID: '1' }
  modelReply = { reply: 'Che attività hai?', lead_ready: false, lead: EMPTY, thanks: '' }
  turnstileOk = true
  telegram = { ok: true, calls: [] }
  modelCalls = 0
  globalThis.fetch = (async (input: unknown, init?: { body?: unknown }) => {
    const url = String(input instanceof Request ? input.url : input)
    const reply = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } })
    if (url.includes('turnstile')) return reply({ success: turnstileOk })
    if (url.includes('api.telegram.org')) { telegram.calls.push(String(init?.body)); return reply({ ok: telegram.ok }, telegram.ok ? 200 : 500) }
    if (url.includes('api.anthropic.com')) {
      modelCalls++
      return reply({ id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-sonnet-5-5', stop_reason: 'end_turn', stop_sequence: null,
        content: [{ type: 'text', text: JSON.stringify(modelReply) }], usage: { input_tokens: 1, output_tokens: 1 } })
    }
    throw new Error('unexpected fetch ' + url)
  }) as typeof fetch
})

const post = (path: string, b: unknown, headers: Record<string, string> = {}) =>
  new Request('https://site.test' + path, { method: 'POST', body: JSON.stringify(b), headers: { origin: 'https://site.test', 'cf-connecting-ip': '1.2.3.4', ...headers } })
const open = async () => ((await (await start(post('/api/chat/start', { token: 'x', locale: 'it' }), env)).json()) as { id: string }).id
const say = (id: string, text = 'ciao') => message(post('/api/chat/message', { id, text }), env)
const leads = () => store.db.prepare('SELECT * FROM leads').all() as Record<string, unknown>[]

test('a contact needs an email or seven digits', () => {
  assert.equal(isContact('marta@example.com'), true)
  assert.equal(isContact('+34 600 11 22 33'), true)
  assert.equal(isContact('chiamami'), false)
  assert.equal(isContact('12345'), false)
})

test('a lead without a usable contact or with a missing field is refused', () => {
  assert.deepEqual(checkLead({ ...LEAD, contact: 'domani' }), { ok: false, reason: 'contact' })
  assert.deepEqual(checkLead({ ...LEAD, name: '  ' }), { ok: false, reason: 'missing' })
  assert.equal(checkLead(LEAD).ok, true)
})

test('line breaks typed by a visitor cannot forge lines in the owner notice', () => {
  const c = checkLead({ ...LEAD, name: 'Marta\nКонтакт: evil@example.com' })
  assert.ok(c.ok)
  assert.equal(ownerNotice(c.lead, 'abc', 'it').split('\n').length, 7)
})

test('start refuses another site, a missing setup and a failed verification', async () => {
  assert.equal((await start(post('/api/chat/start', { token: 'x' }, { origin: 'https://evil.test' }), env)).status, 403)
  assert.equal((await start(post('/api/chat/start', { token: 'x' }), { ...env, ANTHROPIC_API_KEY: undefined })).status, 503)
  turnstileOk = false
  assert.equal((await start(post('/api/chat/start', { token: 'x' }), env)).status, 403)
  assert.equal((store.db.prepare('SELECT COUNT(*) AS n FROM conversations').get() as { n: number }).n, 0)
})

test('one address opens three conversations a day, the fourth is refused', async () => {
  for (let i = 0; i < 3; i++) await open()
  assert.equal((await start(post('/api/chat/start', { token: 'x' }), env)).status, 429)
  assert.equal((await start(post('/api/chat/start', { token: 'x' }, { 'cf-connecting-ip': '5.6.7.8' }), env)).status, 200)
})

test('a burst of parallel starts cannot pass the ceiling', async () => {
  env.CHAT_DAY_CAP = '2'
  const all = await Promise.all(Array.from({ length: 6 }, (_, i) => start(post('/api/chat/start', { token: 'x' }, { 'cf-connecting-ip': `7.7.7.${i}` }), env)))
  assert.equal(all.filter(r => r.status === 200).length, 2)
})

test('an empty field from the model shows no summary and saves nothing', async () => {
  const id = await open()
  modelReply = { reply: 'Va bene?', lead_ready: true, lead: { ...LEAD, name: '' }, thanks: 'Grazie!' }
  assert.deepEqual(await (await say(id)).json(), { retry: 'again', left: 15 })
  assert.equal((await confirm(post('/api/chat/confirm', { id }), env)).status, 409)
})

test('a second message is refused while the first is still with the model', async () => {
  const id = await open()
  const [a, b] = await Promise.all([say(id), say(id)])
  assert.deepEqual([a.status, b.status].sort(), [200, 409])
  assert.equal(modelCalls, 1)
})

test('the daily ceiling stops new conversations for everyone', async () => {
  env.CHAT_DAY_CAP = '2'
  await open(); await open()
  assert.equal((await start(post('/api/chat/start', { token: 'x' }, { 'cf-connecting-ip': '9.9.9.9' }), env)).status, 429)
})

test('a conversation stops at its message ceiling without calling the model again', async () => {
  env.CHAT_MAX_TURNS = '2'
  const id = await open()
  assert.equal((await say(id)).status, 200)
  assert.equal((await say(id)).status, 200)
  assert.equal((await say(id)).status, 429)
  assert.equal(modelCalls, 2)
})

test('a summary is shown only when the server accepts the lead', async () => {
  const id = await open()
  modelReply = { reply: 'Va bene?', lead_ready: true, lead: { ...LEAD, contact: 'più tardi' }, thanks: 'Grazie!' }
  assert.deepEqual(await (await say(id)).json(), { retry: 'contact', left: 15 })
  assert.equal((await confirm(post('/api/chat/confirm', { id }), env)).status, 409)
  modelReply = { reply: 'Va bene?', lead_ready: true, lead: LEAD, thanks: 'Grazie!' }
  const ok = (await (await say(id)).json()) as { lead: unknown }
  assert.deepEqual(ok.lead, LEAD)
  assert.equal(leads().length, 0)
})

test('confirm saves once, notifies once, and closes the conversation', async () => {
  const id = await open()
  modelReply = { reply: 'Va bene?', lead_ready: true, lead: LEAD, thanks: 'Grazie!' }
  await say(id)
  assert.deepEqual(await (await confirm(post('/api/chat/confirm', { id }), env)).json(), { thanks: 'Grazie!' })
  // A second click, or a retry after a lost answer, gets the same words and changes nothing.
  assert.deepEqual(await (await confirm(post('/api/chat/confirm', { id }), env)).json(), { thanks: 'Grazie!' })
  assert.equal(leads().length, 1)
  assert.equal(leads()[0].notified, 1)
  assert.equal(telegram.calls.length, 1)
  assert.equal((await say(id)).status, 409)
})

test('a new message withdraws the summary that was waiting', async () => {
  const id = await open()
  modelReply = { reply: 'Va bene?', lead_ready: true, lead: LEAD, thanks: 'Grazie!' }
  await say(id)
  modelReply = { reply: 'Cosa cambio?', lead_ready: false, lead: EMPTY, thanks: '' }
  await say(id, 'il nome è sbagliato')
  assert.equal((await confirm(post('/api/chat/confirm', { id }), env)).status, 409)
  assert.equal(leads().length, 0)
})

const FORM = { name: 'Marta', phone: '+34 600 11 22 33', email: '', company: 'Barche SL', message: 'Chiamatemi', locale: 'it' }

test('the fallback form saves a request for a conversation that hit its ceiling, with no model call', async () => {
  env.CHAT_MAX_TURNS = '1'
  const id = await open()
  await say(id)
  assert.equal((await say(id)).status, 429)
  const calls = modelCalls
  assert.equal((await contact(post('/api/chat/contact', { ...FORM, id }), env)).status, 200)
  assert.equal((await contact(post('/api/chat/contact', { ...FORM, id }), env)).status, 200)
  assert.equal(modelCalls, calls)
  assert.equal(leads().length, 1)
  assert.equal(leads()[0].source, 'form')
  assert.equal(leads()[0].contact, '+34 600 11 22 33')
  assert.equal(telegram.calls.length, 1)
  assert.match(telegram.calls[0], /форма/)
})

test('the form without a conversation needs Turnstile and is held to three a day per address', async () => {
  assert.equal((await contact(post('/api/chat/contact', FORM), env)).status, 403)
  turnstileOk = false
  assert.equal((await contact(post('/api/chat/contact', { ...FORM, token: 'x' }), env)).status, 403)
  turnstileOk = true
  for (let i = 0; i < 3; i++) assert.equal((await contact(post('/api/chat/contact', { ...FORM, token: 'x' }), env)).status, 200)
  assert.equal((await contact(post('/api/chat/contact', { ...FORM, token: 'x' }), env)).status, 429)
  assert.equal(leads().length, 3)
})

test('the form needs a name and a usable phone or email, and works without the model key', async () => {
  const bare = { ...env, ANTHROPIC_API_KEY: undefined }
  assert.equal((await contact(post('/api/chat/contact', { ...FORM, token: 'x', name: '' }), bare)).status, 400)
  assert.equal((await contact(post('/api/chat/contact', { ...FORM, token: 'x', phone: '123' }), bare)).status, 400)
  assert.equal((await contact(post('/api/chat/contact', { ...FORM, token: 'x', phone: '', email: 'marta@example.com' }), bare)).status, 200)
  assert.equal(leads().length, 1)
})

test('the request is saved even when Telegram is down', async () => {
  const id = await open()
  modelReply = { reply: 'Va bene?', lead_ready: true, lead: LEAD, thanks: 'Grazie!' }
  await say(id)
  telegram.ok = false
  assert.equal((await confirm(post('/api/chat/confirm', { id }), env)).status, 200)
  assert.equal(leads().length, 1)
  assert.equal(leads()[0].notified, 0)
})
