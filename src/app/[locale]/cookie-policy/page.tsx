'use client'

import { useTranslations } from 'next-intl'

const sectionKeys = ['what', 'types', 'thirdParty', 'manage', 'contact'] as const

export default function CookiePolicyPage() {
  const t = useTranslations('cookiePolicy')
  return (
    <>
      <section className="page-head">
        <div className="wrap">
          <div>
            <p className="label mb-3">LEGAL</p>
            <h1>{t('title')}</h1>
            <p className="body-xs mt-3">{t('lastUpdate')}: 2026-12-19</p>
          </div>
        </div>
      </section>
      <section className="sec">
        <div className="wrap-sm space-y-10">
          {sectionKeys.map((key, i) => (
            <div key={key}>
              <h2 className="mb-3">{t(`sections.${key}.title`)}</h2>
              <p className="body-sm">{t(`sections.${key}.content`)}</p>
            </div>
          ))}
        </div>
      </section>
    </>
  )
}
