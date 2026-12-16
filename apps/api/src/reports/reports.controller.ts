import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Res,
} from '@nestjs/common';
import {
  reportRequest,
  shareRequest,
  type ReportRequest,
  type ReportState,
  type ShareLink,
  type ShareRequest,
} from '@obdeck/contracts';
import type { Response } from 'express';
import type { Session } from '../auth/account.service';
import { CurrentSession } from '../auth/auth.guard';
import { LimitAttempts } from '../common/limits';
import { IdPipe, ZodPipe } from '../common/zod-pipe';
import { ReportsService } from './reports.service';

@Controller('inspections/:id')
export class ReportsController {
  readonly #reports: ReportsService;

  constructor(reports: ReportsService) {
    this.#reports = reports;
  }

  @Get('report')
  state(
    @CurrentSession() { workshopId }: Session,
    @Param('id', IdPipe) id: string,
  ): Promise<ReportState> {
    return this.#reports.state(workshopId, id);
  }

  @Post('report')
  @HttpCode(202)
  @LimitAttempts()
  enqueue(
    @CurrentSession() { workshopId }: Session,
    @Param('id', IdPipe) id: string,
    @Body(new ZodPipe(reportRequest)) { language }: ReportRequest,
  ): Promise<ReportState> {
    return this.#reports.enqueue(workshopId, id, language);
  }

  @Get('report/pdf')
  async pdf(
    @CurrentSession() { workshopId }: Session,
    @Param('id', IdPipe) id: string,
    @Res() response: Response,
  ): Promise<void> {
    const pdf = await this.#reports.pdf(workshopId, id);
    response
      .type('application/pdf')
      .set('Cache-Control', 'no-store')
      .set('Content-Disposition', `attachment; filename="obdeck-report-${id}.pdf"`)
      .send(pdf);
  }

  @Post('share')
  @LimitAttempts()
  share(
    @CurrentSession() { workshopId }: Session,
    @Param('id', IdPipe) id: string,
    @Body(new ZodPipe(shareRequest)) { days }: ShareRequest,
  ): Promise<ShareLink> {
    return this.#reports.share(workshopId, id, days);
  }

  @Delete('share')
  @HttpCode(204)
  revoke(
    @CurrentSession() { workshopId }: Session,
    @Param('id', IdPipe) id: string,
  ): Promise<void> {
    return this.#reports.revokeShare(workshopId, id);
  }
}
