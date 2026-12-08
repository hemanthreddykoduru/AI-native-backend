import { useCallback, useEffect, useState } from 'react';
import { Button } from '@heroui/react';
import { CopyField, EmptyState, StatusPill } from '@repo/ui';

interface Bucket {
  id: string;
  name: string;
  public: boolean;
}

interface StoredObject {
  name: string;
  metadata: { size: number; mimetype: string };
  updated_at: string;
}

export interface StoragePageProps {
  orgId: string | null;
  project: { id: string; name: string; ref?: string } | null;
}

function encodeKey(key: string): string {
  return key.split('/').map(encodeURIComponent).join('/');
}

function formatBytes(size: number): string {
  if (size < 1024) return `${String(size)} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export function StoragePage({ orgId, project }: StoragePageProps) {
  const [buckets, setBuckets] = useState<Bucket[]>([]);
  const [bucket, setBucket] = useState<string | null>(null);
  const [objects, setObjects] = useState<StoredObject[]>([]);
  const [newBucket, setNewBucket] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [signedUrl, setSignedUrl] = useState<string | null>(null);

  const base = orgId && project ? `/api/orgs/${orgId}/projects/${project.id}/storage` : null;

  const loadBuckets = useCallback(async () => {
    if (!base) {
      setBuckets([]);
      setBucket(null);
      return;
    }
    try {
      const res = await fetch(`${base}/buckets`);
      if (!res.ok) {
        setError('Could not load buckets.');
        return;
      }
      const data = (await res.json()) as { buckets: Bucket[] };
      setBuckets(data.buckets);
      setBucket((current) =>
        current && data.buckets.some((entry) => entry.name === current)
          ? current
          : (data.buckets[0]?.name ?? null),
      );
    } catch {
      setError('Could not reach the API server.');
    }
  }, [base]);

  const loadObjects = useCallback(async () => {
    if (!base || !bucket) {
      setObjects([]);
      return;
    }
    try {
      const res = await fetch(`${base}/buckets/${encodeURIComponent(bucket)}/objects`);
      if (!res.ok) {
        setError('Could not list objects.');
        return;
      }
      const data = (await res.json()) as { objects: StoredObject[] };
      setObjects(data.objects);
    } catch {
      setError('Could not reach the API server.');
    }
  }, [base, bucket]);

  useEffect(() => {
    void loadBuckets();
  }, [loadBuckets]);

  useEffect(() => {
    setSignedUrl(null);
    void loadObjects();
  }, [loadObjects]);

  async function handleCreateBucket(e: React.FormEvent) {
    e.preventDefault();
    if (!base || !newBucket.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${base}/buckets`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: newBucket.trim() }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { message?: string } | null;
        setError(body?.message ?? 'Could not create the bucket.');
        return;
      }
      setNewBucket('');
      await loadBuckets();
    } finally {
      setBusy(false);
    }
  }

  async function handleUpload(file: File) {
    if (!base || !bucket) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `${base}/buckets/${encodeURIComponent(bucket)}/objects/${encodeKey(file.name)}`,
        {
          method: 'PUT',
          headers: { 'content-type': file.type || 'application/octet-stream' },
          body: file,
        },
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { message?: string } | null;
        setError(body?.message ?? 'Upload failed.');
        return;
      }
      await loadObjects();
    } catch {
      setError('Could not upload the file.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDownload(name: string) {
    if (!base || !bucket) return;
    try {
      const res = await fetch(
        `${base}/buckets/${encodeURIComponent(bucket)}/objects/${encodeKey(name)}`,
      );
      if (!res.ok) {
        setError('Download failed.');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = name.split('/').at(-1) ?? name;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setError('Could not download the file.');
    }
  }

  async function handleDelete(name: string) {
    if (!base || !bucket) return;
    setError(null);
    try {
      const res = await fetch(
        `${base}/buckets/${encodeURIComponent(bucket)}/objects/${encodeKey(name)}`,
        { method: 'DELETE' },
      );
      if (!res.ok) {
        setError('Could not delete the object.');
        return;
      }
      await loadObjects();
    } catch {
      setError('Could not delete the object.');
    }
  }

  async function handleSign(name: string) {
    if (!base || !bucket) return;
    setError(null);
    try {
      const res = await fetch(
        `${base}/buckets/${encodeURIComponent(bucket)}/sign/${encodeKey(name)}`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ expiresIn: 300 }),
        },
      );
      if (!res.ok) {
        setError('Could not create a signed URL.');
        return;
      }
      const data = (await res.json()) as { signedURL: string };
      setSignedUrl(`${window.location.origin}${data.signedURL}`);
    } catch {
      setError('Could not create a signed URL.');
    }
  }

  if (!orgId || !project) {
    return (
      <EmptyState
        title="Select a project"
        description="Storage buckets are scoped to a project. Create or select one in the sidebar."
      />
    );
  }

  return (
    <div className="space-y-5">
      <form onSubmit={(e) => void handleCreateBucket(e)} className="flex max-w-md gap-2">
        <input
          type="text"
          placeholder="New bucket name"
          value={newBucket}
          onChange={(e) => { setNewBucket(e.target.value); }}
          className="flex-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm"
        />
        <Button type="submit" size="sm" isDisabled={busy}>
          New bucket
        </Button>
      </form>

      {error ? (
        <p role="alert" className="text-xs text-[var(--status-danger)]">
          {error}
        </p>
      ) : null}

      {buckets.length === 0 ? (
        <EmptyState
          title="No buckets yet"
          description="Create a private bucket, then upload files through the console or the storage API."
        />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {buckets.map((entry) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => { setBucket(entry.name); }}
                className={`rounded-md border px-3 py-1.5 text-xs font-medium ${
                  bucket === entry.name
                    ? 'border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                    : 'border-[var(--border-default)] text-[var(--text-secondary)]'
                }`}
              >
                {entry.name}
              </button>
            ))}
          </div>

          {bucket ? (
            <div className="space-y-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-mono text-sm font-semibold">{bucket}</h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Private bucket. Object downloads require project access or a signed URL.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusPill status="healthy" label={`${String(objects.length)} objects`} />
                  <label className="cursor-pointer rounded-md border border-[var(--border-default)] px-3 py-1.5 text-xs font-medium">
                    {busy ? 'Uploading...' : 'Upload file'}
                    <input
                      type="file"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) void handleUpload(file);
                      }}
                    />
                  </label>
                </div>
              </div>

              {signedUrl ? <CopyField label="Signed URL (5 min)" value={signedUrl} /> : null}

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-[var(--text-muted)]">
                    <tr>
                      <th className="py-2 pr-4 font-medium">Object</th>
                      <th className="py-2 pr-4 font-medium">Size</th>
                      <th className="py-2 pr-4 font-medium">Type</th>
                      <th className="py-2 font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {objects.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-[var(--text-muted)]">
                          No objects in this bucket yet.
                        </td>
                      </tr>
                    ) : (
                      objects.map((object) => (
                        <tr key={object.name} className="border-t border-[var(--border-default)]">
                          <td className="py-2 pr-4 font-mono">{object.name}</td>
                          <td className="py-2 pr-4 text-[var(--text-secondary)]">
                            {formatBytes(object.metadata.size)}
                          </td>
                          <td className="py-2 pr-4 text-[var(--text-secondary)]">
                            {object.metadata.mimetype}
                          </td>
                          <td className="py-2">
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                className="text-[var(--text-secondary)] underline"
                                onClick={() => void handleDownload(object.name)}
                              >
                                Download
                              </button>
                              <button
                                type="button"
                                className="text-[var(--text-secondary)] underline"
                                onClick={() => void handleSign(object.name)}
                              >
                                Sign
                              </button>
                              <button
                                type="button"
                                className="text-[var(--status-danger)] underline"
                                onClick={() => void handleDelete(object.name)}
                              >
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
