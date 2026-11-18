import { BadRequestException, Injectable } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { UsersService } from '../users/users.service';
import {
  AccountListingPageDto,
  ListAccountsDto,
} from './dto/list-accounts.dto';

function validateQuery(input: unknown): ListAccountsDto {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new BadRequestException('Account filters must be an object');
  }
  if (Object.values(input).some((value) => value === null)) {
    throw new BadRequestException('Account filters must not be null');
  }
  const dto = plainToInstance(ListAccountsDto, input);
  const errors = validateSync(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
    forbidUnknownValues: true,
    validationError: { target: false, value: false },
  });
  if (errors.length) {
    throw new BadRequestException({
      message: 'Invalid account filters',
      fields: errors.map((error) => error.property),
    });
  }
  return dto;
}

@Injectable()
export class AdminService {
  constructor(private readonly users: UsersService) {}

  // ACC-14: one owner query implementation, behind the existing admin guards.
  async listAccounts(input: unknown = {}): Promise<AccountListingPageDto> {
    const dto = validateQuery(input);
    const result = await this.users.findAllUsers(
      dto.page ?? 1,
      10,
      dto.search,
      dto.role,
      dto.status,
    );
    return {
      // Preserve /admin/users fields. Never spread owner rows into the response.
      data: result.data.map((account) => ({
        id: account.id,
        firstName: account.firstName,
        lastName: account.lastName,
        email: account.email,
        role: account.role,
        status: account.status,
        assignedProviderId: account.assignedProviderId ?? null,
        createdAt: account.createdAt,
        updatedAt: account.updatedAt,
      })),
      pagination: {
        page: result.pagination.page,
        limit: 10,
        total: result.pagination.total,
        totalPages: result.pagination.totalPages,
      },
    };
  }
}
