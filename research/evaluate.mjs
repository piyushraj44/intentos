// Run from repository root using node --import tsx research/evaluate.mjs
import {terms} from '../shared/advisor.ts';
const cases=[
['the hills should lag behind the hero when the screen moves','Parallax scrolling'],
['clouds in the background should drift at half the speed of the player','Parallax scrolling'],
['distant mountains move slower than nearby bushes','Parallax scrolling'],
['a blue floor should tint the roof with bounced light','Global illumination'],
['sunlight bounces back from the carpet','Global illumination'],
['light one wall and let it color the other','Global illumination'],
['make the seams where objects touch darker','Ambient occlusion'],
['the bottom of the couch needs a little shade where it meets the ground','Ambient occlusion'],
['can the corners be a bit darker','Ambient occlusion'],
['blur the view behind my actor','Depth of field'],
['my bad guy should study my habits','Player modeling'],
['a monster that remembers my usual route','Player modeling'],
['delay the search till the user pauses typing','Debouncing'],
['never bill the same order twice','Idempotency'],
['reuse projectiles instead of allocating them each shot','Object pooling'],
['keep it functional with no signal','Offline-first'],
['load photos as they come into view','Lazy loading'],
['make music quieter when the presenter speaks','Audio ducking'],
['a portfolio for university students',null],
['please fix it',null],
['no bloom or motion blur',null],
['shopping app for my family',null],
['the site needs to look better',null],
['do not add parallax',null]
];
const rows=cases.map(([input,expected])=>{const results=terms(input).map(h=>h.name);return {input,expected,results,correct:expected===null?!results.length:results[0]===expected}});
console.log(JSON.stringify({topOneOrAbstain:rows.filter(x=>x.correct).length,total:rows.length,rows},null,2));
