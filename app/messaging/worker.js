
const pool = require('../../db/connection');

// Process employee event
async function processEmployeeEvent(event) {

    const uuidPattern =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    // Validate event data
    if (
        !event ||
        typeof event.event_id !== 'string' ||
        !uuidPattern.test(event.event_id) ||
        event.event_type !== 'EMPLOYEE_CREATED' ||
        !Number.isInteger(event.employee_id) ||
        event.employee_id <= 0 ||
        event.employee_id > 2147483647
    ) {
        throw new Error('Invalid employee event');
    }

    // Store processed event in PostgreSQL
    const result = await pool.query(
        `INSERT INTO processed_events
         (event_id, event_type, employee_id,
          processing_status)
         VALUES ($1, $2, $3, 'PROCESSED')
         ON CONFLICT (event_id) DO NOTHING
         RETURNING *`,
        [
            event.event_id,
            event.event_type,
            event.employee_id
        ]
    );

    return result.rows[0] || null;
}

module.exports = {
    processEmployeeEvent
};
