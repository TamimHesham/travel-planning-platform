import { BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';
import type { Model } from 'mongoose';
import { AuditLogsService } from './audit-logs.service';
import { AuditLog, AuditLogSchema } from './schemas/audit-log.schema';
import {
  AuditAction,
  AuditTargetType,
  AuditLogPageDto,
} from './dto/audit-log.dto';
import { Test } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { AuditLogsModule } from './audit-logs.module';
import { AuditLogsController } from './audit-logs.controller';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

const actorId = '507f1f77bcf86cd799439011';
const targetId = '507f1f77bcf86cd799439012';
const record = () => ({
  actorId,
  targetId,
  action: AuditAction.SUSPEND,
  targetType: AuditTargetType.USER,
});

function setup() {
  const log = {
    _id: new Types.ObjectId(),
    actorId: new Types.ObjectId(actorId),
    targetId: new Types.ObjectId(targetId),
    action: AuditAction.SUSPEND,
    targetType: AuditTargetType.USER,
    createdAt: new Date('2026-11-12T10:00:00Z'),
  };
  const query = {
    sort: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue([log]),
  };
  const count = { exec: jest.fn().mockResolvedValue(11) };
  const model = {
    create: jest.fn().mockResolvedValue(log),
    find: jest.fn().mockReturnValue(query),
    countDocuments: jest.fn().mockReturnValue(count),
  };
  const service = new AuditLogsService(model as unknown as Model<AuditLog>);
  return { service, model, query, count, log };
}

describe('GEN-07 audit logging (mock database)', () => {
  it.each([AuditAction.SUSPEND, AuditAction.DELETE])(
    'records %s with explicit safe fields and server timestamp',
    async (action) => {
      const { service, model, log } = setup();
      model.create.mockResolvedValue({ ...log, action });
      const result = await service.record({ ...record(), action });
      expect(model.create).toHaveBeenCalledWith({
        actorId: new Types.ObjectId(actorId),
        targetId: new Types.ObjectId(targetId),
        action,
        targetType: AuditTargetType.USER,
      });
      expect(result).toEqual({
        ...record(),
        action,
        id: log._id.toString(),
        createdAt: log.createdAt,
      });
      expect(AuditLogSchema.path('createdAt').options.default).toBe(Date.now);
      expect(AuditLogSchema.path('createdAt').options.immutable).toBe(true);
    },
  );

  it.each([
    null,
    [],
    {},
    { ...record(), actorId: 'invalid' },
    { ...record(), targetId: 'invalid' },
    { ...record(), action: 'login' },
    { ...record(), targetType: 'flight' },
    { ...record(), password: 'not-a-real-password' },
    { ...record(), createdAt: '2020-01-01' },
    { ...record(), actorId: null },
    { ...record(), metadata: { token: 'rejected' } },
  ])(
    'rejects invalid recording input before persistence: %p',
    async (input) => {
      const { service, model } = setup();
      await expect(service.record(input)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(model.create).not.toHaveBeenCalled();
    },
  );

  it('does not echo rejected sensitive values', async () => {
    const { service } = setup();
    try {
      await service.record({ ...record(), password: 'sensitive-test-value' });
      throw new Error('Expected rejection');
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException);
      expect(JSON.stringify(error)).not.toContain('sensitive-test-value');
    }
  });

  it('propagates persistence failures instead of claiming audit success', async () => {
    const { service, model } = setup();
    model.create.mockRejectedValueOnce(new Error('simulated write failure'));
    await expect(service.record(record())).rejects.toThrow(
      'simulated write failure',
    );
  });

  it('defaults to page 1, size 10 and stable newest-first ordering', async () => {
    const { service, model, query, log } = setup();
    const result = await service.list();
    expect(model.find).toHaveBeenCalledWith({});
    expect(query.sort).toHaveBeenCalledWith({ createdAt: -1, _id: -1 });
    expect(query.skip).toHaveBeenCalledWith(0);
    expect(query.limit).toHaveBeenCalledWith(10);
    expect(result).toEqual({
      items: [
        { ...record(), id: log._id.toString(), createdAt: log.createdAt },
      ],
      total: 11,
      page: 1,
      pageSize: 10,
      totalPages: 2,
    });
  });

  it('applies all filters equally to listing and count with inclusive dates', async () => {
    const { service, model, query } = setup();
    const from = '2026-11-01T00:00:00Z',
      to = '2026-11-12T23:59:59Z';
    await service.list({ ...record(), page: '2', from, to });
    const expected = {
      ...record(),
      actorId: new Types.ObjectId(actorId),
      targetId: new Types.ObjectId(targetId),
      createdAt: { $gte: new Date(from), $lte: new Date(to) },
    };
    expect(model.find).toHaveBeenCalledWith(expected);
    expect(model.countDocuments).toHaveBeenCalledWith(expected);
    expect(query.skip).toHaveBeenCalledWith(10);
  });

  it.each([
    { page: 0 },
    { page: -1 },
    { page: 1.5 },
    { page: 'bad' },
    { page: '' },
    { page: true },
    { page: [] },
    { page: null },
    { page: Number.MAX_SAFE_INTEGER },
    { pageSize: 100 },
    { actorId: 'invalid' },
    { targetId: { $ne: null } },
    { action: 'unknown' },
    { targetType: 'unknown' },
    { from: 'not-a-date' },
    { from: '2026-02-30T00:00:00Z' },
    { from: '2026-11-12' },
    { from: '2026-11-12T00:00:00' },
    { from: '2026-11-12T00:00:00Z', to: '2026-11-01T00:00:00Z' },
  ])('rejects invalid filters before reads: %p', async (input) => {
    const { service, model } = setup();
    await expect(service.list(input)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(model.find).not.toHaveBeenCalled();
    expect(model.countDocuments).not.toHaveBeenCalled();
  });

  it('returns empty pages and propagates read failures', async () => {
    const { service, query, count } = setup();
    query.exec.mockResolvedValueOnce([]);
    count.exec.mockResolvedValueOnce(0);
    expect(await service.list({ page: 3 })).toEqual({
      items: [],
      total: 0,
      page: 3,
      pageSize: 10,
      totalPages: 0,
    });
    query.exec.mockRejectedValueOnce(new Error('simulated read failure'));
    await expect(service.list()).rejects.toThrow('simulated read failure');
  });

  it('compiles the audit module with a mock model and exposes no HTTP handlers', async () => {
    const { model } = setup();
    const module = await Test.createTestingModule({
      imports: [AuditLogsModule],
    })
      .overrideProvider(getModelToken(AuditLog.name))
      .useValue(model)
      .compile();
    try {
      expect(module.get(AuditLogsService)).toBeInstanceOf(AuditLogsService);
      const prototype = AuditLogsController.prototype;
      expect(Object.getOwnPropertyNames(prototype)).toEqual(['constructor']);
      const app = module.createNestApplication();
      try {
        const document = SwaggerModule.createDocument(
          app,
          new DocumentBuilder()
            .setTitle('GEN-07 offline')
            .setVersion('1')
            .build(),
          { extraModels: [AuditLogPageDto] },
        );
        expect(document.paths).toEqual({});
        expect(document.components?.schemas?.AuditLogPageDto).toEqual(
          expect.objectContaining({
            properties: expect.objectContaining({
              items: expect.anything(),
              total: expect.anything(),
              pageSize: expect.anything(),
            }),
          }),
        );
      } finally {
        await app.close();
      }
    } finally {
      await module.close();
    }
  });

  it('provides Swagger models and an append-only service surface', () => {
    expect(
      Object.getOwnPropertyNames(AuditLogsService.prototype).sort(),
    ).toEqual(['constructor', 'create', 'findAll', 'list', 'record']);
    expect(Object.keys(AuditLogSchema.paths).sort()).toEqual([
      '_id',
      'action',
      'actorId',
      'createdAt',
      'details',
      'ipAddress',
      'legacyAction',
      'performedBy',
      'targetId',
      'targetType',
      'targetUserId',
    ]);
  });
});

describe('merged audit compatibility', () => {
  it('keeps transaction sessions and excludes arbitrary metadata', async () => {
    const model = {
      create: jest.fn().mockResolvedValue([{}]),
    };
    const service = new AuditLogsService(
      model as unknown as Model<AuditLog>,
    );
    const session = {} as import('mongoose').ClientSession;

    await service.create(
      {
        action: 'MODERATOR_CREATED',
        performedBy: actorId,
        targetUserId: targetId,
        details: {
          assignedProviderId: targetId,
          password: 'must-not-be-stored',
        },
      },
      session,
    );

    expect(model.create).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          actorId: new Types.ObjectId(actorId),
          targetId: new Types.ObjectId(targetId),
          action: AuditAction.CREATE,
          legacyAction: 'MODERATOR_CREATED',
          targetType: AuditTargetType.MODERATOR,
          details: { assignedProviderId: targetId },
        }),
      ],
      { session },
    );

    expect(JSON.stringify(model.create.mock.calls))
      .not.toContain('must-not-be-stored');
  });

  it('preserves older account audit records in the existing listing API', async () => {
    const oldLog = {
      _id: new Types.ObjectId(),
      action: 'USER_SUSPENDED',
      performedBy: actorId,
      targetUserId: targetId,
      createdAt: new Date(),
    };

    const query = {
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([oldLog]),
    };

    const model = {
      find: jest.fn().mockReturnValue(query),
      countDocuments: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue(1),
      }),
    };

    const service = new AuditLogsService(
      model as unknown as Model<AuditLog>,
    );

    const result = await service.findAll();

    expect(result.data[0]).toEqual(
      expect.objectContaining({
        action: 'USER_SUSPENDED',
        performedBy: actorId,
        targetUserId: targetId,
      }),
    );
    expect(result.pagination.total).toBe(1);
  });
});