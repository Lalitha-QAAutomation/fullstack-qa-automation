# Performance Testing Summary

## 1. Objective

The objective of performance testing is to evaluate the Employee API's responsiveness, throughput, reliability, and stability under increasing concurrent user loads.

Performance testing is part of Layer 4 — Infrastructure, Performance, and Security Testing.

## 2. Tools and Environment

- Apache JMeter
- Node.js and Express.js
- PostgreSQL
- macOS local testing environment
- Base URL: http://localhost:3000

## 3. Performance Test Scenarios

| Test Case ID | Endpoint | HTTP Method | Objective |
|---|---|---|---|
| PERF_001 | /health | GET | Verify API availability and responsiveness under load |
| PERF_002 | /employees | GET | Verify database-backed employee retrieval under load |

## 4. Load Testing Results

### Overall Performance Comparison

| Metric | 50 Users | 100 Users |
|---|---:|---:|
| Total Requests | 1000 | 2000 |
| Successful Requests | 1000 | 2000 |
| Failed Requests | 0 | 0 |
| Error Rate | 0.00% | 0.00% |
| Success Rate | 100% | 100% |
| Average Response Time | 0.78 ms | 0.55 ms |
| Minimum Response Time | 0 ms | 0 ms |
| Maximum Response Time | 22 ms | 19 ms |
| Median Response Time | 1 ms | 0 ms |
| 90th Percentile | 1 ms | 1 ms |
| 95th Percentile | 2 ms | 1 ms |
| 99th Percentile | 7.99 ms | 3 ms |
| Throughput | 1068.38 req/sec | 2105.26 req/sec |

## 5. Endpoint-Level Results

### 50 Concurrent Users

| Endpoint | Samples | Average Response Time | Maximum Response Time | Error Rate | Throughput |
|---|---:|---:|---:|---:|---:|
| GET /health | 500 | 0.73 ms | 22 ms | 0.00% | 534.19 req/sec |
| GET /employees | 500 | 0.83 ms | 17 ms | 0.00% | 548.25 req/sec |

### 100 Concurrent Users

| Endpoint | Samples | Average Response Time | Maximum Response Time | Error Rate | Throughput |
|---|---:|---:|---:|---:|---:|
| GET /health | 1000 | 0.47 ms | 19 ms | 0.00% | 1052.63 req/sec |
| GET /employees | 1000 | 0.62 ms | 15 ms | 0.00% | 1075.27 req/sec |

## 6. Performance Observations

- A total of 3000 HTTP requests were executed across both load tests.
- Both load scenarios achieved a 100% success rate.
- No failed requests were recorded.
- Average response times remained below 1 ms in both scenarios.
- Throughput increased by approximately 97.05% when the configured user load increased from 50 to 100.
- Both the health endpoint and the database-backed employee endpoint remained responsive.
- No request failures or significant response-time degradation were observed during the tested workloads.

## 7. Performance Test Artifacts

JMeter test plan:

- `performance/employee-api-performance.jmx`

Generated raw execution results:

- `test-results/performance/load-50.jtl`
- `test-results/performance/load-100.jtl`

Generated HTML dashboards:

- `test-results/performance/report-50/index.html`
- `test-results/performance/report-100/index.html`

Generated execution results and dashboards are retained locally.

## 8. Limitations

- Performance testing was conducted in a local development environment.
- Only the GET /health and GET /employees endpoints were included in these JMeter scenarios.
- Results may vary depending on hardware, database size, network latency, and server configuration.
- Zero-millisecond measurements reflect JMeter's timing resolution rather than instantaneous execution.
- The lower average response time in the second run may be influenced by runtime warm-up, caching, or other environmental factors.
- Production-scale capacity, sustained endurance, and maximum breaking-point performance were not established.
- No formal production performance SLA was defined.

## 9. Conclusion

The Employee API successfully handled the tested workloads of 50 and 100 concurrent users without request failures.

The results demonstrate backend responsiveness, successful database-backed request processing, and increased throughput under the tested local load conditions.

**Overall Result: PASS — based on successful request execution within the tested scenarios.**