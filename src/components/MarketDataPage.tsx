import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { loadMarketListings, type MarketListingRecord } from '../services/marketData'

export function MarketDataPage() {
  const { t, i18n } = useTranslation()
  const [listings, setListings] = useState<MarketListingRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')
  const [sortBy, setSortBy] = useState<'recent' | 'price' | 'area'>('recent')
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards')
  const language = i18n.resolvedLanguage?.startsWith('en') ? 'en' : 'ar'
  const locale = language === 'en' ? 'en-EG' : 'ar-EG'

  useEffect(() => {
    let active = true
    void loadMarketListings()
      .then((records) => {
        if (active) setListings(records)
      })
      .catch(() => {
        if (active) setError(true)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const filteredListings = useMemo(() => {
    const term = search.trim().toLowerCase()
    const filtered = listings.filter((listing) => {
      const matchesType = typeFilter === 'all' || listing.type === typeFilter
      const matchesSearch = !term || [listing.id, listing.sourceName, listing.type, listing.buildingType, listing.attributes.city, listing.attributes.districtCompound]
        .filter(Boolean)
        .some((value) => value?.toLowerCase().includes(term))
      return matchesType && matchesSearch
    })
    return [...filtered].sort((first, second) => {
      if (sortBy === 'price') return second.price - first.price
      if (sortBy === 'area') return second.area - first.area
      return (second.observedAt?.getTime() ?? 0) - (first.observedAt?.getTime() ?? 0)
    })
  }, [listings, search, sortBy, typeFilter])

  const marketStats = useMemo(() => {
    const prices = filteredListings.map((listing) => listing.price).sort((a, b) => a - b)
    const pricePerSqm = filteredListings.map((listing) => listing.price / listing.area)
    const median = prices.length === 0 ? 0 : prices[Math.floor(prices.length / 2)]
    return {
      count: filteredListings.length,
      averagePrice: filteredListings.length ? prices.reduce((sum, value) => sum + value, 0) / filteredListings.length : 0,
      medianPrice: median,
      averagePricePerSqm: pricePerSqm.length ? pricePerSqm.reduce((sum, value) => sum + value, 0) / pricePerSqm.length : 0,
    }
  }, [filteredListings])

  const propertyTypes = useMemo(() => [...new Set(listings.map((listing) => listing.type))], [listings])

  const currency = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'EGP',
    maximumFractionDigits: 0,
  })

  return (
    <section className="page-stack">
      <div>
        <span className="data-badge">{t('marketData.liveBadge')}</span>
        <p className="eyebrow">{t('brand.name')}</p>
        <h1>{t('marketData.title')}</h1>
        <p className="muted-copy">{t('marketData.description')}</p>
      </div>

      {error && <p className="alert alert-error">{t('common.error')}</p>}

      <section className="content-card">
        <div className="result-heading">
          <div>
            <h2>{t('marketData.recordsTitle')}</h2>
            <p className="muted-copy">{t('marketData.recordsHint')}</p>
          </div>
          <strong>{listings.length}</strong>
        </div>

        <div className="market-stats-grid">
          <article className="market-stat-card">
            <span>{t('marketData.visibleProperties')}</span>
            <strong>{marketStats.count.toLocaleString(locale)}</strong>
          </article>
          <article className="market-stat-card">
            <span>{t('marketData.averagePrice')}</span>
            <strong>{currency.format(marketStats.averagePrice)}</strong>
          </article>
          <article className="market-stat-card">
            <span>{t('marketData.medianPrice')}</span>
            <strong>{currency.format(marketStats.medianPrice)}</strong>
          </article>
          <article className="market-stat-card">
            <span>{t('marketData.averagePricePerSqm')}</span>
            <strong>{currency.format(marketStats.averagePricePerSqm)}</strong>
          </article>
        </div>

        <div className="market-toolbar">
          <label className="field market-search-field">
            <span>{t('marketData.search')}</span>
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('marketData.searchPlaceholder')}
            />
          </label>
          <label className="field">
            <span>{t('marketData.typeFilter')}</span>
            <select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}>
              <option value="all">{t('marketData.allTypes')}</option>
              {propertyTypes.map((type) => <option key={type} value={type}>{t(`propertyType.${type}`, { defaultValue: type })}</option>)}
            </select>
          </label>
          <label className="field">
            <span>{t('marketData.sortBy')}</span>
            <select value={sortBy} onChange={(event) => setSortBy(event.target.value as typeof sortBy)}>
              <option value="recent">{t('marketData.sortRecent')}</option>
              <option value="price">{t('marketData.sortPrice')}</option>
              <option value="area">{t('marketData.sortArea')}</option>
            </select>
          </label>
          <div className="market-view-toggle" role="group" aria-label={t('marketData.viewMode')}>
            <button type="button" className={viewMode === 'cards' ? 'is-active' : ''} onClick={() => setViewMode('cards')}>{t('marketData.cards')}</button>
            <button type="button" className={viewMode === 'table' ? 'is-active' : ''} onClick={() => setViewMode('table')}>{t('marketData.table')}</button>
          </div>
        </div>

        {loading ? (
          <p className="muted-copy">{t('common.loading')}</p>
        ) : filteredListings.length === 0 ? (
          <div className="phase-note">
            <p className="muted-copy">{t('marketData.empty')}</p>
            <p className="muted-copy">{t('marketData.emptyHint')}</p>
          </div>
        ) : viewMode === 'cards' ? (
          <div className="property-card-grid">
            {filteredListings.map((listing) => (
              <article className="property-market-card" key={listing.id}>
                <div className="property-card-topline">
                  <span className="property-type-pill">{t(`propertyType.${listing.type}`, { defaultValue: listing.type })}</span>
                  <span className="muted-copy">{listing.coordAccuracy}</span>
                </div>
                <h3>{listing.attributes.districtCompound || listing.attributes.city || listing.id}</h3>
                <p className="muted-copy">{listing.id} · {t(`buildingType.${listing.buildingType}`, { defaultValue: listing.buildingType })}</p>
                <div className="property-card-metrics">
                  <div><span>{t('marketData.price')}</span><strong>{currency.format(listing.price)}</strong></div>
                  <div><span>{t('marketData.area')}</span><strong>{listing.area.toLocaleString(locale)} m²</strong></div>
                  <div><span>{t('marketData.pricePerSqm')}</span><strong>{currency.format(listing.price / listing.area)}</strong></div>
                </div>
                <div className="property-card-footer">
                  <span>{listing.sourceName}</span>
                  {listing.sourceUrl ? <a href={listing.sourceUrl} target="_blank" rel="noreferrer" dir="ltr">{t('marketData.openSource')}</a> : <span>—</span>}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>{t('marketData.property')}</th>
                  <th>{t('marketData.location')}</th>
                  <th>{t('marketData.area')}</th>
                  <th>{t('marketData.price')}</th>
                  <th>{t('marketData.source')}</th>
                  <th>{t('marketData.observed')}</th>
                </tr>
              </thead>
              <tbody>
                {filteredListings.map((listing) => (
                  <tr key={listing.id}>
                    <td>
                      <strong>{listing.id}</strong>
                      <br />
                      <span className="muted-copy">{listing.type} · {listing.buildingType}</span>
                    </td>
                    <td>
                      {listing.attributes.city || '—'}
                      <br />
                      <span className="muted-copy">{listing.coordAccuracy}</span>
                    </td>
                    <td>{listing.area.toLocaleString(locale)} m²</td>
                    <td>{currency.format(listing.price)}</td>
                    <td>
                      {listing.sourceUrl ? (
                        <a href={listing.sourceUrl} target="_blank" rel="noreferrer" dir="ltr">
                          {listing.sourceName}
                        </a>
                      ) : listing.sourceName}
                    </td>
                    <td>
                      {listing.observedAt
                        ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(listing.observedAt)
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </section>
  )
}
