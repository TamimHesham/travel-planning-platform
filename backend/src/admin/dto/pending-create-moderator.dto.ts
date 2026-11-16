// Compatibility import only. The old generic-role/password/providerType/providerId
// payload was never the integrated HTTP contract. There is now one validation DTO.
export {
  CreateModeratorDto,
  CreatedModeratorResponseDto,
} from './create-moderator.dto';
