import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCompletedJobsQuery,
  QueryValidationError,
  DEFAULT_COMPLETED_LIMIT,
  MAX_COMPLETED_LIMIT,
} from '../dist/helpers/jobQueryBuilder.js';

describe('User-Service buildCompletedJobsQuery', () => {
  it('defaults to DEFAULT_COMPLETED_LIMIT when limit is omitted or empty', () => {
    for (const raw of [undefined, '']) {
      const { querySpec, limit } = buildCompletedJobsQuery(raw);
      assert.equal(limit, DEFAULT_COMPLETED_LIMIT);
      assert.match(querySpec.query, /SELECT TOP @limit \* FROM c/);
      assert.deepEqual(querySpec.parameters, [
        { name: '@limit', value: DEFAULT_COMPLETED_LIMIT },
      ]);
    }
  });

  it('parameterizes valid numeric and string limits', () => {
    for (const raw of ['10', 10]) {
      const { querySpec, limit } = buildCompletedJobsQuery(raw);
      assert.equal(limit, 10);
      assert.match(querySpec.query, /SELECT TOP @limit \* FROM c/);
      assert.deepEqual(querySpec.parameters, [{ name: '@limit', value: 10 }]);
    }
  });

  it('clamps large valid limit to MAX_COMPLETED_LIMIT', () => {
    const { querySpec, limit } = buildCompletedJobsQuery('500');
    assert.equal(limit, MAX_COMPLETED_LIMIT);
    assert.deepEqual(querySpec.parameters, [
      { name: '@limit', value: MAX_COMPLETED_LIMIT },
    ]);
  });

  it('rejects SQL injection payloads and invalid limits with QueryValidationError', () => {
    for (const badLimit of [
      '5 * FROM c; --',
      '5 OR 1=1',
      '0',
      '-1',
      'abc',
      '5.5',
      ['5', '10'],
    ]) {
      assert.throws(
        () => buildCompletedJobsQuery(badLimit),
        QueryValidationError
      );
    }
  });
});
