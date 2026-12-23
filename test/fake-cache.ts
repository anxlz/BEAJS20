import { CacheService } from '../src/common/service/cache.service.js';

// In Memory Redis
export class FakeCache extends CacheService {
  store = new Map<string, { value: string; expiresAt?: number }>();

  constructor() {
    super(undefined as never);
  }

  private alive(key: string) {
    const item = this.store.get(key);
    if (item?.expiresAt && item.expiresAt <= Date.now()) {
      this.store.delete(key);
      return undefined;
    }
    return item;
  }

  override set({
    key,
    value,
    ttl,
  }: {
    key: string;
    value: unknown;
    ttl?: number;
  }) {
    this.store.set(key, {
      value: typeof value === 'string' ? value : JSON.stringify(value),
      expiresAt: ttl ? Date.now() + ttl * 1000 : undefined,
    });
    return Promise.resolve('OK');
  }

  override get({ key }: { key: string }) {
    return Promise.resolve(this.alive(key)?.value ?? null);
  }

  override exist({ key }: { key: string }) {
    return Promise.resolve(!!this.alive(key));
  }

  override del({ key }: { key: string | string[] }) {
    const keys = Array.isArray(key) ? key : [key];
    let count = 0;
    for (const k of keys) {
      if (this.store.delete(k)) {
        count++;
      }
    }
    return Promise.resolve(count);
  }

  override ttl({ key }: { key: string }) {
    const item = this.alive(key);
    if (!item) {
      return Promise.resolve(-2);
    }
    if (!item.expiresAt) {
      return Promise.resolve(-1);
    }
    return Promise.resolve(Math.ceil((item.expiresAt - Date.now()) / 1000));
  }

  override expire({ key, ttl }: { key: string; ttl: number }) {
    const item = this.alive(key);
    if (item) {
      item.expiresAt = Date.now() + ttl * 1000;
    }
    return Promise.resolve(item ? 1 : 0);
  }

  override incr({ key }: { key: string }) {
    const item = this.alive(key);
    const next = Number(item?.value ?? 0) + 1;
    this.store.set(key, { value: String(next), expiresAt: item?.expiresAt });
    return Promise.resolve(next);
  }
}
