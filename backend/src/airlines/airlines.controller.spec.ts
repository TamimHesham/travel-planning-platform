import {
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { jest } from '@jest/globals';

import { AirlinesController } from './airlines.controller';

describe('AirlinesController', () => {
  const airlinesService = {
    create: jest.fn(),
    findAll: jest.fn(),
    findOne: jest.fn(),
    update: jest.fn(),
    updateLogo: jest.fn(),
    findBaggagePolicy: jest.fn(),
    upsertBaggagePolicy: jest.fn(),
    findCancellationPolicy: jest.fn(),
    upsertCancellationPolicy: jest.fn(),
  };
  const usersService = {
    assignModeratorToAirline: jest.fn(),
  };
  let controller: AirlinesController;

  beforeEach(() => {
    jest.clearAllMocks();
    controller = new AirlinesController(
      airlinesService as never,
      usersService as never,
    );
  });

  it('updates an airline for its assigned moderator', async () => {
    const request = {
      user: {
        sub: 'moderator-id',
        role: 'moderator',
        airlineId: 'airline-id',
      },
    };
    const dto = { name: 'Updated Airline' };
    airlinesService.update.mockResolvedValue({ id: 'airline-id' });

    await expect(
      controller.update('airline-id', dto, request as never),
    ).resolves.toEqual({ id: 'airline-id' });
    expect(airlinesService.update).toHaveBeenCalledWith(
      'airline-id',
      dto,
    );
  });

  it('rejects a moderator updating another airline', () => {
    const request = {
      user: {
        sub: 'moderator-id',
        role: 'moderator',
        airlineId: 'assigned-airline-id',
      },
    };

    expect(() =>
      controller.update(
        'different-airline-id',
        { name: 'Updated Airline' },
        request as never,
      ),
    ).toThrow(ForbiddenException);
    expect(airlinesService.update).not.toHaveBeenCalled();
  });

  it('rejects logo upload without a file', () => {
    const request = {
      user: {
        sub: 'moderator-id',
        role: 'moderator',
        airlineId: 'airline-id',
      },
    };

    expect(() =>
      controller.uploadLogo(
        'airline-id',
        undefined as never,
        request as never,
      ),
    ).toThrow(
      new BadRequestException('Airline logo is required'),
    );
    expect(airlinesService.updateLogo).not.toHaveBeenCalled();
  });

  it('updates cancellation policy only for the assigned airline', async () => {
    const request = {
      user: {
        sub: 'moderator-id',
        role: 'moderator',
        airlineId: 'airline-id',
      },
    };
    const dto = {
      tiers: [{ daysBeforeDeparture: 7, refundPercentage: 50 }],
    };
    airlinesService.upsertCancellationPolicy.mockResolvedValue({
      airlineId: 'airline-id',
      tiers: dto.tiers,
    });

    await expect(
      controller.updateCancellationPolicy(
        'airline-id',
        dto,
        request as never,
      ),
    ).resolves.toEqual({
      airlineId: 'airline-id',
      tiers: dto.tiers,
    });
    expect(
      airlinesService.upsertCancellationPolicy,
    ).toHaveBeenCalledWith('airline-id', dto);
  });

  it('sets baggage policy only for the assigned airline', async () => {
    const request = {
      user: {
        sub: 'moderator-id',
        role: 'airline_moderator',
        airlineId: 'airline-id',
      },
    };
    const dto = { extraBaggagePrice: 15, maxExtraBagsPerPassenger: 2 };
    airlinesService.upsertBaggagePolicy.mockResolvedValue(dto);

    await expect(
      controller.putBaggagePolicy('airline-id', dto, request as never),
    ).resolves.toEqual(dto);
    expect(airlinesService.upsertBaggagePolicy).toHaveBeenCalledWith(
      'airline-id',
      dto,
    );
  });

  it('rejects baggage-policy changes for another airline', () => {
    const request = {
      user: {
        sub: 'moderator-id',
        role: 'airline_moderator',
        airlineId: 'assigned-airline-id',
      },
    };
    expect(() =>
      controller.putBaggagePolicy(
        'different-airline-id',
        { extraBaggagePrice: 15, maxExtraBagsPerPassenger: 2 },
        request as never,
      ),
    ).toThrow(ForbiddenException);
    expect(airlinesService.upsertBaggagePolicy).not.toHaveBeenCalled();
  });
});
