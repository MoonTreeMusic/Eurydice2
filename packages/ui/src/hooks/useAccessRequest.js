import { useCallback, useEffect, useRef, useState } from 'react'
import { apiClient } from '@eurydice/core'

const STORAGE_KEY = 'eurydice.accessRequestId'
const POLL_INTERVAL_MS = 15_000
const POLL_DEADLINE_MS = 20 * 60 * 1000

/**
 * Drives the request-access flow for someone who cannot sign in yet.
 *
 * The request id is kept in localStorage so a pending request survives an app
 * restart, and the status is polled on a bounded schedule (DESIGN.md §14.8).
 */
export function useAccessRequest() {
  const [requestId, setRequestId] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEY)
    } catch {
      return null
    }
  })
  const [status, setStatus] = useState(null)
  const [error, setError] = useState(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [pollExpired, setPollExpired] = useState(false)
  const startedAt = useRef(Date.now())

  const submit = useCallback(async (email, note) => {
    setIsSubmitting(true)
    setError(null)
    try {
      const result = await apiClient.requestAccess(email, note)
      try {
        localStorage.setItem(STORAGE_KEY, result.id)
      } catch {
        // A storage failure only costs the request its persistence across a
        // restart; the request itself was still recorded.
      }
      startedAt.current = Date.now()
      setPollExpired(false)
      setRequestId(result.id)
      setStatus(result.status)
      return true
    } catch (submitError) {
      setError(submitError.message)
      return false
    } finally {
      setIsSubmitting(false)
    }
  }, [])

  const clear = useCallback(() => {
    try {
      localStorage.removeItem(STORAGE_KEY)
    } catch {
      // Nothing to clear if storage is unavailable.
    }
    setRequestId(null)
    setStatus(null)
    setError(null)
    setPollExpired(false)
  }, [])

  const refresh = useCallback(async () => {
    if (!requestId) return
    try {
      const result = await apiClient.getAccessRequestStatus(requestId)
      setStatus(result.status)
      setError(null)
    } catch (refreshError) {
      setError(refreshError.message)
    }
  }, [requestId])

  useEffect(() => {
    if (!requestId || status === 'approved' || status === 'rejected' || status === 'failed') return

    let cancelled = false

    const tick = async () => {
      if (Date.now() - startedAt.current > POLL_DEADLINE_MS) {
        setPollExpired(true)
        return
      }
      try {
        const result = await apiClient.getAccessRequestStatus(requestId)
        if (cancelled) return
        setStatus(result.status)
        if (result.status === 'failed' && result.error) {
          setError(result.error)
        }
      } catch {
        // A transient failure must not end the poll; the next tick retries.
      }
    }

    tick()

    const timer = setInterval(tick, POLL_INTERVAL_MS)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [requestId, status])

  return { requestId, status, error, isSubmitting, pollExpired, submit, clear, refresh }
}
