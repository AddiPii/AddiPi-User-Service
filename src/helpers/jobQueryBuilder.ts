import type { SqlQuerySpec } from '@azure/cosmos';

export const DEFAULT_COMPLETED_LIMIT = 5;
export const MAX_COMPLETED_LIMIT = 100;
export const DEFAULT_PAGE_LIMIT = 50;
export const MAX_PAGE_LIMIT = 100;
export const DEFAULT_PAGE_OFFSET = 0;

/** Error thrown when job query parameters fail strict validation. */
export class QueryValidationError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'QueryValidationError';
    }
}

function parseNonNegativeInt(
    raw: unknown,
    defaultValue: number,
    minValue: number,
    errorMessage: string
): number {
    if (raw === undefined || raw === '') {
        return defaultValue;
    }

    if (typeof raw !== 'string' && typeof raw !== 'number') {
        throw new QueryValidationError(errorMessage);
    }

    const trimmed = String(raw).trim();
    if (!/^\d+$/.test(trimmed)) {
        throw new QueryValidationError(errorMessage);
    }

    const parsed = Number.parseInt(trimmed, 10);
    if (!Number.isSafeInteger(parsed) || parsed < minValue) {
        throw new QueryValidationError(errorMessage);
    }

    return parsed;
}

/**
 * Builds a parameterized Cosmos DB query spec for fetching recent completed jobs
 * with a strictly validated and bounded TOP limit.
 */
export function buildCompletedJobsQuery(rawLimit?: unknown): {
    querySpec: SqlQuerySpec;
    limit: number;
} {
    const parsedLimit = parseNonNegativeInt(
        rawLimit,
        DEFAULT_COMPLETED_LIMIT,
        1,
        'Invalid limit parameter'
    );
    const limit = Math.min(parsedLimit, MAX_COMPLETED_LIMIT);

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

/**
 * Builds parameterized page and total-count queries for listing all users.
 */
export function buildPaginatedUsersQuery(params: {
    sort?: unknown;
    limit?: unknown;
    offset?: unknown;
}): {
    querySpec: SqlQuerySpec;
    countQuerySpec: SqlQuerySpec;
    limit: number;
    offset: number;
} {
    const order = params.sort === 'ASC' || params.sort === 'asc' ? 'ASC' : 'DESC';
    const limit = Math.min(
        parseNonNegativeInt(params.limit, DEFAULT_PAGE_LIMIT, 1, 'Invalid limit parameter'),
        MAX_PAGE_LIMIT
    );
    const offset = parseNonNegativeInt(
        params.offset,
        DEFAULT_PAGE_OFFSET,
        0,
        'Invalid offset parameter'
    );

    return {
        querySpec: {
            query: `SELECT * FROM c ORDER BY c.createdAt ${order} OFFSET @offset LIMIT @limit`,
            parameters: [
                { name: '@offset', value: offset },
                { name: '@limit', value: limit },
            ],
        },
        countQuerySpec: {
            query: 'SELECT VALUE COUNT(1) FROM c',
            parameters: [],
        },
        limit,
        offset,
    };
}

/**
 * Builds parameterized page and total-count queries for the current user's jobs.
 */
export function buildCurrentUserJobsQuery(
    userId: string,
    params: {
        status?: unknown;
        sort?: unknown;
        limit?: unknown;
        offset?: unknown;
    }
): {
    querySpec: SqlQuerySpec;
    countQuerySpec: SqlQuerySpec;
    limit: number;
    offset: number;
} {
    let trimmedStatus: string | undefined;
    if (params.status !== undefined && params.status !== '') {
        if (typeof params.status !== 'string') {
            throw new QueryValidationError('Invalid status parameter');
        }
        const normalized = params.status.trim();
        if (normalized.length > 0) {
            trimmedStatus = normalized;
        }
    }

    const limit = Math.min(
        parseNonNegativeInt(params.limit, DEFAULT_PAGE_LIMIT, 1, 'Invalid limit parameter'),
        MAX_PAGE_LIMIT
    );
    const offset = parseNonNegativeInt(
        params.offset,
        DEFAULT_PAGE_OFFSET,
        0,
        'Invalid offset parameter'
    );

    let whereClause = 'WHERE c.userId = @userId';
    const filterParams: Array<{ name: string; value: string }> = [
        { name: '@userId', value: userId },
    ];

    if (trimmedStatus) {
        whereClause += ' AND c.status = @status';
        filterParams.push({ name: '@status', value: trimmedStatus });
    }

    let orderBy: string;
    if (params.sort === 'scheduled' || params.sort === 'scheduledAt') {
        orderBy = 'c.scheduledAt ASC';
    } else if (params.sort === '-scheduledAt') {
        orderBy = 'c.scheduledAt DESC';
    } else if (params.sort === 'createdAt') {
        orderBy = 'c.createdAt ASC';
    } else {
        orderBy = 'c.createdAt DESC';
    }

    return {
        querySpec: {
            query: `SELECT * FROM c ${whereClause} ORDER BY ${orderBy} OFFSET @offset LIMIT @limit`,
            parameters: [
                ...filterParams,
                { name: '@offset', value: offset },
                { name: '@limit', value: limit },
            ],
        },
        countQuerySpec: {
            query: `SELECT VALUE COUNT(1) FROM c ${whereClause}`,
            parameters: filterParams,
        },
        limit,
        offset,
    };
}

/**
 * Builds parameterized page and total-count queries for listing a specific user's jobs (admin).
 */
export function buildAdminUserJobsQuery(
    userId: string,
    params: {
        sort?: unknown;
        limit?: unknown;
        offset?: unknown;
    }
): {
    querySpec: SqlQuerySpec;
    countQuerySpec: SqlQuerySpec;
    limit: number;
    offset: number;
} {
    const idField = userId.includes('@uwr.edu.pl') ? 'userEmail' : 'userId';
    const order = params.sort === 'ASC' || params.sort === 'asc' ? 'ASC' : 'DESC';
    const limit = Math.min(
        parseNonNegativeInt(params.limit, DEFAULT_PAGE_LIMIT, 1, 'Invalid limit parameter'),
        MAX_PAGE_LIMIT
    );
    const offset = parseNonNegativeInt(
        params.offset,
        DEFAULT_PAGE_OFFSET,
        0,
        'Invalid offset parameter'
    );

    const filterParams = [{ name: '@userId', value: userId }];

    return {
        querySpec: {
            query: `SELECT * FROM c WHERE c.${idField} = @userId ORDER BY c.createdAt ${order} OFFSET @offset LIMIT @limit`,
            parameters: [
                ...filterParams,
                { name: '@offset', value: offset },
                { name: '@limit', value: limit },
            ],
        },
        countQuerySpec: {
            query: `SELECT VALUE COUNT(1) FROM c WHERE c.${idField} = @userId`,
            parameters: filterParams,
        },
        limit,
        offset,
    };
}
