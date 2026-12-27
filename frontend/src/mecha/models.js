export const machines = {
  'V4-001':{name:'白隼', latin:'GYRFALCON', selected:'E04', idle:'巡查', control:'', pack:'背包', width:166, spread:[420,470]},
  'V4-002':{name:'渊鲸', latin:'LEVIATHAN', selected:'B04', idle:'推进预热', control:'推进器', pack:'推进器', width:175, spread:[440,460]},
  'V4-003':{name:'青鸾', latin:'AZUREWING', selected:'B08', idle:'振翼', control:'羽翼', pack:'羽翼', width:304, spread:[784,684]},
  'V4-004':{name:'赤凰', latin:'FIREBIRD', selected:'B09', idle:'展翼致意', control:'分翼', pack:'分翼', width:303, spread:[904,860]},
}
export const isMachine = id => Object.hasOwn(machines,id)
export const still = id => '/mecha/'+machines[id].latin.toLowerCase()+'.png'
