/**
 * Pure rules for a contact request collected by the chat assistant.
 * Nothing here trusts the model or the browser: the server re-checks every field.
 */
export type Lead = { business: string; need: string; name: string; contact: string; language: string }

export const MAX_FIELD = 400
export const MAX_MESSAGE = 1000

const EMAIL = /[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}/

/** A contact is usable when it holds an email address or at least 7 digits. */
export function isContact(value: string): boolean {
  return EMAIL.test(value) || value.replace(/\D/g, '').length >= 7
}

function clean(value: unknown, max: number): string {
  if (typeof value !== 'string') return ''
  // Control characters would let a visitor forge extra lines in the owner's notification.
  return value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
}

export type LeadCheck = { ok: true; lead: Lead } | { ok: false; reason: 'missing' | 'contact' }

export function checkLead(raw: unknown): LeadCheck {
  const r = (raw ?? {}) as Record<string, unknown>
  const lead: Lead = {
    business: clean(r.business, MAX_FIELD),
    need: clean(r.need, MAX_FIELD),
    name: clean(r.name, 120),
    contact: clean(r.contact, 200),
    language: clean(r.language, 40),
  }
  if (!lead.business || !lead.need || !lead.name || !lead.contact) return { ok: false, reason: 'missing' }
  if (!isContact(lead.contact)) return { ok: false, reason: 'contact' }
  return { ok: true, lead }
}

/**
 * The fallback form, shown when the assistant cannot go on (a ceiling was reached).
 * It becomes the same kind of record as a chat request.
 */
export function checkForm(raw: unknown, language: string): LeadCheck {
  const r = (raw ?? {}) as Record<string, unknown>
  const phone = clean(r.phone, 60), email = clean(r.email, 120)
  const name = clean(r.name, 120)
  if (!name || (!phone && !email)) return { ok: false, reason: 'missing' }
  if ((phone && phone.replace(/\D/g, '').length < 7) || (email && !EMAIL.test(email))) return { ok: false, reason: 'contact' }
  return { ok: true, lead: { name, contact: [phone, email].filter(Boolean).join(' · '), business: clean(r.company, 200), need: clean(r.message, MAX_MESSAGE), language } }
}

export function cleanMessage(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value.replace(/[\u0000-\u0008\u000b-\u001f\u007f]+/g, ' ').trim().slice(0, MAX_MESSAGE)
}

/** Plain text on purpose: sent without a parse mode, so nothing a visitor types is read as markup. */
export function ownerNotice(lead: Lead, ref: string, page: string, source: 'chat' | 'form' = 'chat'): string {
  return [
    source === 'form' ? 'Ново запитване от сайта на Digital Energy (форма)' : 'Ново запитване от сайта на Digital Energy',
    `Име: ${lead.name}`,
    `Контакт: ${lead.contact}`,
    `Бизнес: ${lead.business || '—'}`,
    `Какво му трябва: ${lead.need || '—'}`,
    `Език: ${lead.language || '?'} · страница /${page}`,
    `Номер: ${ref}`,
  ].join('\n')
}
