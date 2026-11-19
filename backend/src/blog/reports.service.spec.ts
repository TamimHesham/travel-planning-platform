import { jest } from '@jest/globals';
import { Types } from 'mongoose';
import { ReportsService } from './reports.service';
import { ReportTargetType } from './schemas/report.schema';

describe('GEN-09 report submission', () => {
  it.each(Object.values(ReportTargetType))(
    'accepts one report per reporter and %s',
    async (targetType) => {
      const targetId = new Types.ObjectId().toHexString();
      const firstReporter = new Types.ObjectId().toHexString();
      const secondReporter = new Types.ObjectId().toHexString();
      const seen = new Set<string>();
      const create = jest.fn(
        async (input: {
          reporter: Types.ObjectId;
          targetType: string;
          targetId: Types.ObjectId;
        }) => {
          const key = `${input.reporter}/${input.targetType}/${input.targetId}`;
          if (seen.has(key))
            throw Object.assign(new Error('duplicate'), { code: 11000 });
          seen.add(key);
          return input;
        },
      );
      const find = jest.fn(async () => ({
        authorId: new Types.ObjectId().toHexString(),
      }));
      const reports = new ReportsService(
        { create } as never,
        { find } as never,
      );
      const dto = { targetId, targetType, reason: 'Reported content' };

      await expect(reports.create(firstReporter, dto)).resolves.toMatchObject({
        targetType,
      });
      await expect(reports.create(firstReporter, dto)).rejects.toThrow(
        'already reported',
      );
      await expect(reports.create(secondReporter, dto)).resolves.toMatchObject({
        targetType,
      });
      expect(find).toHaveBeenCalledWith(targetType, targetId, true);
    },
  );
});
