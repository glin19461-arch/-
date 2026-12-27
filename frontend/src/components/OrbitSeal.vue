<script setup>
import { computed } from 'vue'
const props = defineProps({ seed: Number })

// A stack of cross-sections tracing a twisted torus, unique to each card.
const rings = computed(() => Array.from({ length: 84 }, (_, index) => {
  const a = index * Math.PI / 42
  const b = a * (2 + props.seed % 3) + props.seed
  const r = 49 + 12 * Math.cos(b)
  const x = 100 + r * Math.cos(a)
  const y = 100 + r * Math.sin(a) * .89
  return {
    x, y, rx: 27 + 13 * Math.sin(b), ry: 11 + 8 * Math.cos(b + .7),
    angle: (a + Math.sin(b) * .66) * 180 / Math.PI,
    alpha: .44 + .35 * Math.sin(b + .4),
  }
}))
</script>

<template>
  <svg class="orbit-seal" viewBox="0 0 200 200" fill="none" aria-hidden="true">
    <ellipse v-for="(ring, i) in rings" :key="i" :rx="ring.rx" :ry="ring.ry"
      :transform="`translate(${ring.x} ${ring.y}) rotate(${ring.angle})`"
      :stroke-opacity="ring.alpha" stroke="currentColor" stroke-width=".86" />
  </svg>
</template>
