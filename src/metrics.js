/**
 * Minimal Prometheus metrics registry (no external dependency).
 * Exposes counters/gauges in Prometheus text exposition format.
 */

function escapeLabel(value) {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/"/g, '\\"');
}

function labelsKey(labels) {
  const entries = Object.entries(labels).sort(([a], [b]) => a.localeCompare(b));
  return entries.map(([k, v]) => `${k}=${v}`).join('\0');
}

function formatLabels(labels) {
  const entries = Object.entries(labels).sort(([a], [b]) => a.localeCompare(b));
  if (entries.length === 0) return '';
  return '{' + entries.map(([k, v]) => `${k}="${escapeLabel(v)}"`).join(',') + '}';
}

class Counter {
  constructor({ name, help, labelNames = [] }) {
    this.name = name;
    this.help = help;
    this.labelNames = labelNames;
    this.values = new Map(); // key -> { labels, value }
  }

  inc(labels = {}, value = 1) {
    const key = labelsKey(labels);
    const existing = this.values.get(key);
    if (existing) {
      existing.value += value;
    } else {
      this.values.set(key, { labels: { ...labels }, value });
    }
  }

  render() {
    const lines = [`# HELP ${this.name} ${this.help}`, `# TYPE ${this.name} counter`];
    for (const { labels, value } of this.values.values()) {
      lines.push(`${this.name}${formatLabels(labels)} ${value}`);
    }
    if (this.values.size === 0) {
      lines.push(`${this.name} 0`);
    }
    return lines.join('\n');
  }
}

class Gauge {
  constructor({ name, help, labelNames = [] }) {
    this.name = name;
    this.help = help;
    this.labelNames = labelNames;
    this.values = new Map();
  }

  set(labelsOrValue, maybeValue) {
    let labels;
    let value;
    if (typeof labelsOrValue === 'number') {
      labels = {};
      value = labelsOrValue;
    } else {
      labels = labelsOrValue;
      value = maybeValue;
    }
    const key = labelsKey(labels);
    this.values.set(key, { labels: { ...labels }, value });
  }

  inc(labels = {}, value = 1) {
    const key = labelsKey(labels);
    const existing = this.values.get(key);
    if (existing) existing.value += value;
    else this.values.set(key, { labels: { ...labels }, value });
  }

  render() {
    const lines = [`# HELP ${this.name} ${this.help}`, `# TYPE ${this.name} gauge`];
    for (const { labels, value } of this.values.values()) {
      lines.push(`${this.name}${formatLabels(labels)} ${value}`);
    }
    if (this.values.size === 0) {
      lines.push(`${this.name} 0`);
    }
    return lines.join('\n');
  }
}

class Histogram {
  constructor({ name, help, labelNames = [], buckets = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10] }) {
    this.name = name;
    this.help = help;
    this.labelNames = labelNames;
    this.buckets = [...buckets].sort((a, b) => a - b);
    this.series = new Map(); // key -> { labels, counts:[], sum, count }
  }

  observe(labels, value) {
    const key = labelsKey(labels);
    let s = this.series.get(key);
    if (!s) {
      s = { labels: { ...labels }, counts: new Array(this.buckets.length).fill(0), sum: 0, count: 0 };
      this.series.set(key, s);
    }
    s.sum += value;
    s.count += 1;
    for (let i = 0; i < this.buckets.length; i += 1) {
      if (value <= this.buckets[i]) s.counts[i] += 1;
    }
  }

  render() {
    const lines = [`# HELP ${this.name} ${this.help}`, `# TYPE ${this.name} histogram`];
    for (const { labels, counts, sum, count } of this.series.values()) {
      let cumulative = 0;
      for (let i = 0; i < this.buckets.length; i += 1) {
        cumulative += counts[i];
        lines.push(`${this.name}_bucket${formatLabels({ ...labels, le: String(this.buckets[i]) })} ${cumulative}`);
      }
      lines.push(`${this.name}_bucket${formatLabels({ ...labels, le: '+Inf' })} ${count}`);
      lines.push(`${this.name}_sum${formatLabels(labels)} ${sum}`);
      lines.push(`${this.name}_count${formatLabels(labels)} ${count}`);
    }
    return lines.join('\n');
  }
}

export function createMetrics() {
  const httpRequestsTotal = new Counter({
    name: 'service_b_http_requests_total',
    help: 'Total HTTP requests handled by Service-B',
    labelNames: ['method', 'path', 'status'],
  });
  const httpRequestDurationSeconds = new Histogram({
    name: 'service_b_http_request_duration_seconds',
    help: 'HTTP request duration in seconds for Service-B',
    labelNames: ['method', 'path', 'status'],
  });
  const addOperationsTotal = new Counter({
    name: 'service_b_add_operations_total',
    help: 'Total successful add operations applied to the running total',
    labelNames: ['source'],
  });
  const kafkaMessagesTotal = new Counter({
    name: 'service_b_kafka_messages_total',
    help: 'Kafka messages processed by Service-B',
    labelNames: ['result'],
  });
  const runningTotal = new Gauge({
    name: 'service_b_running_total',
    help: 'Current running total value stored by Service-B',
  });

  const metrics = [httpRequestsTotal, httpRequestDurationSeconds, addOperationsTotal, kafkaMessagesTotal, runningTotal];

  return {
    httpRequestsTotal,
    httpRequestDurationSeconds,
    addOperationsTotal,
    kafkaMessagesTotal,
    runningTotal,
    render() {
      return metrics.map((m) => m.render()).join('\n') + '\n';
    },
  };
}

// Default singleton used by the app.
export const metrics = createMetrics();
