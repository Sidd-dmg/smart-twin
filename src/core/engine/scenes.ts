// Preset home scenes: a scene is just a list of device commands.
export interface Scene {
  id: string;
  name: string;
  icon: string;
  color: string;
  description: string;
  commands: [string, string, any?][];
}

const allLights = ['living.main', 'living.accent', 'kitchen.light', 'bathroom.light', 'bedroom.light', 'entrance.light', 'balcony.light'];
const off = (ids: string[]): [string, string][] => ids.map((i) => [i, 'turnOff']);

export const SCENES: Scene[] = [
  { id: 'welcome', name: 'Welcome Home', icon: 'house', color: '#f59e0b', description: 'Unlock, warm lights, fan on, blinds open.',
    commands: [['entrance.lock', 'unlock'], ['entrance.light', 'turnOn'], ['living.main', 'setBrightness', 85], ['living.accent', 'setColor', '#f59e0b'], ['living.accent', 'turnOn'], ['living.fan', 'turnOn'], ['living.blinds', 'setPosition', 100]] },
  { id: 'away', name: 'Away Mode', icon: 'shield', color: '#38bdf8', description: 'All lights & climate off, door locked, security armed.',
    commands: [...off(allLights), ['living.fan', 'turnOff'], ['bedroom.fan', 'turnOff'], ['bedroom.ac', 'turnOff'], ['living.tv', 'turnOff'], ['entrance.lock', 'lock'], ['living.blinds', 'setPosition', 20]] },
  { id: 'night', name: 'Good Night', icon: 'moon', color: '#818cf8', description: 'Lights off, bedroom AC 25 °C, curtains closed, door locked.',
    commands: [...off(allLights.filter((l) => l !== 'bedroom.light')), ['bedroom.light', 'setBrightness', 10], ['bedroom.ac', 'setTarget', 25], ['bedroom.curtains', 'setPosition', 0], ['living.blinds', 'setPosition', 0], ['entrance.lock', 'lock'], ['living.tv', 'turnOff']] },
  { id: 'movie', name: 'Movie Mode', icon: 'clapperboard', color: '#a855f7', description: 'Dim main light, purple ambience, blinds down.',
    commands: [['living.main', 'setBrightness', 12], ['living.accent', 'setColor', '#7c3aed'], ['living.accent', 'setBrightness', 40], ['living.blinds', 'setPosition', 0], ['living.tv', 'turnOn'], ['living.fan', 'setSpeed', 2]] },
  { id: 'party', name: 'Party Mode', icon: 'party-popper', color: '#ec4899', description: 'All lights up, colourful accents, fans on.',
    commands: [...allLights.map((l): [string, string] => [l, 'turnOn']), ['living.main', 'setBrightness', 100], ['living.accent', 'setColor', '#ec4899'], ['living.accent', 'setBrightness', 100], ['living.fan', 'setSpeed', 4], ['living.tv', 'turnOn']] },
  { id: 'eco', name: 'Energy Saving', icon: 'leaf', color: '#22c55e', description: 'Lights 40 %, AC 26 °C, idle loads off.',
    commands: [['living.main', 'setBrightness', 40], ['bedroom.light', 'setBrightness', 30], ['bedroom.ac', 'setTarget', 26], ['living.tv', 'turnOff'], ['utility.washer', 'turnOff'], ['bathroom.heater', 'turnOff'], ['balcony.light', 'turnOff']] },
  { id: 'vacation', name: 'Vacation Mode', icon: 'plane', color: '#14b8a6', description: 'Everything off, main water valve closed, door locked.',
    commands: [...off(allLights), ['living.fan', 'turnOff'], ['bedroom.fan', 'turnOff'], ['bedroom.ac', 'turnOff'], ['living.tv', 'turnOff'], ['bathroom.heater', 'turnOff'], ['utility.main_valve', 'close'], ['entrance.lock', 'lock'], ['living.blinds', 'setPosition', 0], ['bedroom.curtains', 'setPosition', 0]] },
];
