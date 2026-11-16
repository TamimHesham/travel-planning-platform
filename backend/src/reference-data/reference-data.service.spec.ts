import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { ReferenceDataModule } from './reference-data.module';
import { ReferenceDataService } from './reference-data.service';
import { loadReferenceData } from './validate-reference-data';

describe('GEN-12 reference data service (mock models, no database)', () => {
  async function setup() {
    const models = ['Country', 'City', 'Attraction'].map(() => ({
      updateOne: jest.fn().mockResolvedValue({}),
    }));
    const builder = Test.createTestingModule({
      imports: [ReferenceDataModule],
    });
    ['Country', 'City', 'Attraction'].forEach((name, index) => {
      builder.overrideProvider(getModelToken(name)).useValue(models[index]);
    });
    // Mock every merged model so this test never connects to a database.
    builder.overrideProvider(getModelToken('Airport')).useValue({});
    const module = await builder.compile();
    return { module, models, service: module.get(ReferenceDataService) };
  }

  it('registers the merged models and seeds only validated non-airport records', async () => {
    const { module, models, service } = await setup();
    try {
      expect(module.get(getModelToken('Airport'))).toBeDefined();
      const data = loadReferenceData();
      const result = await service.seed(data);
      expect(result).toEqual({
        message: 'Reference data seeded successfully',
        countries: 8,
        cities: 8,
        attractions: 8,
      });
      models.forEach((model) =>
        expect(model.updateOne).toHaveBeenCalledTimes(8),
      );
      expect(models[0].updateOne).toHaveBeenCalledWith(
        { code: 'EG' },
        { $set: data.countries[0] },
        { upsert: true, runValidators: true },
      );
      expect(models[1].updateOne).toHaveBeenCalledWith(
        { city_id: 'cairo' },
        { $set: data.cities[0] },
        { upsert: true, runValidators: true },
      );
      expect(models[2].updateOne).toHaveBeenCalledWith(
        { attraction_id: 'att-1' },
        { $set: data.attractions[0] },
        { upsert: true, runValidators: true },
      );
    } finally {
      await module.close();
    }
  });

  it.each(['airport', 'relationship', 'duplicate'])(
    'rejects %s input before any write',
    async (kind) => {
      const { module, models, service } = await setup();
      try {
        const data = loadReferenceData();
        if (kind === 'airport') Object.assign(data, { airports: [] });
        if (kind === 'relationship') data.attractions[0].city_id = 'missing';
        if (kind === 'duplicate') data.countries.push(data.countries[0]);
        await expect(service.seed(data)).rejects.toBeInstanceOf(
          BadRequestException,
        );
        models.forEach((model) =>
          expect(model.updateOne).not.toHaveBeenCalled(),
        );
      } finally {
        await module.close();
      }
    },
  );

  it('propagates write failure and does not claim success or write child collections', async () => {
    const { module, models, service } = await setup();
    try {
      models[0].updateOne.mockRejectedValueOnce(new Error('simulated failure'));
      await expect(service.seed(loadReferenceData())).rejects.toThrow(
        'simulated failure',
      );
      expect(models[1].updateOne).not.toHaveBeenCalled();
      expect(models[2].updateOne).not.toHaveBeenCalled();
    } finally {
      await module.close();
    }
  });
});
