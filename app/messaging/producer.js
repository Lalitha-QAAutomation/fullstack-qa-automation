
const { connectRabbitMQ } = require('./connection');

const QUEUE_NAME =
    process.env.EMPLOYEE_QUEUE || 'employee_events';

// Publish employee event to RabbitMQ
async function publishEmployeeEvent(
    event,
    queueName = QUEUE_NAME
) {

    const connection = await connectRabbitMQ();

    try {
        const channel =
            await connection.createConfirmChannel();

        try {
            await channel.assertQueue(queueName, {
                durable: true
            });

            channel.sendToQueue(
                queueName,
                Buffer.from(JSON.stringify(event)),
                {
                    persistent: true,
                    contentType: 'application/json'
                }
            );

            await channel.waitForConfirms();

            return true;

        } finally {
            await channel.close();
        }

    } finally {
        await connection.close();
    }
}

module.exports = {
    publishEmployeeEvent
};
