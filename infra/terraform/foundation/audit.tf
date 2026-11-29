# CloudTrail: the account's record of who called which AWS API, kept a year. Event history keeps
# only 90 days and can't be checked for tampering; this trail covers every Region, signs a digest
# of each log file (log file validation), and is the only record of bastion port-forwarding
# sessions. Management events only, which the first trail gets free; S3 storage is cents a month.
# Account-wide: it records every project in the account, not just this one.

locals {
  trail_name        = local.name
  cloudtrail_bucket = "${local.name}-cloudtrail-${local.account_id}"
  trail_arn         = "arn:aws:cloudtrail:${local.region}:${local.account_id}:trail/${local.trail_name}"
}

# CloudTrail may write only for this trail; the module adds the TLS rule.
module "cloudtrail_bucket" {
  source = "git::https://github.com/toddcreasy/project-template.git//modules/private-bucket?ref=modules-v1.0.0"

  name             = local.cloudtrail_bucket
  policy_documents = [data.aws_iam_policy_document.cloudtrail_bucket.json]
}

moved {
  from = aws_s3_bucket.cloudtrail
  to   = module.cloudtrail_bucket.aws_s3_bucket.this
}

moved {
  from = aws_s3_bucket_public_access_block.cloudtrail
  to   = module.cloudtrail_bucket.aws_s3_bucket_public_access_block.this
}

moved {
  from = aws_s3_bucket_ownership_controls.cloudtrail
  to   = module.cloudtrail_bucket.aws_s3_bucket_ownership_controls.this
}

moved {
  from = aws_s3_bucket_server_side_encryption_configuration.cloudtrail
  to   = module.cloudtrail_bucket.aws_s3_bucket_server_side_encryption_configuration.this
}

moved {
  from = aws_s3_bucket_policy.cloudtrail
  to   = module.cloudtrail_bucket.aws_s3_bucket_policy.this
}

resource "aws_s3_bucket_lifecycle_configuration" "cloudtrail" {
  bucket = module.cloudtrail_bucket.id
  rule {
    id     = "expire-after-a-year"
    status = "Enabled"
    filter {}
    expiration {
      days = 365
    }
  }
}

data "aws_iam_policy_document" "cloudtrail_bucket" {
  statement {
    sid       = "CloudTrailAclCheck"
    actions   = ["s3:GetBucketAcl"]
    resources = ["arn:aws:s3:::${local.cloudtrail_bucket}"]
    principals {
      type        = "Service"
      identifiers = ["cloudtrail.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "aws:SourceArn"
      values   = [local.trail_arn]
    }
  }
  statement {
    sid       = "CloudTrailWrite"
    actions   = ["s3:PutObject"]
    resources = ["arn:aws:s3:::${local.cloudtrail_bucket}/AWSLogs/${local.account_id}/*"]
    principals {
      type        = "Service"
      identifiers = ["cloudtrail.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "aws:SourceArn"
      values   = [local.trail_arn]
    }
    condition {
      test     = "StringEquals"
      variable = "s3:x-amz-acl"
      values   = ["bucket-owner-full-control"]
    }
  }
}

# trivy:ignore:AWS-0015 Logs are encrypted with SSE-S3; a customer managed key costs $1/month and adds little for one account.
resource "aws_cloudtrail" "main" {
  name                          = local.trail_name
  s3_bucket_name                = module.cloudtrail_bucket.id
  is_multi_region_trail         = true
  include_global_service_events = true
  enable_log_file_validation    = true

  depends_on = [module.cloudtrail_bucket]
}
