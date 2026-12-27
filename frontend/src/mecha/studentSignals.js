export const tones={
  cold:'#7edaff',fever:'#ff906f',stomach:'#ffbe70',travel:'#60ffbc',overslept:'#c4a4ff',rest:'#73ffe4',
}

// Physical target IDs vary between the four MECHAIDOLL assemblies.
export const serviceParts={
  'V4-001':{fever:'A09',cold:'A06',stomach:'B05',face:[4,5,6,7,11,15],vents:['B08','B10']},
  'V4-002':{fever:'A10',cold:'A11',stomach:'B07',face:[7,8,11,12,13,17],vents:['B06','B09']},
  'V4-003':{fever:'A07',cold:'A09',stomach:'B03',face:[8,9,10,13,14,16,17],vents:['B11','B14']},
  'V4-004':{fever:'A08',cold:'A13',stomach:'B03',face:[12,13,14,16,17,20,21],vents:['B11','B14']},
}

const visorHeight={ 'V4-001':43, 'V4-002':55, 'V4-003':39, 'V4-004':39 }

export function symptomFor(model,code,restY){
  if(!code || !serviceParts[model])return ''
  if(code.startsWith('A')){
    const visor=serviceParts[model].face.includes(Number(code.slice(1)))
    return visor || restY<visorHeight[model] ? 'cold':'fever'
  }
  return /^[BD]/.test(code)?'stomach':''
}
