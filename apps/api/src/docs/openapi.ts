import { endpoints, problem, type Endpoint } from '@obdeck/contracts';
import { STATUS_CODES } from 'node:http';
import { z } from 'zod';

function jsonSchema(schema: z.ZodType, io: 'input' | 'output') {
  const { $schema: _, ...definition } = z.toJSONSchema(schema, { io });
  return definition;
}

function queryParameters(query: z.ZodObject) {
  const { properties = {}, required = [] } = jsonSchema(query, 'input');
  return Object.entries(properties).map(([name, schema]) => ({
    name,
    in: 'query',
    required: required.includes(name),
    schema,
  }));
}

function describe(endpoint: Endpoint) {
  const errors = [...(endpoint.errors ?? []), ...(endpoint.public ? [] : [401])];
  const pathParameters = [...endpoint.path.matchAll(/:(\w+)/g)].map(([, name]) => ({
    name,
    in: 'path',
    required: true,
    schema: { type: 'string', format: 'uuid' },
  }));
  return {
    summary: endpoint.summary,
    tags: [endpoint.path.split('/')[1]],
    security: endpoint.public ? [] : [{ session: [] }],
    parameters: [
      ...pathParameters,
      ...(endpoint.query ? queryParameters(endpoint.query) : []),
    ],
    ...(endpoint.body && {
      requestBody: {
        required: true,
        content: { 'application/json': { schema: jsonSchema(endpoint.body, 'input') } },
      },
    }),
    responses: {
      ...Object.fromEntries(
        Object.entries(endpoint.responses).map(([status, schema]) => [
          status,
          {
            description: STATUS_CODES[status],
            ...(schema && {
              content: {
                [endpoint.contentType ?? 'application/json']: {
                  schema: jsonSchema(schema, 'output'),
                },
              },
            }),
          },
        ]),
      ),
      ...Object.fromEntries(
        errors.map((status) => [
          status,
          {
            description: STATUS_CODES[status],
            content: {
              'application/problem+json': {
                schema: { $ref: '#/components/schemas/Problem' },
              },
            },
          },
        ]),
      ),
    },
  };
}

/** Built from the shared contracts, so it cannot describe something else. */
export function createOpenApi(cookie: string) {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const endpoint of endpoints) {
    const path = `/api${endpoint.path.replace(/:(\w+)/g, '{$1}')}`;
    paths[path] = { ...paths[path], [endpoint.method.toLowerCase()]: describe(endpoint) };
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'OBDeck API',
      version: '1',
      description:
        'Start with `POST /api/auth/demo`: it opens a temporary workshop with fictional data.',
    },
    paths,
    components: {
      schemas: { Problem: jsonSchema(problem, 'output') },
      securitySchemes: { session: { type: 'apiKey', in: 'cookie', name: cookie } },
    },
  };
}
