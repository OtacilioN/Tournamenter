const { test, expect } = require('@playwright/test');
const { mkdtemp, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { listen } = require('../../app');

let host;
let origin;
let directory;
let env;

test.beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), 'tournamenter-browser-'));
  env = {
    PORT: '0',
    HOST: '127.0.0.1',
    DB_FOLDER: directory,
    PASSWORD: 'local-test',
    APP_NAME: 'Test tournament',
    TOURNAMENTER_EXTENSIONS_JSON: JSON.stringify([join(__dirname, 'fixture-pageview')]),
  };
  await start();
});
async function start() {
  host = await listen({ env });
  origin = 'http://127.0.0.1:' + host.listener.address().port;
}
test.afterAll(async () => {
  await host?.close();
  await rm(directory, { recursive: true, force: true });
});

async function edit(page, label, value, select = false) {
  await page.getByRole('button', { name: 'Edit ' + label, exact: true }).click();
  const dialog = page.getByRole('dialog');
  if (select) await dialog.getByLabel(label, { exact: true }).selectOption({ label: value });
  else await dialog.getByLabel(label, { exact: true }).fill(value);
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog).toHaveCount(0);
}
async function signIn(page) {
  await page.goto(origin + '/teams/manage');
  await page.getByLabel('Password').fill(env.PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('button', { name: 'Create Team' })).toBeVisible();
}

test('organize, score and project over a disconnected LAN, then reopen the event', async ({
  page,
  browser,
}) => {
  const external = [];
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (route) => {
    if (new URL(route.request().url()).hostname !== '127.0.0.1') {
      external.push(route.request().url());
      return route.abort();
    }
    return route.continue();
  });
  await signIn(page);
  await page.getByRole('button', { name: 'Create Team' }).click();
  await edit(page, 'Team name', 'Equipe São João');
  await edit(page, 'Location', 'Brazil', true);
  await page.getByRole('link', { name: 'Tables', exact: true }).click();
  await page.getByRole('button', { name: 'Create New Table' }).click();
  await edit(page, 'Table name', 'Arena results');
  await page.getByRole('button', { name: 'Show Options' }).click();
  await edit(page, 'Score Columns', '2');
  await edit(page, 'Score Columns (View)', '1');
  await page.getByRole('button', { name: 'Show', exact: true }).click();
  await page.getByRole('button', { name: 'Add Team' }).click();
  await edit(page, 'Team', 'Equipe São João', true);
  for (const [column, value] of [
    [1, '23'],
    [2, '7'],
  ]) {
    await page.getByRole('button', { name: 'Edit Score ' + column + ' for Equipe São João' }).click();
    await page.getByRole('dialog').getByLabel('Score', { exact: true }).fill(value);
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  await expect(page.getByRole('cell', { name: '30', exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Show', exact: true }).click();
  await expect(page.getByRole('cell', { name: '30', exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'Views', exact: true }).click();
  await page.getByRole('button', { name: 'Create New View' }).click();
  await edit(page, 'View title', 'Results');
  await page.getByText('New Page', { exact: true }).click();
  await page.getByRole('button', { name: 'Table View', exact: true }).click();
  await edit(page, 'Table to show', 'Arena results', true);
  const publicLink = await page.getByRole('link', { name: /^\/views\/view\// }).getAttribute('href');
  const publicContext = await browser.newContext();
  const viewer = await publicContext.newPage();
  viewer.on('pageerror', (e) => errors.push(e.message));
  await viewer.goto(origin + '/views/view');
  await viewer.getByRole('link', { name: 'Results' }).click();
  await expect(viewer.getByRole('cell', { name: 'Equipe São João' })).toBeVisible();
  await expect(viewer.getByRole('cell', { name: '23', exact: true })).toHaveCount(2);
  await expect(viewer.getByRole('columnheader', { name: 'Score 2' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Visible', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Hidden', exact: true })).toBeVisible();
  await expect(viewer.getByRole('cell', { name: 'Equipe São João' })).toHaveCount(0, { timeout: 10000 });
  await page.getByRole('button', { name: 'Hidden', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Visible', exact: true })).toBeVisible();
  await host.close();
  await start();
  await viewer.goto(origin + publicLink);
  await expect(viewer.getByRole('cell', { name: 'Equipe São João' })).toBeVisible();
  await publicContext.close();
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
});

test('manage a group and live match, then configure an installed page view', async ({ page }) => {
  await signIn(page);
  await page.getByRole('link', { name: 'Groups', exact: true }).click();
  await page.getByRole('button', { name: 'Create New Group' }).click();
  await edit(page, 'Group name', 'Final');
  await page.getByRole('button', { name: 'Show', exact: true }).click();
  await page.getByRole('button', { name: 'Create New Match' }).click();
  await edit(page, 'Match state', 'playing', true);
  await edit(page, 'Team A score', '4');
  const list = await page.request.get(origin + '/matches');
  const [match] = await list.json();
  await page.goto(origin + '/matches/live/' + match.id);
  await page.getByRole('button', { name: '4', exact: true }).click();
  await expect(page.getByRole('button', { name: '5', exact: true })).toBeVisible();

  // Write through the same authenticated browser session the UI uses.
  const created = await page.request.post(origin + '/views', { data: { title: 'Fixture view' } });
  const view = await created.json();
  await page.goto(origin + '/views/manage/' + view.id);
  await page.getByText('New Page', { exact: true }).click();
  await page.getByRole('button', { name: 'Arena announcement', exact: true }).click();
  await page.getByRole('button', { name: 'Use Arena B' }).click();
  await expect
    .poll(
      async () =>
        (await (await page.request.get(origin + '/api/admin/views/' + view.id)).json()).pages[0]?.options
          .message,
    )
    .toBe('Arena B');
  await page.goto(origin + '/views/view/' + view.id);
  await expect(page.getByRole('heading', { name: 'Arena B', exact: true })).toBeVisible();
});

test('render existing announcement, image, elimination bracket, group and live match slides', async ({
  page,
}) => {
  await signIn(page);
  const group = await (await page.request.post(origin + '/groups', { data: { name: 'Arena azul' } })).json();
  const match = await (
    await page.request.post(origin + '/matches', {
      data: { groupId: group.id, field: 'A', teamAScore: 9, teamBScore: 3 },
    })
  ).json();
  const pages = [
    { module: 'pageview-message', options: { message: '# Aviso\n\n<strong>Sala 2</strong>' } },
    { module: 'pageview-image', options: { file: '/branding.png', size: 'small' } },
    {
      module: 'pageview-bracket',
      options: { data: { teams: [['Jade', 'Ametista']], results: [[[[7, 2]]]] } },
    },
    { module: 'pageview-group', options: { tables: group.id } },
    { module: 'pageview-live-match', options: { match: match.id } },
  ].map((p, index) => ({ ...p, id: index + 1, disabled: 'false', still: 30 }));
  const view = await (await page.request.post(origin + '/views', { data: { title: 'Arena', pages } })).json();
  await page.goto(origin + '/views/view/' + view.id);
  await expect(page.getByRole('heading', { name: 'Aviso' })).toBeVisible();
  await expect(page.locator('strong').filter({ hasText: 'Sala 2' })).toBeVisible();
  await page.getByRole('link', { name: 'Page 2', exact: true }).click();
  await expect(page.locator('#pages img')).toBeVisible();
  await page.getByRole('link', { name: 'Page 3', exact: true }).click();
  await expect(page.getByText('Ametista', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Page 4', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Arena azul' })).toBeVisible();
  await page.getByRole('link', { name: 'Page 5', exact: true }).click();
  await expect(page.locator('.team.left .team-score')).toHaveText('9');
  await page.goto(origin + '/views/view/nonexistent');
  await expect(page.getByText('Current Created Views')).toBeVisible();
});

test('two editors opening an unversioned score see the winning write and the conflict', async ({ page, browser }) => {
  const file = join(directory, 'archived.db');
  await writeFile(file, JSON.stringify({data: {
    team: [{id: 1, name: 'Legacy'}], table: [{id: 1, name: 'Finals', columns: 2}],
    scores: [{id: 1, teamId: '1', tableId: '1', scores: {1: {value: 6}}}],
  }, counters: {}, schema: {}}));
  const legacy = await listen({env: {HOST: '127.0.0.1', PORT: '0', DB_FOLDER: file}});
  const second = await browser.newPage();
  try {
    const base = 'http://127.0.0.1:' + legacy.listener.address().port;
    for (const [editor, score] of [[page, '12'], [second, '19']]) {
      await editor.goto(base + '/tables/manage/1');
      await editor.getByRole('button', { name: 'Edit Score 1 for Legacy' }).click();
      await editor.getByRole('dialog').getByLabel('Score', {exact: true}).fill(score);
    }
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await second.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(second.getByRole('dialog')).toContainText('This record changed');
    const saved = await (await page.request.get(base + '/scores/1')).json();
    expect(saved.scores).toEqual({0: {value: 12, data: {}}, 1: {value: 6}});
    expect(saved.updatedAt).toBeTruthy();
  } finally {
    await second.close();
    await legacy.close();
  }
});

test('every match card fits on the projector and appears during rotation after resizing', async ({ page }) => {
  const group = await host.models.Group.create({ name: 'Qualifiers' });
  const home = await host.models.Team.create({ name: 'Home' });
  const away = await host.models.Team.create({ name: 'Away' });
  for (let score = 1; score <= 20; score++) {
    await host.models.Match.create({ groupId: group.id, teamAId: home.id, teamBId: away.id,
      state: 'ended', teamAScore: score, teamBScore: 0 });
  }
  const view = await host.models.View.create({ title: 'Projector', pages: [
    { module: 'pageview-group', still: 2, options: { tables: group.id } },
  ] });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto(origin + '/views/view/' + view.id);
  const cards = page.locator('.matches-board .match-item:visible');
  await expect(cards.first()).toBeVisible();
  for (const height of [1080, 900]) {
    await page.setViewportSize({ width: 1920, height });
    const seen = new Set();
    await expect(async () => {
      const current = await cards.evaluateAll(nodes => {
        const bottom = Math.min(document.querySelector('.pt-page').getBoundingClientRect().bottom,
          document.querySelector('footer').getBoundingClientRect().top);
        return nodes.map(node => ({
          score: Number(node.querySelector('.team-left .team-score').textContent),
          fits: node.getBoundingClientRect().bottom <= bottom + 1,
        }));
      });
      expect(current.length).toBeGreaterThan(0);
      expect(current.length).toBeLessThan(20);
      expect(current.every(card => card.fits)).toBe(true);
      for (const card of current) seen.add(card.score);
      expect(seen.size).toBe(20);
    }).toPass({timeout: 9000, intervals: [200]});
    await expect(page.getByRole('cell', { name: 'Home' })).toBeVisible();
  }
});
