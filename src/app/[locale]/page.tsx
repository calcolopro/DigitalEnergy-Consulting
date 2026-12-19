'use client'

import { useTranslations } from 'next-intl'
import { Link } from '@/i18n/routing'
import AnimatedSection from '@/components/AnimatedSection'
import ProjectLogos from '@/components/ProjectLogos'
import DotsField from '@/components/home/DotsField'
import SystemStage from '@/components/home/SystemStage'
import { ChatSection } from '@/components/Chat'

const CHANNELS = ['wa', 'web', 'ios', 'android'] as const
const TECH = ['WhatsApp', 'Stripe', 'Apple Pay', 'Google Pay', 'App Store', 'Google Play', 'Claude', 'OpenAI', 'Cloudflare', 'Twilio', 'Google Maps', 'Telegram', 'Wise']

const glow = { background: 'radial-gradient(circle at 35% 50%, var(--gold), transparent 60%), radial-gradient(circle at 70% 50%, var(--brand), transparent 62%)' }

export default function HomePage() {
  const t = useTranslations()

  return (
    <>
      {/* ===== HERO ===== */}
      <section className="relative overflow-hidden pb-16 pt-32 md:pb-24 md:pt-44">
        <div aria-hidden="true" className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[820px] -translate-x-1/2 rounded-full opacity-[0.16] blur-[120px]" style={glow} />
        <DotsField />
        <div className="wrap relative">
          <AnimatedSection>
            <p className="label mb-5">{t('hero.label')}</p>
            <h1 className="display max-w-[16ch]">{t('hero.title')}</h1>
            <div className="rule-brand mt-7" />
            <p className="lead mt-7 max-w-[54ch]"><b className="font-semibold text-ink">{t('hero.lead')}</b> {t('hero.desc')}</p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Link href="/portfolio" className="btn btn-primary">{t('hero.cta1')}</Link>
              <a href="#parla" className="btn btn-outline">{t('hero.cta2')}</a>
            </div>
          </AnimatedSection>
        </div>
      </section>

      {/* ===== THE SYSTEM, LIVE ===== */}
      <section className="sec-tight border-y border-hair bg-surface">
        <div className="wrap">
          <div className="mb-10 md:mb-12">
            <p className="label label-brand mb-2.5">{t('system.label')}</p>
            <h2>{t('system.title')}</h2>
          </div>
          <SystemStage />
          <p className="h2 mt-12 text-center !text-[clamp(1.3rem,2.6vw,1.9rem)] md:mt-14">{t('system.under')}</p>
          <p className="body mt-1.5 text-center">{t('system.underSub')}</p>
        </div>
      </section>

      <div className="relative overflow-hidden">
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-56 left-1/2 h-[520px] w-[820px] -translate-x-1/2 rounded-full opacity-[0.16] blur-[120px]" style={glow} />
        <DotsField />

        {/* ===== WHERE WE BUILD ===== */}
        <section className="sec relative pb-0">
          <div className="wrap">
            <AnimatedSection>
              <p className="label label-brand mb-2.5">{t('where.label')}</p>
              <h2 className="mb-8 max-w-[22ch]">{t('where.title')}</h2>
            </AnimatedSection>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {CHANNELS.map((key, i) => (
                <li key={key} className="h-full">
                  <AnimatedSection delay={i * 0.06} className="h-full">
                    <div className="card h-full">
                      <span className="step-num">{String(i + 1).padStart(2, '0')}</span>
                      <h3 className="mb-1 mt-2 font-display !text-[19px] tracking-[-0.02em]">{t(`where.items.${key}.t`)}</h3>
                      <p className="body-sm">{t(`where.items.${key}.d`)}</p>
                    </div>
                  </AnimatedSection>
                </li>
              ))}
            </ul>
            <div className="tech">
              <span className="label shrink-0">{t('where.tech')}</span>
              <div className="belt">
                <ul>
                  {[...TECH, ...TECH].map((name, i) => <li key={i} aria-hidden={i >= TECH.length || undefined}>{name}</li>)}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* ===== PROJECTS ===== */}
        <section className="sec relative pb-10 md:pb-14">
          <div className="wrap">
            <AnimatedSection>
              <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="label mb-2">{t('projects.label')}</p>
                  <h2>{t('projects.title')}</h2>
                </div>
                <Link href="/portfolio" className="link">{t('about.more')} &rarr;</Link>
              </div>
              <ProjectLogos />
            </AnimatedSection>
          </div>
        </section>

        {/* ===== TALK TO US: the chat ===== */}
        <section id="parla" className="relative scroll-mt-24 pb-20 pt-10 md:pb-28">
          <ChatSection />
        </section>
      </div>
    </>
  )
}
