<script setup>
import { reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { apiFetch } from '../api/client'
import { resetSession } from '../stores/session'
import StudentBay from './StudentBay.vue'

const router = useRouter()
const avatar = ref(null)
const creating = ref(true)
const busy = ref(false)
const error = ref('')
const form = reactive({account:'',display_name:'',password:'',college:'',class_name:''})
async function register(){
  if (busy.value) return
  busy.value=true
  error.value=''
  try {
    const data = await apiFetch('/api/auth/register',{method:'POST',body:{
      ...form, account:form.account.trim(),display_name:form.display_name.trim(),avatar:avatar.value,
    }})
    resetSession(data.user)
    await router.replace('/student/requests/new')
  } catch (e) {
    error.value=e.fields?.avatar || e.message
  } finally {
    busy.value=false
  }
}
</script>

<template>
  <StudentBay register :binding="!creating" :busy="busy" @bind="avatar=$event;creating=false">
    <template #account>
      <aside class="glass">
        <form class="pane link-account" @submit.prevent="register">
          <p class="eyebrow">02 / 02 · 学生注册</p>
          <h1>绑定学生账号</h1>
          <p>注册成功后可随时调整形象。</p>
          <label>学号<input v-model="form.account" autocomplete="username" required minlength="3" maxlength="32" placeholder="3–32 位字母、数字、下划线或短横线"/></label>
          <label>姓名<input v-model="form.display_name" autocomplete="name" required maxlength="30" placeholder="在审批页面显示的姓名"/></label>
          <div class="school-fields">
            <label>学院<input v-model="form.college" name="college" maxlength="40" placeholder="选填"/></label>
            <label>班级<input v-model="form.class_name" name="class_name" maxlength="40" placeholder="选填"/></label>
          </div>
          <label>密码<input v-model="form.password" type="password" autocomplete="new-password" required minlength="8" maxlength="128" placeholder="8–128 个字符"/></label>
          <p v-if="error" role="alert">{{ error }}</p>
          <div class="account-actions">
            <button type="button" class="secondary" :disabled="busy" @click="creating=true">返回创角</button>
            <button type="submit" class="primary" :disabled="busy">{{ busy?'注册中…':'注册并进入' }}</button>
          </div>
        </form>
      </aside>
    </template>
  </StudentBay>
</template>
