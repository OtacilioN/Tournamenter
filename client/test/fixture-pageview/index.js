module.exports = {
  type: ['menu', 'pageview'],
  menus: [{ name: 'Arena rules', path: '/arena/rules' }],
  client: { name: 'Arena announcement', entry: '/arena/display.mjs' },
  initialize(host) {
    host.models.Table.evaluateMethods.arenaNet = () => ([points, penalties]) =>
      Math.max(0, Number(points || 0) - Number(penalties || 0));
    host.server.get('/arena/rules', (_req, res) => res.type('text').send('The arena deducts penalties from points.'));
    host.server.get('/arena/display.mjs', (_req, res) =>
      res.type('text/javascript').send(`
      export function Display({ React, page }) {
        return React.createElement('h2', null, page.data);
      }
      export function Configure({ React, saveOptions }) {
        return React.createElement('button', {onClick: () => saveOptions({message:'Arena B'})}, 'Use Arena B');
      }
    `),
    );
  },
  beforeValidation(page) {
    return {...page, options: {...page.options, message: page.options.message?.trim() || 'Arena A'}};
  },
  process(page, done) {
    done(null, { ...page, data: page.options.message || 'Arena A' });
  },
};
