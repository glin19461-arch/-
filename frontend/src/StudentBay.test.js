import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import App from './App.vue'
import { createAppRouter } from './router'
import { resetSession } from './stores/session'
import { factory } from './mecha/paint'
import { serviceParts, symptomFor } from './mecha/studentSignals'
import { machines } from './mecha/models'
import catalog from './mecha/parts.json'
import StudentStage from './components/StudentStage.vue'

let wrapper,router
const student={role:'student',account:'test',display_name:'预览学生',avatar:factory()}
const ok=data=>new Response(JSON.stringify({ok:true,data}),{headers:{'Content-Type':'application/json'}})
async function open(path='/student/requests/new'){
  router=createAppRouter()
  await router.push(path)
  await router.isReady()
  wrapper=mount(App,{global:{plugins:[router]},attachTo:document.body})
  await flushPromises()
}
beforeEach(()=>resetSession(student))
afterEach(()=>{
  wrapper?.unmount()
  wrapper=null
  vi.unstubAllGlobals()
})

it('keeps the live stage, pose and handwritten draft across a workshop save',async()=>{
  vi.stubGlobal('fetch',vi.fn(async(path,options)=>{
    expect(path).toBe('/api/auth/avatar')
    return ok({user:{...student,avatar:JSON.parse(options.body).avatar}})
  }))
  await open()
  const canvas=wrapper.get('.bay-stage canvas').element
  await wrapper.get('.choice.travel').trigger('click')
  await wrapper.get('#reason').setValue('和家人外出旅行，预计下午返回。')
  const start=wrapper.get('#startTime').element.value
  await router.push('/student/workshop')
  await wrapper.get('.mech-themes button:nth-child(3)').trigger('click')
  await wrapper.get('.save-look').trigger('click')
  await flushPromises()
  expect(wrapper.get('.bay-stage canvas').element).toBe(canvas)
  expect(wrapper.get('#reason').element.value).toContain('和家人')
  expect(wrapper.get('#startTime').element.value).toBe(start)
  expect(wrapper.getComponent(StudentStage).props('state')).toBe('travel')
  expect(Object.keys(wrapper.getComponent(StudentStage).props('avatar').parts).length).toBeGreaterThan(0)
})

it('does not POST before confirmation, and Escape restores editable values',async()=>{
  vi.stubGlobal('fetch',vi.fn())
  await open()
  await wrapper.get('.choice.cold').trigger('click')
  await wrapper.get('form').trigger('submit')
  expect(wrapper.get('.check-pane').text()).toContain('感冒')
  await wrapper.get('.check-pane .primary').trigger('keydown',{key:'Escape'})
  expect(wrapper.find('.check-pane').exists()).toBe(false)
  expect(wrapper.get('#reason').element.value).toContain('感冒')
  expect(fetch).not.toHaveBeenCalled()
})

it('allows spaces in reasons but pauses the tour elsewhere',async()=>{
  await open()
  const stage=wrapper.getComponent(StudentStage)
  expect(stage.props('paused')).toBe(false)
  await wrapper.get('#reason').trigger('keydown',{code:'Space'})
  expect(stage.props('paused')).toBe(false)
  await wrapper.get('main').trigger('keydown',{code:'Space'})
  expect(stage.props('paused')).toBe(true)
})

it('restores the associated pose from an owned record without changing the application',async()=>{
  const request={id:12,start_at:'2032-01-01T12:00',end_at:'2032-01-01T14:00',submit_at:'2031-12-30T12:00',scene:'fever',reason:'发烧，请假就医',status:'pending'}
  vi.stubGlobal('fetch',vi.fn(async path=>ok(path.endsWith('/12')?{request}:{items:[request],pagination:{total_pages:1,total:1}})))
  await open()
  await wrapper.get('.choice.overslept').trigger('click')
  await router.push('/student/requests/12')
  await flushPromises()
  expect(wrapper.getComponent(StudentStage).props('state')).toBe('fever')
  await router.push('/student/requests/new')
  await flushPromises()
  expect(wrapper.getComponent(StudentStage).props('state')).toBe('overslept')
})

it.each(Object.keys(machines))('maps real %s helmet, visor, vents and abdomen components',model=>{
  const map=serviceParts[model]
  const ids=new Set(catalog[model].map(part=>part.id))
  for(const state of ['fever','cold','stomach']){
    expect(ids.has(map[state])).toBe(true)
    expect(symptomFor(model,map[state])).toBe(state)
  }
  for(const vent of map.vents)expect(ids.has(vent)).toBe(true)
  expect(symptomFor(model,'G01')).toBe('')
  expect(symptomFor(model,map.fever,20)).toBe('cold')
})
