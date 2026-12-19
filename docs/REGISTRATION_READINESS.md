# Registration and Google sign-in — release gate

Registration forms, password confirmation (12–128 characters), neutral responses, recovery callbacks, PKCE OAuth, exact redirect origins and Turnstile integration are implemented. These code paths are not proof of hosted email delivery or Google login.

## Current evidence — December 18, 2026

The production Netlify context sets `VITE_ALLOW_SIGNUP=true`; this only exposes the frontend flow when the Supabase client and public Turnstile site key are configured. The static pages had stale “registration closed” copy, which is being replaced with a link to the live account screen. The current overnight check did not have authorized access to the provider dashboards and did not submit a live signup or send email.

The December 11 release record reports that the production Supabase signup switch was enabled, email confirmation was required, Google and email providers were enabled, Turnstile was enabled, custom SMTP was configured, and the signup/sign-in limit was 30 requests per 5 minutes per IP. Treat that as dated recorded evidence, not a fresh settings read or a successful signup/mail-delivery result. See [FINAL_WEB_1_0_REPORT.md](FINAL_WEB_1_0_REPORT.md).

## Historical development setup checklist — October 2026

1. Create/select a Google Auth Platform application, External / Testing, with only approved testers. Create a Web application client. Add `http://localhost:5173` as a JavaScript origin and the callback displayed by **deardaily-dev → Authentication → Google** as its redirect URI. This is Supabase's callback, not the localhost application callback.
2. Enter its client ID and secret directly in Supabase's Google provider settings. Keep email confirmation on and public signup off. Do not disable nonce or email verification checks. Existing password accounts must remain usable; test identity linking rather than assuming matching email addresses imply the intended account.
3. Verify approved application redirects. Enable Google on localhost only for a real tester consent/callback/cancellation/logout test. Confirm identity and cross-user isolation. No live-site deployment is authorized.
4. Configure an approved SMTP sender and Turnstile server secret in Supabase only; the public Turnstile site key goes in frontend configuration. Review hosted password strength, rate limits and abuse controls before activation. Never add ordinary users to the Supabase organization to work around email delivery restrictions.
5. Test real verification and recovery delivery, expired/reused links, password reset, duplicate-account neutral responses, Google and password account interactions, session expiration and new-account ownership isolation using synthetic data.
6. Review moderation, privacy/terms, deletion workflow, quotas and recovery/backup readiness. Request separate approval to open hosted signup and the frontend flag, and separate approval for deployment.

## Current verification gaps

The source and production UI configuration expose registration, but this overnight review did not re-read hosted provider settings or submit a live account. It therefore does not establish provider acceptance, confirmation-mail arrival, callback completion, fresh login, Google onboarding, or recovery delivery. The December 11 report records previous owner/provider evidence; recheck only if the owner needs current delivery proof. No hosted authentication settings were changed by this work.

## Official setup references

- https://supabase.com/docs/guides/auth/social-sign-in/auth-google
- https://supabase.com/docs/guides/auth/auth-smtp
- https://supabase.com/docs/guides/auth/auth-captcha
- https://supabase.com/docs/guides/auth/redirect-urls

## Development Google checkpoint — 2026-10-30

Google Auth Platform project `deardaily-development` was created without billing activation. The owner created the web client and entered/saved its credentials directly in deardaily-dev. Dashboard verification showed Google enabled, email enabled, email confirmation on, public signup off, anonymous login off and manual identity linking off.

Google sign-in was enabled on localhost only via the ignored local environment file. The actual browser OAuth flow reached Google, the owner completed identity verification/consent, and DearDaily restored the existing confirmed account. Account access remained authenticated after a browser reload. This verifies one real Google login and reload persistence, not public-registration readiness. No journal content was modified or used as a fixture.

The final logout browser action timed out, so Google-session logout is not recorded as passed. Remaining checks include authenticated identity continuity against the previous account ID, Google-session A/B isolation, logout, cancellation/error callbacks and hosted basic-profile-only consent review. Real email verification/recovery delivery, CAPTCHA and launch protections remain required. No website deployment or public signup activation occurred. No OAuth secrets are stored in the repository.
