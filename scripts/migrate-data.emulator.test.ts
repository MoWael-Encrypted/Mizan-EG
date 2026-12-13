import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { initializeApp, deleteApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { migrateListings } from './migrate-data'

const app = initializeApp({ projectId: 'demo-mizan-migration' })
const db = getFirestore(app)

describe('data migration on the emulator', () => {
  beforeEach(async () => {
    const snapshot = await db.collection('listings').get()
    const batch = db.batch()
    snapshot.docs.forEach((item) => batch.delete(item.ref))
    await batch.commit()
  })

  it('converts old-format listings idempotently', async () => {
    await db.collection('listings').doc('legacy-1').set({
      type: 'residential', usage: 'residential', deal: 'sale', buildingType: 'apartment',
      price: 4_200_000, priceType: 'transaction', area: 1, areaUnit: 'feddan',
      lat: 30, lng: 31, observedAt: '2026-12-01T00:00:00.000Z', sourceType: 'transaction',
      sourceName: 'Synthetic source', sourceUrl: 'https://example.invalid/source',
      sourceTermsChecked: true, advertiserPhone: '01000000000',
    })
    const first = await migrateListings(db, { apply: true, backupDir: '.firebase/test-migration-backup' })
    const afterFirst = (await db.collection('listings').doc('legacy-1').get()).data() ?? {}
    const second = await migrateListings(db, { apply: true, backupDir: '.firebase/test-migration-backup-2' })
    const afterSecond = (await db.collection('listings').doc('legacy-1').get()).data() ?? {}
    expect(first.writes).toBe(1)
    expect(afterFirst.area).toBe(4_200)
    expect(afterFirst.areaUnit).toBe('m2')
    expect(afterFirst.advertiserPhone).toBeUndefined()
    expect(second.writes).toBe(0)
    expect(afterSecond).toEqual(afterFirst)
  })
})

afterAll(async () => { await deleteApp(app) })
