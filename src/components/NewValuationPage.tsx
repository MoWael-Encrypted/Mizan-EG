import { useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  egyptGovernorates,
  getGovernorateByValue,
  isValidDistrictForGovernorate,
} from '../data/egyptLocations'
import {
  propertyTypes,
  usageTypes,
  type BuildingType,
  type PropertyType,
} from '../engine/types'
import {
  propertyFormSchema,
  type PropertyFormValues,
} from '../engine/propertySchema'
import { useAuth } from '../auth/context'
import type { DescribedProperty } from '../engine/describeProperty'
import { DescribeProperty } from './DescribeProperty'
import { createValuation } from '../services/valuation'
import { LocationPicker } from './LocationPicker'
import { SearchableSelect, type SearchableSelectOption } from './SearchableSelect'

const amenityOptions = ['elevator', 'parking', 'garden', 'security'] as const
const buildingTypesByProperty = {
  residential: ['apartment', 'villa', 'townhouse', 'duplex'],
  commercial: ['officeBuilding', 'retailUnit'],
  administrative: ['officeBuilding'],
  industrial: ['warehouse', 'industrialFacility'],
  hotel: ['hotel'],
  land: ['vacantLand'],
} satisfies Record<PropertyType, BuildingType[]>

const districtGovernorateMap = new Map(
  egyptGovernorates.flatMap((governorate) =>
    governorate.districts.map((district) => [district.value, governorate.value] as const),
  ),
)

export function NewValuationPage() {
  const { t, i18n } = useTranslation()
  const { session } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const isSample = searchParams.get('sample') === '1'
  const [serverError, setServerError] = useState(false)
  const [formError, setFormError] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<PropertyFormValues>({
    resolver: zodResolver(propertyFormSchema),
    defaultValues: isSample
      ? {
          governorate: 'Cairo',
          district: '5th Settlement',
          street: 'South 90th Street (Sample)',
          lat: 30.012,
          lng: 31.491,
          area: 150,
          type: 'residential',
          buildingType: 'apartment',
          usage: 'residential',
          floor: 'mid',
          finishing: 'superLuxury',
          view: 'street',
          buildingAge: 'new',
          condition: 'excellent',
          metroProximity: 'far',
          amenities: ['elevator', 'parking'],
          attributes: { bedrooms: '3', lift: 'available' },
        }
      : {
          governorate: '',
          district: '',
          street: '',
          lat: 0,
          lng: 0,
          area: undefined,
          type: 'residential',
          buildingType: 'apartment',
          usage: 'residential',
          floor: 'mid',
          finishing: 'finished',
          view: 'street',
          buildingAge: 'mid',
          condition: 'good',
          metroProximity: 'far',
          amenities: [],
          attributes: {},
        },
  })

  const watchedLat = watch('lat')
  const watchedLng = watch('lng')
  const watchedGovernorate = watch('governorate')
  const watchedDistrict = watch('district')
  const propertyType = watch('type')
  const buildingTypeOptions = buildingTypesByProperty[propertyType]
  const hasPinnedLocation =
    watchedLat >= 22 && watchedLat <= 32 && watchedLng >= 24.5 && watchedLng <= 37
  const selectedPosition: [number, number] | null = hasPinnedLocation
    ? [watchedLat, watchedLng]
    : null
  const isEnglish = i18n.resolvedLanguage?.startsWith('en') ?? false

  const governorateOptions = useMemo<SearchableSelectOption[]>(
    () =>
      egyptGovernorates.map((governorate) => ({
        value: governorate.value,
        label: isEnglish ? governorate.nameEn : governorate.nameAr,
        searchText: `${governorate.nameAr} ${governorate.nameEn}`,
      })),
    [isEnglish],
  )

  const districtOptions = useMemo<SearchableSelectOption[]>(() => {
    const selectedGovernorate = getGovernorateByValue(watchedGovernorate)
    if (selectedGovernorate) {
      return selectedGovernorate.districts.map((district) => ({
        value: district.value,
        label: isEnglish ? district.nameEn : district.nameAr,
        searchText: `${district.nameAr} ${district.nameEn}`,
      }))
    }
    return egyptGovernorates.flatMap((governorate) =>
      governorate.districts.map((district) => ({
        value: district.value,
        label: isEnglish ? district.nameEn : district.nameAr,
        searchText: `${district.nameAr} ${district.nameEn} ${governorate.nameAr} ${governorate.nameEn}`,
        hint: isEnglish ? governorate.nameEn : governorate.nameAr,
      })),
    )
  }, [isEnglish, watchedGovernorate])

  function handleGovernorateChange(nextGovernorate: string) {
    setValue('governorate', nextGovernorate, { shouldValidate: true, shouldDirty: true })
    if (!nextGovernorate || !isValidDistrictForGovernorate(nextGovernorate, watchedDistrict)) {
      setValue('district', '', { shouldValidate: Boolean(watchedDistrict), shouldDirty: true })
    }
  }

  function handleDistrictChange(nextDistrict: string) {
    setValue('district', nextDistrict, { shouldValidate: true, shouldDirty: true })
    if (nextDistrict && !watchedGovernorate) {
      const parentGovernorate = districtGovernorateMap.get(nextDistrict)
      if (parentGovernorate) {
        setValue('governorate', parentGovernorate, { shouldValidate: true, shouldDirty: true })
      }
    }
  }

  function applyDescription(fields: DescribedProperty) {
    const options = { shouldDirty: true }
    const { rooms, type, buildingType, ...rest } = fields
    if (type) {
      setValue('type', type, options)
      setValue('usage', type === 'land' ? 'mixed' : type, options)
      setValue('buildingType', buildingType ?? buildingTypesByProperty[type][0], options)
    }
    for (const [key, value] of Object.entries(rest)) {
      setValue(key as keyof typeof rest, value, options)
    }
    if (rooms) {
      if ((type ?? propertyType) === 'hotel') setValue('rooms', rooms, options)
      else setValue('attributes.bedrooms', String(rooms), options)
    }
  }

  async function onSubmit(values: PropertyFormValues) {
    setFormError(false)
    if (!session) {
      setServerError(true)
      return
    }
    setSubmitting(true)
    setServerError(false)
    try {
      const valuationId = await createValuation(values, session.user.uid, session.entity)
      navigate(`/valuation/${valuationId}`)
    } catch (error) {
      console.error('Valuation calculation failed:', error)
      setServerError(true)
    } finally {
      setSubmitting(false)
    }
  }

  function onInvalidSubmit() {
    setFormError(true)
  }

  function handleMapChange(lat: number, lng: number) {
    setValue('lat', lat, { shouldValidate: true, shouldDirty: true })
    setValue('lng', lng, { shouldValidate: true, shouldDirty: true })
  }

  return (
    <section className="content-card property-form-card">
      <p className="eyebrow">{t('brand.name')}</p>
      <h1>{t('screen.newValuationTitle')}</h1>
      <p className="muted-copy">{t('screen.newValuationDescription')}</p>

      <DescribeProperty onApply={applyDescription} />

      <form className="property-form" onSubmit={handleSubmit(onSubmit, onInvalidSubmit)}>
        <fieldset className="form-section">
          <legend>{t('property.location')}</legend>
          <div className="form-grid">
            <SearchableSelect
              label={t('property.governorate')}
              value={watchedGovernorate}
              options={governorateOptions}
              placeholder={t('property.governoratePlaceholder')}
              emptyText={t('property.locationNoResults')}
              clearLabel={t('property.clearLocation')}
              error={errors.governorate ? t('property.required') : undefined}
              onChange={handleGovernorateChange}
            />
            <input type="hidden" {...register('governorate')} />
            <SearchableSelect
              label={t('property.district')}
              value={watchedDistrict}
              options={districtOptions}
              placeholder={t('property.districtPlaceholder')}
              emptyText={t('property.locationNoResults')}
              clearLabel={t('property.clearLocation')}
              error={errors.district ? t('property.required') : undefined}
              onChange={handleDistrictChange}
            />
            <input type="hidden" {...register('district')} />
            <label className="field field-wide">
              <span>{t('property.street')}</span>
              <input {...register('street')} autoComplete="street-address" />
              {errors.street && <small className="field-error">{t('property.required')}</small>}
            </label>
          </div>
          <LocationPicker position={selectedPosition} onChange={handleMapChange} />
          <input type="hidden" {...register('lat', { valueAsNumber: true })} />
          <input type="hidden" {...register('lng', { valueAsNumber: true })} />
          {(errors.lat || errors.lng) && (
            <p className="field-error">
              {watchedLat === 0 && watchedLng === 0
                ? t('property.locationMissing')
                : t('property.locationOutsideEgypt')}
            </p>
          )}
          {hasPinnedLocation && (
            <p className="coordinate-readout" dir="ltr">
              {t('property.coordinates')}: {watchedLat.toFixed(5)}, {watchedLng.toFixed(5)}
            </p>
          )}
        </fieldset>

        <fieldset className="form-section">
          <legend>{t('property.details')}</legend>
          <div className="form-grid">
            <label className="field">
              <span>{t('property.area')}</span>
              <input
                type="number"
                min="0"
                step="any"
                inputMode="decimal"
                {...register('area', { valueAsNumber: true })}
              />
              {errors.area && <small className="field-error">{t('property.areaError')}</small>}
            </label>
            <label className="field">
              <span>{t('property.type')}</span>
              <select
                {...register('type', {
                  onChange: (event) => {
                    const selectedType = propertyTypes.find((type) => type === event.target.value)
                    if (!selectedType) throw new Error('Unsupported property type selected.')
                    setValue('buildingType', buildingTypesByProperty[selectedType][0])
                  },
                })}
              >
                {propertyTypes.map((value) => (
                  <option value={value} key={value}>{t(`propertyType.${value}`)}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{t('property.buildingType')}</span>
              <select {...register('buildingType')}>
                {buildingTypeOptions.map((value) => (
                  <option value={value} key={value}>{t(`buildingType.${value}`)}</option>
                ))}
              </select>
              {errors.buildingType && <small className="field-error">{t('property.buildingTypeError')}</small>}
            </label>
            <label className="field">
              <span>{t('property.usage')}</span>
              <select {...register('usage')}>
                {usageTypes.map((value) => (
                  <option value={value} key={value}>{t(`usage.${value}`)}</option>
                ))}
              </select>
            </label>
            {propertyType === 'industrial' && (
              <label className="field">
                <span>{t('property.areaBasis')}</span>
                <select {...register('areaBasis')}>
                  <option value="land">{t('property.landArea')}</option>
                  <option value="built">{t('property.builtArea')}</option>
                </select>
                {errors.areaBasis && <small className="field-error">{t('property.areaBasisError')}</small>}
              </label>
            )}
            {propertyType === 'hotel' && (
              <>
                <label className="field">
                  <span>{t('property.rooms')}</span>
                  <input type="number" min="1" step="1" {...register('rooms', { valueAsNumber: true })} />
                  {errors.rooms && <small className="field-error">{t('property.roomsError')}</small>}
                </label>
                <label className="field">
                  <span>{t('property.stars')}</span>
                  <select {...register('attributes.stars')}>
                    {['1', '2', '3', '4', '5'].map((value) => <option value={value} key={value}>{value}</option>)}
                  </select>
                </label>
              </>
            )}
            {(propertyType === 'commercial' || propertyType === 'administrative' || propertyType === 'land') && (
              <label className="field">
                <span>{t('property.frontage')}</span>
                <input type="text" inputMode="decimal" {...register('attributes.frontage')} />
              </label>
            )}
            {propertyType === 'industrial' && (
              <>
                <label className="field">
                  <span>{t('property.ceilingHeight')}</span>
                  <input type="text" inputMode="decimal" {...register('attributes.ceilingHeight')} />
                </label>
                <label className="field">
                  <span>{t('property.powerCapacity')}</span>
                  <input type="text" inputMode="decimal" {...register('attributes.powerCapacity')} />
                </label>
                <label className="field">
                  <span>{t('property.loadingAccess')}</span>
                  <select {...register('attributes.loadingAccess')}>
                    <option value="available">{t('common.yes')}</option>
                    <option value="unavailable">{t('common.no')}</option>
                  </select>
                </label>
              </>
            )}
            {propertyType === 'land' && (
              <>
                <label className="field">
                  <span>{t('property.permittedUse')}</span>
                  <select {...register('attributes.permittedUse')}>
                    <option value="residential">{t('propertyType.residential')}</option>
                    <option value="commercial">{t('propertyType.commercial')}</option>
                    <option value="industrial">{t('propertyType.industrial')}</option>
                  </select>
                </label>
                <label className="field">
                  <span>{t('property.shape')}</span>
                  <select {...register('attributes.shape')}>
                    <option value="regular">{t('property.regular')}</option>
                    <option value="irregular">{t('property.irregular')}</option>
                  </select>
                </label>
              </>
            )}
            {propertyType !== 'land' && (
              <>
                <label className="field">
                  <span>{t('property.finishing')}</span>
                  <select {...register('finishing')}>
                    {(['unfinished', 'semi', 'finished', 'superLuxury'] as const).map((value) => (
                      <option value={value} key={value}>{t(`property.${value}`)}</option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>{t('property.floor')}</span>
                  <select {...register('floor')}>
                    {(['ground', 'mid', 'high', 'basement'] as const).map((value) => (
                      <option value={value} key={value}>{t(`property.${value}`)}</option>
                    ))}
                  </select>
                </label>
              </>
            )}
            <label className="field">
              <span>{t('property.view')}</span>
              <select {...register('view')}>
                <option value="internal">{t('property.internal')}</option>
                <option value="street">{t('property.streetView')}</option>
                <option value="open">{t('property.open')}</option>
              </select>
            </label>
            {propertyType !== 'land' && (
              <>
                <label className="field">
                  <span>{t('property.buildingAge')}</span>
                  <select {...register('buildingAge')}>
                    <option value="new">{t('property.new')}</option>
                    <option value="mid">{t('property.midAge')}</option>
                    <option value="old">{t('property.old')}</option>
                  </select>
                </label>
                <label className="field">
                  <span>{t('property.condition')}</span>
                  <select {...register('condition')}>
                    {(['excellent', 'good', 'fair', 'poor'] as const).map((value) => (
                      <option value={value} key={value}>{t(`property.${value}`)}</option>
                    ))}
                  </select>
                </label>
              </>
            )}
            <label className="field">
              <span>{t('property.metroProximity')}</span>
              <select {...register('metroProximity')}>
                <option value="near">{t('property.near')}</option>
                <option value="far">{t('property.far')}</option>
              </select>
            </label>
          </div>
          {propertyType !== 'land' && (
            <div className="amenities">
              <p>{t('property.amenities')}</p>
              <div className="amenity-list">
                {amenityOptions.map((amenity) => (
                  <label className="amenity-option" key={amenity}>
                    <input type="checkbox" value={amenity} {...register('amenities')} />
                    <span>{t(`property.${amenity}`)}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </fieldset>

        {formError && <p className="alert alert-error" role="alert">{t('property.genericError')}</p>}
        {serverError && <p className="alert alert-error" role="alert">{t('error.engine')}</p>}
        <p className="trust-note content-notice">
          <span className="trust-icon" aria-hidden="true">✓</span>
          <span>{t('onboarding.disclaimer')}</span>
        </p>
        <button className="button button-primary form-submit" type="submit" disabled={submitting}>
          {submitting ? t('property.fetching') : t('property.calculate')}
        </button>
      </form>
    </section>
  )
}
