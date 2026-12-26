'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildSchemaPrompt,
  generateSqlWithAi,
  SQL_TEMPLATES,
  getAutocompleteSuggestions,
  isMutatingSql
} = require('../nl-sql-adapter.js');

const SECRET_SCHEMA = {
  tables: [
    {
      name: 'patients',
      columns: [
        { name: 'patient_id', type: 'INTEGER' },
        { name: 'region', type: 'TEXT' },
        { name: 'visit_cost', type: 'REAL' }
      ],
      rows: [
        [999, 'TOP_SECRET_VALUE_DO_NOT_LEAK', 12345.67]
      ],
      sample: ['ANOTHER_SECRET_SSN_123-45-6789']
    }
  ]
};

test('buildSchemaPrompt strictly emits DDL only and never leaks row values or samples', () => {
  const prompt = buildSchemaPrompt(SECRET_SCHEMA, 'count patients by region');
  assert.ok(prompt.includes('CREATE TABLE "patients"'));
  assert.ok(prompt.includes('"patient_id" INTEGER'));
  assert.ok(prompt.includes('"region" TEXT'));
  assert.equal(prompt.includes('TOP_SECRET_VALUE_DO_NOT_LEAK'), false);
  assert.equal(prompt.includes('ANOTHER_SECRET_SSN_123-45-6789'), false);
  assert.equal(prompt.includes('12345.67'), false);
});

test('generateSqlWithAi works with mocked LanguageModel and flags mutating SQL', async () => {
  let capturedPrompt = '';
  const mockLM = {
    async create() {
      return {
        async prompt(p) {
          capturedPrompt = p;
          return '```sql\nDROP TABLE "patients";\n```';
        },
        destroy() {}
      };
    }
  };
  const res = await generateSqlWithAi('delete everything', SECRET_SCHEMA, { languageModel: mockLM });
  assert.equal(capturedPrompt.includes('TOP_SECRET_VALUE_DO_NOT_LEAK'), false);
  assert.equal(res.sql, 'DROP TABLE "patients";');
  assert.equal(res.readOnly, false);
  assert.ok(res.warning);
  assert.equal(isMutatingSql('SELECT * FROM patients'), false);
  assert.equal(isMutatingSql('DROP TABLE patients'), true);
});

test('SQL templates and autocomplete return valid quoted identifiers', () => {
  const tbl = SECRET_SCHEMA.tables[0];
  for (const tpl of SQL_TEMPLATES) {
    const sql = tpl.build(tbl);
    assert.ok(sql.includes('"patients"'));
  }
  const ac = getAutocompleteSuggestions('SELECT patients.re', 18, SECRET_SCHEMA);
  assert.equal(ac.items[0].label, 'region');
  assert.equal(ac.items[0].insertText, '"region"');
});
