import { Types } from 'mongoose';
import { ReportsService } from '../../src/blog/reports.service';
import {
  ReportStatus,
  ReportTargetType,
} from '../../src/blog/schemas/report.schema';

// Infrastructure substitute only. Both unit and HTTP suites execute the actual
// exported ReportsService methods, not a simulated owner read API.
export const moderationActorId = '507f1f77bcf86cd799439011';
export const moderationContentId = '507f1f77bcf86cd799439013';
export const moderationReporterId = '507f1f77bcf86cd799439014';
export type ReportRow = Record<string, any>;
export function createReportStore() {
  const store = {
    rows: [] as ReportRow[],
    failList: false,
    failFind: false,
    writes: jest.fn(() => {
      throw new Error('Unexpected owner mutation');
    }),
    sort: jest.fn(),
    skip: jest.fn(),
    limit: jest.fn(),
    populate: jest.fn(),
    find: jest.fn(),
    count: jest.fn(),
  };
  const filtered = (filter: ReportRow) =>
    store.rows.filter((row) =>
      Object.entries(filter).every(([key, value]) => row[key] === value),
    );
  const model = {
    find: jest.fn((filter: ReportRow) => {
      store.find(filter);
      let offset = 0,
        limit = 10;
      const query = {
        sort: (sort: ReportRow) => {
          store.sort(sort);
          return query;
        },
        skip: (value: number) => {
          store.skip(value);
          offset = value;
          return query;
        },
        limit: (value: number) => {
          store.limit(value);
          limit = value;
          return query;
        },
        populate: async (...args: unknown[]) => {
          store.populate(...args);
          if (store.failList)
            throw new Error('private report read credential detail');
          return filtered(filter)
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
            .slice(offset, offset + limit);
        },
      };
      return query;
    }),
    countDocuments: jest.fn(async (filter: ReportRow) => {
      store.count(filter);
      return filtered(filter).length;
    }),
    findById: jest.fn(async (id: string) => {
      if (store.failFind) throw new Error('private report detail');
      return store.rows.find((row) => String(row._id) === id) ?? null;
    }),
    db: {
      transaction: async (work: (session: object) => Promise<unknown>) => {
        const before = store.rows.map((row) => ({ ...row }));
        try { return await work(session); }
        catch (error) { store.rows = before; throw error; }
      },
    },
    updateOne: jest.fn(async (filter, update) => {
      const row = store.rows.find((item) =>
        String(item._id) === filter._id && item.status === filter.status);
      if (row) Object.assign(row, update.$set);
      return { matchedCount: row ? 1 : 0 };
    }),
    create: store.writes,
    updateMany: store.writes,
    findByIdAndUpdate: store.writes,
  };
  const session = {};
  const content = {
    find: jest.fn(async () => ({ authorId: moderationReporterId, hidden: false })),
    moderate: jest.fn(async () => undefined),
  };
  const service = new ReportsService(model as never, content as never);
  function reset() {
    store.failList = false;
    store.failFind = false;
    store.rows = Array.from({ length: 25 }, (_, i) => ({
      _id: new Types.ObjectId((100 + i).toString(16).padStart(24, '0')),
      targetType: i % 2 ? ReportTargetType.COMMENT : ReportTargetType.POST,
      targetId: new Types.ObjectId(moderationContentId),
      reporter: {
        _id: new Types.ObjectId(moderationReporterId),
        email: 'private-reporter',
        passwordHash: 'private-hash',
        avatar: 'private-media',
      },
      reason: 'Reported content ' + i,
      status:
        i < 21
          ? ReportStatus.PENDING
          : [ReportStatus.DISMISSED, ReportStatus.HIDDEN, ReportStatus.DELETED][
              (i - 21) % 3
            ],
      createdAt: new Date(Date.UTC(2026, 10, 16, 10, i)),
      content: 'private-content',
      images: ['private-media'],
      resolvedBy: 'private-admin',
      save: store.writes,
    }));
  }
  reset();
  return { store, model, service, content, session, reset };
}
