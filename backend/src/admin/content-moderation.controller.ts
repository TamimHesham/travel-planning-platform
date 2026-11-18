import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  ApiBadGatewayResponse,
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../users/schemas/user.schema';
import { ContentModerationService } from './content-moderation.service';
import {
  ContentDecisionDto,
  ContentPathDto,
  ListOpenReportsDto,
  OpenReportPageDto,
  ReportDecisionDto,
  ReportPathDto,
} from './dto/content-moderation.dto';

type AdminRequest = Request & { user: { userId: string } };
@ApiTags('Administrative moderation')
@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@ApiCookieAuth('access_token')
@ApiUnauthorizedResponse({ description: 'Valid active session required' })
@ApiForbiddenResponse({
  description:
    'Active administrator required; mandatory password change must be completed',
})
export class ContentModerationController {
  constructor(private readonly moderation: ContentModerationService) {}
  @Get('reports')
  @ApiOperation({
    summary: 'List open post/comment reports (GEN-10)',
    description:
      'Read-only Member 7 listing, pending mapped to open. Fixed pages of 10, createdAt descending. ' +
      'Owner supplies no ID tie-break; equal timestamps may reorder across pages. Review/itinerary filters return 503. ' +
      'No content bodies, media URLs or reporter profiles are included.',
  })
  @ApiOkResponse({ type: OpenReportPageDto })
  @ApiBadRequestResponse({
    description:
      'Invalid filters or page; only canonical open status is supported',
  })
  @ApiBadGatewayResponse({
    description:
      'Report owner failure or malformed projection; private details are redacted',
  })
  @ApiServiceUnavailableResponse({
    description: 'Requested report type or report dependency unavailable',
  })
  list(@Req() request: AdminRequest, @Query() query: ListOpenReportsDto) {
    return this.moderation.listReports(request.user.userId, query);
  }

  @Patch('reports/:reportId/resolve')
  @ApiOperation({
    summary:
      'Report resolution blocked pending atomic owner/audit contract (GEN-10)',
    description:
      'Valid dismiss/hide/delete requests return 503 without mutations or audit success. Owner resolve has no shared session/CAS API.',
  })
  @ApiBadRequestResponse({
    description: 'Invalid report ID, decision or extra body field',
  })
  @ApiNotFoundResponse({ description: 'Report not found' })
  @ApiConflictResponse({ description: 'Report already resolved' })
  @ApiBadGatewayResponse({
    description: 'Report owner read failed or returned an invalid projection',
  })
  @ApiServiceUnavailableResponse({
    description:
      'Atomic report/content/audit operation unavailable; no mutation executed',
  })
  resolve(
    @Req() request: AdminRequest,
    @Param() path: ReportPathDto,
    @Body() body: ReportDecisionDto,
  ) {
    return this.moderation.resolveReport(request.user.userId, {
      reportId: path.reportId,
      decision: body.decision,
    });
  }

  @Patch('content/:contentType/:contentId')
  @ApiOperation({
    summary:
      'Direct content moderation blocked pending owner interfaces (GEN-10)',
    description:
      'All post/comment/review/itinerary hide/delete operations are currently blocked with 503. ' +
      'No content access, writes or audit success; no ownership or visibility bypass.',
  })
  @ApiBadRequestResponse({
    description: 'Invalid content type/ID, decision or extra body field',
  })
  @ApiBadGatewayResponse({
    description:
      'Administrator account read dependency failed; private details redacted',
  })
  @ApiServiceUnavailableResponse({
    description:
      'Safe administrator content lookup/mutation and audit coordination unavailable',
  })
  direct(
    @Req() request: AdminRequest,
    @Param() path: ContentPathDto,
    @Body() body: ContentDecisionDto,
  ) {
    return this.moderation.moderateContent(request.user.userId, {
      ...path,
      decision: body.decision,
    });
  }
}
