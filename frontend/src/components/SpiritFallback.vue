<script setup>
import { computed } from 'vue'
import { finishes } from '../character/catalog'

const props = defineProps({ avatar: Object, state: String })
const dye = computed(() => finishes[props.avatar.palette])
const sick = computed(() => ['cold','fever','stomach'].includes(props.state))
const resting = computed(() => ['fever','stomach','overslept'].includes(props.state))
const cheerful = computed(() => props.state === 'travel' || (!props.state && props.avatar.expression === 'cheer'))
</script>

<template>
  <svg class="fallback" viewBox="0 0 300 372" aria-hidden="true">
    <ellipse cx="150" cy="98" rx="87" ry="72" fill="none" stroke="#ffd88f" transform="rotate(-14 150 98)"/>
    <g v-for="s in [-1,1]" :key="s" :transform="`translate(150 0) scale(${s} 1)`">
      <path v-if="avatar.outfit==='cape'" d="M5 184L34 170Q49 258 82 304L20 285Z" :fill="dye.Velvet" stroke="#eeb771" stroke-width="2"/>
      <path d="M4 235H28L37 326H12L6 288Z" fill="#343452"/>
      <path d="M12 310L36 309L42 344H11Z" fill="#181729"/>
      <path d="M12 321H36" stroke="#a8faff" stroke-width="2"/>
      <rect x="10" y="341" width="33" height="7" rx="3" fill="#edefff"/>
      <path d="M21 177Q52 158 51 246L35 248Z" fill="#343456"/>
      <path d="M32 232L51 230" stroke="#efbd74" stroke-width="4"/>
      <ellipse cx="43" cy="247" rx="9" ry="12" fill="#111327"/>
    </g>
    <path d="M117 175L150 165L183 175L177 243H123Z" :fill="avatar.outfit==='hoodie'?dye.IrisSilk:'#252742'"/>
    <path d="M150 178V241" stroke="#a4b1cf" stroke-width="2"/>
    <path d="M123 235H177" stroke="#10111c" stroke-width="10"/>
    <rect x="143" y="231" width="14" height="8" fill="none" stroke="#ffcb77" stroke-width="3"/>
    <path v-if="avatar.outfit==='sailor'" d="M114 175L150 198L186 175" fill="none" stroke="white" stroke-width="10"/>
    <path v-else d="M102 183Q150 131 198 183L194 192Q150 176 106 192Z" :fill="dye.Velvet" stroke="#ffc56a" stroke-width="2"/>
    <path d="M150 163L154 177L161 181L154 184L150 198L146 184L139 181L146 177Z" fill="#82efff" stroke="#ffd681" stroke-width="2"/>
    <ellipse cx="150" cy="104" rx="59" ry="59" :fill="dye.Shadow"/>
    <ellipse cx="150" cy="115" rx="50" ry="42" fill="#ffdec9"/>
    <g v-for="x in [129,171]" :key="x" :transform="`translate(${x} 119)`">
      <path v-if="resting || cheerful" :d="`M-11 0q11 ${cheerful?-12:10} 22 0`" fill="none" stroke="#261831" stroke-width="3"/>
      <g v-else>
        <ellipse rx="12" ry="8" fill="white"/><ellipse rx="8" ry="9" fill="#293357"/>
        <circle cy="3" r="5" fill="#58dffa"/><circle cx="-3" cy="-3" r="2.6" fill="white"/>
        <path d="M-13 -4Q-6 -12 14 -8" fill="none" stroke="#201932" stroke-width="3"/>
      </g>
      <ellipse v-if="sick || avatar.expression==='shy'" cy="13" rx="8" ry="3" fill="#fc9390"/>
    </g>
    <path :d="`M142 139q9 ${sick?-5:cheerful?11:5} 16 -1`" stroke="#773b46" stroke-width="2" fill="none"/>
    <path d="M90 125L95 88L81 98Q91 45 136 45Q123 34 111 39Q134 23 152 42Q196 34 217 87L206 84L201 127L182 82L184 101L161 80L146 110L143 88L114 104L118 86Z" :fill="dye.Silver"/>
    <path d="M97 96Q113 52 147 49Q117 63 97 96M144 105Q145 68 158 58L146 110Z" :fill="dye.Frost"/>
    <text x="182" y="98" fill="#ffc15e" font-size="21">{{ avatar.charm==='star'?'✦':avatar.charm==='moon'?'☾':'✿' }}</text>
    <g v-if="state==='cold'">
      <circle cx="150" cy="132" r="5" fill="#fb646b"/>
      <path d="M126 163Q150 173 176 163M136 165L121 217" stroke="#70c8ff" stroke-width="13" fill="none"/>
    </g>
    <rect v-if="state==='fever'" x="128" y="90" width="43" height="12" rx="4" fill="#a5ecff"/>
    <rect v-if="state==='stomach'||state==='overslept'" x="121" y="201" width="58" height="36" rx="11" :fill="state==='stomach'?'#ff6961':'#eeeaff'"/>
    <g v-if="state==='travel'">
      <path d="M211 294V251H223V294" stroke="#bbcced" stroke-width="4" fill="none"/>
      <rect x="191" y="275" width="50" height="63" rx="8" :fill="dye.IrisSilk" stroke="#f6bd6a" stroke-width="4"/>
    </g>
  </svg>
</template>
