import { doc, getDoc, increment, serverTimestamp, setDoc } from 'firebase/firestore'
import { db } from '../lib/firebase'

const dailyReadLimit = 50_000

export interface UsageSummary {
  date: string
  estimatedReads: number
  estimatedWrites: number
  valuationCount: number
  importCount: number
}

export interface UsageDelta {
  estimatedReads: number
  estimatedWrites: number
  kind: 'valuation' | 'import'
}

function dateKey(date = new Date()): string {
  return date.toISOString().slice(0, 10)
}

export async function recordUsage(delta: UsageDelta): Promise<void> {
  const key = dateKey()
  await setDoc(
    doc(db, 'usage', key),
    {
      estimatedReads: increment(Math.max(0, Math.round(delta.estimatedReads))),
      estimatedWrites: increment(Math.max(0, Math.round(delta.estimatedWrites))),
      valuationCount: increment(delta.kind === 'valuation' ? 1 : 0),
      importCount: increment(delta.kind === 'import' ? 1 : 0),
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  )
}

export async function loadTodayUsage(): Promise<UsageSummary> {
  const key = dateKey()
  const snapshot = await getDoc(doc(db, 'usage', key))
  const data = snapshot.data() ?? {}
  return {
    date: key,
    estimatedReads: typeof data.estimatedReads === 'number' ? data.estimatedReads : 0,
    estimatedWrites: typeof data.estimatedWrites === 'number' ? data.estimatedWrites : 0,
    valuationCount: typeof data.valuationCount === 'number' ? data.valuationCount : 0,
    importCount: typeof data.importCount === 'number' ? data.importCount : 0,
  }
}

export function isHeavyActionBlocked(usage: UsageSummary): boolean {
  return usage.estimatedReads >= dailyReadLimit * 0.8
}

export function estimateValuationReads(cellsRead: number, listingsPerQuery: number): number {
  return Math.max(0, Math.round(cellsRead)) * Math.max(0, Math.round(listingsPerQuery)) + 2
}

export const estimatedDailyReadLimit = dailyReadLimit
