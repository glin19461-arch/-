import { campusDate } from '../utils/format'

export function validateLeaveForm(form, now = new Date()) {
  const errors = {}
  const reason = form.reason.trim()

  if (!form.startAt) {
    errors.startAt = '请选择开始时间'
  } else if (campusDate(form.startAt) < now) {
    errors.startAt = '开始时间不能早于当前时间'
  }

  if (!form.endAt) {
    errors.endAt = '请选择结束时间'
  } else if (form.startAt && campusDate(form.endAt) <= campusDate(form.startAt)) {
    errors.endAt = '结束时间必须晚于开始时间'
  }

  if (!reason) {
    errors.reason = '请填写请假事由'
  } else if (reason.length < 5 || reason.length > 500) {
    errors.reason = '事由需填写 5–500 个字符'
  }

  return errors
}

export function submitLeaveRequest(requests, form, student) {
  const nextId = requests.length ? Math.max(...requests.map((request) => request.id)) + 1 : 1041
  const request = {
    id: nextId,
    student,
    studentId: 'student_demo',
    startAt: campusDate(form.startAt).toISOString(),
    endAt: campusDate(form.endAt).toISOString(),
    reason: form.reason.trim(),
    status: 'pending',
    createdAt: new Date().toISOString(),
    reviewer: '',
    reviewComment: '',
    reviewedAt: '',
  }

  return [request, ...requests]
}

export function decideLeaveRequest(requests, id, { decision, comment, reviewer, reviewedAt }) {
  const request = requests.find((item) => item.id === id)

  if (!request) {
    throw new Error('未找到该申请')
  }
  if (request.status !== 'pending') {
    throw new Error('该申请已处理，请刷新后查看最新结果')
  }
  if (!['approved', 'rejected'].includes(decision)) {
    throw new Error('无效的审批决定')
  }
  if (decision === 'rejected' && !comment.trim()) {
    throw new Error('驳回申请时必须填写审批意见')
  }

  return requests.map((item) => item.id === id ? {
    ...item,
    status: decision,
    reviewer,
    reviewComment: comment.trim(),
    reviewedAt,
  } : item)
}
