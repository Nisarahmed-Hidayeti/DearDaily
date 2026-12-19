# DearDaily Web v1.1.0 — Comments

DearDaily Web adds writer-controlled comments on public stories. A writer can
leave each story closed, accept named or anonymous comments, accept named
comments only, or pause a conversation. New stories start closed. Writers can
choose in-app notifications and explicitly restore an eligible conversation
after unpublishing and republishing.

Signed-in permanent accounts can leave replies, delete their own comments,
report comments privately, and block an account. Commenters can choose a
visible public profile name or generic anonymous attribution. Anonymous
attribution hides the account from readers and the story writer, but DearDaily
can still link it to the account for abuse handling. Writers cannot identify
anonymous commenters through their comment controls or notifications.

This release includes paginated comments, accessible controls, moderation with
account-level MFA, generic in-app notifications, and an account export and
deletion path. The export warns that it connects an account to its anonymous
comments. Deleted content is erased; neutral placeholders may remain where
needed to preserve replies from other people.

Comments become available only after the production database migration, server
rollout switch, and production build flag have each been verified. Every story
remains closed until its writer opts in.
