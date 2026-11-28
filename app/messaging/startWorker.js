const { startConsumer } = require('./consumer');
const { processEmployeeEvent } = require('./worker');

startConsumer(async event => {

    const result = await processEmployeeEvent(event);

    if (result) {
        console.log('Event processed:', result);
    } else {
        console.log('Duplicate event ignored:', event.event_id);
    }

}).then(() => {

    console.log('Employee background worker started');

}).catch(error => {

    console.error(error);
    process.exitCode = 1;
});