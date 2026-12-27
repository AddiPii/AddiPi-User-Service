import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCompletedJobsQuery,
  buildPaginatedUsersQuery,
  buildCurrentUserJobsQuery,
  buildAdminUserJobsQuery,
  QueryValidationError,
  DEFAULT_COMPLETED_LIMIT,
  MAX_COMPLETED_LIMIT,
  DEFAULT_PAGE_LIMIT,
  MAX_PAGE_LIMIT,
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

describe('User-Service pagination query builders', () => {
  it('buildPaginatedUsersQuery builds OFFSET/LIMIT and count queries with sorting and clamping', () => {
    const def = buildPaginatedUsersQuery({});
    assert.equal(def.limit, DEFAULT_PAGE_LIMIT);
    assert.equal(def.offset, 0);
    assert.equal(
      def.querySpec.query,
      'SELECT * FROM c ORDER BY c.createdAt DESC OFFSET @offset LIMIT @limit'
    );
    assert.deepEqual(def.querySpec.parameters, [
      { name: '@offset', value: 0 },
      { name: '@limit', value: DEFAULT_PAGE_LIMIT },
    ]);
    assert.deepEqual(def.countQuerySpec, {
      query: 'SELECT VALUE COUNT(1) FROM c',
      parameters: [],
    });

    const asc = buildPaginatedUsersQuery({ sort: 'asc', limit: '999', offset: '40' });
    assert.equal(asc.limit, MAX_PAGE_LIMIT);
    assert.equal(asc.offset, 40);
    assert.match(asc.querySpec.query, /ORDER BY c\.createdAt ASC OFFSET @offset LIMIT @limit/);

    for (const badOffset of ['-1', '10 OR 1=1', '1.5', ['0']]) {
      assert.throws(() => buildPaginatedUsersQuery({ offset: badOffset }), QueryValidationError);
    }
    for (const badLimit of ['0', '-5', 'abc', ['10']]) {
      assert.throws(() => buildPaginatedUsersQuery({ limit: badLimit }), QueryValidationError);
    }
  });

  it('buildCurrentUserJobsQuery parameterizes status, sort, offset, limit and matching countQuerySpec', () => {
    const res = buildCurrentUserJobsQuery('user-1', {
      status: ' printing ',
      sort: '-scheduledAt',
      limit: '10',
      offset: '20',
    });

    assert.equal(res.limit, 10);
    assert.equal(res.offset, 20);
    assert.equal(
      res.querySpec.query,
      'SELECT * FROM c WHERE c.userId = @userId AND c.status = @status ORDER BY c.scheduledAt DESC OFFSET @offset LIMIT @limit'
    );
    assert.deepEqual(res.querySpec.parameters, [
      { name: '@userId', value: 'user-1' },
      { name: '@status', value: 'printing' },
      { name: '@offset', value: 20 },
      { name: '@limit', value: 10 },
    ]);
    assert.deepEqual(res.countQuerySpec, {
      query: 'SELECT VALUE COUNT(1) FROM c WHERE c.userId = @userId AND c.status = @status',
      parameters: [
        { name: '@userId', value: 'user-1' },
        { name: '@status', value: 'printing' },
      ],
    });

    assert.throws(
      () => buildCurrentUserJobsQuery('user-1', { status: ['printing'] }),
      QueryValidationError
    );
  });

  it('buildAdminUserJobsQuery selects userEmail vs userId field and paginates properly', () => {
    const byEmail = buildAdminUserJobsQuery('jan@uwr.edu.pl', { sort: 'ASC', limit: '15', offset: '30' });
    assert.equal(
      byEmail.querySpec.query,
      'SELECT * FROM c WHERE c.userEmail = @userId ORDER BY c.createdAt ASC OFFSET @offset LIMIT @limit'
    );
    assert.deepEqual(byEmail.countQuerySpec, {
      query: 'SELECT VALUE COUNT(1) FROM c WHERE c.userEmail = @userId',
      parameters: [{ name: '@userId', value: 'jan@uwr.edu.pl' }],
    });

    const byId = buildAdminUserJobsQuery('user-99', { limit: '20', offset: '0' });
    assert.equal(
      byId.querySpec.query,
      'SELECT * FROM c WHERE c.userId = @userId ORDER BY c.createdAt DESC OFFSET @offset LIMIT @limit'
    );
  });
});
