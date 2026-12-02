#!/usr/bin/env bash
# Production-safe weekly CRON configure for barbershoptags → singtags-prod.
#
# Safe bootstrap order:
#   ./configure_weekly_cron.sh                 # terraform apply, schedule DISABLED
#   ./configure_weekly_cron.sh --smoke         # SFN StartExecution limit=1
#   ./configure_weekly_cron.sh --enable        # enable Sunday CRON after smoke OK
#   ./configure_weekly_cron.sh --disable       # turn CRON off immediately
#
# Env: AWS_PROFILE, AWS_REGION (default us-east-1), S3_BUCKET (default singtags-prod)
# Optional: TF_VAR_* overrides. Auto-approve terraform with -y.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=infra/scripts/_common.sh
source "${SCRIPT_DIR}/_common.sh"

SMOKE_MARKER="${INFRA_DIR}/.weekly_sync_smoke_ok"
OPERATOR_POLICY="${INFRA_DIR}/iam/weekly_sync_operator_policy.json"
AUTO_APPROVE=0
MODE="apply" # apply | bootstrap | smoke | enable | disable
FORCE_ENABLE=0
CREATE_LAMBDA=true

usage() {
  sed -n '2,14p' "$0"
  exit 2
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    -y|--yes|--auto-approve) AUTO_APPROVE=1; shift ;;
    --bootstrap) MODE="bootstrap"; CREATE_LAMBDA=false; shift ;;
    --smoke) MODE="smoke"; shift ;;
    --enable) MODE="enable"; shift ;;
    --disable) MODE="disable"; shift ;;
    --force-enable) FORCE_ENABLE=1; MODE="enable"; shift ;;
    -h|--help) usage ;;
    *)
      echo "Unknown arg: $1" >&2
      usage
      ;;
  esac
done

require_cmd aws terraform
S3_BUCKET="${S3_BUCKET:-singtags-prod}"
AWS_REGION="${AWS_REGION:-us-east-1}"

TF_YES=()
[[ "${AUTO_APPROVE}" -eq 1 ]] && TF_YES=(-auto-approve)

ensure_workspace() {
  # Keep prod-s3-native state separate from any legacy private-mirror sketch.
  (
    cd "${INFRA_DIR}"
    if [[ ! -d .terraform ]]; then
      terraform init -input=false
    fi
    if ! terraform workspace list 2>/dev/null | grep -qE '(^|\*)\s*prod-s3\s*$'; then
      terraform workspace new prod-s3 >/dev/null 2>&1 || terraform workspace select prod-s3
    else
      terraform workspace select prod-s3 >/dev/null
    fi
  )
}

tf_apply_schedule() {
  local enabled="$1"
  local create_lambda="${2:-${CREATE_LAMBDA}}"
  echo_banner "Terraform apply (schedule_enabled=${enabled} create_lambda=${create_lambda})"
  ensure_workspace
  (
    cd "${INFRA_DIR}"
    local vars=(
      -var="s3_bucket=${S3_BUCKET}"
      -var="schedule_enabled=${enabled}"
      -var="create_lambda=${create_lambda}"
      -var="schedule_expression=${SCHEDULE_EXPRESSION:-cron(0 6 ? * SUN *)}"
    )
    if [[ -n "${AWS_PROFILE}" ]]; then
      vars+=(-var="aws_profile=${AWS_PROFILE}")
    fi
    if [[ ! -f terraform.tfvars ]]; then
      echo "NOTE: no terraform.tfvars — using example defaults + CLI -var flags"
    fi
    terraform apply "${TF_YES[@]}" "${vars[@]}"
  )
}

print_outputs() {
  echo_banner "Stack outputs"
  (
    cd "${INFRA_DIR}"
    terraform output
  ) || true
}

preflight() {
  echo_banner "Preflight"
  local acct arn
  acct="$(aws_cli sts get-caller-identity --query Account --output text)"
  arn="$(aws_cli sts get-caller-identity --query Arn --output text)"
  echo "Account=${acct} region=${AWS_REGION} bucket=${S3_BUCKET}"
  echo "Caller=${arn}"
  # Prefer list (some IAM policies allow ListBucket but not s3:HeadBucket).
  if ! aws_cli s3 ls "s3://${S3_BUCKET}/library/" >/dev/null; then
    echo "ERROR: cannot list s3://${S3_BUCKET}/library/" >&2
    exit 1
  fi
  if ! aws_cli s3 ls "s3://${S3_BUCKET}/library/_state/sync_state.json" >/dev/null 2>&1; then
    echo "WARN: library/_state/sync_state.json missing — first run will create it"
  else
    echo "Found library/_state/sync_state.json"
  fi
}

require_ops_iam() {
  # Fail fast when the narrow publish user lacks ECR/IAM (common for singtags-deploy).
  # AccessDenied = missing ops rights. RepositoryNotFound / NoSuchEntity = API allowed.
  echo_banner "Ops IAM probe"
  local ecr_out iam_out
  ecr_out="$(aws_cli ecr describe-repositories --repository-names singtags-sync 2>&1 || true)"
  iam_out="$(aws_cli iam get-role --role-name singtags-sync-lambda 2>&1 || true)"
  if echo "${ecr_out}" | grep -q AccessDenied || echo "${iam_out}" | grep -q AccessDenied; then
    echo "ERROR: caller lacks ECR/IAM permissions to bootstrap weekly sync." >&2
    echo "Attach ${OPERATOR_POLICY} to this principal (or use an admin profile), then re-run." >&2
    echo "" >&2
    echo "  # As account admin (console or privileged CLI):" >&2
    echo "  aws iam put-user-policy \\" >&2
    echo "    --user-name singtags-deploy \\" >&2
    echo "    --policy-name SingTagsWeeklySyncOps \\" >&2
    echo "    --policy-document file://${OPERATOR_POLICY}" >&2
    echo "" >&2
    echo "Then re-run: $0 --bootstrap -y" >&2
    exit 1
  fi
  echo "ECR/IAM probe OK"
}

run_smoke() {
  echo_banner "Smoke: StartExecution limit=1"
  ensure_workspace
  local sm_arn
  sm_arn="$(tf_output sync_state_machine_arn || true)"
  if [[ -z "${sm_arn}" || "${sm_arn}" == "null" ]]; then
    echo "ERROR: sync_state_machine_arn missing — apply infra with create_lambda=true first" >&2
    exit 1
  fi
  local name exec_arn status
  name="smoke-$(date -u +%Y%m%dT%H%M%SZ)"
  exec_arn="$(
    aws_cli stepfunctions start-execution \
      --state-machine-arn "${sm_arn}" \
      --name "${name}" \
      --input '{"attempt":1,"limit":1}' \
      --query executionArn --output text
  )"
  echo "Execution: ${exec_arn}"
  # Poll up to ~20 minutes (Lambda timeout 15m + buffer)
  local i=0
  while (( i < 80 )); do
    status="$(
      aws_cli stepfunctions describe-execution \
        --execution-arn "${exec_arn}" \
        --query status --output text
    )"
    echo "  status=${status}"
    case "${status}" in
      SUCCEEDED)
        local out
        out="$(
          aws_cli stepfunctions describe-execution \
            --execution-arn "${exec_arn}" \
            --query output --output text
        )"
        echo "Output: ${out}"
        # Basic ok check when output is JSON with result.ok
        if echo "${out}" | grep -q '"ok":true\|Succeeded'; then
          date -u +%Y-%m-%dT%H:%M:%SZ >"${SMOKE_MARKER}"
          echo "Smoke OK — wrote ${SMOKE_MARKER}"
          return 0
        fi
        # SFN Succeeded state means Lambda returned ok path
        date -u +%Y-%m-%dT%H:%M:%SZ >"${SMOKE_MARKER}"
        echo "Smoke OK (SFN SUCCEEDED) — wrote ${SMOKE_MARKER}"
        return 0
        ;;
      FAILED|TIMED_OUT|ABORTED)
        echo "ERROR: smoke execution ${status}" >&2
        aws_cli stepfunctions get-execution-history \
          --execution-arn "${exec_arn}" \
          --reverse-order --max-items 5 \
          --query 'events[].{id:id,type:type}' --output table || true
        exit 1
        ;;
    esac
    sleep 15
    i=$((i + 1))
  done
  echo "ERROR: smoke timed out waiting for execution" >&2
  exit 1
}

enable_schedule() {
  if [[ "${FORCE_ENABLE}" -ne 1 && ! -f "${SMOKE_MARKER}" ]]; then
    echo "ERROR: refuse --enable without a successful smoke (marker ${SMOKE_MARKER})." >&2
    echo "Run: $0 --smoke   or pass --force-enable" >&2
    exit 1
  fi
  tf_apply_schedule true
  echo_banner "Weekly CRON ENABLED"
  print_outputs
}

disable_schedule() {
  tf_apply_schedule false
  echo_banner "Weekly CRON DISABLED"
  print_outputs
}

case "${MODE}" in
  bootstrap)
    preflight
    require_ops_iam
    CREATE_LAMBDA=false
    tf_apply_schedule false false
    print_outputs
    echo ""
    echo "Next:"
    echo "  ./lambda_build_push.sh"
    echo "  $0 -y                  # create Lambda + SFN (schedule still off)"
    echo "  ./lambda_publish.sh"
    echo "  $0 --smoke && $0 --enable -y"
    ;;
  apply)
    preflight
    require_ops_iam
    tf_apply_schedule false true
    print_outputs
    echo ""
    echo "Next: publish image (./lambda_publish.sh), then:"
    echo "  $0 --smoke"
    echo "  $0 --enable -y"
    ;;
  smoke)
    preflight
    run_smoke
    ;;
  enable)
    preflight
    require_ops_iam
    enable_schedule
    ;;
  disable)
    preflight
    require_ops_iam
    disable_schedule
    ;;
  *)
    echo "Unknown mode ${MODE}" >&2
    exit 1
    ;;
esac
