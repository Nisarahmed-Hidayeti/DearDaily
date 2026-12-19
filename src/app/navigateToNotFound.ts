/** Request Netlify's configured 404 sentinel so missing SPA records get HTTP 404. */
export function navigateToNotFound(target: Pick<Location, 'replace'> = window.location) {
  target.replace('/app-shell.html')
}
