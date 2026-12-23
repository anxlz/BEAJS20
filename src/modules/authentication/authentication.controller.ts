import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Req,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { Auth } from '../../common/decorator/auth.decorator.js';
import { TokenTypeEnum } from '../../common/enum/security.enum.js';
import { RoleEnum } from '../../common/enum/user.enum.js';
import type { IAuth } from '../../common/interface/auth.interface.js';
import { AuthenticationService } from './authentication.service.js';
import {
  ConfirmEmailDto,
  EmailDto,
  GmailDto,
  LoginDto,
  LogoutDto,
  ResetPasswordDto,
  SignupDto,
} from './dto/authentication.dto.js';

// Class Level Pipe
@UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
@Controller('auth')
export class AuthenticationController {
  constructor(private readonly authenticationService: AuthenticationService) {}

  @Post('signup')
  async signup(@Body() body: SignupDto) {
    const data = await this.authenticationService.signup(body);
    return { message: 'Done signup', data };
  }

  @Patch('confirm-email')
  async confirmEmail(@Body() body: ConfirmEmailDto) {
    await this.authenticationService.confirmEmail(body);
    return { message: 'Done confirm email' };
  }

  @Patch('resend-confirm-email')
  async resendConfirmEmail(@Body() body: EmailDto) {
    await this.authenticationService.resendConfirmEmail(body);
    return { message: 'Done resend confirm email' };
  }

  @HttpCode(HttpStatus.OK)
  @Post('login')
  async login(@Body() body: LoginDto) {
    const data = await this.authenticationService.login(body);
    return { message: 'Done login', data };
  }

  // Refresh Token Only
  @Auth(RoleEnum.USER, TokenTypeEnum.REFRESH)
  @HttpCode(HttpStatus.OK)
  @Post('rotate-token')
  async rotateToken(@Req() req: IAuth) {
    const data = await this.authenticationService.rotateToken(req);
    return { message: 'Done rotate token', data };
  }

  @Auth(RoleEnum.USER)
  @HttpCode(HttpStatus.OK)
  @Post('logout')
  async logout(@Body() body: LogoutDto, @Req() req: IAuth) {
    await this.authenticationService.logout(body, req);
    return { message: 'Done logout' };
  }

  @HttpCode(HttpStatus.OK)
  @Post('forgot-password')
  async forgotPassword(@Body() body: EmailDto) {
    await this.authenticationService.forgotPassword(body);
    return { message: 'If the account exists a code was sent' };
  }

  @Patch('reset-password')
  async resetPassword(@Body() body: ResetPasswordDto) {
    await this.authenticationService.resetPassword(body);
    return { message: 'Done reset password' };
  }

  @Post('signup-gmail')
  async signupWithGmail(@Body() body: GmailDto) {
    const data = await this.authenticationService.signupWithGmail(body);
    return { message: 'Done signup', data };
  }

  @HttpCode(HttpStatus.OK)
  @Post('login-gmail')
  async loginWithGmail(@Body() body: GmailDto) {
    const data = await this.authenticationService.loginWithGmail(body);
    return { message: 'Done login', data };
  }
}
