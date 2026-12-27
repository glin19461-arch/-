export const baseAvatar = { expression: 'smile', outfit: 'cape', palette: 'violet', charm: 'star' }

export const palettes = {
  violet: ['银月', '#c2adff', '#7256d7', '#42368e', '#8fefff'],
  mint: ['薄荷', '#86e8dc', '#22898f', '#164b69', '#f3fca6'],
  peach: ['蜜桃', '#ffb1b6', '#e46084', '#902961', '#ffdc8c'],
  midnight: ['深海', '#7288d5', '#36437e', '#1c2145', '#9de5ff'],
}

// Blender material names, always set all five so successive changes are reversible.
export const finishes = {
  violet: { Silver: '#e0e2f6', Frost: '#9d9fca', Shadow: '#636890', Velvet: '#3c338b', IrisSilk: '#7661d0' },
  mint: { Silver: '#c8f8ee', Frost: '#67c6c4', Shadow: '#35758a', Velvet: '#13686c', IrisSilk: '#38acaa' },
  peach: { Silver: '#ffdece', Frost: '#e298a7', Shadow: '#8f526e', Velvet: '#88294f', IrisSilk: '#ee7284' },
  midnight: { Silver: '#475486', Frost: '#2e3356', Shadow: '#1a2039', Velvet: '#224078', IrisSilk: '#496ab8' },
}

export const options = {
  expression: { smile: '浅笑', cheer: '欢喜', shy: '害羞' },
  outfit: { cape: '星轨披风', hoodie: '云朵卫衣', sailor: '水手制服' },
  charm: { star: '星星', moon: '月亮', flower: '花朵' },
}

export const scenes = {
  fever: { name: '发烧', part: '额头', reason: '因发烧身体不适，申请请假休息。' },
  cold: { name: '感冒', part: '鼻子', reason: '因感冒身体不适，申请请假休息。' },
  stomach: { name: '肚子疼', part: '腹部', reason: '因肚子疼，申请请假休息。' },
  travel: { name: '旅行', reason: '计划外出旅行，申请离校。' },
  overslept: { name: '睡过头', reason: '因睡过头未能按时出发，申请请假。' },
}
