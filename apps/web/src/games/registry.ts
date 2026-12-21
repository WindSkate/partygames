import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import type { RoomView } from '@freepotato/protocol';

export interface GameScreenProps {
  room: RoomView;
  view: unknown;
}

export interface GamePlayerProps {
  room: RoomView;
  view: unknown;
  playerId: string;
  sendInput: (payload: unknown) => void;
}

interface GameModule {
  Screen: LazyExoticComponent<ComponentType<GameScreenProps>>;
  Player: LazyExoticComponent<ComponentType<GamePlayerProps>>;
}

/** UI of every game, loaded only when a room plays it. */
export const gameModules: Record<string, GameModule> = {
  quiz: {
    Screen: lazy(() => import('./quiz/QuizScreen.tsx')),
    Player: lazy(() => import('./quiz/QuizPlayer.tsx')),
  },
  'potato-news': {
    Screen: lazy(() => import('./potato-news/PotatoNewsScreen.tsx')),
    Player: lazy(() => import('./potato-news/PotatoNewsPlayer.tsx')),
  },
};
