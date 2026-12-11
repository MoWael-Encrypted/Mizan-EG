import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
import { collection, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore'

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
})
