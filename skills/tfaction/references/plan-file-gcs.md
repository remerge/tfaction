---
sidebar_position: 3560
---

# Store Plan Files in Google Cloud Storage

:::info
This feature targets Google Cloud. For AWS, see [Store Plan Files in S3](plan-file-s3.md).
It applies only to the `terraform` job type (`tfmigrate` does not use a plan-file artifact).
:::

By default tfaction uploads the [plan file](plan-file.md) to GitHub Artifacts.
GitHub Artifacts can be downloaded by anyone who can read the repository's Actions, so if a secret ends up in a plan file (for example a sensitive attribute captured in the plan, which embeds a state snapshot), it is exposed to everyone with that access.

When `plan_file_gcs` is set, tfaction stores the plan file in a Google Cloud Storage bucket instead of GitHub Artifacts.
Only a small, non-sensitive metadata file is uploaded to GitHub Artifacts.
It works like [plan_file_s3](plan-file-s3.md); only the storage differs.

Restricting access to the bucket is the user's responsibility; tfaction does not enforce it.
See [Restricting access with IAM](#restricting-access-with-iam) below.

Google Cloud authentication is left to the user, as with the rest of tfaction.
tfaction uses [Application Default Credentials](https://cloud.google.com/docs/authentication/application-default-credentials), for example those that [google-github-actions/auth](https://github.com/google-github-actions/auth) sets up.

## Configuration

```yaml title="tfaction-root.yaml"
plan_file_gcs:
  bucket: my-plan-file-bucket
  # key_prefix is optional and defaults to tfaction_plan/
  key_prefix: tfaction_plan/
```

`plan_file_gcs` can also be set on `target_groups[]` and `tfaction.yaml`, following the same [configuration priority](config-priority.md) as `plan_file_s3`.
Setting `plan_file_gcs` enables the feature; there is no separate enable flag.
`plan_file_s3` and `plan_file_gcs` can't both be set for the same target.

## How it works

The plan file is stored in GCS with an object name that is unique per workflow run id and attempt number:

```
<key_prefix><workflow run id>/<attempt number>/<terraform root module path>/plan.out
```

A self-describing metadata file is uploaded to GitHub Artifacts as `terraform_plan_meta_<terraform root module path with / replaced by __>.json`:

```json
{
  "storage": "gcs",
  "bucket": "my-plan-file-bucket",
  "files": [
    {
      "key": "tfaction_plan/1234/1/gcp/dev/vpc/plan.out",
      "hash": "<SHA-256 of plan.out>"
    }
  ],
  "summary": "create"
}
```

`apply` reads this metadata file (from the plan run that is bound by tfaction's existing head SHA check), finds the plan file entry, downloads it from GCS, and verifies its SHA-256 against the entry's `hash`.
If the hash does not match, `apply` aborts.

## Restricting access with IAM

tfaction only chooses GCS as the storage; it does not enforce access control.
Preventing secrets from leaking through plan files is achieved by your IAM configuration:

- Use separate service accounts (or Workload Identity Federation principals) for `plan` and `apply`.
- Restrict the `apply` principal with an attribute condition so that only the branch that runs `apply` (typically the default branch) can use it.
- Grant `storage.objects.get` (for example `roles/storage.objectViewer`) only to the `apply` principal.
- Grant the `plan` principal, which can be used from any untrusted feature branch, `storage.objects.create` only (for example `roles/storage.objectCreator`). Do not grant it `storage.objects.get`.

This way the plan file can be read only in the trusted apply context, not from arbitrary pull request branches.

Configure a lifecycle rule on the bucket to delete old plan files, for example objects under `key_prefix` older than a few days.
GitHub Artifacts expire automatically, but GCS objects do not.

## Limitations

The same limitations as [plan_file_s3](plan-file-s3.md#limitations) apply: downstream steps can't download the plan file from GitHub Artifacts anymore, and granting read access to a job that runs at pull request time defeats the confidentiality goal.
