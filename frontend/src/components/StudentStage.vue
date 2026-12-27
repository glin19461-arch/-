<script setup>
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { machines, still } from '../mecha/models'
import { symptomFor } from '../mecha/studentSignals'
import Spirit from './Spirit.vue'

const props=defineProps({
  avatar:Object, state:String, paused:Boolean, tour:Boolean, mode:String, selected:String, spread:Number,
  review:Boolean, ticket:Number, layout:Object,
})
const emit=defineEmits(['part','pick','ready','activity'])
const canvas=ref(null), failed=ref(false), ready=ref(false)
const setup={ zoom:1 }
let viewer,disposed=false,frame,down,yaw=0
const model=props.avatar?.model
function draw(){
  const editing=props.mode==='studio'
  Object.assign(setup,props.layout,{editing,records:props.mode==='records',ticket:props.ticket,review:props.review})
  viewer?.set(props.avatar,props.state,editing?props.selected:null,editing?props.spread:0)
  viewer?.pause(props.paused)
  viewer?.turn(yaw)
}
function reset(){
  yaw=0
  setup.zoom=1
  viewer?.turn(0)
}
function zoom(k){
  setup.zoom=Math.min(2.35,Math.max(.7,setup.zoom*k))
  viewer?.redraw()
  emit('activity')
}
function wheel(e){
  if(props.mode!=='studio')return
  e.preventDefault()
  zoom(Math.exp(-Math.sign(e.deltaY)*.08))
}
function begin(e){
  if(e.button!==0)return
  down=[e.clientX,yaw]
  canvas.value?.setPointerCapture(e.pointerId)
}
function drag(e){
  if(!down)return
  yaw=down[1]+(e.clientX-down[0])*.012
  viewer?.turn(yaw)
  emit('activity')
}
function select(code,restY){
  if(props.mode==='studio')emit('part',code)
  if(props.mode==='apply' && !props.review){
    const symptom=symptomFor(model,code,restY)
    if(symptom)emit('pick',symptom)
  }
}
function complete(ok){
  if(disposed)return
  failed.value=!ok
  ready.value=true
  emit('ready',ok)
}
function awaitFrame(){
  if(disposed)return
  if(canvas.value?.dataset.ready) complete(true)
  else frame=requestAnimationFrame(awaitFrame)
}
watch(()=>props.mode,reset)
watch(()=>props.state,()=>{yaw=0;viewer?.turn(0)})
watch(()=>[props.avatar,props.state,props.paused,props.mode,props.selected,props.spread,props.review,props.ticket,props.layout],draw)
onMounted(async()=>{
  if(!machines[model])return complete(true)
  if(!window.WebGL2RenderingContext)return complete(false)
  try{
    const {createViewer,loadMecha}=await import('../mecha/viewer')
    const template=await loadMecha(model)
    if(disposed)return
    viewer=createViewer(canvas.value,template,select,setup)
    if(!viewer)return complete(false)
    draw()
    awaitFrame()
  }catch(err){
    if(import.meta.env.DEV)console.warn('机库装配失败',err)
    complete(false)
  }
})
onUnmounted(()=>{
  disposed=true
  cancelAnimationFrame(frame)
  viewer?.dispose()
})
defineExpose({zoom,reset,project:target=>viewer?.project(target)})
</script>

<template>
  <div class="bay-stage" :class="{cinematic:tour}" :style="{'--stage':(50-layout.shift*100)+'%'}">
    <template v-if="machines[model]">
      <canvas ref="canvas" :aria-label="machines[model].name+' · 3D 机库'" @pointerdown="begin"
        @pointermove="drag" @lostpointercapture="down=null" @dblclick="reset" @wheel="wheel"
        @webglcontextlost.prevent="complete(false)" @webglcontextrestored="failed=false;draw()"/>
      <div v-if="!ready || failed" class="still"><img :src="still(model)" :alt="machines[model].name"/></div>
    </template>
    <div v-else class="classic-bay">
      <Spirit :avatar="avatar" :state="state" :paused="paused" :interactive="mode==='apply' && !review" @pick="emit('pick',$event)"/>
    </div>
  </div>
</template>
