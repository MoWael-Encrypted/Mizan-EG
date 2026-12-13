import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFirestoreApiStore } from '../api/firestoreStore'
import type { SubjectProperty } from '../engine/types'
import { clearCellCache } from './cellCache'
import { loadListings } from './valuation'

type Row = Record<string, unknown> & { id: string }
type Constraint =
  | { kind: 'where'; field: string; op: string; value: unknown }
  | { kind: 'startAfter'; id: string }
  | { kind: 'limit'; count: number }
  | { kind: 'orderBy' }

const rows = vi.hoisted(() => [] as Row[])

// A small in-memory stand-in for a Firestore query: filter, order by geohash, page.
function run(constraints: Constraint[]) {
  let result = [...rows].sort((a, b) => String(a.geohash).localeCompare(String(b.geohash)))
  // As in Firestore, the limit applies last, whatever order the calls were made in.
  const ordered = [...constraints].sort((a, b) => Number(a.kind === 'limit') - Number(b.kind === 'limit'))
  for (const item of ordered) {
    if (item.kind === 'where') {
      result = result.filter((row) => {
        const actual = String(row[item.field])
        if (item.op === '>=') return actual >= String(item.value)
        if (item.op === '<=') return actual <= String(item.value)
        return actual === item.value
      })
    }
    if (item.kind === 'startAfter') {
      result = result.slice(result.findIndex((row) => row.id === item.id) + 1)
    }
    if (item.kind === 'limit') result = result.slice(0, item.count)
  }
  return { docs: result.map((row) => ({ id: row.id, data: () => row })) }
}

vi.mock('../lib/firebase', () => ({ db: {} }))

vi.mock('firebase/firestore', async (importOriginal) => ({
  ...(await importOriginal<typeof import('firebase/firestore')>()),
  collection: () => ({}),
  query: (_: unknown, ...constraints: Constraint[]) => constraints,
  where: (field: string, op: string, value: unknown) => ({ kind: 'where', field, op, value }),
  orderBy: () => ({ kind: 'orderBy' }),
  startAfter: (doc: { id: string }) => ({ kind: 'startAfter', id: doc.id }),
  limit: (count: number) => ({ kind: 'limit', count }),
  getDocs: async (constraints: Constraint[]) => run(constraints),
}))

function adminQuery(constraints: Constraint[]) {
  const add = (item: Constraint) => adminQuery([...constraints, item])
  return {
    where: (field: string, op: string, value: unknown) => add({ kind: 'where', field, op, value }),
    orderBy: () => add({ kind: 'orderBy' }),
    startAfter: (doc: { id: string }) => add({ kind: 'startAfter', id: doc.id }),
    limit: (count: number) => add({ kind: 'limit', count }),
    get: async () => run(constraints),
  }
}

const subject: SubjectProperty = {
  type: 'residential',
  usage: 'residential',
  deal: 'sale',
  buildingType: 'apartment',
  area: 150,
  lat: 30.012,
  lng: 31.491,
  attributes: {},
}

async function seed(prefix: string, count: number, overrides: Record<string, unknown>) {
  const { Timestamp } = await import('firebase/firestore')
  const { geohashForLocation } = await import('geofire-common')
  for (let index = 0; index < count; index += 1) {
    rows.push({
      id: `${prefix}-${index}`,
      type: 'residential',
      usage: 'residential',
      deal: 'sale',
      buildingType: 'apartment',
      price: 3_000_000,
      currency: 'EGP',
      priceType: 'asking',
      paymentType: 'cash',
      area: 150,
      areaUnit: 'm2',
      status: 'available',
      dedupKey: `${prefix}-${index}`,
      lat: subject.lat,
      lng: subject.lng,
      geohash: geohashForLocation([subject.lat, subject.lng]),
      observedAt: Timestamp.fromDate(new Date('2026-11-01')),
      sourceType: 'ad',
      sourceName: 'test',
      sourceUrl: 'test',
      collectionMethod: 'synthetic',
      sourceTermsChecked: true,
      isSynthetic: true,
      coordAccuracy: 'street',
      ...overrides,
    })
  }
}

describe('nearby listing search', () => {
  beforeEach(async () => {
    rows.length = 0
    clearCellCache()
    // More unrelated listings than one page, sorting ahead of the matching ones.
    await seed('other', 600, { type: 'land', usage: 'mixed', buildingType: 'vacantLand' })
    await seed('match', 1_200, {})
  })

  it('returns every matching listing in the web app', async () => {
    const { listings: found } = await loadListings(subject, 120)
    expect(found).toHaveLength(1_200)
    expect(found.every((listing) => listing.type === 'residential')).toBe(true)
  })

  it('returns every matching listing in the API', async () => {
    const store = createFirestoreApiStore({ collection: () => adminQuery([]) } as never)
    const found = await store.queryNearbyListings(subject.lat, subject.lng, 25_000, subject)
    expect(found).toHaveLength(1_200)
  })
})
