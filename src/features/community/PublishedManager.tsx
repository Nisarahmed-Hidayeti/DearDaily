import { PinControl } from '../pins/PinControl'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { PageHeading, Modal } from '../../components/Shared'
import { unpublishStory } from '../journal/journalApi'
import StoryCommentSettings from './StoryCommentSettings'
import { commentsFeatureEnabled } from './commentsApi'
import {
  storyFields,
  listOwnStoryIds,
  myProfile,
  restoreStoryByline,
} from './communityApi'
import type { CommunityStory } from './communityApi'
export default function PublishedManager() {
  const { client, session } = useAuth()
  const [rows, setRows] = useState<CommunityStory[]>([])
  const [message, setMessage] = useState('Loading your stories…')
  const [retry, setRetry] = useState(0)
  const [selected, setSelected] = useState<CommunityStory | null>(null)
  const [restoreSelected, setRestoreSelected] = useState<CommunityStory | null>(
    null,
  )
  const [busy, setBusy] = useState(false)
  const [canRestoreByline, setCanRestoreByline] = useState(false)
  useEffect(() => {
    let active = true
    if (!client || !session) return
    void (async () => {
      const ids = await listOwnStoryIds(client, session.user.id)
      const stories: CommunityStory[] = []
      for (let i = 0; i < ids.length; i += 50) {
        const { data, error } = await client
          .from('public_stories')
          .select<string, CommunityStory>(`${storyFields},pinned_at`)
          .in('id', ids.slice(i, i + 50))
        if (error) throw error
        stories.push(...(data as CommunityStory[]))
      }
      if (active) {
        setRows(
          stories.sort(
            (a, b) =>
              (b.pinned_at ?? '').localeCompare(a.pinned_at ?? '') ||
              b.published_at.localeCompare(a.published_at),
          ),
        )
        setMessage('')
      }
    })().catch(() => {
      if (active)
        setMessage('Could not confirm your published stories. Reload to retry.')
    })
    return () => {
      active = false
    }
  }, [client, session, retry])
  useEffect(() => {
    let active = true
    if (!client || !session) return
    void myProfile(client)
      .then((profile) => {
        if (active) setCanRestoreByline(profile?.visible === true)
      })
      .catch(() => {
        if (active) setCanRestoreByline(false)
      })
    return () => {
      active = false
    }
  }, [client, session, retry])
  return (
    <div className="page">
      <PageHeading
        eyebrow="Your words / Out in the world"
        title="My published stories."
      />
      <p className="muted">
        Public snapshots stay separate from private edits. Review updates in the
        editor before publishing again.
      </p>
      <p role="status">{message}</p>
      {!message && !rows.length && (
        <p className="panel">
          No public stories yet. Your private entries remain yours.
        </p>
      )}
      {rows.map((r) => (
        <section className="panel published-row pin-card" key={r.id}>
          <div>
            <h2>{r.title}</h2>
            <p className="muted">
              {new Date(r.published_at).toLocaleDateString()} ·{' '}
              {r.public_username ? `@${r.public_username}` : 'Anonymous writer'}
            </p>
          </div>
          {commentsFeatureEnabled && <StoryCommentSettings storyId={r.id} knownOwner />}
          {r.public_username && (
            <PinControl
              id={r.id}
              label={r.title}
              pinned={!!r.pinned_at}
              scope="profile"
              onChange={() => {
                setRetry((n) => n + 1)
                window.dispatchEvent(new Event('deardaily:public-stories'))
              }}
            />
          )}
          <div className="row">
            <Link className="text-link" to={`/explore/published/${r.id}`}>
              View
            </Link>
            {!r.public_username && canRestoreByline && (
              <button
                className="text-link"
                onClick={() => setRestoreSelected(r)}
              >
                Restore byline
              </button>
            )}
            <Link className="text-link" to={`/app/write/${r.id}`}>
              Review update / delete
            </Link>
            <button className="button secondary" onClick={() => setSelected(r)}>
              Unpublish
            </button>
          </div>
        </section>
      ))}
      {restoreSelected && (
        <Modal
          title="Restore this story’s byline?"
          onClose={() => {
            if (!busy) setRestoreSelected(null)
          }}
        >
          <p>
            Your public profile name will appear on this story. Its text is
            already public. You can hide your profile again in settings.
          </p>
          <button
            className="button"
            disabled={busy}
            onClick={async () => {
              if (!client) return
              setBusy(true)
              try {
                const username = await restoreStoryByline(
                  client,
                  restoreSelected.id,
                )
                setRows((current) =>
                  current.map((story) =>
                    story.id === restoreSelected.id
                      ? { ...story, public_username: username }
                      : story,
                  ),
                )
                setRestoreSelected(null)
                window.dispatchEvent(new Event('deardaily:public-stories'))
              } catch {
                setMessage('Byline not confirmed. Reload to check your story.')
              } finally {
                setBusy(false)
              }
            }}
          >
            Confirm byline
          </button>
        </Modal>
      )}
      {selected && (
        <Modal
          title="Unpublish this story?"
          onClose={() => {
            if (!busy) setSelected(null)
          }}
        >
          <p>
            Your private source stays saved. Copies already downloaded cannot be
            recalled.
          </p>
          <button
            className="button"
            disabled={busy}
            onClick={async () => {
              if (!client) return
              setBusy(true)
              try {
                await unpublishStory(client, selected.id)
                setSelected(null)
                setRetry((n) => n + 1)
              } catch {
                setMessage('Unpublish not confirmed. Reload to check.')
              } finally {
                setBusy(false)
              }
            }}
          >
            Confirm unpublish
          </button>
        </Modal>
      )}
    </div>
  )
}
