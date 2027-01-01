import {ink} from './ink.js';

const colors = ['#245d91','#b14a2b','#087567','#78549b','#936010','#a43466'];

function svg(parent, tag, attrs) {
  const node = document.createElementNS('http://www.w3.org/2000/svg',tag);
  for (const [key,value] of Object.entries(attrs)) node.setAttribute(key,value);
  parent.append(node);
  return node;
}

function specimen({char,lines}, container) {
  const line = lines.at(-1), cuts = line.cuts;
  const figure = document.createElement('figure');
  const caption = document.createElement('figcaption');
  const readout = document.createElement('output');
  const label = '「'+char+'」の'+lines.length+'画目';
  caption.append(label,readout);
  figure.append(caption);
  const drawing = svg(figure,'svg',{viewBox:'0 -5 109 120','aria-hidden':true});
  for (const other of lines.slice(0,-1)) svg(drawing,'path',{d:ink(other),fill:'#b9c0c7'});

  // Only the original, continuous outline defines the edge of the ink.
  // Clip the color layers to it so a cut never adds a new brush landing.
  const id = container.id+'-'+char;
  const clip = svg(svg(drawing,'defs',{}),'clipPath',{id});
  svg(clip,'path',{d:ink(line)});
  const layers = svg(drawing,'g',{'clip-path':'url(#'+id+')'});
  svg(layers,'rect',{x:0,y:-5,width:109,height:120,fill:'#e2e5e8'});
  const keys = document.createElement('div');
  keys.setAttribute('role','group');
  keys.setAttribute('aria-label',label+'の区間');
  const parts = cuts.slice(1).map((end,i)=>{
    const points = line.slice(cuts[i],end+1);
    if (!i) points.mode = line.mode;
    // Resizing to fit the cell can change lengths after motion planning.
    let length = 0;
    for (let j=1; j<points.length; j++) {
      const p = points[j-1], q = points[j];
      length += Math.hypot(p.x-q.x,p.y-q.y);
    }
    const color = colors[i%colors.length];
    const path = svg(layers,'path',{d:ink(points),fill:color});
    const button = document.createElement('button');
    button.type = 'button';
    button.style.setProperty('--segment',color);
    button.textContent = i+1;
    const description = '区間'+(i+1)+'　弧長 '+length.toFixed(1);
    button.setAttribute('aria-label',description);
    path.onclick = button.onclick = () => select(button.matches('[aria-pressed=true]') ? -1 : i);
    keys.append(button);
    return {button,path,description};
  });
  function select(index) {
    const active = parts[index];
    container.dataset['part'+char] = active ? index : -1;
    readout.textContent = active?.description ?? '全'+parts.length+'区間';
    parts.forEach(({path,button},i)=>{
      button.setAttribute('aria-pressed',String(index===i));
      path.style.opacity = active && index!==i ? .23 : 1;
    });
  }
  select(Number(container.dataset['part'+char]));
  figure.append(keys);
  return figure;
}

export function showGestures(container,page) {
  const examples = ['れ','る'].map(c=>page.items.find(item=>item.char===c));
  container.hidden = examples.some(item=>!(item?.lines.at(-1)?.cuts?.length>1));
  if (container.hidden) return;
  const title = document.createElement('h2');
  title.textContent = '一画の中の運筆';
  const note = document.createElement('p');
  note.textContent = '試作版の最初の「れ」と「る」です。線か番号を選ぶと、字幅を109としたときの区間の長さが分かります。もう一度選ぶと全体に戻ります。';
  container.replaceChildren(title,note,...examples.map(item=>specimen(item,container)));
}
