import { Metadata } from 'next'
import { buildLocationFaq } from '@/lib/seo/locationFaq'
import { notFound } from 'next/navigation'
import StatePageClient from './StatePageClient'
import { STATE_DATA as stateData } from '@/data/states-full'
import { getCitiesInState, getProvidersInState } from '@/lib/seo/internalLinks'
import { buildStateMetadata } from '@/lib/seo/locationMeta'
import { getProvidersForState } from '@/lib/providers-state'
import CitiesInState from '@/components/seo/CitiesInState'
import ProvidersInState from '@/components/seo/ProvidersInState'

type Props = {
  params: { state: string }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  // Live count in the title/description; see lib/seo/locationMeta.ts.
  return buildStateMetadata(params.state)
}

export default async function StatePage({ params }: Props) {
  const stateSlug = params.state
  const stateInfo = stateData[stateSlug]

  if (!stateInfo) {
    notFound()
  }

  // Server-rendered city directory — visible in initial HTML to Googlebot
  // even though StatePageClient hydrates its provider grid client-side.
  // The grid's providers are fetched here, not after hydration, so the HTML
  // never reads "0 providers available" above a list of providers.
  const [cities, stateProviders, gridProviders] = await Promise.all([
    getCitiesInState(stateInfo.abbr),
    getProvidersInState(stateInfo.abbr),
    getProvidersForState(stateInfo.abbr),
  ])
  const faqSchema = buildLocationFaq(stateInfo.name)

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />
      <StatePageClient stateSlug={stateSlug} initialProviders={gridProviders as any} />
      <div className="bg-gray-50">
        <div className="container mx-auto px-4 pb-12">
          <CitiesInState cities={cities} stateSlug={stateSlug} stateName={stateInfo.name} />
          <ProvidersInState providers={stateProviders} stateName={stateInfo.name} stateAbbr={stateInfo.abbr} />
        </div>
      </div>
    </>
  )
}
