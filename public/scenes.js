// The drawings share a small palette, a window, foliage and portrait details.
const ink = '#412032', skin = '#bf623c', peach = '#ed9866', gold = '#f6b83d', teal = '#24685e';
const path = (fill,d) => `<path fill="${fill}" d="${d}"/>`;
const line = (color,d,w=3) => `<path fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" d="${d}"/>`;
const oval = (c,x,y,a,b=a) => `<ellipse fill="${c}" cx="${x}" cy="${y}" rx="${a}" ry="${b}"/>`;
const group = (t,art,cls='') => `<g transform="${t}"><g class="${cls}">${art}</g></g>`;
const repeat = (n,draw) => Array.from({length:n},(_,i)=>draw(i)).join('');
const star = path('#da792c','M0 -15Q1 -1 11 0Q1 1 0 15Q-1 1 -11 0Q-1 -1 0 -15');
const leaves = group('',line(teal,'M0 0 Q8 -72 -43 -144 M0 -14 Q6 -78 53 -106') +
  repeat(6,i=>group(`translate(${-i*i*1.3} ${-15-i*23}) rotate(${i%2?30:-65})`,oval(i%2?teal:'#56977a',0,-24,12,31)))+
  repeat(4,i=>group(`translate(${i*i*4+5} ${-31-i*22}) rotate(55)`,oval('#8bab65',0,-22,10,28))),'sway');
const plant = leaves + path('#d96b42','M-36 -8H36L26 54H-26Z')+line('#ffce8b','M-29 10H29M-26 22H26',5);
const windowArt = path('#ffe2af','M91 383V214A207 190 0 0 1 505 214V383Z')+
  oval('#fff2d4',306,192,145,142)+oval('#ffcb52',386,152,51)+
  path('#f5baa0','M128 283Q200 143 310 238Q410 164 485 254L490 336H135Z')+
  line('#fffbef','M306 46V300M159 186H453M216 74V281M396 74V281',9)+
  group('translate(511 319) scale(.92)',plant)+group('translate(90 312) scale(.67)',plant);
function face(child=false,grey=false) {
  return oval(grey?'#eee0cd':ink,-6,-12,53,56)+
    (child ? oval(ink,-18,-60,20) : oval(grey?'#eee0cd':ink,-49,-37,31))+
    path(child?peach:skin,'M-28 -36Q-7 -15 36 -31L43 0Q56 9 44 13Q42 46 11 46Q-27 44 -34 12Z')+
    oval(child?peach:skin,-31,4,11)+oval('#a34732',8,14,10,6)+
    line(ink,'M12 -15Q19 -21 26 -16 M17 -3Q21 1 25 -4 M24 23Q30 29 36 21',3.4)+
    (child?'':oval('#95233c',34,-14,3)+oval('#ffd767',-30,16,6))+
    (grey?line(ink,'M-25 -5L9 -5M10 -11H35V0Q23 16 10 0Z',3):'');
}
const block = (x,y,c) => group(`translate(${x} ${y})`,path(c,'M0 0H43V40H0Z')+path('#fff5c8','M0 0L12 -7H55L43 0Z')+path('#aa5534','M43 0L55 -7V33L43 40Z')+oval('#ffdf99',21,19,10));
const mother = path(ink,'M130 125Q184 25 243 125L234 285L99 309Q136 223 130 125')+
  path(skin,'M170 129L210 159L203 206L155 190Z')+
  path('#d94050','M105 341Q102 159 166 171Q209 208 213 181Q237 198 242 329Z')+
  path('#922952','M128 211Q154 281 255 324L189 354L102 322Z')+
  repeat(5,i=>group(`translate(145 ${203+i*23}) scale(.55)`,path('#ffb25e','M0 -12L8 0L0 12L-8 0Z')))+
  group('translate(203 121) rotate(24)',face())+
  path(ink,'M102 318Q176 285 249 317Q317 369 249 393L96 383Q34 359 102 318')+
  line('#793859','M116 360Q178 369 241 342',43)+line(peach,'M239 342L264 348',24);
const baby = group('translate(421 284) scale(-.73 .73)',
  path(teal,'M-80 117Q-55 23 -13 24Q43 14 54 128Z')+group('translate(0 -10) rotate(11)',face(true))+
  line(peach,'M-12 73Q28 115 85 65',22)+line(gold,'M-14 66L12 85',40));
const play = mother + baby + line(teal,'M464 369Q464 398 383 386',39)+
  line(peach,'M388 385L364 379',22)+block(291,354,teal)+block(291,314,gold)+block(291,274,'#d95042')+
  group('',line(skin,'M214 225Q222 272 282 217L313 217',23)+line(gold,'M260 224L267 236',5)+block(289,227,'#e99749'),'float')+
  line('#ef5460','M202 211L218 241',38)+block(209,390,gold)+block(455,395,'#e85048');
const cradle = mother + group('',line(ink,'M274 391Q394 425 496 386M334 351L319 395M453 346L470 395',10)+
  oval('#fffbec',380,287,109,60)+group('translate(353 255) rotate(25) scale(.52)',face(true))+
  path(teal,'M262 274Q381 313 505 274Q491 385 378 374Q279 372 262 274')+
  line(gold,'M268 288Q382 323 498 288',8)+repeat(6,i=>oval('#fff3cf',306+i*30,328,6)),'sway')+
  line(skin,'M202 216Q239 284 311 267',23)+line(gold,'M335 33V104M273 104Q335 59 412 104M277 106V153M405 106V153M338 92V172',3)+
  group('translate(338 166)',star)+oval('#dd6945',277,152,11)+oval(teal,405,152,11);
function walker(x,y,grey) {
  return group(`translate(${x} ${y}) scale(${grey ? .88 : 1})`,
    line(ink,'M-27 205L-48 269L-80 299M16 205L47 301',29)+
    line('#762947','M-81 306L-60 311M47 308H70',17)+
    path(grey?teal:'#cd405b','M-56 239Q-54 35 -10 26Q49 17 49 238Z')+
    path(grey?'#6daa90':gold,'M-44 57Q-12 117 48 154L51 231Q-14 181 -44 57')+
    group('scale(.81)',face(false,grey))+
    line(skin,grey?'M-16 92Q6 168 90 138':'M-16 92Q6 168 110 121',23)+
    line(grey?'#448976':'#eb655a','M-16 80L-3 122',35)+
    (grey?line(ink,'M83 139Q112 125 108 161L100 310',8):''));
}
const park = path('#a4bf87','M58 316Q36 233 129 249Q167 175 225 284Q420 218 560 301L542 370H61Z')+
  group('translate(125 319) scale(1.5)',leaves)+walker(228,80,false)+walker(361,117,true);
const stove = path('#bd543c','M63 290H536V395H63Z')+path('#fb9a51','M67 309H530V390H67Z')+
  repeat(3,i=>oval(ink,220+i*78,349,17))+
  line(ink,'M168 290H427M190 248L143 225M409 248L453 225',13)+
  path(teal,'M169 214H431Q395 290 332 281H257Q206 277 169 214')+
  oval(ink,300,211,130,20)+oval('#ec742d',300,214,116,14)+
  repeat(10,i=>oval(i%2?'#ffca42':'#84aa42',209+i*20,211+Math.sin(i)*7,9))+
  group('',repeat(3,i=>group(`translate(${253+i*49} 182)`,line('#fff','M0 0C-49 -49 40 -56 0 -106',11))),'float')+
  repeat(3,i=>group(`translate(${364+i*61} 401)`,oval(ink,0,0,33,20)+oval([gold,'#e85030',teal][i],0,-8,30,14)));
export function scene(id) {
  const subject = {babysitting:play, 'elderly-care':park, 'japa-maid':cradle, cooking:stove}[id];
  return `<svg class="scene" viewBox="0 0 600 468" aria-hidden="true">${windowArt}
    ${oval('#f2b685',300,392,280,56)}${oval('#ffd795',300,389,265,46)}
    ${oval('#e59263',300,387,219,30)}${subject}
    ${group('translate(64 123)',star)}${group('translate(542 77) scale(1.4)',star)}${group('translate(560 112) scale(.6)',star)}</svg>`;
}

// Small pen drawings used on the step cards and account screens.
export function spot(kind) {
  const outlines = {
    calendar:'M9 15H51V51H9Z M9 25H51M19 9V20M41 9V20M19 36L26 43L41 31',
    person:'M20 21A10 10 0 1 0 40 21A10 10 0 1 0 20 21 M10 50Q12 34 30 34T50 50Z',
    home:'M5 28L30 8L55 28M12 23V51H48V23M30 44Q10 29 30 31Q50 29 30 44Z',
    pin:'M30 53Q10 33 12 23A18 18 0 0 1 48 23Q50 33 30 53ZM24 23A6 6 0 1 0 36 23A6 6 0 1 0 24 23',
    people:'M9 23A8 8 0 1 0 25 23A8 8 0 1 0 9 23M35 23A8 8 0 1 0 51 23A8 8 0 1 0 35 23M4 47Q17 24 30 47Q43 24 56 47',
    check:'M30 7L50 15V28Q49 45 30 54Q11 45 10 28V15ZM20 28L27 35L40 22'
  };
  return `<svg class="spot" width="56" height="56" viewBox="0 0 60 60" aria-hidden="true">${oval('#ffda89',30,30,29)}${line(ink,outlines[kind],3)}</svg>`;
}
