import type { Editor } from '@tiptap/core'
import { NodeSelection, Selection } from '@tiptap/pm/state'
import { closeHistory } from '@tiptap/pm/history'
export const blockCommands = [
  {
    id: 'text',
    label: 'Text',
    hint: 'A simple paragraph',
    keywords: 'paragraph normal',
  },
  {
    id: 'h1',
    label: 'Heading 1',
    hint: 'A chapter begins',
    keywords: 'heading title',
  },
  {
    id: 'h2',
    label: 'Heading 2',
    hint: 'A little structure',
    keywords: 'heading subtitle',
  },
  {
    id: 'h3',
    label: 'Heading 3',
    hint: 'A smaller thought',
    keywords: 'heading',
  },
  {
    id: 'bullet',
    label: 'Bullet list',
    hint: 'Collect a few things',
    keywords: 'unordered bullet',
  },
  {
    id: 'numbered',
    label: 'Numbered list',
    hint: 'One thing after another',
    keywords: 'ordered number',
  },
  {
    id: 'todo',
    label: 'Checklist',
    hint: 'Small things to do',
    keywords: 'todo task checkbox',
  },
  {
    id: 'quote',
    label: 'Quote',
    hint: 'Words worth keeping',
    keywords: 'blockquote',
  },
  {
    id: 'image',
    label: 'Photo',
    hint: 'Upload a private image',
    keywords: 'image photo picture',
  },
  {
    id: 'voice',
    label: 'Voice note',
    hint: 'Record or upload private audio',
    keywords: 'voice audio recording microphone sound',
  },
  {
    id: 'divider',
    label: 'Divider',
    hint: 'A quiet pause',
    keywords: 'rule line',
  },
  {
    id: 'code',
    label: 'Code block',
    hint: 'Plain, precise, monospace',
    keywords: 'code',
  },
] as const
export type BlockCommand = (typeof blockCommands)[number]['id']
export function applyBlock(
  editor: Editor,
  id: BlockCommand,
  range?: { from: number; to: number },
) {
  if (id === 'voice' || id === 'image') return false
  const chain = editor.chain().focus()
  if (range && range.to > range.from) chain.deleteRange(range)
  if (id === 'text') chain.clearNodes().setParagraph()
  else if (id === 'h1' || id === 'h2' || id === 'h3')
    chain.setHeading({ level: Number(id[1]) as 1 | 2 | 3 })
  else if (id === 'bullet') chain.toggleBulletList()
  else if (id === 'numbered') chain.toggleOrderedList()
  else if (id === 'todo') chain.toggleTaskList()
  else if (id === 'quote') chain.toggleBlockquote()
  else if (id === 'divider') chain.setHorizontalRule()
  else if (id === 'code') chain.toggleCodeBlock()
  return chain.run()
}
export function currentBlock(editor: Editor) {
  const { $from } = editor.state.selection
  const index = Math.min($from.index(0), editor.state.doc.childCount - 1)
  let from = 0
  for (let i = 0; i < index; i++) from += editor.state.doc.child(i).nodeSize
  return { index, from, node: editor.state.doc.child(index) }
}
export function editBlock(
  editor: Editor,
  action: 'up' | 'down' | 'duplicate' | 'delete' | 'add',
) {
  const { index, from, node } = currentBlock(editor),
    size = node.nodeSize
  const { state } = editor
  let tr = state.tr,
    target = from
  if (action === 'up') {
    if (!index) return false
    target = from - state.doc.child(index - 1).nodeSize
    tr = tr.delete(from, from + size).insert(target, node)
  } else if (action === 'down') {
    if (index === state.doc.childCount - 1) return false
    target = from + state.doc.child(index + 1).nodeSize
    tr = tr.delete(from, from + size).insert(target, node)
  } else if (action === 'duplicate') {
    if (node.type.name === 'journalVoice') return false
    target = from + size
    tr = tr.insert(target, node)
  } else if (action === 'add') {
    target = from + size
    tr = tr.insert(target, state.schema.nodes.paragraph.create())
  } else if (state.doc.childCount === 1)
    tr = tr.replaceWith(
      from,
      from + size,
      state.schema.nodes.paragraph.create(),
    )
  else tr = tr.delete(from, from + size)
  tr = tr.setSelection(
    action !== 'delete' && action !== 'add' && node.isAtom
      ? NodeSelection.create(tr.doc, target)
      : Selection.near(
          tr.doc.resolve(Math.min(target + 1, tr.doc.content.size)),
        ),
  )
  editor.view.dispatch(closeHistory(tr).scrollIntoView())
  editor.view.focus()
  return true
}
export function menuPosition(
  rect: { left: number; bottom: number; top: number },
  height = 360,
  preferredWidth = 276,
) {
  const viewport = window.visualViewport
  const left = viewport?.offsetLeft ?? 0
  const top = viewport?.offsetTop ?? 0
  const viewportWidth = viewport?.width ?? window.innerWidth
  const viewportHeight = viewport?.height ?? window.innerHeight
  const width = Math.min(preferredWidth, viewportWidth - 24)
  const bottom = top + viewportHeight
  const maxHeight = Math.max(0, Math.min(height, viewportHeight - 24))
  return {
    left: Math.max(
      left + 12,
      Math.min(rect.left, left + viewportWidth - width - 12),
    ),
    top:
      rect.bottom + maxHeight + 20 <= bottom && rect.bottom >= top
        ? rect.bottom + 8
        : Math.max(
            top + 12,
            Math.min(rect.top - maxHeight - 8, bottom - maxHeight - 12),
          ),
    width,
    maxHeight,
  }
}
