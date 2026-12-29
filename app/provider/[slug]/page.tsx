import { Metadata } from 'next'
import { SITE_URL } from '@/lib/seo'
import { notFound } from 'next/navigation'
import Image from 'next/image'
import { getProviderBySlug, getAllProviders, type EnrichedProvider } from '@/lib/providers-db'
import { formatCoverageDisplay } from '@/lib/coverage-utils'
import { ProviderActions } from '@/components/ui/ProviderActions'
import { RatingBadge } from '@/components/ui/RatingBadge'
import { ProviderSchema } from '@/components/seo/ProviderSchema'
import { BreadcrumbSchema } from '@/components/seo/BreadcrumbSchema'
import { PremiumProviderSchema } from '@/components/seo/PremiumProviderSchema'
import { STATE_DATA } from '@/data/states-full'
import { cityByStateCity } from '@/data/cities-full'
import { isProviderNoindex } from '@/lib/providerIndexing'
import { CalmConnectOffer } from '@/components/ui/CalmConnectOffer'
import { ProviderImage } from '@/components/ui/ProviderImage'
import { ClaimBusinessButton } from '@/components/ui/ClaimBusinessButton'
import { ProviderCTASection } from '@/components/ui/ProviderCTASection'
import { ReportIssueButton } from '@/components/ui/ReportIssueButton'
import Link from 'next/link'
import { ProviderWebsiteLink } from '@/components/ui/ProviderWebsiteLink'
import { PhoneReveal } from '@/components/PhoneReveal'
import PremiumProviderPage from '@/components/provider/PremiumProviderPage'
import { getNearbyProviders, getServiceAreasCovered } from '@/lib/seo/internalLinks'
import ServiceAreaLinks from '@/components/seo/ServiceAreaLinks'
import NearbyProviders from '@/components/seo/NearbyProviders'
import { getZipInfo } from '@/lib/zip-geocode'
import { serviceHighlights } from '@/lib/providerServices'
import { prisma } from '@/lib/prisma'
import { buildProviderTitle, buildProviderDescription } from '@/lib/providerMeta'

interface PageProps {
  params: {
    slug: string
  }
}

/**
 * Derive a patient-friendly coverage summary from a provider's raw zipCodes
 * string by resolving each ZIP to its city. This is what makes a provider's
 * dashboard-edited service ZIPs actually show on their public listing — before
 * this, the non-premium Service Area block ignored zipCodes entirely and only
 * showed the primary city (the "shows only Valencia" complaint). Returns null
 * when nothing usable (no 5-digit ZIPs, or none resolve) so callers fall
 * through to the relational coverage. Server-only (imports the zipcodes DB).
 */
function deriveZipCoverage(zipCodes: string | null | undefined): string | null {
  if (!zipCodes) return null
  const zips = zipCodes.match(/\b\d{5}\b/g)
  if (!zips || zips.length === 0) return null
  const cities: string[] = []
  const seen = new Set<string>()
  for (const z of zips) {
    const city = getZipInfo(z)?.city
    if (city && !seen.has(city.toLowerCase())) {
      seen.add(city.toLowerCase())
      cities.push(city)
    }
  }
  if (cities.length === 0) return null
  const MAX = 8
  if (cities.length <= MAX) return cities.join(', ')
  const extra = cities.length - MAX
  return `${cities.slice(0, MAX).join(', ')}, and ${extra} more ${extra === 1 ? 'area' : 'areas'}`
}

/**
 * ISR window. Was 60 seconds, which meant every provider page re-queried the
 * database every minute it was being viewed. Provider records change a few
 * times a week, so a minute bought nothing and cost a query per page per
 * minute. An hour is still fresh enough that an edit shows up the same session.
 */
export const revalidate = 3600

/**
 * Pre-render PAYING providers only. Everything else is generated on first
 * request and then cached by the ISR window above.
 *
 * This used to return all 767 providers. Each one costs two database queries at
 * build time — generateMetadata and the page itself — so a build fired roughly
 * 1,500 queries at Neon in parallel batches and regularly killed it with
 * "out of memory in ExecutorState". Every local build this week has needed at
 * least one retry, and the page count keeps climbing as the directory grows.
 *
 * Nothing is lost by not pre-rendering. dynamicParams defaults to true, so an
 * unlisted slug still renders on demand with full server-side HTML — Googlebot
 * sees exactly what it saw before, just generated when asked rather than in
 * advance. Paying providers keep instant first loads because placement is what
 * they bought.
 */
/**
 * Canonical breadcrumb trail (Home > State > City > Provider). Shared by both
 * templates so the premium page carries the same BreadcrumbList as a free
 * listing. Resolves the state slug whether provider.state is an abbr (CA) or
 * a full name (California).
 */
/** provider.state may be an abbr ("CA"), a full name ("California") or a slug. */
function resolveState(raw: string | undefined | null): { slug: string; abbr: string; name: string } | null {
  if (!raw) return null
  const v = raw.trim().toLowerCase()
  const entry = Object.entries(STATE_DATA).find(([slug, info]) => info.abbr.toLowerCase() === v || info.name.toLowerCase() === v || slug === v)
  return entry ? { slug: entry[0], abbr: entry[1].abbr, name: entry[1].name } : null
}

/** Same shape the middleware normalises to, so links land in one hop. */
function citySlugOf(city: string | undefined | null): string | null {
  if (!city) return null
  const s = city.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
  return s || null
}

/**
 * City link target, or null when the city has no page. Unmapped cities 308 to
 * the state page since 2026-09-24, so linking them would put every provider in
 * one of ~170 single-provider towns behind a redirect; those link to the state.
 */
function mappedCitySlug(stateSlug: string, city: string | undefined | null): string | null {
  const slug = citySlugOf(city)
  return slug && cityByStateCity(stateSlug, slug) ? slug : null
}

function buildBreadcrumbItems(provider: { name: string; slug: string; city?: string; state?: string }): Array<{ name: string; url: string }> {
  const items: Array<{ name: string; url: string }> = [{ name: 'Home', url: '/' }]
  const st = resolveState(provider.state)
  if (st) {
    items.push({ name: st.name, url: `/us/${st.slug}` })
    const citySlug = mappedCitySlug(st.slug, provider.city)
    if (provider.city && citySlug) {
      items.push({ name: provider.city, url: `/us/${st.slug}/${citySlug}` })
    }
  }
  items.push({ name: provider.name, url: `/provider/${provider.slug}` })
  return items
}

export async function generateStaticParams() {
  const providers = await getAllProviders()
  return providers
    .filter(p => (p as any).isFeatured)
    .map(provider => ({ slug: provider.slug }))
}

/**
 * Premium pages: one sentence per provider, under 155 characters, built from
 * the record rather than truncated from the About text. Includes the keyword,
 * the city and the two most distinctive service families. The price anchor
 * belongs here too once structured pricing exists; nothing is written in its
 * place until then.
 */
function buildPremiumMetaDescription(name: string, city: string | undefined, state: string | undefined, services: string[]): string {
  const where = city ? `${city}, ${state}` : state || 'your area'
  const lead = `${name.trim()}: mobile phlebotomy in ${where}.`
  const highlights = serviceHighlights(services, 3).filter(h => h !== 'at-home blood draws')
  const tail = ' Confirm coverage and scheduling directly with the provider.'
  let out = lead
  for (let n = Math.min(2, highlights.length); n >= 1; n--) {
    const candidate = `${lead} At-home blood draws, ${highlights.slice(0, n).join(', ')}.${tail}`
    if (candidate.length <= 155) { out = candidate; break }
  }
  if (out === lead) out = `${lead} At-home blood draws.${tail}`.slice(0, 155)
  return out
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const provider = await getProviderBySlug(params.slug)

  if (!provider) {
    return {
      title: 'Provider Not Found'
    }
  }

  // Title and description are built from the record (lib/providerMeta.ts):
  // no invented place names, no scraped site chrome, no repeated sentence.
  // See scripts/audit-provider-meta.ts for the corpus-wide check.
  const metaInput = {
    slug: provider.slug, name: provider.name, city: provider.city, state: provider.state, bio: provider.bio,
    services: provider.services, languages: provider.languages, serviceRadiusMiles: provider.serviceRadiusMiles,
    status: provider.status, isFixedSite: provider.isFixedSite,
  }
  const title = buildProviderTitle(metaInput)
  // Premium ($199) pages get the shorter service-led sentence; everyone else
  // gets the record-built description.
  const description = provider.premiumPage
    ? buildPremiumMetaDescription(provider.name, provider.city, provider.state, provider.services || [])
    : buildProviderDescription(metaInput).description
  const ogTitle = title

  // Scraped-stub rule, shared with the sitemap: see lib/providerIndexing.ts.
  // Verified providers and anything with a real description stay indexed; the
  // notification count is fetched only when the cheaper checks have not
  // already decided.
  let noindex = !!provider.isFixedSite
  if (!noindex && provider.status !== 'VERIFIED' && (provider.description || '').trim().length < 100) {
    const sent = provider.city ? await prisma.leadNotification.count({ where: { providerId: provider.id } }) : 0
    noindex = isProviderNoindex({ status: provider.status, description: provider.description, primaryCity: provider.city, isFixedSite: provider.isFixedSite, notifiedCount: sent })
  }

  return {
    title,
    description,
    keywords: [
      provider.name,
      'mobile phlebotomy',
      'blood draw',
      provider.city,
      provider.state,
      ...(provider.zipCodes ? provider.zipCodes.split(',').map(z => z.trim()) : []),
      ...(provider.specialties ? provider.specialties.split(',').map(s => s.trim()) : [])
    ].filter(Boolean).join(', '),
    // og:image / twitter:image come from opengraph-image.tsx (1200x630 card
    // built from the poster or logo). The raw logo used to be the OG image and
    // rendered as a blank or tiny mark in link previews.
    openGraph: {
      title: ogTitle,
      description,
      type: 'website',
      url: `${SITE_URL}/provider/${params.slug}`,
      siteName: 'MobilePhlebotomy.org',
    },
    // Without an explicit twitter block Next merged the sitewide defaults from
    // app/layout.tsx, so twitter:title read "Mobile Phlebotomy Near You |
    // At-Home Blood Draw Directory" on every provider page.
    twitter: {
      card: 'summary_large_image',
      title: ogTitle,
      description,
    },
    alternates: {
      canonical: `/provider/${params.slug}`
    },
    // Fixed facilities (hospital outpatient labs, blood banks) are not mobile
    // providers. They were removed from city pages on 2026-08-21; as of
    // 2026-09-17 their pages are also noindex and out of the sitemap. The
    // page still resolves so existing links don't 404 and follow is kept.
    ...(noindex ? { robots: { index: false, follow: true } } : {}),
  }
}

export default async function ProviderDetailPage({ params }: PageProps) {
  const provider = await getProviderBySlug(params.slug)

  if (!provider) {
    notFound()
  }

  // Premium provider page template — paid $199 upgrade
  if (provider.premiumPage) {
    // Resolve lat/lng server-side from the primary ZIP so the embed map can
    // use reliable coordinates instead of the flaky query-string geocoding.
    let mapCoords: { lat: number; lng: number } | undefined
    const primaryZip = provider.zipCodes?.split(',')[0]?.trim()
    if (primaryZip) {
      try {
        const zipcodes = (await import('zipcodes')).default
        const info = zipcodes.lookup(primaryZip)
        if (info?.latitude && info?.longitude) {
          mapCoords = { lat: info.latitude, lng: info.longitude }
        }
      } catch { /* fall back to query-based embed */ }
    }
    // Service-area links + ZIP coverage block (replaces NearbyProviders on
    // premium pages — outward links only, no competitor exposure).
    const serviceAreas = await getServiceAreasCovered(provider.id)
    const zipCodes = provider.zipCodes
      ? provider.zipCodes.split(',').map(z => z.trim()).filter(Boolean)
      : []
    const premiumBreadcrumbs = buildBreadcrumbItems(provider)
    return (
      <>
        <PremiumProviderSchema
          provider={provider}
          zips={zipCodes.filter(z => /^\d{5}$/.test(z))}
          geo={mapCoords}
          services={provider.services || []}
          tagline={(provider.tagline || '').trim().length >= 20 ? (provider.tagline as string).trim() : buildPremiumMetaDescription(provider.name, provider.city, provider.state, provider.services || [])}
        />
        <BreadcrumbSchema items={premiumBreadcrumbs} />
        <PremiumProviderPage
          provider={provider}
          mapCoords={mapCoords}
          serviceAreaCities={serviceAreas.cities}
          serviceAreaZips={zipCodes}
          serviceAreaStateAbbr={serviceAreas.stateAbbr}
          breadcrumbs={premiumBreadcrumbs}
        />
      </>
    )
  }

  const location = provider.city ? `${provider.city}, ${provider.state}` : provider.state || ''
  const yearInBusiness = provider.foundedYear ? new Date().getFullYear() - parseInt(provider.foundedYear) : null

  // Parse testimonials if they exist (cleaned data may have empty testimonials)
  const testimonials = (provider.testimonials && provider.testimonials !== 'nan' && provider.testimonials !== '') ?
    provider.testimonials.split('|').map(t => t.trim()).filter(Boolean) : []

  // Certifications removed - was unverified data
  // Only show certifications for verified providers who have uploaded proof
  const certifications: string[] = []

  // Parse languages from description field if available
  const extractLanguagesFromDescription = (description: string | null | undefined): string[] => {
    if (!description) return ['English']
    const match = description.match(/\*\*Languages Spoken:\*\*\s*\n([^\n]+)/)
    if (match) {
      return match[1].split(',').map(l => l.trim()).filter(Boolean)
    }
    return ['English']
  }

  // Parse languages (try description first, then fallback to provider.languages field)
  const languages = provider.description ?
    extractLanguagesFromDescription(provider.description) :
    ((provider.languages && provider.languages !== 'nan' && provider.languages !== '') ?
      provider.languages.split(',').map(l => l.trim()).filter(Boolean) : ['English'])

  // Parse business images
  const businessImages = (provider.businessImages && provider.businessImages !== 'nan' && provider.businessImages !== '') ?
    provider.businessImages.split(',').map(img => img.trim()).filter(Boolean) : []

  // Convert EnrichedProvider to Provider-compatible format
  const providerForSchema = {
    ...provider,
    services: provider.services as any,
    createdAt: provider.createdAt,
    updatedAt: provider.updatedAt
  }

  // Check if provider is verified (based on database status)
  const isVerified = provider.status === 'VERIFIED'
  const isFeatured = provider.isFeatured === true

  const breadcrumbItems = buildBreadcrumbItems(provider)

  // Resolve canonical state abbreviation (provider.state may be either an
  // abbr like "CA" or a full name like "California") for the SEO link
  // sections. Falls through to null if we can't resolve, in which case
  // the link sections render conservatively or skip.
  const resolvedState = resolveState(provider.state)
  const resolvedStateAbbr: string | null = resolvedState?.abbr || null
  // Links below use the state SLUG, not the abbreviation: /us/oh/columbus
  // 301'd to /us/ohio/columbus, and 800 provider pages were linking through
  // that hop three times each (2026-09-24).
  const resolvedStateSlug: string | null = resolvedState?.slug || null
  const primaryCitySlug = citySlugOf(provider.city)
  const linkedCitySlug = resolvedStateSlug ? mappedCitySlug(resolvedStateSlug, provider.city) : null
  const nearbyProviders = resolvedStateAbbr
    ? await getNearbyProviders(provider.id, primaryCitySlug, resolvedStateAbbr, 5)
    : []

  return (
    <>
      <ProviderSchema provider={providerForSchema as any} />
      <BreadcrumbSchema items={breadcrumbItems} />

      <div className="min-h-screen bg-gray-50">
        {/* Header Section */}
        <div className={`bg-white shadow-sm ${isVerified ? 'border-l-4 border-l-green-500 border-b' : 'border-b'}`}>
          <div className="container mx-auto px-4 py-6">
            {/* Breadcrumb */}
            <nav className="text-sm text-gray-600 mb-4">
              <Link href="/" className="hover:text-primary-600">Home</Link>
              <span className="mx-2">/</span>
              <Link href="/search" className="hover:text-primary-600">Search</Link>
              <span className="mx-2">/</span>
              {resolvedStateSlug && (
                <>
                  <Link href={`/us/${resolvedStateSlug}`} className="hover:text-primary-600">
                    {provider.state}
                  </Link>
                  <span className="mx-2">/</span>
                </>
              )}
              {resolvedStateSlug && provider.city && linkedCitySlug && (
                <>
                  <Link
                    href={`/us/${resolvedStateSlug}/${linkedCitySlug}`}
                    className="hover:text-primary-600"
                  >
                    {provider.city}
                  </Link>
                  <span className="mx-2">/</span>
                </>
              )}
              <span className="text-gray-900">{provider.name}</span>
            </nav>

            {/* Backlink to State Page */}
            {resolvedStateSlug && (
              <div className="mb-4">
                <Link
                  href={`/us/${resolvedStateSlug}`}
                  className="inline-flex items-center text-sm text-primary-600 hover:text-primary-700 hover:underline"
                >
                  ← Back to mobile phlebotomists in {provider.state}
                </Link>
              </div>
            )}

            <div className="flex flex-col md:flex-row gap-6">
              {/* Logo/Profile Image */}
              <div className="flex-shrink-0">
                <div className="relative w-32 h-32 md:w-40 md:h-40 bg-white rounded-lg shadow-md overflow-hidden">
                  <ProviderImage
                    src={provider.logo || provider.profileImage || ''}
                    alt={`${provider.name} logo`}
                    className="object-contain p-2"
                  />
                </div>
              </div>

              {/* Provider Info */}
              <div className="flex-1">
                <h1 className="text-3xl md:text-4xl font-bold text-gray-900 mb-3">
                  {provider.name}
                </h1>

                {/* Founding Partner Badge */}
                {(provider as any).featuredTier === 'FOUNDING_PARTNER' && (
                  <div className="mb-3">
                    <span
                      className="inline-flex items-center gap-1 rounded-full border border-amber-400 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white"
                      title="Founding Partner is a paid listing tier."
                      aria-label="Founding Partner Premium Provider"
                    >
                      <svg className="h-3.5 w-3.5 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      FOUNDING PARTNER
                    </span>
                  </div>
                )}

                {/* Verified/Unverified Status Badge */}
                <div className="mb-3">
                  {isVerified ? (
                    <Image src="/images/PV_Badge.png" alt="Platform Verified" width={180} height={36} className="h-9 w-auto" />
                  ) : (
                    <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-yellow-500 bg-opacity-10 border border-yellow-600">
                      <span className="text-yellow-800 font-semibold text-sm">⚠️ Unverified Listing</span>
                    </div>
                  )}
                </div>

                {!provider.isFixedSite && (
                  <p className="mb-3 text-sm text-gray-700">
                    {provider.referralEnabled
                      ? 'Accepts referral requests through this site when the request matches. Confirm appointment availability with the provider.'
                      : 'Directory listing. Contact the provider directly to confirm services and availability.'}
                  </p>
                )}
                {isVerified && (
                  <p className="mb-3 text-xs text-gray-600">
                    Platform Verified is a listing status. Ask the provider about their credentials and insurance.
                  </p>
                )}

                {/* Additional Badges */}
                <div className="flex items-center gap-2 mb-3 flex-wrap">
                  {/* Nationwide Badge */}
                  {(provider as any).is_nationwide === 'Yes' && (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800 border border-blue-200">
                      🌎 Nationwide Service
                    </span>
                  )}
                  {/* Language Badges */}
                  {(provider as any).languages && (provider as any).languages.split(',').filter((l: string) => l.trim() !== 'English').map((lang: string) => (
                    <span key={lang.trim()} className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-purple-100 text-purple-800 border border-purple-200">
                      🗣️ {lang.trim()}
                    </span>
                  ))}
                </div>

                {/* Unverified Warning Message */}
                {!isVerified && (
                  <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 mb-4">
                    <p className="text-sm text-amber-900 leading-relaxed mb-3">
                      <strong>Information on this page may be outdated or incomplete.</strong><br />
                      If this is your business, claim it below to verify details and receive referrals.
                    </p>
                    <ClaimBusinessButton providerId={provider.id} providerName={provider.name} />
                  </div>
                )}

                <div className="flex flex-wrap gap-4 text-gray-600 mb-2">
                  <span className="flex items-center">📍 {location}</span>
                  {/* Phone: click-to-reveal. Shown for featured providers too
                      since 2026-11-02 — paying shouldn't hide your own number. */}
                  {provider.phone && (
                    <div className="flex flex-col">
                      <PhoneReveal
                        phone={provider.phone}
                        providerId={provider.id}
                        providerName={provider.name}
                        variant="compact"
                      />
                      {!isVerified && (
                        <span className="text-xs text-gray-500 mt-1 leading-tight">
                          Phone number unverified. Please request a draw for fastest service.
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {provider.totalScore && provider.reviewsCount && (
                  <div className="mb-4">
                    <RatingBadge
                      rating={Number(provider.totalScore)}
                      reviewsCount={Number(provider.reviewsCount)}
                    />
                  </div>
                )}

                {/* Quick Stats */}
                <div className="flex flex-wrap gap-6 text-sm mb-4">
                  {yearInBusiness && yearInBusiness > 0 && (
                    <div>
                      <span className="text-gray-500">Experience:</span>
                      <span className="ml-1 font-semibold">{yearInBusiness}+ years</span>
                    </div>
                  )}
                  {provider.teamSize && (
                    <div>
                      <span className="text-gray-500">Team Size:</span>
                      <span className="ml-1 font-semibold">{provider.teamSize}</span>
                    </div>
                  )}
                  {provider.serviceRadius && (
                    <div>
                      <span className="text-gray-500">Service Radius:</span>
                      <span className="ml-1 font-semibold">{provider.serviceRadius}</span>
                    </div>
                  )}
                  {provider.travelFee && (
                    <div>
                      <span className="text-gray-500">Travel Fee:</span>
                      <span className="ml-1 font-semibold">{provider.travelFee}</span>
                    </div>
                  )}
                </div>

                {/* Report Issue Link */}
                <div className="pt-2 border-t border-gray-200">
                  <ReportIssueButton providerId={provider.id} providerName={provider.name} />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Main Content */}
        <div className="container mx-auto px-4 py-8">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Left Column - Main Info */}
            <div className="lg:col-span-2 space-y-8">
              {/* Parse and display structured description */}
              {(() => {
                const description = provider.description || provider.bio || provider.validation_notes
                if (!description) return null

                // Extract service locations
                const locationsMatch = description.match(/\*\*Service Locations:\*\*\s*\n((?:📍[^\n]+\n(?:[^\n*]+\n?)+)+)/)
                const primaryContactMatch = description.match(/\*\*Primary Contact:\*\*\s*([^\n]+)/)
                const comprehensiveServicesMatch = description.match(/\*\*Comprehensive Services:\*\*\s*\n([^\n]+)/)

                return (
                  <>
                    {/* About/Intro Section */}
                    <div className="bg-white rounded-lg shadow-md p-6">
                      <h2 className="text-2xl font-bold text-gray-900 mb-4">About {provider.name}</h2>
                      <div className="prose max-w-none text-gray-600">
                        {/* Every plain paragraph, not just the first: pricing, service-area and
                            office lines appended to descriptions were invisible until 2026-11-02.
                            Paragraphs carrying **Section:** markers are rendered by the cards below. */}
                        {description.split(/\n\s*\n/)
                          .filter((para, i) => i === 0 || !/\*\*[^*]+:\*\*/.test(para))
                          .map((para, i) => (
                            <p key={i} className={i > 0 ? 'mt-3 whitespace-pre-line' : 'whitespace-pre-line'}>
                              {para.trim().replace(/\*\*/g, '')}
                            </p>
                          ))}
                        {provider.slug === '-calmconnectmobile-' && <CalmConnectOffer />}
                        {primaryContactMatch && (
                          <p className="mt-3 text-sm">
                            <strong>Primary Contact:</strong> {primaryContactMatch[1]}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Service Locations Card */}
                    {locationsMatch && (
                      <div className="bg-white rounded-lg shadow-md p-6">
                        <h2 className="text-2xl font-bold text-gray-900 mb-4">Office Locations</h2>
                        <div className="space-y-6">
                          {(() => {
                            const locationBlocks = locationsMatch[1].split(/(?=📍)/).filter(Boolean)
                            return locationBlocks.map((block, idx) => {
                              const lines = block.trim().split('\n').filter(Boolean)
                              const locationName = lines[0].replace('📍', '').trim().replace(':', '')
                              const address = lines.find(l => l.match(/^\d+/))
                              const hours = lines.find(l => l.toLowerCase().includes('hours:'))

                              return (
                                <div key={idx} className="border-l-4 border-primary-500 pl-4">
                                  <h3 className="font-semibold text-gray-900 text-lg mb-2">{locationName}</h3>
                                  {address && (
                                    <p className="text-gray-600 mb-1">
                                      <span className="mr-2">📍</span>
                                      {address.trim()}
                                    </p>
                                  )}
                                  {hours && (
                                    <p className="text-gray-600">
                                      <span className="mr-2">🕒</span>
                                      {hours.replace('Hours:', '').trim()}
                                    </p>
                                  )}
                                </div>
                              )
                            })
                          })()}
                        </div>
                      </div>
                    )}

                    {/* Comprehensive Services from Description */}
                    {comprehensiveServicesMatch && (
                      <div className="bg-white rounded-lg shadow-md p-6">
                        <h2 className="text-2xl font-bold text-gray-900 mb-4">All Services</h2>
                        <div className="text-gray-600">
                          <p className="leading-relaxed">{comprehensiveServicesMatch[1]}</p>
                        </div>
                      </div>
                    )}
                  </>
                )
              })()}

              {/* Services Section */}
              {provider.services && provider.services.length > 0 && (
                <div className="bg-white rounded-lg shadow-md p-6">
                  <h2 className="text-2xl font-bold text-gray-900 mb-4">Services Offered</h2>

                  {/* Extract detailed services list from description if available */}
                  {provider.description?.includes('Our Services Include:') ? (
                    <div className="grid md:grid-cols-2 gap-3">
                      {provider.description
                        .split('Our Services Include:')[1]
                        ?.split('\n')
                        .filter(line => line.trim().startsWith('•'))
                        .map((service, idx) => (
                          <div key={idx} className="flex items-start gap-3 p-3 bg-gradient-to-r from-primary-50 to-transparent rounded-lg border border-primary-100">
                            <span className="text-primary-600 text-lg mt-0.5">✓</span>
                            <span className="text-gray-700">{service.replace('•', '').trim()}</span>
                          </div>
                        ))}
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {provider.services.map((service) => (
                        <span
                          key={service}
                          className="bg-gradient-to-r from-primary-100 to-primary-200 text-primary-900 text-sm font-medium px-4 py-2 rounded-full border border-primary-300"
                        >
                          {service}
                        </span>
                      ))}
                    </div>
                  )}

                  {provider.specialties && (
                    <div className="mt-6">
                      <h3 className="font-semibold text-gray-900 mb-2">Specialties</h3>
                      <p className="text-gray-600">{provider.specialties}</p>
                    </div>
                  )}
                </div>
              )}

              {/* Languages Section */}
              {languages && languages.length > 0 && (
                <div className="bg-white rounded-lg shadow-md p-6">
                  <h2 className="text-2xl font-bold text-gray-900 mb-4">Languages Spoken</h2>
                  <div className="flex flex-wrap gap-2">
                    {languages.map((language) => (
                      <span
                        key={language}
                        className="inline-flex items-center px-4 py-2 rounded-full text-sm font-medium bg-blue-100 text-blue-800 border border-blue-200"
                      >
                        🗣️ {language}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Coverage Area */}
              <div className="bg-white rounded-lg shadow-md p-6">
                <h2 className="text-2xl font-bold text-gray-900 mb-4">Service Area</h2>
                <div className="space-y-3">
                  {/* Show coverage description from description field or fallback */}
                  {(() => {
                    // Extract coverage from description if available
                    if (provider.description) {
                      const coverageMatch = provider.description.match(/\*\*Coverage Area:\*\*\s*\n((?:•[^\n]+\n?)+)/)
                      if (coverageMatch) {
                        const coverageLines = coverageMatch[1].split('\n').filter(line => line.trim())
                        return (
                          <div className="text-gray-600">
                            <strong className="text-gray-900">Coverage:</strong>
                            <ul className="list-none mt-2 space-y-1">
                              {coverageLines.map((line, idx) => (
                                <li key={idx} className="flex items-start">
                                  <span className="mr-2">📍</span>
                                  <span>{line.replace('•', '').trim()}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )
                      }
                    }
                    // Fallback chain: explicit curated fields → cities derived
                    // from the provider's service ZIPs (reflects dashboard edits)
                    // → relational coverage. The zip-derived source is what fixes
                    // the "shows only my primary city" complaint for providers
                    // who curate a wide ZIP list but have no coverage rows.
                    const zipCoverage = deriveZipCoverage(provider.zipCodes)
                    return (
                      <p className="text-gray-600">
                        <strong>Coverage:</strong> {provider['regions serviced'] || provider.verified_service_areas || zipCoverage || formatCoverageDisplay(provider.coverage)}
                      </p>
                    )
                  })()}
                </div>
              </div>

              {/* Testimonials */}
              {testimonials.length > 0 && (
                <div className="bg-white rounded-lg shadow-md p-6">
                  <h2 className="text-2xl font-bold text-gray-900 mb-4">Client Testimonials</h2>
                  <div className="space-y-4">
                    {testimonials.map((testimonial, index) => (
                      <div key={index} className="border-l-4 border-primary-500 pl-4 py-2">
                        <p className="text-gray-600 italic">&ldquo;{testimonial}&rdquo;</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Business Images - Removed due to broken external links */}
            </div>

            {/* Right Column - Contact & Details */}
            <div className="space-y-6">
              {/* Claim Business Button - Only show if not already verified */}
              {!isVerified && (
                <ClaimBusinessButton providerId={provider.id} providerName={provider.name} />
              )}

              {/* Provider self-management — verified providers can sign in to
                  edit their own listing. Without this, existing providers had no
                  visible path to their dashboard, which drove the recurring
                  "how do I log in / update my listing" support emails. */}
              {isVerified && (
                <div className="bg-gradient-to-r from-primary-50 to-blue-50 rounded-lg p-6 border border-primary-200">
                  <h3 className="text-lg font-bold text-gray-900 mb-2">Is this your business?</h3>
                  <p className="text-sm text-gray-600 mb-4">
                    Sign in to manage your listing — update your service area, contact info, hours, and more.
                  </p>
                  <Link
                    href="/dashboard/login"
                    className="block w-full text-center bg-primary-600 text-white px-4 py-2 rounded-lg hover:bg-primary-700 transition-colors font-medium"
                  >
                    Manage This Listing
                  </Link>
                </div>
              )}

              {/* CTA Section - Lead Gen */}
              <ProviderCTASection
                providerId={provider.id}
                providerName={provider.name}
                city={provider.city || undefined}
                state={provider.state || undefined}
                zip={provider.zipCodes?.split(',')[0] || undefined}
                phone={provider.phone || undefined}
                isVerified={isVerified}
                isFeatured={isFeatured}
              />

              {/* Direct-contact card — clearly labeled as the OTHER path
                  (distinct from the routed-request CTA above). Patients calling
                  this number reach {providerName} directly. Until 2026-11-02
                  featured providers had their phone and website hidden here,
                  so upgrading took a paying provider's own contact details off
                  their page (Intuitive Hands asked why). */}
              {provider.phone || provider.contactPerson ? (
                <div className="bg-white rounded-lg shadow-md p-6 sticky top-4">
                  <h3 className="text-xl font-bold text-gray-900">
                    Contact {provider.name} directly
                  </h3>
                  <p className="text-xs text-gray-500 mt-1 mb-4">
                    This contact info reaches {provider.name} only. To reach our broader network of providers covering your area, use the request form above.
                  </p>

                  <div className="space-y-4 mb-6">
                    {provider.phone && (
                      <div className="flex items-start">
                        <span className="text-gray-500 mr-2">📞</span>
                        <div>
                          <PhoneReveal
                            phone={provider.phone}
                            providerId={provider.id}
                            providerName={provider.name}
                            variant="compact"
                          />
                          <p className="text-sm text-gray-500">Primary Phone</p>
                          {!isVerified && (
                            <p className="text-xs text-amber-600 mt-1">⚠️ Unverified - confirm details</p>
                          )}
                        </div>
                      </div>
                    )}

                    {provider.contactPerson && (
                      <div className="flex items-start">
                        <span className="text-gray-500 mr-2">👤</span>
                        <div>
                          <p className="font-semibold text-gray-900">{provider.contactPerson}</p>
                          <p className="text-sm text-gray-500">Contact Person</p>
                        </div>
                      </div>
                    )}

                    {profileLinks(provider.socialLinks).map(link => (
                      <div key={link.href} className="flex items-start">
                        <span className="text-gray-500 mr-2">🔗</span>
                        <a href={link.href} target="_blank" rel="noopener nofollow" className="font-semibold text-primary-600 hover:underline">
                          {link.label}
                        </a>
                      </div>
                    ))}
                  </div>

                  <ProviderActions
                    provider={providerForSchema as any}
                    currentLocation={`provider-detail-${params.slug}`}
                    variant="detailed"
                    showStructuredData={false}
                    hideViewDetails={true}
                  />
                </div>
              ) : (
                <ProviderActions
                  provider={providerForSchema as any}
                  currentLocation={`provider-detail-${params.slug}`}
                  variant="detailed"
                  showStructuredData={false}
                  hideViewDetails={true}
                />
              )}

              {/* Additional Details Card */}
              <div className="bg-white rounded-lg shadow-md p-6">
                <h3 className="text-xl font-bold text-gray-900 mb-4">Additional Information</h3>

                <div className="space-y-4">
                  {/* Availability */}
                  <div>
                    <h4 className="font-semibold text-gray-900 mb-2">Availability</h4>
                    <div className="space-y-1">
                      {formatHours(provider) && (
                        <p className="text-sm text-gray-700">{formatHours(provider)}</p>
                      )}
                      {(provider.emergencyAvailable === 'TRUE' || provider.emergencyAvailable === 'True' || provider.emergencyAvailable === 'Yes') && (
                        <p className="text-sm text-green-600">✓ Emergency services available</p>
                      )}
                      {(provider.weekendAvailable === 'TRUE' || provider.weekendAvailable === 'True' || provider.weekendAvailable === 'Yes') && (
                        <p className="text-sm text-green-600">✓ Weekend appointments available</p>
                      )}
                      {(provider.emergencyAvailable === 'No' || provider.emergencyAvailable === 'FALSE' || provider.emergencyAvailable === 'False') &&
                       (provider.weekendAvailable === 'No' || provider.weekendAvailable === 'FALSE' || provider.weekendAvailable === 'False') && (
                        <p className="text-sm text-gray-600">Standard business hours</p>
                      )}
                    </div>
                  </div>

                  {/* Certifications */}
                  {certifications.length > 0 && (
                    <div>
                      <h4 className="font-semibold text-gray-900 mb-2">Certifications</h4>
                      <div className="flex flex-wrap gap-2">
                        {certifications.map((cert, index) => (
                          <span key={index} className="px-2 py-1 bg-green-100 text-green-800 rounded text-sm">
                            {cert}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* License & Insurance */}
                  {(provider.licenseNumber || provider.insuranceAmount) && (
                    <div>
                      <h4 className="font-semibold text-gray-900 mb-2">Credentials</h4>
                      <div className="space-y-1">
                        {provider.licenseNumber && (
                          <p className="text-sm text-gray-600">
                            <strong>License:</strong> {provider.licenseNumber}
                          </p>
                        )}
                        {provider.insuranceAmount && (
                          <p className="text-sm text-gray-600">
                            <strong>Insurance:</strong> {provider.insuranceAmount}
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Website Link - buried at the bottom; featured providers included since 2026-11-02 */}
                  {provider.website && (
                    <div className="pt-4 border-t">
                      <ProviderWebsiteLink
                        website={provider.website}
                        providerName={provider.name}
                        providerCity={provider.city || undefined}
                        providerState={provider.state || undefined}
                        className="flex items-center justify-center w-full px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors text-gray-600 hover:text-gray-900"
                      />
                    </div>
                  )}

                  {/* Google Maps Link */}
                  {provider.url && (
                    <div className="pt-4 border-t">
                      <a
                        href={provider.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-center w-full px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
                      >
                        <span className="mr-2">🗺️</span>
                        View on Google Maps
                      </a>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Server-rendered SEO link sections (initial-HTML, visible to Googlebot
              regardless of JS hydration). ServiceAreaLinks goes outward to
              city/state pages; NearbyProviders distributes link equity to peers. */}
          <div className="mt-8 grid grid-cols-1 lg:grid-cols-2 gap-8">
            <ServiceAreaLinks
              providerSlug={provider.slug}
              primaryCity={provider.city || null}
              primaryCitySlug={primaryCitySlug}
              stateAbbr={resolvedStateAbbr}
            />
            <NearbyProviders providers={nearbyProviders} cityName={provider.city || null} />
          </div>
        </div>
      </div>
    </>
  )
}
const DAY_LABELS: Record<string, string> = { MON: 'Mon', TUE: 'Tue', WED: 'Wed', THU: 'Thu', FRI: 'Fri', SAT: 'Sat', SUN: 'Sun' }

/** "05:00" -> "5:00 AM". Returns null for anything that isn't HH:MM. */
function to12h(hhmm?: string): string | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec((hhmm || '').trim())
  if (!m) return null
  const h = Number(m[1])
  if (h > 23) return null
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`
}

/** "Mon, Wed, Fri · 5:00 AM – 5:00 PM" from the provider's own hours fields, or null if unset. */
function formatHours(p: { operatingDays?: string; operatingHoursStart?: string; operatingHoursEnd?: string }): string | null {
  const days = (p.operatingDays || '').split(/[,\s]+/).map(d => DAY_LABELS[d.trim().toUpperCase().slice(0, 3)]).filter(Boolean)
  const start = to12h(p.operatingHoursStart), end = to12h(p.operatingHoursEnd)
  if (!days.length && !(start && end)) return null
  return [days.join(', '), start && end ? `${start} – ${end}` : null].filter(Boolean).join(' · ')
}

const PROFILE_LINK_LABELS: Record<string, string> = {
  google: 'Google Business Profile', facebook: 'Facebook', instagram: 'Instagram',
  linkedin: 'LinkedIn', tiktok: 'TikTok', youtube: 'YouTube',
}

/** socialLinks is a JSON object string ({ google, facebook, ... }); unknown keys and non-https values are skipped. */
function profileLinks(raw?: string): { label: string; href: string }[] {
  try {
    const obj = JSON.parse(raw || '{}')
    return Object.entries(PROFILE_LINK_LABELS)
      .filter(([k]) => typeof obj[k] === 'string' && /^https:\/\//i.test(obj[k]))
      .map(([k, label]) => ({ label, href: obj[k] }))
  } catch {
    return []
  }
}
