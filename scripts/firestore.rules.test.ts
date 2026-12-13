import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
import { collection, doc, getDoc, getDocs, increment, setDoc, updateDoc } from 'firebase/firestore'

let testEnvironment: RulesTestEnvironment

beforeAll(async () => {
  testEnvironment = await initializeTestEnvironment({
    projectId: 'demo-mizan',
    firestore: {
      rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'),
    },
  })
})

beforeEach(async () => {
  await testEnvironment.clearFirestore()
})

afterAll(async () => {
  await testEnvironment.cleanup()
})

describe('Firestore security rules', () => {
  it('denies access to market data without authentication', async () => {
    const database = testEnvironment.unauthenticatedContext().firestore()
    await assertFails(getDoc(doc(database, 'listings', 'sample')))
  })

  it('allows authenticated roles to read market data', async () => {
    await testEnvironment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'listings', 'sample'), { price: 100 })
    })

    const officerDatabase = testEnvironment
      .authenticatedContext('officer-user', { role: 'officer' })
      .firestore()
    const adminDatabase = testEnvironment
      .authenticatedContext('admin-user', { role: 'admin' })
      .firestore()

    await assertSucceeds(getDoc(doc(officerDatabase, 'listings', 'sample')))
    await assertSucceeds(getDoc(doc(adminDatabase, 'listings', 'sample')))
  })

  it('lets a user accept the disclaimer but never edit their role', async () => {
    await testEnvironment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'users', 'officer-user'), {
        name: 'Demo Officer',
        entity: 'Demo Authority',
      })
    })

    const database = testEnvironment
      .authenticatedContext('officer-user', { role: 'officer' })
      .firestore()
    const profileRef = doc(database, 'users', 'officer-user')

    await assertSucceeds(
      updateDoc(profileRef, { disclaimerAcceptedAt: new Date() }),
    )
    await assertFails(updateDoc(profileRef, { role: 'admin' }))
  })

  it('allows public verification by token but prevents listing tokens', async () => {
    await testEnvironment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'verifications', 'public-token'), {
        status: 'approved',
        date: new Date(),
        value: 100,
      })
    })

    const database = testEnvironment.unauthenticatedContext().firestore()
    await assertSucceeds(getDoc(doc(database, 'verifications', 'public-token')))
    await assertFails(getDocs(collection(database, 'verifications')))
  })

  it('restricts valuations to their owning entity', async () => {
    await testEnvironment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'valuations', 'entity-a-valuation'), {
        createdBy: 'officer-a',
        entity: 'Entity A',
        status: 'draft',
      })
    })

    const sameEntityExpert = testEnvironment
      .authenticatedContext('expert-a', { role: 'expert', entity: 'Entity A' })
      .firestore()
    const otherEntityExpert = testEnvironment
      .authenticatedContext('expert-b', { role: 'expert', entity: 'Entity B' })
      .firestore()

    await assertSucceeds(getDoc(doc(sameEntityExpert, 'valuations', 'entity-a-valuation')))
    await assertFails(getDoc(doc(otherEntityExpert, 'valuations', 'entity-a-valuation')))
  })

  it('requires source terms to be checked before listing creation', async () => {
    const database = testEnvironment
      .authenticatedContext('officer-a', { role: 'officer', entity: 'Entity A' })
      .firestore()

    await assertFails(
      setDoc(doc(database, 'listings', 'unchecked'), { sourceTermsChecked: false }),
    )
    await assertSucceeds(
      setDoc(doc(database, 'listings', 'checked'), { sourceTermsChecked: true }),
    )
  })

  it('allows daily usage counters for authenticated roles but not unauthenticated users', async () => {
    const unauthenticated = testEnvironment.unauthenticatedContext().firestore()
    await assertFails(
      setDoc(doc(unauthenticated, 'usage', '2026-12-13'), {
        estimatedReads: 1,
        estimatedWrites: 1,
        valuationCount: 1,
        importCount: 0,
      }),
    )

    const officer = testEnvironment
      .authenticatedContext('officer-a', { role: 'officer', entity: 'Entity A' })
      .firestore()
    const admin = testEnvironment
      .authenticatedContext('admin-a', { role: 'admin', entity: 'Entity A' })
      .firestore()
    const usageRef = doc(officer, 'usage', '2026-12-13')
    await assertSucceeds(setDoc(usageRef, {
      estimatedReads: 120,
      estimatedWrites: 2,
      valuationCount: 1,
      importCount: 0,
    }))
    await assertSucceeds(updateDoc(usageRef, { estimatedReads: increment(120) }))
    await assertSucceeds(getDoc(doc(admin, 'usage', '2026-12-13')))
    await assertFails(updateDoc(usageRef, { estimatedReads: 1, unexpected: true }))
  })

  it('allows officer to submit draft, expert to approve and audit, and keeps approved immutable', async () => {
    await testEnvironment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'valuations', 'val-1'), {
        createdBy: 'officer-a',
        entity: 'Entity A',
        status: 'draft',
      })
    })

    const officerDb = testEnvironment
      .authenticatedContext('officer-a', { role: 'officer', entity: 'Entity A' })
      .firestore()
    const expertDb = testEnvironment
      .authenticatedContext('expert-a', { role: 'expert', entity: 'Entity A' })
      .firestore()

    // Officer cannot approve, only submit draft -> in_review
    await assertFails(
      updateDoc(doc(officerDb, 'valuations', 'val-1'), { status: 'approved' }),
    )
    await assertSucceeds(
      updateDoc(doc(officerDb, 'valuations', 'val-1'), {
        status: 'in_review',
        submittedAt: new Date(),
      }),
    )
    await assertSucceeds(
      setDoc(doc(officerDb, 'valuations', 'val-1', 'audit', 'aud-1'), {
        action: 'submit_for_review',
        by: 'officer-a',
        at: new Date(),
      }),
    )

    // Expert can approve, append audit, and create verification token
    await assertSucceeds(
      setDoc(doc(expertDb, 'valuations', 'val-1', 'audit', 'aud-2'), {
        action: 'approve',
        by: 'expert-a',
        at: new Date(),
      }),
    )
    await assertSucceeds(
      updateDoc(doc(expertDb, 'valuations', 'val-1'), {
        status: 'approved',
        approvedAt: new Date(),
      }),
    )
    await assertSucceeds(
      setDoc(doc(expertDb, 'verifications', 'tok-1'), {
        status: 'approved',
        date: new Date(),
        value: 2500000,
      }),
    )

    // Approved valuation and audit entries are immutable
    await assertFails(
      updateDoc(doc(expertDb, 'valuations', 'val-1'), { status: 'rejected' }),
    )
    await assertFails(
      updateDoc(doc(expertDb, 'valuations', 'val-1', 'audit', 'aud-2'), {
        action: 'tampered',
      }),
    )
  })

  it('restricts API key hashes to admins only', async () => {
    const officerDb = testEnvironment
      .authenticatedContext('officer-a', { role: 'officer', entity: 'Entity A' })
      .firestore()
    const adminDb = testEnvironment
      .authenticatedContext('admin-a', { role: 'admin', entity: 'Entity A' })
      .firestore()

    await assertFails(
      setDoc(doc(officerDb, 'apiKeys', 'hash-1'), { entity: 'Entity A' }),
    )
    await assertSucceeds(
      setDoc(doc(adminDb, 'apiKeys', 'hash-1'), {
        entity: 'Entity A',
        label: 'Integration key',
        rateLimitPerMinute: 60,
      }),
    )
    await assertFails(getDoc(doc(officerDb, 'apiKeys', 'hash-1')))
    await assertSucceeds(getDoc(doc(adminDb, 'apiKeys', 'hash-1')))
  })
})
