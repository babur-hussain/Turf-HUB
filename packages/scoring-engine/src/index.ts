import { defaultPackRegistry } from './core/registry';
import { cricketPack } from './packs/cricket/cricket.pack';
import { footballPack } from './packs/football/football.pack';
import { basketballPack } from './packs/basketball/basketball.pack';
import { kabaddiPack } from './packs/kabaddi/kabaddi.pack';
import { hockeyPack } from './packs/hockey/hockey.pack';
import { customPointsPack } from './packs/custom-points/custom-points.pack';
import {
  badmintonPack,
  tableTennisPack,
  pickleballPack,
  tennisPack,
  padelPack,
  volleyballPack,
} from './packs/racket-net/racket-net.pack';

defaultPackRegistry.register(cricketPack);
defaultPackRegistry.register(footballPack);
defaultPackRegistry.register(basketballPack);
defaultPackRegistry.register(kabaddiPack);
defaultPackRegistry.register(hockeyPack);
defaultPackRegistry.register(customPointsPack);
defaultPackRegistry.register(badmintonPack);
defaultPackRegistry.register(tableTennisPack);
defaultPackRegistry.register(pickleballPack);
defaultPackRegistry.register(tennisPack);
defaultPackRegistry.register(padelPack);
defaultPackRegistry.register(volleyballPack);

export * from './core/errors';
export * from './core/types';
export * from './core/legal-actions';
export * from './core/pack';
export * from './core/stats';
export * from './core/catalogue';
export * from './core/registry';
export * from './core/replay';
export * from './core/highlights';
export * from './packs/cricket/cricket.pack';
export * from './packs/goal-sport/goal-sport.pack';
export * from './packs/football/football.pack';
export * from './packs/basketball/basketball.pack';
export * from './packs/kabaddi/kabaddi.pack';
export * from './packs/hockey/hockey.pack';
export * from './packs/custom-points/custom-points.pack';
export * from './packs/racket-net/racket-net.pack';
