/**
 * Rate Limiter for external sports APIs (ESPN).
 * Enforces a strict minimum interval (1000ms / 1 req per sec)
 * and exponential backoff retry on 429 / 5xx responses.
 */

class RateLimiter {
  private minIntervalMs: number;
  private lastRequestTime: number = 0;
  private queue: Array<() => Promise<void>> = [];
  private isProcessing: boolean = false;

  constructor(minIntervalMs: number = 1050) {
    this.minIntervalMs = minIntervalMs;
  }

  public async schedule<T>(fn: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.queue.push(async () => {
        try {
          const result = await fn();
          resolve(result);
        } catch (err) {
          reject(err);
        }
      });
      this.processQueue();
    });
  }

  private async processQueue() {
    if (this.isProcessing) return;
    this.isProcessing = true;

    while (this.queue.length > 0) {
      const now = Date.now();
      const elapsed = now - this.lastRequestTime;
      if (elapsed < this.minIntervalMs) {
        await new Promise((res) => setTimeout(res, this.minIntervalMs - elapsed));
      }

      const task = this.queue.shift();
      if (task) {
        this.lastRequestTime = Date.now();
        await task();
      }
    }

    this.isProcessing = false;
  }
}

export const espnRateLimiter = new RateLimiter(1100);

export async function fetchWithExponentialBackoff(
  url: string,
  options: RequestInit = {},
  maxRetries = 3
): Promise<Response> {
  let attempt = 0;
  let delay = 1000;

  while (attempt < maxRetries) {
    try {
      const response = await espnRateLimiter.schedule(() => fetch(url, options));

      if (response.status === 429 || (response.status >= 500 && response.status < 600)) {
        attempt++;
        if (attempt >= maxRetries) {
          return response;
        }
        console.warn(`[ESPN API] Status ${response.status}. Retrying in ${delay}ms (Attempt ${attempt}/${maxRetries})...`);
        await new Promise((resolve) => setTimeout(resolve, delay));
        delay *= 2; // exponential backoff: 1s, 2s, 4s
        continue;
      }

      return response;
    } catch (err) {
      attempt++;
      if (attempt >= maxRetries) {
        throw err;
      }
      console.warn(`[ESPN API] Network error: ${err}. Retrying in ${delay}ms...`);
      await new Promise((resolve) => setTimeout(resolve, delay));
      delay *= 2;
    }
  }

  throw new Error(`Exceeded max retries for ${url}`);
}
