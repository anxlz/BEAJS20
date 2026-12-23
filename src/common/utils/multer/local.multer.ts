import { BadRequestException } from '@nestjs/common';
import type { Request } from 'express';
import { fileTypeFromBuffer, fileTypeFromFile } from 'file-type';
import multer from 'multer';
import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { StorageApproachEnum } from '../../enum/multer.enum.js';
import type { IFile } from '../../type/multer.types.js';

export const fileValidation = {
  image: ['image/jpg', 'image/jpeg', 'image/png', 'image/gif'],
  files: ['application/pdf', 'application/json'],
};

// Multer Options
export const localFileUpload = ({
  maxFileSize = 5,
  storageApproach = StorageApproachEnum.MEMORY,
}: {
  maxFileSize?: number;
  storageApproach?: StorageApproachEnum;
} = {}) => {
  const storage =
    storageApproach === StorageApproachEnum.MEMORY
      ? multer.memoryStorage()
      : multer.diskStorage({
          filename(
            _req: Request,
            file: IFile,
            callback: (error: Error | null, filename: string) => void,
          ) {
            callback(null, randomUUID() + file.originalname);
          },
          destination(
            _req: Request,
            _file: IFile,
            callback: (error: Error | null, destination: string) => void,
          ) {
            callback(null, tmpdir());
          },
        });

  return { storage, limits: { fileSize: maxFileSize * 1024 * 1024 } };
};

// Remove Temp Files
export const removeTempFiles = async (files: IFile[]): Promise<void> => {
  await Promise.all(
    files
      .filter((file) => file.path)
      .map((file) => rm(file.path, { force: true })),
  );
};

export const processFile = async ({
  file,
  validation = [],
}: {
  file: IFile;
  validation?: string[];
}): Promise<IFile> => {
  // No Types Means Any
  if (validation.length) {
    // Read Real Type
    const result = file.path
      ? await fileTypeFromFile(file.path)
      : await fileTypeFromBuffer(file.buffer);

    if (!result || !validation.includes(result.mime)) {
      await removeTempFiles([file]);
      throw new BadRequestException('invalid file format');
    }
  }
  return file;
};

export const processFiles = async ({
  files,
  validation = [],
}: {
  files: IFile[];
  validation?: string[];
}): Promise<IFile[]> => {
  try {
    for (const file of files) {
      await processFile({ file, validation });
    }
  } catch (error) {
    // Clean Every Temp
    await removeTempFiles(files);
    throw error;
  }
  return files;
};

export const processFields = async ({
  fields,
  validation = [],
}: {
  fields: Record<string, IFile[]>;
  validation?: string[];
}): Promise<IFile[]> => {
  return await processFiles({
    files: Object.values(fields).flat(),
    validation,
  });
};

export const processMulterUpload = async ({
  req,
  isRequired = true,
  validation = [],
}: {
  req: Request;
  isRequired?: boolean;
  validation?: string[];
}): Promise<void> => {
  const files = req.files;
  const hasList = Array.isArray(files) && files.length > 0;
  const hasFields =
    !!files && !Array.isArray(files) && Object.keys(files).length > 0;

  if (isRequired && !req.file && !hasList && !hasFields) {
    throw new BadRequestException('File is required');
  }

  if (req.file) {
    await processFile({ file: req.file, validation });
  } else if (hasList) {
    await processFiles({ files: files as IFile[], validation });
  } else if (hasFields) {
    await processFields({
      fields: files as Record<string, IFile[]>,
      validation,
    });
  }
};
