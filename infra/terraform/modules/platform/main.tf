locals {
  database   = "obdeck-db"
  api_secret = "${local.database}-api"
}

resource "kubernetes_namespace_v1" "app" {
  metadata {
    name = var.namespace
    labels = {
      # Rejects pods that run as root or ask for extra privileges.
      "pod-security.kubernetes.io/enforce" = "restricted"
    }
  }
}

resource "helm_release" "database_operator" {
  name             = "cnpg"
  namespace        = "cnpg-system"
  create_namespace = true
  repository       = "https://cloudnative-pg.github.io/charts"
  chart            = "cloudnative-pg"
  version          = "0.30.0"
}

resource "random_password" "api" {
  length  = 40
  special = false # goes into a connection URL
}

resource "kubernetes_secret_v1" "api" {
  metadata {
    name      = local.api_secret
    namespace = kubernetes_namespace_v1.app.metadata[0].name
    labels    = { "cnpg.io/reload" = "true" }
  }
  type = "kubernetes.io/basic-auth"
  data = {
    username = "obdeck_app"
    password = random_password.api.result
  }
}

resource "random_password" "backup" {
  length  = 32
  special = false
}

resource "kubernetes_namespace_v1" "backup" {
  metadata {
    name = "backup"
  }
}

resource "kubernetes_secret_v1" "backup_credentials" {
  metadata {
    name      = "obdeck-backup-credentials"
    namespace = kubernetes_namespace_v1.backup.metadata[0].name
  }
  type = "Opaque"
  data = {
    RUSTFS_ACCESS_KEY = "obdeck-backup"
    RUSTFS_SECRET_KEY = random_password.backup.result
  }
}

# S3-compatible store for database backups. Kept in its own namespace so its images do not
# have to satisfy the restricted policy of the application namespace.
resource "helm_release" "backup_store" {
  name      = "obdeck-backup"
  namespace = kubernetes_namespace_v1.backup.metadata[0].name
  chart     = "${path.module}/../../../charts/backup"
  values = [yamlencode({
    credentialsSecret = kubernetes_secret_v1.backup_credentials.metadata[0].name
  })]
  timeout = 600
}

# The PostgreSQL instances reach the store through the namespace's NetworkPolicy rules only.
resource "kubernetes_network_policy_v1" "backup_in" {
  metadata {
    name      = "allow-obdeck"
    namespace = kubernetes_namespace_v1.backup.metadata[0].name
  }
  spec {
    pod_selector {}
    policy_types = ["Ingress"]
    ingress {
      from {
        namespace_selector {
          match_labels = { "kubernetes.io/metadata.name" = var.namespace }
        }
      }
      from {
        namespace_selector {
          match_labels = { "kubernetes.io/metadata.name" = kubernetes_namespace_v1.backup.metadata[0].name }
        }
      }
      ports {
        port     = "9000"
        protocol = "TCP"
      }
    }
  }
}

resource "kubernetes_secret_v1" "backup" {
  metadata {
    name      = "obdeck-db-backup"
    namespace = kubernetes_namespace_v1.app.metadata[0].name
  }
  type = "Opaque"
  data = {
    ACCESS_KEY_ID     = "obdeck-backup"
    ACCESS_SECRET_KEY = random_password.backup.result
  }
}

resource "helm_release" "database" {
  name      = local.database
  namespace = kubernetes_namespace_v1.app.metadata[0].name
  chart     = "${path.module}/../../../charts/database"
  values = [yamlencode({
    instances = var.database_instances
    storage   = var.database_storage
    apiSecret = kubernetes_secret_v1.api.metadata[0].name
    backup    = { enabled = true }
  })]

  depends_on = [
    helm_release.database_operator,
    helm_release.backup_store,
    kubernetes_secret_v1.backup,
  ]
}

# Prometheus, Alertmanager and Grafana. Selectors accept the labels of infra/charts/obdeck.
resource "helm_release" "monitoring" {
  name             = "obdeck-monitoring"
  namespace        = "monitoring"
  create_namespace = true
  repository       = "https://prometheus-community.github.io/helm-charts"
  chart            = "kube-prometheus-stack"
  version          = "96.3.0"
  values = [yamlencode({
    alertmanager = {
      enabled = true
      alertmanagerSpec = {
        resources = { requests = { cpu = "10m", memory = "32Mi" }, limits = { memory = "64Mi" } }
      }
    }
    grafana = {
      env = { GF_ANALYTICS_CHECK_FOR_UPDATES = "false", GF_ANALYTICS_CHECK_FOR_PLUGIN_UPDATES = "false" }
      resources = {
        requests = { cpu = "20m", memory = "128Mi" }
        limits   = { memory = "512Mi" }
      }
      persistence = { enabled = false }
    }
    prometheus = {
      prometheusSpec = {
        retention = "3d"
        resources = {
          requests = { cpu = "50m", memory = "256Mi" }
          limits   = { memory = "640Mi" }
        }
        storageSpec = {
          emptyDir = { medium = "Memory" }
        }
      }
    }
    # k3s does not expose these control plane endpoints to the chart's default scrape targets.
    kubeEtcd              = { enabled = false }
    kubeControllerManager = { enabled = false }
    kubeScheduler         = { enabled = false }
    kubeProxy             = { enabled = false }
  })]
  timeout = 900
}
