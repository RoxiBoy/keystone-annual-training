import { env } from '../config/env.js';
import { AppError, UnauthorizedError } from '../lib/errors.js';
import { accessCodesMatch, type AccessCodeService } from '../repositories/access-codes.js';
import { nameMatches, type RosterEmployee, type RosterService } from '../repositories/roster.js';

export interface LoginInput {
  employeeId: string;
  lastName: string;
  accessCode?: string;
}

export class AuthService {
  constructor(
    private readonly roster: RosterService,
    private readonly accessCodes: AccessCodeService,
  ) {}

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
      // AT Access Codes is the source of truth once it exists. The roster and
      // employee-folder fields remain a read-only fallback for older records.
      const accessRecord = await this.accessCodes.find(employee.employeeId, env.TRAINING_YEAR);
      const expectedCode =
        accessRecord && accessRecord.status !== 'Revoked'
          ? accessRecord.code
          : await this.roster.getTrainingCode(employee);

      if (!expectedCode) {
        throw new AppError(
          409,
          'ACCESS_CODE_NOT_PROVISIONED',
          'Your annual training access code has not been issued yet. Please contact the Keystone office.',
        );
      }

      if (!input.accessCode || !accessCodesMatch(expectedCode, input.accessCode)) {
        throw new UnauthorizedError('The details do not match our records.');
      }

      if (accessRecord && accessRecord.status !== 'Revoked') {
        // Best effort; a failed timestamp update must not block sign-in.
        void this.accessCodes.markUsed(accessRecord).catch(() => undefined);
      }
    }

    return employee;
  }
}
