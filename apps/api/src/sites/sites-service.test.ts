import { describe, expect, it } from 'vitest';
import { scanForSecretLeaks, SitesService } from './sites-service.js';

describe('SitesService and Key-Leak Scanner', () => {
  it('blocks deployment when a leaked key is detected', () => {
    const sites = new SitesService();
    const result = sites.deploySite({
      projectId: 'p1',
      repoUrl: 'https://github.com/org/app',
      branch: 'main',
      subdomain: 'my-app',
      sourceSample: 'const awsKey = "AKIAIOSFODNN7EXAMPLE";',
    });

    expect(result.status).toBe('blocked');
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]?.rule).toBe('AWS_ACCESS_KEY');
  });

  it('deploys clean repositories to subdomain', () => {
    const sites = new SitesService();
    const result = sites.deploySite({
      projectId: 'p1',
      repoUrl: 'https://github.com/org/app',
      branch: 'main',
      subdomain: 'clean-app',
      sourceSample: 'export const app = () => "hello";',
    });

    expect(result.status).toBe('deployed');
    expect(result.subdomain).toBe('clean-app.your-domain');
    expect(scanForSecretLeaks('const x = 1;')).toHaveLength(0);
  });
});
