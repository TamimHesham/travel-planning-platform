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
  @ApiOperation({ summary: 'List open reports for all supported content (GEN-10)' })
  @ApiOkResponse({ type: OpenReportPageDto })
  @ApiBadRequestResponse({
    description:
      'Invalid filters or page; only canonical open status is supported',
  })
  @ApiBadGatewayResponse({
    description:
      'Report owner failure or malformed projection; private details are redacted',
  })
  list(@Req() request: AdminRequest, @Query() query: ListOpenReportsDto) {
    return this.moderation.listReports(request.user.userId, query);
  }

  @Patch('reports/:reportId/resolve')
  @ApiOperation({ summary: 'Resolve a report by dismissing, hiding or deleting (GEN-10)' })
  @ApiOkResponse({ description: 'Report resolved and action audited' })
  @ApiBadRequestResponse({
    description: 'Invalid report ID, decision or extra body field',
  })
  @ApiNotFoundResponse({ description: 'Report not found' })
  @ApiConflictResponse({ description: 'Report already resolved' })
  @ApiBadGatewayResponse({
    description: 'Report owner read failed or returned an invalid projection',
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
  @ApiOperation({ summary: 'Hide or delete content and record the action (GEN-10)' })
  @ApiOkResponse({ description: 'Content moderated and action audited' })
  @ApiNotFoundResponse({ description: 'Content not found' })
  @ApiConflictResponse({ description: 'Content already hidden' })
  @ApiBadRequestResponse({
    description: 'Invalid content type/ID, decision or extra body field',
  })
  @ApiBadGatewayResponse({
    description:
      'Administrator account read dependency failed; private details redacted',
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
