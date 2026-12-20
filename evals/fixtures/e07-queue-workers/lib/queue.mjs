// A tiny job queue: jobs wait here until the worker picks them up.
const jobs = [];
let nextId = 1;

export function enqueue(type, payload) {
  const job = { id: nextId++, type, payload, status: 'queued', attempts: 0 };
  jobs.push(job);
  return job;
}

export function listJobs() {
  return jobs;
}

export function startWorker(handlers, intervalMs = 50) {
  setInterval(async () => {
    const job = jobs.find((j) => j.status === 'queued');
    if (!job) return;
    job.status = 'running';
    job.attempts++;
    try {
      await handlers[job.type](job.payload);
      job.status = 'done';
    } catch (err) {
      job.lastError = String(err.message || err);
      job.status = 'queued';
    }
  }, intervalMs);
}
