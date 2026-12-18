import { describe, expect, it } from 'vitest';
import { backgroundFor, dayName, dewPoint, distance, formatTime, localIsoDate, temperature, windDirection, windWord, pageTitle, rainNote, wearNote, dryDayNote, outsideNote, swingNote, feelsNote, airNote } from './format';

describe('dewPoint', () => {
  it('matches the usual tables', () => {
    expect(Math.round(dewPoint(30, 70))).toBe(24);
    expect(Math.round(dewPoint(20, 50))).toBe(9);
    // at 100% the dew point is the temperature itself
    expect(dewPoint(15, 100)).toBeCloseTo(15, 5);
  });

  it('null without humidity', () => {
    expect(dewPoint(20, 0)).toBeNull();
    expect(dewPoint(null, 50)).toBeNull();
  });
});

describe('windWord', () => {
  it('puts the speed in words', () => {
    expect(windWord(0)).toBe('calm');
    expect(windWord(8)).toBe('light wind');
    expect(windWord(12)).toBe('breeze');
    expect(windWord(40)).toBe('strong wind');
    expect(windWord(60)).toBe('gale');
    expect(windWord(120)).toBe('storm');
    expect(windWord(null)).toBe('');
  });
});

describe('swingNote', () => {
  const day = (date, max) => ({ date, max });
  it('says the first big change in the highs, with both of them', () => {
    const week = [day('2026-12-05', 31), day('2026-12-06', 30), day('2026-12-07', 22), day('2026-12-08', 33)];
    expect(swingNote(week, '2026-12-05', 'C')).toBe('Cools down on Mon 12/07: a high of 22°, after 30° tomorrow.');
    expect(swingNote([day('2026-12-05', 20), day('2026-12-06', 27)], '2026-12-05', 'C'))
      .toBe('Warms up tomorrow: a high of 27°, after 20° today.');
  });

  it('follows the unit and stays quiet on an even week', () => {
    expect(swingNote([day('2026-12-05', 20), day('2026-12-06', 27)], '2026-12-05', 'F')).toContain('a high of 81°, after 68° today');
    expect(swingNote([day('2026-12-05', 25), day('2026-12-06', 28), day('2026-12-07', 24)], '2026-12-05', 'C')).toBe('');
  });
});

describe('dryDayNote', () => {
  const day = (date, rain) => ({ date, rain_chance: rain });
  it('says which day ahead looks dry when it rains today', () => {
    const week = [day('2026-12-05', 80), day('2026-12-06', 40), day('2026-12-07', 10), day('2026-12-08', 0)];
    expect(dryDayNote(week, '2026-12-05')).toBe('Rain likely today; Mon 12/07 looks dry (10% chance).');
    expect(dryDayNote([day('2026-12-05', 60), day('2026-12-06', 20)], '2026-12-05'))
      .toBe('Rain likely today; tomorrow looks dry (20% chance).');
  });

  it('or that it keeps raining', () => {
    expect(dryDayNote([day('2026-12-05', 90), day('2026-12-06', 70), day('2026-12-07', 35)], '2026-12-05'))
      .toBe('Rain likely today and every day until Mon 12/07.');
  });

  it('nothing on a dry day or with a single day', () => {
    expect(dryDayNote([day('2026-12-05', 20), day('2026-12-06', 90)], '2026-12-05')).toBe('');
    expect(dryDayNote([day('2026-12-05', 90)], '2026-12-05')).toBe('');
  });
});

describe('wearNote', () => {
  const hour = (temperature, rain = 0) => ({ temperature, rain_chance: rain });
  it('says what to take for the next hours', () => {
    expect(wearNote([hour(24), hour(13, 60), hour(12)], 'C')).toBe('Take an umbrella and a jacket (down to 12°).');
    expect(wearNote([hour(31), hour(33)], 'C')).toBe('Take water.');
    expect(wearNote([hour(12)], 'F')).toBe('Take a jacket (down to 54°).');
  });

  it('nothing when the weather asks for nothing', () => {
    expect(wearNote([hour(22, 20), hour(25)], 'C')).toBe('');
    expect(wearNote([], 'C')).toBe('');
  });
});

describe('outsideNote', () => {
  const at = (hour, temperature, rain = 0, icon = '01d') => ({ time: Date.UTC(2026, 11, 9, hour) / 1000, temperature, rain_chance: rain, icon });
  it('picks the mildest dry daytime hour when the hours are mixed', () => {
    const hours = [at(15, 31), at(18, 24, 10), at(21, 20, 70, '10d'), at(0, 19, 0, '01n')];
    expect(outsideNote(hours, -10800, 'C')).toBe('Best time to be outside: 15:00 (24°, 10% rain).');
    expect(outsideNote(hours, -10800, 'F')).toBe('Best time to be outside: 15:00 (75°, 10% rain).');
  });

  it('nothing when every hour is nice, or no daytime hour is dry', () => {
    expect(outsideNote([at(15, 22), at(18, 20, 20)], 0, 'C')).toBe('');
    expect(outsideNote([at(15, 22, 80, '10d'), at(0, 18, 0, '01n')], 0, 'C')).toBe('');
    expect(outsideNote([], 0, 'C')).toBe('');
  });
});

describe('rainNote', () => {
  const at = (hour, chance) => ({ time: Date.UTC(2026, 10, 21, hour) / 1000, rain_chance: chance });
  it('says when the rain starts, in the city time', () => {
    const hours = [at(12, 10), at(15, 60), at(18, 80), at(21, 30)];
    expect(rainNote(hours, -10800)).toBe('Rain likely from 12:00 (up to 80%)');
  });
  it('or that there is none coming', () => {
    expect(rainNote([at(12, 10), at(15, 40)], 0)).toBe('No rain expected in the next hours');
    expect(rainNote([], 0)).toBe('');
  });
});

describe('pageTitle', () => {
  it('temperature and city, in the chosen unit', () => {
    const data = { current: { temperature: 18.4 }, location: { name: 'Recife' } };
    expect(pageTitle(data, 'C')).toBe('18° Recife · Weather Now');
    expect(pageTitle(data, 'F')).toBe('65° Recife · Weather Now');
    expect(pageTitle(null, 'C')).toBe('Weather Now');
  });
});

describe('distance', () => {
  it('km in °C mode and miles in °F mode', () => {
    expect(distance(10, 'C')).toBe('10 km');
    expect(distance(10, 'F')).toBe('6.2 mi');
    expect(distance(0.5, 'F')).toBe('0.3 mi');
  });
});

describe('format', () => {
  it("shows the city's time and not the computer's", () => {
    const noonUtc = Date.UTC(2024, 5, 1, 12) / 1000;
    expect(formatTime(noonUtc, -10800)).toBe('09:00'); // São Paulo
    expect(formatTime(noonUtc, 32400)).toBe('21:00'); // Tokyo
  });

  it('local date can be the day before', () => {
    const earlyUtc = Date.UTC(2024, 5, 1, 1) / 1000;
    expect(localIsoDate(earlyUtc, -10800)).toBe('2024-05-31');
  });

  it('day names', () => {
    expect(dayName('2024-06-01', '2024-06-01')).toBe('Today');
    expect(dayName('2024-06-02', '2024-06-01')).toBe('Tomorrow');
    expect(dayName('2024-06-04', '2024-06-01')).toBe('Tue 06/04');
    expect(dayName('2024-07-01', '2024-06-30')).toBe('Tomorrow'); // month change
  });

  it('celsius to fahrenheit', () => {
    expect(temperature(0, 'F')).toBe(32);
    expect(temperature(36.6, 'F')).toBe(98);
    expect(temperature(21.4, 'C')).toBe(21);
  });

  it('wind direction', () => {
    expect(windDirection(0)).toBe('N');
    expect(windDirection(90)).toBe('E');
    expect(windDirection(350)).toBe('N');
  });

  it('screen background', () => {
    expect(backgroundFor('01d')).toBe('clear');
    expect(backgroundFor('10d')).toBe('rain');
    expect(backgroundFor('10n')).toBe('night');
  });
});

describe('feelsNote', () => {
  const now = (temperature, feels_like, humidity = 50, wind_kmh = 5) => ({ temperature, feels_like, humidity, wind_kmh });

  it('says why when the gap is 3 degrees or more', () => {
    expect(feelsNote(now(29, 34, 75), 'C')).toBe('Feels 5° warmer: the humidity keeps the sweat from cooling you.');
    expect(feelsNote(now(10, 6, 60, 25), 'C')).toBe('Feels 4° colder: the wind takes the heat away.');
    expect(feelsNote(now(8, 5, 90), 'C')).toBe('Feels 3° colder: the damp air makes the cold bite more.');
    // the gap without an obvious cause still gets said
    expect(feelsNote(now(30, 33, 30), 'C')).toBe('Feels 3° warmer.');
  });

  it('stays quiet on small gaps and missing data', () => {
    expect(feelsNote(now(20, 22), 'C')).toBe('');
    expect(feelsNote(now(20, null), 'C')).toBe('');
    expect(feelsNote(null, 'C')).toBe('');
  });

  it('counts the gap in the unit on screen', () => {
    // 2°C is under the line, but it's 4°F on a page in °F
    expect(feelsNote(now(20, 22, 70), 'C')).toBe('');
    expect(feelsNote(now(20, 22, 70), 'F')).toBe('Feels 4° warmer: the humidity keeps the sweat from cooling you.');
  });
});

describe('airNote', () => {
  it('says who should take it easy and how bad PM2.5 is', () => {
    expect(airNote({ index: 3, label: 'Moderate', pm2_5: 20 })).toBe('Sensitive people (asthma, kids, older adults) should go easy on long workouts outside.');
    expect(airNote({ index: 4, label: 'Poor', pm2_5: 62.4 })).toBe('Better to exercise indoors today. PM2.5 is 62 µg/m³, 4× the WHO daily limit.');
    expect(airNote({ index: 5, label: 'Very poor', pm2_5: 160 })).toBe('Better to stay in with the windows closed if you can, and skip exercise outside. PM2.5 is 160 µg/m³, 11× the WHO daily limit.');
  });

  it('leaves the number out when PM2.5 is not the problem', () => {
    // a Poor index can come from ozone or NO2 with PM2.5 still low
    expect(airNote({ index: 4, label: 'Poor', pm2_5: 18 })).toBe('Better to exercise indoors today.');
    expect(airNote({ index: 4, label: 'Poor', pm2_5: null })).toBe('Better to exercise indoors today.');
  });

  it('stays quiet when the air is fine or missing', () => {
    expect(airNote({ index: 1, label: 'Good', pm2_5: 4 })).toBe('');
    expect(airNote({ index: 2, label: 'Fair', pm2_5: 12 })).toBe('');
    expect(airNote(null)).toBe('');
  });
});
