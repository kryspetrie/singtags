output "aws_region" {
  value = var.aws_region
}

output "s3_bucket" {
  value = var.s3_bucket
}

output "s3_library_prefix" {
  value = var.s3_library_prefix
}

output "s3_state_key" {
  value = var.s3_state_key
}

output "schedule_expression" {
  value = var.schedule_expression
}

output "schedule_enabled" {
  value = var.schedule_enabled
}

output "ecr_repository_url" {
  value = aws_ecr_repository.sync.repository_url
}

output "ecr_repository_name" {
  value = aws_ecr_repository.sync.name
}

output "sync_lambda_name" {
  value = var.create_lambda ? aws_lambda_function.sync[0].function_name : null
}

output "sync_lambda_arn" {
  value = var.create_lambda ? aws_lambda_function.sync[0].arn : null
}

output "sync_lambda_alias" {
  value = var.create_lambda ? aws_lambda_alias.sync_live[0].arn : null
}

output "sync_state_machine_arn" {
  value = var.create_lambda ? aws_sfn_state_machine.weekly_sync[0].arn : null
}

output "eventbridge_rule_name" {
  value = var.create_lambda ? aws_cloudwatch_event_rule.weekly[0].name : null
}

output "image_uri_latest" {
  value = "${aws_ecr_repository.sync.repository_url}:latest"
}
