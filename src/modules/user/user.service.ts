import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ProviderEnum, UserStatusEnum } from '../../common/enum/user.enum.js';
import type { IUser } from '../../common/interface/user.interface.js';
import { SecurityService } from '../../common/module/security/security.service.js';
import { UserRepository } from '../../common/repository/user.repository.js';
import { S3Service } from '../../common/service/s3.service.js';
import type { IFile } from '../../common/type/multer.types.js';
import { removeTempFiles } from '../../common/utils/multer/local.multer.js';
import type { HUser } from '../../model/user.model.js';
import type { UpdatePasswordDto, UpdateProfileDto } from './dto/user.dto.js';

@Injectable()
export class UserService {
  private readonly logger = new Logger(UserService.name);

  constructor(
    private readonly userRepository: UserRepository,
    private readonly securityService: SecurityService,
    private readonly s3Service: S3Service,
  ) {}

  // Own Data Readable
  async profile(user: HUser): Promise<IUser> {
    const data = user.toJSON();
    if (data.phone) {
      data.phone = this.securityService.decrypt(data.phone);
    }
    return data;
  }

  async updateProfile(
    user: HUser,
    { username, phone, gender, DOB }: UpdateProfileDto,
  ): Promise<IUser> {
    // Save Runs Hooks
    user.set({ username, phone, gender, DOB });
    await user.save();
    return await this.profile(user);
  }

  async updatePassword(
    user: HUser,
    { oldPassword, password }: UpdatePasswordDto,
  ): Promise<void> {
    if (user.provider !== ProviderEnum.SYSTEM) {
      throw new BadRequestException('Google account has no password');
    }
    if (!(await this.securityService.compare(oldPassword, user.password))) {
      throw new BadRequestException('Invalid old password');
    }
    if (oldPassword === password) {
      throw new BadRequestException('New password must be different');
    }
    // Update Skips Hooks
    await this.userRepository.updateOne({
      filter: { _id: user._id },
      update: {
        password: await this.securityService.hash(password),
        changeCredentialsTime: new Date(),
      },
    });
  }

  // Soft Delete
  async freeze(user: HUser): Promise<void> {
    const result = await this.userRepository.updateOne({
      filter: { _id: user._id },
      update: {
        status: UserStatusEnum.ARCHIVE,
        changeCredentialsTime: new Date(),
      },
    });
    if (!result.matchedCount) {
      throw new NotFoundException('Account not found');
    }
  }

  async restore(userId: string): Promise<void> {
    // Hook Targets Archived
    const result = await this.userRepository.updateOne({
      filter: { _id: userId },
      update: { status: UserStatusEnum.ACTIVE },
    });
    if (!result.matchedCount) {
      throw new NotFoundException('Archived account not found');
    }
  }

  async remove(userId: string): Promise<void> {
    // Hook Targets Archived
    const result = await this.userRepository.deleteOne({
      filter: { _id: userId },
    });
    if (!result.deletedCount) {
      throw new NotFoundException('Archived account not found');
    }
    // Delete User Folder
    await this.cleanBucket(() =>
      this.s3Service.deleteFolderByPrefix({ prefix: `user/${userId}/` }),
    );
  }

  // ---------- Images ----------
  async profileImage(user: HUser, file: IFile): Promise<string> {
    // Keep Old Key
    const oldKey = user.profileImage;
    try {
      const key = await this.s3Service.uploadAsset({
        path: `user/${String(user._id)}`,
        file,
      });
      await this.userRepository.updateOne({
        filter: { _id: user._id },
        update: { profileImage: key },
      });
      // Delete Old Image
      if (oldKey) {
        await this.cleanBucket(() =>
          this.s3Service.deleteAsset({ Key: oldKey }),
        );
      }
      return key;
    } finally {
      await removeTempFiles([file]);
    }
  }

  async coverImages(user: HUser, files: IFile[]): Promise<string[]> {
    // Keep Old Keys
    const old = (user.coverImages ?? []).map((Key) => ({ Key }));
    try {
      const keys = await this.s3Service.uploadAssets({
        path: `user/${String(user._id)}/cover`,
        files,
      });
      await this.userRepository.updateOne({
        filter: { _id: user._id },
        update: { coverImages: keys },
      });
      // Delete Old Images
      if (old.length) {
        await this.cleanBucket(() =>
          this.s3Service.deleteAssets({ Keys: old }),
        );
      }
      return keys;
    } finally {
      await removeTempFiles(files);
    }
  }

  async getProfileImage(user: HUser): Promise<string> {
    if (!user.profileImage) {
      throw new NotFoundException('No profile image');
    }
    return await this.s3Service.createPreSignedFetchLink({
      Key: user.profileImage,
    });
  }

  async getCoverImages(user: HUser): Promise<string[]> {
    return await Promise.all(
      (user.coverImages ?? []).map((Key) =>
        this.s3Service.createPreSignedFetchLink({ Key }),
      ),
    );
  }

  async removeProfileImage(user: HUser): Promise<void> {
    if (!user.profileImage) {
      throw new NotFoundException('No profile image');
    }
    await this.s3Service.deleteAsset({ Key: user.profileImage });
    await this.userRepository.updateOne({
      filter: { _id: user._id },
      update: { $unset: { profileImage: 1 } },
    });
  }

  // Bucket Errors Only Logged
  private async cleanBucket(action: () => Promise<unknown>): Promise<void> {
    try {
      await action();
    } catch (error) {
      this.logger.warn(`Bucket cleanup failed: ${String(error)}`);
    }
  }
}
