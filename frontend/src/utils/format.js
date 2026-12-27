const dateFormatter = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: 'long',
  day: 'numeric',
})

const timeFormatter = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

// The API stores leave windows as Shanghai wall time, and audit times as
// ISO instants with explicit offsets. Keep both stable outside the campus zone.
export function campusDate(value) {
  if (typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?$/.test(value)) {
    return new Date(value + '+08:00')
  }
  return new Date(value)
}

export function campusMinute(timestamp = Date.now()) {
  return new Date(timestamp + 8 * 3600000).toISOString().slice(0, 16)
}

export function formatDate(value) {
  return dateFormatter.format(campusDate(value))
}

export function formatTime(value) {
  return timeFormatter.format(campusDate(value))
}

export function formatRange(start, end) {
  if (formatDate(start) === formatDate(end)) {
    return `${formatDate(start)} ${formatTime(start)}–${formatTime(end)}`
  }
  return `${formatDate(start)} ${formatTime(start)}–${formatDate(end)} ${formatTime(end)}`
}
