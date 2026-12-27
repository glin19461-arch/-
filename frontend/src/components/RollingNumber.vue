<script setup>
import { computed } from 'vue'

const props = defineProps({
  value: { type: Number, required: true },
  digits: { type: Number, default: 1 },
})

const text = computed(() => String(props.value).padStart(props.digits, '0'))
const vRoll = {
  updated(el, { value, oldValue }) {
    if (value === oldValue || !el.animate ||
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    el.dataset.previous = oldValue
    el.getAnimations().forEach(animation => animation.cancel())
    el.animate([{ transform: 'translateY(100%)' }, { transform: 'translateY(0)' }], {
      duration: 320, easing: 'cubic-bezier(.22,.85,.24,1)',
    })
  },
}
</script>

<template>
  <span class="counter"><span v-for="(digit, index) in text" :key="text.length - index" class="digit"><i v-roll="digit">{{ digit }}</i></span></span>
</template>

<style scoped>
.counter { display: inline-flex; vertical-align: bottom; font-variant-numeric: tabular-nums; }
.digit { overflow: hidden; }
i { display: block; position: relative; font-style: normal; }
i::before { content: attr(data-previous) / ''; position: absolute; bottom: 100%; left: 0; }
</style>
