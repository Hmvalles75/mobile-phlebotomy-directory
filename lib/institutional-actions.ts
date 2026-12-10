'use server'

import { prisma } from '@/lib/prisma'
import { verifyAdminSession } from '@/lib/admin-auth'
import { logClientAuthEvent } from '@/lib/client-auth'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import type { OrderStatus } from '@prisma/client'
import { isListedProvider } from '@/lib/providerAvailability'

async function requireAdmin() {
  const ok = await verifyAdminSession()
  // The admin login page lives at /admin (inline form, not a separate
  // /admin/login route). Don't change this without also adding the page.
  if (!ok) redirect('/admin')
}

// IP + user-agent of the admin performing an action, for the audit trail.
// Admin auth is a single shared credential (no per-admin identity), so the
// actor is always "admin" — IP/UA is the most attribution we can record.
async function adminReqCtx(): Promise<{ ip: string | null; userAgent: string | null }> {
  const h = await headers()
  const ip = (h.get('x-forwarded-for')?.split(',')[0].trim()) || h.get('x-real-ip') || null
  return { ip, userAgent: h.get('user-agent') }
}

// ────────────────────────────────────────────────────────────────────
// Clients
// ────────────────────────────────────────────────────────────────────
export async function createClient(formData: FormData) {
  await requireAdmin()
  const name = String(formData.get('name') || '').trim()
  const contactEmail = String(formData.get('contactEmail') || '').trim()
  const ccEmails = String(formData.get('ccEmails') || '').trim() || null
  const notes = String(formData.get('notes') || '').trim() || null
  if (!name || !contactEmail) throw new Error('name and contactEmail are required')

  const clientShipsKit = String(formData.get('clientShipsKit') || '') === 'on'

  const client = await prisma.institutionalClient.create({
    data: { name, contactEmail, ccEmails, notes, clientShipsKit },
  })
  revalidatePath('/admin/institutional/clients')
  redirect(`/admin/institutional/clients/${client.id}`)
}

export async function setClientShipsKit(formData: FormData) {
  await requireAdmin()
  const clientId = String(formData.get('clientId') || '')
  const clientShipsKit = String(formData.get('clientShipsKit') || '') === 'true'
  if (!clientId) throw new Error('clientId required')
  await prisma.institutionalClient.update({ where: { id: clientId }, data: { clientShipsKit } })
  revalidatePath(`/admin/institutional/clients/${clientId}`)
}

// ────────────────────────────────────────────────────────────────────
// Orders
// ────────────────────────────────────────────────────────────────────
export async function createOrder(formData: FormData) {
  await requireAdmin()
  const clientId = String(formData.get('clientId') || '')
  if (!clientId) throw new Error('clientId required')

  const data: any = {
    clientId,
    patientName: String(formData.get('patientName') || '').trim(),
    patientContactName: String(formData.get('patientContactName') || '').trim() || null,
    patientPhone: String(formData.get('patientPhone') || '').trim(),
    patientEmail: String(formData.get('patientEmail') || '').trim() || null,
    patientAddress: String(formData.get('patientAddress') || '').trim(),
    patientCity: String(formData.get('patientCity') || '').trim(),
    patientState: String(formData.get('patientState') || '').trim().toUpperCase(),
    patientZip: String(formData.get('patientZip') || '').trim(),
    patientNotes: String(formData.get('patientNotes') || '').trim() || null,
    protocolNotes: String(formData.get('protocolNotes') || '').trim() || null,
    clientRate: String(formData.get('clientRate') || '0'),
  }
  // Required fields
  for (const k of ['patientName', 'patientPhone', 'patientAddress', 'patientCity', 'patientState', 'patientZip']) {
    if (!data[k]) throw new Error(`${k} required`)
  }

  const order = await prisma.institutionalOrder.create({ data })
  revalidatePath(`/admin/institutional/clients/${clientId}`)
  redirect(`/admin/institutional/orders/${order.id}`)
}

// Generic field update — used by inline edits on the order detail page.
// Accepts any subset of editable fields; ignores anything else.
export async function updateOrder(orderId: string, formData: FormData) {
  await requireAdmin()
  const allowed = new Set([
    'patientName', 'patientContactName', 'patientPhone', 'patientEmail',
    'patientAddress', 'patientCity', 'patientState', 'patientZip',
    'patientNotes', 'protocolNotes',
    'caregiverName', 'caregiverPhone', 'accommodations',
    'clientRate', 'providerRate',
    'assignedProviderId',
    'status',
    'fedexTrackingNum',
  ])
  const data: any = {}
  for (const [k, v] of formData.entries()) {
    if (!allowed.has(k)) continue
    const s = String(v).trim()
    if (k === 'clientRate' || k === 'providerRate') {
      data[k] = s === '' ? null : s
    } else if (k === 'assignedProviderId') {
      data[k] = s === '' ? null : s
    } else {
      data[k] = s === '' ? null : s
    }
  }
  if (data.assignedProviderId && !(await isListedProvider(data.assignedProviderId))) {
    throw new Error('Provider is unavailable for assignment')
  }
  await prisma.institutionalOrder.update({ where: { id: orderId }, data })
  revalidatePath(`/admin/institutional/orders/${orderId}`)
}

// "Set to now" action — sets one timestamp field to the current time.
// Field name comes from the form's "field" input.
export async function setTimestampNow(orderId: string, formData: FormData) {
  await requireAdmin()
  const field = String(formData.get('field') || '')
  const allowed = new Set(['kitShippedAt', 'kitReceivedAt', 'scheduledAt', 'drawCompletedAt', 'fedexDroppedAt'])
  if (!allowed.has(field)) throw new Error(`field "${field}" not allowed`)
  await prisma.institutionalOrder.update({
    where: { id: orderId },
    data: { [field]: new Date() },
  })
  revalidatePath(`/admin/institutional/orders/${orderId}`)
}

// Set a timeline timestamp to a specific datetime — used for backdating
// historical events (e.g. recording the actual ship date a few days
// after it happened). Form provides `field` + `value` (datetime-local
// string from <input type="datetime-local">).
export async function setTimestampValue(orderId: string, formData: FormData) {
  await requireAdmin()
  const field = String(formData.get('field') || '')
  const raw = String(formData.get('value') || '')
  const allowed = new Set(['kitShippedAt', 'kitReceivedAt', 'scheduledAt', 'drawCompletedAt', 'fedexDroppedAt'])
  if (!allowed.has(field)) throw new Error(`field "${field}" not allowed`)
  // Empty string → clear (keep clear-button behavior consistent)
  const value = raw ? new Date(raw) : null
  await prisma.institutionalOrder.update({
    where: { id: orderId },
    data: { [field]: value },
  })
  revalidatePath(`/admin/institutional/orders/${orderId}`)
}

export async function clearTimestamp(orderId: string, formData: FormData) {
  await requireAdmin()
  const field = String(formData.get('field') || '')
  const allowed = new Set(['kitShippedAt', 'kitReceivedAt', 'scheduledAt', 'drawCompletedAt', 'fedexDroppedAt', 'scheduledFor'])
  if (!allowed.has(field)) throw new Error(`field "${field}" not allowed`)
  await prisma.institutionalOrder.update({
    where: { id: orderId },
    data: { [field]: null },
  })
  revalidatePath(`/admin/institutional/orders/${orderId}`)
}

// scheduledFor takes a date+time input from a datetime-local control.
export async function setScheduledFor(orderId: string, formData: FormData) {
  await requireAdmin()
  const raw = String(formData.get('scheduledFor') || '')
  const value = raw ? new Date(raw) : null
  await prisma.institutionalOrder.update({
    where: { id: orderId },
    data: { scheduledFor: value },
  })
  revalidatePath(`/admin/institutional/orders/${orderId}`)
}

export async function setStatus(orderId: string, formData: FormData) {
  await requireAdmin()
  const status = String(formData.get('status') || '') as OrderStatus
  await prisma.institutionalOrder.update({
    where: { id: orderId },
    data: { status },
  })
  revalidatePath(`/admin/institutional/orders/${orderId}`)
}

// ────────────────────────────────────────────────────────────────────
// Client portal users (magic-link identities). Admin-authorized only — you
// decide who at a client can log in and submit orders.
// ────────────────────────────────────────────────────────────────────
export async function createClientUser(formData: FormData) {
  await requireAdmin()
  const clientId = String(formData.get('clientId') || '')
  const email = String(formData.get('email') || '').trim().toLowerCase()
  const name = String(formData.get('name') || '').trim() || null
  if (!clientId) throw new Error('clientId required')
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('a valid email is required')

  // email is @unique across all clients — give a friendly error rather than a
  // Prisma constraint crash, and never let a user be created under two clients.
  const existing = await prisma.clientUser.findUnique({ where: { email } })
  if (existing) throw new Error('A portal user with that email already exists')

  const created = await prisma.clientUser.create({ data: { clientId, email, name } })
  // Granting portal access is audit-relevant under a BAA.
  const ctx = await adminReqCtx()
  await logClientAuthEvent('user_created', { clientUserId: created.id, email: created.email, ...ctx })
  revalidatePath(`/admin/institutional/clients/${clientId}`)
}

export async function setClientUserDisabled(formData: FormData) {
  await requireAdmin()
  const id = String(formData.get('id') || '')
  const clientId = String(formData.get('clientId') || '')
  const disabled = String(formData.get('disabled') || '') === 'true'
  if (!id) throw new Error('id required')

  // Disabling also revokes any in-flight magic link (clear the pending token),
  // so a link already emailed can't still be used. We never hard-delete users —
  // disabling preserves the submittedByClientUser audit link on their orders.
  const updated = await prisma.clientUser.update({
    where: { id },
    data: { disabled, ...(disabled ? { magicToken: null, magicTokenExpiresAt: null } : {}) },
  })
  // Revoking/restoring portal access is audit-relevant under a BAA.
  const ctx = await adminReqCtx()
  await logClientAuthEvent(disabled ? 'user_disabled' : 'user_enabled', {
    clientUserId: updated.id, email: updated.email, ...ctx,
  })
  revalidatePath(`/admin/institutional/clients/${clientId}`)
}
