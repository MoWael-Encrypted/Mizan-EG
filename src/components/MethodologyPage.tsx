import { useTranslation } from 'react-i18next'

export function MethodologyPage() {
  const { t } = useTranslation()

  return (
    <section className="page-stack methodology-page">
      <div>
        <p className="eyebrow">{t('brand.name')}</p>
        <h1>{t('methodology.title')}</h1>
        <p className="muted-copy">{t('methodology.subtitle')}</p>
      </div>

      <div className="result-notice">
        <span className="trust-icon" aria-hidden="true">✓</span>
        <span>{t('onboarding.disclaimer')}</span>
      </div>

      <details className="content-card methodology-accordion">
        <summary>{t('methodology.sourcesTitle')}</summary>
        <p>{t('methodology.sourcesBody')}</p>
      </details>

      <details className="content-card methodology-accordion">
        <summary>{t('methodology.zonesTitle')}</summary>
        <p>{t('methodology.zonesBody')}</p>
      </details>

      <details className="content-card methodology-accordion">
        <summary>{t('methodology.comparablesTitle')}</summary>
        <p>{t('methodology.comparablesBody')}</p>
      </details>

      <details className="content-card methodology-accordion">
        <summary>{t('methodology.factorsTitle')}</summary>
        <p>{t('methodology.factorsBody')}</p>
      </details>

      <details className="content-card methodology-accordion">
        <summary>{t('methodology.installmentTitle')}</summary>
        <p>{t('methodology.installmentBody')}</p>
      </details>

      <details className="content-card methodology-accordion">
        <summary>{t('methodology.scoresTitle')}</summary>
        <p>{t('methodology.scoresBody')}</p>
      </details>

      <details className="content-card methodology-accordion">
        <summary>{t('methodology.standardsTitle')}</summary>
        <p>{t('methodology.standardsBody')}</p>
        <ul className="methodology-list">
          <li>{t('methodology.headingScope')}</li>
          <li>{t('methodology.headingBasis')}</li>
          <li>{t('methodology.headingProperty')}</li>
          <li>{t('methodology.headingApproach')}</li>
          <li>{t('methodology.headingAssumptions')}</li>
          <li>{t('methodology.headingReliability')}</li>
          <li>{t('methodology.headingCommittee')}</li>
        </ul>
      </details>
    </section>
  )
}
