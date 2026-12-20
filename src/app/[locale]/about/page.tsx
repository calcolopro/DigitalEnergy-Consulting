'use client'

import { useTranslations } from 'next-intl'
import { Link } from '@/i18n/routing'

const valueKeys = ['ownership', 'excellence', 'speed', 'global'] as const
const stepKeys = ['s1', 's2', 's3', 's4'] as const

export default function AboutPage() {
  const t = useTranslations()

  return (
    <>
      <section className="page-head">
        <div className="wrap">
          <div>
            <p className="label mb-3">{t('about.label')}</p>
            <h1>{t('about.pageTitle')}</h1>
          </div>
        </div>
      </section>

      {/* Story */}
      <section className="sec">
        <div className="wrap">
          <div className="grid md:grid-cols-2 gap-12">
            <div>
              <h2>{t('about.title')}</h2>
            </div>
            <div>
              <p className="body mb-4">{t('about.desc1')}</p>
              <p className="body-sm mb-4">{t('about.desc2')}</p>
              <p className="body-sm">{t('about.desc3')}</p>
            </div>
          </div>
        </div>
      </section>

      <div className="wrap"><hr className="hair" /></div>

      {/* Values */}
      <section className="sec sec-surface">
        <div className="wrap">
          <div className="text-center mb-12">
            <div>
              <p className="label mb-3">{t('about.values.label')}</p>
              <h2>{t('about.values.title')}</h2>
            </div>
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            {valueKeys.map((key, i) => (
              <div key={key}>
                <div className="card h-full">
                  <h3 className="text-brand-ink mb-2">{t(`about.values.${key}.title`)}</h3>
                  <p className="body-sm">{t(`about.values.${key}.desc`)}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Process */}
      <section className="sec sec-surface">
        <div className="wrap">
          <div className="text-center mb-12">
            <div>
              <p className="label mb-3">{t('about.process.label')}</p>
              <h2>{t('about.process.title')}</h2>
            </div>
          </div>
          <div className="grid md:grid-cols-4 gap-6">
            {stepKeys.map((key, i) => (
              <div key={key}>
                <div className="text-center">
                  <p className="label text-brand-ink mb-3">{t(`about.process.steps.${key}.num`)}</p>
                  <h3 className="mb-2">{t(`about.process.steps.${key}.title`)}</h3>
                  <p className="body-sm">{t(`about.process.steps.${key}.desc`)}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="sec">
        <div className="wrap text-center">
          <div>
            <h2 className="mb-4">{t('cta.title')}</h2>
            <p className="body max-w-md mx-auto mb-8">{t('cta.desc')}</p>
            <Link href="/contatti" className="btn btn-primary">{t('cta.button')} &rarr;</Link>
          </div>
        </div>
      </section>
    </>
  )
}
