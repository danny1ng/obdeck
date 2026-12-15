variable "namespace" {
  description = "Namespace of the application and its database"
  type        = string
  default     = "obdeck"
}

variable "database_instances" {
  description = "Number of PostgreSQL instances; more than one gives automatic failover"
  type        = number
  default     = 1
}

variable "database_storage" {
  description = "Volume size of each PostgreSQL instance"
  type        = string
  default     = "2Gi"
}
