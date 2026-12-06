import {
  Type, Heading1, Heading2, Heading3, List, ListOrdered, ListChecks,
  Quote, Minus, Image, Mic, Code,
} from 'lucide-react'
import type { BlockCommand } from './editorCommands'

const icons = {
  text: Type,
  h1: Heading1,
  h2: Heading2,
  h3: Heading3,
  bullet: List,
  numbered: ListOrdered,
  todo: ListChecks,
  quote: Quote,
  divider: Minus,
  image: Image,
  voice: Mic,
  code: Code,
} satisfies Record<BlockCommand, typeof Type>

export function BlockIcon({ id }: { id: BlockCommand }) {
  const Icon = icons[id]
  return <Icon size={16} aria-hidden="true" />
}
