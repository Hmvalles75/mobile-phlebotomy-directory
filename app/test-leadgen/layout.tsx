import type { Metadata } from 'next'
import type { ReactNode } from 'react'

export const metadata: Metadata = {
  title: 'Lead Form Test',
  alternates: { canonical: '/test-leadgen' },
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
}

export default function Layout({ children }: { children: ReactNode }) {
  return children
}
