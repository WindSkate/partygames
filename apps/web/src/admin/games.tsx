import { Link, NavLink, Outlet } from 'react-router';
import { card } from './ui.ts';

/** A part of a game's admin, at `/admin/<game id>/<path>`. */
export interface AdminSection {
  path: string;
  title: string;
  description: string;
}

/**
 * Games with something to manage (and the site's own parts, like the
 * mascot). Each owns its content and its admin pages; this list only
 * connects them to the panel's navigation.
 */
export interface AdminGame {
  id: string;
  title: string;
  sections: AdminSection[];
}

export const quizAdminGame: AdminGame = {
  id: 'quiz',
  title: 'Квиз',
  sections: [
    {
      path: 'packs',
      title: 'Наборы вопросов',
      description: 'Вопросы с картинками и звуками. Капитан выбирает набор в лобби.',
    },
  ],
};

export const newsAdminGame: AdminGame = {
  id: 'potato-news',
  title: 'Потато ньюз',
  sections: [
    {
      path: 'questions',
      title: 'Вопросы интервью',
      description: 'Из ответов на них игроки собирают заголовки.',
    },
    {
      path: 'rubrics',
      title: 'Рубрики',
      description: 'Раздел газеты в каждом раунде и начало заголовка.',
    },
    {
      path: 'reserve',
      title: 'Запасные слова',
      description: 'Добирают руку, когда игроки ответили коротко.',
    },
    {
      path: 'tutorial',
      title: 'Обучение',
      description: 'Правила вслух в первой игре: тексты, голос сайта или своя запись.',
    },
  ],
};

export const musicAdmin: AdminGame = {
  id: 'music',
  title: 'Музыка',
  sections: [
    {
      path: 'tracks',
      title: 'Треки',
      description: 'Фоновая музыка экрана для всех игр: лобби и игра, и где она играет.',
    },
  ],
};

export const mascotAdmin: AdminGame = {
  id: 'mascot',
  title: 'Маскот',
  sections: [
    {
      path: 'phrases',
      title: 'Фразы',
      description: 'Что маскот время от времени говорит в лобби.',
    },
  ],
};

export const adminGames: AdminGame[] = [quizAdminGame, newsAdminGame, musicAdmin, mascotAdmin];

/** `/admin`: every game and its sections. */
export function AdminHome() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-3xl font-bold">Разделы</h1>
        <p className="mt-1 text-ink/70">
          У каждой игры свои материалы и настройки; музыка и маскот общие для всего сайта.
        </p>
      </div>
      <ul className="grid gap-4 sm:grid-cols-2" aria-label="Разделы">
        {adminGames.map((game) => (
          <li key={game.id} className={`${card} flex flex-col gap-4`}>
            <h2 className="font-display text-2xl font-bold">{game.title}</h2>
            <ul className="flex flex-col gap-3">
              {game.sections.map((section) => (
                <li key={section.path}>
                  <Link
                    to={`/admin/${game.id}/${section.path}`}
                    className="font-display text-lg font-bold text-ultra underline-offset-4 hover:underline"
                  >
                    {section.title}
                  </Link>
                  <p className="text-sm text-ink/70">{section.description}</p>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Frame of one game's admin pages: breadcrumbs and a tab per section. */
export function GameAdminLayout({ game }: { game: AdminGame }) {
  const tab = ({ isActive }: { isActive: boolean }) =>
    `rounded-full px-4 py-1.5 text-sm font-semibold outline-none focus-visible:ring-4 focus-visible:ring-radish/60 ${
      isActive ? 'bg-ink text-chalk' : 'text-ink/70 hover:bg-ink/10 hover:text-ink'
    }`;
  return (
    <div className="flex flex-col gap-6">
      <nav className="flex flex-wrap items-center gap-3" aria-label={`Разделы: ${game.title}`}>
        <Link to="/admin" className="text-sm text-ink/60 underline-offset-4 hover:underline">
          Разделы
        </Link>
        <span className="text-ink/40" aria-hidden="true">
          /
        </span>
        <span className="font-display font-bold">{game.title}</span>
        <span className="flex-1" />
        <div className="flex gap-1 rounded-full bg-ink/5 p-1">
          {game.sections.map((section) => (
            <NavLink key={section.path} to={`/admin/${game.id}/${section.path}`} className={tab}>
              {section.title}
            </NavLink>
          ))}
        </div>
      </nav>
      <Outlet />
    </div>
  );
}
