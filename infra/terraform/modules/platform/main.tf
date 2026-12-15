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

resource "helm_release" "database" {
  name      = local.database
  namespace = kubernetes_namespace_v1.app.metadata[0].name
  chart     = "${path.module}/../../../charts/database"
  values = [yamlencode({
    instances = var.database_instances
    storage   = var.database_storage
    apiSecret = kubernetes_secret_v1.api.metadata[0].name
  })]

  depends_on = [helm_release.database_operator]
}
