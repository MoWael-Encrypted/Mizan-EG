import { beforeEach, describe, expect, it } from 'vitest'
import { stripPersonalIdentifiers, parseAdTextFallback } from './ai'
import {
  readDraftQueue,
  removeOfflineDraft,
  upsertOfflineDraft,
  type FieldInspectionDraft,
} from './offlineQueue'
import type { PropertyFormValues } from '../engine/propertySchema'

const sampleValues: PropertyFormValues = {
  governorate: 'Cairo',
  district: '5th Settlement',
  street: '90th St',
  lat: 30.012,
  lng: 31.491,
  area: 140,
  type: 'residential',
  buildingType: 'apartment',
  usage: 'residential',
  floor: 'mid',
  finishing: 'finished',
  view: 'street',
  buildingAge: 'new',
  condition: 'good',
  metroProximity: 'far',
  amenities: [],
  attributes: {},
}

describe('offline field draft queue & AI privacy guards', () => {
  beforeEach(() => {
    const store = new Map<string, string>()
    Object.defineProperty(globalThis, 'window', {
      value: {
        localStorage: {
          getItem: (key: string) => store.get(key) ?? null,
          setItem: (key: string, val: string) => store.set(key, val),
        },
      },
      configurable: true,
    })
  })

  it('uses last-write-wins when updating offline drafts', () => {
    const older: FieldInspectionDraft = {
      draftId: 'draft-1',
      updatedAt: 1000,
      values: { ...sampleValues, area: 120 },
      queuedPhotoCount: 1,
      status: 'pending_sync',
    }
    const newer: FieldInspectionDraft = {
      draftId: 'draft-1',
      updatedAt: 2000,
      values: { ...sampleValues, area: 155 },
      queuedPhotoCount: 2,
      status: 'pending_sync',
    }

    upsertOfflineDraft(older)
    upsertOfflineDraft(newer)
    upsertOfflineDraft({ ...older, values: { ...sampleValues, area: 99 } })

    const queue = readDraftQueue()
    expect(queue).toHaveLength(1)
    expect(queue[0]?.values.area).toBe(155)
    expect(removeOfflineDraft('draft-1')).toHaveLength(0)
  })

  it('strips advertiser phone numbers and emails from ad text before parsing', () => {
    const raw = 'شقة للبيع 160 متر في التجمع الخامس بسعر 3.2 مليون للتواصل 01012345678 owner@example.com'
    const clean = stripPersonalIdentifiers(raw)
    expect(clean).not.toContain('01012345678')
    expect(clean).not.toContain('owner@example.com')

    const parsed = parseAdTextFallback(raw)
    expect(parsed?.deal).toBe('sale')
    expect(parsed?.area).toBe(160)
    expect(parsed?.price).toBe(3_200_000)
  })
})
