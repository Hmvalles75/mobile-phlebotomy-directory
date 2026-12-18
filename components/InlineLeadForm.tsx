'use client'

import { useState } from 'react'
import Link from 'next/link'
import { captureAttribution } from '@/lib/attribution'
import { ga4 } from '@/lib/ga4'
import { isValidUSPhone, PHONE_VALIDATION_MESSAGE } from '@/lib/phoneValidation'
import { SelfPayDisclosure, InsuranceOnlyNote } from '@/components/SelfPayDisclosure'

interface InlineLeadFormProps {
  city: string
  state: string
  variant?: 'card' | 'no-results'
}

export default function InlineLeadForm({ city, state, variant = 'card' }: InlineLeadFormProps) {
  const [formData, setFormData] = useState({
    fullName: '',
    phone: '',
    email: '',
    zip: '',
    cityInput: '',
    urgency: 'STANDARD' as 'STANDARD' | 'STAT',
    notes: '',
    // Intent gates — both required to filter low-intent submissions
    hasDoctorOrder: '' as '' | 'yes' | 'no' | 'need_help',
    paymentMethod: '' as '' | 'insurance' | 'out_of_pocket' | 'not_sure',
  })
  const [loading, setLoading] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState('')
  // Non-blocking ZIP hint. An unknown ZIP still submits (real ZIPs are
  // missing from the table), but a typo we can name is worth one line.
  const [zipHint, setZipHint] = useState<{ text: string; suggestion?: string } | null>(null)

  const checkZip = async (zip: string) => {
    setZipHint(null)
    if (zip.length !== 5) return
    try {
      const q = new URLSearchParams({ zip, city: city || formData.cityInput || '', state: state || '' })
      const res = await fetch(`/api/zip-lookup?${q.toString()}`)
      const data = await res.json()
      if (data.ok) return
      if (data.suggestion?.zip) setZipHint({ text: `We don't recognize ZIP ${zip}. Did you mean ${data.suggestion.zip} (${data.suggestion.city}, ${data.suggestion.state})?`, suggestion: data.suggestion.zip })
      else setZipHint({ text: `We don't recognize ZIP ${zip}. Please double-check it; you can still submit.` })
    } catch {
      // hint only; never block
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    // Intent gates — required to filter low-intent submissions
    if (!formData.hasDoctorOrder) {
      setError('Please answer the doctor\'s order question — required to match you with a provider.')
      return
    }
    if (!formData.paymentMethod) {
      setError('Please answer the payment question — required to match you with a provider.')
      return
    }
    if (!isValidUSPhone(formData.phone)) {
      setError(PHONE_VALIDATION_MESSAGE)
      return
    }

    setLoading(true)
    setError('')

    try {
      // Lookup ZIP to get city/state, or use page defaults
      let submitCity = city || formData.cityInput
      let submitState = state

      if (formData.zip && formData.zip.length === 5) {
        try {
          const zipRes = await fetch(`/api/zip-lookup?zip=${formData.zip}`)
          const zipData = await zipRes.json()
          if (zipData.ok) {
            if (!submitCity) submitCity = zipData.city
            if (!submitState) submitState = zipData.state
          }
        } catch {
          // Fall back to page city/state
        }
      }

      const response = await fetch('/api/lead/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...formData,
          city: submitCity,
          state: submitState,
          labPreference: 'Other/Unsure',
          source: 'inline_city_page',
          attribution: captureAttribution(),
        })
      })

      const data = await response.json()

      if (data.ok) {
        // Fire GA4 conversion event AFTER server confirms ok=true.
        // Previously missing — submissions from this inline city-page form
        // weren't appearing in the GA4 funnel, which made the platform
        // conversion rate look artificially low.
        if (typeof window !== 'undefined') {
          ga4.leadFormSubmitSuccess({
            lead_id: data.leadId || data.id,
            source_page: window.location.href,
            provider_slug: null,  // inline city form never sits on a provider page
            placement: 'inline',
            form_location: 'inline_lead_form',
            city: submitCity,
            state: submitState,
            zip: formData.zip,
            urgency: formData.urgency,
          })
        }
        setSubmitted(true)
      } else {
        setError(data.message || data.error || 'Failed to submit. Please try again.')
      }
    } catch {
      setError('Network error. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  if (submitted) {
    return (
      <div className={`rounded-xl p-8 text-center ${variant === 'no-results' ? 'bg-green-50 border-2 border-green-200' : 'bg-green-50'}`}>
        <div className="text-4xl mb-3">✅</div>
        <h3 className="text-xl font-bold text-gray-900 mb-2">Request Submitted!</h3>
        <p className="text-gray-600">
          We're matching you with a mobile phlebotomist in the {city}, {state} area.
          You'll hear from a provider shortly.
        </p>
      </div>
    )
  }

  const isNoResults = variant === 'no-results'

  return (
    <div className={`rounded-xl p-8 ${isNoResults ? 'bg-primary-50 border-2 border-primary-200' : 'bg-gray-50 border border-gray-200'}`}>
      <div className="text-center mb-6">
        <h3 className="text-xl font-bold text-gray-900 mb-2">
          {isNoResults
            ? `Need a Mobile Phlebotomist in ${city || state}?`
            : `Request a Mobile Blood Draw${city ? ` in ${city}` : ''}`
          }
        </h3>
        <p className="text-gray-600 text-sm">
          {isNoResults
            ? "Submit your info and we'll match you with a provider in your area — usually within a few hours."
            : "Submit a request for eligible providers in your area. A provider who can take the request may contact you."
          }
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 max-w-lg mx-auto">
        {/* B2B funnel diversion */}
        <div className="px-3 py-2 bg-white border border-gray-200 rounded-md text-sm">
          <span className="text-gray-600">Need 5+ draws or running a clinical study?</span>{' '}
          <Link href="/request-coverage" className="text-primary-600 hover:underline font-medium">
            Request coverage →
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Full Name *</label>
            <input
              type="text"
              required
              value={formData.fullName}
              onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              placeholder="Your name"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Phone *</label>
            <input
              type="tel"
              required
              value={formData.phone}
              onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              placeholder="(555) 555-5555"
            />
          </div>
        </div>

        <div className={`grid grid-cols-1 ${!city ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-4`}>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
            <input
              type="email"
              value={formData.email}
              onChange={(e) => setFormData({ ...formData, email: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              placeholder="your@email.com"
            />
          </div>
          {!city && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">City *</label>
              <input
                type="text"
                required
                value={formData.cityInput}
                onChange={(e) => setFormData({ ...formData, cityInput: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                placeholder="Your city"
              />
            </div>
          )}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">ZIP Code *</label>
            <input
              type="text"
              required
              maxLength={5}
              value={formData.zip}
              onChange={(e) => setFormData({ ...formData, zip: e.target.value.replace(/\D/g, '') })}
              onBlur={(e) => checkZip(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              placeholder="ZIP code"
            />
            {zipHint && (
              <p className="mt-1 text-xs text-amber-700">
                {zipHint.text}{' '}
                {zipHint.suggestion && (
                  <button type="button" onClick={() => { setFormData({ ...formData, zip: zipHint.suggestion! }); setZipHint(null) }} className="underline font-medium">Use {zipHint.suggestion}</button>
                )}
              </p>
            )}
          </div>
        </div>

        {/* Doctor's order — intent gate */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Do you have a doctor's order for this draw? <span className="text-red-500">*</span>
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {[
              { value: 'yes', label: 'Yes, I have one' },
              { value: 'no', label: "No, I don't" },
              { value: 'need_help', label: 'I need help with that' },
            ].map(opt => (
              <label
                key={opt.value}
                className={`flex items-center justify-center px-3 py-2 border rounded-lg cursor-pointer text-sm transition-colors ${
                  formData.hasDoctorOrder === opt.value
                    ? 'bg-primary-50 border-primary-500 text-primary-700 font-medium'
                    : 'border-gray-300 hover:bg-white'
                }`}
              >
                <input
                  type="radio"
                  name="hasDoctorOrder"
                  value={opt.value}
                  checked={formData.hasDoctorOrder === opt.value}
                  onChange={(e) => setFormData({ ...formData, hasDoctorOrder: e.target.value as any })}
                  className="sr-only"
                />
                {opt.label}
              </label>
            ))}
          </div>
        </div>

        {/* Payment — intent gate */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Are you OK paying out-of-pocket if insurance doesn't cover? <span className="text-red-500">*</span>
          </label>
          <SelfPayDisclosure compact />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {[
              { value: 'out_of_pocket', label: "Yes, I'm OK with that" },
              { value: 'insurance',     label: 'Only if insurance covers' },
              { value: 'not_sure',      label: "I'm not sure yet" },
            ].map(opt => (
              <label
                key={opt.value}
                className={`flex items-center justify-center px-3 py-2 border rounded-lg cursor-pointer text-sm transition-colors ${
                  formData.paymentMethod === opt.value
                    ? 'bg-primary-50 border-primary-500 text-primary-700 font-medium'
                    : 'border-gray-300 hover:bg-white'
                }`}
              >
                <input
                  type="radio"
                  name="paymentMethod"
                  value={opt.value}
                  checked={formData.paymentMethod === opt.value}
                  onChange={(e) => setFormData({ ...formData, paymentMethod: e.target.value as any })}
                  className="sr-only"
                />
                {opt.label}
              </label>
            ))}
          </div>
          {formData.paymentMethod === 'insurance' && <InsuranceOnlyNote compact />}
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Notes (optional)</label>
          <textarea
            rows={2}
            value={formData.notes}
            onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
            placeholder="Any details — preferred time, special needs..."
          />
        </div>

        {error && (
          <p className="text-red-600 text-sm text-center">{error}</p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full bg-primary-600 text-white py-3 px-6 rounded-lg hover:bg-primary-700 transition-colors font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {loading ? 'Submitting...' : 'Request a Phlebotomist'}
        </button>

        <p className="text-xs text-gray-500 text-center">
          Free service — no fees, no obligation. A provider will reach out to schedule.
        </p>
      </form>
    </div>
  )
}
