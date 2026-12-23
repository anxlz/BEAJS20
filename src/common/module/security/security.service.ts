import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import bcrypt from 'bcrypt';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto';

@Injectable()
export class SecurityService {
  constructor(private readonly configService: ConfigService) {}

  // Password Hash
  async hash(plaintext: string, minor: 'a' | 'b' = 'b'): Promise<string> {
    const saltRound = Number(
      this.configService.get<string>('SALT_ROUND', '12'),
    );
    const salt = await bcrypt.genSalt(saltRound, minor);
    return await bcrypt.hash(plaintext, salt);
  }

  async compare(plaintext: string, cipherText: string): Promise<boolean> {
    return await bcrypt.compare(plaintext, cipherText);
  }

  // Phone Encrypt
  encrypt(plaintext: string): string {
    const iv = randomBytes(16);
    const cipher = createCipheriv('aes-256-cbc', this.key(), iv);
    const encrypted = Buffer.concat([
      cipher.update(plaintext, 'utf8'),
      cipher.final(),
    ]);
    return `${iv.toString('hex')}:${encrypted.toString('hex')}`;
  }

  decrypt(cipherText: string): string {
    const [iv, encrypted] = cipherText.split(':');
    const decipher = createDecipheriv(
      'aes-256-cbc',
      this.key(),
      Buffer.from(iv, 'hex'),
    );
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(encrypted, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  }

  // 32 Byte Key
  private key(): Buffer {
    const secret = this.configService.getOrThrow<string>('ENCRYPTION_KEY');
    return createHash('sha256').update(secret).digest();
  }
}
