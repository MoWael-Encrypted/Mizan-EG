import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Timestamp, getFirestore, type DocumentData, type Firestore } from 'firebase-admin/firestore'
import { geohashForLocation } from 'geofire-common'
import { buildDedupKey, isValidEgyptCoordinate } from '../src/engine/quality'
import { convertAreaToM2, hasPersonalData } from '../src/engine/dataDictionary'
import type { ComparableListing } from '../src/engine/types'
import { initFirebaseAdmin, readArg, resolveProjectId } from './provision-lib'

export type MigrationChangeType =
  | 'defaulted_fields'
  | 'converted_area'
  | 'computed_dedup_key'
  | 'computed_quality_flags'
  | 'removed_personal_data'
  | 'added_geohash'

export interface MigrationResult {
  id: string
  changed: boolean
  changes: MigrationChangeType[]
  data: DocumentData
}

function asDate(value: unknown): Date | null {
  if (value instanceof Timestamp) return value.toDate()
  if (value instanceof Date) return value
  if (typeof value === 'string') {
    const parsed = new Date(value)
    return Number.isNaN(parsed.getTime()) ? null : parsed
  }
  return null
}

function removePersonalKeys(data: DocumentData): { data: DocumentData; removed: boolean } {
  const result: DocumentData = {}
  let removed = false
  for (const [key, value] of Object.entries(data)) {
    if (/(^|_)(advertiser|contact|phone|mobile|email|whatsapp)(_|$)/i.test(key)) {
      removed = true
      continue
    }
    result[key] = value
  }
  return { data: result, removed }
}

export function normalizeLegacyListing(id: string, input: DocumentData): MigrationResult {
  const personalCheck = hasPersonalData(input)
  const stripped = removePersonalKeys(input)
  const data: DocumentData = { ...stripped.data }
  const changes: MigrationChangeType[] = []

  const areaUnit = data.areaUnit === 'feddan' || data.areaUnit === 'qirat' ? data.areaUnit : 'm2'
  if (areaUnit !== data.areaUnit) changes.push('defaulted_fields')
  if (areaUnit !== 'm2') changes.push('converted_area')
  if (typeof data.area === 'number' && areaUnit !== 'm2') data.area = convertAreaToM2(data.area, areaUnit)
  data.areaUnit = 'm2'
  if (!data.currency) { data.currency = 'EGP'; changes.push('defaulted_fields') }
  if (!data.status) { data.status = 'unknown'; changes.push('defaulted_fields') }
  if (!data.paymentType) { data.paymentType = 'cash'; changes.push('defaulted_fields') }
  if (!data.coordAccuracy) { data.coordAccuracy = 'street'; changes.push('defaulted_fields') }
  if (!data.collectionMethod) { data.collectionMethod = 'manual'; changes.push('defaulted_fields') }
  if (typeof data.isSynthetic !== 'boolean') { data.isSynthetic = false; changes.push('defaulted_fields') }
  if (!data.sourceType) { data.sourceType = 'ad'; changes.push('defaulted_fields') }
  if (typeof data.sourceTermsChecked !== 'boolean') { data.sourceTermsChecked = false; changes.push('defaulted_fields') }
  const observedAt = asDate(data.observedAt)
  if (observedAt) data.observedAt = Timestamp.fromDate(observedAt)
  if (data.transactionDate) {
    const transactionDate = asDate(data.transactionDate)
    data.transactionDate = transactionDate ? Timestamp.fromDate(transactionDate) : null
  } else data.transactionDate = null
  const lat = Number(data.lat)
  const lng = Number(data.lng)
  if (!data.dedupKey && data.type && data.deal && typeof data.area === 'number' && typeof data.price === 'number') {
    data.dedupKey = buildDedupKey({ deal: data.deal, type: data.type, area: data.area, price: data.price, lat, lng })
    changes.push('computed_dedup_key')
  }
  if (!Array.isArray(data.qualityFlags)) {
    data.qualityFlags = []
    changes.push('computed_quality_flags')
  }
  if (data.sourceTermsChecked === false && !data.qualityFlags.includes('terms_unchecked')) {
    data.qualityFlags = [...data.qualityFlags, 'terms_unchecked']
    changes.push('computed_quality_flags')
  }
  if (isValidEgyptCoordinate(lat, lng) && !data.geohash) {
    data.geohash = geohashForLocation([lat, lng])
    changes.push('added_geohash')
  }
  if (stripped.removed || personalCheck) changes.push('removed_personal_data')
  const before = JSON.stringify(input, (_, value) => value instanceof Timestamp ? value.toDate().toISOString() : value)
  const after = JSON.stringify(data, (_, value) => value instanceof Timestamp ? value.toDate().toISOString() : value)
  return { id, changed: before !== after, changes: [...new Set(changes)], data }
}

export async function migrateListings(
  db: Firestore,
  options: { apply: boolean; backupDir?: string },
): Promise<{ results: MigrationResult[]; reads: number; writes: number; backupPath?: string }> {
  const snapshot = await db.collection('listings').get()
  const results = snapshot.docs.map((item) => normalizeLegacyListing(item.id, item.data()))
  let backupPath: string | undefined
  if (options.apply) {
    const path = options.backupDir ?? join(process.cwd(), 'backups', `migration-${new Date().toISOString().replaceAll(':', '-')}`)
    await mkdir(path, { recursive: true })
    await writeFile(join(path, 'listings.json'), JSON.stringify(snapshot.docs.map((item) => ({ id: item.id, data: item.data() })), null, 2), 'utf8')
    backupPath = path
    let batch = db.batch()
    let count = 0
    for (const result of results.filter((item) => item.changed)) {
      batch.set(db.collection('listings').doc(result.id), result.data, { merge: true })
      count += 1
      if (count === 350) { await batch.commit(); batch = db.batch(); count = 0 }
    }
    if (count > 0) await batch.commit()
  }
  return { results, reads: snapshot.size, writes: results.filter((item) => item.changed).length, backupPath }
}

function printReport(result: Awaited<ReturnType<typeof migrateListings>>, apply: boolean): void {
  const counts = new Map<string, number>()
  for (const item of result.results) for (const change of item.changes) counts.set(change, (counts.get(change) ?? 0) + 1)
  console.log(`Migration mode: ${apply ? 'APPLY' : 'DRY-RUN'}`)
  console.log(`Listings read: ${result.reads}`)
  console.log(`Estimated Firestore reads: ${result.reads}`)
  console.log(`Estimated Firestore writes: ${apply ? result.writes : result.writes}`)
  console.log('Change counts:')
  for (const [change, count] of counts) console.log(`  ${change}: ${count}`)
  if (result.backupPath) console.log(`Backup path: ${result.backupPath}`)
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2)
  const apply = argv.includes('--apply')
  const projectId = resolveProjectId(argv)
  initFirebaseAdmin(projectId, readArg(argv, '--service-account'))
  const result = await migrateListings(getFirestore(), { apply })
  printReport(result, apply)
  if (!apply) console.log('No data was written. Pass --apply only after reviewing this report.')
}

if (process.argv[1]?.endsWith('migrate-data.ts')) void main().catch((error: unknown) => { console.error(error); process.exitCode = 1 })
