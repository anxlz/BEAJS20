import { Inject, Injectable } from '@nestjs/common';
import type { createClient } from 'redis';
import type { EmailSubjectEnum } from '../enum/email.enum.js';

type RedisClient = ReturnType<typeof createClient>;

@Injectable()
export class CacheService {
  constructor(@Inject('REDIS_CLIENT') private readonly client: RedisClient) {}

  // ---------- Keys ----------
  otpKey({
    email,
    subject,
  }: {
    email: string;
    subject: EmailSubjectEnum;
  }): string {
    return `User::${email}::${subject}::OTP`;
  }

  otpTrialsKey(args: { email: string; subject: EmailSubjectEnum }): string {
    return `${this.otpKey(args)}::Trials`;
  }

  otpVerifyKey(args: { email: string; subject: EmailSubjectEnum }): string {
    return `${this.otpKey(args)}::Verify`;
  }

  revokeTokenKey({ userId, jti }: { userId: string; jti: string }): string {
    return `User::${userId}::Revoke_Token::${jti}`;
  }

  // ---------- Commands ----------
  async set({
    key,
    value,
    ttl,
  }: {
    key: string;
    value: unknown;
    ttl?: number;
  }) {
    const stored = typeof value === 'string' ? value : JSON.stringify(value);
    return await this.client.set(key, stored, ttl ? { EX: ttl } : {});
  }

  async get({ key }: { key: string }): Promise<string | null> {
    return await this.client.get(key);
  }

  async exist({ key }: { key: string }): Promise<boolean> {
    return (await this.client.exists(key)) === 1;
  }

  async del({ key }: { key: string | string[] }): Promise<number> {
    if (Array.isArray(key) && key.length === 0) {
      return 0;
    }
    return await this.client.del(key);
  }

  async ttl({ key }: { key: string }): Promise<number> {
    return await this.client.ttl(key);
  }

  async expire({ key, ttl }: { key: string; ttl: number }) {
    return await this.client.expire(key, ttl);
  }

  async incr({ key }: { key: string }): Promise<number> {
    return await this.client.incr(key);
  }
}
