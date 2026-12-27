import { describe, expect, it } from 'vitest'
import {
  decideLeaveRequest,
  submitLeaveRequest,
  validateLeaveForm,
} from './leave.js'

const validForm = {
  startAt: '2026-11-10T09:00',
  endAt: '2026-11-10T11:00',
  reason: '因校外就医需要临时请假，预计按时返校。',
}

describe('validateLeaveForm', () => {
  it('accepts a complete leave request', () => {
    expect(validateLeaveForm(validForm, new Date('2026-11-05T08:00'))).toEqual({})
  })

  it('requires every field', () => {
    expect(validateLeaveForm({ startAt: '', endAt: '', reason: ' ' })).toEqual({
      startAt: '请选择开始时间',
      endAt: '请选择结束时间',
      reason: '请填写请假事由',
    })
  })

  it('rejects a start time in the past', () => {
    const errors = validateLeaveForm(validForm, new Date('2026-11-11T08:00'))
    expect(errors.startAt).toBe('开始时间不能早于当前时间')
  })

  it('requires the end time to follow the start time', () => {
    const errors = validateLeaveForm({ ...validForm, endAt: validForm.startAt })
    expect(errors.endAt).toBe('结束时间必须晚于开始时间')
  })

  it('enforces the reason length after trimming', () => {
    expect(validateLeaveForm({ ...validForm, reason: ' 太短 ' }).reason).toBe('事由需填写 5–500 个字符')
    expect(validateLeaveForm({ ...validForm, reason: '假'.repeat(501) }).reason).toBe('事由需填写 5–500 个字符')
  })
})

describe('leave request demo behavior', () => {
  it('adds a submitted request as pending for the current student', () => {
    const result = submitLeaveRequest([], validForm, '示例学生')
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({
      id: 1041,
      student: '示例学生',
      studentId: 'student_demo',
      status: 'pending',
      reviewComment: '',
    })
  })

  it('records an approval with reviewer and timestamp', () => {
    const [request] = submitLeaveRequest([], validForm, '示例学生')
    const result = decideLeaveRequest([request], request.id, {
      decision: 'approved',
      comment: '同意，请注意返校时间。',
      reviewer: '示例管理员',
      reviewedAt: '2026-11-05T10:30:00+08:00',
    })
    expect(result[0]).toMatchObject({
      status: 'approved',
      reviewer: '示例管理员',
      reviewComment: '同意，请注意返校时间。',
      reviewedAt: '2026-11-05T10:30:00+08:00',
    })
  })

  it('requires a comment when rejecting', () => {
    const [request] = submitLeaveRequest([], validForm, '示例学生')
    expect(() => decideLeaveRequest([request], request.id, {
      decision: 'rejected',
      comment: ' ',
      reviewer: '示例管理员',
      reviewedAt: '2026-11-05T10:30:00+08:00',
    })).toThrow('驳回申请时必须填写审批意见')
  })

  it('does not overwrite a request that was already reviewed', () => {
    const [request] = submitLeaveRequest([], validForm, '示例学生')
    const reviewed = decideLeaveRequest([request], request.id, {
      decision: 'approved',
      comment: '同意。',
      reviewer: '示例管理员',
      reviewedAt: '2026-11-05T10:30:00+08:00',
    })
    expect(() => decideLeaveRequest(reviewed, request.id, {
      decision: 'rejected',
      comment: '改变决定。',
      reviewer: '示例管理员',
      reviewedAt: '2026-11-05T11:30:00+08:00',
    })).toThrow('该申请已处理，请刷新后查看最新结果')
  })
})
