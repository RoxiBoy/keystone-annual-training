import { timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';
import { AppError, UnauthorizedError } from '../lib/errors.js';
import { nameMatches, type RosterEmployee, type RosterService } from '../repositories/roster.js';

export interface LoginInput {
  employeeId: string;
  lastName: string;
  accessCode?: string;
}

function codesMatch(expected: string, provided: string): boolean {
  const expectedBuffer = Buffer.from(expected.trim().toUpperCase(), 'utf8');
  const providedBuffer = Buffer.from(provided.trim().toUpperCase(), 'utf8');
  if (expectedBuffer.length !== providedBuffer.length) return false;
  return timingSafeEqual(expectedBuffer, providedBuffer);
}

export class AuthService {
  constructor(private readonly roster: RosterService) {}

  async login(input: LoginInput): Promise<RosterEmployee> {
    const employee = await this.roster.findById(input.employeeId);

    // Generic message for both unknown and inactive employees.
    if (!employee || employee.status.toLowerCase() !== 'active') {
      throw new UnauthorizedError('The details do not match our records.');
    }

    if (!nameMatches(employee.fullName, input.lastName)) {
      throw new UnauthorizedError('The details do not match our records.');
    }

    const codeIsOptional = env.ALLOW_NAME_ONLY_LOGIN;
    const codeIsRequired = env.REQUIRE_ACCESS_CODE && !codeIsOptional;

    if (!codeIsRequired && !codeIsOptional) {
      throw new AppError(
        403,
        'LOGIN_DISABLED',
        'Employee login is not enabled yet. Please contact the Keystone office.',
      );
    }

    if (codeIsRequired) {
      const expectedCode = await this.roster.getTrainingCode(employee);
      if (!expectedCode) {
        throw new AppError(
          409,
          'ACCESS_CODE_NOT_PROVISIONED',
          'Your annual training access code has not been issued yet. Please contact the Keystone office.',
        );
      }

      if (!input.accessCode || !codesMatch(expectedCode, input.accessCode)) {
        throw new UnauthorizedError('The details do not match our records.');
      }
    }

    return employee;
  }
}
