import { useState } from 'react';
import { Button } from '@heroui/react';
import { ConfirmDestructiveDialog, CopyField } from '@repo/ui';

type SettingsSubTab = 'general' | 'api-keys' | 'infrastructure';

export function SettingsPage() {
  const [subTab, setSubTab] = useState<SettingsSubTab>('general');
  const [confirmOpen, setConfirmOpen] = useState(false);

  return (
    <div className="space-y-6">
      <div className="flex gap-2 border-b border-[var(--border-default)] pb-2">
        {(['general', 'api-keys', 'infrastructure'] as SettingsSubTab[]).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => {
              setSubTab(t);
            }}
            className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium capitalize ${
              subTab === t
                ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {t.replace('-', ' ')}
          </button>
        ))}
      </div>

      {subTab === 'general' ? (
        <div className="max-w-lg space-y-6">
          <div className="rounded-lg border border-[var(--status-danger)] bg-[var(--bg-surface)] p-5">
            <h2 className="text-sm font-semibold text-[var(--status-danger)]">Danger zone</h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Deleting an organization permanently removes its projects and environments.
            </p>
            <div className="mt-3">
              <Button
                variant="danger"
                onPress={() => {
                  setConfirmOpen(true);
                }}
              >
                Delete organization
              </Button>
            </div>
          </div>

          <ConfirmDestructiveDialog
            open={confirmOpen}
            title="Delete organization"
            description="This action cannot be undone."
            resourceName="delete-org"
            onConfirm={() => {
              setConfirmOpen(false);
            }}
            onCancel={() => {
              setConfirmOpen(false);
            }}
          />
        </div>
      ) : subTab === 'api-keys' ? (
        <div className="max-w-lg space-y-4">
          <CopyField label="Publishable Key" value="pk_live_project_public" />
          <CopyField label="API Secret Key" value="sk_live_hidden" secret />
        </div>
      ) : (
        <div className="max-w-lg space-y-4">
          <CopyField label="KMS Key ID (ap-southeast-2)" value="32a3ec6a-f3af-4155-b242-2a7100198ef6" />
          <CopyField label="S3 Storage Bucket" value="baas-storage-736865446290-ap-southeast-2" />
        </div>
      )}
    </div>
  );
}
