const express = require('express');
const fs = require('fs');
const path = require('path');
const rateLimit = require('express-rate-limit');

const { httpError } = require('./openweather');
const { formatCity, buildResponse } = require('./transform');

const TEN_MINUTES = 10 * 60 * 1000;
const WEB_FOLDER = path.join(__dirname, '..', '..', 'web', 'dist');

// A Map that forgets: entries expire after `ttl`, and past `max` the oldest one goes.
// The plain Map kept every place ever searched for as long as the server ran.
function makeCache(max = 500, ttl = TEN_MINUTES, now = Date.now) {
  const map = new Map();
  return {
    get(key) {
      const saved = map.get(key);
      if (!saved) return undefined;
      if (saved.expires <= now()) {
        map.delete(key);
        return undefined;
      }
      return saved.data;
    },
    set(key, data) {
      map.delete(key); // re-adding puts it at the end, as the newest
      map.set(key, { data, expires: now() + ttl });
      if (map.size > max) map.delete(map.keys().next().value);
    },
    get size() {
      return map.size;
    },
  };
}

function createApp(client, { source = 'openweather' } = {}) {
  const app = express();
  app.set('trust proxy', 1); // so the rate limit gets the right IP on Render

  // cache by coordinate (2 decimal places is roughly 1 km)
  const cache = makeCache();

  async function getWeather(lat, lon) {
    const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
    const saved = cache.get(key);
    if (saved) return saved;

    const [current, forecast, air] = await Promise.all([
      client.current(lat, lon),
      client.forecast(lat, lon),
      client.air(lat, lon).catch(() => null), // if air quality fails, show the rest
    ]);

    const data = { current, forecast, air };
    cache.set(key, data);
    return data;
  }

  // Render calls this route to know the app is up (it sits before the rate limit)
  app.get('/api/health', (req, res) => res.json({ ok: true }));

  app.use('/api', rateLimit({ windowMs: 60 * 1000, limit: 60 }));

  app.get('/api/cities', async (req, res, next) => {
    const q = String(req.query.q || '').trim();
    if (q.length < 2) return res.json([]);
    try {
      const cities = (await client.cities(q)).map(formatCity);
      // the APIs sometimes return the same city twice with slightly different coordinates
      const seen = new Set();
      res.json(cities.filter((c) => {
        const key = `${c.name}|${c.state}|${c.country}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }));
    } catch (e) {
      next(e);
    }
  });

  // /api/weather?city=Recife  or  /api/weather?lat=-8.05&lon=-34.88
  app.get('/api/weather', async (req, res, next) => {
    try {
      let location;

      if (req.query.city) {
        const name = String(req.query.city).trim();
        if (name.length > 100) throw httpError(400, 'That city name is too long.');
        const [city] = await client.cities(name, 1);
        if (!city) throw httpError(404, `Couldn't find any city called "${name}".`);
        location = formatCity(city);
      } else if (req.query.lat && req.query.lon) {
        const lat = Number(req.query.lat);
        const lon = Number(req.query.lon);
        if (isNaN(lat) || isNaN(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
          throw httpError(400, 'Invalid latitude or longitude.');
        }

        if (req.query.name) {
          // when it comes from the autocomplete the name comes along
          // these only get shown back, but there's no reason to echo a page of text
          const short = (v) => (v ? String(v).trim().slice(0, 100) || null : null);
          location = { name: short(req.query.name) || 'Your location', state: short(req.query.state), country: short(req.query.country), lat, lon };
        } else {
          const [found] = await client.reverse(lat, lon).catch(() => []);
          location = found ? { ...formatCity(found), lat, lon } : { name: 'Your location', state: null, country: null, lat, lon };
        }
      } else {
        throw httpError(400, 'Missing the city (?city=) or the coordinates (?lat=&lon=).');
      }

      const { current, forecast, air } = await getWeather(location.lat, location.lon);
      res.json(buildResponse({ location, current, forecast, air, source }));
    } catch (e) {
      next(e);
    }
  });

  // in production the server also serves the built front end
  if (fs.existsSync(WEB_FOLDER)) {
    app.use(express.static(WEB_FOLDER));
    app.get(/^(?!\/api).*/, (req, res) => res.sendFile(path.join(WEB_FOLDER, 'index.html')));
  }

  // eslint-disable-next-line no-unused-vars
  app.use((e, req, res, next) => {
    if (!e.status) console.error(e);
    res.status(e.status || 500).json({ error: e.status ? e.message : 'Something went wrong on the server.' });
  });

  return app;
}

module.exports = { createApp, makeCache };
