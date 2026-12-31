// USD millions and millions of shares. See the linked 10-K tables in msft-fy2025.md.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const prior = { sales: 87464, cost: 29611, expenses: 20040, operating: 37813 };
const cloud = { sales: 106265, cost: 40171, expenses: 21505, operating: 44589 };
const company = {
  sales: 281724, operating: 128528, other: -4901, pretax: 123627,
  tax: 21795, net: 101832, shares: 7465, eps: 13.64,
};

const margin = segment => 1 - segment.cost / segment.sales;
const change = margin(cloud) - margin(prior);
const sales = cloud.sales * (cloud.sales / prior.sales);
const expenses = cloud.expenses * (cloud.expenses / prior.expenses);
const volumeEffect = (sales - cloud.sales) * margin(cloud);
const expenseIncrease = expenses - cloud.expenses;
const taxRate = company.tax / company.pretax;
const netIncome = operating => (operating + company.other) * (1 - taxRate);

for (const segment of [prior, cloud]) {
  assert.equal(segment.sales - segment.cost - segment.expenses, segment.operating);
}
assert.equal(company.operating + company.other, company.pretax);
assert.equal(company.pretax - company.tax, company.net);
assert.equal((netIncome(company.operating) / company.shares).toFixed(2), company.eps.toFixed(2));

function scenario(label, repeat) {
  const grossMargin = margin(cloud) + repeat * change;
  const marginEffect = sales * repeat * change;
  const operating = company.operating + volumeEffect + marginEffect - expenseIncrease;
  const direct = company.operating - cloud.operating + sales * grossMargin - expenses;
  assert.ok(Math.abs(operating - direct) < 1e-8, 'Operating income bridge must reconcile');
  const net = netIncome(operating);
  return { label, grossMargin, marginEffect, operating, net, eps: net / company.shares };
}

const flat = scenario('Flat', 0);
const central = scenario('Half decline', 0.5);
const stress = scenario('Full decline', 1);
assert.ok(stress.eps < central.eps && central.eps < flat.eps);
assert.equal((flat.eps - central.eps).toFixed(2), '0.28');

const percent = value => (100 * value).toFixed(2) + '%';
const millions = value => Math.round(value).toLocaleString('en-US');
const price = value => '$' + value.toFixed(2);
const multiples = [20, 25, 30];
const downside = (stress.eps * 20) / (central.eps * 25) - 1;
const rows = [flat, central, stress].map(({ label, grossMargin, operating, eps }) =>
  '| ' + [label, percent(grossMargin), millions(operating), price(eps),
    ...multiples.map(pe => price(pe * eps))].join(' | ') + ' |'
);

console.log('Intelligent Cloud share of FY2025 sales', percent(cloud.sales / company.sales));
console.log('FY2024 and FY2025 gross margins', percent(margin(prior)), percent(margin(cloud)));
console.log('Sales and expense growth', percent(sales / cloud.sales - 1), percent(expenses / cloud.expenses - 1));
console.log('Projected segment sales and expenses', millions(sales), millions(expenses));
console.log('Operating bridge', [company.operating, volumeEffect, central.marginEffect, -expenseIncrease].map(millions));
console.log('Tax rate and net income', percent(taxRate), millions(central.net));
console.log(rows.join('\n'));
console.log('Combined downside vs half decline at 25×', percent(downside));

const memo = readFileSync(new URL('./msft-fy2025.md', import.meta.url), 'utf8');
for (const row of rows) assert.ok(memo.includes(row), 'Memo must contain ' + row);
assert.ok(memo.includes(percent(-downside) + ' below'), 'Check downside in memo');
