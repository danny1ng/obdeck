import { z } from 'zod';

const environment = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  /** Address of the web app. Changes from other origins are rejected. */
  WEB_ORIGIN: z.url({ protocol: /^https?$/ }).transform((url) => new URL(url).origin),
  PORT: z.coerce.number().int().default(3_000),
  METRICS_PORT: z.coerce.number().int().default(9_460),
  NODE_ENV: z.string().default('development'),
  /** Number of proxies in front of the API, needed to see the visitor's address. */
  TRUSTED_PROXIES: z.coerce.number().int().min(0).default(0),
});

export interface Config {
  readonly databaseUrl: string;
  readonly webOrigin: string;
  readonly port: number;
  /** Prometheus metrics, never routed through the ingress. */
  readonly metricsPort: number;
  readonly production: boolean;
  readonly trustedProxies: number;
  /** Sign-ins and new demos per address and minute. */
  readonly authLimit: number;
  readonly logs: boolean;
}

export const CONFIG = Symbol('config');

export function loadConfig(variables: NodeJS.ProcessEnv): Config {
  const result = environment.safeParse(variables);
  if (!result.success) {
    throw new Error(`Invalid environment variables\n${z.prettifyError(result.error)}`);
  }
  const env = result.data;
  return {
    databaseUrl: env.DATABASE_URL,
    webOrigin: env.WEB_ORIGIN,
    port: env.PORT,
    metricsPort: env.METRICS_PORT,
    production: env.NODE_ENV === 'production',
    trustedProxies: env.TRUSTED_PROXIES,
    authLimit: 10,
    logs: true,
  };
}
