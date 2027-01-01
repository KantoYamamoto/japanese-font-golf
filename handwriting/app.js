import {kana, write, outline, supported} from './pen.js';

const $ = id => document.getElementById(id);
const paper = $('paper'), art = $('art'), input = $('text');
const sliders = Array.from(document.querySelectorAll('input[type="range"]'));
const inks = [
  ['藍色','#2345a4'], ['墨色','#23252b'], ['朱色','#c94932'],
  ['深緑','#176c5d'], ['すみれ色','#7955a0'],
];
const examples = [
  input.value, 'あああああ\nあああああ', 'すらすら、\nくるくる。', 'はるのうみ\nひねもすのたり\nのたりかな',
  'あめあがりの\nにじをみた。', 'ふわふわの\nわたあめ。',
];
const svgNS = 'http://www.w3.org/2000/svg';
const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
const letters = [];
let ink = inks[0][1], sample = 0, customSize = null;
let size, sheet, playback, tracks = [];

function svg(tag, attributes) {
  const node = document.createElementNS(svgNS, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
}

// Keep both unchanged ends of the edit, including during IME conversions.
function readText() {
  const next = Array.from(input.value.normalize('NFC').replaceAll('\t',' '));
  let start = 0, end = 0;
  const shared = Math.min(letters.length, next.length);
  while (start < shared && next[start] === letters[start].char) start++;
  while (end < shared-start && next.at(-end-1) === letters.at(-end-1).char) end++;
  const inserted = next.slice(start, next.length-end).map(char => ({char, seed:randomSeed()}));
  letters.splice(start, letters.length-start-end, ...inserted);
  const missing = [...new Set(next.filter(c => !supported(c)))];
  $('warning').textContent = missing.length ?
    '未対応の文字「' + missing.join('') + '」は用紙に表示されません。ひらがなに直すと保存できます。' : '';
  $('empty').hidden = next.some(c => supported(c) && c.trim());
  $('save').disabled = !$('empty').hidden || !!missing.length;
  paper.scrollTop = 0;
  render();
  if (document.activeElement === input && paper.scrollHeight > paper.clientHeight) {
    const cursor = Array.from(input.value.slice(0,input.selectionEnd).normalize('NFC')).length;
    const focus = tracks.find(t => t.index >= cursor - 1) ?? tracks.at(-1);
    if (focus) paper.scrollTop = focus.y - (paper.clientHeight-size)/2;
  }
}

function currentStyle() {
  return document.querySelector('input[name="style"]:checked').value;
}

function brush() {
  const values = {style: currentStyle()};
  for (const slider of sliders) {
    const label = slider.value + '%';
    document.querySelector('output[for="' + slider.id + '"]').textContent = label;
    slider.style.setProperty('--pos',label);
    slider.setAttribute('aria-valuetext',label);
    values[slider.id] = Number(slider.value)/100;
  }
  return values;
}

function advance(char) {
  if ('、。,.？！!? '.includes(char)) return 0.53;
  return 1;
}

function layout(cols) {
  const lines = [{letters:[], width:0}];
  for (const [index,item] of letters.entries()) {
    const width = advance(item.char);
    let row = lines.at(-1);
    if (item.char === '\n' || (row.width && row.width + width > cols + 0.001)) {
      row = {letters:[], width:0};
      lines.push(row);
    }
    if (item.char !== '\n') {
      row.letters.push({...item, x:row.width, index});
      row.width += width;
    }
  }
  return lines;
}

function addLetter(parent, char, seed, transform, settings, timeline) {
  const strokes = write(char, seed, settings);
  if (!strokes.length) return;
  const group = svg('g', {transform, 'data-letter':char});
  for (const line of strokes) {
    const path = svg('path',{d:outline(line)});
    group.append(path);
    if (timeline) timeline.push({path, line, length:line.at(-1).length});
  }
  parent.append(group);
}

function render() {
  stop();
  const settings = brush();
  const width = paper.clientWidth;
  const all = letters.length === kana.length && letters.every((x,i) => x.char === kana[i]);
  const natural = layout(Infinity);
  const columns = Math.min(8, Math.max(5.75,...natural.map(row => row.width)));
  const auto = all ? Math.min(width/10.9, paper.clientHeight/6.9)
    : Math.min(118, width/(columns+.8), paper.clientHeight/(natural.length === 3 ? 4.4 : 3.45));
  const max = Math.min(320, Math.floor(width/1.2));
  size = Math.min(max, customSize ?? Math.floor(auto));
  $('size').textContent = size + 'px';
  $('larger').disabled = size >= max;
  $('smaller').disabled = size <= 20;
  const rows = layout(Math.max(1,width/size - (size > width/2 ? .15 : .62)));
  const lineHeight = size * 1.32;
  const height = Math.ceil(rows.length*lineHeight + size*.26);
  sheet = svg('svg',{viewBox:'0 0 ' + width + ' ' + height, width, height,
                    role:'img', 'aria-label':input.value, fill:ink});
  tracks = [];
  rows.forEach((row,index) => {
    const left = (width - row.width*size)/2;
    const y = size*.29 + lineHeight*index;
    for (const {char,seed,x,index} of row.letters) {
      const first = tracks.length;
      addLetter(sheet, char, seed, 'translate('+(left+x*size)+' '+y+') scale('+(size/109)+')',settings,tracks);
      for (const track of tracks.slice(first)) Object.assign(track,{index,y});
    }
  });
  art.replaceChildren(sheet);
  $('play').disabled = !tracks.length;
  $('rewrite').disabled = !tracks.length || !settings.variation;
  $('notice').textContent = settings.variation ? '' : '揺れが0のときは、毎回同じ形になります。';
}

function stop() {
  if (!playback) return;
  cancelAnimationFrame(playback);
  playback = null;
  for (const {path,line} of tracks) {
    path.removeAttribute('visibility');
    path.setAttribute('d',outline(line));
  }
  $('play').querySelector('use').setAttribute('href','#start');
  $('play').querySelector('span').textContent = '書き順を再生';
}

function play() {
  if (playback) return stop();
  $('play').querySelector('use').setAttribute('href','#stop');
  $('play').querySelector('span').textContent = '再生を停止';
  paper.scrollTop = 0;
  for (const {path} of tracks) path.setAttribute('visibility','hidden');
  let i = 0, start = performance.now();
  function frame(time) {
    const {path,line,length} = tracks[i];
    const elapsed = time - start;
    if (elapsed >= 0) {
      if (path.hasAttribute('visibility')) {
        const rect = path.getBoundingClientRect(), box = paper.getBoundingClientRect();
        if (rect.bottom > box.bottom - 8 || rect.top < box.top) {
          paper.scrollTop += rect.top - box.top - size*.3;
        }
        path.removeAttribute('visibility');
      }
      const progress = elapsed / (85 + 2.35 * length);
      path.setAttribute('d',outline(line, length*Math.min(progress,1)));
      if (progress >= 1) {
        if (++i === tracks.length) return stop();
        start = time + (tracks[i].path.parentNode === path.parentNode ? 54 : 116);
      }
    }
    playback = requestAnimationFrame(frame);
  }
  playback = requestAnimationFrame(frame);
}

function color(value) {
  ink = value;
  sheet?.setAttribute('fill',ink);
  for (const button of document.querySelectorAll('.inks button')) {
    button.setAttribute('aria-pressed',String(button.value === ink));
  }
}

function save() {
  stop();
  const copy = sheet.cloneNode(true);
  const meta = svg('desc',{});
  meta.textContent = currentStyle() === 'hand'
    ? 'ゆらぎかな · Statistical shape model trained on Handwritten Stroke LOD © Wataru Naotsuka and contributors, https://strokelod.watneru.com/export · Modified geometry and pen pressure · CC BY 4.0 https://creativecommons.org/licenses/by/4.0/'
    : 'ゆらぎかな · Strokes adapted from KanjiVG © Ulrich Apel, https://kanjivg.tagaini.net/ · Modified geometry and pen pressure · CC BY-SA 3.0 https://creativecommons.org/licenses/by-sa/3.0/';
  copy.prepend(meta);
  const data = new XMLSerializer().serializeToString(copy);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data],{type:'image/svg+xml;charset=utf-8'}));
  a.download = 'ゆらぎかな.svg';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

for (const [name,value] of inks) {
  const button = document.createElement('button');
  button.title = name;
  button.setAttribute('aria-label',name);
  button.value = value;
  button.style.setProperty('--color',value);
  button.innerHTML = '<svg><use href="#check"/></svg>';
  button.onclick = () => color(value);
  document.querySelector('.inks').append(button);
}
color(ink);
input.addEventListener('input', readText);
for (const slider of sliders) slider.oninput = render;
for (const option of document.querySelectorAll('input[name="style"]')) option.onchange = render;
$('rewrite').onclick = () => {
  for (const letter of letters) letter.seed = randomSeed();
  render();
};
$('all').onclick = () => {
  input.value = kana.join('');
  customSize = null;
  readText();
};
$('example').onclick = () => {
  sample = (sample+1)%examples.length;
  input.value = examples[sample];
  customSize = null;
  readText();
};
$('defaults').onclick = () => {
  for (const slider of sliders) slider.value = slider.defaultValue;
  document.querySelector('input[value="hand"]').checked = true;
  color(inks[0][1]);
  customSize = null;
  render();
};
$('smaller').onclick = () => { customSize = Math.max(20,Math.round(size/1.25)); render(); };
$('larger').onclick = () => { customSize = Math.round(size*1.25); render(); };
$('grid-toggle').onclick = event => {
  event.currentTarget.setAttribute('aria-pressed', String(paper.classList.toggle('squared')));
};
$('play').onclick = play;
$('save').onclick = save;
$('about').onclick = () => {
  stop();
  $('guide').showModal();
};
$('guide').onclick = event => {
  const box = $('guide').getBoundingClientRect();
  if (event.clientX < box.left || event.clientX > box.right ||
      event.clientY < box.top || event.clientY > box.bottom) $('guide').close();
};

const logo = $('brand');
logo.replaceChildren();
Array.from('ゆらぎかな').forEach((c,i) => addLetter(logo,c,128+i*900,'translate('+(109*i)+' 0)',
  {care:.65,pressure:.93,variation:.42,style:'guide'}));
const comparison = svg('svg',{viewBox:'0 0 436 109',fill:ink});
for (let i = 0; i < 4; i++) addLetter(comparison,'あ',136+i*1657,'translate('+i*109+' 0)',
  {care:.35,pressure:.45,variation:.96});
$('compare').append(comparison);

readText();
new ResizeObserver(render).observe(paper);
