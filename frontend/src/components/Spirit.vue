<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { isMachine, still } from '../mecha/models'
import { baseAvatar, palettes, scenes } from '../character/catalog'
import SpiritFallback from './SpiritFallback.vue'

const props = defineProps({
  avatar: Object, state: String, interactive: Boolean, disabled: Boolean, yaw: Number, paused:Boolean,
})
const emit = defineEmits(['pick'])
const config = computed(() => ({ ...baseAvatar, ...props.avatar }))
const machine = computed(()=>isMachine(props.avatar?.model) ? props.avatar.model : '')
const palette = computed(() => palettes[config.value.palette])
const canvas = ref(null)
const fallback = ref(typeof WebGL2RenderingContext === 'undefined')
let viewer, disposed = false
function update(){
  if (viewer && viewer.machine !== machine.value) return
  viewer?.set(config.value, props.state)
  viewer?.turn(props.yaw || 0)
  if (props.interactive || props.paused || canvas.value?.closest('.hangar')) viewer?.pause?.(props.paused)
}
watch([config,()=>props.state],update)
watch(()=>props.paused,value=>viewer?.pause?.(value))
watch(()=>props.yaw,y=>viewer?.turn(y))
async function mountViewer(){
  const ticket=++version
  viewer?.dispose()
  viewer=null
  fallback.value=typeof WebGL2RenderingContext === 'undefined'
  if (fallback.value) return
  try {
    const module = machine.value ? await import('../mecha/viewer') : await import('../character/spirit')
    const createViewer = module.createViewer
    const model = module.loadMecha ? await module.loadMecha(machine.value) : await module.loadPilot()
    if(disposed || ticket!==version) return
    viewer = createViewer(canvas.value, model)
    if (viewer) viewer.machine = machine.value
    update()
    fallback.value = !viewer
  } catch (error) {
    if (disposed || ticket!==version) return
    if (import.meta.env.DEV) console.warn('3D viewer unavailable', error.stack)
    viewer?.dispose()
    viewer=null
    fallback.value=true
  }
}
let version=0
onMounted(mountViewer)
watch(machine,mountViewer,{flush:'post'})
onUnmounted(()=>{disposed=true; viewer?.dispose()})
</script>

<template>
  <div class="spirit" :class="['pose-'+(state || 'rest'), { interactive, machine }]" :style="{ '--magic': machine ? '#69efe8' : palette[1] }">
    <span class="spirit-ring" aria-hidden="true" />
    <canvas :key="String(machine)" ref="canvas" :aria-label="'全身形象 · ' + (scenes[state]?.name || '日常')" role="img" @webglcontextlost="fallback=true" @webglcontextrestored="fallback=false; update()" />
    <img v-if="fallback && machine" :src="still(machine)" class="fallback" alt="机体原装参考图"/>
    <SpiritFallback v-else-if="fallback" :avatar="config" :state="state" />
    <div class="mood-sign" aria-hidden="true">
      <template v-if="state==='overslept'"><b>z</b><b>Z</b><b>Z</b></template>
      <template v-else-if="state==='fever'"><b>∿</b><b>∿</b><b>∿</b></template>
      <template v-else-if="state==='cold'"><b>❄</b><b>❄</b></template>
      <template v-else-if="state==='stomach'"><b>ϟ</b><b>ϟ</b></template>
      <template v-else-if="state==='travel'"><b>✦</b><b>✦</b></template>
    </div>
    <template v-if="interactive">
      <button v-for="key in ['fever','cold','stomach']" :key="key" type="button"
        class="body-pick" :class="key" :disabled="disabled" :aria-pressed="state===key"
        :data-caption="scenes[key].name" :aria-label="'点击'+scenes[key].part+'选择'+scenes[key].name" @click="emit('pick',key)">
        <i />
      </button>
    </template>
  </div>
</template>

<style scoped>
.spirit { position:relative; width:100%; aspect-ratio: 4.2/5.2; isolation:isolate; container-type:inline-size; }
.spirit canvas,.spirit :deep(svg.fallback) { position:absolute; inset:0; width:100%; height:100%; pointer-events:none; }
.machine img.fallback { position:absolute; inset:0; width:100%; height:100%; object-fit:contain; }
.spirit.machine { aspect-ratio:1.21; }
.machine .spirit-ring { bottom:12%; }
.machine .body-pick.fever { top:26%; }
.machine .body-pick.cold { top:36%; }
.machine .body-pick.stomach { top:50%; }
.machine .body-pick { left:39%; width:22%; }
.spirit-ring { position:absolute; bottom:1%; left:16%; width:68%; height:9%; border:1px solid var(--magic); border-radius:50%; background:radial-gradient(ellipse,#b3ecff60,transparent 60%); box-shadow:0 0 32px #8555ea8a,inset 0 0 18px #93abff87; }
.spirit-ring::after {content:''; position:absolute; inset:-18% -6%; border:1px solid #e6ddff47; border-radius:inherit;}
.body-pick { position:absolute; display:grid; place-items:center; width:30%; height:9.5%; left:35%; padding:0; background:transparent; border:none; color:white; border-radius:40px; }
.body-pick.fever { top:21.4%; }
.body-pick.cold { top:31%; }
.body-pick.stomach { top:53%; }
.body-pick i { width:11px; height:11px; border:1px solid #acffff; border-radius:50%; box-shadow:0 0 0 4px #70ffff29,0 0 14px #8afaff; background:#0a333b; opacity:0; transition:opacity .22s; }
.interactive:hover .body-pick i,.body-pick:is([aria-pressed=true],:focus-visible) i { opacity:.9; }
.body-pick:is(:hover,:focus-visible,[aria-pressed=true]) i { background:var(--signal); transform:scale(1.18); }
.mood-sign { position:absolute; top:14%; right:6%; color:#d5f4ff; font:700 8cqw/1 monospace; text-shadow:0 0 14px currentColor; pointer-events:none; }
.mood-sign b { display:inline-block; animation:spark 1.8s ease-in-out infinite alternate; }
.mood-sign b:nth-child(2) {translate:0 -4cqw; animation-delay:-.6s;}
.mood-sign b:nth-child(3) {translate:0 -8cqw; animation-delay:-1.2s;}
.pose-fever .mood-sign { color:#ff8b81; rotate:-90deg; top:9%; right:20%; font-size:8cqw; }
.pose-stomach .mood-sign { color:#ffb348; top:56%; right:22%; }
.pose-travel .mood-sign { color:#ffe085; }
@keyframes spark {from{transform:translateY(3px) scale(.92)} to{transform:translateY(-5px) scale(1.1)}}
</style>
