import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { PageAppearance } from './PageAppearance'
import { documentFromText } from './document'
it('explains a cover rejection and permits retrying the same file without losing writing', async () => {
  const onUpload = vi
    .fn()
    .mockRejectedValueOnce(Error('Choose a photo smaller than 5 MiB.'))
    .mockResolvedValueOnce('11000000-0000-0000-0000-000000000001')
  const apply = vi.fn()
  render(
    <PageAppearance
      document={documentFromText('Keep synthetic writing')}
      onApply={apply}
      onUpload={onUpload}
    />,
  )
  await userEvent.click(
    screen.getByRole('button', { name: /Cover & page icon/ }),
  )
  const input = screen.getByLabelText('Upload cover')
  expect(input).toHaveAttribute('accept', 'image/*')
  const file = new File(['synthetic'], 'fixture.jpg', { type: 'image/jpeg' })
  await userEvent.upload(input, file)
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'smaller than 5 MiB',
  )
  expect(apply).not.toHaveBeenCalled()
  await userEvent.upload(input, file)
  expect(onUpload).toHaveBeenCalledTimes(2)
  expect(
    apply.mock.calls[0][0].document.content.content[0].content[0].text,
  ).toBe('Keep synthetic writing')
  expect(apply.mock.calls[0][0].document.page.assetId).toBe(
    '11000000-0000-0000-0000-000000000001',
  )
})

it('keeps the previous cover on a cancelled or rejected mobile selection', async () => {
  const onUpload = vi.fn().mockRejectedValue(Error('Choose a JPEG, PNG or WebP photo.'))
  const apply = vi.fn()
  render(
    <PageAppearance
      document={documentFromText('Keep writing')}
      showCover
      preset="forest"
      onApply={apply}
      onUpload={onUpload}
    />,
  )
  await userEvent.click(screen.getByRole('button', { name: /Cover & page icon/ }))
  const input = screen.getByLabelText('Upload cover')
  const cover = screen.getByRole('img', { name: 'forest cover' })
  expect(screen.getByRole('dialog')).not.toContainElement(cover)
  await userEvent.upload(input, [])
  expect(onUpload).not.toHaveBeenCalled()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  await userEvent.upload(input, new File(['heic'], 'photo.heic', { type: 'image/heic' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Your previous cover is unchanged.')
  expect(screen.getByRole('img', { name: 'forest cover' })).toBeInTheDocument()
  expect(apply).not.toHaveBeenCalled()
})
it('explains why offline uploads are disabled', async () => {
  render(
    <PageAppearance offline document={documentFromText('Private writing')} onApply={vi.fn()} onUpload={vi.fn()} />,
  )
  await userEvent.click(screen.getByRole('button', { name: /Cover & page icon/ }))
  expect(screen.getByLabelText('Upload cover')).toBeDisabled()
  expect(screen.getByText('Reconnect to upload a private cover.')).toBeVisible()
})

it('distinguishes shared gallery covers from private uploads for guest pages', async () => {
  render(
    <PageAppearance
      document={documentFromText('Guest writing')}
      onApply={vi.fn()}
    />,
  )
  await userEvent.click(screen.getByRole('button', { name: /Cover & page icon/ }))
  expect(
    screen.getByText(/gallery contains shared DearDaily cover images/i),
  ).toBeVisible()
  expect(
    screen.getByText(/Private cover uploads are not enabled here/i),
  ).toBeVisible()
})

it('keeps the appearance dialog open on picker cancel but honors dialog cancel', async () => {
  render(<PageAppearance onApply={vi.fn()} onUpload={vi.fn()} />)
  await userEvent.click(screen.getByRole('button', { name: /Cover & page icon/ }))
  const input = screen.getByLabelText('Upload cover')
  fireEvent(input, new Event('cancel', { bubbles: true }))
  expect(input).toBeInTheDocument()
  expect(input).toBeEnabled()
  fireEvent(screen.getByRole('dialog'), new Event('cancel'))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})
