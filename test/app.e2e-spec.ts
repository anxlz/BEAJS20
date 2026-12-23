import {
  Global,
  INestApplication,
  Module,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { OAuth2Client } from 'google-auth-library';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppController } from './../src/app.controller.js';
import { AppService } from './../src/app.service.js';
import {
  ProviderEnum,
  RoleEnum,
  UserStatusEnum,
} from './../src/common/enum/user.enum.js';
import { EmailEvent } from './../src/common/event/email.event.js';
import { LanguageInterceptor } from './../src/common/interceptor/language.interceptor.js';
import { ResponseInterceptor } from './../src/common/interceptor/response.interceptor.js';
import { SecurityService } from './../src/common/module/security/security.service.js';
import { UserRepository } from './../src/common/repository/user.repository.js';
import { CacheService } from './../src/common/service/cache.service.js';
import { S3Service } from './../src/common/service/s3.service.js';
import { TokenService } from './../src/common/service/token.service.js';
import { AuthenticationController } from './../src/modules/authentication/authentication.controller.js';
import { AuthenticationService } from './../src/modules/authentication/authentication.service.js';
import { DemoModule } from './../src/modules/demo/demo.module.js';
import { ProductsModule } from './../src/modules/product/products.module.js';
import { UserController } from './../src/modules/user/user.controller.js';
import { UserService } from './../src/modules/user/user.service.js';
import { FakeCache } from './fake-cache.js';

// ---------- Fakes ----------
const secrets: Record<string, string> = {
  ACCESS_USER_TOKEN_SECRET: 'access-user',
  REFRESH_USER_TOKEN_SECRET: 'refresh-user',
  ACCESS_ADMIN_TOKEN_SECRET: 'access-admin',
  REFRESH_ADMIN_TOKEN_SECRET: 'refresh-admin',
  ENCRYPTION_KEY: 'test-encryption-key',
  SALT_ROUND: '4',
};
const fakeConfig = {
  get: (key: string, fallback?: string) => secrets[key] ?? fallback,
  getOrThrow: (key: string) => secrets[key],
} as unknown as ConfigService;
const security = new SecurityService(fakeConfig);

class FakeUser {
  [key: string]: any;
  private phoneChanged = false;

  constructor(data: Record<string, any>) {
    Object.assign(
      this,
      {
        gender: 0,
        role: RoleEnum.USER,
        provider: ProviderEnum.SYSTEM,
        status: UserStatusEnum.ACTIVE,
      },
      data,
    );
    if (data.username) {
      [this.firstName, this.lastName] = data.username.split(' ');
      delete this.username;
    }
  }

  set(values: Record<string, any>) {
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined) {
        continue;
      }
      if (key === 'username') {
        [this.firstName, this.lastName] = value.split(' ');
      } else {
        this[key] = value;
        this.phoneChanged ||= key === 'phone';
      }
    }
  }

  // Like The Save Hook
  save() {
    if (this.phoneChanged) {
      this.phone = security.encrypt(this.phone);
      this.phoneChanged = false;
    }
    return Promise.resolve(this);
  }

  toJSON() {
    const { password: _password, phoneChanged: _changed, ...rest } = this;
    return {
      ...rest,
      id: this._id,
      username: `${this.firstName} ${this.lastName}`,
    };
  }
}

let users: FakeUser[] = [];
const matches = (user: FakeUser, filter: Record<string, any>) =>
  Object.entries(filter).every(([key, value]) => {
    if (key === 'paranoid' || key === 'force') {
      return true;
    }
    if (value && typeof value === 'object' && '$exists' in value) {
      return (user[key] !== undefined) === value.$exists;
    }
    return String(user[key]) === String(value);
  });

const fakeUserRepository = {
  findOne: ({ filter }: { filter: Record<string, any> }) =>
    Promise.resolve(
      users.find(
        (u) =>
          matches(u, filter) &&
          (filter.paranoid === false || u.status !== UserStatusEnum.ARCHIVE),
      ) ?? null,
    ),
  createOne: async ({ data }: { data: Record<string, any> }) => {
    const user = new FakeUser({
      ...data,
      // Valid Mongo Id
      _id: (1000 + users.length).toString(16).padStart(24, '0'),
      password: data.password && (await security.hash(data.password)),
      phone: data.phone && security.encrypt(data.phone),
    });
    users.push(user);
    return user;
  },
  updateOne: ({
    filter,
    update,
  }: {
    filter: Record<string, any>;
    update: Record<string, any>;
  }) => {
    // Status Hook Rules
    const needed =
      update.status === UserStatusEnum.ACTIVE
        ? UserStatusEnum.ARCHIVE
        : UserStatusEnum.ACTIVE;
    const user = users.find(
      (u) =>
        matches(u, filter) &&
        (update.status === undefined || u.status === needed),
    );
    if (user) {
      const { $unset, ...values } = update;
      Object.assign(user, values);
      // Like Mongo Unset
      Object.keys($unset ?? {}).forEach((key) => delete user[key]);
    }
    return Promise.resolve({ matchedCount: user ? 1 : 0 });
  },
  deleteOne: ({ filter }: { filter: Record<string, any> }) => {
    const user = users.find(
      (u) => matches(u, filter) && u.status === UserStatusEnum.ARCHIVE,
    );
    users = users.filter((u) => u !== user);
    return Promise.resolve({ deletedCount: user ? 1 : 0 });
  },
};

let cache = new FakeCache();
let sentCodes: { subject: string; to: string; code: number }[] = [];
const fakeEmailEvent = {
  sendCode: (data: { subject: string; to: string; code: number }) =>
    sentCodes.push(data),
};

// In Memory Bucket
let bucket = new Map<string, string>();
let uploads = 0;
const fakeS3 = {
  uploadAsset: ({
    path,
    file,
  }: {
    path: string;
    file: { originalname: string; mimetype: string };
  }) => {
    const key = `ecommerce/${path}/${++uploads}__${file.originalname}`;
    bucket.set(key, file.mimetype);
    return Promise.resolve(key);
  },
  uploadAssets: ({
    path,
    files,
  }: {
    path: string;
    files: { originalname: string; mimetype: string }[];
  }) => Promise.all(files.map((file) => fakeS3.uploadAsset({ path, file }))),
  deleteAsset: ({ Key }: { Key: string }) => {
    bucket.delete(Key);
    return Promise.resolve({});
  },
  deleteAssets: ({ Keys }: { Keys: { Key: string }[] }) => {
    Keys.forEach(({ Key }) => bucket.delete(Key));
    return Promise.resolve({});
  },
  deleteFolderByPrefix: ({ prefix }: { prefix: string }) => {
    const found = [...bucket.keys()].filter((key) =>
      key.startsWith(`ecommerce/${prefix}`),
    );
    found.forEach((key) => bucket.delete(key));
    return Promise.resolve(found.length);
  },
  createPreSignedFetchLink: ({ Key }: { Key: string }) =>
    Promise.resolve(`https://bucket.test/${Key}?signed=1`),
};

@Global()
@Module({
  providers: [
    { provide: ConfigService, useValue: fakeConfig },
    { provide: SecurityService, useValue: security },
    { provide: UserRepository, useValue: fakeUserRepository },
    { provide: CacheService, useFactory: () => cache },
    { provide: EmailEvent, useValue: fakeEmailEvent },
    { provide: S3Service, useValue: fakeS3 },
    { provide: OAuth2Client, useValue: {} },
    JwtService,
    TokenService,
  ],
  exports: [
    ConfigService,
    SecurityService,
    UserRepository,
    CacheService,
    EmailEvent,
    S3Service,
    OAuth2Client,
    JwtService,
    TokenService,
  ],
})
class TestSharedModule {}

// No Database Needed
describe('E-Commerce API (e2e)', () => {
  let app: INestApplication<App>;
  let tokenService: TokenService;
  const http = () => request(app.getHttpServer());

  beforeEach(async () => {
    users = [];
    sentCodes = [];
    cache = new FakeCache();
    bucket = new Map();

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [TestSharedModule, ProductsModule, DemoModule],
      controllers: [AppController, AuthenticationController, UserController],
      providers: [
        AppService,
        AuthenticationService,
        UserService,
        // Same As AppModule
        { provide: APP_INTERCEPTOR, useClass: LanguageInterceptor },
        { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    // Same As Main
    app.useGlobalPipes(new ValidationPipe());
    await app.init();
    tokenService = app.get(TokenService);
  });

  afterEach(async () => {
    await app.close();
  });

  // ---------- Part One ----------
  it('GET / returns hello', () => {
    return http().get('/').expect(200).expect('Hello World!');
  });

  it('POST /products creates a product', async () => {
    const res = await http()
      .post('/products')
      .send({ name: 'Phone', price: 100, stock: 3 })
      .expect(201);

    expect(res.body.product).toMatchObject({ id: 1, name: 'Phone', stock: 3 });
  });

  it('POST /products rejects invalid body', async () => {
    const res = await http()
      .post('/products')
      .send({ name: 'P', price: -5 })
      .expect(400);

    expect(res.body.message).toBe('Validation failed');
    expect(res.body.errors).toHaveLength(2);
  });

  it('GET /products/:id rejects a non-number id', () => {
    return http().get('/products/abc').expect(400);
  });

  it('GET /products/:id returns 404 when missing', () => {
    return http().get('/products/99').expect(404);
  });

  it('PATCH /products/:id rejects an empty body', async () => {
    await http().post('/products').send({ name: 'Phone', price: 100 });
    await http().patch('/products/1').send({}).expect(400);
  });

  it('GET /products validates query pipes', async () => {
    await http().get('/products?page=abc').expect(400);
    await http().get('/products?inStock=maybe').expect(400);
    await http().get('/products?page=1&limit=5').expect(200);
  });

  it('POST /demo/echo/:id returns request data', async () => {
    const res = await http()
      .post('/demo/echo/7?lang=en')
      .set('User-Agent', 'test-agent')
      .send({ hi: 'there' })
      .expect(201);

    expect(res.body).toEqual({
      statusCode: 201,
      param: '7',
      query: { lang: 'en' },
      body: { hi: 'there' },
      userAgent: 'test-agent',
    });
  });

  it('GET /demo/express uses req and res', async () => {
    const res = await http().get('/demo/express').expect(200);
    expect(res.body.platform).toBe('express');
  });

  // ---------- Part Two ----------
  it('POST /demo/pipe/param uses ValidateIf (param pipe)', async () => {
    await http()
      .post('/demo/pipe/param')
      .send({ type: 'email', email: 'a@b.com' })
      .expect(201);
    await http().post('/demo/pipe/param').send({ type: 'email' }).expect(400);
    await http()
      .post('/demo/pipe/param')
      .send({ type: 'email', email: 'a@b.com', extra: 1 })
      .expect(400);
  });

  it('GET /demo/pipe/method transforms the flag (method pipe)', async () => {
    const res = await http().get('/demo/pipe/method?flag=true').expect(200);

    expect(res.body).toMatchObject({ flag: true, type: 'boolean' });
    await http().get('/demo/pipe/method?flag=maybe').expect(400);
  });

  it('PATCH /demo/pipe/global needs one field (global pipe)', async () => {
    await http().patch('/demo/pipe/global').send({}).expect(400);
    await http()
      .patch('/demo/pipe/global')
      .send({ username: 'Sara Ali' })
      .expect(200);
  });

  // ---------- Part Three ----------
  const signup = {
    username: 'Ahmed Ali',
    email: 'ahmed@test.com',
    phone: '+201142951602',
    password: 'Mahmoud@12345',
    confirmPassword: 'Mahmoud@12345',
  };
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
  const lastCode = () => String(sentCodes.at(-1)?.code);

  // Signup Confirm Login
  const register = async (body = signup) => {
    await http().post('/auth/signup').send(body).expect(201);
    await http()
      .patch('/auth/confirm-email')
      .send({ email: body.email, otp: lastCode() })
      .expect(200);
    const res = await http()
      .post('/auth/login')
      .send({ email: body.email, password: body.password })
      .expect(200);
    return res.body.data as { access_token: string; refresh_token: string };
  };

  const makeAdmin = async () => {
    const admin = await fakeUserRepository.createOne({
      data: {
        email: 'admin@test.com',
        username: 'Admin Boss',
        password: 'Admin@12345',
        confirmEmail: new Date(),
        role: RoleEnum.ADMIN,
      },
    });
    return (await tokenService.createLoginCredentials(admin as never))
      .access_token;
  };

  describe('signup and confirm', () => {
    it('creates a user and sends a code', async () => {
      const res = await http().post('/auth/signup').send(signup).expect(201);

      expect(res.body.message).toBe('Done signup');
      expect(res.body.data).toMatchObject({
        email: 'ahmed@test.com',
        username: 'Ahmed Ali',
      });
      expect(res.body.data.password).toBeUndefined();
      expect(sentCodes).toHaveLength(1);
      expect(lastCode()).toMatch(/^\d{6}$/);
    });

    it('rejects a used email', async () => {
      await http().post('/auth/signup').send(signup).expect(201);
      await http().post('/auth/signup').send(signup).expect(409);
    });

    it('rejects wrong confirmPassword', async () => {
      const res = await http()
        .post('/auth/signup')
        .send({ ...signup, confirmPassword: 'nope' })
        .expect(400);

      expect(res.body.message).toContain('confirmPassword must match password');
    });

    it('blocks extra fields (class pipe)', async () => {
      const res = await http()
        .post('/auth/signup')
        .send({ ...signup, role: 1 })
        .expect(400);

      expect(res.body.message).toContain('property role should not exist');
    });

    it('blocks login until the email is confirmed', async () => {
      await http().post('/auth/signup').send(signup).expect(201);
      const body = { email: signup.email, password: signup.password };

      const res = await http().post('/auth/login').send(body).expect(403);
      expect(res.body.message).toBe('Please confirm your email first');

      await http()
        .patch('/auth/confirm-email')
        .send({ email: signup.email, otp: '000000' })
        .expect(400);
      await http()
        .patch('/auth/confirm-email')
        .send({ email: signup.email, otp: lastCode() })
        .expect(200);
      await http().post('/auth/login').send(body).expect(200);
    });

    it('resend needs the old code to expire first', async () => {
      await http().post('/auth/signup').send(signup).expect(201);
      await http()
        .patch('/auth/resend-confirm-email')
        .send({ email: signup.email })
        .expect(429);
    });
  });

  describe('login and profile', () => {
    it('returns tokens and wrong data gives 404', async () => {
      const tokens = await register();
      expect(tokens.access_token).toBeTruthy();
      expect(tokens.refresh_token).toBeTruthy();

      await http()
        .post('/auth/login')
        .send({ email: signup.email, password: 'Wrong@12345' })
        .expect(404);
    });

    it('GET /user needs a valid access token', async () => {
      const tokens = await register();

      const missing = await http().get('/user').expect(401);
      expect(missing.body.message).toBe('missing authorization');
      await http().get('/user').set(bearer('garbage')).expect(401);

      // Refresh Is Not Access
      const wrongType = await http()
        .get('/user')
        .set(bearer(tokens.refresh_token))
        .expect(401);
      expect(wrongType.body.message).toBe('invalid signature');

      const res = await http()
        .get('/user')
        .set(bearer(tokens.access_token))
        .expect(200);
      expect(res.body.data).toMatchObject({
        email: 'ahmed@test.com',
        username: 'Ahmed Ali',
        phone: '+201142951602',
      });
      expect(res.body.data.password).toBeUndefined();
    });

    it('PATCH /user updates the profile', async () => {
      const tokens = await register();
      const auth = bearer(tokens.access_token);

      const res = await http()
        .patch('/user')
        .set(auth)
        .send({ username: 'Sara Ali', phone: '+201012345678' })
        .expect(200);
      expect(res.body.data).toMatchObject({
        username: 'Sara Ali',
        phone: '+201012345678',
      });

      await http().patch('/user').set(auth).send({}).expect(400);
      await http().patch('/user').set(auth).send({ role: 1 }).expect(400);
    });

    it('PATCH /user/password changes the password', async () => {
      const tokens = await register();
      const body = {
        oldPassword: signup.password,
        password: 'Brand@12345',
        confirmPassword: 'Brand@12345',
      };

      await http()
        .patch('/user/password')
        .set(bearer(tokens.access_token))
        .send({ ...body, oldPassword: 'Wrong@12345' })
        .expect(400);
      await http()
        .patch('/user/password')
        .set(bearer(tokens.access_token))
        .send(body)
        .expect(200);

      // Old Session Ended
      await http().get('/user').set(bearer(tokens.access_token)).expect(401);
      await http()
        .post('/auth/login')
        .send({ email: signup.email, password: signup.password })
        .expect(404);
      const login = await http()
        .post('/auth/login')
        .send({ email: signup.email, password: 'Brand@12345' })
        .expect(200);
      await http()
        .get('/user')
        .set(bearer(login.body.data.access_token))
        .expect(200);
    });
  });

  describe('rotate token and logout', () => {
    it('rotates a refresh token once', async () => {
      const tokens = await register();

      // Access Cannot Rotate
      await http()
        .post('/auth/rotate-token')
        .set(bearer(tokens.access_token))
        .expect(401);

      const res = await http()
        .post('/auth/rotate-token')
        .set(bearer(tokens.refresh_token))
        .expect(200);
      expect(res.body.data.access_token).toBeTruthy();

      // Old Pair Revoked
      await http().get('/user').set(bearer(tokens.access_token)).expect(401);
      await http()
        .post('/auth/rotate-token')
        .set(bearer(tokens.refresh_token))
        .expect(401);
      await http()
        .get('/user')
        .set(bearer(res.body.data.access_token))
        .expect(200);
    });

    it('logout ONLY ends one session', async () => {
      const first = await register();
      const second = (
        await http()
          .post('/auth/login')
          .send({ email: signup.email, password: signup.password })
          .expect(200)
      ).body.data;

      await http()
        .post('/auth/logout')
        .set(bearer(first.access_token))
        .send({ flag: 'ONLY' })
        .expect(200);

      await http().get('/user').set(bearer(first.access_token)).expect(401);
      await http().get('/user').set(bearer(second.access_token)).expect(200);
    });

    it('logout ALL ends every session', async () => {
      const first = await register();
      const second = (
        await http()
          .post('/auth/login')
          .send({ email: signup.email, password: signup.password })
          .expect(200)
      ).body.data;

      await http()
        .post('/auth/logout')
        .set(bearer(first.access_token))
        .send({ flag: 'ALL' })
        .expect(200);

      await http().get('/user').set(bearer(first.access_token)).expect(401);
      await http().get('/user').set(bearer(second.access_token)).expect(401);

      // New Login Works
      const login = await http()
        .post('/auth/login')
        .send({ email: signup.email, password: signup.password })
        .expect(200);
      await http()
        .get('/user')
        .set(bearer(login.body.data.access_token))
        .expect(200);
    });

    it('logout rejects a bad flag', async () => {
      const tokens = await register();
      await http()
        .post('/auth/logout')
        .set(bearer(tokens.access_token))
        .send({ flag: 'EVERY' })
        .expect(400);
    });
  });

  describe('forgot and reset password', () => {
    it('resets the password with the emailed code', async () => {
      await register();
      sentCodes = [];

      // Same Answer Always
      await http()
        .post('/auth/forgot-password')
        .send({ email: 'nobody@test.com' })
        .expect(200);
      expect(sentCodes).toHaveLength(0);

      await http()
        .post('/auth/forgot-password')
        .send({ email: signup.email })
        .expect(200);
      expect(sentCodes).toHaveLength(1);

      const reset = {
        email: signup.email,
        password: 'Reset@12345',
        confirmPassword: 'Reset@12345',
      };
      await http()
        .patch('/auth/reset-password')
        .send({ ...reset, otp: '000000' })
        .expect(400);
      await http()
        .patch('/auth/reset-password')
        .send({ ...reset, otp: lastCode() })
        .expect(200);

      await http()
        .post('/auth/login')
        .send({ email: signup.email, password: 'Reset@12345' })
        .expect(200);
    });
  });

  describe('freeze and roles', () => {
    it('freeze hides the account until an admin restores it', async () => {
      const tokens = await register();
      const adminToken = await makeAdmin();
      const userId = users.find((u) => u.email === signup.email)?._id;

      await http()
        .delete('/user/freeze')
        .set(bearer(tokens.access_token))
        .expect(200);

      // Frozen Account Hidden
      await http().get('/user').set(bearer(tokens.access_token)).expect(401);
      await http()
        .post('/auth/login')
        .send({ email: signup.email, password: signup.password })
        .expect(404);
      await http().post('/auth/signup').send(signup).expect(409);

      await http()
        .patch(`/user/${userId}/restore`)
        .set(bearer(adminToken))
        .expect(200);
      const login = await http()
        .post('/auth/login')
        .send({ email: signup.email, password: signup.password })
        .expect(200);
      await http()
        .get('/user')
        .set(bearer(login.body.data.access_token))
        .expect(200);
    });

    it('a user gets 403 on admin routes', async () => {
      const tokens = await register();
      const userId = users.find((u) => u.email === signup.email)?._id;

      const res = await http()
        .patch(`/user/${userId}/restore`)
        .set(bearer(tokens.access_token))
        .expect(403);
      expect(res.body.message).toBe('Forbidden resource');
      await http()
        .delete(`/user/${userId}`)
        .set(bearer(tokens.access_token))
        .expect(403);
    });

    it('admin deletes only frozen accounts', async () => {
      const tokens = await register();
      const adminToken = await makeAdmin();
      const userId = users.find((u) => u.email === signup.email)?._id;

      await http()
        .delete(`/user/${userId}`)
        .set(bearer(adminToken))
        .expect(404);

      await http()
        .delete('/user/freeze')
        .set(bearer(tokens.access_token))
        .expect(200);
      await http()
        .delete(`/user/${userId}`)
        .set(bearer(adminToken))
        .expect(200);
      expect(users.some((u) => u.email === signup.email)).toBe(false);
    });

    it('rejects a bad user id param', async () => {
      const adminToken = await makeAdmin();
      await http()
        .patch('/user/abc/restore')
        .set(bearer(adminToken))
        .expect(400);
    });
  });

  describe('middleware', () => {
    it('excluded route is public, the rest need a token', async () => {
      const tokens = await register();

      await http().get('/demo/mw/public').expect(200);
      await http().get('/demo/mw/private').expect(401);
      const res = await http()
        .get('/demo/mw/private')
        .set(bearer(tokens.access_token))
        .expect(200);
      expect(res.body.email).toBe('ahmed@test.com');
    });
  });
  describe('interceptors', () => {
    it('adds statusCode to object responses only', async () => {
      const signupRes = await http().post('/auth/signup').send(signup);
      expect(signupRes.body.statusCode).toBe(201);

      const tokens = await (async () => {
        await http()
          .patch('/auth/confirm-email')
          .send({ email: signup.email, otp: lastCode() })
          .expect(200);
        const res = await http()
          .post('/auth/login')
          .send({ email: signup.email, password: signup.password })
          .expect(200);
        return res.body.data as { access_token: string };
      })();

      const profile = await http()
        .get('/user')
        .set(bearer(tokens.access_token))
        .expect(200);
      expect(profile.body.statusCode).toBe(200);
      expect(profile.body.data.email).toBe('ahmed@test.com');

      // Text Stays Text
      await http().get('/').expect(200).expect('Hello World!');
      // Errors Keep Their Shape
      const error = await http().get('/products/99').expect(404);
      expect(error.body.statusCode).toBe(404);
    });

    it('profile message follows accept-language', async () => {
      const tokens = await register();
      const get = (language?: string) => {
        const req = http().get('/user').set(bearer(tokens.access_token));
        return (language ? req.set('Accept-Language', language) : req).expect(
          200,
        );
      };

      expect((await get()).body.message).toBe('Done get profile');
      expect((await get('en-US,en;q=0.9')).body.message).toBe(
        'Done get profile',
      );
      expect((await get('ar')).body.message).toBe('تم جلب الملف الشخصي');
      expect((await get('ar-EG,ar;q=0.9')).body.message).toBe(
        'تم جلب الملف الشخصي',
      );
      expect((await get('fr')).body.message).toBe('Done get profile');
    });
  });

  describe('images', () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
      'base64',
    );
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF');
    const fake = Buffer.from('this is text, not a picture');

    it('needs a token', async () => {
      await http()
        .patch('/user/profile-image')
        .attach('attachment', png, 'a.png')
        .expect(401);
    });

    it('rejects a missing file, a wrong field and wrong content', async () => {
      const tokens = await register();
      const upload = () =>
        http().patch('/user/profile-image').set(bearer(tokens.access_token));

      const missing = await upload().field('x', '1').expect(400);
      expect(missing.body.message).toBe('File is required');

      const wrongField = await upload()
        .attach('file', png, 'a.png')
        .expect(400);
      expect(wrongField.body.message).toContain('Unexpected');

      const notImage = await upload()
        .attach('attachment', fake, 'fake.png')
        .expect(400);
      expect(notImage.body.message).toBe('invalid file format');

      await upload().attach('attachment', pdf, 'a.pdf').expect(400);
      expect(bucket.size).toBe(0);
    });

    it('rejects a file bigger than 5 MB', async () => {
      const tokens = await register();
      const big = Buffer.concat([png, Buffer.alloc(6 * 1024 * 1024)]);
      const res = await http()
        .patch('/user/profile-image')
        .set(bearer(tokens.access_token))
        .attach('attachment', big, 'big.png')
        .expect(413);
      expect(res.body.message).toBe('File too large');
    });

    it('uploads, reads, replaces and removes the profile image', async () => {
      const tokens = await register();
      const auth = bearer(tokens.access_token);
      const upload = () =>
        http()
          .patch('/user/profile-image')
          .set(auth)
          .attach('attachment', png, 'me.png');

      await http().get('/user/profile-image').set(auth).expect(404);

      const first = await upload().expect(200);
      const key = first.body.data.profileImage as string;
      expect(first.body.message).toBe('Done update profile image');
      expect(key).toMatch(/^ecommerce\/user\/[0-9a-f]{24}\/\d+__me\.png$/);
      expect(bucket.size).toBe(1);

      const link = await http()
        .get('/user/profile-image')
        .set(auth)
        .expect(200);
      expect(link.body.data.url).toBe(`https://bucket.test/${key}?signed=1`);

      // Old File Is Deleted
      const second = await upload().expect(200);
      expect(second.body.data.profileImage).not.toBe(key);
      expect(bucket.size).toBe(1);
      expect(bucket.has(key)).toBe(false);

      const profile = await http().get('/user').set(auth).expect(200);
      expect(profile.body.data.profileImage).toBe(
        second.body.data.profileImage,
      );

      await http().delete('/user/profile-image').set(auth).expect(200);
      expect(bucket.size).toBe(0);
      await http().delete('/user/profile-image').set(auth).expect(404);
      await http().get('/user/profile-image').set(auth).expect(404);
    });

    it('uploads up to 5 cover images and replaces the old ones', async () => {
      const tokens = await register();
      const auth = bearer(tokens.access_token);

      await http()
        .get('/user/profile-cover-image')
        .set(auth)
        .expect(200, {
          statusCode: 200,
          data: { urls: [] },
        });

      const two = await http()
        .patch('/user/profile-cover-image')
        .set(auth)
        .attach('cover', png, 'a.png')
        .attach('cover', png, 'b.png')
        .expect(200);
      expect(two.body.data.coverImages).toHaveLength(2);
      expect(bucket.size).toBe(2);

      const urls = await http()
        .get('/user/profile-cover-image')
        .set(auth)
        .expect(200);
      expect(urls.body.data.urls).toHaveLength(2);

      await http()
        .patch('/user/profile-cover-image')
        .set(auth)
        .attach('cover', png, 'c.png')
        .expect(200);
      expect(bucket.size).toBe(1);

      // Six Files Is Too Many
      let six = http().patch('/user/profile-cover-image').set(auth);
      for (let i = 0; i < 6; i++) {
        six = six.attach('cover', png, `f${i}.png`);
      }
      const tooMany = await six.expect(400);
      expect(tooMany.body.message).toBe('Unexpected file field - cover');
      expect(bucket.size).toBe(1);
    });

    it('one wrong cover file rejects all of them', async () => {
      const tokens = await register();
      const res = await http()
        .patch('/user/profile-cover-image')
        .set(bearer(tokens.access_token))
        .attach('cover', png, 'ok.png')
        .attach('cover', fake, 'bad.png')
        .expect(400);
      expect(res.body.message).toBe('invalid file format');
      expect(bucket.size).toBe(0);
    });

    it('deleting a frozen account removes its folder', async () => {
      const tokens = await register();
      const auth = bearer(tokens.access_token);
      await http()
        .patch('/user/profile-image')
        .set(auth)
        .attach('attachment', png, 'me.png')
        .expect(200);
      await http()
        .patch('/user/profile-cover-image')
        .set(auth)
        .attach('cover', png, 'a.png')
        .expect(200);
      expect(bucket.size).toBe(2);

      const userId = users.find((u) => u.email === signup.email)?._id;
      await http().delete('/user/freeze').set(auth).expect(200);
      await http()
        .delete(`/user/${userId}`)
        .set(bearer(await makeAdmin()))
        .expect(200);
      expect(bucket.size).toBe(0);
    });
  });
});
