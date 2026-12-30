import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import type { RoomView } from '@freepotato/protocol';
import type { BackdropLook } from '../tv/backdrop.ts';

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
  /** Behind the game's lobby on the screen; the game's own screen sets it from then on. */
  lobbyBackdrop: BackdropLook;
}

/** Every game's part of the web app; the UI loads only when a room plays it. */
export const gameModules: Record<string, GameModule> = {
  quiz: {
    Screen: lazy(() => import('./quiz/QuizScreen.tsx')),
    Player: lazy(() => import('./quiz/QuizPlayer.tsx')),
    lobbyBackdrop: 'lights-bright',
  },
  'potato-news': {
    Screen: lazy(() => import('./potato-news/PotatoNewsScreen.tsx')),
    Player: lazy(() => import('./potato-news/PotatoNewsPlayer.tsx')),
    lobbyBackdrop: 'page-lobby',
  },
};
