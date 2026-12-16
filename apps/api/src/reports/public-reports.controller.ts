import { Controller, Get, Param, Res } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { Public } from '../auth/auth.guard';
import { renderReportHtml } from './report-html';
import { ReportsService } from './reports.service';

/** Pages behind a share token. No session is needed; everything else stays private. */
@Public()
// The route has a strict per-address limit through the default throttler.
@SkipThrottle({ attempts: true })
@Controller('reports')
export class PublicReportsController {
  readonly #reports: ReportsService;

  constructor(reports: ReportsService) {
    this.#reports = reports;
  }

  @Get(':token')
  async page(@Param('token') token: string, @Res() response: Response): Promise<void> {
    const { snapshot } = await this.#reports.shared(token.slice(0, 100));
    response
      .type('text/html')
      .set('Cache-Control', 'no-store')
      .set('X-Robots-Tag', 'noindex, nofollow')
      .set('Referrer-Policy', 'no-referrer')
      .set(
        'Content-Security-Policy',
        "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      )
      .send(renderReportHtml(snapshot));
  }

  @Get(':token/pdf')
  async pdf(@Param('token') token: string, @Res() response: Response): Promise<void> {
    const { pdf } = await this.#reports.shared(token.slice(0, 100));
    response
      .type('application/pdf')
      .set('Cache-Control', 'no-store')
      .set('X-Robots-Tag', 'noindex, nofollow')
      .set('Referrer-Policy', 'no-referrer')
      .set('Content-Disposition', 'inline; filename="obdeck-report.pdf"')
      .send(pdf);
  }
}
