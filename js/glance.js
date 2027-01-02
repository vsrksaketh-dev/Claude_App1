// Today at a glance: the weather and air quality where you are, the time in the places you call, and the rupee rate for the currency you watch.
// All of it is free and needs no key (Open-Meteo for weather, air quality and place search; Frankfurter for the rate). Fetched at most every 30 minutes,
// kept in its own storage key, and hidden when there is nothing to show (offline with no copy). The place and the clocks are set in Settings.
import { S } from './core.js';
import { esc, uid } from './util.js';

const KEY = 'daily-driver-glance';
export const DEFAULT_PLACE = { name: 'Goa', lat: 15.4909, lon: 73.8278 };
export const ZONES = [['America/Sao_Paulo', 'Brazil (Sao Paulo)'], ['America/New_York', 'US East (New York)'], ['America/Chicago', 'US Central (Chicago)'], ['America/Denver', 'US Mountain (Denver)'], ['America/Los_Angeles', 'US West (Los Angeles)'], ['Europe/London', 'London'], ['Europe/Berlin', 'Central Europe (Berlin)'], ['Asia/Dubai', 'Dubai'], ['Asia/Singapore', 'Singapore'], ['Asia/Tokyo', 'Tokyo'], ['Australia/Sydney', 'Sydney']];
export const CURRENCIES = [['BRL', 'Brazilian real'], ['USD', 'US dollar'], ['EUR', 'Euro'], ['GBP', 'Pound'], ['AED', 'Dirham'], ['AUD', 'Australian dollar'], ['SGD', 'Singapore dollar'], ['JPY', 'Yen']];
const SYMBOL = { BRL: 'R$', USD: '$', EUR: '€', GBP: '£', AED: 'AED ', AUD: 'A$', SGD: 'S$', JPY: '¥' };
const WMO = c => c === 0 ? 'Clear' : c <= 2 ? 'Partly cloudy' : c === 3 ? 'Cloudy' : c <= 48 ? 'Fog' : c <= 57 ? 'Drizzle' : c <= 67 ? 'Rain' : c <= 77 ? 'Snow' : c <= 82 ? 'Showers' : c <= 86 ? 'Snow showers' : 'Thunderstorms';
const aqiText = v => v <= 50 ? 'Good' : v <= 100 ? 'Moderate' : v <= 150 ? 'Unhealthy for some' : v <= 200 ? 'Unhealthy' : 'Very unhealthy';
const place = () => S.place && S.place.lat != null ? S.place : DEFAULT_PLACE;

const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
const write = v => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* storage full */ } };
const get = async url => { const c = new AbortController(), t = setTimeout(() => c.abort(), 9000); try { const r = await fetch(url, { signal: c.signal }); if (!r.ok) throw new Error('bad'); return await r.json(); } finally { clearTimeout(t); } };

// Fetch fresh data when the copy is older than 30 minutes, or when the place or currency changed. Returns true if something new arrived.
export async function refreshGlance(force = false) {
  const p = place(), cur = S.watchCurrency || 'BRL', c = read(), sig = `${p.lat},${p.lon},${cur}`;
  if (!force && c && c.sig === sig && Date.now() - c.at < 30 * 6e4) return false;
  const next = { at: Date.now(), sig, weather: c && c.sig === sig ? c.weather : null, aqi: c && c.sig === sig ? c.aqi : null, rate: c && c.sig === sig ? c.rate : null };
  const jobs = [
    get(`https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}&current=temperature_2m,apparent_temperature,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=1`).then(j => { next.weather = { t: j.current.temperature_2m, feels: j.current.apparent_temperature, code: j.current.weather_code, hi: j.daily.temperature_2m_max[0], lo: j.daily.temperature_2m_min[0], rain: j.daily.precipitation_probability_max[0] }; }),
    get(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${p.lat}&longitude=${p.lon}&current=us_aqi`).then(j => { next.aqi = j.current.us_aqi; }),
    get(`https://api.frankfurter.app/latest?from=INR&to=${cur}`).then(j => { next.rate = j.rates[cur]; }),
  ];
  const res = await Promise.allSettled(jobs);
  if (res.every(r => r.status === 'rejected')) return false;
  write(next); return true;
}

// Look a place up by name (Settings). Resolves to { name, lat, lon } or null.
export async function findPlace(name) {
  const j = await get(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=1&language=en`);
  const r = j.results && j.results[0];
  return r ? { name: r.name + (r.admin1 && r.admin1 !== r.name ? ', ' + r.admin1 : ''), lat: r.latitude, lon: r.longitude } : null;
}
export const addClock = (name, tz) => { if (!name || !tz || (S.clocks = S.clocks || []).length >= 4) return; S.clocks.push({ id: uid(), name: name.slice(0, 30), tz }); };

const timeIn = tz => { const now = new Date(), o = { timeZone: tz }; const day = d => d.toLocaleDateString('en-CA', o), mine = now.toLocaleDateString('en-CA');
  const t = now.toLocaleTimeString('en-IN', { ...o, hour: 'numeric', minute: '2-digit', hour12: true }).replace(' ', '').toLowerCase(), d = day(now);
  return { t, note: d > mine ? 'tomorrow' : d < mine ? 'yesterday' : '' }; };

// One quiet line: temperature, the sky and the air; a second small line only if you keep clocks or watch a rate. Switch it off in Settings.
export function glanceHtml() {
  if (S.showGlance === false) return '';
  const c = read(), w = c && c.weather, clocks = S.clocks || [], cur = S.watchCurrency || 'BRL';
  const rate = c && c.rate ? `<span class="rate">₹100 = ${SYMBOL[cur] || ''}${(c.rate * 100).toFixed(2)}</span>` : '';
  if (!w && !clocks.length && !rate) return '';
  const wx = w ? `<div class="wx"><b class="deg">${Math.round(w.t)}°</b><span class="title">${esc(WMO(w.code))}</span><span class="muted">H ${Math.round(w.hi)}° L ${Math.round(w.lo)}°${w.rain >= 40 ? ` · rain ${w.rain}%` : ''}</span>${c.aqi != null ? `<span class="chip ${c.aqi > 150 ? 'bad' : c.aqi > 100 ? 'warn' : 'ok'}">AQI ${Math.round(c.aqi)}</span>` : ''}</div>` : '';
  const cl = clocks.length || rate ? `<div class="clocks">${clocks.map(k => { const x = timeIn(k.tz); return `<span class="clk"><em>${esc(k.name)}</em><b>${esc(x.t)}</b>${x.note ? `<small>${x.note}</small>` : ''}</span>`; }).join('')}${rate}</div>` : '';
  return `<section class="glance" aria-label="Weather and clocks">${wx}${cl}</section>`;
}
