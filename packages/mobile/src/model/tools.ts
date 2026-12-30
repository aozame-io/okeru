/** What the tools of Apple and Android say of the devices that are there. */
import {
  array,
  boolean,
  type InferOutput,
  object,
  optional,
  record,
  unknown as anything,
} from 'valibot';

import { text } from '../../../core/src/model/text';
import { Target } from './names';

const State = text('State', { min: 1, max: 100 });

/** One of an iPhone or iPad. */
const Simulator = object({
  udid: Target,
  name: Target,
  state: State,
  isAvailable: boolean(),
});
export type Simulator = InferOutput<typeof Simulator>;

/** `simctl list devices available --json`: the simulators, by the system they have. */
export const Simulators = object({
  devices: record(text('Runtime', { min: 1, max: 300 }), array(Simulator)),
});

/** A real iPhone or iPad. What is `optional` is missing in some of the phones that `devicectl` once saw. */
export const Phone = object({
  identifier: Target,
  hardwareProperties: object({
    udid: Target,
    /** `iPhone` or `iPad`. Watches and others are listed too. */
    deviceType: State,
    /** `physical` or `simulated`. */
    reality: optional(State),
  }),
  deviceProperties: object({ name: Target, developerModeStatus: optional(State) }),
  connectionProperties: optional(
    object({ pairingState: optional(State), tunnelState: optional(State) }),
  ),
});
export type Phone = InferOutput<typeof Phone>;

/** `devicectl list devices --json-output`. Each is looked at by itself, so that a strange one does not hide the others. */
export const Phones = object({ result: object({ devices: array(anything()) }) });
