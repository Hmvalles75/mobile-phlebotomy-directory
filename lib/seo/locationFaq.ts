export function buildLocationFaq(location: string) {
  const answers = [
    [
      `How much does mobile phlebotomy cost in ${location}?`,
      'Ask the provider for a quote for the visit and the laboratory for any separate testing charges.',
    ],
    [
      `How fast can I get a mobile phlebotomist in ${location}?`,
      'Appointment timing depends on your ZIP, the requested service, and the provider’s schedule. Ask the provider to confirm the appointment window.',
    ],
    [
      `Do mobile phlebotomists in ${location} accept insurance?`,
      'Ask your plan about the mobile visit and the laboratory tests separately. Confirm who will bill for each and what you may owe.',
    ],
    [
      `Which labs do mobile phlebotomists in ${location} work with?`,
      'Tell the provider which lab is on your order and confirm they can deliver the specimen there.',
    ],
  ]

  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: answers.map(([name, text]) => ({
      '@type': 'Question',
      name,
      acceptedAnswer: { '@type': 'Answer', text },
    })),
  }
}
