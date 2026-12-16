# OBDeck Phase 4: Operations

Status: approved
Date: 2026-12-16

## Purpose

Make the running system observable, able to grow with load, and recoverable from a lost
database.

## Metrics and dashboards

- The API and worker expose Prometheus metrics at `GET /metrics` on their own port, not
  through the public ingress. Default process metrics plus `http_requests_total` by method,
  route pattern, status class and `http_request_duration_seconds` histogram (route templates
  such as `/api/vehicles/:id`, never raw ids).
- `kube-prometheus-stack` is installed by Terraform with a ServiceMonitor for API and worker,
  alert rules (API down, 5xx rate, latency, database unavailable, queue stuck, failed jobs,
  backup missing) and a small Grafana dashboard provisioned as code.
- A public HTML dashboard is out of scope; the local port-forward is the way to look.

## Autoscaling

- HorizontalPodAutoscaler v2 for API (CPU 60%, 2 to 4 replicas) and web (CPU 70%, 2 to 3).
  The worker stays at one replica because jobs are claimed exclusively.
- PodDisruptionBudget for web as well; requests stay covered while replicas move.

## Backups and restore

- CloudNativePG object store backups: a RustFS instance (S3-compatible, Apache 2.0; MinIO
  images are no longer published) in the cluster holds WAL and base backups of the database
  through Barman Cloud. Daily base backup at 02:30 and WAL archiving give point-in-time
  recovery. Native Barman Cloud support in CNPG is marked deprecated for 1.32; moving to the
  Barman Cloud plugin is the next step when the operator is upgraded.
- `pnpm k8s:backup-check` proves it: it creates a canary row, waits for the WAL to arrive,
  restores the latest backup into a temporary cluster, and checks that the canary is there.
  It fails loudly if no fresh backup exists.
- The restore drill is also a documented command for a real server: restore into a new
  cluster, run migrations, point the API at it.

## Local cluster limits

The local k3d cluster runs on one machine. Monitoring adds several hundred MB of memory;
values are set to minimal requests for laptop use. Production numbers live in docs.

## Testing

- Unit test for metrics: route labels are templates, status classes aggregate.
- In the cluster check: `/metrics` answers on the pod, dashboards and alerts are loaded, HPA
  has current metrics, backup-drill script passes.
