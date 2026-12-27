<script setup>
import { onMounted, onUnmounted, ref, watch } from 'vue'

const props = defineProps({ scene: String, paused: Boolean })
const canvas = ref(null)
let field
const desktop = window.matchMedia?.('(min-width: 1024px)')
const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
function sync() {
  field?.update(props.scene, props.paused || motion?.matches)
}
async function mount() {
  if (!desktop?.matches) {
    field?.dispose()
    field = null
    return
  }
  if (field || !window.WebGL2RenderingContext) return
  try {
    const { createCurrent } = await import('../orbit/current')
    if (!canvas.value || !desktop.matches || field) return
    field = createCurrent(canvas.value)
    sync()
  } catch (error) {
    if (import.meta.env.DEV) console.warn('Particle layer unavailable', error)
  }
}
watch(() => [props.scene, props.paused], sync)
onMounted(() => {
  desktop?.addEventListener('change', mount)
  motion?.addEventListener('change', sync)
  mount()
})
onUnmounted(() => {
  desktop?.removeEventListener('change', mount)
  motion?.removeEventListener('change', sync)
  field?.dispose()
})
</script>

<template>
  <canvas ref="canvas" class="current-field" aria-hidden="true" />
</template>

<style>
.current-field { display:none; }
@media (min-width:1024px) {
  .current-field {
    display:block; position:absolute; inset:0; pointer-events:none; width:100%; height:100%; z-index:-1;
    mask-image:linear-gradient(transparent,#000 15%,#000 85%,transparent);
  }
}
</style>
