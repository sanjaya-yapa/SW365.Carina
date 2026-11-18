function incomeExpenseMoney(amount) {
  if (amount === null) return '';
  const [whole, fraction] = String(amount).split('.');
  return `$${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${fraction}`;
}

function renderIncomeExpenseReport(report) {
  const rows = document.getElementById('reportRows');
  rows.replaceChildren();
  document.getElementById('reportTitle').textContent = new Date(
    report.year,
    report.month - 1,
    1
  ).toLocaleDateString('en-AU', { month: 'long', year: 'numeric' });
  for (const transaction of report.transactions) {
    const row = document.createElement('tr');
    const [year, month, day] = transaction.date.split('-');
    const values = [
      `${day}/${month}/${year}`,
      transaction.description,
      incomeExpenseMoney(transaction.income),
      incomeExpenseMoney(transaction.expense),
      transaction.owner_name,
    ];
    values.forEach((value, index) => {
      const cell = document.createElement('td');
      cell.textContent = value;
      if (index === 0) cell.className = 'text-nowrap';
      if (index === 1) cell.className = 'report-description';
      if (index === 2 || index === 3) cell.className = 'text-end text-nowrap';
      row.appendChild(cell);
    });
    rows.appendChild(row);
  }
  document.getElementById('incomeTotal').textContent = incomeExpenseMoney(report.income_total);
  document.getElementById('expenseTotal').textContent = incomeExpenseMoney(report.expense_total);
  document.getElementById('incomeExpenseReport').hidden = false;
}

let incomeExpenseRequest = 0;
async function loadIncomeExpenseReport(event) {
  if (event) event.preventDefault();
  if (!document.getElementById('reportFilters').reportValidity()) return;
  const request = ++incomeExpenseRequest;
  const [year, month] = document.getElementById('reportMonth').value.split('-');
  const status = document.getElementById('reportStatus');
  const button = document.getElementById('generateReport');
  document.getElementById('incomeExpenseReport').hidden = true;
  status.className = 'text-muted';
  status.textContent = 'Loading income and expenses...';
  button.disabled = true;
  try {
    const response = await fetch(
      `/api/reports/income-expenses?year=${year}&month=${Number(month)}`
    );
    const payload = await response.json();
    if (!response.ok || !payload.success) throw new Error('Report request failed');
    if (request !== incomeExpenseRequest) return;
    renderIncomeExpenseReport(payload.data);
    status.textContent = payload.data.transactions.length
      ? ''
      : 'No income or expenses match the selected month.';
  } catch (error) {
    if (request !== incomeExpenseRequest) return;
    status.className = 'text-danger';
    status.textContent = 'Unable to load the income and expense report. Please try again.';
  } finally {
    if (request === incomeExpenseRequest) button.disabled = false;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const today = new Date();
  document.getElementById('reportMonth').value =
    `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  document.getElementById('reportFilters').addEventListener('submit', loadIncomeExpenseReport);
  document.getElementById('reportMonth').addEventListener('change', loadIncomeExpenseReport);
  loadIncomeExpenseReport();
});
