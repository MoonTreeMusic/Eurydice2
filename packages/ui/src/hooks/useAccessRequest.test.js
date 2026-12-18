import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'

vi.mock('@eurydice/core', () => ({
  apiClient: {
    requestAccess: vi.fn(),
    getAccessRequestStatus: vi.fn(),
  },
}))

import { useAccessRequest } from './useAccessRequest'
import { apiClient } from '@eurydice/core'

const STORAGE_KEY = 'eurydice.accessRequestId'

beforeEach(() => {
  localStorage.clear()
  apiClient.requestAccess.mockReset()
  apiClient.getAccessRequestStatus.mockReset()
  apiClient.getAccessRequestStatus.mockResolvedValue({ id: 'req-1', status: 'pending' })
})

describe('useAccessRequest', () => {
  it('records the request and moves to the pending state', async () => {
    apiClient.requestAccess.mockResolvedValue({ id: 'req-1', status: 'pending' })

    const { result } = renderHook(() => useAccessRequest())
    expect(result.current.requestId).toBeNull()

    await act(async () => {
      await result.current.submit('user@example.com', 'note')
    })

    expect(apiClient.requestAccess).toHaveBeenCalledWith('user@example.com', 'note')
    expect(result.current.requestId).toBe('req-1')
    expect(result.current.status).toBe('pending')
    expect(localStorage.getItem(STORAGE_KEY)).toBe('req-1')
  })

  it('reports a submission failure without creating a pending request', async () => {
    apiClient.requestAccess.mockRejectedValue(new Error('Too many access requests.'))

    const { result } = renderHook(() => useAccessRequest())

    await act(async () => {
      const ok = await result.current.submit('user@example.com', '')
      expect(ok).toBe(false)
    })

    expect(result.current.error).toBe('Too many access requests.')
    expect(result.current.requestId).toBeNull()
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
  })

  it('resumes a request saved before a restart and flips to approved', async () => {
    localStorage.setItem(STORAGE_KEY, 'req-1')
    apiClient.getAccessRequestStatus.mockResolvedValue({ id: 'req-1', status: 'approved' })

    const { result } = renderHook(() => useAccessRequest())

    await waitFor(() => expect(result.current.status).toBe('approved'))
    expect(apiClient.getAccessRequestStatus).toHaveBeenCalledWith('req-1')
  })

  it('keeps polling through a transient status failure', async () => {
    localStorage.setItem(STORAGE_KEY, 'req-1')
    apiClient.getAccessRequestStatus.mockRejectedValueOnce(new Error('network'))

    const { result } = renderHook(() => useAccessRequest())

    await waitFor(() => expect(apiClient.getAccessRequestStatus).toHaveBeenCalled())
    expect(result.current.status).toBeNull()
    expect(result.current.requestId).toBe('req-1')
  })

  it('clears a stored request', async () => {
    localStorage.setItem(STORAGE_KEY, 'req-1')

    const { result } = renderHook(() => useAccessRequest())

    act(() => {
      result.current.clear()
    })

    expect(result.current.requestId).toBeNull()
    expect(result.current.status).toBeNull()
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
  })
})
