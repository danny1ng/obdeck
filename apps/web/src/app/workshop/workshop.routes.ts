import type { Routes } from '@angular/router';
import { InspectionPage } from '../inspection/inspection-page';
import { NewInspection } from './new-inspection';
import { Overview } from './overview';
import { VehiclePage } from './vehicle-page';

export const workshopRoutes: Routes = [
  { path: '', pathMatch: 'full', component: Overview },
  { path: 'new', component: NewInspection },
  { path: 'vehicles/:id', component: VehiclePage },
  { path: 'inspections/:id', pathMatch: 'full', redirectTo: 'inspections/:id/intake' },
  { path: 'inspections/:id/:step', component: InspectionPage },
];
