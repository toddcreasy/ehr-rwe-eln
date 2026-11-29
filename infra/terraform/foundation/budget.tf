# Counts only resources tagged project=ehr-rwe-eln (an active cost allocation tag), from the shared
# module in project-template. Alerts at 50% and 80% of actual spend and 100% of forecast.

module "budget" {
  source = "git::https://github.com/toddcreasy/project-template.git//modules/budget?ref=modules-v1.0.0"

  project           = local.name
  limit_usd         = var.budget_limit_usd
  email_addresses   = [var.budget_email]
  actual_thresholds = [50, 80]
}

moved {
  from = aws_budgets_budget.monthly
  to   = module.budget.aws_budgets_budget.monthly
}
