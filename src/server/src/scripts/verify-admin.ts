import assert from 'node:assert/strict';
import {
  accessCodesMatch,
  generateAccessCode,
} from '../repositories/access-codes.js';
import { hashPassword, verifyPassword } from '../repositories/admins.js';
import {
  buildCertificatePdf,
  certificateIdFor,
} from '../services/certificate.js';

async function main(): Promise<void> {
  // ---- Access codes: format, uniqueness, and case-insensitive comparison ----
  const code = generateAccessCode();
  assert.match(code, /^[A-HJ-NP-Z2-9]{10}$/, 'codes use the unambiguous alphabet');

  const codes = new Set<string>();
  for (let index = 0; index < 500; index += 1) codes.add(generateAccessCode());
  assert.ok(codes.size >= 495, 'generated codes are effectively unique');

  assert.equal(accessCodesMatch('ABC2345678', 'abc2345678'), true);
  assert.equal(accessCodesMatch('ABC2345678', ' ABC2345678 '), true);
  assert.equal(accessCodesMatch('ABC2345678', 'ABC2345679'), false);
  assert.equal(accessCodesMatch('ABC2345678', 'ABC234567'), false);

  // ---- Administrator passwords: scrypt hash and constant-time verify ----
  const hash = hashPassword('CorrectHorseBatteryStaple');
  assert.ok(hash.startsWith('scrypt$'));
  assert.equal(verifyPassword('CorrectHorseBatteryStaple', hash), true);
  assert.equal(verifyPassword('wrong-password', hash), false);
  assert.equal(verifyPassword('CorrectHorseBatteryStaple', 'not-a-hash'), false);

  const secondHash = hashPassword('CorrectHorseBatteryStaple');
  assert.notEqual(secondHash, hash, 'each password hash uses a fresh salt');
  assert.equal(verifyPassword('CorrectHorseBatteryStaple', secondHash), true);

  // ---- Certificate ID and PDF generation ----
  const firstId = certificateIdFor('E001', 2026, 'Test Employee');
  const secondId = certificateIdFor(' e001 ', 2026, 'test employee');
  assert.equal(firstId, secondId, 'certificate IDs are stable and case-insensitive');
  assert.notEqual(firstId, certificateIdFor('E001', 2027, 'Test Employee'));
  assert.match(firstId, /^KHC-AT-2026-E001-[A-F0-9]{8}$/);

  const { bytes, details } = await buildCertificatePdf({
    employeeName: 'Test Employee',
    employeeId: 'E001',
    trainingYear: 2026,
    score: 90,
    completedAt: '2026-06-01T12:00:00.000Z',
  });
  assert.ok(bytes.length > 1_000, 'the generated PDF has real content');
  assert.equal(new TextDecoder().decode(bytes.slice(0, 5)), '%PDF-');
  assert.equal(details.certificateId, firstId);
  assert.ok(details.templateVersion.length > 0);

  console.log(
    'PASS access codes, administrator passwords, and self-approved certificate PDF generation',
  );
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
