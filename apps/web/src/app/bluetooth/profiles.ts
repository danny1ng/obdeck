export interface AdapterProfile {
  readonly name: string;
  readonly service: string;
  readonly notify: string;
  readonly write: string;
}

export interface CharacteristicInfo {
  readonly uuid: string;
  readonly properties: readonly string[];
}

export interface ServiceInfo {
  readonly uuid: string;
  readonly characteristics: readonly CharacteristicInfo[];
}

/** Expands a 16-bit UUID to the 128-bit form used by Web Bluetooth. */
const uuid16 = (short: string) => `0000${short}-0000-1000-8000-00805f9b34fb`;

/**
 * Known ELM327 channels. Web Bluetooth only exposes services listed here, and the
 * app only ever writes to the `write` characteristic of a matching profile.
 */
export const PROFILES: readonly AdapterProfile[] = [
  {
    name: '18F0',
    service: uuid16('18f0'),
    notify: uuid16('2af0'),
    write: uuid16('2af1'),
  },
  {
    name: 'FFF0',
    service: uuid16('fff0'),
    notify: uuid16('fff1'),
    write: uuid16('fff2'),
  },
  {
    name: 'FFE0',
    service: uuid16('ffe0'),
    notify: uuid16('ffe1'),
    write: uuid16('ffe1'),
  },
];

/** Finds a profile whose characteristics exist and have the expected properties. */
export function matchProfile(
  services: readonly ServiceInfo[],
): AdapterProfile | undefined {
  return PROFILES.find((profile) => {
    const service = services.find(({ uuid }) => uuid === profile.service);
    const propertiesOf = (uuid: string) =>
      service?.characteristics.find((item) => item.uuid === uuid)?.properties ?? [];
    const notify = propertiesOf(profile.notify);
    const write = propertiesOf(profile.write);
    return (
      (notify.includes('notify') || notify.includes('indicate')) &&
      (write.includes('write') || write.includes('writeWithoutResponse'))
    );
  });
}
