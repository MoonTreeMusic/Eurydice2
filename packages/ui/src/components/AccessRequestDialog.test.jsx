import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { AccessRequestDialog } from './AccessRequestDialog'

describe('AccessRequestDialog', () => {
  it('submits the trimmed address and note', () => {
    const onSubmit = vi.fn()
    render(<AccessRequestDialog isSubmitting={false} error={null} onSubmit={onSubmit} onCancel={vi.fn()} />)

    fireEvent.change(screen.getByLabelText('Request access'), { target: { value: '  user@example.com  ' } })
    fireEvent.change(screen.getByPlaceholderText(/Anything the administrator/), {
      target: { value: '  I am on the team  ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Request access' }))

    expect(onSubmit).toHaveBeenCalledWith('user@example.com', 'I am on the team')
  })

  it('submits an empty note as an empty string', () => {
    const onSubmit = vi.fn()
    render(<AccessRequestDialog isSubmitting={false} error={null} onSubmit={onSubmit} onCancel={vi.fn()} />)

    fireEvent.change(screen.getByLabelText('Request access'), { target: { value: 'user@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Request access' }))

    expect(onSubmit).toHaveBeenCalledWith('user@example.com', '')
  })

  it('shows the error it is given', () => {
    render(
      <AccessRequestDialog
        isSubmitting={false}
        error="Too many access requests. Please try again later."
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
      />
    )

    expect(screen.getByText('Too many access requests. Please try again later.')).toBeTruthy()
  })

  it('disables the submit button while a request is in flight', () => {
    render(<AccessRequestDialog isSubmitting error={null} onSubmit={vi.fn()} onCancel={vi.fn()} />)

    const button = screen.getByRole('button', { name: 'Sending…' })
    expect(button.disabled).toBe(true)
  })

  it('cancels via the Cancel button', () => {
    const onCancel = vi.fn()
    render(<AccessRequestDialog isSubmitting={false} error={null} onSubmit={vi.fn()} onCancel={onCancel} />)

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
  })
})
