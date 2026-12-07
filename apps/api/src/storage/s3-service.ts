import { GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export interface StorageObjectItem {
  key: string;
  size: number;
  lastModified: string | null;
}

export class S3StorageService {
  private readonly client: S3Client;
  public readonly bucket: string;
  public readonly region: string;

  constructor(options: { bucket?: string; region?: string } = {}) {
    this.region = options.region ?? process.env['AWS_REGION'] ?? 'ap-southeast-2';
    this.bucket =
      options.bucket ?? process.env['S3_BUCKET'] ?? 'baas-storage-736865446290-ap-southeast-2';
    this.client = new S3Client({ region: this.region });
  }

  public async listObjects(prefix: string): Promise<StorageObjectItem[]> {
    const res = await this.client.send(
      new ListObjectsV2Command({
        Bucket: this.bucket,
        Prefix: prefix,
        MaxKeys: 100,
      }),
    );
    return (res.Contents ?? []).map((item) => ({
      key: item.Key ?? '',
      size: item.Size ?? 0,
      lastModified: item.LastModified ? item.LastModified.toISOString() : null,
    }));
  }

  public async createPresignedUploadUrl(key: string, contentType: string): Promise<string> {
    const cmd = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ContentType: contentType,
    });
    return getSignedUrl(this.client, cmd, { expiresIn: 300 });
  }

  public async createPresignedDownloadUrl(key: string): Promise<string> {
    const cmd = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
    });
    return getSignedUrl(this.client, cmd, { expiresIn: 300 });
  }
}
