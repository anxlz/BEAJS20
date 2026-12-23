import { randomInt } from 'node:crypto';

// Six Digits
export const createOtp = (): number => {
  return randomInt(100000, 1000000);
};
