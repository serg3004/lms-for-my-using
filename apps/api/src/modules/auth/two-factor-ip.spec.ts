import { jest } from '@jest/globals';

import { AuthSecondFactor } from './auth-second-factor.js';

describe('the code step of a two-step sign-in and «allowed IP addresses»', () => {
  const foreign = { ip: '203.0.113.7' };
  const refused = new Error('address is not allowed');

  function service() {
    return {
      challengePerson: jest.fn(() => Promise.resolve({ id: 'u1', organizationId: 'o1' })),
      people: { assertIpAllowed: jest.fn(() => Promise.reject(refused)) },
      twoFactor: { verifyCode: jest.fn(), confirmSetup: jest.fn() },
    };
  }

  it('refuses a right code typed from another address before the code is looked at', async () => {
    const fake = service();

    await expect(AuthSecondFactor.prototype.loginWithCode.call(fake as never, 'challenge', '123456', foreign)).rejects.toBe(refused);

    expect(fake.people.assertIpAllowed).toHaveBeenCalledWith('o1', foreign);
    expect(fake.twoFactor.verifyCode).not.toHaveBeenCalled();
  });

  it('refuses the first enrolment of the app from another address', async () => {
    const fake = service();

    await expect(AuthSecondFactor.prototype.twoFactorSetupFinish.call(fake as never, 'challenge', '123456', foreign)).rejects.toBe(refused);

    expect(fake.twoFactor.confirmSetup).not.toHaveBeenCalled();
  });
});
