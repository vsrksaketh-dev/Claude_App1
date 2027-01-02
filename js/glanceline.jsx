// Today's one quiet line of weather, and a second only if you keep clocks or watch a rate. The data is js/glance.js; off in Settings.
import { h } from 'preact';
import { S } from './core.js';
import { glance } from './glance.js';

export function Glance() {
  if (S.showGlance === false) return null;
  const g = glance(), w = g.w;
  if (!w && !g.clocks.length && !g.rate) return null;
  return (
    <section class="glance" aria-label="Weather and clocks">
      {w ? <div class="wx"><b class="deg">{Math.round(w.t)}°</b><span>{g.sky}</span><span>H {Math.round(w.hi)}° L {Math.round(w.lo)}°</span>{w.rain >= 40 ? <span>rain {w.rain}%</span> : null}{g.aqi != null ? <span class={g.aqi > 150 ? 'late' : ''} title={g.air}>AQI {Math.round(g.aqi)}</span> : null}</div> : null}
      {g.clocks.length || g.rate ? <div class="clocks">{g.clocks.map(k => <span key={k.id} class="clk">{k.name} <b>{k.t}</b>{k.note ? <small> {k.note}</small> : null}</span>)}{g.rate ? <span class="rate">{g.rate}</span> : null}</div> : null}
    </section>
  );
}
