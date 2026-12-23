import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BadRequestException } from '@nestjs/common';
import { StorageApproachEnum } from '../../enum/multer.enum.js';
import {
  fileValidation,
  localFileUpload,
  processFields,
  processFile,
  processFiles,
  processMulterUpload,
  removeTempFiles,
} from './local.multer.js';

// Real File Signatures
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
const pdf = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF',
);
const text = Buffer.from('just some text, not an image');

const memoryFile = (buffer: Buffer, name = 'a.png') =>
  ({ originalname: name, buffer }) as never;

describe('local multer', () => {
  it('localFileUpload returns storage and the size limit in MB', () => {
    const options = localFileUpload({ maxFileSize: 2 });
    expect(options.limits.fileSize).toBe(2 * 1024 * 1024);
    expect(options.storage).toBeDefined();
    // Default Is 5 MB
    expect(localFileUpload().limits.fileSize).toBe(5 * 1024 * 1024);
  });

  it('localFileUpload builds disk storage', () => {
    const options = localFileUpload({
      storageApproach: StorageApproachEnum.DISK,
    });
    expect(options.storage).toBeDefined();
  });

  describe('processFile', () => {
    it('accepts a real png', async () => {
      const file = memoryFile(png);
      await expect(
        processFile({ file, validation: fileValidation.image }),
      ).resolves.toBe(file);
    });

    it('rejects a fake image by its real content', async () => {
      await expect(
        processFile({
          file: memoryFile(text, 'fake.png'),
          validation: fileValidation.image,
        }),
      ).rejects.toThrow(new BadRequestException('invalid file format'));
    });

    it('rejects a pdf when only images are allowed', async () => {
      await expect(
        processFile({
          file: memoryFile(pdf, 'a.pdf'),
          validation: fileValidation.image,
        }),
      ).rejects.toThrow('invalid file format');
    });

    it('accepts any type when validation is empty', async () => {
      const file = memoryFile(text, 'a.txt');
      await expect(processFile({ file })).resolves.toBe(file);
    });

    it('checks a disk file and keeps it when valid', async () => {
      const dir = await mkdtemp(join(tmpdir(), 'multer-'));
      const path = join(dir, 'ok.png');
      await writeFile(path, png);

      await processFile({
        file: { originalname: 'ok.png', path } as never,
        validation: fileValidation.image,
      });
      expect((await readFile(path)).length).toBe(png.length);
      await removeTempFiles([{ path } as never]);
    });

    it('deletes a disk file when invalid', async () => {
      const dir = await mkdtemp(join(tmpdir(), 'multer-'));
      const path = join(dir, 'bad.png');
      await writeFile(path, text);

      await expect(
        processFile({
          file: { originalname: 'bad.png', path } as never,
          validation: fileValidation.image,
        }),
      ).rejects.toThrow('invalid file format');
      await expect(readFile(path)).rejects.toThrow();
    });
  });

  it('processFiles rejects when one file is wrong and cleans disk files', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'multer-'));
    const good = join(dir, 'good.png');
    const bad = join(dir, 'bad.png');
    await writeFile(good, png);
    await writeFile(bad, text);

    await expect(
      processFiles({
        files: [
          { originalname: 'good.png', path: good },
          { originalname: 'bad.png', path: bad },
        ] as never,
        validation: fileValidation.image,
      }),
    ).rejects.toThrow('invalid file format');
    await expect(readFile(good)).rejects.toThrow();
    await expect(readFile(bad)).rejects.toThrow();
  });

  it('processFields checks every field', async () => {
    const fields = { a: [memoryFile(png)], b: [memoryFile(text)] };
    await expect(
      processFields({ fields, validation: fileValidation.image }),
    ).rejects.toThrow('invalid file format');
  });

  describe('processMulterUpload', () => {
    it('fails when a file is required and missing', async () => {
      await expect(processMulterUpload({ req: {} as never })).rejects.toThrow(
        new BadRequestException('File is required'),
      );
      await expect(
        processMulterUpload({ req: { files: [] } as never }),
      ).rejects.toThrow('File is required');
      await expect(
        processMulterUpload({ req: { files: {} } as never }),
      ).rejects.toThrow('File is required');
    });

    it('passes when the file is optional and missing', async () => {
      await expect(
        processMulterUpload({ req: {} as never, isRequired: false }),
      ).resolves.toBeUndefined();
    });

    it('checks a single file, a list and fields', async () => {
      const validation = fileValidation.image;
      await expect(
        processMulterUpload({
          req: { file: memoryFile(png) } as never,
          validation,
        }),
      ).resolves.toBeUndefined();
      await expect(
        processMulterUpload({
          req: { files: [memoryFile(png), memoryFile(text)] } as never,
          validation,
        }),
      ).rejects.toThrow('invalid file format');
      await expect(
        processMulterUpload({
          req: { files: { cover: [memoryFile(png)] } } as never,
          validation,
        }),
      ).resolves.toBeUndefined();
    });
  });
});
