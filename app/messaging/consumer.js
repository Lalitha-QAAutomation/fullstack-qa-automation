
const { connectRabbitMQ } = require('./connection');

const QUEUE_NAME =
    process.env.EMPLOYEE_QUEUE || 'employee_events';

async function startConsumer(
    processEvent,
    queueName = QUEUE_NAME
) {
    const connection = await connectRabbitMQ();

    try {
        const channel = await connection.createChannel();

        await channel.assertQueue(queueName, {
            durable: true
        });

        await channel.prefetch(1);

        const consumer = await channel.consume(
            queueName,
            async message => {

                if (!message) return;

                let event;

                // Reject malformed JSON without retry
                try {
                    event = JSON.parse(
                        message.content.toString()
                    );
                } catch (error) {
                    console.error('Invalid JSON message');

                    channel.nack(message, false, false);
                    return;
                }

                try {
                    await processEvent(event);

                    // Successful processing
                    channel.ack(message);

                } catch (error) {

                    console.error(
                        'Message processing failed:',
                        error.message
                    );

                    const shouldRetry =
                        !message.fields.redelivered &&
                        error.message !== 'Invalid employee event';

                    if (shouldRetry) {

                        console.log('Retrying message');

                        channel.nack(
                            message, false, true
                        );

                    } else {

                        console.log('Message rejected');

                        channel.nack(
                            message, false, false
                        );
                    }
                }
            },
            { noAck: false }
        );

        return {
            connection,
            channel,
            consumerTag: consumer.consumerTag
        };

    } catch (error) {
        await connection.close();
        throw error;
    }
}

module.exports = { startConsumer };
