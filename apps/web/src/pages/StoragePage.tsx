import { CopyField, StatusPill } from '@repo/ui';

export function StoragePage() {
  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold">Primary AWS S3 Bucket</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Private by default with all public ACLs and policies blocked.
            </p>
          </div>
          <StatusPill status="healthy" label="ap-southeast-2" />
        </div>
        <CopyField label="Bucket Name" value="baas-storage-736865446290-ap-southeast-2" />
        <CopyField
          label="Bucket ARN"
          value="arn:aws:s3:::baas-storage-736865446290-ap-southeast-2"
        />
      </div>
    </div>
  );
}
