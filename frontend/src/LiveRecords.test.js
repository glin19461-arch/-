import { afterEach, beforeEach, it, vi, expect } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createAppRouter } from './router'
import { resetSession } from './stores/session'
import StudentRecords from './views/StudentRecords.vue'
import { listStudents } from './api/adminRequests'

const item={id:12,reason:'外出办事和返校',scene:'travel',status:'pending',submit_at:'2030-01-02T12:10',start_at:'2030-02-03T10:00',end_at:'2030-02-03T14:00'}
const json=data=>new Response(JSON.stringify({ok:true,data}),{headers:{'Content-Type':'application/json'}})
let wrapper
beforeEach(()=>{resetSession({role:'student',id:3,display_name:'测试学员',account:'sample'})})
afterEach(()=>{wrapper?.unmount();wrapper=null;vi.unstubAllGlobals()})

it('restores a pending detail and updates it on reconnect without losing the search draft',async()=>{
  let reviewed=false
  vi.stubGlobal('fetch',vi.fn(async url=>{
    const request=reviewed?{...item,status:'approved',review_comment:'请按时返校。',reviewer_name:'管理员'}:item
    return json(url.endsWith('/12')?{request}:{items:[request],pagination:{total:1,total_pages:1}})
  }))
  const router=createAppRouter()
  await router.push('/student/requests/12')
  wrapper=mount(StudentRecords,{global:{plugins:[router]}})
  await flushPromises()
  expect(wrapper.get('.result').text()).toContain('待审批')
  await wrapper.get('[type=search]').setValue('尚未搜索的词')
  reviewed=true
  window.dispatchEvent(new Event('online'))
  await flushPromises()
  expect(wrapper.get('.result').text()).toContain('请按时返校。')
  expect(wrapper.get('.result').text()).toContain('已通过')
  expect(wrapper.get('[type=search]').element.value).toBe('尚未搜索的词')
  expect(fetch.mock.calls.every(([url])=>!url.includes('keyword='))).toBe(true)
  expect(router.currentRoute.value.path).toBe('/student/requests/12')
  const calls=fetch.mock.calls.length
  wrapper.unmount();wrapper=null
  window.dispatchEvent(new Event('online'))
  expect(fetch).toHaveBeenCalledTimes(calls)
})

it('reuses only the submitted roster snapshot on a 304 response',async()=>{
  const tag='"roster-1"'
  const response=json({items:[{id:1}]})
  response.headers.set('ETag',tag)
  vi.stubGlobal('fetch',vi.fn().mockResolvedValueOnce(response)
    .mockResolvedValueOnce(new Response(null,{status:304}))
    .mockResolvedValueOnce(json({items:[]})))
  const snapshot={}
  const first=await listStudents(snapshot)
  expect(await listStudents(snapshot)).toBe(first)
  expect(fetch.mock.calls[1][1].headers['If-None-Match']).toBe(tag)
  await listStudents({})
  expect(fetch.mock.calls[2][1].headers['If-None-Match']).toBeUndefined()
})
