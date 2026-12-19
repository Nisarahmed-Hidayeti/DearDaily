import { JournalImage } from './ImageBlock'
import { JournalVoice } from './VoiceBlock'
import StarterKit from '@tiptap/starter-kit'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import Placeholder from '@tiptap/extension-placeholder'
import Color from '@tiptap/extension-color'
import FontFamily from '@tiptap/extension-font-family'
import Highlight from '@tiptap/extension-highlight'
import { TextStyle } from '@tiptap/extension-text-style'
import { safeWritingLink } from './document'
/** Shared by the writing surface and real ProseMirror integration checks. */
export function writingExtensions() {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      trailingNode: {
        notAfter: ['bulletList', 'orderedList', 'taskList'],
      },
      link: {
        openOnClick: false,
        autolink: false,
        isAllowedUri: (url) => safeWritingLink(url),
      },
    }),
    JournalImage,
    JournalVoice,
    TaskList,
    TaskItem.configure({ nested: true }),
    TextStyle,
    Color,
    FontFamily,
    Highlight.configure({ multicolor: true }),
    Placeholder.configure({
      placeholder: 'Write something...',
    }),
  ]
}
