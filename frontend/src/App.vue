<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import AppShell from './components/AppShell.vue'
import { sessionState } from './stores/session'

const route = useRoute()
const isLogin = computed(() => route.meta.public === true)
const user = computed(() => sessionState.user)
</script>

<template>
  <AppShell v-if="!isLogin && user?.role==='admin'" :role="user.role" :user="user">
    <RouterView />
  </AppShell>
  <RouterView v-else-if="isLogin || user" />
</template>
