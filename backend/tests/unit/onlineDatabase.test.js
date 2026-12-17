const { spawnSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { judgeDataApi, toShortText } = require('../../prisma/online/answers');
const {
  chooseBackups,
  chooseOldBackups,
  prepareFolder,
  toBackupName,
} = require('../../prisma/online/backupFiles');
const { toPgEnv } = require('../../prisma/online/pgTools');
const { toSavedPassword } = require('../../prisma/online/roles');
const {
  readOnlineSettings,
  runCommand,
  toMigrationUrl,
} = require('../../prisma/online/settings');

const OWNER =
  'postgresql://postgres.abcd:owner-pass@aws.example.com:5432/postgres';
const SETTINGS = {
  ONLINE_DATABASE_URL: OWNER,
  ONLINE_APP_PASSWORD: 'AppPassword1234567890',
};

describe('the settings of the online database', () => {
  it('makes the address of the app user, with the name of the project', () => {
    expect(readOnlineSettings(SETTINGS).appUrl).toBe(
      'postgresql://etrain_app.abcd:AppPassword1234567890@aws.example.com:5432/postgres',
    );
  });

  it.each([
    ['ONLINE_APP_PASSWORD', 'too-short'],
    ['ONLINE_APP_PASSWORD', "quote'1234567890123456789"],
    ['ONLINE_DATABASE_URL', 'https://abcd.example.com/secret'],
    ['ONLINE_API_URL', 'http://abcd.example.com'],
  ])('refuses a wrong %s, and does not show it', (name, value) => {
    const read = () => readOnlineSettings({ ...SETTINGS, [name]: value });

    expect(read).toThrow(name);
    expect(read).not.toThrow(value);
  });

  it('the migrations also use encryption and the certificate', () => {
    const { searchParams } = new URL(toMigrationUrl(OWNER, 'C:\\a b\\ca.crt'));

    expect(Object.fromEntries(searchParams)).toEqual({
      sslmode: 'require',
      sslaccept: 'strict',
      sslcert: 'C:\\a b\\ca.crt',
    });
  });

  it('the backup also uses encryption and the certificate', () => {
    expect(toPgEnv(OWNER, 'ca.crt')).toEqual({
      PGHOST: 'aws.example.com',
      PGPORT: '5432',
      PGUSER: 'postgres.abcd',
      PGPASSWORD: 'owner-pass',
      PGDATABASE: 'postgres',
      PGSSLMODE: 'verify-full',
      PGSSLROOTCERT: 'ca.crt',
    });
  });

  it('an error never shows a password', async () => {
    const show = jest.spyOn(console, 'error').mockImplementation(() => {});
    const { exitCode } = process;

    await runCommand(async () => {
      throw new Error(`Cannot reach ${OWNER}`);
    });

    expect(process.exitCode).toBe(1);
    expect(show.mock.calls.join()).toContain('(hidden)@aws.example.com');
    expect(show.mock.calls.join()).not.toContain('owner-pass');
    process.exitCode = exitCode;
    show.mockRestore();
  });
});

describe('the answers in the check command', () => {
  it.each([
    [200, '[{"email":"a@example.com"}]', 'open'],
    // An empty list still means that the door is open.
    [200, '[]', 'open'],
    [
      401,
      '{"code":"42501","message":"permission denied for table User"}',
      'closed',
    ],
    [404, '{"code":"PGRST205"}', 'closed'],
    [401, '{"message":"Invalid API key"}', 'unclear'],
    [503, '{"code":"PGRST002"}', 'unclear'],
    [500, '', 'unclear'],
  ])('a Data API answer %i %s is "%s"', (status, text, result) => {
    expect(judgeDataApi(status, text)).toBe(result);
  });

  it('are one short line with only the reason', () => {
    expect(
      toShortText(
        'Invalid call:\r\n\nRaw query failed. Code: `N/A`. Message: `SSL is\r\nrequired`',
      ),
    ).toBe('SSL is required');
    expect(toShortText('x'.repeat(500))).toHaveLength(90);
  });
});

describe('toSavedPassword', () => {
  it('makes what PostgreSQL expects (the example of RFC 7677)', () => {
    const [, , salt, , serverKey] = toSavedPassword(
      'pencil',
      Buffer.from('W22ZaJ0SNY7soEsUEjb6gQ==', 'base64'),
    ).split(/[$:]/);
    const messages =
      'n=user,r=rOprNGfwEbeRWgbNEkqO,r=rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0,s=W22ZaJ0SNY7soEsUEjb6gQ==,i=4096,c=biws,r=rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0';

    expect(salt).toBe('W22ZaJ0SNY7soEsUEjb6gQ==');
    expect(
      crypto
        .createHmac('sha256', Buffer.from(serverKey, 'base64'))
        .update(messages)
        .digest('base64'),
    ).toBe('6rriTRBi23WpRR/wtup+mMhUZUn/dB5nLTJRsjl95G4=');
  });

  it('never has the password itself, and is different each time', () => {
    const saved = toSavedPassword('AppPassword1234567890');

    expect(saved).not.toContain('AppPassword');
    expect(toSavedPassword('AppPassword1234567890')).not.toBe(saved);
  });
});

describe('the backup files', () => {
  const name = (day) =>
    `etrain-online-2026-12-${String(day).padStart(2, '0')}.dump`;
  const days = (count) =>
    Array.from({ length: count }, (_, index) => name(index + 1));

  it('uses the date of Bangladesh', () => {
    // 18:30 in UTC is already half past midnight in Dhaka.
    expect(toBackupName(new Date('2026-12-16T18:30:00Z'))).toBe(name(17));
  });

  it('keeps the newest 14', () => {
    expect(chooseOldBackups(days(14))).toEqual([]);
    expect(chooseOldBackups(days(16).reverse())).toEqual([name(1), name(2)]);
  });

  it('never chooses other files', () => {
    const others = [
      'photo.jpg',
      'backup.log',
      'etrain_dev_2026-12-16.dump',
      `${name(1)}.part`,
      `old-${name(1)}`,
    ];

    expect(chooseBackups(others)).toEqual([]);
    expect(chooseOldBackups([...others, ...days(14)])).toEqual([]);
  });

  it('refuses a folder inside the project, because GitHub is public', () => {
    const inside = path.join(__dirname, '../../../backups');

    expect(() => prepareFolder(inside)).toThrow('outside of the project');
    expect(fs.existsSync(inside)).toBe(false);
  });

  it('a backup that does not work is reported, and deletes nothing', () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'etrain-test-'));
    days(16).forEach((file) => fs.writeFileSync(path.join(folder, file), 'x'));

    const { status, stderr } = spawnSync(
      process.execPath,
      [path.join(__dirname, '../../prisma/online/backup.js')],
      {
        encoding: 'utf8',
        env: {
          ...process.env,
          ...SETTINGS,
          ONLINE_DATABASE_URL: 'postgresql://nobody:hidden@127.0.0.1:1/none',
          ONLINE_PG_TOOLS: path.join(folder, 'no-programs'),
          ONLINE_BACKUP_FOLDER: folder,
        },
      },
    );

    expect(status).toBe(1);
    expect(stderr).toContain('FAILED: pg_dump was not found');
    expect(fs.readFileSync(path.join(folder, 'backup.log'), 'utf8')).toContain(
      'FAILED',
    );
    expect(fs.readdirSync(folder)).toHaveLength(17);
    fs.rmSync(folder, { recursive: true });
  });
});
