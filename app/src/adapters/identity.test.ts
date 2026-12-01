// The student ID is made from the email (sign up is name + email only): same email, same ID; always a valid ID.
import { describe, expect, it } from 'vitest';
import { altIdFromEmail, idFromEmail, normalizeEmail, normalizeId, normalizePhone } from './identity';

describe('idFromEmail', () => {
  it('upper-cases the email; the same email in any case gives the same ID', () => {
    expect(idFromEmail('priya.sharma@gmail.com')).toBe('PRIYA.SHARMA@GMAIL.COM');
    expect(idFromEmail(normalizeEmail('  Priya.Sharma@Gmail.COM ')!)).toBe('PRIYA.SHARMA@GMAIL.COM');
  });
  it('characters the ID rule does not allow become "_", and the result is always a valid ID', () => {
    for (const e of ['a+b@x.in', "o'neil@mail.com", '_x@y.co', 'r.k-12@college.edu.in', `${'a'.repeat(110)}@gmail.com`]) {
      const id = idFromEmail(e);
      expect(normalizeId(id)).toBe(id);
    }
    expect(idFromEmail('a+b@x.in')).toBe('A_B@X.IN');
    expect(idFromEmail('_x@y.co')).toBe('E_X@Y.CO');
  });
  it('a very long email is cut to 64 characters with a hash, so two long emails stay apart', () => {
    const a = idFromEmail(`${'a'.repeat(100)}1@gmail.com`), b = idFromEmail(`${'a'.repeat(100)}2@gmail.com`);
    expect(a.length).toBe(64);
    expect(a).not.toBe(b);
  });
});

describe('altIdFromEmail', () => {
  it('has no "@" (the server finds it by ID), is a valid ID, and is the same for the same email', () => {
    expect(altIdFromEmail('rishuraj.singh@nxtwave.co.in')).toBe('RISHURAJ.SINGH.AT.NXTWAVE.CO.IN');
    expect(altIdFromEmail('Rishuraj.Singh@NxtWave.co.in')).toBe(altIdFromEmail('rishuraj.singh@nxtwave.co.in'));
    for (const e of ['a+b@x.in', `${'a'.repeat(110)}@gmail.com`]) { const id = altIdFromEmail(e); expect(normalizeId(id)).toBe(id); expect(id).not.toContain('@'); }
  });
});

describe('normalizePhone (the WhatsApp number asked at sign-up; the same rule as the server)', () => {
  it('an Indian mobile number in any common spelling becomes its 10 digits', () => {
    for (const ok of ['9876543210', ' 98765 43210 ', '+91 98765-43210', '919876543210', '09876543210', '(+91) 98765.43210'])
      expect(normalizePhone(ok)).toBe('9876543210');
    expect(normalizePhone('6000000000')).toBe('6000000000');
    expect(normalizePhone('9123456789')).toBe('9123456789');   // starts with 91 but is a full number by itself
  });
  it('a number from another country needs "+" and the country code, and keeps them', () => {
    expect(normalizePhone('+1 (415) 555-2671')).toBe('+14155552671');
    expect(normalizePhone('+971 50 123 4567')).toBe('+971501234567');
    expect(normalizePhone('14155552671')).toBeNull();
  });
  it('anything else is refused', () => {
    for (const bad of ['', '12345', '5876543210', '98765432101', '987654321', '+91 98765', '+91 5876543210', '+0123456789', '+1234567', '98765x3210', 'priya@gmail.com', 'NW1001'])
      expect(normalizePhone(bad)).toBeNull();
  });
});
