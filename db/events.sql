CREATE TABLE IF NOT EXISTS processed_events (
    event_id UUID PRIMARY KEY,
    event_type VARCHAR(50) NOT NULL,
    employee_id INTEGER NOT NULL,
    processing_status VARCHAR(20) NOT NULL
        DEFAULT 'PROCESSED',
    processed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    CHECK (employee_id > 0),
    CHECK (processing_status IN ('PROCESSED'))
);