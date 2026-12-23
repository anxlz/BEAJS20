import {
  CompleteMultipartUploadCommandOutput,
  DeleteObjectCommand,
  DeleteObjectCommandOutput,
  DeleteObjectsCommand,
  DeleteObjectsCommandOutput,
  GetObjectCommand,
  GetObjectCommandOutput,
  ListObjectsV2Command,
  ListObjectsV2CommandOutput,
  ObjectCannedACL,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import {
  StorageApproachEnum,
  UploadApproachEnum,
} from '../enum/multer.enum.js';
import type { IFile } from '../type/multer.types.js';

@Injectable()
export class S3Service {
  private s3Client?: S3Client;

  constructor(private readonly configService: ConfigService) {}

  // Created On First Use
  private get client(): S3Client {
    if (!this.s3Client) {
      const endpoint = this.configService.get<string>('AWS_ENDPOINT');
      this.s3Client = new S3Client({
        region: this.configService.getOrThrow<string>('AWS_REGION'),
        credentials: {
          accessKeyId:
            this.configService.getOrThrow<string>('AWS_ACCESS_KEY_ID'),
          secretAccessKey: this.configService.getOrThrow<string>(
            'AWS_SECRET_ACCESS_KEY',
          ),
        },
        // Local S3 Only
        ...(endpoint ? { endpoint, forcePathStyle: true } : {}),
      });
    }
    return this.s3Client;
  }

  private get bucket(): string {
    return this.configService.getOrThrow<string>('AWS_BUCKET_NAME');
  }

  private get appName(): string {
    return this.configService.get<string>('APPLICATION_NAME', 'ecommerce');
  }

  private get expires(): number {
    return Number(this.configService.get<string>('AWS_EXPIRES_IN', '120'));
  }

  async uploadAsset({
    storageApproach = StorageApproachEnum.MEMORY,
    Bucket = this.bucket,
    ACL,
    path = 'general',
    file,
    ContentType,
  }: {
    storageApproach?: StorageApproachEnum;
    Bucket?: string;
    ACL?: ObjectCannedACL;
    path?: string;
    file: IFile;
    ContentType?: string;
  }): Promise<string> {
    const command = new PutObjectCommand({
      Bucket,
      ACL,
      Key: `${this.appName}/${path}/${randomUUID()}__${file.originalname}`,
      Body:
        storageApproach === StorageApproachEnum.MEMORY
          ? file.buffer
          : createReadStream(file.path),
      ContentType: file.mimetype || ContentType,
    });

    await this.client.send(command);
    return command.input.Key as string;
  }

  async uploadLargeAsset({
    storageApproach = StorageApproachEnum.DISK,
    Bucket = this.bucket,
    ACL,
    path = 'general',
    file,
    ContentType,
    partSize = 5,
  }: {
    storageApproach?: StorageApproachEnum;
    Bucket?: string;
    ACL?: ObjectCannedACL;
    path?: string;
    file: IFile;
    ContentType?: string;
    partSize?: number;
  }): Promise<CompleteMultipartUploadCommandOutput> {
    const uploadFile = new Upload({
      client: this.client,
      params: {
        Bucket,
        ACL,
        Key: `${this.appName}/${path}/${randomUUID()}__${file.originalname}`,
        Body:
          storageApproach === StorageApproachEnum.MEMORY
            ? file.buffer
            : createReadStream(file.path),
        ContentType: file.mimetype || ContentType,
      },
      partSize: partSize * 1024 * 1024,
    });

    return await uploadFile.done();
  }

  async uploadAssets({
    storageApproach = StorageApproachEnum.MEMORY,
    uploadApproach = UploadApproachEnum.SMALL,
    Bucket = this.bucket,
    ACL,
    path = 'general',
    files,
    ContentType,
    partSize,
  }: {
    storageApproach?: StorageApproachEnum;
    uploadApproach?: UploadApproachEnum;
    Bucket?: string;
    ACL?: ObjectCannedACL;
    path?: string;
    files: IFile[];
    ContentType?: string;
    partSize?: number;
  }): Promise<string[]> {
    if (uploadApproach === UploadApproachEnum.SMALL) {
      return await Promise.all(
        files.map((file) =>
          this.uploadAsset({
            Bucket,
            path,
            ACL,
            ContentType,
            storageApproach,
            file,
          }),
        ),
      );
    }

    const data = await Promise.all(
      files.map((file) =>
        this.uploadLargeAsset({
          Bucket,
          path,
          ACL,
          ContentType,
          storageApproach,
          file,
          partSize,
        }),
      ),
    );
    return data.map((item) => item.Key as string);
  }

  async createPreSignedUploadLink({
    Bucket = this.bucket,
    path = 'general',
    Originalname,
    ContentType,
    expiresIn = this.expires,
  }: {
    Bucket?: string;
    path?: string;
    Originalname: string;
    ContentType: string;
    expiresIn?: number;
  }): Promise<{ Key: string; url: string }> {
    const command = new PutObjectCommand({
      Bucket,
      Key: `${this.appName}/${path}/${randomUUID()}__${Originalname}`,
      ContentType,
    });

    const url = await getSignedUrl(this.client, command, { expiresIn });
    return { url, Key: command.input.Key as string };
  }

  async getAsset({
    Bucket = this.bucket,
    Key,
  }: {
    Bucket?: string;
    Key: string;
  }): Promise<GetObjectCommandOutput> {
    return await this.client.send(new GetObjectCommand({ Bucket, Key }));
  }

  async createPreSignedFetchLink({
    Bucket = this.bucket,
    Key,
    expiresIn = this.expires,
    download,
    fileName,
  }: {
    Bucket?: string;
    Key: string;
    expiresIn?: number;
    download?: string;
    fileName?: string;
  }): Promise<string> {
    const command = new GetObjectCommand({
      Bucket,
      Key,
      ResponseContentDisposition:
        download === 'true'
          ? `attachment; filename="${fileName || Key.split('/').pop()}"`
          : undefined,
    });

    return await getSignedUrl(this.client, command, { expiresIn });
  }

  async deleteAsset({
    Bucket = this.bucket,
    Key,
  }: {
    Bucket?: string;
    Key: string;
  }): Promise<DeleteObjectCommandOutput> {
    return await this.client.send(new DeleteObjectCommand({ Bucket, Key }));
  }

  async deleteAssets({
    Bucket = this.bucket,
    Keys,
    Quiet = false,
  }: {
    Bucket?: string;
    Keys: { Key: string }[];
    Quiet?: boolean;
  }): Promise<DeleteObjectsCommandOutput> {
    return await this.client.send(
      new DeleteObjectsCommand({
        Bucket,
        Delete: { Objects: Keys, Quiet },
      }),
    );
  }

  async listFolderDir({
    Bucket = this.bucket,
    prefix,
  }: {
    Bucket?: string;
    prefix: string;
  }): Promise<ListObjectsV2CommandOutput> {
    return await this.client.send(
      new ListObjectsV2Command({
        Bucket,
        Prefix: `${this.appName}/${prefix}`,
      }),
    );
  }

  async deleteFolderByPrefix({
    Bucket = this.bucket,
    prefix,
  }: {
    Bucket?: string;
    prefix: string;
  }): Promise<number> {
    const result = await this.listFolderDir({ Bucket, prefix });
    const Keys = (result.Contents ?? []).map((item) => ({
      Key: item.Key as string,
    }));

    // Empty Folder
    if (!Keys.length) {
      return 0;
    }
    await this.deleteAssets({ Bucket, Keys });
    return Keys.length;
  }
}
