# Weekly sync operator IAM

The narrow `singtags-deploy` publish user (S3/CloudFront) cannot create ECR, IAM roles, Lambda, Step Functions, or EventBridge. Attach this inline policy **once** as account admin, then re-run configure.

```bash
aws iam put-user-policy \
  --user-name singtags-deploy \
  --policy-name SingTagsWeeklySyncOps \
  --policy-document file://weekly_sync_operator_policy.json
```

Or attach the same JSON in IAM Console → Users → `singtags-deploy` → Add permissions → Create inline policy → JSON.

Then from `sync/`:

```bash
./infra/scripts/configure_weekly_cron.sh --bootstrap -y
./infra/scripts/lambda_build_push.sh
./infra/scripts/configure_weekly_cron.sh -y
./infra/scripts/lambda_publish.sh
./infra/scripts/configure_weekly_cron.sh --smoke
./infra/scripts/configure_weekly_cron.sh --enable -y
```
