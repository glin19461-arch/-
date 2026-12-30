import { createRouter, createWebHistory, createWebHashHistory } from 'vue-router'
import { previewRole, showcase, hostedPreview } from './preview'
import LoginPage from './views/LoginPage.vue'
import RegisterStudent from './views/RegisterStudent.vue'
import StudentBay from './views/StudentBay.vue'
import AdminWorkspace from './views/AdminWorkspace.vue'
import { homeForRole, initializeSession, sessionState } from './stores/session'

export function createAppRouter() {
  const router = createRouter({
    history: hostedPreview ? createWebHashHistory(import.meta.env.BASE_URL) : createWebHistory(previewRole ? '/preview/' : '/'),
    routes: [
      { path: '/', redirect: '/login' },
      { path: '/register', name: 'register', component: RegisterStudent, meta: { public: true } },
      { path: '/login', name: 'login', component: LoginPage, meta: { public: true } },
      {
        path: '/student/workshop',
        name: 'student-studio',
        component: StudentBay,
        meta: { role: 'student' },
      },
      {
        path: '/student/requests/new',
        name: 'student-new',
        component: StudentBay,
        meta: { role: 'student' },
      },
      {
        path: '/student/requests/:id(\\d+)',
        name: 'student-request-detail',
        component: StudentBay,
        meta: { role: 'student' },
      },
      {
        path: '/student/requests',
        name: 'student-records',
        component: StudentBay,
        meta: { role: 'student' },
      },
      {
        path: '/admin/requests',
        name: 'admin-requests',
        component: AdminWorkspace,
        meta: { role: 'admin' },
      },
      { path: '/:pathMatch(.*)*', redirect: '/' },
    ],
  })

  router.beforeEach(async (to) => {
    if (!sessionState.initialized) await initializeSession()
    const user = sessionState.user

    if (showcase && to.name==='register') return { name: 'login' }
    if (to.meta.public) {
      return user ? homeForRole(user.role) : true
    }
    if (!user) {
      return { name: 'login', query: { redirect: to.fullPath } }
    }
    if (to.meta.role && to.meta.role !== user.role) {
      return homeForRole(user.role)
    }
    return true
  })

  return router
}
