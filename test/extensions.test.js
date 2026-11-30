const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { listen } = require('../app');

test('an installed tournament plugin is active only for the selected event', async t => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'tournamenter-extensions-'));
  const installed = path.join(folder, 'extensions', 'node_modules', 'fixture-pageview');
  await fs.cp(path.join(__dirname, '../client/test/fixture-pageview'), installed, {recursive: true});
  const env = {PORT: '0', HOST: '127.0.0.1', DB_FOLDER: path.join(folder, 'event.db')};
  const hosts = new Set();
  t.after(async () => {
    await Promise.all([...hosts].map(host => host.close()));
    await fs.rm(folder, {recursive: true, force: true});
  });
  async function start(settings) {
    const host = await listen({env: settings});
    hosts.add(host);
    const origin = 'http://127.0.0.1:' + host.listener.address().port;
    return {host, get: route => fetch(origin + route)};
  }

  // Installing the package by itself must not activate it.
  const plain = await start(env);
  const team = await plain.host.models.Team.create({name: 'Arena team'});
  const standard = await plain.host.models.Table.create({});
  assert.equal(standard.evaluateMethod, 'sum');
  assert.equal(standard.headerTeam, 'Team');
  const enabled = await start({...env, TOURNAMENTER_EXTENSIONS_JSON: JSON.stringify([installed])});
  const slide = {module: 'fixture-pageview', options: {message: '  Court A  '}};
  const [plainView, enabledView] = await Promise.all([plain, enabled].map(event =>
    event.host.models.View.create({pages: [slide]})));
  assert.equal(plainView.pages[0].options.message, '  Court A  ');
  assert.equal(enabledView.pages[0].options.message, 'Court A');
  const ui = await (await enabled.get('/api/ui')).json();
  assert.ok(ui.menus.some(menu => menu.path === '/arena/rules'));
  assert.ok(ui.pageViews.some(view => view.module === 'fixture-pageview'));
  assert.ok(ui.evaluateMethodsNames.includes('arenaNet') && ui.evaluateMethodsNames.includes('sum'));
  assert.equal((await enabled.get('/arena/rules')).status, 200);
  const table = await enabled.host.models.Table.create({columns: 2, evaluateMethod: 'arenaNet'});
  await enabled.host.models.Scores.create({teamId: team.id, tableId: table.id, scores: {0: {value: 12}, 1: {value: 4}}});
  const withRules = await (await enabled.get('/tables/find/' + table.id)).json();
  assert.equal(withRules.scores[0].final, 8);

  async function checkGeneric(event) {
    const ui = await (await event.get('/api/ui')).json();
    assert.deepEqual(ui.menus.map(menu => menu.name), ['Teams', 'Groups', 'Tables', 'Views']);
    assert.deepEqual(ui.pageViews, []);
    assert.equal(ui.evaluateMethodsNames.includes('arenaNet'), false);
    assert.ok(ui.evaluateMethodsNames.includes('sum'));
    assert.equal((await event.get('/arena/rules')).status, 404);
    assert.equal((await (await event.get('/teams/' + team.id)).json()).name, 'Arena team');
  }
  await checkGeneric(plain);
  await enabled.host.close();
  hosts.delete(enabled.host);
  const disabled = await start({...env, TOURNAMENTER_EXTENSIONS_JSON: '[]'});
  await checkGeneric(disabled);
  const [updatedView] = await disabled.host.models.View.update(enabledView.id, {pages: [slide]});
  assert.equal(updatedView.pages[0].options.message, '  Court A  ');
  assert.equal((await disabled.host.models.Table.findOne(table.id)).evaluateMethod, 'arenaNet');
  assert.equal((await disabled.host.models.Scores.findOne({tableId: table.id})).scores[0].value, 12);
});
