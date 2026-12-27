<script setup>
import { computed } from 'vue'
import { Check, Clock3, X } from 'lucide-vue-next'

const props = defineProps({
  status: {
    type: String,
    required: true,
  },
})

const labels = {
  pending: '待审批',
  approved: '已通过',
  rejected: '已驳回',
}

const icons = {
  pending: Clock3,
  approved: Check,
  rejected: X,
}

const label = computed(() => labels[props.status] ?? props.status)
const icon = computed(() => icons[props.status] ?? Clock3)
</script>

<template>
  <span class="status-badge" :class="`status-${status}`">
    <component :is="icon" :size="13" :stroke-width="1.8" aria-hidden="true" />
    {{ label }}
  </span>
</template>
