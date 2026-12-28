import {afterEach, describe, expect, it, vi} from 'vitest';

import {newSession} from '../../../app/common/renderer/actions/SessionBuilder.js';
import WDSessionStarter from '../../../app/common/renderer/lib/appium/session-starter.js';
import {notification} from '../../../app/common/renderer/utils/notification.js';

vi.mock('../../../app/common/renderer/utils/logger.js', () => ({
  log: {debug: () => {}, error: () => {}, info: () => {}, warn: () => {}},
}));
vi.mock('i18next', () => ({
  default: {isInitialized: true, use: () => ({}), init: () => {}, t: (key: string) => key},
}));
vi.mock('../../../app/common/renderer/polyfills.js', () => ({
  setSetting: () => Promise.resolve(),
  getSetting: () => Promise.resolve(null),
  openLink: () => {},
  setTheme: () => {},
  updateLanguage: () => {},
  localesPath: '',
  loadSessionFileIfOpened: () => Promise.resolve(null),
}));
vi.mock('../../../app/common/renderer/utils/notification.js', () => ({
  notification: {error: vi.fn<(args: unknown) => void>()},
}));
vi.mock('../../../app/common/renderer/lib/appium/session-starter.js', () => ({
  default: {attachToSession: vi.fn<() => unknown>(), newSession: vi.fn<() => unknown>()},
}));

function getState(capabilities: Record<string, unknown>) {
  return () => ({
    builder: {
      server: {remote: {hostname: 'localhost', port: 4723}},
      serverType: 'remote',
      runningAppiumSessions: [{id: 'sess1', capabilities}],
    },
  });
}

describe('SessionBuilder actions', function () {
  describe('#newSession (attaching)', function () {
    it('should fail with an error if the attached session has no platform name', async function () {
      const dispatch = vi.fn<(action: unknown) => void>();
      const result = await newSession(null, 'sess1')(dispatch, getState({}) as never, undefined);
      expect(result).toBe(false);
      expect(WDSessionStarter.attachToSession).not.toHaveBeenCalled();
      expect(notification.error).toHaveBeenCalledWith(
        expect.objectContaining({description: 'attachSessionNotRunning'}),
      );
    });

    describe('for a session that was not discovered', function () {
      const caps = {platformName: 'iOS', deviceName: 'iPhone'};
      const newEndpoint = 'http://localhost:4723/session/sess2/appium/capabilities';
      const oldEndpoint = 'http://localhost:4723/session/sess2';

      const attach = async (responses: Record<string, () => Response | Promise<Response>>) => {
        const fetchMock = vi.fn<(request: Request) => Promise<Response>>(async ({url}) => await responses[url]());
        vi.stubGlobal('fetch', fetchMock);
        vi.useFakeTimers();
        const attached = newSession(null, 'sess2')(
          vi.fn<(action: unknown) => void>(),
          getState({}) as never,
          undefined,
        );
        await vi.runAllTimersAsync();
        await attached;
        return fetchMock.mock.calls.map(([{url}]) => url);
      };

      afterEach(function () {
        vi.unstubAllGlobals();
        vi.useRealTimers();
        vi.clearAllMocks();
      });

      it.each([
        ['is not supported', () => Response.json({value: {error: 'unknown command'}}, {status: 404})],
        ['cannot be reached', () => Promise.reject(new TypeError('Failed to fetch'))],
        ['returns no capabilities', () => Response.json({value: {}})],
      ])('should use the old endpoint if the new one %s', async function (_, respond) {
        vi.mocked(WDSessionStarter.attachToSession).mockReturnValueOnce({capabilities: caps} as never);
        await attach({[newEndpoint]: respond, [oldEndpoint]: () => Response.json({value: caps})});
        expect(WDSessionStarter.attachToSession).toHaveBeenCalledWith(
          'sess2',
          expect.objectContaining({isIOS: true, isAndroid: false}),
          caps,
        );
      });

      it('should not use the old endpoint if the new one does not respond', async function () {
        const urls = await attach({[newEndpoint]: () => new Promise(() => {})});
        expect(urls).toEqual([newEndpoint]);
        expect(notification.error).toHaveBeenCalledWith(
          expect.objectContaining({description: 'attachSessionNotRunning'}),
        );
      });
    });
  });
});
