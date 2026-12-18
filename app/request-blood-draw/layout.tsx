import type { Metadata } from 'next'
import { SITE_URL } from '@/lib/seo'

export const metadata: Metadata = {
  title: 'Request an At-Home Blood Draw',
  description: 'Submit a blood draw request with your ZIP and timing preferences. An eligible provider may contact you to confirm availability.',
  alternates: {
    canonical: `${SITE_URL}/request-blood-draw`,
  },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
