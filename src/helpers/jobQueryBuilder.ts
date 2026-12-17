import type { SqlQuerySpec } from '@azure/cosmos';

export const DEFAULT_COMPLETED_LIMIT = 5;
export const MAX_COMPLETED_LIMIT = 100;

/** Error thrown when job query parameters fail strict validation. */
export class QueryValidationError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'QueryValidationError';
    }
}

/**
 * Builds a parameterized Cosmos DB query spec for fetching recent completed jobs
 * with a strictly validated and bounded TOP limit.
 */
export function buildCompletedJobsQuery(rawLimit?: unknown): {
    querySpec: SqlQuerySpec;
    limit: number;
} {
    let limit = DEFAULT_COMPLETED_LIMIT;

    if (rawLimit !== undefined && rawLimit !== '') {
        if (typeof rawLimit !== 'string' && typeof rawLimit !== 'number') {
            throw new QueryValidationError('Invalid limit parameter');
        }

        const trimmed = String(rawLimit).trim();
        if (!/^\d+$/.test(trimmed)) {
            throw new QueryValidationError('Invalid limit parameter');
        }

        const parsed = Number.parseInt(trimmed, 10);
        if (!Number.isSafeInteger(parsed) || parsed < 1) {
            throw new QueryValidationError('Invalid limit parameter');
        }

        limit = Math.min(parsed, MAX_COMPLETED_LIMIT);
    }

    return {
        querySpec: {
            query: `
                SELECT TOP @limit * FROM c WHERE
                c.status = 'completed'
                ORDER BY c.completedAt DESC
            `,
            parameters: [{ name: '@limit', value: limit }],
        },
        limit,
    };
}
