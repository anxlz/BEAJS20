import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import type { IUser } from '../interface/user.interface.js';
import { User } from '../../model/user.model.js';
import { DatabaseRepository } from './database.repository.js';

@Injectable()
export class UserRepository extends DatabaseRepository<IUser> {
  constructor(
    @InjectModel(User.name) protected override readonly model: Model<IUser>,
  ) {
    super(model);
  }
}
