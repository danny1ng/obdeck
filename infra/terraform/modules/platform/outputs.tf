output "namespace" {
  value = kubernetes_namespace_v1.app.metadata[0].name
}

output "database" {
  description = "Name of the database cluster; services and secrets start with it"
  value       = helm_release.database.name
}
