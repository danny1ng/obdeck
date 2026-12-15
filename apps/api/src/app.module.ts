import { Module, type DynamicModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AccountService } from './auth/account.service';
import { AuthController } from './auth/auth.controller';
import { AuthGuard } from './auth/auth.guard';
import { throttlers } from './common/limits';
import { OriginGuard } from './common/origin.guard';
import { ProblemFilter } from './common/problem';
import { CONFIG, type Config } from './config';
import { CustomersController } from './customers/customers.controller';
import { Database } from './db/database';
import { HealthController } from './health/health.controller';
import { InspectionsController } from './inspections/inspections.controller';
import { InspectionsService } from './inspections/inspections.service';
import { VehiclesController } from './vehicles/vehicles.controller';

@Module({})
export class AppModule {
  static register(config: Config): DynamicModule {
    return {
      module: AppModule,
      imports: [ThrottlerModule.forRoot(throttlers(config))],
      controllers: [
        HealthController,
        AuthController,
        CustomersController,
        VehiclesController,
        InspectionsController,
      ],
      providers: [
        { provide: CONFIG, useValue: config },
        Database,
        AccountService,
        InspectionsService,
        // Guards run in this order.
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: OriginGuard },
        { provide: APP_GUARD, useClass: AuthGuard },
        { provide: APP_FILTER, useClass: ProblemFilter },
      ],
    };
  }
}
