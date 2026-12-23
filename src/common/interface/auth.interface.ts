import type { Request } from 'express';
import type { HUser } from '../../model/user.model.js';
import type { LanguageEnum } from '../enum/security.enum.js';

export type CTXType = 'http' | 'ws' | 'rpc';

export interface ITokenPayload {
  sub: string;
  jti: string;
  iat: number;
  exp: number;
  // Credentials Version
  cct: number;
  // Role Audience
  aud: string[];
}

export interface IAuth extends Request {
  user: HUser;
  payload: ITokenPayload;
  // Set By Interceptor
  language?: LanguageEnum;
}
