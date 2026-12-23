# BEAJS20

E-Commerce Application - NestJS (Redis, Email OTP, JWT, Gmail Signup, CORS, Middleware, Guards, Decorators, Global Module, Interceptors, Multer, AWS S3)

## Setup

1. Install: `npm install`
2. Start MongoDB and Redis
3. Copy `.env.example` to `.env.development` and set every value
4. Run: `npm run start:dev` (reads `.env.development`)
5. Production: set `NODE_ENV=production` and create `.env.production`

Gmail needs an App Password in `EMAIL_PASSWORD`. `EMAIL_HOST` and `EMAIL_PORT` are optional (use another SMTP server).

Image upload needs an S3 bucket: set `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` and `AWS_BUCKET_NAME`. The app starts without them, only the image routes fail. `AWS_ENDPOINT` is optional (a local S3 such as MinIO).

## Folder Structure

```
src/
  common/
    decorator/    auth, role, token, user, lang, MatchBetweenFields, AtLeastOneField
    enum/         user, security (+ LanguageEnum), email, multer
    event/        email.event.ts
    guard/        authentication, authorization
    interceptor/  watch, language, response, multer
    interface/    user, auth
    middleware/   authentication.middleware.ts
    module/       auth/auth.module.ts (SharedAuthModule), security/
    pipe/         zod-validation.pipe.ts
    repository/   database.repository.ts, user.repository.ts
    service/      cache (Redis), email, token (JWT), s3
    type/         multer.types.ts
    utils/        otp.ts, email.template.ts, multer/local.multer.ts
  model/          user.model.ts (schema + hooks)
  modules/
    authentication/   controller, service, module, dto/
    user/             controller, service, module, dto/
    product/
    demo/
PLAN.md           Category and Brand plan (not implemented yet)
```

## Routes

| Method | Route | Notes |
| ------ | ----- | ----- |
| GET | `/` | Hello World |
| POST | `/auth/signup` | Hashes password, encrypts phone, emails a 6 digit code |
| PATCH | `/auth/confirm-email` | `email`, `otp` |
| PATCH | `/auth/resend-confirm-email` | `email` |
| POST | `/auth/login` | Returns `access_token` and `refresh_token` |
| POST | `/auth/rotate-token` | Refresh token in `Authorization`, old pair is revoked |
| POST | `/auth/logout` | `flag`: `ONLY` (this session) or `ALL` (every device) |
| POST | `/auth/forgot-password` | Emails a code (same reply for unknown emails) |
| PATCH | `/auth/reset-password` | `email`, `otp`, `password`, `confirmPassword` |
| POST | `/auth/signup-gmail` | `idToken` from Google |
| POST | `/auth/login-gmail` | `idToken` from Google |
| GET | `/user` | Profile (`@Auth`, `@User`), message follows `Accept-Language` (`en` or `ar`) |
| PATCH | `/user` | `username`, `phone`, `gender`, `DOB` (at least one) |
| PATCH | `/user/password` | `oldPassword`, `password`, `confirmPassword` |
| PATCH | `/user/profile-image` | form-data `attachment` (one image, max 5 MB) |
| PATCH | `/user/profile-cover-image` | form-data `cover` (1 to 5 images), replaces the old ones |
| GET | `/user/profile-image` | Signed link (expires in `AWS_EXPIRES_IN` seconds) |
| GET | `/user/profile-cover-image` | Signed links of the cover images |
| DELETE | `/user/profile-image` | Deletes the profile image |
| DELETE | `/user/freeze` | Soft delete own account |
| PATCH | `/user/:userId/restore` | Admin only, restores a frozen account |
| DELETE | `/user/:userId` | Admin only, deletes a frozen account and its bucket folder |
| GET | `/demo/mw/public` | Excluded from the middleware |
| GET | `/demo/mw/private` | Needs `Authorization: Bearer <access_token>` (middleware) |
| POST | `/products` | Body validated with Zod |
| GET | `/products` | Query: `search`, `inStock`, `page`, `limit` |
| GET | `/products/:id` | `ParseIntPipe` on `id` |
| PATCH | `/products/:id` | At least one field, Zod validated |
| DELETE | `/products/:id` | Deletes one product |
| POST | `/demo/echo/:id` | `@Param`, `@Query`, `@Body`, `@Headers` |
| GET | `/demo/express` | `@Req` and `@Res` (Express) |
| GET | `/demo/slow` | 2s delay (RxJS `delay`) |
| POST | `/demo/pipe/param` | `ValidationPipe` on the param, `@ValidateIf` |
| GET | `/demo/pipe/method` | `@UsePipes` on the method, `@Transform` |
| PATCH | `/demo/pipe/global` | Global pipe, `@AtLeastOneField` |

## Notes

- Names in the assignment and in the code: AuthGuard is `AuthenticationGuard`, RolesGuard is `AuthorizationGuard`, `@Roles()` is `@Role()`. `@Auth(role, tokenType)` applies both guards, `@User()` reads `req.user`.
- Roles: `USER = 0`, `ADMIN = 1`. A route needs a role and higher roles pass (`user.role >= required`). An admin is made by setting `role: 1` in MongoDB.
- Tokens: access and refresh tokens have different secrets per role. Both tokens of one login share a `jti`. Logout `ONLY` saves the `jti` in Redis (revoked). Logout `ALL`, password change, reset password and freeze set `changeCredentialsTime`, which kills older tokens.
- OTP: the code is hashed in Redis (2 minutes). One active code per email, 3 codes per hour, 5 wrong tries lock the code.
- `SharedAuthModule` is `@Global()`: Redis client, `CacheService`, `EmailService`, `EmailEvent`, `TokenService`, `JwtService`, `UserRepository`, `SecurityService`, `OAuth2Client`.
- Pipes: global (`main.ts`), class (`AuthenticationController`, `UserController`), method and param (demo routes).
- CORS: `ORIGINS` (comma separated) or all origins when empty.
- Hooks (`user.model.ts`): hash password and encrypt phone on save, hide archived users on find, soft delete on update/delete (`paranoid: false` and `force: true` skip the hooks).
- The password is never returned. The phone is encrypted in the database and decrypted in `GET /user`.
- Interceptors (`common/interceptor`): `WatchInterceptor` logs the route and its execution time (`products`, `demo`). `LanguageInterceptor` reads `Accept-Language` (`en` default, `ar`) into `req.language`, `@Language()` reads it. `ResponseInterceptor` adds `statusCode` to every object response. The last two are global (`APP_INTERCEPTOR` in `AppModule`).
- Upload: `FileInterceptor` or `FilesInterceptor` runs Multer (`localFileUpload`, memory storage, 5 MB), then `MulterInterceptor({ validation })` checks that a file exists and reads its real type from the bytes (`file-type`), so a renamed text file is rejected with `invalid file format`.
- S3 (`S3Service`): files go to `<APPLICATION_NAME>/user/<id>/` and `.../cover/`. The bucket stays private, the app returns signed links. The database keeps only the keys (`profileImage`, `coverImages`). Replacing or deleting an image removes the old file, and deleting an account removes its folder.
- Project is ESM (`"type": "module"`): relative imports end in `.js`.
- Tests: `npm test` (unit), `npm run test:e2e` (fake database, Redis, email and S3)

## Postman Documentation

https://assignment20-e-commerce-api.docs.buildwithfern.com
