variable "project_name" {
  type        = string
  description = "Name prefix for IAM/ECR/Lambda/SFN resources"
  default     = "singtags"
}

variable "aws_region" {
  type    = string
  default = "us-east-1"
}

variable "aws_profile" {
  type        = string
  description = "Optional AWS CLI profile (empty = default chain / env)"
  default     = ""
}

variable "s3_bucket" {
  type        = string
  description = "Existing public SingTags prod bucket (library + indexes + tags + SPA)"
  default     = "singtags-prod"
}

variable "s3_library_prefix" {
  type        = string
  description = "Library media + _state prefix inside the bucket (no leading/trailing slash)"
  default     = "library"
}

variable "s3_state_key" {
  type        = string
  description = "Sync state object key (relative to bucket root)"
  default     = "library/_state/sync_state.json"
}

variable "schedule_expression" {
  type        = string
  description = "EventBridge schedule for the weekly sync state machine"
  default     = "cron(0 6 ? * SUN *)"
}

variable "schedule_enabled" {
  type        = bool
  description = "When false, EventBridge rule exists but does not fire (safe bootstrap)"
  default     = false
}

variable "lambda_memory_mb" {
  type    = number
  default = 3008
}

variable "lambda_timeout_seconds" {
  type    = number
  default = 900
}

variable "image_tag" {
  type        = string
  description = "ECR image tag Terraform uses for the initial Lambda create (publish script updates later)"
  default     = "latest"
}

variable "origin_retry_interval_seconds" {
  type    = number
  default = 3600
}

variable "origin_retry_max_attempts" {
  type    = number
  default = 24
}

variable "frontier_miss_limit" {
  type        = number
  description = "Max frontier tags processed per Lambda invocation (0 = use code default)"
  default     = 40
}

variable "create_lambda" {
  type        = bool
  description = "Set false for ECR-only bootstrap before the first image push"
  default     = true
}
