import {
  Timestamp,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  where,
  writeBatch,
  type QueryConstraint,
} from 'firebase/firestore'
import { z } from 'zod'
import { db } from '../lib/firebase'
import type { Role } from '../auth/roles'
import type { DualValuationCalculation } from '../engine/types'
import { serializeResult } from './valuation'

export type ValuationStatus = 'draft' | 'in_review' | 'approved' | 'rejected'

export interface ValuationOverride {
  marketValue?: number | null
  rentalValue?: number | null
  reason: string
  by: string
  byName?: string
  at: Date
}

export interface ValuationSummaryItem {
  id: string
  propertyId: string
  createdBy: string
  entity: string
  status: ValuationStatus
  propertyType: string
  governorate: string
  district: string
  area: number
  marketValueAmount: number | null
  monthlyRentAmount: number | null
  verificationToken?: string
  createdAt: Date | null
}

export interface AuditEntry {
  id: string
  action: string
  by: string
  byName?: string
  at: Date | null
  reason?: string
  before?: Record<string, unknown>
  after?: Record<string, unknown>
}

export interface VerificationSummary {
  status: string
  date: Date | null
  value: number
}

const verificationSchema = z.object({
  status: z.string(),
  date: z.instanceof(Timestamp).optional(),
  value: z.number(),
})

function extractDate(value: unknown): Date | null {
  if (value instanceof Timestamp) return value.toDate()
  if (value instanceof Date) return value
  if (typeof value === 'string') {
    const parsed = new Date(value)
    return Number.isNaN(parsed.getTime()) ? null : parsed
  }
  return null
}

function summaryFromDoc(id: string, data: Record<string, unknown>): ValuationSummaryItem {
  const input = (typeof data.input === 'object' && data.input !== null ? data.input : {}) as Record<string, unknown>
  const result = (typeof data.result === 'object' && data.result !== null ? data.result : {}) as Record<string, unknown>
  const market = (typeof result.marketValue === 'object' && result.marketValue !== null ? result.marketValue : {}) as Record<string, unknown>
  const override = (typeof data.override === 'object' && data.override !== null ? data.override : null) as Record<string, unknown> | null

  const marketValueAmount =
    typeof override?.marketValue === 'number'
      ? override.marketValue
      : market.status === 'success' && typeof market.value === 'number'
        ? market.value
        : null
  const monthlyRentAmount =
    typeof override?.rentalValue === 'number'
      ? override.rentalValue
      : typeof result.monthlyRentalValue === 'number'
        ? result.monthlyRentalValue
        : null

  return {
    id,
    propertyId: typeof data.propertyId === 'string' ? data.propertyId : '',
    createdBy: typeof data.createdBy === 'string' ? data.createdBy : '',
    entity: typeof data.entity === 'string' ? data.entity : '',
    status: (['draft', 'in_review', 'approved', 'rejected'].includes(String(data.status))
      ? data.status
      : 'draft') as ValuationStatus,
    propertyType: typeof input.type === 'string' ? input.type : 'residential',
    governorate: typeof input.governorate === 'string' ? input.governorate : '',
    district: typeof input.district === 'string' ? input.district : '',
    area: typeof input.area === 'number' ? input.area : 0,
    marketValueAmount,
    monthlyRentAmount,
    verificationToken: typeof data.verificationToken === 'string' ? data.verificationToken : undefined,
    createdAt: extractDate(data.createdAt),
  }
}

export async function listValuations(params: {
  entity: string
  role: Role
  uid: string
  status?: ValuationStatus
  propertyId?: string
  max?: number
}): Promise<ValuationSummaryItem[]> {
  const constraints: QueryConstraint[] = [where('entity', '==', params.entity)]
  if (params.role === 'officer') {
    constraints.push(where('createdBy', '==', params.uid))
  }
  if (params.status) {
    constraints.push(where('status', '==', params.status))
  }
  if (params.propertyId) {
    constraints.push(where('propertyId', '==', params.propertyId))
  }
  constraints.push(orderBy('createdAt', 'desc'))
  constraints.push(limit(params.max ?? 20))

  const snapshot = await getDocs(query(collection(db, 'valuations'), ...constraints))
  return snapshot.docs.map((docSnapshot) =>
    summaryFromDoc(docSnapshot.id, docSnapshot.data()),
  )
}

export async function loadAuditTrail(valuationId: string): Promise<AuditEntry[]> {
  const snapshot = await getDocs(
    query(
      collection(db, 'valuations', valuationId, 'audit'),
      orderBy('at', 'asc'),
      limit(50),
    ),
  )
  return snapshot.docs.map((docSnapshot) => {
    const data = docSnapshot.data()
    return {
      id: docSnapshot.id,
      action: typeof data.action === 'string' ? data.action : 'update',
      by: typeof data.by === 'string' ? data.by : '',
      byName: typeof data.byName === 'string' ? data.byName : undefined,
      at: extractDate(data.at),
      reason: typeof data.reason === 'string' ? data.reason : undefined,
      before:
        typeof data.before === 'object' && data.before !== null
          ? (data.before as Record<string, unknown>)
          : undefined,
      after:
        typeof data.after === 'object' && data.after !== null
          ? (data.after as Record<string, unknown>)
          : undefined,
    }
  })
}

export async function submitValuationForReview(
  valuationId: string,
  userId: string,
  userName: string,
): Promise<void> {
  const batch = writeBatch(db)
  const valuationRef = doc(db, 'valuations', valuationId)
  const auditRef = doc(collection(db, 'valuations', valuationId, 'audit'))

  batch.update(valuationRef, {
    status: 'in_review',
    submittedAt: serverTimestamp(),
  })
  batch.set(auditRef, {
    action: 'submit_for_review',
    by: userId,
    byName: userName,
    at: serverTimestamp(),
    before: { status: 'draft' },
    after: { status: 'in_review' },
  })
  await batch.commit()
}

export async function saveCommitteeExclusions(
  valuationId: string,
  expertId: string,
  expertName: string,
  params: {
    excludedMarketIds: string[]
    excludedRentalIds: string[]
    result: DualValuationCalculation
    beforeMarketValue: number | null
    beforeRentalValue: number | null
  },
): Promise<void> {
  const batch = writeBatch(db)
  const valuationRef = doc(db, 'valuations', valuationId)
  const auditRef = doc(collection(db, 'valuations', valuationId, 'audit'))

  const afterMarket =
    params.result.marketValue.status === 'success' ? params.result.marketValue.value : null
  const afterRental = params.result.monthlyRentalValue

  batch.update(valuationRef, {
    excludedMarketComparableIds: params.excludedMarketIds,
    excludedRentalComparableIds: params.excludedRentalIds,
    result: serializeResult(params.result),
  })
  batch.set(auditRef, {
    action: 'update_comparables',
    by: expertId,
    byName: expertName,
    at: serverTimestamp(),
    before: {
      marketValue: params.beforeMarketValue,
      monthlyRentalValue: params.beforeRentalValue,
    },
    after: {
      marketValue: afterMarket,
      monthlyRentalValue: afterRental,
      excludedMarketCount: params.excludedMarketIds.length,
      excludedRentalCount: params.excludedRentalIds.length,
    },
  })
  await batch.commit()
}

function generateVerificationToken(): string {
  const randomBytes = new Uint8Array(12)
  crypto.getRandomValues(randomBytes)
  const hex = Array.from(randomBytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `mzn-${hex}`
}

export async function approveValuation(
  valuationId: string,
  expertId: string,
  expertName: string,
  params: {
    excludedMarketIds: string[]
    excludedRentalIds: string[]
    result: DualValuationCalculation
    overrideMarketValue?: number | null
    overrideRentalValue?: number | null
    overrideReason?: string
    beforeStatus: ValuationStatus
  },
): Promise<string> {
  const hasOverride =
    (typeof params.overrideMarketValue === 'number' && params.overrideMarketValue > 0) ||
    (typeof params.overrideRentalValue === 'number' && params.overrideRentalValue > 0)
  if (hasOverride && (!params.overrideReason || params.overrideReason.trim().length < 3)) {
    throw new Error('Override reason is required.')
  }

  const computedMarket =
    params.result.marketValue.status === 'success' ? params.result.marketValue.value : null
  const finalMarketValue =
    typeof params.overrideMarketValue === 'number' && params.overrideMarketValue > 0
      ? params.overrideMarketValue
      : computedMarket ?? params.result.monthlyRentalValue ?? 0

  const token = generateVerificationToken()
  const batch = writeBatch(db)
  const valuationRef = doc(db, 'valuations', valuationId)
  const auditRef = doc(collection(db, 'valuations', valuationId, 'audit'))
  const verificationRef = doc(db, 'verifications', token)

  batch.update(valuationRef, {
    status: 'approved',
    approvedAt: serverTimestamp(),
    approvedBy: expertId,
    approvedByName: expertName,
    verificationToken: token,
    excludedMarketComparableIds: params.excludedMarketIds,
    excludedRentalComparableIds: params.excludedRentalIds,
    result: serializeResult(params.result),
    ...(hasOverride
      ? {
          override: {
            marketValue: params.overrideMarketValue ?? null,
            rentalValue: params.overrideRentalValue ?? null,
            reason: params.overrideReason?.trim() ?? '',
            by: expertId,
            byName: expertName,
            at: serverTimestamp(),
          },
        }
      : {}),
  })

  batch.set(auditRef, {
    action: hasOverride ? 'override_and_approve' : 'approve',
    by: expertId,
    byName: expertName,
    at: serverTimestamp(),
    ...(hasOverride ? { reason: params.overrideReason?.trim() } : {}),
    before: { status: params.beforeStatus },
    after: {
      status: 'approved',
      value: finalMarketValue,
      verificationToken: token,
    },
  })

  batch.set(verificationRef, {
    status: 'approved',
    date: serverTimestamp(),
    value: finalMarketValue,
  })

  await batch.commit()
  return token
}

export async function rejectValuation(
  valuationId: string,
  expertId: string,
  expertName: string,
  reason: string,
  beforeStatus: ValuationStatus,
): Promise<void> {
  if (reason.trim().length < 3) {
    throw new Error('Rejection reason is required.')
  }
  const batch = writeBatch(db)
  const valuationRef = doc(db, 'valuations', valuationId)
  const auditRef = doc(collection(db, 'valuations', valuationId, 'audit'))

  batch.update(valuationRef, {
    status: 'rejected',
    rejectedAt: serverTimestamp(),
    rejectedBy: expertId,
    rejectedByName: expertName,
    rejectedReason: reason.trim(),
  })
  batch.set(auditRef, {
    action: 'reject',
    by: expertId,
    byName: expertName,
    at: serverTimestamp(),
    reason: reason.trim(),
    before: { status: beforeStatus },
    after: { status: 'rejected' },
  })
  await batch.commit()
}

export async function loadVerificationRecord(token: string): Promise<VerificationSummary | null> {
  const snapshot = await getDoc(doc(db, 'verifications', token))
  if (!snapshot.exists()) return null
  const parsed = verificationSchema.safeParse(snapshot.data())
  if (!parsed.success) return null
  return {
    status: parsed.data.status,
    date: parsed.data.date?.toDate() ?? null,
    value: parsed.data.value,
  }
}

export async function loadPropertyRecord(propertyId: string): Promise<Record<string, unknown> | null> {
  const snapshot = await getDoc(doc(db, 'properties', propertyId))
  if (!snapshot.exists()) return null
  return snapshot.data()
}
