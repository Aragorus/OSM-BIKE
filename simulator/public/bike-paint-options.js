export const bikePaintFinishes=Object.freeze({
  'luxter-venice':{base:'#e2d9aa',mid:'#91aeb7',edge:'#365475'},
  'luxter-blue':{base:'#729edf',mid:'#3966ac',edge:'#172c61'},
  'luxter-red-black':{base:'#a43c52',mid:'#4a263d',edge:'#191524'},
  'green-purple':{base:'#67aa91',mid:'#3e777d',edge:'#65457e'}
});

export function validBikePaint(choice){
  return choice==='original'||typeof choice==='string'&&Object.hasOwn(bikePaintFinishes,choice);
}
