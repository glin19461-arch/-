// Only the dedicated static build enables a public, entirely local simulation.
// Production and desktop keep their existing authentication and loopback rules.
export const hostedPreview = import.meta.env.MODE === 'online-preview'
export const showcase = hostedPreview || import.meta.env.MODE === 'showcase'
export const canPreview = hostedPreview ||
  ((import.meta.env.DEV || showcase) && ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname))

const audience = new URLSearchParams(location.search).get('role')
export const previewRole = hostedPreview
  ? (audience === 'student' || audience === 'admin' ? audience : null)
  : canPreview && location.pathname.match(/^\/preview\/(student|admin)\//)?.[1]

// Change the query as well as the fragment so switching roles starts a new
// app instance but retains the demonstration records in this tab.
export function previewLink(path) {
  if (!hostedPreview) return path === '/login' ? path : '/preview' + path
  const role = path.match(/^\/(student|admin)\//)?.[1]
  return import.meta.env.BASE_URL + (role ? '?role=' + role + '#' + path : '#/login')
}
