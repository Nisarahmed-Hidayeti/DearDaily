import type { SupabaseClient } from '@supabase/supabase-js'
import { communityEnabled } from './communityApi'

// This is a presentation gate only. The database rollout switch and every
// write permission are independently checked by Supabase.
export const commentsFeatureEnabled =
  communityEnabled && import.meta.env.VITE_ENABLE_COMMENTS === 'true'

export type CommentMode = 'both' | 'named' | 'paused' | 'off'
export type CommentAuthor =
  | { kind: 'anonymous'; label: 'Anonymous' }
  | {
      kind: 'named'
      display_name: string
      username: string
      avatar: string
    }

export type StoryComment = {
  id: string
  parent_id: string | null
  body: string
  created_at: string
  author?: CommentAuthor
  writer?: boolean
  reply_count?: number
  has_more_replies?: boolean
  removed_placeholder?: boolean
  mine?: boolean
  reported?: boolean
  blocked?: boolean
}

export type CommentCursor = { created_at: string; id: string } | null
export type CommentPage = {
  available: boolean
  thread_id?: string
  generation?: string
  mode?: CommentMode
  total_count?: number
  roots?: StoryComment[]
  replies?: StoryComment[]
  reply_count?: number
  has_more?: boolean
  next_cursor?: CommentCursor
}

export async function commentsRolloutEnabled(client: SupabaseClient) {
  try {
    const { data, error } = await client.rpc('dd_comments_rollout_enabled')
    if (error || typeof data !== 'boolean') return false
    return data
  } catch {
    return false
  }
}

export async function loadCommentRoots(
  client: SupabaseClient,
  storyId: string,
  options: {
    threadId?: string | null
    sort?: 'newest' | 'oldest'
    cursor?: CommentCursor
    limit?: number
  } = {},
): Promise<CommentPage> {
  const { data, error } = await client.rpc('dd_get_comment_roots', {
    p_story_id: storyId,
    p_thread_id: options.threadId ?? null,
    p_sort: options.sort ?? 'newest',
    p_cursor_created_at: options.cursor?.created_at ?? null,
    p_cursor_id: options.cursor?.id ?? null,
    p_limit: options.limit ?? 10,
  })
  if (error || !data || typeof data !== 'object')
    throw new Error('Comments unavailable')
  return data as CommentPage
}

export async function loadCommentReplies(
  client: SupabaseClient,
  storyId: string,
  threadId: string,
  parentId: string,
  cursor: CommentCursor = null,
): Promise<CommentPage> {
  const { data, error } = await client.rpc('dd_get_comment_replies', {
    p_story_id: storyId,
    p_thread_id: threadId,
    p_parent_id: parentId,
    p_after_created_at: cursor?.created_at ?? null,
    p_after_id: cursor?.id ?? null,
    p_limit: 3,
  })
  if (error || !data || typeof data !== 'object')
    throw new Error('Replies unavailable')
  return data as CommentPage
}

export async function loadCurrentCommentIdentity(client: SupabaseClient) {
  const { data, error } = await client.rpc('dd_current_public_identity')
  if (error || !data || typeof data !== 'object') return null
  const identity = data as {
    display_name?: unknown
    username?: unknown
    avatar?: unknown
    identity_epoch?: unknown
  }
  if (
    typeof identity.display_name !== 'string' ||
    typeof identity.username !== 'string' ||
    typeof identity.avatar !== 'string' ||
    typeof identity.identity_epoch !== 'string'
  )
    return null
  return {
    display_name: identity.display_name,
    username: identity.username,
    avatar: identity.avatar,
    identity_epoch: identity.identity_epoch,
  }
}

export async function loadCommentViewerState(
  client: SupabaseClient,
  storyId: string,
  threadId: string,
  commentIds: string[],
) {
  if (!commentIds.length)
    return new Map<string, { mine: boolean; reported: boolean; blocked: boolean }>()
  const { data, error } = await client.rpc('dd_comment_viewer_state', {
    p_story_id: storyId,
    p_thread_id: threadId,
    p_comment_ids: commentIds,
  })
  if (error || !data || typeof data !== 'object') return new Map()
  const items = (data as { items?: unknown }).items
  if (!Array.isArray(items)) return new Map()
  return new Map(
    items
      .filter(
        (item): item is {
          id: string
          mine: boolean
          reported: boolean
          blocked: boolean
        } =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as { id?: unknown }).id === 'string',
      )
      .map((item) => [
        item.id,
        {
          mine: item.mine === true,
          reported: item.reported === true,
          blocked: item.blocked === true,
        },
      ]),
  )
}

export type OwnerCommentSettings = {
  is_owner: boolean
  discussion_id?: string
  mode?: CommentMode
  notifications_enabled?: boolean
  restorable_discussions?: { id: string; created_at: string }[]
}

export async function loadOwnerCommentSettings(
  client: SupabaseClient,
  storyId: string,
): Promise<OwnerCommentSettings> {
  const { data, error } = await client.rpc('dd_owner_comment_settings', {
    p_story_id: storyId,
  })
  if (error || !data || typeof data !== 'object')
    throw new Error('Comment settings unavailable')
  return data as OwnerCommentSettings
}

export async function saveStoryCommentSettings(
  client: SupabaseClient,
  storyId: string,
  mode: CommentMode,
  notifications: boolean,
  confirmReopen = false,
) {
  const { data, error } = await client.rpc('dd_set_story_comment_settings', {
    p_story_id: storyId,
    p_mode: mode,
    p_notifications: notifications,
    p_confirm_reopen: confirmReopen,
  })
  if (error || !data || typeof data !== 'object')
    throw new Error('Story comment settings were not confirmed')
  return data as OwnerCommentSettings
}

export async function restoreCommentDiscussion(
  client: SupabaseClient,
  storyId: string,
  discussionId: string,
  mode: CommentMode,
  notifications: boolean,
  confirmReopen: boolean,
) {
  const { data, error } = await client.rpc('dd_restore_previous_comment_discussion', {
    p_story_id: storyId,
    p_previous_discussion_id: discussionId,
    p_mode: mode,
    p_notifications: notifications,
    p_confirm_reopen: confirmReopen,
  })
  if (error || !data || typeof data !== 'object')
    throw new Error('Conversation restoration was not confirmed')
  return data as OwnerCommentSettings
}

export function commentErrorMessage(error: { code?: string } | null) {
  if (error?.code === '54000') return 'Please wait before trying again.'
  if (error?.code === '23505')
    return 'That action was already recorded. Refresh the conversation.'
  if (error?.code === '42501')
    return 'This action is unavailable for this account or conversation.'
  if (error?.code === '22023')
    return 'The conversation changed. Your draft is still here; review it and try again.'
  return 'The action was not confirmed. Your writing is still here; reconnect and retry.'
}
