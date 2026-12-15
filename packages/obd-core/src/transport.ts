export type Unsubscribe = () => void;

/** Raw byte channel to an ELM327 adapter. */
export interface Transport {
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  write(data: Uint8Array): Promise<void>;
  onData(listener: (chunk: Uint8Array) => void): Unsubscribe;
  onDisconnect(listener: () => void): Unsubscribe;
}
