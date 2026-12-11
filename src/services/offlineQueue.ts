import { doc, getDoc } from 'firebase/firestore'
import type { PropertyFormValues } from '../engine/propertySchema'
import { db } from '../lib/firebase'
import { createValuation } from './valuation'

const STORAGE_KEY = 'mizan.field.drafts.v1'

export interface FieldInspectionDraft {
  draftId: string
  targetValuationId?: string
  updatedAt: number
  values: PropertyFormValues
  queuedPhotoCount: number
  status: 'pending_sync' | 'synced' | 'skipped_approved'
  syncedValuationId?: string
}

export function readDraftQueue(): FieldInspectionDraft[] {
  if (typeof window === 'undefined' || !window.localStorage) return []
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? (parsed as FieldInspectionDraft[]) : []
  } catch {
    return []
  }
}

function writeDraftQueue(drafts: FieldInspectionDraft[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(drafts))
}

export function upsertOfflineDraft(draft: FieldInspectionDraft): FieldInspectionDraft[] {
  const current = readDraftQueue()
  const existingIndex = current.findIndex((item) => item.draftId === draft.draftId)
  if (existingIndex >= 0) {
    const existing = current[existingIndex]!
    // Last write wins for offline drafts
    if (draft.updatedAt >= existing.updatedAt) {
      current[existingIndex] = draft
    }
  } else {
    current.unshift(draft)
  }
  writeDraftQueue(current)
  return current
}

export function removeOfflineDraft(draftId: string): FieldInspectionDraft[] {
  const next = readDraftQueue().filter((item) => item.draftId !== draftId)
  writeDraftQueue(next)
  return next
}

export async function syncOfflineDrafts(
  userId: string,
  entity: string,
): Promise<{ syncedCount: number; skippedApprovedCount: number; drafts: FieldInspectionDraft[] }> {
  const drafts = readDraftQueue()
  let syncedCount = 0
  let skippedApprovedCount = 0

  for (let index = 0; index < drafts.length; index += 1) {
    const draft = drafts[index]
    if (!draft || draft.status !== 'pending_sync') continue

    if (draft.targetValuationId) {
      const snapshot = await getDoc(doc(db, 'valuations', draft.targetValuationId))
      if (snapshot.exists() && snapshot.data().status === 'approved') {
        drafts[index] = { ...draft, status: 'skipped_approved' }
        skippedApprovedCount += 1
        continue
      }
    }

    const valuationId = await createValuation(draft.values, userId, entity)
    drafts[index] = {
      ...draft,
      status: 'synced',
      syncedValuationId: valuationId,
    }
    syncedCount += 1
  }

  writeDraftQueue(drafts)
  return { syncedCount, skippedApprovedCount, drafts }
}
