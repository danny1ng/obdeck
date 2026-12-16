import { CommandNotAllowedError, isAllowed, type ElmCommand } from './commands';
import { parseResponse, type ElmResult } from './response';
import type { Transport, Unsubscribe } from './transport';

/** The adapter is gone or no longer answers. A new connection is required. */
export class ConnectionLostError extends Error {
  override readonly name = 'ConnectionLostError';
}

export interface TrafficEntry {
  readonly at: number;
  readonly direction: 'tx' | 'rx';
  readonly text: string;
}

interface Job {
  readonly command: ElmCommand;
  readonly resolve: (result: ElmResult) => void;
  readonly reject: (error: Error) => void;
  retried: boolean;
  /** The timeout passed; any answer that still arrives is discarded. */
  late: boolean;
}

const GRACE_MS = 2_000;

function timeoutFor(command: ElmCommand): number {
  if (command === 'ATZ') return 5_000;
  if (command === '0100') return 15_000;
  // Stored data arrives in several parts, and several control units may answer.
  return command.startsWith('AT') || command.startsWith('01') ? 2_000 : 5_000;
}

/** Sends one command at a time and waits for the `>` prompt. */
export class ElmClient {
  readonly #transport: Transport;
  readonly #queue: Job[] = [];
  readonly #trafficListeners = new Set<(entry: TrafficEntry) => void>();
  readonly #subscriptions: Unsubscribe[];
  readonly #encoder = new TextEncoder();
  readonly #decoder = new TextDecoder('latin1');
  #current: Job | undefined;
  #buffer = '';
  #timer: ReturnType<typeof setTimeout> | undefined;
  #failure: ConnectionLostError | undefined;

  constructor(transport: Transport) {
    this.#transport = transport;
    this.#subscriptions = [
      transport.onData((chunk) => this.#receive(this.#decoder.decode(chunk))),
      transport.onDisconnect(() => this.#fail('Adapter disconnected')),
    ];
  }

  send(command: ElmCommand): Promise<ElmResult> {
    // The type can be bypassed with a cast, so the list is enforced here too.
    if (!isAllowed(command)) return Promise.reject(new CommandNotAllowedError(command));
    if (this.#failure) return Promise.reject(this.#failure);
    return new Promise((resolve, reject) => {
      this.#queue.push({ command, resolve, reject, retried: false, late: false });
      this.#next();
    });
  }

  onTraffic(listener: (entry: TrafficEntry) => void): Unsubscribe {
    this.#trafficListeners.add(listener);
    return () => this.#trafficListeners.delete(listener);
  }

  /** Rejects pending commands and stops listening. Does not close the transport. */
  dispose(): void {
    this.#fail('Client disposed');
    this.#subscriptions.forEach((unsubscribe) => unsubscribe());
  }

  #next(): void {
    if (this.#current) return;
    this.#current = this.#queue.shift();
    if (this.#current) this.#transmit(this.#current);
  }

  #transmit(job: Job): void {
    this.#buffer = '';
    job.late = false;
    this.#log('tx', job.command);
    this.#startTimer(timeoutFor(job.command), () => {
      job.late = true;
      this.#startTimer(GRACE_MS, () => this.#fail('Adapter stopped responding'));
    });
    this.#transport
      .write(this.#encoder.encode(`${job.command}\r`))
      .catch(() => this.#fail('Writing to the adapter failed'));
  }

  #receive(text: string): void {
    this.#log('rx', text);
    const job = this.#current;
    if (!job) return;
    this.#buffer += text;
    const prompt = this.#buffer.indexOf('>');
    if (prompt === -1) return;

    clearTimeout(this.#timer);
    if (job.late && !job.retried) {
      job.retried = true;
      this.#transmit(job);
      return;
    }
    const result: ElmResult = job.late
      ? { kind: 'error', error: 'TIMEOUT' }
      : parseResponse(job.command, this.#buffer.slice(0, prompt));
    this.#current = undefined;
    job.resolve(result);
    this.#next();
  }

  #fail(message: string): void {
    if (this.#failure) return;
    clearTimeout(this.#timer);
    this.#failure = new ConnectionLostError(message);
    const jobs = this.#current ? [this.#current, ...this.#queue] : [...this.#queue];
    this.#current = undefined;
    this.#queue.length = 0;
    for (const job of jobs) job.reject(this.#failure);
  }

  #startTimer(ms: number, callback: () => void): void {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(callback, ms);
  }

  #log(direction: TrafficEntry['direction'], text: string): void {
    const entry = { at: Date.now(), direction, text };
    this.#trafficListeners.forEach((listener) => listener(entry));
  }
}
