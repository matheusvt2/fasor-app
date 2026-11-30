import { describe, expect, it } from 'vitest';
import { APP_VERSION_PATTERN, appVersionMeta, appVersionText, PRODUTO, RELEASE_VERSION_PATTERN } from './index.ts';

const COMMIT = '1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d';

describe('33.1-UNIT the text of the version', () => {
  it('a release build names the number and the first 8 characters of the commit', () => {
    expect(appVersionText('0.18.0', COMMIT)).toBe('Conforme 0.18.0 · 1a2b3c4d');
    expect(appVersionMeta('0.18.0', COMMIT)).toBe('0.18.0+1a2b3c4d');
    expect(appVersionText('10.20.30', COMMIT)).toBe(`${PRODUTO} 10.20.30 · 1a2b3c4d`);
  });

  it('a 7-character commit, the shortest the usage events take, shows whole', () => {
    expect(appVersionText('1.0.0', '1a2b3c4')).toBe('Conforme 1.0.0 · 1a2b3c4');
    expect(appVersionMeta('1.0.0', '1a2b3c4')).toBe('1.0.0+1a2b3c4');
  });

  it.each([undefined, null, '', 'dev', 'abc123', COMMIT.toUpperCase(), `${COMMIT}0`, 'g'.repeat(40), ` ${COMMIT}`, `${COMMIT}\n`, 12345678])(
    'a build with the commit %j reads dev',
    (commit) => {
      expect(appVersionText('0.18.0', commit)).toBe('Conforme · dev');
      expect(appVersionMeta('0.18.0', commit)).toBe('dev');
    },
  );

  it.each([undefined, null, '', 'v0.18.0', '0.18', '0.18.0.1', '00.18.0', '0.018.0', '0.18.00', '0.18.0-rc.1', '0.18.0+1a2b3c4d', '0.18.0\n', 18])(
    'a build with the version %j reads dev',
    (version) => {
      expect(appVersionText(version, COMMIT)).toBe('Conforme · dev');
      expect(appVersionMeta(version, COMMIT)).toBe('dev');
    },
  );

  it('the commit it takes is the one the usage events take', () => {
    for (const commit of ['1a2b3c', '1a2b3c4', COMMIT, `${COMMIT}0`, 'DEADBEEF', 'zzzzzzz']) {
      expect(appVersionMeta('0.18.0', commit) !== 'dev', commit).toBe(APP_VERSION_PATTERN.test(commit));
    }
  });

  it('the number is three SemVer numbers and nothing else', () => {
    for (const version of ['0.0.0', '0.18.0', '1.0.0', '12.0.340']) expect(RELEASE_VERSION_PATTERN.test(version), version).toBe(true);
    for (const version of ['v1.0.0', '1.0', '01.0.0', '1.0.0-0', '1.0.0+a', '']) expect(RELEASE_VERSION_PATTERN.test(version), version).toBe(false);
  });
});
