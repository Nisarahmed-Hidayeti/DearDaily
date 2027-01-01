import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MoreHorizontal } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { Modal } from '../../components/Shared'
import { createUuid } from '../../lib/uuid'
import { useAuth } from '../auth/AuthProvider'
import { RequirePrivateAssurance } from '../auth/AuthGuards'
import { ProfileImage, usePublicImages } from '../profile-images/ProfileImage'
import {
  commentErrorMessage,
  commentsFeatureEnabled,
  commentsRolloutEnabled,
  loadCommentReplies,
  loadCommentRoots,
  loadCommentViewerState,
  loadCurrentCommentIdentity,
  loadOwnerCommentSettings,
} from './commentsApi'
import { AvatarSymbol } from './AvatarSymbol'
import StoryCommentSettings from './StoryCommentSettings'
import type {
  CommentCursor,
  CommentMode,
  OwnerCommentSettings,
  StoryComment,
} from './commentsApi'
import './comments.css'
import { loadActivityTarget, type ActivityTarget } from './notificationApi'

type Props = { storyId: string }
type ReplyPage = {
  rows: StoryComment[]
  cursor: CommentCursor
  more: boolean
  loading: boolean
}
type CommentRequest = {
  id: string
  storyId: string
  threadId: string
  parentId: string | null
  body: string
  mode: 'anonymous' | 'named'
  identityEpoch: string | null
}
type ConfirmedComment = { threadId: string; comment: StoryComment }
type CommentConfirmation = {
  kind: 'comment'
  comment: StoryComment
  action: 'delete' | 'hide'
}
const emptyReplyPage: ReplyPage = {
  rows: [],
  cursor: null,
  more: false,
  loading: false,
}

export default function CommentsPanel({ storyId }: Props) {
  const { session } = useAuth()
  const accountKey = session
    ? `${session.user.id}:${session.user.is_anonymous ? 'temporary' : 'permanent'}`
    : 'guest'
  return (
    <RequirePrivateAssurance>
      <CommentsPanelView key={`${storyId}:${accountKey}`} storyId={storyId} />
    </RequirePrivateAssurance>
  )
}

function CommentsPanelView({ storyId }: Props) {
  const { client, session } = useAuth()
  const [searchParams] = useSearchParams()
  const requestedComment = searchParams.get('comment')
  const permanent = Boolean(session && !session.user.is_anonymous)
  const [rollout, setRollout] = useState(false)
  const [available, setAvailable] = useState(false)
  const [mode, setMode] = useState<CommentMode>('off')
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest')
  const [threadId, setThreadId] = useState('')
  const [roots, setRoots] = useState<StoryComment[]>([])
  const [more, setMore] = useState(false)
  const [count, setCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState('')
  const [draft, setDraft] = useState('')
  const [postMode, setPostMode] = useState<'anonymous' | 'named'>('anonymous')
  const [identity, setIdentity] =
    useState<Awaited<ReturnType<typeof loadCurrentCommentIdentity>>>(null)
  const [postedComment, setPostedComment] = useState<ConfirmedComment | null>(
    null,
  )
  const [replyTo, setReplyTo] = useState<StoryComment | null>(null)
  const [replies, setReplies] = useState<Record<string, ReplyPage>>({})
  const [ownerSettings, setOwnerSettings] =
    useState<OwnerCommentSettings | null>(null)
  const [pending, setPending] = useState(false)
  const [composing, setComposing] = useState(false)
  const [reportTarget, setReportTarget] = useState<StoryComment | null>(null)
  const [reportReason, setReportReason] = useState('harassment')
  const [reportText, setReportText] = useState('')
  const [confirmation, setConfirmation] = useState<CommentConfirmation | null>(
    null,
  )
  const requestRef = useRef<CommentRequest | null>(null)
  const threadRef = useRef('')
  const cursorRef = useRef<CommentCursor>(null)
  const viewGeneration = useRef(0)
  const modeRef = useRef<CommentMode>('off')
  const permanentId = permanent ? session?.user.id : null
  const [activityTargetState, setActivityTargetState] = useState<{
    commentId: string
    target: ActivityTarget | null
    status: 'loading' | 'missing' | 'error' | 'ready'
  } | null>(null)
  const activityTarget =
    activityTargetState?.commentId === requestedComment
      ? activityTargetState.target
      : null
  const activityTargetStatus = !requestedComment
    ? 'ready'
    : !client || !permanent
      ? 'missing'
      : activityTargetState?.commentId === requestedComment
        ? activityTargetState.status
        : 'loading'

  useEffect(() => {
    if (!requestedComment || !client || !permanent) return
    let active = true
    let scrollTimer: number | null = null
    void loadActivityTarget(client, requestedComment)
      .then((target) => {
        if (!active) return
        if (!target || target.story_id !== storyId) {
          setActivityTargetState({
            commentId: requestedComment,
            target: null,
            status: 'missing',
          })
          return
        }
        setActivityTargetState({
          commentId: requestedComment,
          target,
          status: 'ready',
        })
        scrollTimer = window.setTimeout(() => {
          if (active)
            document
              .getElementById('comment-notification-target')
              ?.scrollIntoView?.({ block: 'center' })
        }, 0)
      })
      .catch(() => {
        if (active)
          setActivityTargetState({
            commentId: requestedComment,
            target: null,
            status: 'error',
          })
      })
    return () => {
      active = false
      if (scrollTimer !== null) window.clearTimeout(scrollTimer)
    }
  }, [client, permanent, requestedComment, storyId])

  const refresh = useCallback(
    async (append = false, immediatePost?: ConfirmedComment) => {
      if (!commentsFeatureEnabled || !client || !rollout) return
      const generation = viewGeneration.current
      if (!append) setLoading(true)
      try {
        const page = await loadCommentRoots(client, storyId, {
          threadId: threadRef.current || null,
          sort,
          cursor: append ? cursorRef.current : null,
          limit: 10,
        })
        if (generation !== viewGeneration.current) return
        if (!page.available) {
          setAvailable(false)
          setRoots([])
          threadRef.current = ''
          cursorRef.current = null
          setThreadId('')
          modeRef.current = 'off'
          setMode('off')
          setMore(false)
          setCount(0)
          setMessage('')
          return
        }
        setAvailable(true)
        threadRef.current = page.thread_id ?? ''
        cursorRef.current = page.next_cursor ?? null
        const nextRoots = page.roots ?? []
        const viewerState =
          permanentId && page.thread_id
            ? await loadCommentViewerState(
                client,
                storyId,
                page.thread_id,
                nextRoots.map((row) => row.id),
              )
            : new Map()
        if (generation !== viewGeneration.current) return
        const rootsWithState = nextRoots.map((row) => ({
          ...row,
          ...viewerState.get(row.id),
        }))
        setThreadId(page.thread_id ?? '')
        if ((page.mode ?? 'off') !== modeRef.current) {
          setPostMode('anonymous')
          setReplyTo(null)
        }
        modeRef.current = page.mode ?? 'off'
        setMode(page.mode ?? 'off')
        setCount(page.total_count ?? 0)
        const savedPost = immediatePost ?? postedComment
        const includePost =
          savedPost && savedPost.threadId === page.thread_id
            ? { ...savedPost.comment, mine: true }
            : null
        setRoots((current) => {
          const combined = append
            ? [...current, ...rootsWithState]
            : [...rootsWithState]
          if (
            includePost &&
            !combined.some((row) => row.id === includePost.id)
          ) {
            if (sort === 'newest') combined.unshift(includePost)
            else combined.push(includePost)
          }
          return [...new Map(combined.map((row) => [row.id, row])).values()]
        })
        setMore(page.has_more === true)
        setMessage('')
      } catch {
        if (generation === viewGeneration.current)
          setMessage('Comments could not be confirmed. Reconnect to retry.')
      } finally {
        if (generation === viewGeneration.current) setLoading(false)
      }
    },
    [client, storyId, rollout, sort, permanentId, postedComment],
  )

  useEffect(() => {
    if (!commentsFeatureEnabled) return
    let active = true
    if (!client) return
    void Promise.all([
      commentsRolloutEnabled(client),
      permanentId
        ? loadOwnerCommentSettings(client, storyId).catch(() => null)
        : Promise.resolve(null),
      permanentId
        ? loadCurrentCommentIdentity(client).catch(() => null)
        : Promise.resolve(null),
    ]).then(([enabled, settings, currentIdentity]) => {
      if (!active) return
      setRollout(enabled)
      setOwnerSettings(settings?.is_owner ? settings : null)
      setIdentity(currentIdentity)
      setLoading(false)
    })
    return () => {
      active = false
      viewGeneration.current += 1
    }
  }, [client, storyId, permanentId])

  useEffect(() => {
    if (rollout) queueMicrotask(() => void refresh(false))
  }, [rollout, sort, refresh])

  useEffect(() => {
    if (!rollout || !client) return
    const recheck = () => {
      viewGeneration.current += 1
      setPostMode('anonymous')
      if (permanentId)
        void loadCurrentCommentIdentity(client)
          .then(setIdentity)
          .catch(() => setIdentity(null))
      void refresh(false)
    }
    window.addEventListener('focus', recheck)
    window.addEventListener('online', recheck)
    return () => {
      window.removeEventListener('focus', recheck)
      window.removeEventListener('online', recheck)
    }
  }, [client, permanentId, refresh, rollout])

  const codePoints = useMemo(() => Array.from(draft).length, [draft])
  const writeAllowed = rollout && (mode === 'both' || mode === 'named')
  const namedAllowed = postMode !== 'named' || Boolean(identity)
  const identityChoiceAllowed =
    mode === 'named' ? postMode === 'named' && Boolean(identity) : namedAllowed

  function revealConfirmed(
    comment: StoryComment | undefined,
    targetThread: string,
    parentId: string | null,
  ) {
    if (
      !comment ||
      typeof comment.id !== 'string' ||
      typeof comment.body !== 'string'
    )
      return
    const ownComment = { ...comment, mine: true }
    if (parentId) {
      setCount((value) => value + 1)
      setRoots((rows) =>
        rows.map((row) =>
          row.id === parentId
            ? { ...row, reply_count: (row.reply_count ?? 0) + 1 }
            : row,
        ),
      )
      setReplies((rows) => {
        const previous = rows[parentId] ?? emptyReplyPage
        return {
          ...rows,
          [parentId]: {
            ...previous,
            rows: [
              ...new Map(
                [...previous.rows, ownComment].map((row) => [row.id, row]),
              ).values(),
            ],
          },
        }
      })
      return
    }
    const confirmed = { threadId: targetThread, comment: ownComment }
    setPostedComment(confirmed)
    setCount((value) => value + 1)
    setRoots((rows) => {
      const combined = [...rows]
      if (!combined.some((row) => row.id === ownComment.id)) {
        if (sort === 'newest') combined.unshift(ownComment)
        else combined.push(ownComment)
      }
      return combined
    })
  }

  async function sendComment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (
      !client ||
      !permanent ||
      !threadId ||
      pending ||
      composing ||
      !writeAllowed ||
      !identityChoiceAllowed
    )
      return
    const body = draft.replace(/\r\n?/g, '\n')
    if (!body.trim() || codePoints > 1000 || !namedAllowed) return
    const generation = viewGeneration.current
    if (postMode === 'named') {
      try {
        const latestIdentity = await loadCurrentCommentIdentity(client)
        if (generation !== viewGeneration.current) return
        if (
          !latestIdentity ||
          latestIdentity.identity_epoch !== identity?.identity_epoch
        ) {
          setIdentity(latestIdentity)
          setPostMode('anonymous')
          setMessage(
            'Your public profile changed. Review the identity choice before posting again.',
          )
          return
        }
      } catch {
        if (generation === viewGeneration.current)
          setMessage(
            'Your public profile could not be checked. Your writing is still here; reconnect and review before posting.',
          )
        return
      }
    }
    const parentId = replyTo?.parent_id
      ? replyTo.parent_id
      : (replyTo?.id ?? null)
    const request: CommentRequest = {
      id:
        requestRef.current?.body === body &&
        requestRef.current?.parentId === parentId &&
        requestRef.current?.mode === postMode &&
        requestRef.current?.identityEpoch ===
          (postMode === 'named' ? (identity?.identity_epoch ?? null) : null)
          ? requestRef.current.id
          : createUuid(),
      storyId,
      threadId,
      parentId,
      body,
      mode: postMode,
      identityEpoch:
        postMode === 'named' ? (identity?.identity_epoch ?? null) : null,
    }
    requestRef.current = request
    setPending(true)
    setMessage('')
    try {
      const result = await client.rpc('dd_post_comment', {
        p_story_id: request.storyId,
        p_thread_id: request.threadId,
        p_parent_id: request.parentId,
        p_body: request.body,
        p_mode: request.mode,
        p_request_id: request.id,
        p_identity_epoch: request.identityEpoch,
      })
      if (generation !== viewGeneration.current) return
      if (result.error) {
        const reconciled = await client.rpc('dd_reconcile_comment_request', {
          p_request_id: request.id,
        })
        if (generation !== viewGeneration.current) return
        if (reconciled.data?.confirmed === true) {
          if (reconciled.data.available) {
            setMessage('Your comment is posted.')
            setDraft('')
          } else {
            setMessage(
              'The submission was recorded, but this conversation is no longer available.',
            )
            setDraft('')
          }
          requestRef.current = null
          setReplyTo(null)
          setPostMode('anonymous')
          const confirmed = reconciled.data.comment as StoryComment | undefined
          if (reconciled.data.available && confirmed) {
            revealConfirmed(confirmed, threadId, parentId)
            if (parentId) await loadReplies(parentId, null, true)
            else
              await refresh(false, {
                threadId,
                comment: { ...confirmed, mine: true },
              })
          } else await refresh(false)
        } else {
          setMessage(commentErrorMessage(result.error))
        }
        return
      }
      if (!result.data?.confirmed) {
        setMessage(
          'The submission was not confirmed. Your writing is still here; retry safely.',
        )
        return
      }
      setDraft('')
      setReplyTo(null)
      setPostMode('anonymous')
      requestRef.current = null
      setMessage(
        result.data.available
          ? 'Your comment is posted.'
          : 'The submission was recorded, but this conversation is no longer available.',
      )
      const confirmed = result.data.comment as StoryComment | undefined
      if (result.data.available && confirmed) {
        revealConfirmed(confirmed, threadId, parentId)
        if (parentId) await loadReplies(parentId, null, true)
        else
          await refresh(false, {
            threadId,
            comment: { ...confirmed, mine: true },
          })
      } else if (parentId) {
        setRoots((rows) =>
          rows.map((row) =>
            row.id === parentId
              ? { ...row, reply_count: (row.reply_count ?? 0) + 1 }
              : row,
          ),
        )
        setCount((value) => value + 1)
        await loadReplies(parentId, null, true)
      } else await refresh(false)
    } catch {
      if (generation !== viewGeneration.current) return
      try {
        const reconciled = await client.rpc('dd_reconcile_comment_request', {
          p_request_id: request.id,
        })
        if (generation !== viewGeneration.current) return
        if (reconciled.data?.confirmed === true) {
          setDraft('')
          requestRef.current = null
          setReplyTo(null)
          setPostMode('anonymous')
          setMessage(
            reconciled.data.available
              ? 'Your comment is posted.'
              : 'The submission was recorded, but this conversation is no longer available.',
          )
          const confirmed = reconciled.data.comment as StoryComment | undefined
          if (reconciled.data.available && confirmed) {
            revealConfirmed(confirmed, threadId, parentId)
            if (parentId) await loadReplies(parentId, null, true)
            else
              await refresh(false, {
                threadId,
                comment: { ...confirmed, mine: true },
              })
          } else await refresh(false)
          return
        }
      } catch {
        // Retain both the text and idempotency key for a safe retry.
      }
      setMessage(
        'The result is not confirmed. Your writing is still here; retry to safely check the same submission.',
      )
    } finally {
      if (generation === viewGeneration.current) setPending(false)
    }
  }

  async function loadReplies(
    parentId: string,
    next: CommentCursor,
    append = false,
  ) {
    if (!client || !threadId) return
    const generation = viewGeneration.current
    setReplies((current) => ({
      ...current,
      [parentId]: { ...(current[parentId] ?? emptyReplyPage), loading: true },
    }))
    try {
      const page = await loadCommentReplies(
        client,
        storyId,
        threadId,
        parentId,
        next,
      )
      const replyRows = page.replies ?? []
      const viewerState = permanentId
        ? await loadCommentViewerState(
            client,
            storyId,
            threadId,
            replyRows.map((row) => row.id),
          )
        : new Map()
      if (generation !== viewGeneration.current) return
      const repliesWithState = replyRows.map((row) => ({
        ...row,
        ...viewerState.get(row.id),
      }))
      setReplies((current) => {
        const previous = current[parentId] ?? emptyReplyPage
        return {
          ...current,
          [parentId]: {
            rows: [
              ...new Map(
                (append
                  ? [...previous.rows, ...repliesWithState]
                  : repliesWithState
                ).map((row) => [row.id, row]),
              ).values(),
            ],
            cursor: page.next_cursor ?? null,
            more: page.has_more === true,
            loading: false,
          },
        }
      })
    } catch {
      if (generation !== viewGeneration.current) return
      setReplies((current) => ({
        ...current,
        [parentId]: {
          ...(current[parentId] ?? emptyReplyPage),
          loading: false,
        },
      }))
      setMessage('Replies could not be confirmed. Reconnect and retry.')
    }
  }

  async function submitReport(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!client || !reportTarget || !permanent || pending) return
    setPending(true)
    try {
      const { error } = await client.rpc('dd_submit_comment_report', {
        p_comment_id: reportTarget.id,
        p_reason: reportReason,
        p_explanation: reportText,
      })
      if (error) throw error
      setReportTarget(null)
      setReportText('')
      setMessage(
        'Report received privately. The writer will not see who sent it.',
      )
    } catch (error) {
      setMessage(commentErrorMessage(error as { code?: string }))
    } finally {
      setPending(false)
    }
  }

  async function commentAction(
    comment: StoryComment,
    action: string,
    confirmed = false,
  ) {
    if (!client || !permanent || pending) return
    if ((action === 'delete' || action === 'hide') && !confirmed) {
      setConfirmation({ kind: 'comment', comment, action })
      return
    }
    setPending(true)
    try {
      if (action === 'delete') {
        const { error } = await client.rpc('dd_delete_own_comment', {
          p_comment_id: comment.id,
        })
        if (error) throw error
      } else if (action === 'hide') {
        const { error } = await client.rpc('dd_hide_comment', {
          p_comment_id: comment.id,
        })
        if (error) throw error
      } else if (action === 'block') {
        const { error } = await client.rpc('dd_block_comment_author', {
          p_comment_id: comment.id,
        })
        if (error) throw error
      }
      setMessage(
        action === 'block'
          ? 'This account is blocked from interacting with you.'
          : 'Comment updated.',
      )
      await refresh(false)
    } catch (error) {
      setMessage(commentErrorMessage(error as { code?: string }))
    } finally {
      setPending(false)
    }
  }

  async function confirmAction() {
    const pendingConfirmation = confirmation
    if (!pendingConfirmation) return
    setConfirmation(null)
    if (pendingConfirmation.kind === 'comment')
      await commentAction(
        pendingConfirmation.comment,
        pendingConfirmation.action,
        true,
      )
  }

  if (!commentsFeatureEnabled) return null
  if (!rollout && !ownerSettings) return null
  if (rollout && !available && !ownerSettings && !loading && !message)
    return null

  return (
    <section
      className="comments-panel"
      {...(rollout && available
        ? { 'aria-labelledby': 'comments-title' }
        : { 'aria-label': 'Story comments settings' })}
    >
      <StoryCommentSettings
        storyId={storyId}
        knownOwner={ownerSettings !== null}
        onSaved={() => void refresh(false)}
      />
      {!rollout || !available ? null : (
        <>
          <div className="comments-heading">
            <h2 id="comments-title">Comments</h2>
            <span aria-label={`${count} comments`}>{count}</span>
            <label className="comments-sort">
              <span className="sr-only">Sort comments</span>
              <select
                value={sort}
                onChange={(event) => {
                  setRoots([])
                  setMore(false)
                  setSort(event.target.value as 'newest' | 'oldest')
                }}
              >
                <option value="newest">Newest</option>
                <option value="oldest">Oldest</option>
              </select>
            </label>
          </div>
          {requestedComment && activityTargetStatus === 'loading' && (
            <p role="status">Opening the selected comment…</p>
          )}
          {requestedComment && activityTargetStatus === 'error' && (
            <p role="status">
              That comment could not be confirmed. Refresh the story to retry.
            </p>
          )}
          {requestedComment && activityTargetStatus === 'missing' && (
            <p role="status">That comment is no longer available.</p>
          )}
          {activityTarget && activityTarget.story_id === storyId && (
            <article
              id="comment-notification-target"
              className="comment-notification-target"
              aria-label={`Comment on ${activityTarget.story_title}`}
            >
              <span className="comment-notification-target-story">
                From {activityTarget.story_title}
              </span>
              <p>“{activityTarget.body}”</p>
              <span className="comment-notification-target-meta">
                {activityTarget.author.kind === 'named'
                  ? activityTarget.author.display_name
                  : 'Anonymous'}
                {' · '}
                {new Intl.DateTimeFormat(undefined, {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                }).format(new Date(activityTarget.created_at))}
              </span>
            </article>
          )}
          {mode !== 'off' && mode !== 'paused' && permanent && writeAllowed && (
            <form
              className="comments-composer"
              onSubmit={(event) => void sendComment(event)}
            >
              {replyTo && (
                <div className="comments-replying">
                  Replying to{' '}
                  {replyTo.author?.kind === 'named'
                    ? replyTo.author.display_name
                    : 'Anonymous'}
                  <button
                    type="button"
                    onClick={() => {
                      setReplyTo(null)
                      setPostMode('anonymous')
                    }}
                  >
                    Cancel reply
                  </button>
                </div>
              )}
              <label className="sr-only" htmlFor={`comment-draft-${storyId}`}>
                Write a comment
              </label>
              <textarea
                id={`comment-draft-${storyId}`}
                rows={2}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onCompositionStart={() => setComposing(true)}
                onCompositionEnd={() => setComposing(false)}
                placeholder={
                  replyTo ? 'Write a reply…' : 'Leave a kind comment…'
                }
                aria-describedby={`comment-count-${storyId}`}
                disabled={pending}
              />
              <div className="comments-composer-footer">
                <fieldset>
                  <legend>Post as</legend>
                  <label>
                    <input
                      type="radio"
                      name={`comment-mode-${storyId}`}
                      value="anonymous"
                      checked={postMode === 'anonymous'}
                      disabled={mode === 'named' || pending}
                      onChange={() => setPostMode('anonymous')}
                    />
                    Anonymous
                  </label>
                  {identity && (
                    <label className="comments-named-choice">
                      <input
                        type="radio"
                        name={`comment-mode-${storyId}`}
                        value="named"
                        checked={postMode === 'named'}
                        disabled={pending}
                        onChange={() => setPostMode('named')}
                      />
                      <span
                        className="comments-identity-avatar"
                        aria-hidden="true"
                      >
                        <PublicIdentityAvatar identity={identity} />
                      </span>
                      <span>{identity.display_name}</span>
                    </label>
                  )}
                </fieldset>
                <span
                  id={`comment-count-${storyId}`}
                  aria-live="polite"
                  aria-atomic="true"
                  className={codePoints > 1000 ? 'is-over-limit' : ''}
                >
                  {codePoints}/1000
                </span>
                <button
                  className="button"
                  disabled={
                    pending ||
                    composing ||
                    !draft.trim() ||
                    codePoints > 1000 ||
                    !identityChoiceAllowed
                  }
                >
                  {pending ? 'Posting…' : 'Post'}
                </button>
              </div>
            </form>
          )}
          {!permanent && mode !== 'off' && mode !== 'paused' && (
            <p className="comments-sign-in">
              <Link
                to={`/auth/sign-in?next=${encodeURIComponent(`/explore/published/${storyId}`)}`}
              >
                Sign in
              </Link>{' '}
              with a permanent account to join the conversation.
            </p>
          )}
          {permanent && mode === 'named' && !identity && (
            <p className="comments-sign-in">
              This story accepts comments from a visible public profile.{' '}
              <Link to="/account/public-profile">Set up a public profile</Link>;
              it stays private until you choose to make it visible.
            </p>
          )}
          {permanent && mode === 'both' && !identity && (
            <p className="comments-sign-in">
              <Link to="/account/public-profile">Set up a public profile</Link>{' '}
              if you want to comment by name. Anonymous comments remain
              available.
            </p>
          )}
          {mode === 'paused' && (
            <p className="comments-note">This conversation is read only.</p>
          )}
          {message && (
            <p className="comments-message" role="status">
              {message}
            </p>
          )}
          {loading ? <p role="status">Loading comments…</p> : null}
          {!loading && !roots.length && (
            <p className="comments-empty">No comments yet.</p>
          )}
          <ol className="comments-list">
            {roots.map((comment) => (
              <li key={comment.id} className="comments-root">
                <CommentCard
                  comment={comment}
                  permanent={permanent}
                  mode={mode}
                  owner={ownerSettings !== null}
                  busy={pending}
                  onReply={() => {
                    setReplyTo(comment)
                    setPostMode('anonymous')
                  }}
                  onReport={() => {
                    setReportTarget(comment)
                    setReportReason('harassment')
                  }}
                  onAction={(action) => void commentAction(comment, action)}
                />
                {(comment.reply_count ?? 0) > 0 && (
                  <div
                    className="comments-replies"
                    id={`replies-${comment.id}`}
                  >
                    {!replies[comment.id]?.rows.length && (
                      <button
                        type="button"
                        className="comments-load-replies"
                        disabled={replies[comment.id]?.loading}
                        onClick={() => void loadReplies(comment.id, null)}
                      >
                        {replies[comment.id]?.loading
                          ? 'Loading replies…'
                          : `Read ${comment.reply_count} ${comment.reply_count === 1 ? 'reply' : 'replies'}`}
                      </button>
                    )}
                    {replies[comment.id]?.loading &&
                      replies[comment.id]?.rows.length > 0 && (
                        <p role="status">Loading replies…</p>
                      )}
                    {replies[comment.id]?.rows.map((reply) => (
                      <div className="comments-reply" key={reply.id}>
                        <CommentCard
                          comment={reply}
                          permanent={permanent}
                          mode={mode}
                          owner={ownerSettings !== null}
                          busy={pending}
                          onReply={() => {
                            setReplyTo(comment)
                            setPostMode('anonymous')
                          }}
                          onReport={() => setReportTarget(reply)}
                          onAction={(action) =>
                            void commentAction(reply, action)
                          }
                        />
                      </div>
                    ))}
                    {replies[comment.id]?.more && (
                      <button
                        type="button"
                        className="comments-load-replies"
                        disabled={replies[comment.id].loading}
                        onClick={() =>
                          void loadReplies(
                            comment.id,
                            replies[comment.id].cursor,
                            true,
                          )
                        }
                      >
                        {replies[comment.id].loading
                          ? 'Loading replies…'
                          : 'Load older replies'}
                      </button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ol>
          {more && (
            <button
              className="button secondary"
              disabled={loading}
              onClick={() => void refresh(true)}
            >
              Load more comments
            </button>
          )}
          {reportTarget && (
            <Modal
              title="Report this comment"
              onClose={() => {
                if (!pending) setReportTarget(null)
              }}
            >
              {permanent ? (
                <form onSubmit={(event) => void submitReport(event)}>
                  <p>
                    Your report is private. The writer will not see who
                    submitted it.
                  </p>
                  <label>
                    Reason
                    <select
                      value={reportReason}
                      onChange={(event) => setReportReason(event.target.value)}
                    >
                      <option value="harassment">Harassment or bullying</option>
                      <option value="hate">Hate or threats</option>
                      <option value="personal_information">
                        Personal information exposure
                      </option>
                      <option value="spam">Spam</option>
                      <option value="other">Other concern</option>
                    </select>
                  </label>
                  <label>
                    Additional context (optional)
                    <textarea
                      maxLength={500}
                      value={reportText}
                      onChange={(event) => setReportText(event.target.value)}
                    />
                  </label>
                  <button className="button" disabled={pending}>
                    Submit report
                  </button>
                </form>
              ) : (
                <p>
                  <Link
                    to={`/auth/sign-in?next=${encodeURIComponent(`/explore/published/${storyId}`)}`}
                  >
                    Sign in
                  </Link>{' '}
                  to report this comment.
                </p>
              )}
            </Modal>
          )}
          {confirmation && (
            <Modal
              title={
                confirmation.action === 'delete'
                  ? 'Delete your comment?'
                  : 'Hide this comment?'
              }
              onClose={() => {
                if (!pending) setConfirmation(null)
              }}
            >
              <p>
                {confirmation.action === 'delete'
                  ? 'The text and public attribution will be erased. Replies can remain with a neutral placeholder.'
                  : 'This comment will be hidden from the public conversation. Replies can remain with a neutral placeholder.'}
              </p>
              <div className="comments-confirm-actions">
                <button
                  className="button secondary"
                  type="button"
                  onClick={() => setConfirmation(null)}
                >
                  Cancel
                </button>
                <button
                  className="button"
                  type="button"
                  disabled={pending}
                  onClick={() => void confirmAction()}
                >
                  {confirmation.action === 'delete'
                    ? 'Delete comment'
                    : 'Hide comment'}
                </button>
              </div>
            </Modal>
          )}
        </>
      )}
      {rollout && !available && !ownerSettings && message && (
        <p className="comments-message" role="status">
          {message}
        </p>
      )}
    </section>
  )
}

function CommentCard({
  comment,
  permanent,
  mode,
  owner,
  busy,
  onReply,
  onReport,
  onAction,
}: {
  comment: StoryComment
  permanent: boolean
  mode: CommentMode
  owner: boolean
  busy: boolean
  onReply: () => void
  onReport: () => void
  onAction: (action: 'delete' | 'hide' | 'block') => void
}) {
  const removed = comment.removed_placeholder || !comment.body
  const namedAuthor = comment.author?.kind === 'named' ? comment.author : null
  const publicPhoto = usePublicImages(namedAuthor?.username)
  const authorLabel = namedAuthor?.display_name || 'Anonymous'
  const date = new Date(comment.created_at)
  const validDate = Number.isFinite(date.getTime())
  return (
    <article className="comment-card">
      <header>
        {namedAuthor && (
          <span className="comment-avatar" aria-hidden="true">
            <ProfileImage
              publicId={publicPhoto?.avatar}
              fallback={<AvatarSymbol name={namedAuthor.avatar} />}
              alt=""
            />
          </span>
        )}
        {namedAuthor ? (
          <Link
            className="comment-author"
            to={`/u/${encodeURIComponent(namedAuthor.username)}`}
          >
            {namedAuthor.display_name}
          </Link>
        ) : (
          <span className="comment-author">Anonymous</span>
        )}
        {comment.writer && namedAuthor && (
          <span className="comment-writer">Writer</span>
        )}
        {comment.mine && <span className="comment-own-label">You</span>}
        <time
          dateTime={validDate ? comment.created_at : undefined}
          title={validDate ? date.toLocaleString() : undefined}
          aria-label={validDate ? date.toLocaleString() : 'Time unavailable'}
        >
          {relativeCommentTime(date)}
        </time>
        {permanent && !removed && (
          <details className="comment-menu">
            <summary aria-label={`Options for comment by ${authorLabel}`}>
              <MoreHorizontal aria-hidden="true" />
            </summary>
            <div>
              {comment.mine && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onAction('delete')}
                >
                  Delete your comment
                </button>
              )}
              {owner && !comment.mine && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onAction('hide')}
                >
                  Hide this comment
                </button>
              )}
              {!comment.mine && !comment.reported && (
                <button type="button" disabled={busy} onClick={onReport}>
                  Report
                </button>
              )}
              {!comment.mine && !comment.blocked && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onAction('block')}
                >
                  Block this account
                </button>
              )}
            </div>
          </details>
        )}
      </header>
      <p className={removed ? 'comment-body is-removed' : 'comment-body'}>
        {removed ? 'Comment removed' : comment.body}
      </p>
      {permanent && !removed && (mode === 'both' || mode === 'named') && (
        <button
          type="button"
          className="comment-reply-button"
          onClick={onReply}
        >
          Reply
        </button>
      )}
    </article>
  )
}

function PublicIdentityAvatar({
  identity,
}: {
  identity: NonNullable<Awaited<ReturnType<typeof loadCurrentCommentIdentity>>>
}) {
  const images = usePublicImages(identity.username)
  return (
    <ProfileImage
      publicId={images?.avatar}
      fallback={<AvatarSymbol name={identity.avatar} />}
      alt=""
    />
  )
}

function relativeCommentTime(date: Date) {
  if (!Number.isFinite(date.getTime())) return 'Time unavailable'
  const elapsed = (date.getTime() - Date.now()) / 1000
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 31536000],
    ['month', 2592000],
    ['week', 604800],
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ]
  const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
  for (const [unit, seconds] of units) {
    if (Math.abs(elapsed) >= seconds)
      return relative.format(Math.round(elapsed / seconds), unit)
  }
  return relative.format(Math.round(elapsed), 'second')
}
