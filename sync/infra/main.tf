data "aws_caller_identity" "current" {}
data "aws_region" "current" {}

locals {
  account_id     = data.aws_caller_identity.current.account_id
  name           = var.project_name
  ecr_url        = aws_ecr_repository.sync.repository_url
  image_uri      = "${local.ecr_url}:${var.image_tag}"
  bucket         = var.s3_bucket
  library_prefix = trim(var.s3_library_prefix, "/")
  state_key      = trim(var.s3_state_key, "/")
  library_arn    = "arn:aws:s3:::${local.bucket}/${local.library_prefix}"
  indexes_arn    = "arn:aws:s3:::${local.bucket}/indexes"
  tags_arn       = "arn:aws:s3:::${local.bucket}/tags"
}

# -----------------------------------------------------------------------------
# ECR
# -----------------------------------------------------------------------------

resource "aws_ecr_repository" "sync" {
  name                 = "${local.name}-sync"
  image_tag_mutability = "MUTABLE"
  force_delete         = false

  image_scanning_configuration {
    scan_on_push = true
  }
}

resource "aws_ecr_lifecycle_policy" "sync" {
  repository = aws_ecr_repository.sync.name
  policy = jsonencode({
    rules = [
      {
        rulePriority = 1
        description  = "Keep last 10 images"
        selection = {
          tagStatus   = "any"
          countType   = "imageCountMoreThan"
          countNumber = 10
        }
        action = { type = "expire" }
      }
    ]
  })
}

# -----------------------------------------------------------------------------
# IAM — Lambda
# -----------------------------------------------------------------------------

data "aws_iam_policy_document" "lambda_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "lambda_sync" {
  name               = "${local.name}-sync-lambda"
  assume_role_policy = data.aws_iam_policy_document.lambda_assume.json
}

resource "aws_iam_role_policy_attachment" "lambda_basic" {
  role       = aws_iam_role.lambda_sync.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

data "aws_iam_policy_document" "lambda_sync" {
  statement {
    sid = "ListProdBucket"
    actions = [
      "s3:ListBucket",
      "s3:GetBucketLocation",
    ]
    # Object writes stay scoped below; list is required to discover library folders.
    resources = ["arn:aws:s3:::${local.bucket}"]
  }

  statement {
    sid = "ReadWriteLibraryIndexesTags"
    actions = [
      "s3:GetObject",
      "s3:PutObject",
      "s3:DeleteObject",
    ]
    resources = [
      "${local.library_arn}/*",
      "${local.indexes_arn}/*",
      "${local.tags_arn}/*",
    ]
  }
}

resource "aws_iam_role_policy" "lambda_sync" {
  name   = "${local.name}-sync-lambda"
  role   = aws_iam_role.lambda_sync.id
  policy = data.aws_iam_policy_document.lambda_sync.json
}

# -----------------------------------------------------------------------------
# Lambda (container)
# -----------------------------------------------------------------------------

resource "aws_lambda_function" "sync" {
  count = var.create_lambda ? 1 : 0

  function_name = "${local.name}-sync"
  role          = aws_iam_role.lambda_sync.arn
  package_type  = "Image"
  image_uri     = local.image_uri
  memory_size   = var.lambda_memory_mb
  timeout       = var.lambda_timeout_seconds
  architectures = ["x86_64"]

  environment {
    variables = {
      S3_BUCKET                     = local.bucket
      S3_LIBRARY_PREFIX             = local.library_prefix
      S3_STATE_KEY                  = local.state_key
      MIRROR_ROOT                   = "/tmp/mirror"
      SCRATCH_ONLY                  = "1"
      ASR_ENABLED                   = "1"
      ASR_MODEL                     = "small.en"
      ASR_BEAM_SIZE                 = "1"
      ASR_MIN_REMAINING_SECONDS     = "90"
      ORIGIN_RETRY_INTERVAL_SECONDS = tostring(var.origin_retry_interval_seconds)
      ORIGIN_RETRY_MAX_ATTEMPTS     = tostring(var.origin_retry_max_attempts)
      FRONTIER_MISS_LIMIT           = tostring(var.frontier_miss_limit)
      HF_HOME                       = "/opt/hf-cache"
      XDG_CACHE_HOME                = "/opt/hf-cache"
    }
  }

  # Image updates are done by infra/scripts/lambda_publish.sh
  lifecycle {
    ignore_changes = [image_uri]
  }

  depends_on = [
    aws_iam_role_policy_attachment.lambda_basic,
    aws_iam_role_policy.lambda_sync,
  ]
}

resource "aws_lambda_alias" "sync_live" {
  count = var.create_lambda ? 1 : 0

  name             = "live"
  function_name    = aws_lambda_function.sync[0].function_name
  function_version = "$LATEST"

  lifecycle {
    ignore_changes = [function_version]
  }
}

# -----------------------------------------------------------------------------
# Step Functions + EventBridge
# -----------------------------------------------------------------------------

data "aws_iam_policy_document" "sfn_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["states.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "sfn" {
  name               = "${local.name}-sync-sfn"
  assume_role_policy = data.aws_iam_policy_document.sfn_assume.json
}

data "aws_iam_policy_document" "sfn" {
  count = var.create_lambda ? 1 : 0

  statement {
    actions = ["lambda:InvokeFunction"]
    resources = [
      aws_lambda_function.sync[0].arn,
      "${aws_lambda_function.sync[0].arn}:*",
      aws_lambda_alias.sync_live[0].arn,
    ]
  }
}

resource "aws_iam_role_policy" "sfn" {
  count = var.create_lambda ? 1 : 0

  name   = "${local.name}-sync-sfn"
  role   = aws_iam_role.sfn.id
  policy = data.aws_iam_policy_document.sfn[0].json
}

resource "aws_sfn_state_machine" "weekly_sync" {
  count = var.create_lambda ? 1 : 0

  name     = "${local.name}-weekly-sync"
  role_arn = aws_iam_role.sfn.arn
  definition = templatefile("${path.module}/statemachine/weekly_sync.asl.json", {
    SyncLambdaArn = aws_lambda_alias.sync_live[0].arn
  })
}

data "aws_iam_policy_document" "events_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["events.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "events" {
  count = var.create_lambda ? 1 : 0

  name               = "${local.name}-sync-events"
  assume_role_policy = data.aws_iam_policy_document.events_assume.json
}

data "aws_iam_policy_document" "events" {
  count = var.create_lambda ? 1 : 0

  statement {
    actions   = ["states:StartExecution"]
    resources = [aws_sfn_state_machine.weekly_sync[0].arn]
  }
}

resource "aws_iam_role_policy" "events" {
  count = var.create_lambda ? 1 : 0

  name   = "${local.name}-sync-events"
  role   = aws_iam_role.events[0].id
  policy = data.aws_iam_policy_document.events[0].json
}

resource "aws_cloudwatch_event_rule" "weekly" {
  count = var.create_lambda ? 1 : 0

  name                = "${local.name}-weekly-sync"
  description         = "Start weekly barbershoptags → singtags-prod sync (S3-native)"
  schedule_expression = var.schedule_expression
  state               = var.schedule_enabled ? "ENABLED" : "DISABLED"
}

resource "aws_cloudwatch_event_target" "weekly" {
  count = var.create_lambda ? 1 : 0

  rule      = aws_cloudwatch_event_rule.weekly[0].name
  target_id = "WeeklySyncStateMachine"
  arn       = aws_sfn_state_machine.weekly_sync[0].arn
  role_arn  = aws_iam_role.events[0].arn

  input = jsonencode({
    attempt = 1
    limit   = 0
  })
}
