'use client'

import { Fragment, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { SearchBar } from '@/components/ui/SearchBar'
import InlineLeadForm from '@/components/InlineLeadForm'
import { ProviderActions } from '@/components/ui/ProviderActions'
import { LeadFormModal } from '@/components/ui/LeadFormModal'
import { type Provider } from '@/lib/schemas'
import { formatCoverageDisplay } from '@/lib/coverage-utils'
import { ProviderSchema } from '@/components/seo/ProviderSchema'
import { generateBreadcrumbSchema } from '@/lib/schema-generators'
import { ListingTierBadge } from '@/components/ui/ListingTierBadge'
import { ga4 } from '@/lib/ga4'
import { PhoneReveal } from '@/components/PhoneReveal'
import { ProviderDescription } from '@/components/ui/ProviderDescription'
import { cityByStateCity, CITY_MAPPING } from '@/data/cities-full'

// Use the standardized coverage display function
function getProviderCoverageDisplay(provider: Provider, currentCity?: string): string {
  return formatCoverageDisplay(provider.coverage);
}


interface PageProps {
  params: {
    state: string
    city: string
  }
}

interface GroupedProviders {
  /** Service radius covers this city. The only bucket counted as coverage. */
  local: Provider[]
  /** Within 100 miles but outside their radius — "also travel to {city}". */
  regional: Provider[]
}

interface CityPageClientProps extends PageProps {
  /** Fetched on the server so the listing exists in the HTML Googlebot sees. */
  initialProviders: Provider[]
  initialGrouped: GroupedProviders | null
}

export default function CityPageClient({ params, initialProviders, initialGrouped }: CityPageClientProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedServices, setSelectedServices] = useState<string[]>([])
  // Seeded from the server render. This component no longer fetches: it exists
  // for the search and service filters, which genuinely need to be interactive.
  const providers = initialProviders
  const groupedResults = initialGrouped
  const loading = false
  const [leadFormOpen, setLeadFormOpen] = useState(false)

  const cityInfo = cityByStateCity(params.state, params.city)

  // Handle city not in mapping - show conversion-optimized page
  const cityNotFound = !cityInfo

  // For unfound cities, create synthetic city info from URL params
  const cityName = cityInfo?.name || params.city.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
  const state = cityInfo?.state || params.state.toUpperCase()
  
  // (provider fetch removed — the server now supplies them as props)

  const serviceOptions = [
    'At-Home Blood Draw',
    'Corporate Wellness',
    'Pediatric',
    'Geriatric',
    'Fertility/IVF',
    'Specimen Pickup',
    'Lab Partner'
  ]

  // Filter providers based on search and services
  const filteredProviders = providers.filter(provider => {
    const matchesSearch = !searchQuery || 
      provider.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      provider.description?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      provider.coverage.cities?.some(city => city.toLowerCase().includes(searchQuery.toLowerCase()))

    const matchesServices = selectedServices.length === 0 ||
      selectedServices.some(service => provider.services.includes(service as any))

    return matchesSearch && matchesServices
  })

  // Paid tiers first, matching the state page. The API returns providers in
  // relevance order (city-specific → regional → statewide), which left paying
  // Featured providers ranked below free BASIC listings on their own city page
  // — the opposite of the placement a subscription buys. Sort is stable, so
  // relevance order still decides ties within a tier.
  const tierWeight = (p: Provider) => {
    const tier = (p as any).listingTier
    if (tier === 'FEATURED' || (p as any).isFeaturedCity) return 3
    if ((p as any).isFeatured) return 2
    if (tier === 'PREMIUM') return 1
    return 0
  }
  const rankedProviders = [...filteredProviders].sort((a, b) => tierWeight(b) - tierWeight(a))

  // Headline coverage is LOCAL only. Regional providers are within 100 miles but
  // do not list this city inside their service radius, so counting them as
  // coverage is the overstatement this whole rewrite exists to remove.
  const regionalIds = new Set((initialGrouped?.regional ?? []).map(p => p.id))
  const localRanked = rankedProviders.filter(p => !regionalIds.has(p.id))
  const regionalRanked = rankedProviders.filter(p => regionalIds.has(p.id))
  const localCount = localRanked.length
  const regionalCount = regionalRanked.length

  const handleServiceToggle = (service: string) => {
    setSelectedServices(prev =>
      prev.includes(service)
        ? prev.filter(s => s !== service)
        : [...prev, service]
    )
  }


  // City Not Found - Show Conversion Page
  if (cityNotFound) {
    // Get nearby cities from same state
    const nearbyCities = Object.values(CITY_MAPPING)
      .filter((info) => info.state === state)
      .slice(0, 6)

    return (
      <div className="min-h-screen bg-gray-50">
        {/* Hero Section */}
        <div className="bg-gradient-to-r from-primary-600 to-primary-700 text-white">
          <div className="container mx-auto px-4 py-12">
            <div className="max-w-4xl">
              <h1 className="text-4xl font-bold mb-4">
                Looking for Mobile Phlebotomy in {cityName}, {state}?
              </h1>
              <p className="text-xl text-primary-100 mb-6">
                We don&apos;t have providers specifically listed for {cityName} yet, but we can still help you find mobile blood draw services in your area.
              </p>
            </div>
          </div>
        </div>

        <div className="container mx-auto px-4 py-12">
          {/* Primary CTA - Lead Form */}
          <div className="max-w-3xl mx-auto mb-12">
            <div className="bg-gradient-to-r from-blue-50 to-primary-50 rounded-xl p-8 shadow-lg border-2 border-primary-200">
              <div className="text-center mb-6">
                <h2 className="text-3xl font-bold text-gray-900 mb-4">
                  Submit Your Request - We&apos;ll Match You Manually
                </h2>
                <p className="text-lg text-gray-700 mb-2">
                  Don&apos;t have providers listed in {cityName}? No problem.
                </p>
                <p className="text-gray-600">
                  Contact directory-listed providers directly, or submit a referral request. Requests go only to eligible providers who match the request. Confirm timing with the provider.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-4 justify-center">
                <button
                  onClick={() => {
                    ga4.leadCtaClick({ placement: 'not_found' })
                    setLeadFormOpen(true)
                  }}
                  className="px-8 py-4 bg-primary-600 text-white font-bold text-lg rounded-lg hover:bg-primary-700 transition-all shadow-md hover:shadow-xl transform hover:scale-105"
                >
                  📋 Request a Mobile Blood Draw
                </button>
              </div>

              <div className="mt-6 flex flex-wrap justify-center gap-4 text-sm text-gray-600">
                <div className="flex items-center gap-2">
                  <span className="text-green-600">✓</span>
                  <span>Free service</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-green-600">✓</span>
                  <span>No obligation</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-green-600">✓</span>
                  <span>Quick response</span>
                </div>
              </div>
            </div>
          </div>

          {/* Nearby Cities */}
          {nearbyCities.length > 0 && (
            <div className="max-w-4xl mx-auto mb-12">
              <h2 className="text-2xl font-bold text-gray-900 mb-6 text-center">
                Or Browse Nearby Cities in {state}
              </h2>
              <div className="grid md:grid-cols-3 gap-4">
                {nearbyCities.map(city => (
                  <Link
                    key={city.citySlug}
                    href={`/us/${city.stateSlug}/${city.citySlug}`}
                    className="bg-white rounded-lg p-6 shadow-md hover:shadow-xl transition-all border-2 border-transparent hover:border-primary-500 text-center group"
                  >
                    <div className="text-3xl mb-2">📍</div>
                    <h3 className="text-lg font-bold text-gray-900 group-hover:text-primary-600">
                      {city.name}
                    </h3>
                    <p className="text-sm text-gray-600 mt-1">View Providers →</p>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* State-Level Fallback */}
          <div className="max-w-4xl mx-auto">
            <div className="bg-white rounded-lg p-8 shadow-md">
              <h2 className="text-2xl font-bold text-gray-900 mb-4">
                All Mobile Phlebotomy Providers in {state}
              </h2>
              <p className="text-gray-600 mb-6">
                Browse all mobile blood draw services available across {state}. Many providers serve multiple cities and may cover your area.
              </p>
              <Link
                href={`/us/${state.toLowerCase()}`}
                className="inline-block px-6 py-3 bg-gray-900 text-white font-semibold rounded-lg hover:bg-gray-800 transition-colors"
              >
                View All {state} Providers
              </Link>
            </div>
          </div>

          {/* Why Choose Mobile Phlebotomy */}
          <div className="max-w-4xl mx-auto mt-12">
            <div className="bg-white rounded-lg p-8 shadow-md">
              <h2 className="text-2xl font-bold text-gray-900 mb-6">
                Why Choose Mobile Phlebotomy?
              </h2>
              <div className="grid md:grid-cols-2 gap-6">
                <div>
                  <h3 className="text-lg font-semibold text-gray-900 mb-3">Convenience</h3>
                  <ul className="space-y-2 text-gray-600">
                    <li>• Skip the wait at traditional labs</li>
                    <li>• Comfortable home environment</li>
                    <li>• Flexible scheduling</li>
                    <li>• No travel required</li>
                  </ul>
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-gray-900 mb-3">Professional Service</h3>
                  <ul className="space-y-2 text-gray-600">
                    <li>• Ask about provider credentials</li>
                    <li>• Same accuracy as traditional labs</li>
                    <li>• Ask about payment before scheduling</li>
                    <li>• HIPAA compliant</li>
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Lead Form Modal */}
        <LeadFormModal
          isOpen={leadFormOpen}
          onClose={() => setLeadFormOpen(false)}
          defaultCity={cityName}
          defaultState={state}
          defaultZip=""
        />
      </div>
    )
  }

  // Normal city page for cities in mapping
  return (
    <div className="min-h-screen bg-gray-50">
      {/* Hero Section */}
      <div className="bg-gradient-to-r from-primary-600 to-primary-700 text-white">
        <div className="container mx-auto px-4 py-12">
          <div className="max-w-4xl">
            <h1 className="text-4xl font-bold mb-4">
              Mobile Phlebotomy Services in {cityName}, {state}
            </h1>
            <p className="text-xl text-primary-100 mb-6">
              Find certified mobile phlebotomists for at-home blood draws and lab collections in {cityName}.
              Contact directory-listed providers directly, or submit a referral request. Requests go only to eligible providers who match the request. Confirm timing with the provider.
            </p>
            <div className="flex flex-wrap gap-4 text-sm">
              <div className="flex items-center space-x-2">
                <span className="text-primary-200">✓</span>
                <span>Confirm appointment timing</span>
              </div>
              <div className="flex items-center space-x-2">
                <span className="text-primary-200">✓</span>
                <span>Independent providers</span>
              </div>
              <div className="flex items-center space-x-2">
                <span className="text-primary-200">✓</span>
                <span>Ask about credentials and insurance</span>
              </div>
              <div className="flex items-center space-x-2">
                <span className="text-primary-200">✓</span>
                <span>HIPAA compliant</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Search and Filter Section */}
      <div className="bg-white border-b border-gray-200">
        <div className="container mx-auto px-4 py-6">
          <SearchBar
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder={`Search providers in ${cityName}...`}
            className="mb-4"
          />

          <div className="mb-4">
            <h3 className="text-lg font-medium text-gray-900 mb-3">Filter by Services</h3>
            <div className="flex flex-wrap gap-2">
              {serviceOptions.map((service) => (
                <button
                  key={service}
                  onClick={() => handleServiceToggle(service)}
                  className={`px-3 py-1 rounded-full text-sm font-medium transition-colors ${
                    selectedServices.includes(service)
                      ? 'bg-primary-600 text-white'
                      : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                  }`}
                >
                  {service}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Providers Section */}
      <div className="container mx-auto px-4 py-8">
        <div className="flex justify-between items-center mb-6">
          <div>
            {/* Rendered only when there is a real count. This heading used to
                read "0 Providers Available in {city}" in the server-rendered
                HTML — the pre-fetch state of a client component — so every city
                page told Googlebot the directory was empty. */}
            {/* Headline counts LOCAL only — providers whose service radius
                actually covers this city. It previously counted every provider
                in the state, so Pittsburgh advertised 23 when nobody covered
                it. Regional providers get their own section below. */}
            {localCount > 0 && (
              <h2 className="text-2xl font-bold text-gray-900 mb-2">
                {localCount} Provider{localCount !== 1 ? 's' : ''} Listed for {cityName}
              </h2>
            )}
            <div className="text-sm text-gray-600 mb-2">
              {localCount > 0 && (
                <span className="mr-4">
                  <span className="font-medium text-green-700">{localCount}</span>{' '}
                  serve{localCount === 1 ? 's' : ''} {cityName} directly
                </span>
              )}
              {regionalCount > 0 && (
                <span className="mr-4">
                  <span className="font-medium text-blue-700">{regionalCount}</span> based nearby
                </span>
              )}
            </div>
            {localCount > 0 && (
              <p className="text-gray-600">
                Browse providers and confirm your ZIP directly
              </p>
            )}
          </div>
          
          <select className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent">
            <option>Sort by Rating</option>
            <option>Sort by Reviews</option>
            <option>Sort by Experience</option>
          </select>
        </div>

        <div className="grid gap-6">
          {loading ? (
            <div className="text-center py-12">
              <div className="text-gray-400 text-6xl mb-4">⏳</div>
              <h3 className="text-xl font-medium text-gray-900 mb-2">Loading providers...</h3>
              <p className="text-gray-600">Please wait while we find providers in {cityName}.</p>
            </div>
          ) : filteredProviders.length === 0 ? (
            <InlineLeadForm city={cityName} state={state} variant="no-results" />
          ) : (
            <>
            {/* 0 local but some regional. The page must not imply coverage it
                doesn't have, and it must still give the patient an action —
                the copy promises we'll reach out, so the form has to be here,
                not only in the fully-empty state. */}
            {localCount === 0 && regionalCount > 0 && (
              <div className="bg-white rounded-lg shadow-md p-6">
                <p className="text-gray-700 mb-4">
                  No provider currently includes {cityName} in their service area.{' '}
                  {regionalCount} provider{regionalCount !== 1 ? 's' : ''} within 100 miles
                  may be willing to travel — request a draw and we&apos;ll reach out on your behalf.
                </p>
                <InlineLeadForm city={cityName} state={state} variant="no-results" />
              </div>
            )}
            {[...localRanked, ...regionalRanked].map((provider, idx) => {
              const providerType = regionalIds.has(provider.id) ? 'regional' : 'local'

              return (
              <Fragment key={provider.id}>
              {/* Divider before the first travels-here card, so the two buckets
                  are visually distinct without duplicating the card markup. */}
              {idx === localCount && regionalCount > 0 && (
                <div className={localCount > 0 ? 'pt-6 border-t border-gray-200' : ''}>
                  <h3 className="text-xl font-bold text-gray-900">Nearby listings</h3>
                  <p className="text-sm text-gray-600 mt-1">
                    Within 100 miles, but {cityName} isn&apos;t inside their listed service
                    area. They may still take the appointment.
                  </p>
                </div>
              )}
              <div className="bg-white rounded-lg shadow-md p-6 hover:shadow-lg transition-shadow">
                {/* Individual Provider Schema */}
                <ProviderSchema
                  provider={provider}
                  location={`${cityName}, ${state}`}
                />

                <div className="flex justify-between items-start mb-4">
                  {/* Provider logo. Previously these only appeared on the
                      provider detail page, so a paying provider's brand never
                      reached the city listings — the page patients actually
                      browse, and the placement Founding Partner sells.
                      Rendered only when one exists: no placeholder, so cards
                      without a logo keep exactly their current layout.
                      Not gated on tier — a logo is the provider's own asset,
                      and several free listings have supplied one. */}
                  {(provider.logo || provider.profileImage) && (
                    <div className="flex-shrink-0 mr-4">
                      <Image
                        src={(provider.logo || provider.profileImage) as string}
                        alt={`${provider.name} logo`}
                        width={64}
                        height={64}
                        loading="lazy"
                        className="w-16 h-16 rounded-lg object-contain bg-white border border-gray-200"
                      />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-2">
                      <Link
                        href={`/provider/${provider.slug}`}
                        className="text-xl font-bold text-gray-900 hover:text-primary-600"
                      >
                        {provider.name}
                      </Link>
                      {/* Nationwide/Multi-State Badge */}
                      {(provider as any).is_nationwide === 'Yes' && (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800 border border-blue-200">
                          🌎 Nationwide Service
                        </span>
                      )}
                      {/* Monetization Tier Badge — reads the live DB flags, same
                          component the state page uses. Replaced a JSON-file
                          tier lookup that returned nothing in a client
                          component, so no provider ever got a badge here. */}
                      <ListingTierBadge
                        tier={(provider as any).listingTier || 'BASIC'}
                        isFeaturedCity={(provider as any).isFeaturedCity || false}
                        isFeatured={(provider as any).isFeatured || false}
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-4 text-sm text-gray-600 mb-2">
                      {provider.address?.city && provider.address.city.trim() ? (
                        <span>📍 {provider.address.city}{provider.address.state ? `, ${provider.address.state}` : ''}{provider.address.zip ? ` ${provider.address.zip}` : ''}</span>
                      ) : (
                        <span>🌐 Online Services</span>
                      )}
                      {provider.phone && !provider.isFeatured && (
                        <PhoneReveal
                          phone={provider.phone}
                          providerId={provider.id}
                          providerName={provider.name}
                          variant="compact"
                        />
                      )}
                      {provider.rating && provider.reviewsCount && (
                        <div className="flex items-center">
                          <span className="text-yellow-400">
                            {'★'.repeat(Math.floor(provider.rating))}{'☆'.repeat(5 - Math.floor(provider.rating))}
                          </span>
                          <span className="ml-1">{provider.rating} ({provider.reviewsCount} reviews)</span>
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2 text-sm text-gray-600">
                      {provider.availability && (
                        <span>📅 {provider.availability.join(', ')}</span>
                      )}
                      {provider.payment && (
                        <span>💳 {provider.payment.join(', ')}</span>
                      )}
                    </div>
                  </div>
                  
                  <div className="flex flex-wrap gap-1">
                    {/* Coverage type indicator with improved messaging */}
                    <span
                      className={`text-xs px-2 py-1 rounded-full text-center ${
                        providerType === 'local' ? 'bg-green-100 text-green-800' :
                        'bg-blue-100 text-blue-800'
                      }`}
                    >
                      {providerType === 'local' ? '📍 Listed for this area' : '🚗 Nearby listing'}
                    </span>
                    {provider.referralEnabled !== undefined && (
                      <span className="text-xs px-2 py-1 rounded-full bg-gray-100 text-gray-800">
                        {provider.referralEnabled ? 'Accepts referral requests' : 'Directory listing'}
                      </span>
                    )}
                    {provider.badges?.map((badge) => (
                      <span
                        key={badge}
                        className={`text-xs px-2 py-1 rounded-full text-center ${
                          badge === 'Certified' ? 'bg-green-100 text-green-800' :
                          badge === 'Insured' ? 'bg-blue-100 text-blue-800' :
                          badge === 'Background-Checked' ? 'bg-purple-100 text-purple-800' :
                          'bg-gray-100 text-gray-800'
                        }`}
                      >
                        {badge}
                      </span>
                    ))}
                  </div>
                </div>

                {provider.description && (
                  <div className="mb-4">
                    <ProviderDescription
                      description={provider.description}
                      flagged={!!(provider as any).descriptionFlagged}
                    />
                  </div>
                )}

                <div className="mb-4">
                  <h4 className="font-medium text-gray-900 mb-2">Services Offered:</h4>
                  <div className="flex flex-wrap gap-2">
                    {(() => {
                      const services = provider.services || []
                      const isFeatured = !!provider.isFeatured
                      const visible = isFeatured ? services : services.slice(0, 3)
                      const hidden = isFeatured ? 0 : Math.max(0, services.length - 3)
                      return (
                        <>
                          {visible.map((service) => (
                            <span
                              key={service}
                              className="bg-gray-100 text-gray-700 text-sm px-2 py-1 rounded"
                            >
                              {service}
                            </span>
                          ))}
                          {hidden > 0 && (
                            <span className="text-xs text-gray-500 self-center">+{hidden} more</span>
                          )}
                        </>
                      )
                    })()}
                  </div>
                </div>

                <div className="text-sm text-gray-600 mb-4">
                  <span className="font-medium">Coverage:</span> {getProviderCoverageDisplay(provider, cityName)}
                  {(provider as any).serviceRadiusMiles && (
                    <span> — within {(provider as any).serviceRadiusMiles} mile radius</span>
                  )}
                </div>

                <div className="flex justify-between items-center">
                  <ProviderActions
                    provider={provider}
                    currentLocation={`${cityName}, ${state}`}
                    variant="compact"
                  />
                  <Link
                    href={`/provider/${provider.slug}`}
                    className="text-primary-600 hover:text-primary-700 text-sm font-medium"
                  >
                    Full Details →
                  </Link>
                </div>
              </div>
              </Fragment>
              )
            })}
            </>
          )}
        </div>

        {/* Inline Lead Form */}
        <div className="mt-12">
          <InlineLeadForm city={cityName} state={state} />
        </div>

        {/* Local Info Section */}
        <div className="mt-12 bg-white rounded-lg shadow-md p-8">
          <h2 className="text-2xl font-bold text-gray-900 mb-6">
            About Mobile Phlebotomy in {cityName}, {state}
          </h2>
          
          <div className="grid md:grid-cols-2 gap-8">
            <div>
              <h3 className="text-lg font-semibold text-gray-900 mb-3">Why Choose Mobile Phlebotomy?</h3>
              <ul className="space-y-2 text-gray-600">
                <li>• Skip the wait at traditional labs</li>
                <li>• Comfortable home environment</li>
                <li>• Flexible scheduling around your needs</li>
                <li>• Independent mobile phlebotomy providers</li>
                <li>• Same accuracy as traditional lab draws</li>
              </ul>
            </div>
            
            <div>
              <h3 className="text-lg font-semibold text-gray-900 mb-3">What to Expect</h3>
              <ul className="space-y-2 text-gray-600">
                <li>• Quick 15-30 minute appointments</li>
                <li>• Professional, sterile equipment</li>
                <li>• Results sent directly to your doctor</li>
                <li>• Ask about insurance and visit fees</li>
                <li>• Follow-up support if needed</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}