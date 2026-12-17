const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const { readAddresses } = require('../../live/addresses');
const { readOwnerUrl } = require('../../prisma/online/settings');

const ROOT = path.join(__dirname, '../../..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

describe('the addresses of the live website', () => {
  it('takes them from the command, and then from the settings', () => {
    const env = {
      LIVE_WEBSITE_URL: 'https://a.example.com/',
      LIVE_SERVER_URL: 'https://b.example.com',
    };

    expect(readAddresses(['--limits'], env)).toEqual({
      website: 'https://a.example.com',
      server: 'https://b.example.com',
    });
    expect(readAddresses(['https://c.example.com/login'], env).website).toBe(
      'https://c.example.com',
    );
  });

  it.each([undefined, '', 'etrain', 'http://a.example.com'])(
    'refuses %s',
    (address) => {
      expect(() =>
        readAddresses([], {
          LIVE_WEBSITE_URL: address,
          LIVE_SERVER_URL: 'https://b.example.com',
        }),
      ).toThrow(/website \(Vercel\)/);
    },
  );
});

describe('the owner of the database', () => {
  it('needs only one setting', () => {
    const url = 'postgresql://postgres.abcd:pass@aws.example.com:5432/postgres';

    expect(readOwnerUrl({ ONLINE_DATABASE_URL: url })).toBe(url);
  });

  it('never shows a wrong address, because it has a password', () => {
    expect(() =>
      readOwnerUrl({
        ONLINE_DATABASE_URL: 'mysql://me:secret-word@x.example.com',
      }),
    ).toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining('secret-word'),
      }),
    );
  });
});

/** WHY test a text file: one wrong word here could give our secrets to a stranger. */
describe('deploy.yml', () => {
  const text = read('.github/workflows/deploy.yml');

  it('starts only after CI on main, never for a pull request', () => {
    const start = text.slice(
      text.indexOf('\non:'),
      text.indexOf('\npermissions'),
    );

    expect(start).toMatch(/workflow_run:\s+workflows: \[CI\]/);
    expect(start).toContain('branches: [main]');
    expect(start).not.toContain('pull_request');
    expect(text).toContain("workflow_run.conclusion == 'success'");
    expect(text).toContain("workflow_run.event == 'push'");
  });

  it('may only read, and takes its secrets from "production"', () => {
    expect(text).toMatch(/permissions:\n {2}contents: read\n/);
    expect(text).not.toContain('write');
    expect(text).toContain('name: production');
  });

  it('uses only code of others that nobody can change', () => {
    const actions = [...text.matchAll(/uses: (\S+)/g)].map(([, name]) => name);

    expect(actions.length).toBeGreaterThan(0);
    for (const name of actions) {
      expect(name).toMatch(/@[0-9a-f]{40}$/);
    }
  });

  it('never writes a secret into a command', () => {
    for (const line of text.split('\n')) {
      if (line.includes('secrets.')) {
        expect(line).toMatch(/^ {10}[A-Z_]+: \$\{\{ secrets\.[A-Z_]+ \}\}$/);
      }
    }
  });

  it('updates the tables, then the server, then the website', () => {
    const places = [
      'online:migrate',
      'RENDER_DEPLOY_HOOK',
      'live:wait -- server',
      'VERCEL_DEPLOY_HOOK',
      'live:wait -- website',
      'live:check',
    ].map((name) => text.indexOf(name));

    expect(places).not.toContain(-1);
    expect(places).toEqual(places.toSorted((a, b) => a - b));
  });
});

describe('the versions of Node', () => {
  it('is the same for Render, Vercel and GitHub', () => {
    for (const app of ['backend', 'frontend']) {
      const { engines } = JSON.parse(read(`${app}/package.json`));
      expect(engines.node).toBe('26.x');
    }
    expect(read('.github/workflows/deploy.yml')).toContain('node-version: 26');
  });
});

describe('the commands', () => {
  it.each(['live/waitForVersion.js', 'live/checkLive.js'])(
    '%s ends with an error when something is missing',
    (file) => {
      const { status, stderr } = spawnSync(
        process.execPath,
        [path.join(ROOT, 'backend', file)],
        { encoding: 'utf8', env: {} },
      );

      expect(status).toBe(1);
      expect(stderr).toContain('FAILED');
    },
  );
});
