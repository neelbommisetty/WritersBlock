import { describe, expect, it, vi } from 'vitest';

import { requireUserIdentity, resolveUserId } from '../utils';

describe('convex utils', () => {
  it('throws when no user identity is available', async () => {
    const ctx = {
      auth: {
        getUserIdentity: vi.fn().mockResolvedValue(null),
      },
    } as unknown;

    await expect(requireUserIdentity(ctx as any)).rejects.toThrow('Authentication required.');
  });

  it('returns the identity and resolves the Clerk subject', async () => {
    const identity = {
      subject: 'user_123',
      tokenIdentifier: 'user_123|issuer',
      issuer: 'https://example.clerk.accounts.dev',
    } as const;

    const ctx = {
      auth: {
        getUserIdentity: vi.fn().mockResolvedValue(identity),
      },
    } as unknown;

    const result = await requireUserIdentity(ctx as any);
    expect(result).toBe(identity);
    expect(resolveUserId(identity)).toBe('user_123');
  });
});
