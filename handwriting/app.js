import {kana, write, outline, supported, usesBank, isKanji} from './pen.js';
import {distanceAt} from './motion.js';
import {installKanji} from './kanji.js';

const $ = id => document.getElementById(id);
const paper = $('paper'), art = $('art'), input = $('text');
const sliders = Array.from(document.querySelectorAll('input[type="range"]'));
const inks = [
  ['藍色','#2345a4'], ['墨色','#23252b'], ['朱色','#c94932'],
  ['深緑','#176c5d'], ['すみれ色','#7955a0'],
];
const modes = {pen:'硬筆', brush:'毛筆', quick:'速書き'};
const modeInputs = document.querySelectorAll('input[name="mode"]');
let comparing = location.hash === '#compare-all';
const penSample = '永　水　木';
const cornerSample = '山　七　九';
const examples = [
  input.value, 'あああああ\nあああああ', cornerSample, '木々の間を\n風がぬける。', '春の海\nひねもすのたり\nのたりかな',
  '雨上がりの\n虹を見た。', 'ふわふわの\nわたあめ。',
];
const svgNS = 'http://www.w3.org/2000/svg';
const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
const letters = [];
let ink = inks[0][1], sample = 0;
const zoom = {single:null, comparison:null};
const view = () => comparing ? 'comparison' : 'single';
let bankStatus = 'loading';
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
  const pending = missing.length && bankStatus === 'loading';
  $('warning').textContent = !missing.length || pending ? ''
    : bankStatus === 'failed' ? '漢字データを読み込めませんでした。ページを再読み込みしてください。'
    : '未対応の文字「' + missing.join('') + '」を変更すると保存できます。';
  $('empty').hidden = !!pending || next.some(c => supported(c) && c.trim());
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
  const values = {style: currentStyle(), mode: document.querySelector('input[name=mode]:checked').value};
  for (const slider of sliders) {
    const label = slider.value + '%';
    document.querySelector('output[for="' + slider.id + '"]').textContent = label;
    slider.style.setProperty('--pos',label);
    slider.setAttribute('aria-valuetext',label);
    values[slider.id] = Number(slider.value)/100;
  }
  return values;
}

function isDemo() {
  return input.value === penSample || input.value === cornerSample;
}

function advance(char) {
  if (char === '　' && isDemo()) return .26;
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
  for (const [index,line] of strokes.entries()) {
    const path = svg('path',{d:outline(line),'data-ending':line.ending});
    group.append(path);
    if (timeline) timeline.push({path, line, number:index+1});
  }
  parent.append(group);
}

// Each row uses a common grid across modes, so a letter stays aligned
// when the pressure, style, or mode changes.
function render() {
  stop();
  const settings = brush();
  const width = paper.clientWidth;
  const gutter = comparing ? (width < 500 ? 53 : 80) : 0;
  const writingWidth = width - gutter;
  const all = letters.length === kana.length && letters.every((x,i) => x.char === kana[i]);
  const natural = layout(Infinity);
  const columns = Math.min(8, Math.max(5.75,...natural.map(row => row.width)));
  const blockRows = Math.min(3, natural.length);
  const auto = comparing
    ? Math.min(writingWidth / (isDemo() ? 4.2 : all ? 10.9 : columns+.8),
        (paper.clientHeight-18) / (3 * (1.18*blockRows + .35)))
    : isDemo() ? Math.min(width/4.2, paper.clientHeight/1.8)
    : all ? Math.min(width/10.9, paper.clientHeight/6.9)
    : Math.min(118, width/(columns+.8), paper.clientHeight/(natural.length === 3 ? 4.4 : 3.45));
  const max = Math.min(320, Math.floor(writingWidth/1.2));
  size = Math.min(max, zoom[view()] ?? Math.max(20, Math.floor(auto)));
  $('size').textContent = size + 'px';
  $('larger').disabled = size >= max;
  $('smaller').disabled = size <= 20;

  $('compare-toggle').setAttribute('aria-pressed',String(comparing));
  $('compare-toggle').querySelector('span').textContent = comparing ? '1種に戻す' : '3種を比較';
  document.querySelector('.mode-bar').classList.toggle('comparing',comparing);
  const visible = comparing ? Object.keys(modes) : [settings.mode];
  const rows = layout(Math.max(1,writingWidth/size - (size > writingWidth/2 ? .15 : .62)));
  const lineHeight = size * (comparing ? 1.18 : 1.32);
  // Long paragraphs alternate one line at a time to keep all styles nearby.
  const interleave = comparing && rows.length > 3;
  const pad = size * (comparing ? .35 : .26);
  const blockHeight = (interleave ? 1 : rows.length)*lineHeight + pad;
  const height = Math.ceil(blockHeight * visible.length * (interleave ? rows.length : 1));
  sheet = svg('svg',{viewBox:'0 0 ' + width + ' ' + height, width, height, role:'img',
    'aria-label':visible.map(m=>modes[m]).join('・')+'　'+input.value, fill:ink});
  tracks = [];
  visible.forEach((mode,slot) => {
    const group = svg('g',{'data-mode':mode});
    sheet.append(group);
    rows.forEach((row,rowIndex) => {
      const top = (slot + (interleave ? rowIndex*visible.length : 0))*blockHeight;
      if (comparing && (!rowIndex || interleave) && $('empty').hidden) {
        const label = svg('text',{x:gutter/2+3, y:top + blockHeight/2,
          'text-anchor':'middle','dominant-baseline':'central','font-size':width<500?11:13,
          'font-family':'system-ui,sans-serif','font-weight':600, fill:'#566582'});
        label.textContent = modes[mode];
        group.append(label);
        if (top) group.append(svg('line',{x1:10,x2:width-10,y1:top,y2:top,
          stroke:slot ? '#c6cede' : '#9aa8be','stroke-dasharray':slot ? '3 4' : 'none'}));
      }
      const left = gutter + (writingWidth-row.width*size)/2;
      const y = top + (interleave ? 0 : rowIndex*lineHeight) + (pad + lineHeight-size)/2;
      for (const {char,seed,x,index} of row.letters) {
        const first = tracks.length;
        const transform = 'translate('+(left+x*size)+' '+y+') scale('+(size/109)+')';
        addLetter(group,char,seed,transform,{...settings,mode},comparing ? null : tracks);
        for (let j = first; j < tracks.length; j++) Object.assign(tracks[j],{index,y});
      }
    });
  });
  art.replaceChildren(sheet);
  const waiting = bankStatus === 'loading' && letters.some(l => !supported(l.char));
  $('play').disabled = waiting || comparing || !tracks.length;
  $('rewrite').disabled = waiting || !$('empty').hidden || !settings.variation;
  $('notice').textContent = waiting ? '漢字の筆順を読み込んでいます…'
    : comparing ? '書き方をひとつ選ぶと再生できます。'
    : settings.variation ? '' : '揺れが0のときは、毎回同じ形になります。';
}

function stop() {
  if (!playback) return;
  cancelAnimationFrame(playback);
  playback = null;
  $('notice').textContent = $('notice').dataset.idle;
  for (const {path,line} of tracks) {
    path.removeAttribute('visibility');
    path.setAttribute('d',outline(line));
  }
  $('play').querySelector('use').setAttribute('href','#start');
  $('play').querySelector('span').textContent = '書き順を再生';
}

function play() {
  if (playback) return stop();
  $('notice').dataset.idle = $('notice').textContent;
  $('play').querySelector('use').setAttribute('href','#stop');
  $('play').querySelector('span').textContent = '再生を停止';
  paper.scrollTop = 0;
  for (const {path} of tracks) path.setAttribute('visibility','hidden');
  let i = 0, start = performance.now();
  function frame(time) {
    const {path,line,number} = tracks[i];
    const elapsed = time - start;
    if (elapsed >= 0) {
      if (path.hasAttribute('visibility')) {
        $('notice').textContent = path.parentNode.dataset.letter + '　' + number + '画目 · ' + line.ending;
        const rect = path.getBoundingClientRect(), box = paper.getBoundingClientRect();
        if (rect.bottom > box.bottom - 8 || rect.top < box.top) {
          paper.scrollTop += rect.top - box.top - size*.3;
        }
        path.removeAttribute('visibility');
      }
      path.setAttribute('d',outline(line, distanceAt(line,elapsed)));
      if (elapsed >= line.at(-1).time) {
        if (++i === tracks.length) return stop();
        start = time + (tracks[i].path.parentNode === path.parentNode ? line.pause : line.gap);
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
  const hand = currentStyle() === 'hand';
  const credits = ['ゆらぎかな · Modified geometry, variable pen pressure and filled outlines.'];
  if (hand && letters.some(l => /[ぁ-ゔ]/u.test(l.char) && !usesBank(l.char))) {
    credits.push('Shape model trained on Handwritten Stroke LOD © Wataru Naotsuka and contributors, https://strokelod.watneru.com/export · CC BY 4.0 https://creativecommons.org/licenses/by/4.0/');
  }
  if (hand && letters.some(l => isKanji(l.char))) {
    credits.push('Kanji deformation model trained on tomoe_data by Hiroyuki Komatsu, available at https://github.com/hiroyuki-komatsu/tomoe_data/ · CC BY 4.0 https://creativecommons.org/licenses/by/4.0/');
  }
  if (!hand || letters.some(l => usesBank(l.char))) {
    credits.push('Adapted strokes from KanjiVG © Ulrich Apel, https://kanjivg.tagaini.net/ · CC BY-SA 3.0 https://creativecommons.org/licenses/by-sa/3.0/');
  }
  meta.textContent = credits.join('\n');
  copy.prepend(meta);
  const data = new XMLSerializer().serializeToString(copy);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data],{type:'image/svg+xml;charset=utf-8'}));
  a.download = comparing ? 'ゆらぎかな-比較.svg' : 'ゆらぎかな.svg';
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
function showComparison(show) {
  comparing = show;
  if (show || location.hash === '#compare-all') {
    const anchor = show ? '#compare-all' : '';
    history.replaceState(null, '', location.pathname + location.search + anchor);
  }
  paper.scrollTop = 0;
  render();
}

for (const option of modeInputs) {
  // Click on the already-selected mode also exits the comparison.
  option.onclick = () => showComparison(false);
  const demo = option.nextElementSibling.querySelector('svg');
  addLetter(demo,'あ',123,'translate(0 0)',{care:.58, pressure:.51, variation:0, mode:option.value});
}
$('compare-toggle').onclick = () => showComparison(!comparing);
window.addEventListener('hashchange', () => showComparison(location.hash === '#compare-all'));
$('rewrite').onclick = () => {
  for (const letter of letters) letter.seed = randomSeed();
  render();
};
$('kanji').onclick = () => {
  input.value = penSample;
  zoom.single = zoom.comparison = null;
  readText();
};
$('all').onclick = () => {
  input.value = kana.join('');
  zoom.single = zoom.comparison = null;
  readText();
};
$('example').onclick = () => {
  sample = (sample+1)%examples.length;
  input.value = examples[sample];
  zoom.single = zoom.comparison = null;
  readText();
};
$('defaults').onclick = () => {
  for (const slider of sliders) slider.value = slider.defaultValue;
  document.querySelector('input[value="hand"]').checked = true;
  document.querySelector('input[value="pen"]').checked = true;
  color(inks[0][1]);
  zoom.single = zoom.comparison = null;
  showComparison(false);
};
$('smaller').onclick = () => { zoom[view()] = Math.max(20,Math.round(size/1.25)); render(); };
$('larger').onclick = () => { zoom[view()] = Math.round(size*1.25); render(); };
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

// Reading the whole bank once keeps the input private. No per-character requests.
async function loadBank() {
  try {
    const response = await fetch(new URL('./kanji.bin', import.meta.url));
    if (!response.ok) throw Error('Missing stroke data');
    installKanji(await response.arrayBuffer());
    bankStatus = 'ready';
  } catch {
    bankStatus = 'failed';
  }
  if (letters.some(l => usesBank(l.char) || !supported(l.char))) readText();
}

readText();
loadBank();
new ResizeObserver(render).observe(paper);
