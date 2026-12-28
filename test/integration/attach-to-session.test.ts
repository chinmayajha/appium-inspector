import path from 'node:path';

import {startServer as startAppiumFakeDriverServer} from '@appium/fake-driver';
import {afterAll, beforeAll, describe, expect, it, vi} from 'vitest';

vi.mock('#local-polyfills', () => ({settings: {has: () => false, set: () => {}}}));
vi.mock('../../app/common/renderer/utils/notification.js', () => ({
  notification: {error: vi.fn<(args: unknown) => void>()},
}));

import {newSession} from '../../app/common/renderer/actions/SessionBuilder.js';
import {SET_SESSION_DETAILS} from '../../app/common/renderer/actions/SessionInspector.js';
import WDSessionStarter from '../../app/common/renderer/lib/appium/session-starter.js';

const FAKE_DRIVER_SERVER = {hostname: '127.0.0.1', port: 12123, path: '/'};

describe('Attaching to a session by its ID', function () {
  let sessionId: string;
  let server: Awaited<ReturnType<typeof startAppiumFakeDriverServer>>;

  const attach = async (id: string) => {
    const dispatch = vi.fn<(action: unknown) => void>();
    const builder = {server: {remote: {...FAKE_DRIVER_SERVER}}, serverType: 'remote', runningAppiumSessions: []};
    const isAttached = await newSession(null, id)(dispatch, (() => ({builder})) as never, undefined);
    return {isAttached, dispatch};
  };

  beforeAll(async function () {
    server = await startAppiumFakeDriverServer(FAKE_DRIVER_SERVER.port, FAKE_DRIVER_SERVER.hostname);
    ({sessionId} = await WDSessionStarter.newSession(FAKE_DRIVER_SERVER, {
      platformName: 'Fake',
      'appium:deviceName': 'Fake',
      'appium:app': path.resolve(__dirname, '..', 'fixtures', 'fake-app.xml'),
    }));
  });

  afterAll(async function () {
    await server.close();
  });

  it('should use the capabilities of the running session', async function () {
    const {isAttached, dispatch} = await attach(sessionId);

    expect(isAttached).toBe(true);
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: SET_SESSION_DETAILS,
        driver: expect.objectContaining({
          sessionId,
          capabilities: expect.objectContaining({platformName: 'Fake', deviceName: 'Fake'}),
        }),
      }),
    );
  });

  it('should fail if the session is not running', async function () {
    const {isAttached, dispatch} = await attach('unknown');

    expect(isAttached).toBe(false);
    expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({type: SET_SESSION_DETAILS}));
  });
});
