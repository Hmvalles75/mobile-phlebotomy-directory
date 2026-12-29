'use client'

import { useEffect, useState } from 'react'

// Both boundaries are midnight Eastern (EST throughout January).
const start = Date.parse('2027-01-01T00:00:00-05:00')
const end = Date.parse('2027-02-01T00:00:00-05:00')

export function CalmConnectOffer() {
  const [active, setActive] = useState(false)

  useEffect(() => {
    let timer: number
    function refresh() {
      window.clearTimeout(timer)
      const now = Date.now()
      setActive(start <= now && now < end)
      if (now < end) {
        const next = now < start ? start : end
        timer = window.setTimeout(refresh, Math.min(next - now, 86400000))
      }
    }
    refresh()
    window.addEventListener('pageshow', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('pageshow', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  if (!active) return null
  return (
    <aside className="mt-4 rounded-lg bg-blue-50 p-4 text-blue-950">
      <strong>January 1–31, 2027 only (Eastern time)</strong>
      <p>Routine mobile blood draws cost $50 for one person or $75 per couple. Additional mileage fees apply beyond 15 miles.</p>
    </aside>
  )
}
