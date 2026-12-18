import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = {
  title: 'Does Insurance Cover Mobile Phlebotomy?',
  description: 'Learn how to check coverage for lab tests, home specimen collection, and travel before scheduling an at-home blood draw.',
}

export default function InsuranceCoveragePage() {
  return (
    <main className="container mx-auto max-w-4xl px-4 py-12">
      <h1 className="text-4xl font-bold text-gray-900">Does Insurance Cover Mobile Phlebotomy?</h1>
      <div className="prose mt-6 max-w-none">
        <p>
          Ask about two separate charges before booking an at-home blood draw. The laboratory may bill for the tests,
          and the mobile provider or laboratory may bill separately for specimen collection or travel.
          Coverage for the tests alone does not establish coverage for the home visit.
        </p>
        <h2>Original Medicare</h2>
        <p>
          Part B covers qualifying diagnostic laboratory tests ordered by a healthcare provider.
          Medicare also allows separate specimen collection and travel payments in specific circumstances,
          including certain medically necessary collections from homebound patients by trained technicians.
          Ask the ordering clinician and laboratory whether your collection meets those requirements
          and who would bill for it.
        </p>
        <ul>
          <li><a href="https://www.medicare.gov/coverage/diagnostic-laboratory-tests">Medicare coverage for diagnostic laboratory tests</a></li>
          <li><a href="https://www.cms.gov/files/document/mm14345-travel-allowance-fees-specimen-collection-cy-2026-updates.pdf">CMS specimen collection and travel rules</a></li>
        </ul>
        <h2>Medicare Advantage, Medicaid, and private plans</h2>
        <p>
          Ask your plan about your specific service, address, and billing provider. If you have Medicaid,
          check with your state program or managed care plan. Ask whether you need a referral or prior
          authorization and whether the laboratory and mobile provider participate in your plan.
        </p>
        <h2>What to confirm before scheduling</h2>
        <ul>
          <li>Which laboratory will process the order and bill for testing?</li>
          <li>Who will bill for collection and travel, and what will you owe if those charges are excluded?</li>
          <li>Are an order, documentation, or prior authorization required?</li>
          <li>What is the self-pay visit fee if the plan will not cover it?</li>
        </ul>
        <p>
          <Link href="/mobile-phlebotomy-cost">Read about visit and testing costs</Link>
          {' or '}
          <Link href="/search">browse provider listings</Link>.
        </p>
      </div>
    </main>
  )
}
