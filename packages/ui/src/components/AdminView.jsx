import { useCallback, useEffect, useState } from 'react'
import { apiClient } from '@eurydice/core'

function formatRequestedAt(value) {
  if (!value) return ''
  return new Date(value).toLocaleString()
}

// Approving records the approval; it does not create the Entra account. The
// administrator still has to invite the person in the Entra admin centre, and
// the requester is told to expect an email (DESIGN.md §14.9).
export function AdminView() {
  const [requests, setRequests] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState(null)
  const [busyId, setBusyId] = useState(null)

  const refresh = useCallback(async () => {
    try {
      const pending = await apiClient.getAccessRequests()
      setRequests(pending)
      setError(null)
    } catch (refreshError) {
      setError(refreshError.message)
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  const decide = useCallback(
    async (id, action) => {
      setBusyId(id)
      try {
        if (action === 'approve') {
          await apiClient.approveAccessRequest(id)
        } else {
          await apiClient.rejectAccessRequest(id)
        }
        await refresh()
      } catch (decideError) {
        setError(decideError.message)
      } finally {
        setBusyId(null)
      }
    },
    [refresh]
  )

  if (isLoading) {
    return <div className="empty-state">Loading access requests…</div>
  }

  return (
    <div className="admin-view">
      <h2 className="admin-title">Access requests</h2>
      <p className="admin-help">
        Approving records the approval in Eurydice only. You still need to invite the person in the
        Entra admin centre before they can sign in.
      </p>
      {error && <p className="login-error">{error}</p>}
      {requests.length === 0 ? (
        <p className="empty-message">No pending requests.</p>
      ) : (
        <table className="admin-table">
          <thead>
            <tr>
              <th>Requested</th>
              <th>Address</th>
              <th>Note</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {requests.map((request) => (
              <tr key={request.id}>
                <td>{formatRequestedAt(request.requestedAt)}</td>
                <td>{request.email}</td>
                <td>{request.note || '—'}</td>
                <td className="admin-actions">
                  <button
                    type="button"
                    className="btn-icon btn-primary"
                    disabled={busyId === request.id}
                    onClick={() => decide(request.id, 'approve')}
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    className="btn-icon"
                    disabled={busyId === request.id}
                    onClick={() => decide(request.id, 'reject')}
                  >
                    Reject
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
