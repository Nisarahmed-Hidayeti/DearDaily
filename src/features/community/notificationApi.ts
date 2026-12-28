import type { SupabaseClient } from '@supabase/supabase-js'
import type { CommentAuthor } from './commentsApi'

export type ActivityNotice = {
  id: string
  story_id: string
  story_title: string
  comment_id: string
  parent_id: string | null
  body: string
  author: CommentAuthor
  created_at: string
  notification_created_at: string
  read_at: string | null
}
export type ActivityCursor = { created_at: string; id: string } | null
export type ActivityPage = {
  items: ActivityNotice[]
  has_more: boolean
  next_cursor: ActivityCursor
}
export type ActivityTarget = Pick<
  ActivityNotice,
  'story_id' | 'comment_id' | 'parent_id' | 'body' | 'author' | 'created_at'
> & { story_title: string }

export async function loadActivityPage(
  client: SupabaseClient,
  cursor: ActivityCursor = null,
): Promise<ActivityPage> {
  const { data, error } = await client.rpc('dd_my_comment_notification_page', {
    p_before_created_at: cursor?.created_at ?? null,
    p_before_id: cursor?.id ?? null,
    p_limit: 20,
  })
  if (error || !data || typeof data !== 'object')
    throw new Error('Activity unavailable')
  const result = data as Partial<ActivityPage>
  if (!Array.isArray(result.items) || typeof result.has_more !== 'boolean')
    throw new Error('Activity unavailable')
  return {
    items: result.items as ActivityNotice[],
    has_more: result.has_more,
    next_cursor: result.next_cursor ?? null,
  }
}

export async function unreadActivityCount(client: SupabaseClient) {
  const { data, error } = await client.rpc(
    'dd_comment_notifications_unread_count',
  )
  if (error || typeof data !== 'number' || !Number.isInteger(data) || data < 0)
    throw new Error('Activity unavailable')
  return data
}

export async function markActivityRead(client: SupabaseClient, id: string) {
  const { error } = await client.rpc('dd_mark_comment_notification_read', {
    p_notification_id: id,
  })
  if (error) throw new Error('Activity unavailable')
}

export async function loadActivityTarget(
  client: SupabaseClient,
  commentId: string,
): Promise<ActivityTarget | null> {
  const { data, error } = await client.rpc(
    'dd_my_comment_notification_target',
    {
      p_comment_id: commentId,
    },
  )
  if (error) throw new Error('Comment unavailable')
  if (data === null) return null
  if (!data || typeof data !== 'object') throw new Error('Comment unavailable')
  const target = data as ActivityTarget
  if (
    typeof target.story_id !== 'string' ||
    target.comment_id !== commentId ||
    typeof target.body !== 'string' ||
    typeof target.created_at !== 'string'
  )
    throw new Error('Comment unavailable')
  return target
}
