/** What the tools of Apple and Android say of the devices that are there. */
import { array, boolean, type InferOutput, object, record } from 'valibot';

import { text } from '../../../core/src/model/text';
import { Target } from './names';

/** One of an iPhone or iPad. */
const Simulator = object({
  udid: Target,
  name: Target,
  state: text('State', { min: 1, max: 100 }),
  isAvailable: boolean(),
});
export type Simulator = InferOutput<typeof Simulator>;

/** `simctl list devices available --json`: the simulators, by the system they have. */
export const Simulators = object({
  devices: record(text('Runtime', { min: 1, max: 300 }), array(Simulator)),
});
