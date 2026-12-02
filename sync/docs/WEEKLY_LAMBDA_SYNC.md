# Weekly Lambda (S3-native)

**Architecture:** EventBridge → Step Functions → container Lambda writing **directly to `singtags-prod`**. Ephemeral `/tmp` scratch only — see [`WEEKLY_PROD_SYNC.md`](WEEKLY_PROD_SYNC.md).

## Stack

| Piece | Role |
| --- | --- |
| ECR `${project}-sync` | OCR + `small.en` ASR + ffmpeg image |
| Lambda `${project}-sync` | Frontier sync + upload library/ + patch tags/ + indexes/ |
| Step Functions `${project}-weekly-sync` | Origin-down Wait retries ([`weekly_sync.asl.json`](../infra/statemachine/weekly_sync.asl.json)) |
| EventBridge `${project}-weekly-sync` | `cron(0 6 ? * SUN *)` — **disabled until smoke** |

## Env (Lambda)

```
S3_BUCKET=singtags-prod
S3_LIBRARY_PREFIX=library
S3_STATE_KEY=library/_state/sync_state.json
MIRROR_ROOT=/tmp/mirror
SCRATCH_ONLY=1
FRONTIER_MISS_LIMIT=40
ASR_ENABLED=1
ASR_MODEL=small.en
```

Entrypoint: [`mirror/lambda_sync.py`](../mirror/lambda_sync.py). Infra: [`../infra/`](../infra/).

## Configure

Caller needs IAM for ECR, Lambda, Step Functions, EventBridge, IAM roles, and read/write on `singtags-prod` (`library/`, `indexes/`, `tags/`). The narrow `singtags-deploy` publish user is **not** sufficient until the operator policy is attached:

```bash
# Once, as account admin:
aws iam put-user-policy \
  --user-name singtags-deploy \
  --policy-name SingTagsWeeklySyncOps \
  --policy-document file://infra/iam/weekly_sync_operator_policy.json
```

See [`../infra/iam/README.md`](../infra/iam/README.md). Then:

```bash
./infra/scripts/configure_weekly_cron.sh --bootstrap -y   # ECR + IAM, no Lambda yet
./infra/scripts/lambda_build_push.sh
./infra/scripts/configure_weekly_cron.sh -y               # Lambda + SFN, schedule OFF
./infra/scripts/lambda_publish.sh
./infra/scripts/configure_weekly_cron.sh --smoke
./infra/scripts/configure_weekly_cron.sh --enable -y      # Sunday 06:00 UTC
```

`configure_weekly_cron.sh` probes ECR/IAM before apply and prints the attach command if AccessDenied.

## Interim

[`../../deploy/weekly_prod.sh`](../../deploy/weekly_prod.sh) on a workstation until the first successful full weekly Lambda run.
