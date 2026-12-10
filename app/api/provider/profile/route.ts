import { NextRequest, NextResponse } from 'next/server'
import { getSessionFromRequest } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { normalizeCityName, citySlug } from '@/lib/city-normalize'
import { runAsActor } from '@/lib/providerAudit'
import { emailAdmin } from '@/lib/adminEmail'
import { SITE_URL } from '@/lib/seo'

/** Public one-liner under the premium H1; also the JSON-LD description. */
const TAGLINE_MAX = 160

// GET - Fetch provider profile for editing
async function __GET(req: NextRequest) {
  try {
    const session = await getSessionFromRequest(req)

    if (!session) {
      return NextResponse.json(
        { ok: false, error: 'Not authenticated' },
        { status: 401 }
      )
    }

    const provider = await prisma.provider.findUnique({
      where: { id: session.providerId },
      select: {
        name: true,
        phone: true,
        email: true,
        notificationEmail: true,
        website: true,
        description: true,
        tagline: true,
        zipCodes: true,
        serviceZipCodes: true,
        excludedZipCodes: true,
        excludedStates: true,
        languages: true,
        primaryCity: true,
        services: {
          select: {
            service: {
              select: { id: true, name: true }
            }
          }
        }
      }
    })

    if (!provider) {
      return NextResponse.json(
        { ok: false, error: 'Provider not found' },
        { status: 404 }
      )
    }

    const allServices = await prisma.service.findMany({
      select: { id: true, name: true },
      orderBy: { name: 'asc' }
    })

    return NextResponse.json({
      ok: true,
      profile: {
        businessName: provider.name,
        phone: provider.phone || '',
        email: provider.email || '',
        notificationEmail: provider.notificationEmail || '',
        website: provider.website || '',
        description: provider.description || '',
        tagline: provider.tagline || '',
        zipCodes: provider.zipCodes || provider.serviceZipCodes || '',
        excludedZipCodes: provider.excludedZipCodes || '',
        excludedStates: provider.excludedStates || '',
        languages: provider.languages || '',
        primaryCity: provider.primaryCity || '',
      },
      services: provider.services.map(s => s.service),
      allServices
    })

  } catch (error: any) {
    console.error('[Profile GET] Error:', error)
    return NextResponse.json(
      { ok: false, error: 'Failed to fetch profile' },
      { status: 500 }
    )
  }
}

// POST - Update provider profile
async function __POST(req: NextRequest) {
  try {
    const session = await getSessionFromRequest(req)

    if (!session) {
      return NextResponse.json(
        { ok: false, error: 'Not authenticated' },
        { status: 401 }
      )
    }

    const body = await req.json()
    const { businessName, phone, notificationEmail, website, description, tagline, zipCodes, serviceIds, languages, primaryCity, excludedZipCodes, excludedStates } = body
    // Carve-outs (lib/providerCoverage.ts). Same token grammar as the ZIP list;
    // reject anything that would silently match nothing.
    const badZipToken = typeof excludedZipCodes === 'string'
      ? excludedZipCodes.split(/[,\n;]+/).map((t: string) => t.trim()).filter(Boolean).find((t: string) => !/^(\d{5}|\d{3,4}\*?|\d{5}\s*-\s*\d{5})$/.test(t))
      : undefined
    if (badZipToken) {
      return NextResponse.json({ ok: false, error: `"${badZipToken}" is not a ZIP code, a prefix like 112*, or a range like 10000-10499` }, { status: 400 })
    }
    const badState = typeof excludedStates === 'string'
      ? excludedStates.split(/[,\s;]+/).map((t: string) => t.trim()).filter(Boolean).find((t: string) => !/^[A-Za-z]{2}$/.test(t))
      : undefined
    if (badState) {
      return NextResponse.json({ ok: false, error: `"${badState}" is not a two-letter state code` }, { status: 400 })
    }

    // Validate required fields
    if (!businessName || businessName.trim().length === 0) {
      return NextResponse.json(
        { ok: false, error: 'Business name is required' },
        { status: 400 }
      )
    }

    if (businessName.length > 200) {
      return NextResponse.json(
        { ok: false, error: 'Business name must be under 200 characters' },
        { status: 400 }
      )
    }

    // Validate email if provided
    if (notificationEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(notificationEmail)) {
      return NextResponse.json(
        { ok: false, error: 'Invalid email address' },
        { status: 400 }
      )
    }

    // Tagline: one plain line under the public H1 and the JSON-LD description.
    if (tagline !== undefined && tagline !== null && typeof tagline !== 'string') {
      return NextResponse.json({ ok: false, error: 'Tagline must be text' }, { status: 400 })
    }
    const taglineClean = typeof tagline === 'string' ? tagline.replace(/\s+/g, ' ').trim() : undefined
    if (taglineClean && taglineClean.length > TAGLINE_MAX) {
      return NextResponse.json({ ok: false, error: `Tagline must be ${TAGLINE_MAX} characters or fewer` }, { status: 400 })
    }

    // Validate description length
    if (description && description.length > 2000) {
      return NextResponse.json(
        { ok: false, error: 'Description must be under 2000 characters' },
        { status: 400 }
      )
    }

    if (primaryCity && typeof primaryCity === 'string' && primaryCity.trim().length > 100) {
      return NextResponse.json(
        { ok: false, error: 'City name is too long' },
        { status: 400 }
      )
    }

    // Update provider profile
    const updateData: {
      name: string; phone: string | null; notificationEmail: string | null;
      website: string | null; description: string | null; tagline?: string | null; zipCodes: string | null;
      excludedZipCodes: string | null; excludedStates: string | null;
      languages: string | null; primaryCity?: string | null; primaryCitySlug?: string | null;
    } = {
      name: businessName.trim(),
      phone: phone?.trim() || null,
      notificationEmail: notificationEmail?.trim() || null,
      website: website?.trim() || null,
      description: description?.trim() || null,
      ...(taglineClean !== undefined ? { tagline: taglineClean || null } : {}),
      zipCodes: zipCodes?.trim() || null,
      excludedZipCodes: typeof excludedZipCodes === 'string' && excludedZipCodes.trim() ? excludedZipCodes.split(/[,\n;]+/).map((t: string) => t.trim()).filter(Boolean).join(', ') : null,
      excludedStates: typeof excludedStates === 'string' && excludedStates.trim() ? excludedStates.split(/[,\s;]+/).map((t: string) => t.trim().toUpperCase()).filter(Boolean).join(',') : null,
      languages: languages?.trim() || null,
    }

    // Primary city drives the public page header and the provider's city-page
    // association. Keep primaryCitySlug in sync with it (mirrors the admin
    // approval flow). Only touch it when a value is provided, so an empty submit
    // never wipes an existing city.
    if (typeof primaryCity === 'string' && primaryCity.trim()) {
      const normalizedCity = normalizeCityName(primaryCity.trim())
      updateData.primaryCity = normalizedCity
      updateData.primaryCitySlug = citySlug(normalizedCity)
    }

    // The tagline is public copy that carries the site's JSON-LD, so a change
    // is worth a glance: nine premium pages, no moderation queue, one email.
    const before = taglineClean !== undefined
      ? await prisma.provider.findUnique({ where: { id: session.providerId }, select: { tagline: true, slug: true, name: true } })
      : null

    await prisma.provider.update({
      where: { id: session.providerId },
      data: updateData,
    })

    if (before && (before.tagline || '') !== (taglineClean || '')) {
      emailAdmin(
        `Tagline changed: ${before.name.trim()}`,
        `${before.name.trim()} edited the tagline on their public page.

Before: ${before.tagline || '(none)'}
After:  ${taglineClean || '(cleared; the derived line shows instead)'}

${SITE_URL}/provider/${before.slug}`
      ).catch(err => console.error('[provider/profile] tagline notice failed:', err?.message || err))
    }

    // Update services if provided
    if (Array.isArray(serviceIds)) {
      await prisma.providerService.deleteMany({
        where: { providerId: session.providerId }
      })

      if (serviceIds.length > 0) {
        await prisma.providerService.createMany({
          data: serviceIds.map((serviceId: string) => ({
            providerId: session.providerId,
            serviceId
          }))
        })
      }
    }

    console.log(`[Profile] Provider ${session.providerId} updated their profile`)

    return NextResponse.json({
      ok: true,
      message: 'Profile updated successfully'
    })

  } catch (error: any) {
    console.error('[Profile POST] Error:', error)
    return NextResponse.json(
      { ok: false, error: 'Failed to update profile' },
      { status: 500 }
    )
  }
}

// Provider writes inside these handlers are attributed in provider_change_log. See lib/providerAudit.ts.
export const GET = (...args: Parameters<typeof __GET>) => runAsActor('provider', 'provider/profile', () => __GET(...args))
export const POST = (...args: Parameters<typeof __POST>) => runAsActor('provider', 'provider/profile', () => __POST(...args))
