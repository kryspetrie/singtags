# `infra/scripts/` — AWS helpers (S3-native weekly sync)

**Target:** weekly Lambda uses **`singtags-prod` only** — see [`docs/WEEKLY_PROD_SYNC.md`](../../docs/WEEKLY_PROD_SYNC.md). No second bucket, no EFS.

## Production-safe enable order

```bash
cd sync

# 0) Attach ops IAM once (admin). Policy: infra/iam/weekly_sync_operator_policy.json
#    aws iam put-user-policy --user-name singtags-deploy \
#      --policy-name SingTagsWeeklySyncOps \
#      --policy-document file://infra/iam/weekly_sync_operator_policy.json
# 1) ECR + IAM only (Terraform workspace prod-s3)
./infra/scripts/configure_weekly_cron.sh --bootstrap -y

# 2) Build/push container
./infra/scripts/lambda_build_push.sh

# 3) Create Lambda + Step Functions (EventBridge still DISABLED)
./infra/scripts/configure_weekly_cron.sh -y
./infra/scripts/lambda_publish.sh

# 4) Smoke one tag through Step Functions
./infra/scripts/configure_weekly_cron.sh --smoke

# 5) Enable Sunday 06:00 UTC CRON
./infra/scripts/configure_weekly_cron.sh --enable -y

# Emergency off
./infra/scripts/configure_weekly_cron.sh --disable -y
```

| Script | Purpose |
| --- | --- |
| `configure_weekly_cron.sh` | Apply/retarget stack, smoke SFN (`limit=1`), enable/disable schedule |
| `deploy.sh` / `infra_apply.sh` | Terraform apply helpers |
| `lambda_build_push.sh` / `lambda_publish.sh` | ECR image + Lambda code |
| `sync_site.sh` | **Legacy** — do not use for prod |

Copy [`../terraform.tfvars.example`](../terraform.tfvars.example) → `terraform.tfvars`. Use Terraform workspace **`prod-s3`** (created by the configure script) so old private-mirror state is never reused.

Interim workstation bridge remains [`../../../deploy/weekly_prod.sh`](../../../deploy/weekly_prod.sh) until a full weekly Lambda run succeeds in prod.
