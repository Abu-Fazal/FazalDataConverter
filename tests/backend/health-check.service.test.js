import { checkDatabase, checkStorage, runHealthChecks } from '../../backend/src/core/observability/health-check.service.js';
import { config } from '../../backend/src/core/config/backend.config.js';

describe('health check service', () => {
  it('treats intentionally unconfigured dependencies as healthy', async () => {
    expect(config.mongoUri).toBeNull();

    await expect(checkDatabase()).resolves.toEqual({ status: 'not_configured' });
    await expect(checkStorage()).resolves.toEqual({ status: 'not_configured' });
    await expect(runHealthChecks()).resolves.toEqual({
      status: 'ok',
      checks: {
        database: { status: 'not_configured' },
        storage: { status: 'not_configured' },
      },
    });
  });
});
