import { useState } from 'react';
import { Button } from '@heroui/react';
import { CopyField, StatusPill } from '@repo/ui';

type StorageSubTab = 'buckets' | 'policies';

export function StoragePage() {
  const [subTab, setSubTab] = useState<StorageSubTab>('buckets');
  const [buckets, setBuckets] = useState<string[]>(['baas-storage-736865446290-ap-southeast-2']);
  const [newBucket, setNewBucket] = useState('');

  function handleCreateBucket(e: React.FormEvent) {
    e.preventDefault();
    if (!newBucket.trim()) return;
    setBuckets((prev) => [...prev, newBucket.trim()]);
    setNewBucket('');
  }

  return (
    <div className="space-y-6">
      <div className="flex gap-2 border-b border-[var(--border-default)] pb-2">
        {(['buckets', 'policies'] as StorageSubTab[]).map((t) => (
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
            {t}
          </button>
        ))}
      </div>

      {subTab === 'buckets' ? (
        <div className="space-y-4">
          <form onSubmit={handleCreateBucket} className="flex max-w-md gap-2">
            <input
              type="text"
              placeholder="New bucket name"
              value={newBucket}
              onChange={(e) => {
                setNewBucket(e.target.value);
              }}
              className="flex-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm"
            />
            <Button type="submit" size="sm">
              New bucket
            </Button>
          </form>

          {buckets.map((bucket) => (
            <div
              key={bucket}
              className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold">{bucket}</h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Private by default with all public ACLs and policies blocked.
                  </p>
                </div>
                <StatusPill status="healthy" label="ap-southeast-2" />
              </div>
              <CopyField label="Bucket ARN" value={`arn:aws:s3:::${bucket}`} />
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 text-xs text-[var(--text-secondary)]">
          Storage buckets enforce private-by-default access and signed URLs (`expiresIn: 300s`).
        </div>
      )}
    </div>
  );
}
