import { Module } from '@nestjs/common';
import { UserController } from './user.controller.js';
import { UserService } from './user.service.js';

// Shared Module Is Global
@Module({
  controllers: [UserController],
  providers: [UserService],
})
export class UserModule {}
