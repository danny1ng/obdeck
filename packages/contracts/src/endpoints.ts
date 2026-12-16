import type * as z from 'zod';
import * as s from './schemas';

export interface Endpoint {
  readonly method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  /** Path below `/api`, with parameters as `:id`. */
  readonly path: string;
  readonly summary: string;
  readonly public?: true;
  readonly query?: z.ZodObject;
  readonly body?: z.ZodObject;
  /** Successful responses by status. `null` stands for an empty response. */
  readonly responses: Readonly<Record<number, z.ZodType | null>>;
  /** Type of the successful responses, JSON when omitted. */
  readonly contentType?: string;
  readonly errors?: readonly number[];
}

/** Every route of the API. A test keeps this list and the controllers in sync. */
export const endpoints = [
  {
    method: 'GET',
    path: '/health/live',
    summary: 'Process is running',
    public: true,
    responses: { 204: null },
  },
  {
    method: 'GET',
    path: '/health/ready',
    summary: 'Database is reachable',
    public: true,
    responses: { 204: null },
    errors: [503],
  },
  {
    method: 'POST',
    path: '/auth/login',
    summary: 'Sign in',
    public: true,
    body: s.loginInput,
    responses: { 200: s.account },
    errors: [400, 401, 429],
  },
  {
    method: 'POST',
    path: '/auth/demo',
    summary: 'Open a temporary demo workshop with fictional data',
    public: true,
    responses: { 201: s.account },
    errors: [429],
  },
  {
    method: 'POST',
    path: '/auth/logout',
    summary: 'Sign out',
    public: true,
    responses: { 204: null },
  },
  {
    method: 'GET',
    path: '/auth/me',
    summary: 'Current workshop and user',
    responses: { 200: s.account },
  },
  {
    method: 'GET',
    path: '/customers',
    summary: 'List customers by name',
    query: s.customerQuery,
    responses: { 200: s.pageOf(s.customer) },
    errors: [400],
  },
  {
    method: 'POST',
    path: '/customers',
    summary: 'Add a customer',
    body: s.customerInput,
    responses: { 201: s.customer },
    errors: [400],
  },
  {
    method: 'GET',
    path: '/customers/:id',
    summary: 'Read a customer',
    responses: { 200: s.customer },
    errors: [404],
  },
  {
    method: 'PUT',
    path: '/customers/:id',
    summary: 'Change a customer',
    body: s.customerInput,
    responses: { 200: s.customer },
    errors: [400, 404],
  },
  {
    method: 'DELETE',
    path: '/customers/:id',
    summary: 'Delete a customer with all vehicles and inspections',
    responses: { 204: null },
    errors: [404],
  },
  {
    method: 'GET',
    path: '/vehicles',
    summary: 'List vehicles, newest first',
    query: s.vehicleQuery,
    responses: { 200: s.pageOf(s.vehicle) },
    errors: [400],
  },
  {
    method: 'POST',
    path: '/vehicles',
    summary: 'Add a vehicle, together with its customer if needed',
    body: s.newVehicleInput,
    responses: { 201: s.vehicle },
    errors: [400, 409, 422],
  },
  {
    method: 'GET',
    path: '/vehicles/:id',
    summary: 'Read a vehicle',
    responses: { 200: s.vehicle },
    errors: [404],
  },
  {
    method: 'PUT',
    path: '/vehicles/:id',
    summary: 'Change a vehicle',
    body: s.vehicleInput,
    responses: { 200: s.vehicle },
    errors: [400, 404, 409, 422],
  },
  {
    method: 'DELETE',
    path: '/vehicles/:id',
    summary: 'Delete a vehicle with all inspections',
    responses: { 204: null },
    errors: [404],
  },
  {
    method: 'GET',
    path: '/inspections',
    summary: 'List inspections, newest first',
    query: s.inspectionQuery,
    responses: { 200: s.pageOf(s.inspectionSummary) },
    errors: [400],
  },
  {
    method: 'GET',
    path: '/inspections/:id',
    summary: 'Read an inspection',
    responses: { 200: s.inspection },
    errors: [404],
  },
  {
    method: 'PUT',
    path: '/inspections/:id',
    summary: 'Create or change an inspection. Safe to repeat',
    body: s.inspectionInput,
    responses: { 200: s.inspection, 201: s.inspection },
    errors: [400, 404, 409, 422],
  },
  {
    method: 'DELETE',
    path: '/inspections/:id',
    summary: 'Delete an inspection',
    responses: { 204: null },
    errors: [404],
  },
  {
    method: 'GET',
    path: '/inspections/:id/report',
    summary: 'State of the report of an inspection',
    responses: { 200: s.reportState },
    errors: [404],
  },
  {
    method: 'POST',
    path: '/inspections/:id/report',
    summary: 'Build the report in the given language',
    body: s.reportRequest,
    responses: { 202: s.reportState },
    errors: [400, 404],
  },
  {
    method: 'GET',
    path: '/inspections/:id/report/pdf',
    summary: 'Download the report',
    responses: { 200: s.pdfDocument },
    contentType: 'application/pdf',
    errors: [404, 409],
  },
  {
    method: 'POST',
    path: '/inspections/:id/share',
    summary: 'Create a share link, revoking the previous one',
    body: s.shareRequest,
    responses: { 201: s.shareLink },
    errors: [400, 404],
  },
  {
    method: 'DELETE',
    path: '/inspections/:id/share',
    summary: 'Revoke the active share link',
    responses: { 204: null },
    errors: [404],
  },
  {
    method: 'GET',
    path: '/reports/:token',
    summary: 'Public report page',
    public: true,
    responses: { 200: s.htmlDocument },
    contentType: 'text/html',
    errors: [404],
  },
  {
    method: 'GET',
    path: '/reports/:token/pdf',
    summary: 'Public report as PDF',
    public: true,
    responses: { 200: s.pdfDocument },
    contentType: 'application/pdf',
    errors: [404],
  },
] as const satisfies readonly Endpoint[];
