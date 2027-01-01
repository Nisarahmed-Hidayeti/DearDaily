import type { SupabaseClient } from '@supabase/supabase-js'
import type { CommentAuthor } from './commentsApi'

export type ActivityNotice = {
  id: string
  kind: 'comment' | 'follow' | 'like'
  story_id: string | null
  story_title: string | null
  comment_id: string | null
  parent_id: string | null
  body: string | null
  author: ActivityAuthor
  created_at: string
  notification_created_at: string
  read_at: string | null
}
export type ActivityAuthor =
  | CommentAuthor
  | {
      kind: 'anonymous'
      label: 'A reader'
    }
export type ActivityCursor = { created_at: string; id: string } | null
export type ActivityPage = {
  items: ActivityNotice[]
  has_more: boolean
  next_cursor: ActivityCursor
}
export type ActivityTarget = {
  story_id: string
  comment_id: string
  parent_id: string | null
  body: string
  author: ActivityAuthor
  created_at: string
  story_title: string
}

export async function loadActivityPage(
  client: SupabaseClient,
  cursor: ActivityCursor = null,
): Promise<ActivityPage> {
  const args = {
    p_before_created_at: cursor?.created_at ?? null,
    p_before_id: cursor?.id ?? null,
    p_limit: 20,
  }
  const [comments, social] = await Promise.all([
    client.rpc('dd_my_comment_notification_page', args),
    client.rpc('dd_my_social_notification_page', args),
  ])
  if (
    comments.error ||
    social.error ||
    !comments.data ||
    !social.data ||
    typeof comments.data !== 'object' ||
    typeof social.data !== 'object'
  )
    throw new Error('Activity unavailable')
  const commentPage = comments.data as Partial<ActivityPage>
  const socialPage = social.data as Partial<ActivityPage>
  if (
    !Array.isArray(commentPage.items) ||
    typeof commentPage.has_more !== 'boolean' ||
    !Array.isArray(socialPage.items) ||
    typeof socialPage.has_more !== 'boolean'
  )
    throw new Error('Activity unavailable')
  const items = [
    ...(commentPage.items as ActivityNotice[]).map((item) => ({
      ...item,
      kind: 'comment' as const,
    })),
    ...(socialPage.items as ActivityNotice[]),
  ].sort((left, right) => {
    const byDate = right.notification_created_at.localeCompare(
      left.notification_created_at,
    )
    return byDate || right.id.localeCompare(left.id)
  })
  const visible = items.slice(0, 20)
  const last = visible.at(-1)
  const hasMore =
    items.length > visible.length || commentPage.has_more || socialPage.has_more
  return {
    items: visible,
    has_more: hasMore,
    next_cursor:
      hasMore && last
        ? { created_at: last.notification_created_at, id: last.id }
        : null,
  }
}

export async function unreadActivityCount(client: SupabaseClient) {
  const { data, error } = await client.rpc('dd_activity_unread_count')
  if (error || typeof data !== 'number' || !Number.isInteger(data) || data < 0)
    throw new Error('Activity unavailable')
  return data
}

export async function markActivityRead(
  client: SupabaseClient,
  id: string,
  kind: ActivityNotice['kind'],
) {
  const { error } = await client.rpc(
    kind === 'comment'
      ? 'dd_mark_comment_notification_read'
      : 'dd_mark_social_notification_read',
    { p_notification_id: id },
  )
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

export type FollowingWriter = {
  username: string
  display_name: string
  avatar: string
}

export type FollowingCursor = {
  display_name: string
  username: string
} | null

export async function loadFollowingPage(
  client: SupabaseClient,
  cursor: FollowingCursor = null,
) {
  const { data, error } = await client.rpc('dd_my_following_page', {
    p_after_display_name: cursor?.display_name ?? null,
    p_after_username: cursor?.username ?? null,
    p_limit: 20,
  })
  if (error || !data || typeof data !== 'object')
    throw new Error('Following list unavailable')
  const page = data as {
    items?: unknown
    has_more?: unknown
    next_cursor?: unknown
  }
  if (!Array.isArray(page.items) || typeof page.has_more !== 'boolean')
    throw new Error('Following list unavailable')
  const items = page.items.filter(
    (item): item is FollowingWriter =>
      Boolean(item) &&
      typeof item === 'object' &&
      typeof (item as FollowingWriter).username === 'string' &&
      typeof (item as FollowingWriter).display_name === 'string' &&
      typeof (item as FollowingWriter).avatar === 'string',
  )
  const next = page.next_cursor as Partial<FollowingWriter> | null
  return {
    items,
    has_more: page.has_more,
    next_cursor:
      next &&
      typeof next.display_name === 'string' &&
      typeof next.username === 'string'
        ? { display_name: next.display_name, username: next.username }
        : null,
  }
}
