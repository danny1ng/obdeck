import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import {
  inspectionInput,
  inspectionQuery,
  type Inspection,
  type InspectionInput,
  type InspectionQuery,
  type InspectionSummary,
  type Page,
} from '@obdeck/contracts';
import type { Response } from 'express';
import type { Session } from '../auth/account.service';
import { CurrentSession } from '../auth/auth.guard';
import { ProblemException } from '../common/problem';
import { IdPipe, ZodPipe } from '../common/zod-pipe';
import { InspectionsService } from './inspections.service';

@Controller('inspections')
export class InspectionsController {
  readonly #inspections: InspectionsService;

  constructor(inspections: InspectionsService) {
    this.#inspections = inspections;
  }

  @Get()
  list(
    @CurrentSession() { workshopId }: Session,
    @Query(new ZodPipe(inspectionQuery)) query: InspectionQuery,
  ): Promise<Page<InspectionSummary>> {
    return this.#inspections.list(workshopId, query);
  }

  @Get(':id')
  read(
    @CurrentSession() { workshopId }: Session,
    @Param('id', IdPipe) id: string,
  ): Promise<Inspection> {
    return this.#inspections.read(workshopId, id);
  }

  @Put(':id')
  async save(
    @CurrentSession() session: Session,
    @Param('id', IdPipe) id: string,
    @Body(new ZodPipe(inspectionInput)) input: InspectionInput,
    @Res({ passthrough: true }) response: Response,
  ): Promise<Inspection> {
    const isDemo = session.account.workshop.expiresAt !== null;
    const isSimulated = [...input.measurements, input.diagnosis].some(
      (item) => item?.source === 'emulator',
    );
    if (isSimulated && !isDemo) {
      throw new ProblemException('simulated_data');
    }
    const { workshopId } = session;
    const { created, inspection } = await this.#inspections.save(workshopId, id, input);
    response.status(created ? 201 : 200);
    return inspection;
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @CurrentSession() { workshopId }: Session,
    @Param('id', IdPipe) id: string,
  ): Promise<void> {
    return this.#inspections.remove(workshopId, id);
  }
}
