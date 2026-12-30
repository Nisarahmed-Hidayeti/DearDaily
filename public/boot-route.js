/* global document, location */
document.documentElement.dataset.bootRoute = location.pathname.startsWith('/explore')
  ? 'explore'
  : 'home'
