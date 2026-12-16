import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { cookieName } from '../auth/auth.guard';
import type { Config } from '../config';
import { createOpenApi } from './openapi';

const PAGE = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>OBDeck API</title>
    <link rel="stylesheet" href="/api/docs/swagger-ui.css" />
  </head>
  <body>
    <div id="ui"></div>
    <script src="/api/docs/swagger-ui-bundle.js"></script>
    <script src="/api/docs/start.js"></script>
  </body>
</html>`;

const START = `SwaggerUIBundle({ url: '/api/openapi.json', dom_id: '#ui' });`;

/** Serves the API description and Swagger UI from this server, without a CDN. */
export function serveDocs(app: NestExpressApplication, config: Config): void {
  const description = createOpenApi(cookieName(config));
  const packageFile = createRequire(import.meta.url).resolve(
    'swagger-ui-dist/package.json',
  );

  app.use('/api/openapi.json', (_: Request, response: Response) =>
    response.json(description),
  );
  app.use('/api/docs/start.js', (_: Request, response: Response) =>
    response.type('js').send(START),
  );
  app.use('/api/docs', (request: Request, response: Response, next: () => void) => {
    if (request.path === '/') response.type('html').send(PAGE);
    else next();
  });
  app.useStaticAssets(dirname(packageFile), { prefix: '/api/docs', index: false });
}
