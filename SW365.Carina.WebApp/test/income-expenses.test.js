const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../src/config/db');
const reports = require('../src/services/reports.service');
const app = require('../src/app');

const originalExecute = db.execute;
after(async () => {
  db.execute = originalExecute;
  await db.end();
});

test('combined report includes only selected income categories, keeps all expenses, and totals exactly', async () => {
  db.execute = async (sql, params) => {
    assert.deepEqual(params, ['2026-10-01', '2026-11-01']);
    assert.match(sql, /c.category_type IN \('INCOME', 'EXPENSE'\)/);
    assert.match(sql, /c.category_name/);
    assert.match(sql, /LEFT JOIN transaction_owners o ON o.owner_id = t.owner_id/);
    assert.match(sql, /t.txn_date >= \? AND t.txn_date < \?/);
    assert.match(sql, /ORDER BY t.txn_date, t.transaction_id/);
    assert.doesNotMatch(sql, /is_active|bank_imports/);
    return [
      [
        {
          transaction_id: 1,
          txn_date: '2026-10-01',
          note: 'Salary',
          amount: '1000.10',
          category_type: 'INCOME',
          category_name: 'Salary',
          owner_full_name: '<Alex>',
        },
        {
          transaction_id: 2,
          txn_date: '2026-10-01',
          note: null,
          amount: '0.10',
          category_type: 'EXPENSE',
          category_name: 'Food',
          owner_full_name: null,
        },
        {
          transaction_id: 3,
          txn_date: '2026-10-31',
          note: 'Food',
          amount: '0.20',
          category_type: 'EXPENSE',
          category_name: 'Travel',
          owner_full_name: '<Alex>',
        },
        {
          transaction_id: 4,
          txn_date: '2026-10-31',
          note: '',
          amount: '0.20',
          category_type: 'INCOME',
          category_name: 'Dividend/Distribution income',
          owner_full_name: null,
        },
        {
          transaction_id: 5,
          txn_date: '2026-10-31',
          note: 'Book payment',
          amount: '0.40',
          category_type: 'INCOME',
          category_name: 'Royalty',
          owner_full_name: null,
        },
        {
          transaction_id: 6,
          txn_date: '2026-10-31',
          note: 'Salary',
          amount: '9000.00',
          category_type: 'INCOME',
          category_name: 'Transfer',
          owner_full_name: null,
        },
        {
          transaction_id: 7,
          txn_date: '2026-10-31',
          note: 'Interest',
          amount: '100.00',
          category_type: 'INCOME',
          category_name: 'Interest',
          owner_full_name: null,
        },
      ],
    ];
  };
  const report = await reports.getIncomeExpenses(2026, 10);
  assert.equal(report.income_total, '1000.70');
  assert.equal(report.expense_total, '0.30');
  assert.deepEqual(
    report.transactions.map((transaction) => transaction.transaction_id),
    [1, 2, 3, 4, 5]
  );
  assert.deepEqual(report.transactions[0], {
    transaction_id: 1,
    date: '2026-10-01',
    description: 'Salary',
    income: '1000.10',
    expense: null,
    owner_name: '<Alex>',
  });
  assert.deepEqual(report.transactions[1], {
    transaction_id: 2,
    date: '2026-10-01',
    description: 'Expense #2',
    income: null,
    expense: '0.10',
    owner_name: 'Unassigned',
  });
  assert.equal(report.transactions[3].description, 'Income #4');
  assert.equal(report.transactions[4].income, '0.40');
});

test('a month with only excluded income has no report rows or totals', async () => {
  db.execute = async () => [
    [
      {
        transaction_id: 1,
        txn_date: '2026-10-01',
        amount: '100.00',
        category_type: 'INCOME',
        category_name: 'Transfer',
      },
    ],
  ];
  assert.deepEqual(await reports.getIncomeExpenses(2026, 10), {
    year: 2026,
    month: 10,
    transactions: [],
    income_total: '0.00',
    expense_total: '0.00',
  });
});

test('combined endpoint validates months, handles year rollover and errors, and serves the report', async () => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const endpoint = `${base}/api/reports/income-expenses`;
  try {
    db.execute = async () => assert.fail('Invalid filters must not query the database');
    for (const query of [
      '',
      '?year=1999&month=1',
      '?year=2101&month=1',
      '?year=2026&month=0',
      '?year=2026&month=13',
      '?year=2026&month=1.5',
    ]) {
      assert.equal((await fetch(endpoint + query)).status, 400);
    }
    db.execute = async (sql, params) => {
      assert.deepEqual(params, ['2100-12-01', '2101-01-01']);
      return [[]];
    };
    const response = await fetch(`${endpoint}?year=2100&month=12`);
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.success, true);
    assert.deepEqual(payload.data, {
      year: 2100,
      month: 12,
      transactions: [],
      income_total: '0.00',
      expense_total: '0.00',
    });
    db.execute = async () => {
      throw new Error('private database details');
    };
    const failure = await fetch(`${endpoint}?year=2026&month=10`);
    assert.equal(failure.status, 500);
    assert.doesNotMatch(await failure.text(), /private database details/);
    const page = await fetch(`${base}/pages/income-expenses.html`);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /\/js\/income-expenses.js/);
    const script = await fetch(`${base}/js/income-expenses.js`);
    assert.equal(script.status, 200);
    assert.match(
      await (await fetch(`${base}/pages/reports.html`)).text(),
      /\/pages\/income-expenses.html/
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
