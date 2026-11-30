import { describe, expect, it } from 'vitest';
import { checkName, checkSignup } from './account.js';
import { hashPassword, verifyPassword } from './password.js';

describe('password hashes', () => {
  it('verifies the right password only, with a new salt every time', async () => {
    const hash = await hashPassword('correct horse');
    expect(hash).toMatch(/^scrypt\$16384\$8\$1\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
    expect(await hashPassword('correct horse')).not.toBe(hash);
    expect(await verifyPassword('correct horse', hash)).toBe(true);
    expect(await verifyPassword('correct hors', hash)).toBe(false);
    for (const bad of ['', 'plain', 'scrypt$x$8$1$a$b', `scrypt$${2 ** 30}$8$1$YQ==$Yg==`, 'bcrypt$16384$8$1$YQ==$Yg==']) expect(await verifyPassword('x', bad)).toBe(false);
  });
});

describe('account fields', () => {
  it('normalises the email and defaults the name to the part before @', () => {
    expect(checkSignup({ email: ' Ann.Lee@Example.ORG ', password: '12345678' })).toEqual({ ok: true, value: { email: 'ann.lee@example.org', password: '12345678', name: 'ann.lee' } });
    expect(checkName('  ', 'x@y.z')).toEqual({ ok: true, value: 'x' });
    expect(checkName(42, 'x@y.z')).toMatchObject({ ok: false, field: 'name' });
    expect(checkSignup({ email: 'a@b.co', password: 'x'.repeat(1025) })).toMatchObject({ ok: false, field: 'password' });
  });
});
