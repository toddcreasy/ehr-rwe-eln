# The registry the app image is pushed to. Tags are immutable, so a tag always names the same
# image; old images expire so storage stays small.

module "ecr_app" {
  source = "git::https://github.com/toddcreasy/project-template.git//modules/ecr-repo?ref=modules-v1.0.0"

  name = local.name
}

moved {
  from = aws_ecr_repository.app
  to   = module.ecr_app.aws_ecr_repository.this
}

moved {
  from = aws_ecr_lifecycle_policy.app
  to   = module.ecr_app.aws_ecr_lifecycle_policy.this
}
