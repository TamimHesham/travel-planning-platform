import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { Model, Types } from 'mongoose';
import { User, UserRole, UserStatus } from '../users/schemas/user.schema';
import {
  AccountListingPageDto,
  ListAccountsDto,
} from './dto/list-accounts.dto';

// ACC-14: Inclusion projection excludes every other field, including future
// credential/token fields added by the account owner. Never use select('+...').
const ACCOUNT_PROJECTION = {
  _id: 1,
  firstName: 1,
  lastName: 1,
  email: 1,
  role: 1,
  status: 1,
  createdAt: 1,
} as const;

interface AccountRow {
  _id: Types.ObjectId;
  firstName: string;
  lastName: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  // Mongoose timestamps exist at runtime but are not declared on User's class.
  createdAt?: Date;
}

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
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<User>,
  ) {}

  // ACC-14: Internal read-only operation. The future HTTP handler must require
  // Member 1's authentication AND admin role guards before invoking this method.
  async listAccounts(input: unknown = {}): Promise<AccountListingPageDto> {
    const dto = validateQuery(input);
    const page = dto.page ?? 1;
    // Escape regex operators so search is a literal substring, not executable
    // regex syntax. An empty/whitespace-only search means no search restriction.
    const search = dto.search?.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const filter = {
      ...(dto.role ? { role: dto.role } : {}),
      ...(dto.status ? { status: dto.status } : {}),
      ...(search
        ? {
            $or: [
              { email: { $regex: search, $options: 'i' } },
              {
                $expr: {
                  $regexMatch: {
                    input: {
                      $concat: [
                        { $ifNull: ['$firstName', ''] },
                        ' ',
                        { $ifNull: ['$lastName', ''] },
                      ],
                    },
                    regex: search,
                    options: 'i',
                  },
                },
              },
            ],
          }
        : {}),
    };
    const [accounts, total] = await Promise.all([
      this.userModel
        .find(filter)
        .select(ACCOUNT_PROJECTION)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * 10)
        .limit(10)
        .lean<AccountRow[]>()
        .exec(),
      this.userModel.countDocuments(filter).exec(),
    ]);
    return {
      // Explicit response allowlist remains safe even if a model/mock returns
      // fields outside the database projection. Do not spread account objects.
      items: accounts.map((account) => ({
        id: account._id.toString(),
        name: [account.firstName, account.lastName].join(' ').trim(),
        email: account.email,
        role: account.role,
        status: account.status,
        registrationDate: account.createdAt ?? null,
      })),
      total,
      page,
      pageSize: 10,
      totalPages: Math.ceil(total / 10),
    };
  }
}
