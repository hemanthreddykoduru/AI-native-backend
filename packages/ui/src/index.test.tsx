import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  AppShell,
  AsyncBoundary,
  ConfirmDestructiveDialog,
  CopyField,
  PageHeader,
  RiskBadge,
  StatusPill,
} from './index.js';

describe('@repo/ui components', () => {
  it('renders AppShell and PageHeader', () => {
    const html = renderToStaticMarkup(
      <AppShell sidebar={<nav>Nav</nav>} header={<div>Header</div>}>
        <PageHeader title="Projects" description="Manage projects" />
      </AppShell>,
    );
    expect(html).toContain('Projects');
    expect(html).toContain('Manage projects');
    expect(html).toContain('Nav');
  });

  it('renders AsyncBoundary for all required states', () => {
    const loading = renderToStaticMarkup(
      <AsyncBoundary state="loading">
        <div>Content</div>
      </AsyncBoundary>,
    );
    expect(loading).toContain('aria-busy="true"');

    const empty = renderToStaticMarkup(
      <AsyncBoundary state="empty" emptyProps={{ title: 'No projects', description: 'Create one' }}>
        <div>Content</div>
      </AsyncBoundary>,
    );
    expect(empty).toContain('No projects');

    const error = renderToStaticMarkup(
      <AsyncBoundary state="error" errorProps={{ message: 'Failed', requestId: 'req-1' }}>
        <div>Content</div>
      </AsyncBoundary>,
    );
    expect(error).toContain('req-1');

    const denied = renderToStaticMarkup(
      <AsyncBoundary state="permission-denied">
        <div>Content</div>
      </AsyncBoundary>,
    );
    expect(denied).toContain('Permission denied');

    const offline = renderToStaticMarkup(
      <AsyncBoundary state="offline">
        <div>Content</div>
      </AsyncBoundary>,
    );
    expect(offline).toContain('You are offline');
    expect(offline).toContain('Content');
  });

  it('renders RiskBadge, StatusPill, and masks secrets in CopyField', () => {
    const html = renderToStaticMarkup(
      <div>
        <RiskBadge level="high" />
        <StatusPill status="healthy" label="Healthy" />
        <CopyField label="API Key" value="sk_live_secret_value" secret />
        <ConfirmDestructiveDialog
          open
          title="Delete project"
          description="This cannot be undone."
          resourceName="acme-api"
          onConfirm={() => {}}
          onCancel={() => {}}
        />
      </div>,
    );
    expect(html).toContain('High risk');
    expect(html).toContain('Healthy');
    expect(html).not.toContain('sk_live_secret_value');
    expect(html).toContain('acme-api');
  });
});
