<script setup>
import { reactive } from 'vue'
import { ArrowRight, Shuffle } from 'lucide-vue-next'
import CharacterStage from './CharacterStage.vue'
import { baseAvatar, options, palettes } from '../character/catalog'

const props = defineProps({ initial: Object, register: Boolean, busy: Boolean })
const emit = defineEmits(['save','back'])
const draft = reactive({ ...baseAvatar, ...props.initial })
const labels = { expression: '表情', outfit: '服装', charm: '发饰' }
function shuffle(){
  for (const [key, choices] of Object.entries({...options,palette:palettes})) {
    const keys=Object.keys(choices)
    draft[key]=keys[Math.floor(Math.random()*keys.length)]
  }
}
</script>

<template>
  <div class="character-editor">
    <CharacterStage :avatar="draft" />
    <div class="wardrobe">
      <p class="eyebrow">{{ register ? '01 / 02 · 创建形象' : 'CHARACTER STUDIO' }}</p>
      <h1>{{ register ? '创建你的形象' : '我的形象' }}</h1>
      <p>左右拖动角色查看全身，选择配色、表情和服装。</p>
      <div class="look-group">
        <strong>配色</strong>
        <div class="look-options colors">
          <button v-for="(color,key) in palettes" :key="key" type="button" :aria-pressed="draft.palette===key" @click="draft.palette=key">
            <i :style="{background: 'linear-gradient(135deg,' + color[1] + ' 50%,' + color[2] + ' 50%)'}" />{{ color[0] }}
          </button>
        </div>
      </div>
      <div v-for="(group,key) in options" :key="key" class="look-group">
        <strong>{{ labels[key] }}</strong>
        <div class="look-options">
          <button v-for="(title,value) in group" :key="value" type="button" :aria-pressed="draft[key]===value" @click="draft[key]=value">{{ title }}</button>
        </div>
      </div>
      <button type="button" class="button button-quiet to-mecha" :disabled="busy" @click="emit('back')">进入机甲工坊 <ArrowRight :size="15"/></button>
      <slot />
      <div class="wardrobe-actions">
        <button type="button" class="button button-quiet" :disabled="busy" @click="shuffle"><Shuffle :size="15"/>随机搭配</button>
        <button type="button" class="button button-primary save-look" :disabled="busy" @click="emit('save',{...draft})">{{ register ? '下一步，填写账号' : '保存形象' }}<ArrowRight :size="16" /></button>
      </div>
    </div>
  </div>
</template>
