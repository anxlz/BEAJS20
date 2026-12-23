import { BadRequestException, Logger, NotFoundException } from '@nestjs/common';
import { ProviderEnum, UserStatusEnum } from '../../common/enum/user.enum.js';
import { UserService } from './user.service.js';

describe('UserService', () => {
  let service: UserService;
  const userRepository = { updateOne: vi.fn(), deleteOne: vi.fn() };
  const s3Service = {
    uploadAsset: vi.fn(),
    uploadAssets: vi.fn(),
    deleteAsset: vi.fn(),
    deleteAssets: vi.fn(),
    deleteFolderByPrefix: vi.fn(),
    createPreSignedFetchLink: vi.fn((args: { Key: string }) =>
      Promise.resolve(`https://signed/${args.Key}`),
    ),
  };
  const securityService = {
    hash: vi.fn((value: string) => Promise.resolve(`hash:${value}`)),
    compare: vi.fn((plain: string, hash: string) =>
      Promise.resolve(hash === `hash:${plain}`),
    ),
    decrypt: vi.fn((value: string) => `plain:${value}`),
  };

  const makeUser = (extra: Record<string, unknown> = {}) => ({
    _id: 'u1',
    provider: ProviderEnum.SYSTEM,
    password: 'hash:Old@12345',
    set: vi.fn(),
    save: vi.fn(),
    toJSON: vi.fn().mockReturnValue({ id: 'u1', phone: 'iv:cipher' }),
    ...extra,
  });

  beforeEach(() => {
    vi.clearAllMocks();
    // Quiet Warnings
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    service = new UserService(
      userRepository as never,
      securityService as never,
      s3Service as never,
    );
  });

  it('profile returns the decrypted phone', async () => {
    expect(await service.profile(makeUser() as never)).toEqual({
      id: 'u1',
      phone: 'plain:iv:cipher',
    });
  });

  it('updateProfile sets the fields and saves', async () => {
    const user = makeUser();
    await service.updateProfile(user as never, {
      username: 'Sara Ali',
      phone: '+201142951602',
    });
    expect(user.set).toHaveBeenCalledWith({
      username: 'Sara Ali',
      phone: '+201142951602',
      gender: undefined,
      DOB: undefined,
    });
    expect(user.save).toHaveBeenCalled();
  });

  describe('updatePassword', () => {
    const body = (oldPassword: string, password: string) => ({
      oldPassword,
      password,
      confirmPassword: password,
    });

    it('hashes the new password and ends old sessions', async () => {
      await service.updatePassword(
        makeUser() as never,
        body('Old@12345', 'New@12345'),
      );
      expect(userRepository.updateOne).toHaveBeenCalledWith({
        filter: { _id: 'u1' },
        update: {
          password: 'hash:New@12345',
          changeCredentialsTime: expect.any(Date),
        },
      });
    });

    it('rejects a wrong old password', async () => {
      await expect(
        service.updatePassword(
          makeUser() as never,
          body('Wrong@12345', 'New@12345'),
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects the same password', async () => {
      await expect(
        service.updatePassword(
          makeUser() as never,
          body('Old@12345', 'Old@12345'),
        ),
      ).rejects.toThrow('New password must be different');
    });

    it('rejects a google account', async () => {
      await expect(
        service.updatePassword(
          makeUser({ provider: ProviderEnum.GOOGLE }) as never,
          body('Old@12345', 'New@12345'),
        ),
      ).rejects.toThrow('Google account has no password');
    });
  });

  it('freeze archives the account', async () => {
    userRepository.updateOne.mockResolvedValue({ matchedCount: 1 });
    await service.freeze(makeUser() as never);
    expect(userRepository.updateOne).toHaveBeenCalledWith({
      filter: { _id: 'u1' },
      update: {
        status: UserStatusEnum.ARCHIVE,
        changeCredentialsTime: expect.any(Date),
      },
    });
  });

  it('restore and remove fail when nothing matches', async () => {
    userRepository.updateOne.mockResolvedValue({ matchedCount: 0 });
    await expect(service.restore('u1')).rejects.toThrow(NotFoundException);

    userRepository.deleteOne.mockResolvedValue({ deletedCount: 0 });
    await expect(service.remove('u1')).rejects.toThrow(NotFoundException);
  });

  it('restore activates an archived account', async () => {
    userRepository.updateOne.mockResolvedValue({ matchedCount: 1 });
    await service.restore('u1');
    expect(userRepository.updateOne).toHaveBeenCalledWith({
      filter: { _id: 'u1' },
      update: { status: UserStatusEnum.ACTIVE },
    });
  });
  describe('images', () => {
    const file = { originalname: 'a.png', buffer: Buffer.from('x') };

    it('profileImage uploads, saves the key and deletes the old one', async () => {
      s3Service.uploadAsset.mockResolvedValue('ecommerce/user/u1/new__a.png');
      userRepository.updateOne.mockResolvedValue({ matchedCount: 1 });
      const user = makeUser({ profileImage: 'ecommerce/user/u1/old__a.png' });

      const key = await service.profileImage(user as never, file as never);

      expect(key).toBe('ecommerce/user/u1/new__a.png');
      expect(s3Service.uploadAsset).toHaveBeenCalledWith({
        path: 'user/u1',
        file,
      });
      expect(userRepository.updateOne).toHaveBeenCalledWith({
        filter: { _id: 'u1' },
        update: { profileImage: 'ecommerce/user/u1/new__a.png' },
      });
      expect(s3Service.deleteAsset).toHaveBeenCalledWith({
        Key: 'ecommerce/user/u1/old__a.png',
      });
    });

    it('profileImage still succeeds when the old image cannot be deleted', async () => {
      s3Service.uploadAsset.mockResolvedValue('new');
      userRepository.updateOne.mockResolvedValue({ matchedCount: 1 });
      s3Service.deleteAsset.mockRejectedValueOnce(new Error('boom'));
      const user = makeUser({ profileImage: 'old' });

      await expect(
        service.profileImage(user as never, file as never),
      ).resolves.toBe('new');
    });

    it('coverImages replaces the old keys', async () => {
      s3Service.uploadAssets.mockResolvedValue(['k1', 'k2']);
      userRepository.updateOne.mockResolvedValue({ matchedCount: 1 });
      const user = makeUser({ coverImages: ['old1', 'old2'] });

      const keys = await service.coverImages(
        user as never,
        [file, file] as never,
      );

      expect(keys).toEqual(['k1', 'k2']);
      expect(userRepository.updateOne).toHaveBeenCalledWith({
        filter: { _id: 'u1' },
        update: { coverImages: ['k1', 'k2'] },
      });
      expect(s3Service.deleteAssets).toHaveBeenCalledWith({
        Keys: [{ Key: 'old1' }, { Key: 'old2' }],
      });
    });

    it('getProfileImage returns a signed link or 404', async () => {
      await expect(
        service.getProfileImage(makeUser({ profileImage: 'k' }) as never),
      ).resolves.toBe('https://signed/k');
      await expect(
        service.getProfileImage(makeUser() as never),
      ).rejects.toThrow(NotFoundException);
    });

    it('getCoverImages signs every key', async () => {
      const user = makeUser({ coverImages: ['a', 'b'] });
      expect(await service.getCoverImages(user as never)).toEqual([
        'https://signed/a',
        'https://signed/b',
      ]);
      expect(await service.getCoverImages(makeUser() as never)).toEqual([]);
    });

    it('removeProfileImage deletes the file and unsets the key', async () => {
      userRepository.updateOne.mockResolvedValue({ matchedCount: 1 });
      await service.removeProfileImage(
        makeUser({ profileImage: 'k' }) as never,
      );
      expect(s3Service.deleteAsset).toHaveBeenCalledWith({ Key: 'k' });
      expect(userRepository.updateOne).toHaveBeenCalledWith({
        filter: { _id: 'u1' },
        update: { $unset: { profileImage: 1 } },
      });
      await expect(
        service.removeProfileImage(makeUser() as never),
      ).rejects.toThrow(NotFoundException);
    });

    it('remove deletes the bucket folder of the user', async () => {
      userRepository.deleteOne.mockResolvedValue({ deletedCount: 1 });
      await service.remove('u1');
      expect(s3Service.deleteFolderByPrefix).toHaveBeenCalledWith({
        prefix: 'user/u1/',
      });
    });

    it('remove ignores bucket errors', async () => {
      userRepository.deleteOne.mockResolvedValue({ deletedCount: 1 });
      s3Service.deleteFolderByPrefix.mockRejectedValueOnce(new Error('boom'));
      await expect(service.remove('u1')).resolves.toBeUndefined();
    });
  });
});
