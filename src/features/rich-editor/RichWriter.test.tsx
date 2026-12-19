import userEvent from '@testing-library/user-event'
import { it, expect, vi } from 'vitest'
import { StrictMode, useState } from 'react'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { RichWriter } from './RichWriter'
import { documentFromText } from './document'

function mockEditorGeometry() {
  const properties: [object, string, PropertyDescriptor][] = [
    [
      Document.prototype,
      'elementFromPoint',
      { configurable: true, value: () => document.querySelector('.tiptap') },
    ],
    [
      HTMLElement.prototype,
      'getClientRects',
      { configurable: true, value: () => [] },
    ],
    [
      HTMLElement.prototype,
      'getBoundingClientRect',
      { configurable: true, value: () => new DOMRect(0, 0, 1, 1) },
    ],
    [
      Range.prototype,
      'getClientRects',
      { configurable: true, value: () => [] },
    ],
    [
      Range.prototype,
      'getBoundingClientRect',
      { configurable: true, value: () => new DOMRect(0, 0, 1, 1) },
    ],
  ]
  const originals = properties.map(([target, key]) =>
    Object.getOwnPropertyDescriptor(target, key),
  )
  properties.forEach(([target, key, descriptor]) =>
    Object.defineProperty(target, key, descriptor),
  )
  return () => {
    properties.forEach(([target, key], index) => {
      const descriptor = originals[index]
      if (descriptor) Object.defineProperty(target, key, descriptor)
      else Reflect.deleteProperty(target, key)
    })
  }
}

it('loading a saved document and enabling editing never emits an empty save', async () => {
  const onChange = vi.fn()
  const view = render(
    <RichWriter value={documentFromText('')} onChange={onChange} disabled />,
  )
  await screen.findByRole('textbox', { name: 'Journal body' })
  onChange.mockClear()
  view.rerender(
    <RichWriter
      value={documentFromText('Saved synthetic words')}
      onChange={onChange}
      disabled={false}
    />,
  )
  await waitFor(() =>
    expect(
      screen.getByRole('textbox', { name: 'Journal body' }),
    ).toHaveTextContent('Saved synthetic words'),
  )
  expect(onChange).not.toHaveBeenCalled()
})

it('mounts safely through StrictMode editor teardown and recreation', async () => {
  const onChange = vi.fn()
  render(
    <StrictMode>
      <RichWriter
        value={documentFromText('Strict mode words')}
        onChange={onChange}
      />
    </StrictMode>,
  )
  await waitFor(() =>
    expect(
      screen.getByRole('textbox', { name: 'Journal body' }),
    ).toHaveTextContent('Strict mode words'),
  )
  expect(onChange).not.toHaveBeenCalled()
})

it('exposes slash-command relationships only while the listbox is visible', async () => {
  const restoreGeometry = mockEditorGeometry()
  try {
    const { container } = render(
      <RichWriter value={documentFromText('')} onChange={vi.fn()} />,
    )
    const body = await screen.findByRole('textbox', { name: 'Journal body' })
    expect(body).not.toHaveAttribute('aria-expanded')
    expect(body).not.toHaveAttribute('aria-controls')
    expect(body).not.toHaveAttribute('aria-activedescendant')
    expect(container.querySelector('[data-placeholder]')).toHaveAttribute(
      'data-placeholder',
      'Write something...',
    )

    body.focus()
    await userEvent.keyboard('/')
    const listbox = await screen.findByRole('listbox', {
      name: 'Block commands',
    })
    expect(body).toHaveAttribute('aria-controls', listbox.id)
    const activeChoice = document.getElementById(
      body.getAttribute('aria-activedescendant') ?? '',
    )
    expect(activeChoice).toHaveAttribute('role', 'option')
    await userEvent.keyboard('{Escape}')
    await waitFor(() => {
      expect(body).not.toHaveAttribute('aria-controls')
      expect(body).not.toHaveAttribute('aria-activedescendant')
    })
  } finally {
    restoreGeometry()
  }
})

it.each([
  ['Bullet list', 'ul'],
  ['Numbered list', 'ol'],
])(
  'converts the active paragraph to a valid %s without adding a blank block',
  async (label, tag) => {
    const restoreGeometry = mockEditorGeometry()
    try {
      const user = userEvent.setup()
      const onChange = vi.fn()
      render(
        <RichWriter
          value={documentFromText('Existing text')}
          onChange={onChange}
        />,
      )
      const body = await screen.findByRole('textbox', { name: 'Journal body' })
      await user.click(screen.getByRole('button', { name: 'Insert block' }))
      await user.click(screen.getByRole('option', { name: new RegExp(label) }))

      expect(body.querySelector(`${tag} > li > p`)).toHaveTextContent(
        'Existing text',
      )
      expect(body.querySelectorAll(`:scope > ${tag}`)).toHaveLength(1)
      expect(body.querySelector(':scope > p')).toBeNull()
      const saved = onChange.mock.calls.at(-1)?.[0]
      expect(saved.content.content[0]).toMatchObject({
        type: tag === 'ul' ? 'bulletList' : 'orderedList',
        content: [
          {
            type: 'listItem',
            content: [
              {
                type: 'paragraph',
                content: [{ type: 'text', text: 'Existing text' }],
              },
            ],
          },
        ],
      })
    } finally {
      restoreGeometry()
    }
  },
)

it('moves, copies, and cuts the active writing block with Ctrl shortcuts', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  const originalClientRects = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    'getClientRects',
  )
  const originalBoundingRect = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    'getBoundingClientRect',
  )
  const originalRangeClientRects = Object.getOwnPropertyDescriptor(
    Range.prototype,
    'getClientRects',
  )
  const originalRangeBoundingRect = Object.getOwnPropertyDescriptor(
    Range.prototype,
    'getBoundingClientRect',
  )
  Object.defineProperty(HTMLElement.prototype, 'getClientRects', {
    configurable: true,
    value: () => [],
  })
  Object.defineProperty(HTMLElement.prototype, 'getBoundingClientRect', {
    configurable: true,
    value: () => new DOMRect(0, 0, 1, 1),
  })
  Object.defineProperty(Range.prototype, 'getClientRects', {
    configurable: true,
    value: () => [],
  })
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
    configurable: true,
    value: () => new DOMRect(0, 0, 1, 1),
  })
  const originalClipboard = Object.getOwnPropertyDescriptor(
    navigator,
    'clipboard',
  )
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  })
  try {
    render(
      <RichWriter
        value={documentFromText('First line\nSecond line')}
        onChange={vi.fn()}
      />,
    )
    const body = await screen.findByRole('textbox', { name: 'Journal body' })
    body.focus()
    fireEvent.keyDown(body, { key: 'ArrowDown', ctrlKey: true })
    await waitFor(() =>
      expect(body.textContent?.indexOf('First line')).toBeGreaterThan(
        body.textContent?.indexOf('Second line') ?? -1,
      ),
    )
    fireEvent.keyDown(body, { key: 'c', ctrlKey: true })
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('First line'))
    fireEvent.keyDown(body, { key: 'k', ctrlKey: true })
    await waitFor(() => {
      expect(body).toHaveTextContent('Second line')
      expect(body).not.toHaveTextContent('First line')
    })
  } finally {
    if (originalClientRects)
      Object.defineProperty(
        HTMLElement.prototype,
        'getClientRects',
        originalClientRects,
      )
    else Reflect.deleteProperty(HTMLElement.prototype, 'getClientRects')
    if (originalBoundingRect)
      Object.defineProperty(
        HTMLElement.prototype,
        'getBoundingClientRect',
        originalBoundingRect,
      )
    else Reflect.deleteProperty(HTMLElement.prototype, 'getBoundingClientRect')
    if (originalRangeClientRects)
      Object.defineProperty(
        Range.prototype,
        'getClientRects',
        originalRangeClientRects,
      )
    else Reflect.deleteProperty(Range.prototype, 'getClientRects')
    if (originalRangeBoundingRect)
      Object.defineProperty(
        Range.prototype,
        'getBoundingClientRect',
        originalRangeBoundingRect,
      )
    else Reflect.deleteProperty(Range.prototype, 'getBoundingClientRect')
    if (originalClipboard)
      Object.defineProperty(navigator, 'clipboard', originalClipboard)
    else Reflect.deleteProperty(navigator, 'clipboard')
  }
})

it('offers every writing font when selected text opens its formatting popover', async () => {
  const originalElementFromPoint = Object.getOwnPropertyDescriptor(
    Document.prototype,
    'elementFromPoint',
  )
  const originalRect = Object.getOwnPropertyDescriptor(
    Range.prototype,
    'getBoundingClientRect',
  )
  const originalRects = Object.getOwnPropertyDescriptor(
    Range.prototype,
    'getClientRects',
  )
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
    configurable: true,
    value: () => new DOMRect(8, 8, 1, 1),
  })
  Object.defineProperty(Document.prototype, 'elementFromPoint', {
    configurable: true,
    value: () => document.querySelector('.tiptap'),
  })
  Object.defineProperty(Range.prototype, 'getClientRects', {
    configurable: true,
    value: () => Object.assign([new DOMRect(8, 8, 1, 1)], { item: () => null }),
  })
  const onChange = vi.fn()
  try {
    render(
      <RichWriter
        value={documentFromText('Choose one font')}
        onChange={onChange}
      />,
    )
    const body = await screen.findByRole('textbox', { name: 'Journal body' })
    await userEvent.click(body)
    await userEvent.keyboard('{Control>}a{/Control}')
    const font = await screen.findByRole('combobox', { name: 'Font family' })
    expect(
      Array.from((font as HTMLSelectElement).options).map((x) => x.text),
    ).toEqual([
      'Default',
      'Serif',
      'Sans serif',
      'Literary',
      'Humanist',
      'Monospace',
    ])
    await userEvent.selectOptions(font, 'Palatino Linotype')
    await waitFor(() => expect(onChange).toHaveBeenCalled())
    expect(onChange.mock.calls.at(-1)?.[0]).toMatchObject({
      content: {
        content: [
          {
            content: [
              {
                marks: [
                  {
                    type: 'textStyle',
                    attrs: { fontFamily: 'Palatino Linotype' },
                  },
                ],
              },
            ],
          },
        ],
      },
    })
  } finally {
    if (originalElementFromPoint)
      Object.defineProperty(
        Document.prototype,
        'elementFromPoint',
        originalElementFromPoint,
      )
    else Reflect.deleteProperty(Document.prototype, 'elementFromPoint')
    if (originalRect)
      Object.defineProperty(
        Range.prototype,
        'getBoundingClientRect',
        originalRect,
      )
    else Reflect.deleteProperty(Range.prototype, 'getBoundingClientRect')
    if (originalRects)
      Object.defineProperty(Range.prototype, 'getClientRects', originalRects)
    else Reflect.deleteProperty(Range.prototype, 'getClientRects')
  }
})

it('retains the slash menu through caret scrolling and converts only the active block', async () => {
  const rect = {
    left: 30,
    right: 30,
    top: 100,
    bottom: 120,
    width: 0,
    height: 20,
    x: 30,
    y: 100,
    toJSON: () => ({}),
  }
  const before = Object.getOwnPropertyDescriptor(
    Range.prototype,
    'getBoundingClientRect',
  )
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
    configurable: true,
    value: () => rect,
  })
  const clientRects = Object.getOwnPropertyDescriptor(
    Range.prototype,
    'getClientRects',
  )
  Object.defineProperty(Range.prototype, 'getClientRects', {
    configurable: true,
    value: () => [rect],
  })
  function Writing() {
    const [doc, setDoc] = useState(documentFromText(''))
    return <RichWriter value={doc} onChange={setDoc} />
  }
  try {
    render(<Writing />)
    const body = await screen.findByRole('textbox', { name: 'Journal body' })
    body.focus()
    await userEvent.keyboard('/')
    await screen.findByRole('listbox', { name: 'Block commands' })
    fireEvent.scroll(document)
    fireEvent.resize(window)
    expect(
      screen.getByRole('listbox', { name: 'Block commands' }),
    ).toBeInTheDocument()
    await userEvent.click(
      screen.getByRole('option', { name: 'Checklist Small things to do' }),
    )
    expect(body.innerHTML).toContain('data-type="taskList"')
    expect(body).not.toHaveTextContent('/todo')
  } finally {
    if (before)
      Object.defineProperty(Range.prototype, 'getBoundingClientRect', before)
    else Reflect.deleteProperty(Range.prototype, 'getBoundingClientRect')
    if (clientRects)
      Object.defineProperty(Range.prototype, 'getClientRects', clientRects)
    else Reflect.deleteProperty(Range.prototype, 'getClientRects')
  }
})
