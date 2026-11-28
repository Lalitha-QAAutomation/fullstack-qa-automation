const amqp = require('amqplib');

const RABBITMQ_URL =
    process.env.RABBITMQ_URL || 'amqp://localhost:5672';

// Establish RabbitMQ connection
async function connectRabbitMQ() {

    const connection = await amqp.connect(RABBITMQ_URL);

    return connection;
}

module.exports = {
    connectRabbitMQ
};