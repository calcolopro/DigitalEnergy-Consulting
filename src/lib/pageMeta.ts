import type { Metadata } from 'next'

/**
 * Per-page title, description and canonical. Before this, every page
 * inherited the locale home page's canonical, so Google was told that
 * /portfolio, /about and the case pages were duplicates of the home page.
 */
const BASE = 'https://digitalenergy.solutions'
const LOCALES = ['it', 'en', 'es', 'bg'] as const
const OG_LOCALE: Record<string, string> = { it: 'it_IT', en: 'en_US', es: 'es_ES', bg: 'bg_BG' }

type Copy = Record<string, { title: string; description: string }>

export const PAGES: Record<string, Copy> = {
  '/portfolio': {
    it: { title: 'Portfolio | Digital Energy', description: 'ORYX, Eivi, Wood Design Ibiza e oltre 50 progetti dal 2023: software su misura, app e agenti AI.' },
    en: { title: 'Portfolio | Digital Energy', description: 'ORYX, Eivi, Wood Design Ibiza and 50+ projects since 2023: custom software, apps and AI agents.' },
    es: { title: 'Portfolio | Digital Energy', description: 'ORYX, Eivi, Wood Design Ibiza y más de 50 proyectos desde 2023: software a medida, apps y agentes con IA.' },
    bg: { title: 'Портфолио | Digital Energy', description: 'ORYX, Eivi, Wood Design Ibiza и 50+ проекта от 2023: софтуер по мярка, приложения и AI агенти.' },
  },
  '/about': {
    it: { title: 'Chi siamo | Digital Energy', description: 'Digital Energy: software su misura per aziende e prodotti propri, tra Bulgaria e Spagna, dal 2023.' },
    en: { title: 'About | Digital Energy', description: 'Digital Energy: custom software for businesses and our own products, between Bulgaria and Spain, since 2023.' },
    es: { title: 'Nosotros | Digital Energy', description: 'Digital Energy: software a medida para empresas y productos propios, entre Bulgaria y España, desde 2023.' },
    bg: { title: 'За нас | Digital Energy', description: 'Digital Energy: софтуер по мярка за бизнеса и собствени продукти, между България и Испания, от 2023.' },
  },
  '/contatti': {
    it: { title: 'Contatti | Digital Energy', description: 'Raccontaci cosa ti serve: il nostro assistente AI ti fa qualche domanda e passa la richiesta al team.' },
    en: { title: 'Contact | Digital Energy', description: 'Tell us what you need: our AI assistant asks a few questions and passes your request to the team.' },
    es: { title: 'Contacto | Digital Energy', description: 'Cuéntanos qué necesitas: nuestro asistente de IA te hace unas preguntas y pasa tu solicitud al equipo.' },
    bg: { title: 'Контакти | Digital Energy', description: 'Разкажи ни какво ти трябва: нашият AI асистент задава няколко въпроса и предава запитването на екипа.' },
  },
  '/portfolio/wood-design': {
    it: { title: 'Wood Design Ibiza — gestionale per falegnameria | Digital Energy', description: 'Preventivi, fatture, lavori, ore e spese di una falegnameria a Ibiza, dal telefono. Prova la demo dal vivo.' },
    en: { title: 'Wood Design Ibiza — workshop management app | Digital Energy', description: 'Quotes, invoices, jobs, hours and expenses for a carpentry workshop in Ibiza, from the phone. Try the live demo.' },
    es: { title: 'Wood Design Ibiza — programa de gestión para taller | Digital Energy', description: 'Presupuestos, facturas, obras, horas y gastos de una carpintería en Ibiza, desde el móvil. Prueba la demo.' },
    bg: { title: 'Wood Design Ibiza — система за управление на цех | Digital Energy', description: 'Оферти, фактури, поръчки, часове и разходи на дърводелски цех в Ибиса, от телефона. Пробвай демото.' },
  },
}

export function pageMetadata(locale: string, path: keyof typeof PAGES): Metadata {
  const c = PAGES[path][locale] ?? PAGES[path].it
  const url = `${BASE}/${locale}${path}`
  return {
    title: { absolute: c.title },
    description: c.description,
    alternates: {
      canonical: url,
      languages: Object.fromEntries(LOCALES.map((l) => [l, `${BASE}/${l}${path}`])),
    },
    openGraph: { type: 'website', siteName: 'Digital Energy', locale: OG_LOCALE[locale], url, title: c.title, description: c.description },
    twitter: { card: 'summary_large_image', title: c.title, description: c.description },
  }
}
