import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = {
  title: 'Can Mobile Phlebotomists Bill Medicare?',
  description: 'Understand which Medicare rules apply to specimen collection and travel and how to confirm who can submit the claim.',
}

export default function MedicareBillingPage() {
  return (
    <main className="container mx-auto max-w-4xl px-4 py-12">
      <h1 className="text-4xl font-bold text-gray-900">Can Mobile Phlebotomists Bill Medicare?</h1>
      <div className="prose mt-6 max-w-none">
        <p>
          Before submitting a claim, confirm which enrolled entity can bill for the service and which rules apply.
          Work with the billing laboratory or your Medicare Administrative Contractor to check enrollment,
          documentation, and payment requirements for the specific collection.
        </p>
        <h2>Separate collection, travel, and testing</h2>
        <p>
          CMS allows specimen collection fees under defined conditions, including certain medically necessary
          collections from homebound patients. A travel allowance is payable only when the collection qualifies
          and the applicable travel requirements are met. The diagnostic laboratory test is a separate service.
        </p>
        <p>
          CMS lists G0471 as a specimen collection code for specified settings.
          P9603 and P9604 are travel allowance codes. Check the current CMS guidance and your contractor’s
          instructions for applicability, rates, and documentation before billing.
        </p>
        <ul>
          <li><a href="https://www.cms.gov/files/document/mm14345-travel-allowance-fees-specimen-collection-cy-2026-updates.pdf">CMS specimen collection and travel guidance</a></li>
          <li><a href="https://www.cms.gov/Regulations-and-Guidance/Guidance/Manuals/downloads/clm104c16.pdf">Medicare Claims Processing Manual, chapter 16</a></li>
        </ul>
        <h2>Related resources</h2>
        <ul>
          <li><Link href="/mobile-phlebotomy-insurance-coverage">Patient insurance and home visit fees</Link></li>
          <li><Link href="/how-to-get-contracts-mobile-phlebotomy">How to get mobile phlebotomy contracts</Link></li>
          <li><Link href="/mobile-phlebotomy-1099-contractor">Working as a mobile phlebotomy contractor</Link></li>
          <li><Link href="/how-to-get-patients-as-a-mobile-phlebotomist">How to get mobile phlebotomy patients</Link></li>
        </ul>
        <Link href="/add-provider">List your mobile phlebotomy service</Link>
      </div>
    </main>
  )
}
