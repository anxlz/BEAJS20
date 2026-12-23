import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseFilePipe,
  Patch,
  UploadedFile,
  UploadedFiles,
  UseInterceptors,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { Auth } from '../../common/decorator/auth.decorator.js';
import { Language } from '../../common/decorator/lang.decorator.js';
import { User } from '../../common/decorator/user.decorator.js';
import { LanguageEnum } from '../../common/enum/security.enum.js';
import { RoleEnum } from '../../common/enum/user.enum.js';
import { MulterInterceptor } from '../../common/interceptor/multer.interceptor.js';
import type { IFile } from '../../common/type/multer.types.js';
import {
  fileValidation,
  localFileUpload,
} from '../../common/utils/multer/local.multer.js';
import type { HUser } from '../../model/user.model.js';
import {
  UpdatePasswordDto,
  UpdateProfileDto,
  UserIdDto,
} from './dto/user.dto.js';
import { UserService } from './user.service.js';

// Class Level Pipe
@UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
@Controller('user')
export class UserController {
  constructor(private readonly userService: UserService) {}

  @Auth(RoleEnum.USER)
  @Get()
  async profile(@User() user: HUser, @Language() lang: LanguageEnum) {
    const data = await this.userService.profile(user);
    // Message By Language
    const message =
      lang === LanguageEnum.AR ? 'تم جلب الملف الشخصي' : 'Done get profile';
    return { message, data };
  }

  @Auth(RoleEnum.USER)
  @Patch()
  async updateProfile(@User() user: HUser, @Body() body: UpdateProfileDto) {
    const data = await this.userService.updateProfile(user, body);
    return { message: 'Done update profile', data };
  }

  @Auth(RoleEnum.USER)
  @Patch('password')
  async updatePassword(@User() user: HUser, @Body() body: UpdatePasswordDto) {
    await this.userService.updatePassword(user, body);
    return { message: 'Done update password, login again' };
  }

  @UseInterceptors(
    FileInterceptor('attachment', localFileUpload()),
    MulterInterceptor({ validation: fileValidation.image }),
  )
  @Auth(RoleEnum.USER)
  @Patch('profile-image')
  async profileImage(
    @User() user: HUser,
    @UploadedFile(new ParseFilePipe({ fileIsRequired: false })) file: IFile,
  ) {
    const profileImage = await this.userService.profileImage(user, file);
    return { message: 'Done update profile image', data: { profileImage } };
  }

  @UseInterceptors(
    FilesInterceptor('cover', 5, localFileUpload()),
    MulterInterceptor({ validation: fileValidation.image }),
  )
  @Auth(RoleEnum.USER)
  @Patch('profile-cover-image')
  async profileCoverImage(
    @User() user: HUser,
    @UploadedFiles(new ParseFilePipe({ fileIsRequired: false })) files: IFile[],
  ) {
    const coverImages = await this.userService.coverImages(user, files);
    return { message: 'Done update cover images', data: { coverImages } };
  }

  @Auth(RoleEnum.USER)
  @Get('profile-image')
  async getProfileImage(@User() user: HUser) {
    const url = await this.userService.getProfileImage(user);
    return { data: { url } };
  }

  @Auth(RoleEnum.USER)
  @Get('profile-cover-image')
  async getCoverImages(@User() user: HUser) {
    const urls = await this.userService.getCoverImages(user);
    return { data: { urls } };
  }

  // Before Dynamic Route
  @Auth(RoleEnum.USER)
  @Delete('profile-image')
  async removeProfileImage(@User() user: HUser) {
    await this.userService.removeProfileImage(user);
    return { message: 'Done remove profile image' };
  }

  @Auth(RoleEnum.USER)
  @Delete('freeze')
  async freeze(@User() user: HUser) {
    await this.userService.freeze(user);
    return { message: 'Done freeze account' };
  }

  @Auth(RoleEnum.ADMIN)
  @Patch(':userId/restore')
  async restore(@Param() { userId }: UserIdDto) {
    await this.userService.restore(userId);
    return { message: 'Done restore account' };
  }

  @Auth(RoleEnum.ADMIN)
  @Delete(':userId')
  async remove(@Param() { userId }: UserIdDto) {
    await this.userService.remove(userId);
    return { message: 'Done delete account' };
  }
}
