import {installKanji} from '../kanji.js';
import {plan} from './plan.js';
import {draw, download, crops} from './paper.js';
import {showGestures} from './gesture-view.js';

const $ = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const editor = $('#text'), level = $('#progress'), play = $('#playback');
const seed = $('#seed'), take = $('#take'), dialog = $('#detail');
const layers = $('#overlay'), ref = $('#reference .art'), trial = $('#trial .art');
const sampleButtons = all('[data-sample]');
const structureSample = $('#structureSample');
const parallelSample = $('#parallelSample');
const gestureSample = $('#gestureSample');
const writerSample = $('#writerSample');
const baseline = $('#baseline'), blind = $('#blindTest');
const method = $('#method');
const methodName = raw => raw ? '実筆の補間' : '画の連動';
let sample = sampleButtons[0], autoBaseline = false;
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
    showSlip:sample===$('#lapse'), raw:method.value==='raw',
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
  if (sample?.hasAttribute('data-single-line')) return Array.from(sample.dataset.sample).length;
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
  const flow = '筆の流れ '+$('#flow').value;
  let upper = '前の試作版', lower = methodName(options.raw);
  let description = '筆の流れ 0', detail = flow, short;
  if (sample===structureSample) {
    upper = '字形の変化 0';
    short = $('#structure').value;
    lower = '字形の変化 '+short;
    description = detail = '試作版';
  } else if (baseline.value==='steady') {
    upper = '揺れの強さ 0';
    short = $('#variation').value;
    lower = '揺れの強さ '+short;
    description = detail = methodName(options.raw);
  } else if (baseline.value==='prior') {
    upper = '調整前';
    lower = '調整後';
    description = detail = methodName(options.raw);
  } else if (baseline.value==='stroke') {
    upper = '一画ずつ伸縮';
    lower = page.items.some(item=>item.lines.some(line=>line.cuts)) ? '区間ごとに伸縮' : upper;
    description = detail = '長さのずれ '+$('#reach').value;
  } else if (baseline.value==='uniform') {
    upper = '字ごとの調整なし';
    lower = options.learnedAim ? '字ごとの調整あり' : upper;
    description = flow;
  } else if (baseline.value==='reach') {
    upper = '長さのずれ 0';
    short = $('#reach').value;
    lower = '長さのずれ '+short;
    description = flow;
  } else if (baseline.value==='straight') {
    upper = '平行線のずれなし';
    short = $('#parallel').value;
    lower = '平行線のずれ '+short;
    description = flow;
  } else if (baseline.value==='other') {
    upper = methodName(!options.raw);
    description = flow;
  } else if (!control) {
    upper = '従来版';
    description = '一文字ずつ生成';
  }
  $('#reference h2').textContent = upper;
  $('#trial h2').textContent = lower;
  $('#reference .paperHead span').textContent = merged ? '＋ '+(short??lower) : description;
  $('#trial .paperHead span').textContent = detail;
  ref.replaceChildren(before.svg);
  trial.replaceChildren();
  (merged ? ref : trial).append(after.svg);
}

function showWriters() {
  const study = $('#writerStudy');
  study.hidden = sample!==writerSample;
  if (study.hidden) return;
  const {seed:author,take:round} = options;
  const comparisons = [
    [author,round], [author,round%Number(take.max)+1], [author%Number(seed.max)+1,round],
  ];
  const title = document.createElement('h2');
  title.textContent = '同じ文の「あ」「て」「い」';
  study.replaceChildren(title);
  for (const [i,[id,n]] of comparisons.entries()) {
    const source = i ? plan(editor.value,{...options,seed:id,take:n}) : page;
    const items = source.items.filter(item=>'あてい'.includes(item.char))
      .map((item,index)=>({...item,row:0,x:index*109}));
    const figure = document.createElement('figure');
    const label = document.createElement('figcaption');
    const count = document.createElement('span');
    count.textContent = n+'回目';
    label.append('書き手 '+id,count);
    const {svg} = draw({items,columns:3,rows:1},true,{interactive:false,aligned:true});
    svg.setAttribute('aria-label','あ、て、い');
    figure.append(label,svg);
    study.append(figure);
  }
}

function inspect() {
  showWriters();
  const motion = $('#gestureStudy');
  if (sample===gestureSample) showGestures(motion,page);
  else motion.hidden = true;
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
    const end = baseline.value==='reach';
    const reference = end ? control : plan(editor.value,{...options,landing:0});
    const point = end ? -1 : 0;
    const chord = line=>Math.hypot(line.at(-1).x-line[0].x,line.at(-1).y-line[0].y);
    let size = 16;
    const variants = page.items[0].lines.map((line,k)=>{
      const base = reference.items[0].lines[k];
      const a = base.at(point), b = line.at(point);
      size = Math.max(size,2.5*Math.hypot(a.x-b.x,a.y-b.y)+6);
      const change = (100*(chord(line)/chord(base)-1)).toFixed(1);
      const label = (k+1)+'画目'+(end ? '　'+(change>0 ? '+' : '')+change+'%' : '');
      return [label,[line],a,b];
    });
    crops(probe,end ? '「三」の終点を拡大' : '「三」の書き始めを拡大',variants,null,size);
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

function controlFor(settings) {
  if (sample===structureSample) return plan(editor.value,{...settings,structure:0});
  if (baseline.value==='steady') return plan(editor.value,{...settings,variation:0});
  if (baseline.value==='prior') return plan(editor.value,{...settings,coordination:false,pressureMotion:false});
  if (baseline.value==='previous') return plan(editor.value,{...settings,flow:0});
  if (baseline.value==='stroke') return plan(editor.value,{...settings,gestures:false});
  if (baseline.value==='reach') return plan(editor.value,{...settings,reach:0});
  if (baseline.value==='uniform') return plan(editor.value,{...settings,learnedAim:false});
  if (baseline.value==='straight') return plan(editor.value,{...settings,parallel:0});
  if (baseline.value==='other') return plan(editor.value,{...settings,raw:!settings.raw});
  return null;
}

// Compare complete ink paths and their unmerged positions. Guide paths,
// transparent hit boxes and the current playback position are irrelevant.
function sameInk() {
  const upper = control || page;
  if (page.items.some((item,i)=>item.inkX!==(control ? upper.items[i].inkX : upper.items[i].x))) return false;
  const a = before.svg.querySelectorAll('[data-glyph] path');
  const b = after.svg.querySelectorAll('[data-glyph] path');
  return a.length===b.length && [...a].every((path,i)=>path.isEqualNode(b[i]));
}

function comparisonHint() {
  const other = baseline.value==='other', straight = baseline.value==='straight';
  const levels = [];
  if (!options.variation) levels.push('「揺れの強さ」');
  if (!options.flow && !['reach','steady'].includes(baseline.value)) levels.push('「筆の流れ」');
  if (['reach','stroke'].includes(baseline.value) && !options.reach) levels.push('「運筆の長さのずれ」');
  if (other && !options.structure) levels.push('「字形の変化」');
  if (straight && !options.parallel) levels.push('「平行線のずれ」');
  let tip = levels.length ? levels.join('と')+'を上げてください。' : '';
  if (baseline.value==='prior' && !tip) {
    tip = '「実筆の筆圧変化」をオンにするか、「画の連動」で「画の組み合わせを補正」をオンにしてひらがなを比べてください。';
  }
  if (baseline.value==='stroke') {
    if (!options.learnedAim) tip += '「字ごとの揺れ方」をオンにしてください。';
    if (!options.gestures) tip += '「区間ごとの運筆」をオンにしてください。';
    if (!tip) tip = '折り返しや輪のある例文「れ・る」で比べてください。';
  }
  if (baseline.value==='uniform') {
    if (!options.learnedAim) tip += '「字ごとの揺れ方」をオンにしてください。';
    if (!/[ぁ-ゖ\p{Unified_Ideograph}]/u.test(editor.value)) tip += 'ひらがなや漢字で比べてください。';
  }
  if (other && !/[ぁ-ゖ]/u.test(editor.value)) tip += '方式の違いはひらがなに出ます。例文「あの日」で比べられます。';
  if (straight && sample!==parallelSample) tip += '「三」や「目」など、平行な画がある字で比べてください。';
  return '二つの見本が同じです。'+(tip || '「書き直す」で別の回を試してください。');
}

function render() {
  if (!ready) return;
  playback(false);
  options = read();
  seenTakes.add(options.take);
  page = plan(editor.value,options);
  const equal = sample===structureSample;
  $('#comparison').hidden = equal;
  control = controlFor(options);
  const unavailable = page.missing.length>0, blank = !page.items.length;
  $('#status').textContent = unavailable ? '未対応の文字があります（'+page.missing.join(' ')+'）。このままでは保存できません。' :
    blank ? '文字を入力すると筆跡が表示されます。' : '';
  $('#status').hidden = !unavailable && !blank;
  for (const button of sampleButtons) button.setAttribute('aria-pressed',String(sample===button));
  const hint = $('#hint');
  hint.textContent = options.paired ? '各組の「あ」の条件は同じです。空筆を切り替えて、下の拡大図で払いを比べてください。' :
    sample===writerSample ? '下の拡大図で、同じ書き手の次の回と、別の書き手を比べてください。「あ」の縦画の傾きや「い」の左右の長さが手がかりです。' :
    !equal && baseline.value==='steady' ? '上段はこの書き手の基準の字です。「書き直す」を押すと下段だけが変わります。' :
    !equal && baseline.value==='prior' ? '上段は「画の組み合わせを補正」と「実筆の筆圧変化」をオフにしています。下段の設定を切り替えると効果を個別に比べられます。' :
    sample===$('#starts') && baseline.value==='reach' ? '「三」の各画で、十字はずれ0の終点、赤い点は今の終点です。数字はずれ0と比べた始点から終点までの直線距離の変化です。' :
    !equal && baseline.value==='uniform' ? '下段では、字や画に合わせて書き始めの位置と一画の長さの揺れ方を変えます。「重ねる」で差を比べてください。' :
    !equal && baseline.value==='reach' ? '上段は「運筆の長さのずれ」を0に固定しています。「重ねる」で線の長さを比べてください。' :
    !equal && baseline.value==='stroke' ? '「運筆の長さのずれ」を動かして、折り返しの位置や輪の大きさを比べてください。「重ねる」と違いが見やすくなります。' :
    sample===parallelSample ? '「三」の横画の開きや、「目」の左右で変わる間隔を比べてください。「平行線のずれ」で大きさを変えられます。' :
    equal ? '同じ書き手の字を等間隔で比べます。「あ」「の」の輪、「木」の交点、「日」の横画に注目してみてください。' :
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
  const aligned = equal || merged;
  const grid = options.tuck && !aligned ? 'ruled' : true;
  before = control ? draw(control,true,{aligned,grid}) : draw(page,false);
  after = draw(page,true,{grid:!merged && grid,aligned});
  mount();
  duration = Math.max(before.end,after.end);
  seek(duration);
  for (const node of [play,level,layers,$('#again'),$('#zoom')]) node.disabled = blank;
  $('#save').disabled = blank || unavailable;
  const identical = !equal && !blank && !unavailable && sameInk();
  $('#blind').disabled = blank || unavailable || identical;
  if (identical) {
    hint.hidden = false;
    hint.textContent = comparisonHint();
  }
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

// Keep the history after closing the dialog, including labeled takes from
// the main page. Start over only after using the full range of take numbers.
const seenTakes = new Set();
function compareBlind() {
  playback(false);
  const max = Number(take.max);
  if (seenTakes.size>=max) seenTakes.clear();
  let testTake = options.take;
  do { testTake = testTake%max+1; } while (seenTakes.has(testTake));
  seenTakes.add(testTake);
  const settings = {...options,take:testTake};
  const test = plan(editor.value,settings);
  const comparison = controlFor(settings);
  const candidates = [[$('#reference h2').textContent,comparison||test,!!comparison],
    [$('#trial h2').textContent,test,true]];
  if (Math.random()<.5) candidates.reverse();
  const labels = [];
  $('#testInfo').textContent = '書き手 '+settings.seed+'　'+testTake+' 回目　順番はランダムです。';
  $('#choices').replaceChildren(...candidates.map(([name,source,trial],i)=>{
    const figure = document.createElement('figure'), title = document.createElement('figcaption');
    title.textContent = i ? 'B' : 'A';
    labels.push([title,name]);
    figure.append(title,draw(source,trial,{interactive:false,grid:'ruled'}).svg);
    return figure;
  }));
  const [a,b] = all('#choices svg');
  if (a.isEqualNode(b)) {
    blind.close();
    $('#hint').hidden = false;
    $('#hint').textContent = 'この回は二つの見本が同じになりました。もう一度「'+$('#blind').textContent+'」を押すと次の回を試せます。';
    return;
  }
  const reveal = $('#reveal');
  reveal.disabled = false;
  reveal.onclick = () => {
    for (const [title,name] of labels) title.textContent += '　'+name;
    reveal.disabled = true;
  };
  if (!blind.open) blind.showModal();
  blind.scrollTop = 0;
}

function selectSample(button) {
  if (autoBaseline) baseline.value = 'previous';
  sample = button;
  autoBaseline = button===parallelSample || button===gestureSample || button===writerSample;
  if (autoBaseline) baseline.value = button===parallelSample ? 'straight' : button===gestureSample ? 'stroke' : 'prior';
}

function listen() {
  baseline.onchange = () => {autoBaseline = false; render();};
  $('#blind').onclick = $('#another').onclick = compareBlind;
  $('#closeTest').onclick = () => blind.close();
  const nextTake = () => {take.value = number(take)%9999+1;};
  editor.addEventListener('input',event=>{
    // Starting a fresh sheet after erasing a handwritten draft is another
    // take. Appending text, IME previews and playback keep their seeds.
    if (!sample && !event.isComposing && !editor.value && page?.items.length) nextTake();
    selectSample(null);
    if (!event.isComposing) render();
  });
  editor.addEventListener('compositionend',render);
  for (const button of all('[data-care]')) button.onclick = () => {
    $('#care').value = button.dataset.care;
    render();
  };
  for (const button of sampleButtons) button.onclick = () => {
    selectSample(button);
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
    method.value = 'joint';
    baseline.value = 'previous';
    selectSample(sample);
    for (const input of all('aside input,#seed,#take')) {
      if (input.type==='radio' || input.type==='checkbox') input.checked = input.defaultChecked;
      else input.value = input.defaultValue;
    }
    merged = false;
    render();
  };
  $('#save').onclick = () => download(page,options,sample===structureSample);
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
  // Existing bookmarks opened the three-tool view at this fragment.
  if (data && location.protocol!=='file:') {
    const openComparison = () => {
      if (location.hash==='#compare-all') location.replace('./compare.html#compare-all');
    };
    if (location.hash==='#compare-all') return openComparison();
    window.addEventListener('hashchange',openComparison);
  }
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
