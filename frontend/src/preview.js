// The optional offline exhibit is compiled separately and served only on loopback.
export const showcase = import.meta.env.MODE === 'showcase'
export const canPreview = (import.meta.env.DEV || showcase) && ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)
export const previewRole = canPreview && location.pathname.match(/^\/preview\/(student|admin)\//)?.[1]
