import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { PageAppearance } from './PageAppearance'
import { emojiCatalog, compatibleLegacyIcon, entryIcon } from './emojis'
import {
  documentFromText,
  publicWritingDocument,
  validateDocument,
} from './document'
it('offers hundreds of unique searchable icons and preserves legacy database compatibility', () => {
  expect(emojiCatalog.length).toBeGreaterThan(200)
  expect(new Set(emojiCatalog.map((v) => v.emoji)).size).toBe(
    emojiCatalog.length,
  )
  expect(compatibleLegacyIcon('🌿')).toBe('🌿')
  expect(compatibleLegacyIcon('🐱')).toBeNull()
  const doc = validateDocument({
    ...documentFromText('Original words'),
    icon: '🐱',
  })
  expect(entryIcon(doc, null)).toBe('🐱')
  expect(publicWritingDocument(doc).icon).toBe('🐱')
  expect(() => validateDocument({ ...doc, icon: '<script>' })).toThrow()
})
it('applies a new emoji in structured content without changing legacy column constraints', () => {
  const onApply = vi.fn(),
    doc = documentFromText('Original words')
  const view = render(<PageAppearance document={doc} onApply={onApply} />)
  fireEvent.click(screen.getByRole('button', { name: /Cover & page icon/ }))
  expect(screen.queryByRole('searchbox')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Emoji' }))
  const search = screen.getByRole('searchbox', { name: 'Search emoji' })
  fireEvent.change(search, { target: { value: 'no-such-emoji' } })
  expect(screen.getByRole('status')).toHaveTextContent(/No matching emoji/)
  fireEvent.change(search, { target: { value: 'Cat' } })
  expect(screen.queryByRole('button', { name: 'Use 😀' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Use 🐱' }))
  const saved = onApply.mock.calls[0][0]
  expect(saved.icon).toBeNull()
  expect(saved.document.icon).toBe('🐱')
  expect(saved.document.content).toEqual(doc.content)
  view.rerender(
    <PageAppearance
      document={saved.document}
      icon={saved.icon}
      onApply={onApply}
    />,
  )
  expect(
    screen.getByRole('button', { name: /🐱 Cover & page icon/ }),
  ).toBeVisible()
})
it('waits for cover upload confirmation before applying a new private image', async () => {
  let finish: (id: string) => void = () => {}
  const onUpload = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          finish = resolve
        }),
    ),
    onApply = vi.fn()
  render(
    <PageAppearance
      document={documentFromText('Keep these words')}
      onUpload={onUpload}
      onApply={onApply}
    />,
  )
  await userEvent.click(
    screen.getByRole('button', { name: /Cover & page icon/ }),
  )
  await userEvent.upload(
    screen.getByLabelText('Upload cover'),
    new File(['synthetic'], 'synthetic.jpg', { type: 'image/jpeg' }),
  )
  expect(onApply).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Emoji' }))
  expect(screen.getByRole('button', { name: 'Use 🐱' })).toBeDisabled()
  finish('81000000-0000-4000-8000-000000000001')
  await waitFor(() => expect(onApply).toHaveBeenCalledOnce())
  expect(onApply).toHaveBeenCalledWith(
    expect.objectContaining({
      document: expect.objectContaining({
        page: {
          cover: 'upload',
          assetId: '81000000-0000-4000-8000-000000000001',
          position: 50,
        },
      }),
    }),
  )
})

it('opens cover options from the chosen cover and retains the original writing', async () => {
  const document = documentFromText('Keep every word')
  const onApply = vi.fn()
  render(
    <PageAppearance
      showCover
      document={document}
      preset="dawn"
      onApply={onApply}
    />,
  )
  await userEvent.click(
    screen.getByRole('button', { name: 'Change or remove cover' }),
  )
  expect(screen.getByRole('dialog')).toBeVisible()
  await userEvent.click(
    screen.getByRole('button', { name: "The Rocky Mountains, Lander's Peak" }),
  )
  expect(onApply.mock.calls[0][0].document.content).toEqual(document.content)
  expect(onApply.mock.calls[0][0].document.page.cover).toBe('met-landers-peak')
})
