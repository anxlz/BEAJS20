import { MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import {
  GenderEnum,
  ProviderEnum,
  RoleEnum,
  UserStatusEnum,
} from '../common/enum/user.enum.js';
import type { IUser } from '../common/interface/user.interface.js';
import { SecurityModule } from '../common/module/security/security.module.js';
import { SecurityService } from '../common/module/security/security.service.js';

@Schema({
  timestamps: true,
  strictQuery: true,
  toObject: { virtuals: true },
  toJSON: {
    virtuals: true,
    // Hide Password
    transform: (_doc, ret: Record<string, unknown>) => {
      delete ret.password;
      return ret;
    },
  },
})
export class User implements IUser {
  @Prop({
    type: String,
    required: true,
    minlength: 2,
    maxlength: 25,
    trim: true,
  })
  firstName: string;

  @Prop({
    type: String,
    required: true,
    minlength: 2,
    maxlength: 25,
    trim: true,
  })
  lastName: string;

  username?: string;

  @Prop({
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
  })
  email: string;

  @Prop({
    type: String,
    required: function (this: HUser) {
      return this.provider === ProviderEnum.SYSTEM;
    },
  })
  password: string;

  @Prop({ type: String })
  phone?: string;

  @Prop({ type: Number, enum: GenderEnum, default: GenderEnum.MALE })
  gender: GenderEnum;

  @Prop({ type: Number, enum: RoleEnum, default: RoleEnum.USER })
  role: RoleEnum;

  @Prop({ type: Number, enum: ProviderEnum, default: ProviderEnum.SYSTEM })
  provider: ProviderEnum;

  @Prop({ type: Number, enum: UserStatusEnum, default: UserStatusEnum.ACTIVE })
  status: UserStatusEnum;

  @Prop({ type: Date })
  DOB?: Date;

  @Prop({ type: Date })
  confirmEmail?: Date;

  @Prop({ type: String })
  image?: string;

  // Bucket Key
  @Prop({ type: String })
  profileImage?: string;

  // Bucket Keys
  @Prop({ type: [String], default: [] })
  coverImages?: string[];

  @Prop({ type: Date })
  changeCredentialsTime?: Date;
}

const userSchema = SchemaFactory.createForClass(User);

// Username Virtual
userSchema
  .virtual('username')
  .set(function (this: HUser, value: string) {
    const [firstName, lastName] = value?.split(' ') || [];
    this.set({ firstName, lastName });
  })
  .get(function (this: HUser) {
    return `${this.firstName} ${this.lastName}`;
  });

export type HUser = HydratedDocument<IUser>;

export const UserModel = MongooseModule.forFeatureAsync([
  {
    name: User.name,
    imports: [SecurityModule],
    inject: [SecurityService],
    useFactory: (securityService: SecurityService) => {
      const schema = userSchema;

      // Hide Archived
      schema.pre(['find', 'findOne', 'countDocuments'], function () {
        const query = this.getFilter() as Record<string, unknown>;
        if (query.paranoid !== false) {
          this.setQuery({ ...query, status: { $ne: UserStatusEnum.ARCHIVE } });
        }
      });

      // Update Status
      schema.pre(['updateOne', 'updateMany', 'findOneAndUpdate'], function () {
        const query = this.getFilter();
        const update = (this.getUpdate() ?? {}) as {
          status?: UserStatusEnum;
          $set?: { status?: UserStatusEnum };
        };
        const status = update.status ?? update.$set?.status;

        if (status === UserStatusEnum.ACTIVE) {
          // Restore Archived
          this.setQuery({ ...query, status: UserStatusEnum.ARCHIVE });
        } else if (status === UserStatusEnum.ARCHIVE) {
          this.setQuery({ ...query, status: UserStatusEnum.ACTIVE });
        }
      });

      // Soft Delete
      schema.pre(['deleteOne', 'deleteMany', 'findOneAndDelete'], function () {
        const query = this.getFilter() as Record<string, unknown>;
        if (query.force !== true) {
          this.setQuery({ ...query, status: UserStatusEnum.ARCHIVE });
        }
      });

      // Hash And Encrypt
      schema.pre('save', async function (this: HUser) {
        if (this.isModified('password')) {
          this.password = await securityService.hash(this.password);
        }
        if (this.isModified('phone') && this.phone) {
          this.phone = securityService.encrypt(this.phone);
        }
      });

      return schema;
    },
  },
]);
