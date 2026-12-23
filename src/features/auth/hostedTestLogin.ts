export function hostedTestSignInCredentials(
  email: string,
  password: string,
  captchaToken: string,
) {
  return {
    email,
    password,
    ...(captchaToken ? { options: { captchaToken } } : {}),
  }
}

export function hostedTestSignInFailure(code: string | undefined): string {
  switch (code) {
    case 'captcha_failed':
      return 'The provider rejected CAPTCHA verification. Complete a fresh challenge; no password was logged.'
    case 'email_not_confirmed':
      return 'This test account email is not confirmed. Use a confirmed test account whose inbox you can access.'
    case 'invalid_credentials':
      return 'Sign-in failed. Check the password, email confirmation, and that this is the intended distinct test account.'
    case 'over_request_rate_limit':
    case 'over_email_send_rate_limit':
      return 'Too many attempts. Wait before retrying.'
    case 'user_banned':
      return 'This test account is blocked by the provider. Use another authorized test account.'
    default:
      return 'Sign-in failed. Use a confirmed, distinct test account and complete its CAPTCHA challenge.'
  }
}

export function hostedFixturePreflightFailure(
  label: 'A' | 'B',
  table: 'profiles' | 'user_settings',
  result: 'query-error' | 'existing-row',
): string {
  return result === 'query-error'
    ? `User ${label}: could not safely check ${table}; no test rows were written.`
    : `User ${label}: existing ${table} data was found; no test rows were written.`
}
