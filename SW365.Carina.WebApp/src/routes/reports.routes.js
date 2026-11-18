const express = require('express');
const reportsController = require('../controllers/reports.controller');
const { validateRequest, validatePositiveIntRange } = require('../middleware/validate-request');

const router = express.Router();

// Validators for query parameters
const monthlyReportValidators = [
  validatePositiveIntRange('year', 2000, 2100, { source: 'query' }),
  validatePositiveIntRange('month', 1, 12, { source: 'query' }),
];

const annualTrendValidators = [validatePositiveIntRange('year', 2000, 2100, { source: 'query' })];

function validateRegularFilter(req) {
  const value = req.query.isRegular;
  if (value !== undefined && value !== 'true' && value !== 'false') {
    return { field: 'isRegular', message: 'isRegular must be true or false' };
  }
  return null;
}

function validateAccountFilter(req) {
  const value = req.query.accountId;
  if (value === undefined) return null;
  if (
    typeof value !== 'string' ||
    !/^[1-9]\d*$/.test(value) ||
    !Number.isSafeInteger(Number(value))
  ) {
    return { field: 'accountId', message: 'accountId must be a positive integer' };
  }
  return null;
}

router.get(
  '/income-expenses',
  validateRequest(monthlyReportValidators),
  reportsController.getIncomeExpenses
);

router.get(
  '/monthly-analysis',
  validateRequest([...annualTrendValidators, validateRegularFilter]),
  reportsController.getMonthlyAnalysis
);

router.get(
  '/owner-expenses',
  validateRequest([...monthlyReportValidators, validateRegularFilter, validateAccountFilter]),
  reportsController.getOwnerExpenses
);

router.get(
  '/monthly-expenses',
  validateRequest([...monthlyReportValidators, validateRegularFilter]),
  reportsController.getMonthlyExpenses
);

// GET /api/reports/monthly-summary?year=2025&month=6
router.get('/', validateRequest(monthlyReportValidators), reportsController.getMonthSummary);

// GET /api/reports/monthly-category-variance?year=2025&month=6
router.get(
  '/category-variance',
  validateRequest(monthlyReportValidators),
  reportsController.getMonthCategoryVariance
);

// GET /api/reports/annual-trend?year=2025
router.get(
  '/annual-trend',
  validateRequest(annualTrendValidators),
  reportsController.getAnnualExpenseTrend
);

module.exports = router;
