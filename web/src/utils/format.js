const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DIRECTIONS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

// adds the city's offset and reads it in UTC, so it shows the city's time
// and not the time on the computer of whoever is using it
function dateInCity(unix, offsetSeconds) {
  return new Date((unix + offsetSeconds) * 1000);
}

export function formatTime(unix, offsetSeconds) {
  const d = dateInCity(unix, offsetSeconds);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function localIsoDate(unix, offsetSeconds) {
  return dateInCity(unix, offsetSeconds).toISOString().slice(0, 10);
}

// "Today", "Tomorrow" or "Sun 06/02"
export function dayName(isoDate, todayIso) {
  if (isoDate === todayIso) return 'Today';
  const [year, month, day] = isoDate.split('-').map(Number);
  const [yearT, monthT, dayT] = todayIso.split('-').map(Number);
  const diff = (Date.UTC(year, month - 1, day) - Date.UTC(yearT, monthT - 1, dayT)) / 86_400_000;
  if (diff === 1) return 'Tomorrow';
  const weekday = DAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  return `${weekday} ${String(month).padStart(2, '0')}/${String(day).padStart(2, '0')}`;
}

export function temperature(celsius, unit) {
  const value = unit === 'F' ? (celsius * 9) / 5 + 32 : celsius;
  return Math.round(value);
}

// Magnus formula, good to about 0.4 °C in normal weather. It's what tells you if
// the air feels sticky: above ~20 °C most people find it muggy
export function dewPoint(celsius, humidity) {
  if (celsius == null || !humidity) return null;
  const a = 17.62;
  const b = 243.12;
  const g = Math.log(humidity / 100) + (a * celsius) / (b + celsius);
  return (b * g) / (a - g);
}

export function windSpeed(kmh, unit) {
  return unit === 'F' ? `${Math.round(kmh / 1.609)} mph` : `${Math.round(kmh)} km/h`;
}

// in °F mode the wind is already in mph, so the visibility goes to miles too
export function distance(km, unit) {
  return unit === 'F' ? `${Math.round((km / 1.609) * 10) / 10} mi` : `${km} km`;
}

// a number alone says little to most people, so the wind gets a word too.
// Roughly the Beaufort scale, with neighbouring levels merged
const WIND_WORDS = [[2, 'calm'], [12, 'light wind'], [29, 'breeze'], [50, 'strong wind'], [75, 'gale']];

export function windWord(kmh) {
  if (kmh == null) return '';
  return (WIND_WORDS.find(([below]) => kmh < below) || [0, 'storm'])[1];
}

export function windDirection(degrees) {
  if (degrees == null) return '';
  return DIRECTIONS[Math.round(((degrees % 360) + 360) % 360 / 45) % 8];
}

// background class from the icon (the "n" at the end means night)
export function backgroundFor(icon = '01d') {
  if (icon.endsWith('n')) return 'night';
  const code = icon.slice(0, 2);
  if (code === '01') return 'clear';
  if (['09', '10', '11'].includes(code)) return 'rain';
  return 'cloudy';
}

// what the browser tab shows, so the temperature is there even with the tab in the background
export function pageTitle(data, unit) {
  if (!data) return 'Weather Now';
  return `${temperature(data.current.temperature, unit)}° ${data.location.name} · Weather Now`;
}

// one line over the hours, so "will it rain?" doesn't need reading every column.
// 50% is where the forecast leans to rain
export function rainNote(hours, offset) {
  const first = hours.find((h) => h.rain_chance >= 50);
  if (!first) return hours.length ? 'No rain expected in the next hours' : '';
  const peak = Math.max(...hours.map((h) => h.rain_chance));
  return `Rain likely from ${formatTime(first.time, offset)} (up to ${peak}%)`;
}

// what to take when going out, from the same hours: the umbrella from the rain chance, a
// jacket when it gets cold later even if it's warm now (the classic São Paulo afternoon)
export function wearNote(hours, unit) {
  if (!hours.length) return '';
  const temps = hours.map((h) => h.temperature);
  const coldest = Math.min(...temps);
  const items = [];
  if (hours.some((h) => h.rain_chance >= 50)) items.push('an umbrella');
  if (coldest < 15) items.push(`a jacket (down to ${temperature(coldest, unit)}°)`);
  if (Math.max(...temps) >= 30) items.push('water');
  if (!items.length) return '';
  const last = items.pop();
  return `Take ${items.length ? `${items.join(', ')} and ${last}` : last}.`;
}

// when the next hours are mixed (rain coming, or too hot or too cold at some point), the
// daytime hour closest to 21° with little chance of rain, for a walk or a run.
// On a day that's nice all along there's nothing to pick, so nothing is said
export function outsideNote(hours, offset, unit) {
  const nice = (h) => h.rain_chance < 30 && h.temperature >= 15 && h.temperature <= 28;
  if (!hours.length || hours.every(nice)) return '';
  const day = hours.filter((h) => h.rain_chance < 30 && !String(h.icon || '').endsWith('n'));
  if (!day.length) return '';
  const score = (h) => Math.abs(h.temperature - 21) + h.rain_chance / 10;
  const best = day.reduce((a, b) => (score(b) < score(a) ? b : a));
  return `Best time to be outside: ${formatTime(best.time, offset)} (${temperature(best.temperature, unit)}°, ${best.rain_chance}% rain).`;
}

// on a rainy day the question is "when does it stop?": the first day ahead that looks dry.
// Below 30% counts as dry, which leaves the 30-50% days out of both answers
export function dryDayNote(days, todayIso) {
  if (days.length < 2 || days[0].rain_chance < 50) return '';
  const first = dayName(days[0].date, todayIso);
  const rainy = first === 'Today' || first === 'Tomorrow' ? `Rain likely ${first.toLowerCase()}` : `Rain likely on ${first}`;
  const dry = days.slice(1).find((d) => d.rain_chance < 30);
  if (!dry) return `${rainy} and every day until ${dayName(days[days.length - 1].date, todayIso)}.`;
  const when = dayName(dry.date, todayIso);
  return `${rainy}; ${when === 'Tomorrow' ? 'tomorrow' : when} looks dry (${dry.rain_chance}% chance).`;
}

// a front coming in or a heat wave starting: the first day whose high is 5°C or more away
// from the day before, said with both highs so the size of the change is clear.
// Small ups and downs are left out, they're just the week
export function swingNote(days, todayIso, unit) {
  for (let i = 1; i < days.length; i++) {
    const change = days[i].max - days[i - 1].max;
    if (Math.abs(change) < 5) continue;
    const when = dayName(days[i].date, todayIso);
    const before = dayName(days[i - 1].date, todayIso);
    const verb = change < 0 ? 'Cools down' : 'Warms up';
    const on = when === 'Tomorrow' ? 'tomorrow' : `on ${when}`;
    const from = before === 'Today' ? 'today' : before === 'Tomorrow' ? 'tomorrow' : before;
    return `${verb} ${on}: a high of ${temperature(days[i].max, unit)}°, after ${temperature(days[i - 1].max, unit)}° ${from}.`;
  }
  return '';
}

// "feels like 34°" next to 29° raises the question of why. When the gap is 3° or more it gets a
// reason: humidity holding the heat in, or wind taking it away. The gap is worked out in the
// unit on screen, so it matches the two numbers the person is looking at
export function feelsNote(current, unit) {
  if (current?.feels_like == null || current.temperature == null) return '';
  const gap = temperature(current.feels_like, unit) - temperature(current.temperature, unit);
  if (Math.abs(gap) < 3) return '';
  if (gap > 0) {
    const why = current.humidity >= 60 ? ': the humidity keeps the sweat from cooling you' : '';
    return `Feels ${gap}° warmer${why}.`;
  }
  const why = current.wind_kmh >= 12 ? ': the wind takes the heat away' : current.humidity >= 80 ? ': the damp air makes the cold bite more' : '';
  return `Feels ${-gap}° colder${why}.`;
}

export function fullName(place) {
  return [place.name, place.state, place.country].filter(Boolean).join(', ');
}

// the air quality shows as a word ("Poor"), which doesn't say what to do about it. From
// Moderate up it gets a line: who should take it easy, and on bad days how far PM2.5 is over
// the WHO 24h guideline (15 µg/m³), which is the number that turns "Poor" into something real
export const WHO_PM25 = 15;

export function airNote(air) {
  if (!air?.index || air.index < 3) return '';
  if (air.index === 3) return 'Sensitive people (asthma, kids, older adults) should go easy on long workouts outside.';
  const times = air.pm2_5 != null ? Math.round(air.pm2_5 / WHO_PM25) : 0;
  const over = times >= 2 ? ` PM2.5 is ${Math.round(air.pm2_5)} µg/m³, ${times}× the WHO daily limit.` : '';
  const advice = air.index === 5
    ? 'Better to stay in with the windows closed if you can, and skip exercise outside.'
    : 'Better to exercise indoors today.';
  return `${advice}${over}`;
}
