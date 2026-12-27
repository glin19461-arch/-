import { campusDate } from '../utils/format'
import { demoState } from './demo'
import { machines } from '../mecha/models'
import { scenes } from '../character/catalog'

const avatarKey = 'leave-note.preview-avatar'
const myAvatar = () => JSON.parse(sessionStorage.getItem(avatarKey)) || { model:'V4-003', wings:100, parts:{} }
const fleet = Object.keys(machines)
function previewLook(i) {
  const model = fleet[i % fleet.length]
  return { model, wings:model==='V4-002' ? 20 : 100, parts:{} }
}
const storageKey = 'leave-note.visual-preview.v1'
const student = { id: 1, role: 'student', account: 'student_demo', display_name: '示例学生' }
const admin = { id: 2, role: 'admin', account: 'admin', display_name: '示例管理员' }

// Fictional classmates include students who have never submitted a request.
const classmates = ['周予安', '许知遥', '沈亦航', '夏星言', '陆言川', '苏清禾', '季初', '宋以宁', '林澈'].map((display_name, i) => ({
  display_name, account: String(202600701061 + i), college: '设计学院', class_name: '数字媒体 01 班',
}))

function previewRoster(records) {
  const members = new Map(classmates.map(person => [person.account, person]))
  for (const { student: person } of records) members.set(person.account, person)
  const now = Date.now()
  const items = [...members.values()].map((person, i) => {
    const rows = records.filter(row => row.student.account === person.account)
    return {
      ...person, id: i + 1, avatar: person.account === student.account ? myAvatar() : previewLook(i),
      active_id: rows.find(r => r.status === 'approved' && campusDate(r.start_at).getTime() <= now && now < campusDate(r.end_at).getTime())?.id ?? null,
      pending_ids: rows.filter(r => r.status === 'pending').map(r => r.id),
      pending_id: rows.find(r => r.status === 'pending')?.id ?? null,
      latest_id: rows[0]?.id ?? null,
    }
  })
  // Lead the visual preview with the winged unit and a real pending example.
  const lead = items.find(item => item.account === '202600701042')
  if (lead) {
    lead.avatar = previewLook(2)
    items.splice(items.indexOf(lead),1)
    items.splice(1,0,lead)
  }
  return { items }
}

const examples = { 1034:'cold', 1033:'fever', 1032:'stomach', 1037:'travel', 1036:'overslept' }

function initialRecords() {
  const at = hours => new Date(Date.now() + hours * 3600000).toISOString()
  const active = [0, 3, 7].map((index, i) => ({
    id: 1034 - i, student: classmates[index], status: 'approved',
    start_at: at(-2), end_at: at(4 + i), submit_at: at(-20), created_at: at(-20),
    reviewed_at: at(-18), reviewer: admin, reviewer_name: admin.display_name,
    review_comment: '同意，请按时返校。',
  }))
  return demoState.requests.map(row => ({
    id: row.id,
    student: { display_name: row.student, account: row.studentId, college: '示例学院', class_name: '示例班级' },
    reason: row.reason,
    status: row.status,
    start_at: row.startAt,
    end_at: row.endAt,
    submit_at: row.createdAt,
    created_at: row.createdAt,
    reviewer: row.reviewer ? admin : null,
    reviewer_name: row.reviewer,
    reviewed_at: row.reviewedAt,
    review_comment: row.reviewComment,
  })).concat(active).map(row => {
    const scene = examples[row.id]
    return scene ? { ...row, scene, reason: scenes[scene].reason } : row
  })
}

function list(records, params) {
  const counts = { all: records.length, pending: 0, approved: 0, rejected: 0 }
  for (const row of records) counts[row.status]++
  const status = params.get('status')
  const keyword = (params.get('keyword') || '').toLowerCase()
  const page = Number(params.get('page') || 1)
  const size = Number(params.get('page_size') || 5)
  const matches = records.filter(row => (!status || row.status === status) &&
    [row.id, row.reason, row.student.account, row.student.display_name]
      .some(field => String(field).toLowerCase().includes(keyword)))
  return {
    counts,
    items: matches.slice((page - 1) * size, page * size),
    pagination: { page, page_size: size, total: matches.length, total_pages: Math.ceil(matches.length / size) },
  }
}

export function previewRequest(role, path, { method = 'GET', body } = {}) {
  if (role === 'student' && method === 'POST' && path === '/api/auth/avatar') {
    sessionStorage.setItem(avatarKey, JSON.stringify(body.avatar))
    return { user: { ...student, avatar: myAvatar() } }
  }
  if (path === '/api/auth/me') return { user: role === 'admin' ? admin : { ...student, avatar: myAvatar() } }
  const url = new URL(path, location.origin)
  const records = JSON.parse(sessionStorage.getItem(storageKey)) || []
  // Fill missing demo rows once without overwriting decisions or submitted applications.
  if (Object.keys(examples).some(id => !records.some(row => row.id === Number(id) && row.scene))) {
    for (const sample of initialRecords()) {
      const existing = records.find(row => row.id === sample.id)
      if (!existing) records.push(sample)
      else if (!existing.scene && sample.scene) {
        if (sample.id <= 1034) Object.assign(existing, sample)
        else Object.assign(existing, { scene: sample.scene, reason: sample.reason })
      }
    }
    sessionStorage.setItem(storageKey, JSON.stringify(records))
  }
  // Keep the example illnesses active and the sample queue actionable.
  // Never move a submitted leave window or a reviewed queue item.
  const nowMs = Date.now()
  let renewed = false
  for (const row of records) {
    const illness = [1032, 1033, 1034].includes(row.id)
    const queued = row.status === 'pending' && [1036, 1037, 1039].includes(row.id)
    if (!(illness || queued) || campusDate(row.end_at).getTime() > nowMs) continue
    const shift = nowMs - campusDate(row.start_at).getTime() + (illness ? -2 : 6) * 3600000
    for (const key of ['start_at','end_at','submit_at','created_at','reviewed_at']) {
      if (row[key]) row[key] = new Date(campusDate(row[key]).getTime() + shift).toISOString()
    }
    renewed = true
  }
  if (renewed) sessionStorage.setItem(storageKey, JSON.stringify(records))
  if (role === 'admin' && url.pathname === '/api/admin/students') return previewRoster(records)
  const route = url.pathname.match(/^\/api\/(student|admin)\/requests(?:\/(\d+)(\/decision)?)?$/)
  if (!route || route[1] !== role) throw new Error('此操作不适用于当前预览身份。')

  const visible = role === 'admin' ? records : records.filter(row => row.student.account === student.account)
  const [, , id, decision] = route
  if (!id && method === 'GET') return list(visible, url.searchParams)

  const now = new Date().toISOString()
  let request = visible.find(row => row.id === Number(id))
  if (!id && method === 'POST' && role === 'student') {
    request = {
      ...body, id: records[0].id + 1, student: { ...student, college: '示例学院', class_name: '示例班级' },
      status: 'pending', created_at: now, submit_at: now,
    }
    records.unshift(request)
  } else if (!request) {
    throw new Error('预览记录不存在。')
  } else if (method === 'GET') {
    return { request }
  } else if (role === 'admin' && decision && method === 'POST' && request.status === 'pending') {
    Object.assign(request, {
      status: body.decision, review_comment: body.comment, reviewed_at: now,
      reviewer: admin, reviewer_name: admin.display_name,
    })
  } else {
    throw new Error('当前预览记录无法执行此操作。')
  }
  sessionStorage.setItem(storageKey, JSON.stringify(records))
  return { request }
}
