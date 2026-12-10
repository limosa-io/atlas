/** Request lifecycle only; operation semantics and scheduling belong to callers. */
export interface WorkerTransport {
  postMessage(message: unknown): void;
  terminate(): void;
  onmessage: ((event: MessageEvent) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
}
export function createWorkerClient(factory: () => WorkerTransport) {
  let worker: WorkerTransport | undefined;
  let serial = 0;
  const pending = new Map<
    number,
    {
      resolve: (value: unknown) => void;
      reject: (error: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  function cancel(message = "Operation cancelled.") {
    worker?.terminate();
    worker = undefined;
    for (const task of pending.values()) {
      clearTimeout(task.timer);
      task.reject(Error(message));
    }
    pending.clear();
  }
  function connect() {
    if (worker) return worker;
    const instance = factory();
    worker = instance;
    instance.onmessage = ({ data }) => {
      if (instance !== worker) return;
      const task = pending.get(data.id);
      if (!task) return;
      clearTimeout(task.timer);
      pending.delete(data.id);
      data.error ? task.reject(Error(data.error)) : task.resolve(data.result);
    };
    instance.onerror = (event) => {
      if (instance === worker) cancel(event.message || "Worker failed.");
    };
    return instance;
  }
  function request<T>(
    data: object,
    timeout: number,
    timeoutMessage: string,
    terminateOnTimeout = false,
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const id = ++serial;
      const timer = setTimeout(() => {
        if (terminateOnTimeout) cancel(timeoutMessage);
        else {
          pending.delete(id);
          reject(Error(timeoutMessage));
        }
      }, timeout);
      pending.set(id, {
        resolve: (value) => resolve(value as T),
        reject,
        timer,
      });
      try {
        connect().postMessage({ ...data, id });
      } catch (error) {
        clearTimeout(timer);
        pending.delete(id);
        reject(error);
      }
    });
  }
  return {
    request,
    cancel,
    dispose: cancel,
    hasPending: () => pending.size > 0,
  };
}
