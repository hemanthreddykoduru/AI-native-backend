import { randomUUID } from 'node:crypto';
import { AppError } from '@repo/contracts';

export interface SecretLeakFinding {
  rule: string;
  line: number;
  preview: string;
}

export interface SiteDeployment {
  id: string;
  projectId: string;
  repoUrl: string;
  branch: string;
  subdomain: string;
  status: 'deployed' | 'blocked';
  findings: SecretLeakFinding[];
  deployedAt: string;
}

const SECRET_PATTERNS: Array<{ rule: string; regex: RegExp }> = [
  { rule: 'AWS_ACCESS_KEY', regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { rule: 'GITHUB_PAT', regex: /\bghp_[A-Za-z0-9]{20,}\b/ },
  { rule: 'STRIPE_LIVE_KEY', regex: /\bsk_live_[A-Za-z0-9]{16,}\b/ },
  { rule: 'PRIVATE_KEY', regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
];

export function scanForSecretLeaks(content: string): SecretLeakFinding[] {
  const findings: SecretLeakFinding[] = [];
  const lines = content.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    for (const { rule, regex } of SECRET_PATTERNS) {
      if (regex.test(line)) {
        findings.push({
          rule,
          line: i + 1,
          preview: '[REDACTED SECRET MATCH]',
        });
      }
    }
  }
  return findings;
}

export class SitesService {
  private readonly deploymentsByProject = new Map<string, SiteDeployment[]>();

  public deploySite(input: {
    projectId: string;
    repoUrl: string;
    branch: string;
    subdomain: string;
    sourceSample?: string;
  }): SiteDeployment {
    if (!/^[a-z0-9-]+$/.test(input.subdomain)) {
      throw new AppError(
        'VALIDATION_ERROR',
        'Subdomain must contain only lowercase letters, numbers, and hyphens.',
        'Use a valid subdomain slug.',
      );
    }

    const findings = input.sourceSample ? scanForSecretLeaks(input.sourceSample) : [];
    const deployment: SiteDeployment = {
      id: randomUUID(),
      projectId: input.projectId,
      repoUrl: input.repoUrl,
      branch: input.branch,
      subdomain: `${input.subdomain}.your-domain`,
      status: findings.length > 0 ? 'blocked' : 'deployed',
      findings,
      deployedAt: new Date().toISOString(),
    };

    const list = this.deploymentsByProject.get(input.projectId) ?? [];
    list.unshift(deployment);
    this.deploymentsByProject.set(input.projectId, list);
    return deployment;
  }

  public listDeployments(projectId: string): SiteDeployment[] {
    return [...(this.deploymentsByProject.get(projectId) ?? [])];
  }
}
