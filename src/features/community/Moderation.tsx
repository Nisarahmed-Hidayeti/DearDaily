import { useCallback, useEffect, useRef, useState } from 'react'
import { PageHeading, Modal } from '../../components/Shared'
import { useAuth } from '../auth/AuthProvider'
import type { ReportItem } from './communityApi'
import { commentsFeatureEnabled } from './commentsApi'

type CommentReport = {
  report_id: string
  story_id: string
  comment_id: string
  reason: string
  explanation: string
  created_at: string
  comment_text: string | null
  parent_text: string | null
}
export default function Moderation() {
  const { client } = useAuth()
  const [items, setItems] = useState<ReportItem[]>([])
  const [message, setMessage] = useState('Checking moderator access…')
  const [retry, setRetry] = useState(0)
  const [selected, setSelected] = useState<ReportItem | null>(null)
  const [decision, setDecision] = useState('dismiss')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [commentReports, setCommentReports] = useState<CommentReport[]>([])
  const [commentMessage, setCommentMessage] = useState('Checking AAL2 comment-moderator access…')
  const [commentMore, setCommentMore] = useState(false)
  const [commentLoading, setCommentLoading] = useState(false)
  const [commentSelected, setCommentSelected] = useState<CommentReport | null>(null)
  const [commentDecision, setCommentDecision] = useState<'dismiss' | 'remove'>('dismiss')
  const [commentReason, setCommentReason] = useState('')
  const [commentBusy, setCommentBusy] = useState(false)
  const commentCursor = useRef<{ created_at: string; id: string } | null>(null)

  const loadCommentReports = useCallback(async (append = false) => {
    if (!client || !commentsFeatureEnabled || commentLoading) return
    setCommentLoading(true)
    try {
      const result = await client.rpc('dd_comment_moderation_queue', {
        p_before: append ? commentCursor.current?.created_at ?? null : null,
        p_before_id: append ? commentCursor.current?.id ?? null : null,
        p_limit: 20,
      })
      if (result.error || !result.data || typeof result.data !== 'object') throw Error()
      const page = result.data as {
        items?: CommentReport[]
        has_more?: boolean
        next_cursor?: { created_at: string; id: string } | null
      }
      const rows = Array.isArray(page.items) ? page.items : []
      commentCursor.current = page.next_cursor ?? null
      setCommentReports((current) => append ? [...current, ...rows] : rows)
      setCommentMore(page.has_more === true)
      setCommentMessage('')
    } catch {
      setCommentMessage('Comments require an authorized moderator and a verified authenticator session. Access was not granted.')
    } finally {
      setCommentLoading(false)
    }
  }, [client, commentLoading])

  useEffect(() => {
    if (commentsFeatureEnabled)
      queueMicrotask(() => void loadCommentReports(false))
  }, [client, retry, loadCommentReports])
  useEffect(() => {
    let active = true
    if (!client) return
    void Promise.resolve(client.rpc('moderation_queue'))
      .then(({ data, error }) => {
        if (active) {
          setItems(error ? [] : (data ?? []))
          setMessage(
            error
              ? 'Access denied or moderation unavailable. Backend authorization is required.'
              : '',
          )
        }
      })
      .catch(() => {
        if (active) {
          setItems([])
          setMessage('Moderation unavailable. Reconnect and reload.')
        }
      })
    return () => {
      active = false
    }
  }, [client, retry])
  async function submit(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!client || !selected || busy) return
    setBusy(true)
    try {
      const { error } = await client.rpc('moderate_report', {
        report: selected.id,
        decision,
        note,
      })
      setMessage(
        error
          ? 'Decision not confirmed. Refresh before retrying.'
          : 'Decision recorded in the private audit log.',
      )
      setSelected(null)
      setNote('')
      setRetry((n) => n + 1)
    } catch {
      setMessage('Decision not confirmed. Refresh before retrying.')
    } finally {
      setBusy(false)
    }
  }
  async function decideComment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!client || !commentSelected || commentBusy || !commentReason.trim()) return
    setCommentBusy(true)
    try {
      const { error } = await client.rpc('dd_moderate_comment', {
        p_report_id: commentSelected.report_id,
        p_decision: commentDecision,
        p_reason: commentReason.trim(),
      })
      if (error) throw Error()
      setCommentMessage('Decision recorded in the private comment-moderation audit.')
      setCommentSelected(null)
      setCommentReason('')
      commentCursor.current = null
      await loadCommentReports(false)
    } catch {
      setCommentMessage('Decision was not confirmed. A verified moderator session is required; refresh before retrying.')
    } finally {
      setCommentBusy(false)
    }
  }
  return (
    <div className="page">
      <PageHeading eyebrow="Community / Restricted" title="Community care." />
      <p role="status">{message}</p>
      {items.map((r) => (
        <section className="panel" key={r.id}>
          <p className="eyebrow">
            {r.reason} · {new Date(r.created_at).toLocaleDateString()}
          </p>
          <h2>{r.title ?? 'Story no longer public'}</h2>
          <p className="profile-bio">{r.explanation}</p>
          <details>
            <summary>Review public text</summary>
            <p className="profile-bio">{r.body ?? 'Unavailable'}</p>
          </details>
          <button
            className="button secondary"
            onClick={() => {
              setSelected(r)
              setDecision('dismiss')
            }}
          >
            Review decision
          </button>
        </section>
      ))}
      {!message && !items.length && (
        <p className="panel">No unresolved reports.</p>
      )}
      {commentsFeatureEnabled && (
        <section className="comment-moderation" aria-labelledby="comment-moderation-title">
          <h2 id="comment-moderation-title">Comment reports</h2>
          <p role="status">{commentMessage}</p>
          <button className="button secondary" disabled={commentLoading} onClick={() => { commentCursor.current = null; void loadCommentReports(false) }}>
            Refresh comment reports
          </button>
          {commentReports.map((report) => (
            <article className="panel" key={report.report_id}>
              <p className="eyebrow">{report.reason} · {new Date(report.created_at).toLocaleDateString()}</p>
              <p>{report.explanation || 'No additional context.'}</p>
              <details>
                <summary>Review comment text</summary>
                <p className="profile-bio">{report.comment_text ?? 'Comment is no longer available.'}</p>
                {report.parent_text && <p className="profile-bio">Parent comment: {report.parent_text}</p>}
              </details>
              <button className="button secondary" onClick={() => { setCommentSelected(report); setCommentDecision('dismiss') }}>
                Review decision
              </button>
            </article>
          ))}
          {commentMore && <button className="button secondary" disabled={commentLoading} onClick={() => void loadCommentReports(true)}>Load older reports</button>}
          {!commentMessage && !commentReports.length && <p className="panel">No unresolved comment reports.</p>}
        </section>
      )}
      {selected && (
        <Modal
          title="Record moderation decision"
          onClose={() => {
            if (!busy) setSelected(null)
          }}
        >
          <form onSubmit={(e) => void submit(e)}>
            <label>
              Decision
              <select
                value={decision}
                onChange={(e) => setDecision(e.target.value)}
              >
                <option value="dismiss">Dismiss report</option>
                <option value="remove">
                  Remove public story and block republication of this entry
                </option>
              </select>
            </label>
            <p>
              The private source entry remains saved. Decisions are audited.
              This tool cannot grant moderator privileges.
            </p>
            <label>
              Decision note
              <textarea
                required
                maxLength={500}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
            <button className="button" disabled={busy || !note.trim()}>
              Confirm decision
            </button>
          </form>
        </Modal>
      )}
      {commentSelected && (
        <Modal title="Record comment moderation decision" onClose={() => { if (!commentBusy) setCommentSelected(null) }}>
          <form onSubmit={(event) => void decideComment(event)}>
            <p>Review the reported text and record a reason. Decisions require an authorized moderator with a verified AAL2 session and are audited.</p>
            <label>Decision<select value={commentDecision} onChange={(event) => setCommentDecision(event.target.value as 'dismiss' | 'remove')}><option value="dismiss">Dismiss report</option><option value="remove">Remove comment text and attribution</option></select></label>
            <label>Decision reason<textarea required maxLength={500} value={commentReason} onChange={(event) => setCommentReason(event.target.value)} /></label>
            <button className="button" disabled={commentBusy || !commentReason.trim()}>{commentBusy ? 'Saving…' : 'Confirm decision'}</button>
          </form>
        </Modal>
      )}
    </div>
  )
}
