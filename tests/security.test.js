
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const pool = require('../db/connection');

const BASE_URL = process.env.API_BASE_URL ||
    'http://localhost:3000';

function createEmployeeData(overrides = {}) {
    return {
        first_name: 'Security',
        last_name: 'Test',
        email: `security_${randomUUID()}@example.com`,
        department: 'QA',
        salary: 50000,
        ...overrides
    };
}

async function postEmployee(data) {
    return fetch(`${BASE_URL}/employees`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(data)
    });
}

after(async () => {
    await pool.end();
});

// SEC_001 - SQL injection in employee data
test('SEC_001 - SQL injection input is treated as data', async () => {
    const payload = "' OR '1'='1";

    const employee = createEmployeeData({
        department: payload
    });

    try {
        const response = await postEmployee(employee);

        assert.equal(response.status, 201);

        const body = await response.json();

        assert.equal(body.department, payload);

        const result = await pool.query(
            'SELECT department FROM employees WHERE email = $1',
            [employee.email]
        );

        assert.equal(result.rowCount, 1);
        assert.equal(result.rows[0].department, payload);

    } finally {
        await pool.query(
            'DELETE FROM employees WHERE email = $1',
            [employee.email]
        );
    }
});

// SEC_002 - SQL injection in employee ID
test('SEC_002 - Reject SQL injection in employee ID', async () => {
    const invalidId = encodeURIComponent('1 OR 1=1');

    const response = await fetch(
        `${BASE_URL}/employees/${invalidId}/status`,
        {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                employment_status: 'INACTIVE'
            })
        }
    );

    assert.equal(response.status, 400);

    const body = await response.json();

    assert.equal(body.error, 'Invalid employee ID');
});

// SEC_003 - Malformed JSON
test('SEC_003 - Reject malformed JSON request', async () => {
    const response = await fetch(
        `${BASE_URL}/employees`,
        {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: '{"first_name": "Security",'
        }
    );

    assert.equal(response.status, 400);
    await response.text();
});

// SEC_004 - Invalid data types
test('SEC_004 - Reject invalid employee data types', async () => {
    const employee = createEmployeeData({
        first_name: { value: 'Security' },
        salary: 'invalid-salary'
    });

    const response = await postEmployee(employee);

    assert.equal(response.status, 400);

    const result = await pool.query(
        'SELECT employee_id FROM employees WHERE email = $1',
        [employee.email]
    );

    assert.equal(result.rowCount, 0);
});

// SEC_005 - Oversized payload
test('SEC_005 - Reject oversized request payload', async () => {
    const employee = createEmployeeData({
        department: 'A'.repeat(200 * 1024)
    });

    const response = await postEmployee(employee);

    assert.equal(response.status, 413);
    await response.text();
});

// SEC_006 - Sensitive database error exposure
test('SEC_006 - Database errors do not expose sensitive details', async () => {
    const employee = createEmployeeData();

    try {
        const firstResponse = await postEmployee(employee);

        assert.equal(firstResponse.status, 201);
        await firstResponse.json();

        const duplicateResponse = await postEmployee(employee);

        assert.equal(duplicateResponse.status, 409);

        const body = await duplicateResponse.json();

        assert.equal(
            body.error,
            'Employee email already exists'
        );

        const responseText = JSON.stringify(body);

        assert.doesNotMatch(
            responseText,
            /23505|postgres|stack|constraint|INSERT INTO|node_modules|password/i
        );

    } finally {
        await pool.query(
            'DELETE FROM employees WHERE email = $1',
            [employee.email]
        );
    }
});

// SEC_007 - Unsupported HTTP method
test('SEC_007 - Unsupported HTTP method is rejected', async () => {
    const response = await fetch(
        `${BASE_URL}/health`,
        {
            method: 'DELETE'
        }
    );

    assert.ok(
        [404, 405].includes(response.status)
    );

    await response.text();
});

// SEC_008 - Server recovery
test('SEC_008 - Server remains available after invalid requests', async () => {
    const invalidRequests = Array.from(
        { length: 20 },
        () => postEmployee({
            first_name: '',
            salary: -1000
        })
    );

    const responses = await Promise.all(invalidRequests);

    for (const response of responses) {
        assert.equal(response.status, 400);
        await response.text();
    }

    const healthResponse = await fetch(
        `${BASE_URL}/health`
    );

    assert.equal(healthResponse.status, 200);

    const healthBody = await healthResponse.json();

    assert.equal(healthBody.status, 'OK');

    const employeesResponse = await fetch(
        `${BASE_URL}/employees`
    );

    assert.equal(employeesResponse.status, 200);

    const employees = await employeesResponse.json();

    assert.ok(Array.isArray(employees));
});
