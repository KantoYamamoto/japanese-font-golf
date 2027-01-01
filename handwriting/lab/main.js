import {installKanji} from '../kanji.js';
import {plan} from './plan.js';
import {draw, download, crops} from './paper.js';

const $ = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const editor = $('#text'), level = $('#progress'), play = $('#playback');
const seed = $('#seed'), take = $('#take'), dialog = $('#detail');
const layers = $('#overlay'), ref = $('#reference .art'), trial = $('#trial .art');
const sampleButtons = all('[data-sample]');
const structureSample = $('#structureSample');
let sample = sampleButtons[0];
let page, control, options, before, after, active = 0, merged = false;
let elapsed = 0, duration = 0, frame, started;
let ready = false;

function fill(input) {
  input.style.setProperty('--pct', input.value / (input.max||100)*100+'%');
}

function number(input) {
  const v = Math.round(input.valueAsNumber||1);
  return Math.min(Number(input.max),Math.max(1,v));
}

function read() {
  const settings = {
    seed:number(seed), take:number(take), mode:$('[name=mode]:checked').value,
    columns:columns(), paired:sample===$('#pair'), slip:sample===$('#tree'),
    showSlip:sample===$('#lapse'),
  };
  for (const input of all('.sliders input')) {
    settings[input.id] = Number(input.value)/100;
    input.previousElementSibling.value = input.value;
    fill(input);
  }
  for (const input of all('aside input[type=checkbox]')) settings[input.id] = input.checked;
  return settings;
}

function columns() {
  const width = $('#work').clientWidth;
  if (sample===structureSample) return width<610 ? 5 : 10;
  return width<480 ? 5 : width<610 ? 7 : 10;
}

function seek(ms) {
  elapsed = Math.min(ms,duration);
  before.seek(elapsed);
  after.seek(elapsed);
  level.value = duration ? Math.round(elapsed/duration*1000) : 0;
  fill(level);
}

function playback(playing) {
  cancelAnimationFrame(frame);
  frame = 0;
  if (playing) {
    if (elapsed>=duration) seek(0);
    started = performance.now();
    frame = requestAnimationFrame(tick);
  }
  play.querySelector('use').setAttribute('href',playing ? '#pause' : '#play');
  play.querySelector('span').textContent = playing ? '停止' : '再生';
}

function tick(now) {
  seek(elapsed+Math.max(0,now-started)*Number($('#speed').value));
  started = now;
  if (elapsed<duration) frame = requestAnimationFrame(tick);
  else playback(false);
}

function mount() {
  $('.paper').classList.toggle('merge',merged);
  layers.setAttribute('aria-pressed',String(merged));
  const label = control ? '字形の変化 '+$('#structure').value : '試作版';
  $('#reference h2').textContent = control ? '字形の変化 0' : '従来版';
  $('#trial h2').textContent = label;
  const right = control ? $('#structure').value : label;
  $('#reference .paperHead span').textContent = merged ? '＋ '+right : control ? '試作版' : '一文字ずつ生成';
  $('#trial .paperHead span').textContent = control ? '試作版' : 'ひと続きの運筆';
  ref.replaceChildren(before.svg);
  trial.replaceChildren();
  (merged ? ref : trial).append(after.svg);
}

function inspect() {
  const study = $('#careStudy');
  study.hidden = sample!==$('#careSample');
  if (!study.hidden) for (const button of all('[data-care]')) {
    const care = Number(button.dataset.care)/100;
    const preview = options.care===care ? page : plan(editor.value,{...options,care});
    // Keep the surrounding text for motion planning, then align the three
    // specimens on a common grid so spacing can't mask an angled stroke.
    const items = preview.items.filter(item=>'三日川'.includes(item.char))
      .map((item,i)=>({...item,row:0,x:i*109}));
    const {svg} = draw({items,columns:items.length,rows:1},true,
      {interactive:false,aligned:true,tips:true});
    svg.setAttribute('aria-hidden','true');
    button.setAttribute('aria-pressed',String(options.care===care));
    button.replaceChildren('丁寧さ '+button.dataset.care,svg);
  }
  const probe = $('#probe');
  probe.hidden = false;
  if (sample===$('#habit')) {
    const pair = ['癖なし','癖あり'].map((label,i)=>{
      const first = plan(editor.value,{...options,habits:!!i}).items[0];
      return [label,first.lines];
    });
    crops(probe,'「木」の右払いを比較',pair,{x:54.5,y:54.5},121);
  } else if (options.showSlip) {
    const normal = plan(editor.value,{...options,mistakes:false}).items[0];
    const changed = plan(editor.value,{...options,mistakes:true}).items[0];
    if (!changed.mistake) {
      probe.hidden = true;
      return;
    }
    const {index,point,kind} = changed.mistake;
    crops(probe,'「日」の'+(index+1)+'画目を拡大',
      [['書き損じなし',normal.lines],[kind,changed.lines]],normal.lines[index][point],30);
  } else if (sample===$('#starts')) {
    const control = plan(editor.value,{...options,landing:0}).items[0].lines;
    const variants = page.items[0].lines.map((line,k)=>
      [(k+1)+'画目',[line],control[k][0],line[0]]);
    crops(probe,'「三」の書き始めを拡大',variants,null,16);
  } else if (options.paired) {
    const variants = ['あい','あの','あ。'].map((caption,i)=>[caption, page.items[2*i].lines]);
    const tip = variants[0][1].at(-1).at(-1);
    crops(probe,'「あ」の払いを拡大',variants,tip,16);
  } else if (options.slip) {
    const variants = ['補正なし','補正あり'].map((caption,i)=>{
      const condition = {...options,correction:!!i};
      const lines = plan(editor.value,condition).items[0].lines;
      return [caption,lines];
    });
    const bar = variants[0][1][0];
    crops(probe,'最初の「木」の交点を拡大',variants,bar[Math.floor(bar.length/2)],34);
  } else {
    probe.hidden = true;
  }
}

function render() {
  if (!ready) return;
  playback(false);
  options = read();
  page = plan(editor.value,options);
  control = sample===structureSample ? plan(editor.value,{...options,structure:0}) : null;
  const unavailable = page.missing.length>0, blank = !page.items.length;
  $('#status').textContent = unavailable ? '未対応の文字があります（'+page.missing.join(' ')+'）。このままでは保存できません。' :
    blank ? '文字を入力すると筆跡が表示されます。' : '';
  $('#status').hidden = !unavailable && !blank;
  for (const button of sampleButtons) button.setAttribute('aria-pressed',String(sample===button));
  const hint = $('#hint');
  hint.textContent = options.paired ? '各組の「あ」の条件は同じです。空筆を切り替えて、下の拡大図で払いを比べてください。' :
    control ? '同じ書き手の字を等間隔で比べます。「あ」「の」の輪、「木」の交点、「日」の横画に注目してみてください。' :
    sample===$('#careSample') ? '「三」の角度と長さ、「日」の横画の間隔、「川」の書き始めを比べてください。見本を選ぶと、下の全文にもその丁寧さを使います。' :
    sample===$('#habit') ? '「書き直す」で癖を残したままもう一度書けます。書き手の番号を変えると、「木」の右払いや「き」の画の離れ方も変わります。' :
    options.showSlip ? '「日」の一画で書き損じの有無を比べられます。通常の文章では、たまに起こります。' :
    options.slip ? '試作版では、109単位四方の「木」の横画を右に3、下に2ずらしています。「書きながらの補正」を切り替えると、縦画と払いが動きます。' :
    sample===$('#starts') ? '下の拡大図では、十字が「書き始めのずれ」を0にした位置、赤い点が実際の始点です。書き直すと画ごとに動きます。' :
    sample===$('#repeat') ? '「揺れの記憶」を切り替えて、隣の字との太さや大きさの関係を比べてください。' : '';
  hint.hidden = !hint.textContent;
  inspect();
  if (options.showSlip && $('#probe').hidden) hint.textContent = '今の設定では書き損じが出ません。「揺れの強さ」を上げるか、書き直してみてください。';
  // The structure comparison uses equal cells to isolate the change in shape.
  before = control ? draw(control,true,{aligned:true}) : draw(page,false);
  const grid = options.tuck && !control ? 'ruled' : true;
  after = draw(page,true,{grid:!merged && grid,aligned:merged || !!control});
  mount();
  duration = Math.max(before.end,after.end);
  seek(duration);
  for (const node of [play,level,layers,$('#again'),$('#zoom')]) node.disabled = blank;
  $('#save').disabled = blank || unavailable;
  if (dialog.open) enlarge(active);
}

function enlarge(index) {
  active = (index+page.items.length)%page.items.length;
  const item = page.items[active];
  const big = $('#big');
  big.replaceChildren();
  for (const [source,isTrial,selector] of [[control||page,!!control,'#reference'],[page,true,'#trial']]) {
    const single = {items:[{...source.items[active],x:0,inkX:0,row:0}],columns:1,rows:1};
    const fig = document.createElement('figure');
    const title = document.createElement('h3');
    title.textContent = $(selector+' h2').textContent;
    fig.append(title,draw(single,isTrial,{interactive:false}).svg);
    big.append(fig);
  }
  $('#position').textContent = '「'+item.char+'」 '+(active+1)+' / '+page.items.length;
  $('#prev').disabled = $('#next').disabled = page.items.length===1;
  playback(false);
  if (!dialog.open) dialog.showModal();
}

function listen() {
  const nextTake = () => {take.value = number(take)%9999+1;};
  editor.addEventListener('input',event=>{
    // Starting a fresh sheet after erasing a handwritten draft is another
    // take. Appending text, IME previews and playback keep their seeds.
    if (!sample && !event.isComposing && !editor.value && page?.items.length) nextTake();
    sample = null;
    if (!event.isComposing) render();
  });
  editor.addEventListener('compositionend',render);
  for (const button of all('[data-care]')) button.onclick = () => {
    $('#care').value = button.dataset.care;
    render();
  };
  for (const button of sampleButtons) button.onclick = () => {
    sample = button;
    editor.value = button.dataset.sample;
    render();
  };
  $('#again').onclick = () => {nextTake(); render();};
  $('#shuffle').onclick = () => {
    seed.value = 1 + (number(seed) + Math.floor(Math.random()*999998))%999999;
    take.value = 1;
    render();
  };
  for (const input of [seed,take]) {
    input.onchange = () => {input.value = number(input); render();};
    input.onkeydown = e => {if (e.key==='Enter') input.blur();};
  }
  $('aside').oninput = render;
  $('#reset').onclick = () => {
    for (const input of all('aside input,#seed,#take')) {
      if (input.type==='radio' || input.type==='checkbox') input.checked = input.defaultChecked;
      else input.value = input.defaultValue;
    }
    merged = false;
    render();
  };
  $('#save').onclick = () => download(page,options,!!control);
  play.onclick = () => playback(!frame);
  level.oninput = () => { playback(false); seek(level.value*duration/1000); };
  layers.onclick = () => {
    merged = !merged;
    const prior = elapsed;
    render();
    seek(prior);
  };
  $('.paper').addEventListener('click',event=>{
    const group = event.target.closest('[data-glyph]');
    if (group) enlarge(Number(group.dataset.glyph));
  });
  $('#zoom').onclick = () => enlarge(0);
  $('#dismiss').onclick = () => dialog.close();
  $('#prev').onclick = () => enlarge(active-1);
  $('#next').onclick = () => enlarge(active+1);
  dialog.onkeydown = e => {
    if (e.key==='ArrowLeft' || e.key==='ArrowRight') enlarge(active+(e.key==='ArrowLeft' ? -1 : 1));
  };
  window.addEventListener('resize',()=>{ if (options.columns!==columns()) render(); });
}

async function start() {
  const data = $('#bank');
  if (data) installKanji(Uint8Array.from(atob(data.textContent),c=>c.charCodeAt(0)).buffer);
  else {
    const response = await fetch('../kanji.bin');
    if (!response.ok) throw Error('kanji.bin '+response.status);
    installKanji(await response.arrayBuffer());
  }
  ready = true;
  listen();
  render();
}

start().catch(error=>{
  console.error(error);
  $('#status').hidden = false;
  $('#status').textContent = '筆跡を読み込めませんでした。単体版のHTMLを開くか、ローカルサーバーから開いてください。';
});
