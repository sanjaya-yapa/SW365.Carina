const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function setup() {
  const elements = new Map();
  const ready = [];
  function element() {
    return {
      children: [],
      listeners: {},
      value: '',
      hidden: true,
      reportValidity: () => true,
      addEventListener(name, listener) {
        this.listeners[name] = listener;
      },
      appendChild(child) {
        this.children.push(child);
      },
      replaceChildren() {
        this.children = [];
      },
    };
  }
  const get = (id) => {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  };
  const report = {
    year: 2026,
    month: 10,
    income_total: '1000.30',
    expense_total: '0.30',
    transactions: [
      {
        date: '2026-10-01',
        description: '<script>alert(1)</script>',
        income: '1000.30',
        expense: null,
        owner_name: '<Alex>',
      },
      {
        date: '2026-10-31',
        description: 'Food',
        income: null,
        expense: '0.30',
        owner_name: 'Unassigned',
      },
    ],
  };
  const context = vm.createContext({
    document: {
      createElement: element,
      getElementById: get,
      addEventListener(name, listener) {
        if (name === 'DOMContentLoaded') ready.push(listener);
      },
    },
    report,
  });
  vm.runInContext(
    fs.readFileSync(path.join(__dirname, '../public/js/income-expenses.js'), 'utf8'),
    context
  );
  get('reportMonth').value = '2026-10';
  return { get, context, ready, run: (code) => vm.runInContext(code, context) };
}

test('combined table renders five columns as safe text, blank opposite amounts, and totals', () => {
  const { get, run } = setup();
  run('renderIncomeExpenseReport(report)');
  const rows = get('reportRows').children;
  assert.deepEqual(
    rows[0].children.map((cell) => cell.textContent),
    ['01/10/2026', '<script>alert(1)</script>', '$1,000.30', '', '<Alex>']
  );
  assert.deepEqual(
    rows[1].children.map((cell) => cell.textContent),
    ['31/10/2026', 'Food', '', '$0.30', 'Unassigned']
  );
  assert.equal(get('incomeTotal').textContent, '$1,000.30');
  assert.equal(get('expenseTotal').textContent, '$0.30');
  assert.equal(get('incomeExpenseReport').hidden, false);
  assert.equal(get('reportTitle').textContent, 'October 2026');
});

test('month changes refresh results, clear old rows on empty months, and expose failures', async () => {
  const { get, context, run, ready } = setup();
  context.fetch = async (url) => {
    assert.equal(url, '/api/reports/income-expenses?year=2026&month=10');
    return { ok: true, json: async () => ({ success: true, data: context.report }) };
  };
  await run('loadIncomeExpenseReport()');
  assert.equal(get('reportRows').children.length, 2);
  get('reportMonth').value = '2026-11';
  context.fetch = async (url) => {
    assert.equal(url, '/api/reports/income-expenses?year=2026&month=11');
    return {
      ok: true,
      json: async () => ({
        success: true,
        data: {
          year: 2026,
          month: 11,
          transactions: [],
          income_total: '0.00',
          expense_total: '0.00',
        },
      }),
    };
  };
  await run('loadIncomeExpenseReport()');
  assert.equal(get('reportRows').children.length, 0);
  assert.equal(get('incomeTotal').textContent, '$0.00');
  assert.equal(get('expenseTotal').textContent, '$0.00');
  assert.match(get('reportStatus').textContent, /No income or expenses/);
  context.fetch = async () => ({ ok: false, json: async () => ({ success: false }) });
  await run('loadIncomeExpenseReport()');
  assert.equal(get('incomeExpenseReport').hidden, true);
  assert.match(get('reportStatus').textContent, /Unable to load/);
  assert.equal(get('generateReport').disabled, false);
  ready[0]();
  assert.equal(get('reportMonth').listeners.change, context.loadIncomeExpenseReport);
  assert.equal(get('reportFilters').listeners.submit, context.loadIncomeExpenseReport);
});

test('a late response cannot overwrite the report for the latest selected month', async () => {
  const { get, context, run } = setup();
  let resolveFirst;
  context.fetch = () => new Promise((resolve) => (resolveFirst = resolve));
  const first = run('loadIncomeExpenseReport()');
  get('reportMonth').value = '2026-11';
  context.fetch = async () => ({
    ok: true,
    json: async () => ({
      success: true,
      data: { ...context.report, month: 11 },
    }),
  });
  await run('loadIncomeExpenseReport()');
  resolveFirst({ ok: true, json: async () => ({ success: true, data: context.report }) });
  await first;
  assert.equal(get('reportTitle').textContent, 'November 2026');
  assert.equal(get('generateReport').disabled, false);
});
