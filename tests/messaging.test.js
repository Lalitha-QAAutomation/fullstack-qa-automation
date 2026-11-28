
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

const pool = require('../db/connection');

const {
    connectRabbitMQ
} = require('../app/messaging/connection');

const {
    publishEmployeeEvent
} = require('../app/messaging/producer');

const {
    startConsumer
} = require('../app/messaging/consumer');

const {
    processEmployeeEvent
} = require('../app/messaging/worker');

// Generate unique test event
function createEvent() {
    return {
        event_id: randomUUID(),
        event_type: 'EMPLOYEE_CREATED',
        employee_id: 101
    };
}

// Retrieve processed event from database
async function getProcessedEvent(eventId) {
    const result = await pool.query(
        'SELECT * FROM processed_events WHERE event_id = $1',
        [eventId]
    );

    return result.rows;
}

// Wait for asynchronous processing
async function waitFor(condition, timeout = 5000) {
    const start = Date.now();

    while (Date.now() - start < timeout) {
        if (await condition()) {
            return;
        }

        await new Promise(resolve =>
            setTimeout(resolve, 100)
        );
    }

    throw new Error('Event processing timed out');
}

// Isolated queue and automatic test cleanup
async function withTestQueue(callback) {
    const queueName = `qa_events_${randomUUID()}`;
    const event = createEvent();

    const connection = await connectRabbitMQ();
    const channel = await connection.createChannel();

    let consumer;

    try {
        await channel.assertQueue(queueName, {
            durable: true
        });

        async function startWorker(handler) {
            consumer = await startConsumer(
                handler,
                queueName
            );
        }

        await callback({
            queueName,
            event,
            channel,
            startWorker
        });

    } finally {
        if (consumer) {
            await consumer.channel.close();
            await consumer.connection.close();
        }

        await channel.deleteQueue(queueName);
        await channel.close();
        await connection.close();

        await pool.query(
            'DELETE FROM processed_events WHERE event_id = $1',
            [event.event_id]
        );
    }
}

// MSG_001
test('MSG_001 - Publish and receive message successfully',
    async () => {

        await withTestQueue(async ({
            queueName, event, channel
        }) => {

            const published = await publishEmployeeEvent(
                event, queueName
            );

            assert.equal(published, true);

            const message = await channel.get(
                queueName, { noAck: false }
            );

            assert.ok(message);

            const received = JSON.parse(
                message.content.toString()
            );

            assert.deepEqual(received, event);

            channel.ack(message);
        });
    }
);

// MSG_002
test('MSG_002 - Worker processes event and persists data',
    async () => {

        await withTestQueue(async ({
            queueName, event, startWorker
        }) => {

            await startWorker(processEmployeeEvent);

            await publishEmployeeEvent(event, queueName);

            await waitFor(async () => {
                const rows = await getProcessedEvent(
                    event.event_id
                );

                return rows.length === 1;
            });

            const rows = await getProcessedEvent(
                event.event_id
            );

            assert.equal(rows.length, 1);
            assert.equal(
                rows[0].processing_status,
                'PROCESSED'
            );

            assert.ok(rows[0].processed_at);
        });
    }
);

// MSG_003
test('MSG_003 - Event data integrity is maintained',
    async () => {

        await withTestQueue(async ({
            queueName, event, startWorker
        }) => {

            await startWorker(processEmployeeEvent);

            await publishEmployeeEvent(event, queueName);

            await waitFor(async () => {
                const rows = await getProcessedEvent(
                    event.event_id
                );

                return rows.length === 1;
            });

            const [record] = await getProcessedEvent(
                event.event_id
            );

            assert.equal(record.event_id, event.event_id);
            assert.equal(record.event_type, event.event_type);
            assert.equal(record.employee_id, event.employee_id);
        });
    }
);

// MSG_004
test('MSG_004 - Duplicate events do not create duplicate records',
    async () => {

        await withTestQueue(async ({
            queueName, event, startWorker
        }) => {

            let processedCount = 0;

            await startWorker(async receivedEvent => {
                await processEmployeeEvent(receivedEvent);
                processedCount++;
            });

            await publishEmployeeEvent(event, queueName);
            await publishEmployeeEvent(event, queueName);

            await waitFor(() => processedCount === 2);

            const rows = await getProcessedEvent(
                event.event_id
            );

            assert.equal(processedCount, 2);
            assert.equal(rows.length, 1);
        });
    }
);

// MSG_005
test('MSG_005 - Invalid event is rejected without database insertion',
    async () => {

        await withTestQueue(async ({
            queueName, event, startWorker
        }) => {

            let rejected = false;

            event.employee_id = -101;

            await startWorker(async receivedEvent => {
                try {
                    await processEmployeeEvent(receivedEvent);
                } catch (error) {
                    rejected = true;
                    throw error;
                }
            });

            await publishEmployeeEvent(event, queueName);

            await waitFor(() => rejected);

            const rows = await getProcessedEvent(
                event.event_id
            );

            assert.equal(rows.length, 0);
        });
    }
);


// MSG_006
test('MSG_006 - Temporary failure is recovered through retry',
    async () => {

        await withTestQueue(async ({
            queueName, event, startWorker
        }) => {

            let attempts = 0;

            await startWorker(async receivedEvent => {
                attempts++;

                if (attempts === 1) {
                    throw new Error('Temporary server failure');
                }

                await processEmployeeEvent(receivedEvent);
            });

            await publishEmployeeEvent(event, queueName);

            await waitFor(async () => {
                const rows = await getProcessedEvent(
                    event.event_id
                );

                return rows.length === 1;
            });

            assert.equal(attempts, 2);

            const rows = await getProcessedEvent(
                event.event_id
            );

            assert.equal(rows.length, 1);
            assert.equal(
                rows[0].processing_status,
                'PROCESSED'
            );
        });
    }
);

// MSG_007
test('MSG_007 - Permanent failure stops after one retry',
    async () => {

        await withTestQueue(async ({
            queueName, event, startWorker
        }) => {

            let attempts = 0;
            let nextEventProcessed = false;

            const nextEvent = createEvent();

            await startWorker(async receivedEvent => {

                if (receivedEvent.event_id === event.event_id) {
                    attempts++;
                    throw new Error('Permanent server failure');
                }

                nextEventProcessed = true;
            });

            await publishEmployeeEvent(event, queueName);

            await waitFor(() => attempts >= 2);

            await publishEmployeeEvent(nextEvent, queueName);

            await waitFor(() => nextEventProcessed);

            assert.equal(attempts, 2);

            const rows = await getProcessedEvent(
                event.event_id
            );

            assert.equal(rows.length, 0);
        });
    }
);

// MSG_008
test('MSG_008 - Malformed JSON is rejected',
    async () => {

        await withTestQueue(async ({
            queueName, event, channel, startWorker
        }) => {

            let processedCount = 0;

            await startWorker(async receivedEvent => {
                await processEmployeeEvent(receivedEvent);
                processedCount++;
            });

            // Publish invalid JSON
            channel.sendToQueue(
                queueName,
                Buffer.from('invalid-json-message'),
                { persistent: true }
            );

            // Publish a valid event afterwards
            await publishEmployeeEvent(event, queueName);

            await waitFor(() => processedCount === 1);

            const rows = await getProcessedEvent(
                event.event_id
            );

            assert.equal(processedCount, 1);
            assert.equal(rows.length, 1);
        });
    }
);

// MSG_009
test('MSG_009 - Unacknowledged message is redelivered after connection loss',
    async () => {

        await withTestQueue(async ({
            queueName, event, channel
        }) => {

            await publishEmployeeEvent(event, queueName);

            const firstConnection = await connectRabbitMQ();

            try {
                const firstChannel =
                    await firstConnection.createChannel();

                const firstMessage = await firstChannel.get(
                    queueName,
                    { noAck: false }
                );

                assert.ok(firstMessage);

                assert.equal(
                    firstMessage.fields.redelivered,
                    false
                );

                // Disconnect without acknowledging

            } finally {
                await firstConnection.close();
            }

            let redeliveredMessage;

            await waitFor(async () => {
                redeliveredMessage = await channel.get(
                    queueName,
                    { noAck: false }
                );

                return Boolean(redeliveredMessage);
            });

            assert.equal(
                redeliveredMessage.fields.redelivered,
                true
            );

            const receivedEvent = JSON.parse(
                redeliveredMessage.content.toString()
            );

            assert.deepEqual(receivedEvent, event);

            await processEmployeeEvent(receivedEvent);

            channel.ack(redeliveredMessage);

            const rows = await getProcessedEvent(
                event.event_id
            );

            assert.equal(rows.length, 1);
        });
    }
);

// MSG_010
test('MSG_010 - Process 100 events without data loss',
    async () => {

        await withTestQueue(async ({
            queueName, startWorker
        }) => {

            const totalEvents = 100;

            const events = Array.from(
                { length: totalEvents },
                () => createEvent()
            );

            const eventIds = events.map(
                event => event.event_id
            );

            let processedCount = 0;

            try {
                await startWorker(async receivedEvent => {
                    await processEmployeeEvent(receivedEvent);
                    processedCount++;
                });

                // Publish events using one connection
                const connection = await connectRabbitMQ();

                try {
                    const channel =
                        await connection.createConfirmChannel();

                    try {
                        for (const event of events) {

                            channel.sendToQueue(
                                queueName,
                                Buffer.from(
                                    JSON.stringify(event)
                                ),
                                {
                                    persistent: true,
                                    contentType: 'application/json'
                                }
                            );
                        }

                        await channel.waitForConfirms();

                    } finally {
                        await channel.close();
                    }

                } finally {
                    await connection.close();
                }

                await waitFor(
                    () => processedCount === totalEvents,
                    30000
                );

                const result = await pool.query(
                    `SELECT event_id, processing_status
                     FROM processed_events
                     WHERE event_id = ANY($1::uuid[])`,
                    [eventIds]
                );

                assert.equal(
                    processedCount,
                    totalEvents
                );

                assert.equal(
                    result.rows.length,
                    totalEvents
                );

                const actualIds = result.rows.map(
                    row => row.event_id
                );

                assert.deepEqual(
                    actualIds.sort(),
                    [...eventIds].sort()
                );

                assert.ok(
                    result.rows.every(
                        row => row.processing_status === 'PROCESSED'
                    )
                );

            } finally {

                await pool.query(
                    `DELETE FROM processed_events
                     WHERE event_id = ANY($1::uuid[])`,
                    [eventIds]
                );
            }
        });
    }
);
after(async () => {
    await pool.end();
});