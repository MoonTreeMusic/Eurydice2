import { useState } from 'react'

// Collects an address and an optional note from someone who cannot sign in
// yet. The app never sends an email itself: approval and the Entra invitation
// are separate steps (DESIGN.md §14.2).
export function AccessRequestDialog({ isSubmitting, error, onSubmit, onCancel }) {
  const [email, setEmail] = useState('')
  const [note, setNote] = useState('')

  function submit(e) {
    e.preventDefault()
    onSubmit(email.trim(), note.trim())
  }

  return (
    <div className="modal-overlay" onMouseDown={onCancel}>
      <form className="modal" onMouseDown={(e) => e.stopPropagation()} onSubmit={submit}>
        <label className="modal-title" htmlFor="access-request-email">
          Request access
        </label>
        <p className="modal-help">
          Eurydice is invite-only. Leave your email address and we will invite you to the
          directory.
        </p>
        <input
          id="access-request-email"
          className="modal-input"
          type="email"
          required
          autoFocus
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onCancel()
          }}
        />
        <textarea
          className="modal-input modal-textarea"
          rows={3}
          maxLength={500}
          placeholder="Anything the administrator should know (optional)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        {error && <p className="login-error">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="btn-icon" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="btn-icon btn-primary" disabled={isSubmitting}>
            {isSubmitting ? 'Sending…' : 'Request access'}
          </button>
        </div>
      </form>
    </div>
  )
}
