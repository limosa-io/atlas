/** Reserve worker slots before cloning models; queued callers retain their input. */
export function processingGate(
  concurrency: number,
  queueLimit: number,
  waitMs = 10000,
) {
  let active = 0;
  const queue: Array<{
    resume: () => void;
    timer: ReturnType<typeof setTimeout>;
  }> = [];
  const busy = () =>
    Object.assign(Error("Model processing is busy. Try again shortly."), {
      statusCode: 503,
    });
  function release() {
    const next = queue.shift();
    if (next) {
      clearTimeout(next.timer);
      next.resume(); // Transfer the existing reservation; no free-slot race.
    } else active--;
  }
  return {
    async acquire(): Promise<() => void> {
      if (active < concurrency) active++;
      else {
        if (queue.length >= queueLimit) throw busy();
        await new Promise<void>((resolve, reject) => {
          const entry = {
            resume: resolve,
            timer: setTimeout(() => {
              queue.splice(queue.indexOf(entry), 1);
              reject(busy());
            }, waitMs),
          };
          queue.push(entry);
        });
      }
      let released = false;
      return () => {
        if (!released) {
          released = true;
          release();
        }
      };
    },
  };
}
