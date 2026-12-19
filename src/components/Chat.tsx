'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Link } from '@/i18n/routing'

/**
 * The chat that replaced the contact form. The assistant runs on the server
 * (functions/api/chat); this component only shows the conversation. Nothing is
 * promised to the visitor here: "we will contact you" is printed only after
 * the server has answered that the request is saved.
 */
const EMAIL = 'info@digitalenergy.solutions'
const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? ''
const FIELDS = ['business', 'need', 'name', 'contact'] as const

type Lead = Record<(typeof FIELDS)[number], string>
type Line =
  | { id: number; kind: 'agent' | 'me' | 'error'; text: string }
  | { id: number; kind: 'lead'; lead: Lead; state: 'open' | 'saving' | 'saved' | 'stale' }
  | { id: number; kind: 'form' }
type ApiError = 'unavailable' | 'busy' | 'limit' | 'verification' | 'generic'

declare global {
  interface Window {
    turnstile?: { render(el: HTMLElement, o: Record<string, unknown>): string; remove(id: string): void }
  }
}

let turnstileScript: Promise<void> | null = null
function loadTurnstile(): Promise<void> {
  turnstileScript ??= new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    s.async = true
    s.onload = () => resolve()
    s.onerror = () => { turnstileScript = null; reject(new Error('turnstile')) }
    document.head.appendChild(s)
  })
  return turnstileScript
}

async function post(path: string, body: unknown): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  const res = await fetch(`/api/chat/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  let data: Record<string, unknown> = {}
  try { data = await res.json() } catch { /* a non-JSON answer is handled as a generic error */ }
  return { ok: res.ok, data }
}

const errorKind = (code: unknown): ApiError =>
  code === 'unavailable' || code === 'busy' || code === 'limit' || code === 'verification' ? code : code === 'closed' ? 'limit' : 'generic'

export default function Chat() {
  const t = useTranslations('chat')
  const locale = useLocale()
  const [lines, setLines] = useState<Line[]>([])
  const [typing, setTyping] = useState(false)
  const [busy, setBusy] = useState(false)
  const [closed, setClosed] = useState<false | 'done' | 'off'>(false)
  const [started, setStarted] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [text, setText] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const log = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const widget = useRef<HTMLDivElement>(null)
  const conversation = useRef<string | null>(null)
  const seq = useRef(0)

  const add = useCallback((line: Line extends infer L ? (L extends Line ? Omit<L, 'id'> : never) : never) => {
    setLines(l => [...l, { ...line, id: ++seq.current } as Line])
  }, [])

  useEffect(() => { const el = log.current; if (el) el.scrollTop = el.scrollHeight }, [lines, typing, verifying])

  // The greeting is fixed text, so the visitor is told it is an AI before anything is sent anywhere.
  useEffect(() => {
    const el = root.current
    if (!el) return
    let timers: ReturnType<typeof setTimeout>[] = []
    const greet = () => {
      const quick = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      setTyping(true)
      timers.push(setTimeout(() => { add({ kind: 'agent', text: t('hello') }) }, quick ? 0 : 900))
      timers.push(setTimeout(() => { add({ kind: 'agent', text: t('first') }); setTyping(false) }, quick ? 0 : 1900))
    }
    const io = new IntersectionObserver(es => { if (es[0].isIntersecting) { io.disconnect(); greet() } }, { threshold: 0.3 })
    io.observe(el)
    return () => { io.disconnect(); timers.forEach(clearTimeout); timers = [] }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // A link to #parla from anywhere on the site lands with the cursor in the field.
  useEffect(() => {
    const onHash = () => {
      if (window.location.hash === '#parla' && window.matchMedia('(hover: hover)').matches) {
        setTimeout(() => input.current?.focus({ preventScroll: true }), 700)
      }
    }
    onHash()
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const fail = useCallback((kind: ApiError) => {
    add({ kind: 'error', text: t(`errors.${kind}`, { email: EMAIL }) })
    if (kind !== 'generic') setClosed('off')
    // When a ceiling stops the assistant, the visitor can still leave their details in a short form.
    if (kind === 'limit' || kind === 'busy') add({ kind: 'form' })
  }, [add, t])

  /** One Turnstile check; resolves with a single-use token or throws. */
  const verify = useCallback(async (): Promise<string> => {
    setVerifying(true)
    try {
      await loadTurnstile()
      return await new Promise<string>((resolve, reject) => {
        if (!window.turnstile || !widget.current) return reject(new Error('turnstile'))
        // Every way the check can end settles the promise, so the chat can never hang on "checking".
        const stop = (fn: () => void) => { clearTimeout(timer); window.turnstile?.remove(id); fn() }
        const no = () => stop(() => reject(new Error('turnstile')))
        const timer = setTimeout(no, 120_000)
        const id = window.turnstile.render(widget.current, {
          sitekey: SITE_KEY,
          appearance: 'interaction-only',
          callback: (tk: string) => stop(() => resolve(tk)),
          'error-callback': no,
          'timeout-callback': no,
          'expired-callback': no,
        })
      })
    } finally {
      setVerifying(false)
    }
  }, [])

  /** Turnstile runs right before the first message leaves the page. */
  const open = useCallback(async (): Promise<string | null> => {
    if (conversation.current) return conversation.current
    if (!SITE_KEY) { fail('unavailable'); return null }
    let token: string
    try { token = await verify() } catch { fail('verification'); return null }
    try {
      const { ok, data } = await post('start', { token, locale })
      if (!ok || typeof data.id !== 'string') { fail(errorKind(data.error)); return null }
      conversation.current = data.id
      return data.id
    } catch {
      fail('generic')
      return null
    }
  }, [fail, locale, verify])

  /** The fallback form: saved by the server without the assistant. Returns an error key or null. */
  const sendForm = useCallback(async (fields: Record<string, string>): Promise<'hint' | 'generic' | null> => {
    try {
      const id = conversation.current
      const token = id ? undefined : await verify()
      const { ok, data } = await post('contact', { ...fields, id, token, locale })
      if (ok) { setClosed('done'); return null }
      return data.error === 'contact' || data.error === 'bad_request' ? 'hint' : 'generic'
    } catch {
      return 'generic'
    }
  }, [locale, verify])

  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    const value = text.trim()
    if (!value || busy || typing || closed) return
    setText(''); setStarted(true); setBusy(true)
    // A summary that was waiting is withdrawn by the server as soon as a new message arrives.
    setLines(l => l.map(x => (x.kind === 'lead' && x.state === 'open' ? { ...x, state: 'stale' } : x)))
    add({ kind: 'me', text: value })
    try {
      const id = await open()
      if (!id) return
      setTyping(true)
      const { ok, data } = await post('message', { id, text: value })
      if (!ok) { fail(errorKind(data.error)); return }
      if (data.retry === 'contact') add({ kind: 'agent', text: t('contactRetry') })
      else if (data.retry) fail('generic')
      else if (typeof data.reply === 'string') add({ kind: 'agent', text: data.reply })
      if (data.lead) add({ kind: 'lead', lead: data.lead as Lead, state: 'open' })
    } catch {
      fail('generic')
    } finally {
      setTyping(false); setBusy(false)
    }
  }

  const confirm = async (lineId: number) => {
    const mark = (state: 'open' | 'saving' | 'saved') => setLines(l => l.map(x => (x.id === lineId && x.kind === 'lead' ? { ...x, state } : x)))
    if (busy || !conversation.current) return
    setBusy(true); mark('saving')
    try {
      const { ok, data } = await post('confirm', { id: conversation.current })
      if (!ok || typeof data.thanks !== 'string') { mark('open'); fail(errorKind(data.error)); return }
      mark('saved')
      add({ kind: 'agent', text: data.thanks })
      setClosed('done')
    } catch {
      mark('open'); fail('generic')
    } finally {
      setBusy(false)
    }
  }

  const correct = () => { add({ kind: 'agent', text: t('correctHint') }); input.current?.focus({ preventScroll: true }) }

  return (
    <div className="cw" ref={root} role="group" aria-label={t('aria')}>
      <div className="cw-head">
        <span className="cw-av" aria-hidden="true" />
        <div><b>{t('name')} <i>AI</i></b><span>{t('sub')}</span></div>
      </div>

      <div className="cw-log" ref={log} aria-live="polite">
        {lines.map(line => line.kind === 'lead' ? (
          <div key={line.id} className={`cw-sum${line.state === 'stale' ? ' stale' : ''}`}>
            <dl>
              {FIELDS.map(f => (
                <div key={f}><dt>{t(`fields.${f}`)}</dt><dd>{line.lead[f]}</dd></div>
              ))}
            </dl>
            {line.state !== 'stale' && (
              <div className="cw-act">
                {line.state === 'open' && (
                  <>
                    <button type="button" className="go" disabled={busy} onClick={() => confirm(line.id)}>{t('confirm')}</button>
                    <button type="button" disabled={busy} onClick={correct}>{t('correct')}</button>
                  </>
                )}
                {line.state === 'saving' && <span>{t('saving')}</span>}
                {line.state === 'saved' && <span className="ok">{t('saved')}</span>}
              </div>
            )}
          </div>
        ) : line.kind === 'form' ? (
          <FallbackForm key={line.id} send={sendForm} />
        ) : (
          <div key={line.id} className={`cw-m ${line.kind}`}>{line.text}</div>
        ))}
        {verifying && <div className="cw-sys">{t('verifying')}</div>}
        <div ref={widget} className="cw-turnstile" />
        {typing && <div className="cw-m cw-dots" aria-hidden="true"><i /><i /><i /></div>}
      </div>

      <div className="cw-foot">
        {!started && (
          <p className="cw-note">{t('note')} <Link href="/privacy">{t('privacy')}</Link></p>
        )}
        <form className="cw-form" onSubmit={send} autoComplete="off">
          <input
            ref={input}
            type="text"
            value={text}
            onChange={e => setText(e.target.value)}
            maxLength={1000}
            disabled={Boolean(closed)}
            placeholder={closed === 'done' ? t('done') : t('placeholder')}
            aria-label={t('inputLabel')}
            enterKeyHint="send"
          />
          <button type="submit" aria-label={t('send')} disabled={busy || typing || Boolean(closed) || !text.trim()}>↑</button>
        </form>
      </div>
    </div>
  )
}

const FORM_FIELDS = [['name', 'text', 'name'], ['phone', 'tel', 'tel'], ['email', 'email', 'email'], ['company', 'text', 'organization']] as const

function FallbackForm({ send }: { send: (fields: Record<string, string>) => Promise<'hint' | 'generic' | null> }) {
  const t = useTranslations('chat')
  const [fields, setFields] = useState<Record<string, string>>({ name: '', phone: '', email: '', company: '', message: '' })
  const [state, setState] = useState<'open' | 'sending' | 'sent'>('open')
  const [error, setError] = useState<'hint' | 'generic' | null>(null)
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setFields(f => ({ ...f, [k]: e.target.value }))

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (state !== 'open') return
    if (!fields.name.trim() || (!fields.phone.trim() && !fields.email.trim())) { setError('hint'); return }
    setState('sending'); setError(null)
    const failed = await send(fields)
    setError(failed); setState(failed ? 'open' : 'sent')
  }

  if (state === 'sent') return <div className="cw-sum"><div className="cw-act !mt-0"><span className="ok">{t('form.sent')}</span></div></div>
  return (
    <form className="cw-sum cw-fallback" onSubmit={submit} noValidate>
      <p>{t('form.intro')}</p>
      {FORM_FIELDS.map(([k, type, auto]) => (
        <input key={k} type={type} autoComplete={auto} value={fields[k]} onChange={set(k)} maxLength={120} placeholder={t(`form.${k}`)} aria-label={t(`form.${k}`)} />
      ))}
      <textarea value={fields.message} onChange={set('message')} maxLength={1000} rows={2} placeholder={t('form.message')} aria-label={t('form.message')} />
      {error && <p className="cw-err">{error === 'hint' ? t('form.hint') : t('errors.generic', { email: EMAIL })}</p>}
      <div className="cw-act">
        <button type="submit" className="go" disabled={state === 'sending'}>{state === 'sending' ? t('form.sending') : t('form.send')}</button>
      </div>
    </form>
  )
}

/** The section that carries the chat: on the home page and on /contatti. */
export function ChatSection({ heading = 'h2' }: { heading?: 'h1' | 'h2' }) {
  const t = useTranslations('chat')
  const H = heading
  return (
    <div className="wrap text-center">
      <p className="label label-brand mb-3">{t('label')}</p>
      <H className={heading === 'h1' ? 'h2' : undefined}>{t('title')}</H>
      <p className="body mx-auto mb-8 mt-4 max-w-[46ch]">{t('desc')}</p>
      <Chat />
    </div>
  )
}
