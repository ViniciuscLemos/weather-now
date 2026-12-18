const { expect, test } = require('@playwright/test');
const { mockApi } = require('./mock');

test('home screen has the search and the Brazilian cities', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: "What's the weather like?" })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Recife' })).toBeVisible();
});

test('searches a city by name', async ({ page }) => {
  const calls = await mockApi(page);
  await page.goto('/');
  const input = page.getByRole('combobox', { name: 'City' });
  await input.fill('São Paulo');
  // on a phone the suggestions open over the Search button, and the click sometimes
  // landed while they were still appearing. Esc closes them, like a person would
  await expect(page.getByRole('option', { name: /São Paulo/ })).toBeVisible();
  await input.press('Escape');
  await page.getByRole('button', { name: 'Search' }).click();

  await expect(page.getByRole('heading', { name: /São Paulo/ }).first()).toBeVisible();
  await expect(page.locator('.temp')).toHaveText('18°C');
  await expect(page.locator('.current .description')).toHaveText('Overcast clouds');
  expect(calls).toEqual(['city=S%C3%A3o+Paulo']);
});

test('suggests cities while typing and picks one with the keyboard', async ({ page }) => {
  const calls = await mockApi(page);
  await page.goto('/');
  const input = page.getByRole('combobox', { name: 'City' });
  await input.fill('sao');
  await expect(page.getByRole('option', { name: /São Paulo/ })).toBeVisible();

  await input.press('ArrowDown');
  await input.press('Enter');
  await expect(page.locator('.temp')).toHaveText('18°C');
  // picked from the list: it searches by coordinates, not by the typed text
  expect(calls[0]).toContain('lat=');
});

test('a link with ?city= opens that city, and the address follows the search', async ({ page }) => {
  const calls = await mockApi(page);
  await page.goto('/?city=Recife');
  await expect(page.locator('.temp')).toHaveText('18°C');
  expect(calls).toEqual(['city=Recife']);
  // the fake API always answers São Paulo, and the address takes the name it answered with
  await expect(page).toHaveURL(/\?city=S%C3%A3o\+Paulo$/);
});

test('the / key jumps to the search', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await page.getByRole('button', { name: '°F' }).focus();
  await page.keyboard.press('/');
  const box = page.getByRole('combobox', { name: 'City' });
  await expect(box).toBeFocused();
  // once there, a / is just a character
  await page.keyboard.type('a/b');
  await expect(box).toHaveValue('a/b');
});

test('switches between °C and °F, and remembers it', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Recife' }).click();
  await expect(page.locator('.temp')).toHaveText('18°C');

  await expect(page.getByRole('button', { name: '°C' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '°F' }).click();
  await expect(page.locator('.temp')).toHaveText('65°F');
  await expect(page.getByRole('button', { name: '°F' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveTitle('65° São Paulo · Weather Now'); // the mock answers São Paulo for any city
  await expect(page.getByRole('button', { name: '°C' })).toHaveAttribute('aria-pressed', 'false');
  await page.reload();
  await expect(page.locator('.temp')).toHaveText('65°F');
});

test('keeps recent cities and opens on the last one', async ({ page }) => {
  const calls = await mockApi(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Recife' }).click();
  await expect(page.locator('.recent')).toContainText('São Paulo');

  await page.reload();
  await expect(page.locator('.temp')).toBeVisible();
  expect(calls.length).toBe(2);

  await page.getByRole('button', { name: 'clear' }).click();
  await expect(page.locator('.recent')).toHaveCount(0);
});

test('removes one recent city and keeps the others', async ({ page }) => {
  await mockApi(page);
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('recent', JSON.stringify([
      { name: 'Curitiba', state: 'Paraná', country: 'BR', lat: -25.43, lon: -49.27 },
      { name: 'Recife', state: 'Pernambuco', country: 'BR', lat: -8.05, lon: -34.88 },
    ]));
  });
  await page.goto('/');
  await expect(page.locator('.temp')).toBeVisible();

  await page.getByRole('button', { name: 'Remove Curitiba from recent' }).click();
  await expect(page.locator('.recent')).not.toContainText('Curitiba');
  await expect(page.locator('.recent')).toContainText('Recife');

  await page.reload();
  await expect(page.locator('.recent')).not.toContainText('Curitiba');
});

test('shows a skeleton while loading', async ({ page }) => {
  await mockApi(page, { delay: 1500 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Recife' }).click();
  await expect(page.getByLabel('Loading the weather')).toBeVisible();
  await expect(page.locator('.temp')).toBeVisible();
  await expect(page.getByLabel('Loading the weather')).toHaveCount(0);
});

test('shows the error from the server', async ({ page }) => {
  await mockApi(page, { fail: true });
  await page.goto('/');
  await page.getByRole('combobox', { name: 'City' }).fill('Nowhere');
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(page.locator('.error')).toHaveText('City not found.');
});

test('says what to do when the air is poor', async ({ page }) => {
  await mockApi(page, { air: { index: 4, label: 'Poor', pm2_5: 62.4, pm10: 80 } });
  await page.goto('/?city=Sao+Paulo');
  await expect(page.locator('.air-note')).toHaveText('Better to exercise indoors today. PM2.5 is 62 µg/m³, 4× the WHO daily limit.');
});

test('no air line on a clean day', async ({ page }) => {
  await mockApi(page);
  await page.goto('/?city=Sao+Paulo');
  await expect(page.locator('.temp')).toHaveText('18°C');
  await expect(page.locator('.air-note')).toHaveCount(0);
});
