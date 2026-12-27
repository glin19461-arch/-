<script setup>
import { nextTick, onMounted, onUnmounted, ref } from 'vue'
import FallbackDoors from './FallbackDoors.vue'

const props=defineProps({ active:Boolean })
const emit=defineEmits(['cover'])
const canvas=ref(null)
const fallback=ref(null)
const failed=ref(false)
let task,rig,timer,disposed=false

function prepare() {
  if (task) return task
  task=import('../mecha/airlock').then(({createAirlock})=>{
    if (disposed || !canvas.value) return
    rig=createAirlock(canvas.value,covered=>emit('cover',covered))
    if (!rig) failed.value=true
    else if (!props.active) rig.warm()
  }).catch(error=>{
    if (import.meta.env.DEV) console.warn('3D airlock unavailable',error)
    failed.value=true
  })
  return task
}
onMounted(()=>{
  if (!window.WebGL2RenderingContext) failed.value=true
  else timer=setTimeout(prepare,1650)
})
onUnmounted(()=>{
  disposed=true
  clearTimeout(timer)
  rig?.dispose()
})
async function move(open) {
  if (!failed.value) await prepare()
  if (disposed) return
  if (failed.value) {
    await nextTick()
    return fallback.value?.move(open)
  }
  await rig.move(open)
}
defineExpose({move})
</script>

<template>
  <FallbackDoors v-if="failed && active" ref="fallback"/>
  <canvas v-else-if="!failed" ref="canvas" v-show="active" aria-hidden="true"
    class="airlock" :class="{bulkhead:active}" @webglcontextlost.prevent="failed=true" />
</template>

<style scoped>
.airlock { position:absolute; inset:0; width:100%; height:100%; z-index:8; pointer-events:auto; }
</style>
