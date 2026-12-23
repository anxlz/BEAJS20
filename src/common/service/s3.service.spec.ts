import { S3Client } from '@aws-sdk/client-s3';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { StorageApproachEnum } from '../enum/multer.enum.js';
import { S3Service } from './s3.service.js';

const env: Record<string, string> = {
  AWS_REGION: 'eu-central-1',
  AWS_ACCESS_KEY_ID: 'test-key',
  AWS_SECRET_ACCESS_KEY: 'test-secret',
  AWS_BUCKET_NAME: 'test-bucket',
  APPLICATION_NAME: 'shop',
};
const config = {
  get: (key: string, fallback?: string) => env[key] ?? fallback,
  getOrThrow: (key: string) => {
    if (!(key in env)) {
      throw new Error(`Missing ${key}`);
    }
    return env[key];
  },
};

describe('S3Service', () => {
  let service: S3Service;
  let send: ReturnType<typeof vi.spyOn>;
  const file = {
    originalname: 'a.png',
    mimetype: 'image/png',
    buffer: Buffer.from('x'),
  } as never;

  beforeEach(() => {
    send = vi.spyOn(S3Client.prototype, 'send').mockResolvedValue({} as never);
    service = new S3Service(config as never);
  });

  afterEach(() => {
    send.mockRestore();
  });

  it('uploadAsset puts the buffer under the app and path', async () => {
    const key = await service.uploadAsset({ path: 'user/1', file });

    expect(key).toMatch(/^shop\/user\/1\/[0-9a-f-]{36}__a\.png$/);
    const input = send.mock.calls[0][0].input;
    expect(input.Bucket).toBe('test-bucket');
    expect(input.Key).toBe(key);
    expect(input.Body).toBe((file as { buffer: Buffer }).buffer);
    expect(input.ContentType).toBe('image/png');
    // Private By Default
    expect(input.ACL).toBeUndefined();
  });

  it('uploadAsset can stream a disk file', async () => {
    const path = join(await mkdtemp(join(tmpdir(), 's3-')), 'a.png');
    await writeFile(path, 'x');

    const key = await service.uploadAsset({
      storageApproach: StorageApproachEnum.DISK,
      file: { originalname: 'a.png', path } as never,
    });

    expect(key).toMatch(/^shop\/general\//);
    expect(send.mock.calls[0][0].input.Body).toHaveProperty('path', path);
  });

  it('uploadAssets uploads every file', async () => {
    const keys = await service.uploadAssets({
      path: 'cover',
      files: [file, file],
    });
    expect(keys).toHaveLength(2);
    expect(keys[0]).not.toBe(keys[1]);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('createPreSignedFetchLink signs a link without any request', async () => {
    const url = await service.createPreSignedFetchLink({ Key: 'shop/a.png' });
    expect(url).toContain('test-bucket');
    expect(url).toContain('shop/a.png');
    expect(url).toContain('X-Amz-Signature=');
    expect(url).toContain('X-Amz-Expires=120');
    expect(send).not.toHaveBeenCalled();
  });

  it('createPreSignedFetchLink can force a download', async () => {
    const url = await service.createPreSignedFetchLink({
      Key: 'shop/a.png',
      download: 'true',
      fileName: 'me.png',
      expiresIn: 60,
    });
    expect(decodeURIComponent(url)).toContain('attachment; filename="me.png"');
    expect(url).toContain('X-Amz-Expires=60');
  });

  it('createPreSignedUploadLink returns the key and a signed link', async () => {
    const { url, Key } = await service.createPreSignedUploadLink({
      path: 'user/1',
      Originalname: 'b.png',
      ContentType: 'image/png',
    });
    expect(Key).toMatch(/^shop\/user\/1\/[0-9a-f-]{36}__b\.png$/);
    expect(url).toContain('X-Amz-Signature=');
  });

  it('deleteAsset and deleteAssets send the right commands', async () => {
    await service.deleteAsset({ Key: 'k1' });
    await service.deleteAssets({ Keys: [{ Key: 'k1' }, { Key: 'k2' }] });

    expect(send.mock.calls[0][0].input).toEqual({
      Bucket: 'test-bucket',
      Key: 'k1',
    });
    expect(send.mock.calls[1][0].input).toEqual({
      Bucket: 'test-bucket',
      Delete: { Objects: [{ Key: 'k1' }, { Key: 'k2' }], Quiet: false },
    });
  });

  it('deleteFolderByPrefix removes everything under the prefix', async () => {
    send.mockResolvedValueOnce({
      Contents: [{ Key: 'shop/user/1/a' }, { Key: 'shop/user/1/b' }],
    } as never);

    expect(await service.deleteFolderByPrefix({ prefix: 'user/1/' })).toBe(2);
    expect(send.mock.calls[0][0].input.Prefix).toBe('shop/user/1/');
    expect(send.mock.calls[1][0].input.Delete.Objects).toEqual([
      { Key: 'shop/user/1/a' },
      { Key: 'shop/user/1/b' },
    ]);
  });

  it('deleteFolderByPrefix does nothing for an empty folder', async () => {
    send.mockResolvedValueOnce({} as never);
    expect(await service.deleteFolderByPrefix({ prefix: 'user/2/' })).toBe(0);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('fails clearly when the aws settings are missing', async () => {
    const empty = new S3Service({
      get: (_key: string, fallback?: string) => fallback,
      getOrThrow: (key: string) => {
        throw new Error(`Missing ${key}`);
      },
    } as never);
    await expect(empty.deleteAsset({ Key: 'k' })).rejects.toThrow(
      /Missing AWS_BUCKET_NAME|Missing AWS_REGION/,
    );
  });

  it('uses a local endpoint when one is set', async () => {
    env.AWS_ENDPOINT = 'http://127.0.0.1:9000';
    try {
      const local = new S3Service(config as never);
      const url = await local.createPreSignedFetchLink({ Key: 'k' });
      expect(url.startsWith('http://127.0.0.1:9000/test-bucket/k')).toBe(true);
    } finally {
      delete env.AWS_ENDPOINT;
    }
  });
});
