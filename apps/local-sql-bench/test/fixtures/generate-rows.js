'use strict';

function generateOrdersCsv(rowCount) {
  const regions = ['NA-East', 'NA-West', 'EU-Central', 'APAC'];
  const statuses = ['paid', 'pending', 'refunded'];
  const lines = ['order_id,customer_id,region,amount,status'];
  for (let i = 1; i <= rowCount; i++) {
    lines.push(
      i + ',' + ((i % 500) + 1) + ',' + regions[i % regions.length] + ',' +
      ((i * 17.25) % 900).toFixed(2) + ',' + statuses[i % statuses.length]
    );
  }
  return lines.join('\n');
}

module.exports = { generateOrdersCsv };
