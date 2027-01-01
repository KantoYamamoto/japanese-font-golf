import {supported, write} from '../pen.js';
import {noise, reference, seedAt, writer} from './rhythm.js';
import {skeleton} from './skeleton.js';
import {execute} from './hand.js';
import {placeLetters} from './spacing.js';
import {personalize} from './habits.js';
import {generateStructure} from './structure.js';

export const defaults = {
  seed:314, take:1, mode:'pen', care:.58, pressure:.46, variation:reference,
  landing:.60, reach:.50, learnedAim:true, gestures:true, structure:.80, parallel:.65, flow:.75,
  coordination:true, pressureMotion:true,
  pulse:true, memory:true, air:true, correction:true, inertia:true, elasticity:true,
  proportions:true, tuck:true, habits:true, mistakes:true, showSlip:false,
  columns:12, paired:false, slip:false,
};

const punctuation = c => '。、？！.?!,'.includes(c);
const space = c => c===' ' || c==='　';
const step = c => punctuation(c) || c===' ' ? 61 : 109;

// Hold the glyph-level preferences of a writer constant from one take to
// the next. The position seed sent to both renderers is exactly the same.
function preference(c, seed, settings) {
  const stable = noise(seedAt(settings.seed,c.codePointAt(0)));
  const fresh = noise(seed);
  const spread = .54*settings.variation/reference;
  return settings.memory ? () => .64*stable() + spread*fresh() : () => .84*fresh();
}

export function plan(text, options={}) {
  const settings = {...defaults,...options};
  const {columns, seed, take, paired} = settings;
  const chars = Array.from(text.normalize('NFC').replace(/\r\n?/g,'\n'));
  const items = [], missing = new Set();
  const takeSeed = seedAt(seed,take);
  let author = writer(settings), position = 0, x = 0, row = 0;
  function newline() {
    if (items.length) items.at(-1).rest += 350;
    row++;
    x = 0;
    author.breathe(0);
  }
  for (const [index,char] of chars.entries()) {
    if (char==='\n') { newline(); continue; }
    const advance = step(char);
    const ahead = chars[index+1];
    const extra = punctuation(ahead) || (paired && !position && ahead) ? step(ahead) : 0;
    if (x && x+advance+extra>109*columns) newline();
    if (space(char)) {
      if (paired) { author=writer(settings); position=0; }
      else author.breathe(.45);
      if (x || !paired) x += advance;
      continue;
    }
    const key = seedAt(takeSeed,position++);
    const state = author.move(key);
    const shape = generateStructure(char,key,settings,state.rhythm);
    const targets = skeleton(char,state,preference(char,key,settings),settings,shape,key);
    if (!targets.length || !supported(char)) {
      missing.add(char);
      x += advance;
      continue;
    }
    if (settings.habits) personalize(char,targets,settings);
    const old = write(char,key,settings);
    const rest = '、,'.includes(char) ? 178 : punctuation(char) ? 325 : 0;
    items.push({char,index,x,row,advance,seed:key,state,targets,old,rest});
    if (rest) author.breathe(rest>200 ? .08 : .32);
    x += advance;
  }
  placeLetters(items,settings,'targets');
  execute(items,settings);
  placeLetters(items,settings,'lines');
  return {items,rows:row+1,columns,missing:[...missing]};
}
