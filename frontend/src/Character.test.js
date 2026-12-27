import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createAppRouter } from './router'
import { resetSession } from './stores/session'
import StudentOrbit from './views/StudentOrbit.vue'
import AdminWorkspace from './views/AdminWorkspace.vue'
import CharacterStage from './components/CharacterStage.vue'
import { campusDate } from './utils/format'
import StudentApply from './views/StudentApply.vue'
import { scenes } from './character/catalog'
import { previewRequest } from './data/previewApi'

vi.mock('./orbit/cables', () => ({ mountCables: () => null }))
let wrapper
beforeEach(() => {
  sessionStorage.clear()
  vi.stubGlobal('fetch', vi.fn(async path => new Response(JSON.stringify({
    ok: true, data: previewRequest('admin', path),
  }))))
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
})
afterEach(() => {
  wrapper?.unmount()
  delete HTMLDialogElement.prototype.showModal
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
async function render(component, role) {
  resetSession({role})
  const router = createAppRouter()
  await router.push('/' + role + '/requests' + (role === 'student' ? '/new' : ''))
  wrapper = mount(component, { global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  return router
}

it('flips either side with contextmenu and enters an active student from the back', async () => {
  const router = await render(StudentOrbit, 'admin')
  await wrapper.get('.orbit-search input').setValue('周予安')
  const card = wrapper.get('.focused')
  expect(card.findAll('.id-glass')).toHaveLength(2)
  for (const back of [true, false, true]) {
    await card.trigger('contextmenu', {button:2})
    expect(card.classes().includes('reverse')).toBe(back)
    expect(document.querySelector('.profile')).toBeNull()
  }
  await card.trigger('click', {button:0})
  await flushPromises()
  expect(document.querySelector('.profile .pose-cold')).toBeTruthy()
  document.querySelector('.review-link').click()
  await flushPromises()
  expect(router.currentRoute.value.query.request).toBe('1034')
})

it('starts in motion even with a previous reduced setting and toggles with Space outside of forms',async()=>{
  vi.stubGlobal('matchMedia',vi.fn(()=>({matches:true})))
  localStorage.setItem('leave-note.orbit-motion','reduced')
  try {
    await render(StudentOrbit,'admin')
    const stage=wrapper.get('.orbit-stage')
    expect(stage.classes()).toContain('motion-on')
    expect(stage.find('.tour-control').exists()).toBe(false)
    await stage.trigger('keydown',{key:' ',code:'Space'})
    expect(stage.classes()).not.toContain('motion-on')
    await stage.get('input').trigger('keydown',{key:' ',code:'Space'})
    expect(stage.classes()).not.toContain('motion-on')
    await stage.trigger('keydown',{key:' ',code:'Space'})
    expect(stage.classes()).toContain('motion-on')
  } finally {
    localStorage.removeItem('leave-note.orbit-motion')
  }
})

it('marks the category for each foreground card and removes the angle controls in the workshop',async()=>{
  await render(StudentOrbit,'admin')
  const categories=wrapper.findAll('.roster-filters button')
  expect(categories.map(b=>b.attributes('data-group'))).toEqual(['pending','away','here'])
  expect(wrapper.get('.roster-filters').text()).not.toContain('全部学员')
  expect(categories.map(b=>b.get('span').text())).toEqual(['03','03','06'])
  for(const [query,key] of [['林雨桐','pending'],['夏星言','away'],['许知遥','here']]) {
    await wrapper.get('.orbit-search input').setValue(query)
    expect(wrapper.get('.roster-filters [aria-pressed=true]').attributes('data-group')).toBe(key)
    expect(wrapper.get('.focused .id-name').text()).toBe(query)
  }
  await wrapper.get('.focused').trigger('click')
  await flushPromises()
  expect(document.querySelector('.hangar[open]')).toBeTruthy()
  expect(document.querySelector('.hangar .turn-range')).toBeNull()
})

it('keeps two submissions for the same student reachable from the pending category', async () => {
  previewRequest('admin', '/api/admin/students')
  const {request} = previewRequest('student','/api/student/requests',{
    method:'POST',body:{scene:'travel',reason:'新增旅行申请',start_at:'2034-03-08T10:00',end_at:'2034-03-08T12:00'},
  })
  const router = await render(StudentOrbit,'admin')
  await wrapper.get('.roster-filters button[data-group="pending"]').trigger('click')
  await wrapper.get('.orbit-search input').setValue('student_demo')
  await wrapper.get('.focused').trigger('click')
  await flushPromises()
  expect(document.querySelector('.leave-reason').textContent).toBe(request.reason)
  expect(document.querySelector('.next-application').textContent).toContain('/ 04')
  document.querySelector('.next-application').click()
  await flushPromises()
  expect(router.currentRoute.value.query.request).toBe('1039')
  expect(document.querySelector('#profile-title').textContent).toBe('示例学生')
  expect(document.querySelector('.approve')).toBeTruthy()
})

it('opens a daily character even if a student has no records', async () => {
  await render(StudentOrbit, 'admin')
  await wrapper.get('.orbit-search input').setValue('许知遥')
  await wrapper.get('.focused').trigger('click')
  await flushPromises()
  expect(document.querySelector('.profile .pose-rest')).toBeTruthy()
  expect(document.querySelector('.review-link')).toBeNull()
})

it('replaces only the suggested text when changing list entries or symptoms', async () => {
  await render(StudentApply, 'student')
  const reason = wrapper.get('#reason')
  await wrapper.get('.cold').trigger('click')
  expect(reason.element.value).toBe(scenes.cold.reason)
  await wrapper.get('.travel').trigger('click')
  expect(reason.element.value).toBe(scenes.travel.reason)
  await reason.setValue('我自己填写的事由')
  await wrapper.get('.overslept').trigger('click')
  expect(wrapper.get('.overslept').attributes('aria-pressed')).toBe('true')
  await wrapper.get('.linked button').trigger('click')
  expect(reason.element.value).toBe('我自己填写的事由')
  expect(wrapper.get('.overslept').attributes('aria-pressed')).toBe('false')
})

it('previews desktop reasons without changing the linked scene or written text', async () => {
  vi.stubGlobal('matchMedia', vi.fn(query => ({
    matches: query === '(min-width: 1024px)', addEventListener: vi.fn(), removeEventListener: vi.fn(),
  })))
  await render(StudentApply, 'student')
  await wrapper.get('.choice.cold').trigger('click')
  await wrapper.get('#reason').setValue('去校外复诊，已预约。')
  const travel = wrapper.get('.choice.travel')
  await travel.trigger('pointerenter')
  expect(wrapper.get('.bay-application').attributes('data-scene')).toBe('travel')
  expect(wrapper.get('.choice.cold').attributes('aria-pressed')).toBe('true')
  expect(wrapper.get('#reason').element.value).toBe('去校外复诊，已预约。')
  await travel.trigger('pointerleave')
  expect(wrapper.get('.bay-application').attributes('data-scene')).toBe('cold')
  await wrapper.setProps({paused:true})
  await travel.trigger('pointerenter')
  expect(wrapper.get('.bay-application').attributes('data-scene')).toBe('cold')
})

it('restores the filtered student and reverse side after leaving the in-place review', async () => {
  const router = await render(AdminWorkspace, 'admin')
  await wrapper.get('.orbit-search input').setValue('夏星言')
  await wrapper.get('.focused').trigger('contextmenu', { button: 2 })
  await wrapper.get('.focused').trigger('click')
  await flushPromises()
  document.querySelector('.review-link').click()
  await flushPromises()
  expect(router.currentRoute.value.query).toEqual({ request: '1033', from: 'orbit' })
  expect(wrapper.find('.admin-page').exists()).toBe(false)
  document.querySelector('.return-orbit').click()
  await flushPromises()
  expect(wrapper.get('.orbit-search input').element.value).toBe('夏星言')
  expect(wrapper.get('.focused.reverse .id-name').text()).toBe('夏星言')
})

it('keeps both end stops of the model slider reachable and resets to front', async () => {
  wrapper = mount(CharacterStage, { global: { stubs: { Spirit:true } } })
  const slider = wrapper.get('input')
  for (const value of ['180', '-180', '180']) {
    await slider.setValue(value)
    expect(wrapper.get('output').text()).toBe(value + '°')
  }
  await wrapper.get('button').trigger('click')
  expect(slider.element.value).toBe('0')
})

it('sets a valid campus start and preserves a chosen future start across midnight', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2030-06-19T15:42:00Z'))
  await render(StudentApply, 'student')
  const start = wrapper.get('#startTime')
  const end = wrapper.get('#endTime')
  await wrapper.get('.segments button').trigger('click')
  expect(start.element.value).toBe('2030-06-20T00:00')
  expect(end.element.value).toBe('2030-06-20T02:00')
  await start.setValue('2030-06-20T23:15')
  await wrapper.get('.segments button:nth-of-type(2)').trigger('click')
  expect(start.element.value).toBe('2030-06-20T23:15')
  expect(end.element.value).toBe('2030-06-21T03:15')
  expect(campusDate(end.element.value).toISOString()).toBe('2030-06-20T19:15:00.000Z')
})

it('refreshes expired demo scenes only, preserving submissions and approval decisions', () => {
  const now = Date.parse('2030-06-19T15:42:00Z')
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now)
  const roster = () => previewRequest('admin', '/api/admin/students').items
  const get = id => previewRequest('admin', '/api/admin/requests/' + id).request
  const active = () => roster().map(person => person.active_id).filter(Boolean)
  expect(active()).toEqual([1034, 1033, 1032])
  const { request } = previewRequest('student', '/api/student/requests', {
    method:'POST', body:{ scene:'travel', reason:'出行事由', start_at:'2030-06-20T00:00', end_at:'2030-06-20T02:00' },
  })
  const approve = id => previewRequest('admin', '/api/admin/requests/' + id + '/decision', {
    method:'POST', body:{ decision:'approved', comment:'已检查' },
  }).request
  const own = approve(request.id)
  const reviewed = approve(1037)
  clock.mockReturnValue(now + 36 * 3600000)
  expect(active()).toEqual([1034, 1033, 1032])
  expect(get(request.id)).toEqual(own)
  expect(get(1037)).toEqual(reviewed)
  expect(campusDate(get(1036).start_at).getTime()).toBeGreaterThan(Date.now())
})
