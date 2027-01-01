import { Check, Heart, RotateCcw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import type { SupabaseClient } from '@supabase/supabase-js'
import { useAuth } from '../auth/AuthProvider'
import { notifyFollowingChanged } from './followingEvents'
import './reader-actions.css'

type Action = { kind: 'follow' | 'like'; target: string }
// The writer receives a total instead of the reader's toggle. A null
// response means the action isn't available (e.g. one's own profile).
type Result = boolean | number | null

async function readOrSet(
  client: SupabaseClient,
  { kind, target }: Action,
  enabled: boolean | null,
  signal?: AbortSignal,
): Promise<Result> {
  const request =
    kind === 'follow'
      ? client.rpc('dd_writer_follow', { handle: target, enabled })
      : client.rpc('dd_story_like', { story: target, enabled })
  const { data, error } = await (signal ? request.abortSignal(signal) : request)
  if (error) throw error
  if (data === null) return null
  if (kind === 'follow' && typeof data === 'boolean') return data
  if (kind === 'like') {
    if (typeof data?.liked === 'boolean') return data.liked
    if (Number.isSafeInteger(data?.count) && data.count >= 0) return data.count
  }
  throw new Error('Unexpected reader action response')
}

export function FollowButton({ username }: { username: string }) {
  return <ReaderAction kind="follow" target={username} />
}

export function StoryLike({ storyId }: { storyId: string }) {
  return <ReaderAction kind="like" target={storyId} />
}

function Label({ kind, active }: Pick<Action, 'kind'> & { active: boolean }) {
  if (kind === 'follow')
    return active ? (
      <>
        <Check size={15} aria-hidden="true" />
        Following
      </>
    ) : (
      <>Follow</>
    )
  return (
    <>
      <Heart
        size={17}
        fill={active ? 'currentColor' : 'none'}
        aria-hidden="true"
      />
      {active ? 'Liked' : 'Like'}
    </>
  )
}

function ReaderAction({ kind, target }: Action) {
  const { client, session, loading } = useAuth()
  const { id } = useParams()
  if (!client || loading) return null
  const label = kind === 'follow' ? `Follow @${target}` : 'Like story'
  const className = `reader-action reader-${kind}`
  if (!session || session.user.is_anonymous) {
    const path =
      kind === 'follow' && !id
        ? '/u/' + target
        : '/explore/published/' + (id ?? target)
    return (
      <Link
        className={className}
        to={'/auth/sign-in?next=' + encodeURIComponent(path)}
        aria-label={label + ' (sign in)'}
        title="Sign in to continue"
      >
        <Label kind={kind} active={false} />
      </Link>
    )
  }
  return (
    <ReaderToggle
      key={`${session.user.id}:${kind}:${target}`}
      client={client}
      kind={kind}
      target={target}
      label={label}
      className={className}
    />
  )
}

function ReaderToggle({
  client,
  kind,
  target,
  label,
  className,
}: Action & { client: SupabaseClient; label: string; className: string }) {
  const [result, setResult] = useState<Result>()
  const [attempt, setAttempt] = useState(0)
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    void readOrSet(client, { kind, target }, null, signal).then(
      (value) => {
        if (!signal.aborted) setResult(value)
      },
      () => {
        if (!signal.aborted) setFailed(true)
      },
    )
    return () => controller.abort()
  }, [client, kind, target, attempt])

  async function toggle() {
    if (pending || typeof result !== 'boolean') return
    setPending(true)
    setFailed(false)
    setResult(!result)
    try {
      const next = await readOrSet(client, { kind, target }, !result)
      setResult(next)
      window.dispatchEvent(
        new CustomEvent('deardaily:reader-action', {
          detail: { kind, target, enabled: next },
        }),
      )
      if (kind === 'follow' && typeof next === 'boolean')
        notifyFollowingChanged()
    } catch {
      setResult(result)
      setFailed(true)
    } finally {
      setPending(false)
    }
  }

  if (result === null) return null
  if (typeof result === 'number')
    return (
      <span className="reader-total" title="Only you can see this total">
        <Heart size={16} aria-hidden="true" />
        {result.toLocaleString()} {result === 1 ? 'like' : 'likes'}
        <span className="sr-only">Only you can see this total</span>
      </span>
    )
  if (result === undefined) {
    if (!failed)
      return (
        <span
          className={className + ' reader-placeholder'}
          aria-hidden="true"
        />
      )
    return (
      <button
        type="button"
        className={className + ' reader-retry'}
        aria-label={'Retry loading ' + label}
        onClick={() => {
          setFailed(false)
          setAttempt((n) => n + 1)
        }}
      >
        <RotateCcw size={14} aria-hidden="true" /> Retry
      </button>
    )
  }
  return (
    <div className="reader-toggle">
      <button
        type="button"
        className={className}
        aria-label={
          kind === 'follow' && result
            ? `Unfollow @${target}`
            : kind === 'like' && result
              ? 'Unlike story'
              : label
        }
        aria-pressed={result}
        disabled={pending}
        aria-busy={pending}
        title={
          result ? (kind === 'follow' ? 'Unfollow' : 'Unlike story') : label
        }
        onClick={toggle}
      >
        <Label kind={kind} active={result} />
      </button>
      {failed && (
        <span className="reader-error" role="alert">
          Couldn’t save. Try again.
        </span>
      )}
    </div>
  )
}
