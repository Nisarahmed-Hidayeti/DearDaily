export const followingChangedEvent = 'deardaily:following-changed'

export function notifyFollowingChanged() {
  if (typeof window !== 'undefined')
    window.dispatchEvent(new Event(followingChangedEvent))
}
