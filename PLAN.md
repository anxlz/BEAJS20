# Category & Brand Plan

Plan only. Nothing here is implemented yet. It follows the same structure as the `user` module: `modules/category` and `modules/brand`, each with `controller`, `service`, `module`, `dto/`, plus a model in `src/model/` and a repository in `src/common/repository/` that extends `DatabaseRepository`.

Both resources are almost the same, so they share rules. Differences are marked.

---

## 1. Schema Design

### Category (`src/model/category.model.ts`)

| Field | Type | Rules |
| ----- | ---- | ----- |
| `name` | String | required, trim, 2-50 chars, **unique** |
| `slug` | String | required, lowercase, **unique**, built from `name` (spaces become `-`) |
| `description` | String | optional, trim, max 500 chars |
| `image` | String | optional (stays empty until the file upload lesson) |
| `createdBy` | ObjectId, ref `User` | required, the admin who created it |
| `updatedBy` | ObjectId, ref `User` | optional |
| `status` | Number | `UserStatusEnum` style: `ARCHIVE = 0`, `ACTIVE = 1` (default `ACTIVE`) |
| `createdAt`, `updatedAt` | Date | `timestamps: true` |

### Brand (`src/model/brand.model.ts`)

Same fields, with `logo` instead of `image`. A brand has no `description`.

### Relations

- A product points to one category and one brand: `Product.category` and `Product.brand` (ObjectId refs). Products are still in memory, so this link is added when products move to MongoDB.
- Indexes: `name` unique, `slug` unique, `status`.
- The unique index also counts archived documents. A new category cannot reuse the name of an archived one.

### Hooks (same as the user model)

- `find`, `findOne`, `countDocuments`: hide `ARCHIVE` unless `paranoid: false`.
- `updateOne`, `updateMany`, `findOneAndUpdate`: restore (`status: ACTIVE`) only targets archived documents, archive only targets active ones.
- `deleteOne`, `deleteMany`, `findOneAndDelete`: only archived documents are deleted, unless `force: true`.
- `pre('save')`: build `slug` from `name` when `name` changes.
- `pre(['updateOne', 'findOneAndUpdate'])`: rebuild `slug` when the update changes `name`.

---

## 2. Endpoints & Roles

Roles use the existing `@Auth(role)` decorator. `ADMIN` passes every `USER` route.

### Category (`/category`)

| Method | Route | Role | What it does |
| ------ | ----- | ---- | ------------ |
| POST | `/category` | ADMIN | Create a category |
| GET | `/category` | Public | List active categories (`page`, `limit`, `search`) |
| GET | `/category/archived` | ADMIN | List archived categories (declared before `:categoryId`) |
| GET | `/category/:categoryId` | Public | Get one active category |
| PATCH | `/category/:categoryId` | ADMIN | Update `name`, `description` (at least one field) |
| DELETE | `/category/:categoryId` | ADMIN | Freeze (soft delete) |
| PATCH | `/category/:categoryId/restore` | ADMIN | Restore a frozen category |
| DELETE | `/category/:categoryId/force` | ADMIN | Delete a frozen category for good |

### Brand (`/brand`)

Exactly the same routes and roles under `/brand` and `:brandId`.

### Response shape

```json
{ "message": "Done create category", "data": { "id": "...", "name": "Phones", "slug": "phones" } }
```

List responses add `"total"`, `"page"`, `"limit"` next to `data`.

---

## 3. DTOs & Validation

All DTOs use class-validator with `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })` at class level.

| DTO | Fields |
| --- | ------ |
| `CreateCategoryDto` | `name` (`@Length(2, 50)`, trimmed), `description?` (`@IsOptional @MaxLength(500)`) |
| `UpdateCategoryDto` | `name?`, `description?`, class decorated with `@AtLeastOneField()` |
| `CategoryIdDto` | `categoryId` (`@IsMongoId()`) used with `@Param()` |
| `ListQueryDto` | `page` (`@Transform` to number, `@Min(1)`, default 1), `limit` (`@Min(1) @Max(50)`, default 10), `search?` (`@IsString`) |
| `CreateBrandDto`, `UpdateBrandDto`, `BrandIdDto` | Same as category without `description` |

Rules:

- Extra fields such as `createdBy`, `slug` or `status` are rejected (400). The server sets them.
- `ListQueryDto` needs `transform: true` on the method level pipe (same idea as `GET /demo/pipe/method`).

---

## 4. Business Logic & Edge Cases

### Create

- `createdBy` comes from `@User()`, never from the body.
- Name check is case-insensitive and ignores extra spaces (`" Phones "` and `phones` are the same).
- Name used by an active document: `409 "Category exist"`.
- Name used by an archived document: `409 "Category exist and frozen, restore it"` (the lookup uses `paranoid: false`).
- Two requests at the same time: the unique index fails with code `11000`, which is mapped to the same `409`.

### Read

- Public list returns active documents only, newest first, with `total`.
- `search` matches `name` with a case-insensitive regex. The text is escaped first so `.` or `(` are not treated as regex.
- Unknown id: `404`. Bad id format: `400` (from `@IsMongoId`).
- An archived category is `404` on the public get.

### Update

- Only `name` and `description`. `updatedBy` is set from the admin.
- Same name as the current one is allowed (no change). A name used by another document is `409`.
- `slug` is rebuilt when `name` changes.
- Updating a frozen document is `404` (hidden by the hook).

### Freeze, restore, delete

- Freeze is a soft delete: `status = ARCHIVE`. It is blocked with `409` while active products use the category or brand.
- Restore only works on archived documents (`404` otherwise). If the slug is used by an active document it fails with `409`.
- Force delete only works on archived documents and only when no product (active or archived) points to it.
- Freezing a category does not freeze its products.

### Products link (when products move to MongoDB)

- `POST /products` checks that `category` and `brand` exist and are active, otherwise `404`.
- Freeze is blocked while active products use a category or brand, so active products never point to a frozen one.

### Security

- Every write route needs an `ADMIN` access token: `401` without a token, `403` with a `USER` token.
- Errors never include stack traces. Messages stay short.

### Tests to write with the implementation

- Unit: services (duplicate, archived duplicate, update same name, freeze blocked by products, restore conflict).
- DTO: name length, extra fields, query transform.
- e2e: `401` and `403` on write routes, public list and get, full freeze, restore, force delete flow.
