
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { Pool } = require('pg');

const pool = new Pool({
    host: process.env.PGHOST || 'localhost',
    port: Number(process.env.PGPORT || 5432),
    database: process.env.PGDATABASE || 'employee_qa_db',
    user: process.env.PGUSER || process.env.USER,
    password: process.env.PGPASSWORD || undefined,
    max: 5,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 5000
});

after(async () => {
    await pool.end();
});

// POOL_001 - Concurrent database queries
test('POOL_001 - Execute 100 concurrent database queries', async () => {
    const queries = Array.from({ length: 100 }, (_, index) =>
        pool.query('SELECT $1::integer AS value', [index])
    );

    const results = await Promise.all(queries);

    assert.equal(results.length, 100);

    results.forEach((result, index) => {
        assert.equal(result.rows[0].value, index);
    });

    assert.equal(pool.waitingCount, 0);
});

// POOL_002 - Maximum connection limit
test('POOL_002 - Pool respects maximum connection limit', async () => {
    const clients = [];

    try {
        for (let i = 0; i < 5; i++) {
            clients.push(await pool.connect());
        }

        assert.equal(pool.totalCount, 5);
        assert.equal(pool.idleCount, 0);
        assert.equal(pool.options.max, 5);

    } finally {
        clients.forEach(client => client.release());
    }
});

// POOL_003 - Connection waiting queue
test('POOL_003 - Additional requests wait when pool is exhausted', async () => {
    const clients = [];
    let pendingConnection;
    let extraClient;

    try {
        for (let i = 0; i < 5; i++) {
            clients.push(await pool.connect());
        }

        pendingConnection = pool.connect();

        assert.equal(pool.waitingCount, 1);
        assert.equal(pool.totalCount, 5);

        clients.pop().release();

        extraClient = await pendingConnection;

        assert.equal(pool.waitingCount, 0);
        assert.equal(pool.totalCount, 5);

        const result = await extraClient.query('SELECT 1 AS value');

        assert.equal(result.rows[0].value, 1);

    } finally {
        clients.forEach(client => client.release());

        if (pendingConnection && !extraClient) {
            extraClient = await pendingConnection.catch(() => null);
        }

        if (extraClient) {
            extraClient.release();
        }
    }
});

// POOL_004 - Connection reuse
test('POOL_004 - Released database connection is reused', async () => {
    const firstClient = await pool.connect();
    let firstPid;

    try {
        const result = await firstClient.query(
            'SELECT pg_backend_pid() AS pid'
        );

        firstPid = result.rows[0].pid;

    } finally {
        firstClient.release();
    }

    const secondClient = await pool.connect();

    try {
        const result = await secondClient.query(
            'SELECT pg_backend_pid() AS pid'
        );

        assert.equal(result.rows[0].pid, firstPid);

    } finally {
        secondClient.release();
    }
});

// POOL_005 - Connection release after failure
test('POOL_005 - Connection is released after query failure', async () => {
    const client = await pool.connect();

    try {
        await assert.rejects(
            client.query('SELECT 1 / 0'),
            { code: '22012' }
        );

    } finally {
        client.release();
    }

    assert.equal(pool.waitingCount, 0);
    assert.equal(pool.idleCount, pool.totalCount);
});

// POOL_006 - Pool recovery after failure
test('POOL_006 - Pool recovers after database query failure', async () => {
    await assert.rejects(
        pool.query('SELECT 1 / 0'),
        { code: '22012' }
    );

    const results = await Promise.all(
        Array.from({ length: 20 }, () =>
            pool.query('SELECT 1 AS value')
        )
    );

    assert.equal(results.length, 20);

    results.forEach(result => {
        assert.equal(result.rows[0].value, 1);
    });

    assert.ok(pool.totalCount <= 5);
    assert.equal(pool.waitingCount, 0);
});
