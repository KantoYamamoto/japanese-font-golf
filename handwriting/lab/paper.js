import {outline} from '../pen.js';
import {distanceAt} from '../motion.js';
import {ink} from './ink.js';

const pitch = 139;
function tag(name, attrs={}, parent) {
  const node = document.createElementNS('http://www.w3.org/2000/svg',name);
  for (const [key,value] of Object.entries(attrs)) node.setAttribute(key,value);
  if (parent) parent.append(node);
  return node;
}

function paper(rows, columns, grid) {
  const w = 109*columns, h = pitch*rows-14;
  const svg = tag('svg',{viewBox:'0 -8 '+w+' '+h,class:'drawing'});
  if (grid) {
    const lines = tag('g',{class:'guide'},svg);
    for (let i=0; i<rows; i++) {
      const y = i*pitch;
      tag('path',{d:'M0 '+y+'h'+w+'M0 '+(y+109)+'h'+w},lines);
      tag('path',{d:'M0 '+(y+54.5)+'h'+w, class:'axis'},lines);
      if (grid!=='ruled') for (let x=0; x<=w; x+=109) tag('path',{d:'M'+x+' '+y+'v109',class:'axis'},lines);
    }
  }
  return svg;
}

export function draw(page, trial, {grid=true, interactive=true, aligned=false, tips=false}={}) {
  const {items,rows,columns} = page;
  const svg = paper(rows,columns,grid);
  const track = [];
  let time = 0, end = 0;
  const shape = trial ? ink : (line,ms) => outline(line,distanceAt(line,ms));
  for (const [i,item] of items.entries()) {
    const x = trial && !aligned ? item.inkX : item.x;
    const g = tag('g',{transform:'translate('+x+' '+item.row*pitch+')'},svg);
    if (interactive) {
      g.dataset.glyph = i;
      const next = items[i+1];
      const width = trial && !aligned && next?.row===item.row ? Math.min(item.advance,next.inkX-x) : item.advance;
      tag('rect',{width,height:109,fill:'transparent'},g);
    }
    const lines = trial ? item.lines : item.old;
    for (const line of lines) {
      const full = shape(line,Infinity);
      const path = tag('path',{d:full},g);
      end = time + line.at(-1).time;
      track.push({path,line,full,start:time,end,shown:full});
      time = end+(trial ? line.wait : line===lines.at(-1) ? line.gap : line.pause);
    }
    if (tips) for (const line of lines) {
      for (const [end,p] of [line[0],line.at(-1)].entries()) {
        tag('circle',{cx:p.x,cy:p.y,r:2.9,stroke:'white','stroke-width':.8,
          class:end ? 'finish' : 'start'},g);
      }
    }
  }
  return {
    svg, end,
    seek(ms) {
      for (const stroke of track) {
        const d = ms>=stroke.end ? stroke.full : ms<=stroke.start ? '' : shape(stroke.line,ms-stroke.start);
        if (stroke.shown===d) continue;
        stroke.path.setAttribute('d',d);
        stroke.shown = d;
      }
    },
  };
}

const source = [
  'ゆらぎかな — 筆跡の統計処理、曲線の変形、輪郭化',
  'KanjiVG © 2009–2013 Ulrich Apel https://kanjivg.tagaini.net/ CC BY-SA 3.0 https://creativecommons.org/licenses/by-sa/3.0/',
  'Handwritten Stroke LOD © 直塚 亘・投稿者 https://strokelod.watneru.com/export',
  'tomoe_data by Hiroyuki Komatsu https://github.com/hiroyuki-komatsu/tomoe_data/',
  'Grip modulation adapted from Ben Williams, Character Trajectories (2006), UCI, https://doi.org/10.24432/C58G7V',
  'Handwriting datasets CC BY 4.0 https://creativecommons.org/licenses/by/4.0/',
  'Adapted glyphs CC BY-SA 3.0 https://creativecommons.org/licenses/by-sa/3.0/',
].join('\n');

export function download(page,settings,aligned=false) {
  const width = Math.max(...page.items.map(item=>(aligned ? item.x : item.inkX)+item.advance));
  const {svg} = draw({...page,columns:width/109},true,{grid:false,interactive:false,aligned});
  svg.setAttribute('fill','#1c2531');
  tag('metadata',{},svg).textContent = source+'\n'+JSON.stringify(settings);
  const xml = new XMLSerializer().serializeToString(svg);
  const url = URL.createObjectURL(new Blob([xml],{type:'image/svg+xml;charset=utf-8'}));
  const link = document.createElement('a');
  link.download = 'yuragi-'+settings.seed+'-'+settings.take+'.svg';
  link.href = url;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),10000);
}

// Anchor each window to the control point, never to the moving tip.
export function crops(container, title, variants, center, size) {
  const heading = document.createElement('h3');
  heading.textContent = title;
  container.replaceChildren(heading);
  for (const [caption,lines,focus=center,marker] of variants) {
    const fig = document.createElement('figure');
    const label = document.createElement('figcaption');
    label.textContent = caption;
    const svg = tag('svg',{viewBox:[focus.x-size/2,focus.y-size/2,size,size].join(' ')});
    for (const line of lines) tag('path',{d:ink(line)},svg);
    const x=focus.x, y=focus.y;
    if (size<109) tag('path',{d:'M'+(x-size/2)+' '+y+'h'+size+'M'+x+' '+(y-size/2)+'v'+size,fill:'none',
      stroke:'#ae3d2f','stroke-opacity':.64,'stroke-width':size/145,'stroke-dasharray':size/38},svg);
    if (marker) tag('circle',{cx:marker.x,cy:marker.y,r:size/35,fill:'#de4226',
      stroke:'white','stroke-width':size/105},svg);
    fig.append(svg,label);
    container.append(fig);
  }
}
