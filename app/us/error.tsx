'use client'

import Link from 'next/link'

export default function LocationDirectoryError({ reset }: { reset: () => void }) {
  return (
    <main className="container mx-auto max-w-2xl px-4 py-12">
      <h1 className="text-2xl font-bold">The directory is temporarily unavailable</h1>
      <p className="mt-3">Try loading the listings again or submit a blood draw request.</p>
      <div className="mt-5 flex flex-wrap gap-4">
        <button type="button" onClick={reset} className="text-primary-700 underline">Try again</button>
        <Link href="/request-blood-draw" className="text-primary-700 underline">Request a blood draw</Link>
      </div>
    </main>
  )
}
