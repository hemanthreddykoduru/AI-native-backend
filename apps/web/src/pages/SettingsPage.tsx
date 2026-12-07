import { useState } from 'react';
import { Button } from '@heroui/react';
import { ConfirmDestructiveDialog, CopyField } from '@repo/ui';

export function SettingsPage() {
  const [confirmOpen, setConfirmOpen] = useState(false);

  return (
    <div className="max-w-lg space-y-6">
      <CopyField label="KMS Key ID (ap-southeast-2)" value="32a3ec6a-f3af-4155-b242-2a7100198ef6" />
      <CopyField label="S3 Storage Bucket" value="baas-storage-736865446290-ap-southeast-2" />
      <CopyField label="API Secret Key" value="sk_live_hidden" secret />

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
  );
}
