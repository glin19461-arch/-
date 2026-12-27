<script setup>
import { computed, ref, watch } from 'vue'
import { MoveHorizontal, RotateCcw } from 'lucide-vue-next'
import Spirit from './Spirit.vue'

const props=defineProps({ owner: Number, avatar: Object, state: String, paused: Boolean, hideAngle: Boolean })
const angle = ref(0)
// The slider has two distinct end stops for the same rear view.
const rear = ref(180)
const displayAngle = computed(() => {
  const degrees = Math.round((angle.value % 360 + 540) % 360 - 180)
  return Math.abs(degrees) === 180 ? rear.value : degrees
})
const turning = ref(false)
let pointer
watch(()=>props.owner,()=>{
  angle.value=0
  rear.value=180
  pointer=null
  turning.value=false
})
function press(e) {
  if (!e.isPrimary || e.button !== 0 || !e.target.closest('.spirit') ||
      e.currentTarget.querySelector('.fallback')) return
  e.currentTarget.setPointerCapture(e.pointerId)
  pointer = { id:e.pointerId, x:e.clientX, angle:angle.value, width:e.currentTarget.clientWidth }
  turning.value = true
}
function turn(e) {
  if (e.pointerId === pointer?.id) {
    rear.value = displayAngle.value < 0 ? -180 : 180
    angle.value = pointer.angle + (e.clientX - pointer.x) * 360 / pointer.width
  }
}
function release(e) {
  if (e.pointerId !== pointer?.id) return
  pointer = null
  turning.value = false
}
function face(value) {
  if (Math.abs(value) === 180) rear.value = value
  // Retain complete turns, so reset takes the shortest path back to front.
  angle.value = Math.round((angle.value - value) / 360) * 360 + value
}
</script>

<template>
  <div class="studio-view starlit" :data-scene="state" :class="{ turning }"
    @pointerdown="press" @pointermove="turn" @lostpointercapture="release"
    @pointerup="release" @pointercancel="release">
    <div class="scan-ring" aria-hidden="true" />
    <Spirit :avatar="avatar" :state="state" :paused="paused" :yaw="angle * Math.PI / 180" />
    <div v-if="!hideAngle" class="turn-range">
      <MoveHorizontal :size="15" aria-hidden="true" />
      <input type="range" min="-180" max="180" :value="displayAngle"
        aria-label="转动视角" :aria-valuetext="displayAngle+' 度'" @input="face(Number($event.target.value))" />
      <output>{{ displayAngle }}°</output>
      <button type="button" aria-label="恢复正面" title="恢复正面" @click="face(0)"><RotateCcw :size="15" /></button>
    </div>
  </div>
</template>
