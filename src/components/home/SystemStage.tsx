'use client'

import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'

/**
 * The live diagram on the home page: a customer's phone, the team's laptop and
 * the owner's phone, wired to a band of AI agents. One request after another
 * travels through it. The customers write in their own languages on purpose;
 * everything the business sees is in the page's language.
 */
type Key = 'boat' | 'transfer' | 'car' | 'villa'
type Scenario = { key: Key; lang: 'it' | 'en' | 'es' | 'de'; q: string; a: string; ct: string; cs: string; ok: string; done: string }

const SCENARIOS: Scenario[] = [
  { key: 'boat', lang: 'it', q: 'Sabato siamo in 6, una barca per Formentera?', a: 'Sabato è libera questa, con skipper:', ct: 'Day boat, 12 m', cs: 'sabato 10:00 · 6 persone', ok: 'La prendiamo!', done: 'Prenotato ✓ Ti aspettiamo a Marina Botafoch.' },
  { key: 'transfer', lang: 'en', q: 'We land at 14:30, 5 people, going to San José', a: 'A van will be waiting at arrivals. Fixed price:', ct: 'Airport → San José', cs: '14:30 · van, 5 people', ok: 'Book it', done: 'Booked ✓ The driver will hold a sign with your name.' },
  { key: 'car', lang: 'es', q: 'Necesito un coche desde mañana, 4 días', a: 'Tengo este libre, te lo llevamos a la villa:', ct: 'SUV automático', cs: '4 días · entrega en tu villa', ok: 'Perfecto, ese', done: 'Reservado ✓ Mañana a las 10:00 en tu puerta.' },
  { key: 'villa', lang: 'de', q: 'Villa für 8 Personen, 12. bis 19. Juli?', a: 'Diese ist in der Woche frei:', ct: 'Villa mit Pool', cs: '12.–19. Juli · 8 Gäste', ok: 'Die nehmen wir', done: 'Reserviert ✓ Die Details kommen per E-Mail.' },
]
const AGENTS = ['talk', 'lang', 'price', 'pay', 'disp', 'note', 'acc'] as const
type Agent = (typeof AGENTS)[number]
type Wire = 'a' | 'l' | 'b'
type Msg = { id: number; out?: boolean; text?: string; card?: Scenario }
type Item = { id: number; key: string; tag: Key; fresh: boolean }

let uid = 0
const first = SCENARIOS[0]
const START = {
  chat: [
    { id: ++uid, out: true, text: first.q }, { id: ++uid, text: first.a }, { id: ++uid, card: first },
    { id: ++uid, out: true, text: first.ok }, { id: ++uid, text: first.done },
  ] as Msg[],
  rows: [
    { id: ++uid, key: 'boat', tag: 'boat', fresh: false }, { id: ++uid, key: 'transfer0', tag: 'transfer', fresh: false },
    { id: ++uid, key: 'villa0', tag: 'villa', fresh: false }, { id: ++uid, key: 'car0', tag: 'car', fresh: false },
  ] as Item[],
  notes: [
    { id: ++uid, key: 'boat', tag: 'boat', fresh: false }, { id: ++uid, key: 'transfer0', tag: 'transfer', fresh: false },
    { id: ++uid, key: 'villa0', tag: 'villa', fresh: false },
  ] as Item[],
}

export default function SystemStage() {
  const t = useTranslations('system')
  const [lang, setLang] = useState<Scenario['lang']>(first.lang)
  const [chat, setChat] = useState<Msg[]>(START.chat)
  const [rows, setRows] = useState<Item[]>(START.rows)
  const [notes, setNotes] = useState<Item[]>(START.notes)
  const [count, setCount] = useState(15)
  const [lit, setLit] = useState<Agent[]>([])
  const [wires, setWires] = useState<Record<Wire, { dir: 'down' | 'up'; n: number } | null>>({ a: null, l: null, b: null })
  const stage = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let timers: ReturnType<typeof setTimeout>[] = []
    let running = false
    const later = (fn: () => void, ms: number) => { timers.push(setTimeout(fn, ms)) }
    const say = (m: Omit<Msg, 'id'>) => setChat(c => [...c, { ...m, id: ++uid }])
    const pulse = (w: Wire, dir: 'down' | 'up') => setWires(s => ({ ...s, [w]: { dir, n: ++uid } }))
    const light = (ids: Agent[]) => { setLit(l => [...l, ...ids]); later(() => setLit(l => l.filter(x => !ids.includes(x))), 1100) }

    const run = (k: number) => {
      const s = SCENARIOS[k % SCENARIOS.length]
      setChat([]); setLang(s.lang)
      later(() => say({ out: true, text: s.q }), 400)
      later(() => pulse('a', 'down'), 900)
      later(() => light(['talk', 'lang']), 1500)
      later(() => light(['price']), 2100)
      later(() => pulse('a', 'up'), 2500)
      later(() => { say({ text: s.a }); say({ card: s }) }, 3100)
      later(() => say({ out: true, text: s.ok }), 5000)
      later(() => pulse('a', 'down'), 5400)
      later(() => light(['pay']), 6000)
      later(() => { light(['disp']); pulse('l', 'up') }, 6600)
      later(() => { setRows(r => [{ id: ++uid, key: s.key, tag: s.key, fresh: true }, ...r].slice(0, 4)); setCount(c => c + 1) }, 7250)
      later(() => { light(['note']); pulse('b', 'up'); pulse('a', 'up') }, 7500)
      later(() => { setNotes(n => [{ id: ++uid, key: s.key, tag: s.key, fresh: true }, ...n].slice(0, 3)); say({ text: s.done }) }, 8150)
      later(() => light(['acc']), 9000)
      later(() => run(k + 1), 11000)
    }
    // The loop only runs while the diagram is on screen.
    const io = new IntersectionObserver(es => {
      const seen = es[0].isIntersecting
      if (seen && !running) { running = true; later(() => run(1), 300) }
      if (!seen && running) { running = false; timers.forEach(clearTimeout); timers = [] }
    }, { threshold: 0.15 })
    if (stage.current) io.observe(stage.current)
    return () => { io.disconnect(); timers.forEach(clearTimeout) }
  }, [])

  const wire = (w: Wire) => (
    <div className={`sy-c-${w}`}>
      <div className={`sy-conn ${wires[w]?.dir ?? ''}`} key={wires[w]?.n ?? 0}><i /></div>
    </div>
  )

  return (
    <div className="sy-stage" ref={stage} role="img" aria-label={t('aria')}>
      <div className="sy-slot-a" aria-hidden="true">
        <div className="sy-who"><b>{t('client.title')}</b><span>{t('client.sub')}</span></div>
        <div className="sy-ph"><div className="sy-scr">
          <div className="sy-bar"><span className="sy-av" />{t('assistant')}<small>{t(`langs.${lang}`)}</small></div>
          <div className="sy-chat">
            {chat.map(m => m.card ? (
              <div key={m.id} className="sy-msg sy-card">
                <img className="sy-card-top" src={`/home/${m.card.key}.jpg`} alt="" width={480} height={320} />
                <div className="sy-card-body"><b>{m.card.ct}</b><span>{m.card.cs}</span></div>
              </div>
            ) : (
              <div key={m.id} className={`sy-msg${m.out ? ' out' : ''}`}>{m.text}</div>
            ))}
          </div>
        </div></div>
      </div>

      <div className="sy-slot-l" aria-hidden="true">
        <div className="sy-who"><b>{t('team.title')}</b><span>{t('team.sub')}</span></div>
        <div className="sy-lap">
          <div className="sy-lid"><div className="sy-panel">
            <div className="sy-p-top"><b>{t('panel.title')}</b><span>{t('panel.sub')}</span></div>
            <div className="sy-nums">
              <div><b>{count}</b><span>{t('panel.requests')}</span></div>
              <div><b>{count - 5}</b><span>{t('panel.confirmed')}</span></div>
              <div><b>0</b><span>{t('panel.waiting')}</span></div>
            </div>
            <ul className="sy-rows">
              {rows.map(r => (
                <li key={r.id} className={r.fresh ? 'new' : ''}><i>{t(`tags.${r.tag}`)}</i><span>{t(`rows.${r.key}`)}</span><em>{t('panel.paid')}</em></li>
              ))}
            </ul>
          </div></div>
          <div className="sy-base" />
        </div>
      </div>

      <div className="sy-slot-b" aria-hidden="true">
        <div className="sy-who"><b>{t('owner.title')}</b><span>{t('owner.sub')}</span></div>
        <div className="sy-ph"><div className="sy-scr">
          <div className="sy-bar"><span className="sy-av" />{t('phone.title')}</div>
          <div className="sy-mini">
            <div><b>{count}</b><span>{t('phone.requests')}</span></div>
            <div><b>{count - 5}</b><span>{t('phone.paid')}</span></div>
          </div>
          <div className="sy-notes">
            {notes.map(n => (
              <div key={n.id} className={`sy-note${n.fresh ? ' new' : ''}`}>
                <small>{t(`tags.${n.tag}`)}{n.fresh ? ` · ${t('phone.now')}` : ''}</small>
                <b>{t(`notes.${n.key}.t`)}</b>{t(`notes.${n.key}.d`)}
              </div>
            ))}
          </div>
          <div className="sy-tabs">
            {(t.raw('phone.tabs') as string[]).map((x, i) => i === 0 ? <b key={x}>{x}</b> : <span key={x}>{x}</span>)}
          </div>
        </div></div>
      </div>

      {wire('a')}{wire('l')}{wire('b')}

      <div className="sy-server" aria-hidden="true">
        <div className="sy-s-top"><b className="label label-brand">{t('agentsLabel')}</b><span>{t('agentsSub')}</span></div>
        <div className="sy-agents">
          {AGENTS.map(a => (
            <div key={a} className={`sy-agent${lit.includes(a) ? ' on' : ''}`}><b>{t(`agents.${a}.t`)}</b><span>{t(`agents.${a}.d`)}</span></div>
          ))}
        </div>
      </div>
    </div>
  )
}
