import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, Route, Routes } from 'react-router';
import type { AdminSession } from '@freepotato/protocol';
import { Potato } from '../ui/Potato.tsx';
import { Wordmark } from '../ui/Wordmark.tsx';
import { adminErrorMessage, getSession, login, logout, setUnauthorizedHandler } from './api.ts';
import {
  AdminHome,
  GameAdminLayout,
  mascotAdmin,
  musicAdmin,
  newsAdminGame,
  quizAdminGame,
} from './games.tsx';
import { PhraseList } from './mascot/PhraseList.tsx';
import { MusicList } from './music/MusicList.tsx';
import { QuestionList } from './potato-news/QuestionList.tsx';
import { ReserveWords } from './potato-news/ReserveWords.tsx';
import { RubricList } from './potato-news/RubricList.tsx';
import { TutorialList } from './potato-news/TutorialList.tsx';
import { PackEditor } from './quiz/PackEditor.tsx';
import { PackList } from './quiz/PackList.tsx';
import { field, primaryButton, secondaryButton } from './ui.ts';

type SessionState = { status: 'loading' } | { status: 'error'; message: string } | AdminSession;

/** Admin panel (`/admin`): content of each game. A regular responsive page. */
export default function AdminApp() {
  const [session, setSession] = useState<SessionState>({ status: 'loading' });

  const load = useCallback(() => {
    getSession()
      .then(setSession)
      .catch((error: unknown) =>
        setSession({ status: 'error', message: adminErrorMessage(error) }),
      );
  }, []);

  useEffect(() => {
    load();
    setUnauthorizedHandler(() => setSession({ enabled: true, authenticated: false }));
    document.title = 'Админка — freepotato';
  }, [load]);

  const signOut = async () => {
    await logout().catch(() => {});
    setSession({ enabled: true, authenticated: false });
  };

  let content: ReactNode;
  if ('status' in session) {
    content =
      session.status === 'loading' ? (
        <p className="text-ink/60">Загрузка…</p>
      ) : (
        <Notice title="Сервер недоступен">
          <p>{session.message}</p>
          <button type="button" className={`${secondaryButton} mt-4`} onClick={load}>
            Повторить
          </button>
        </Notice>
      );
  } else if (!session.enabled) {
    content = (
      <Notice title="Админка выключена">
        <p>
          Задайте пароль в переменной окружения <code className="font-mono">ADMIN_PASSWORD</code>{' '}
          (файл <code className="font-mono">.env</code>) и перезапустите сервер.
        </p>
      </Notice>
    );
  } else if (!session.authenticated) {
    content = <LoginForm onLogin={setSession} />;
  } else {
    content = (
      <Routes>
        <Route index element={<AdminHome />} />
        <Route path="quiz" element={<GameAdminLayout game={quizAdminGame} />}>
          <Route path="packs" element={<PackList />} />
          <Route path="packs/:id" element={<PackEditor />} />
          {/* The music used to be the quiz's; old links land on the shared page. */}
          <Route path="music" element={<Navigate to="/admin/music/tracks" replace />} />
          <Route path="*" element={<Navigate to="packs" replace />} />
          <Route index element={<Navigate to="packs" replace />} />
        </Route>
        <Route path="potato-news" element={<GameAdminLayout game={newsAdminGame} />}>
          <Route path="questions" element={<QuestionList />} />
          <Route path="rubrics" element={<RubricList />} />
          <Route path="reserve" element={<ReserveWords />} />
          <Route path="tutorial" element={<TutorialList />} />
          <Route path="*" element={<Navigate to="questions" replace />} />
          <Route index element={<Navigate to="questions" replace />} />
        </Route>
        <Route path="music" element={<GameAdminLayout game={musicAdmin} />}>
          <Route path="tracks" element={<MusicList />} />
          <Route path="*" element={<Navigate to="tracks" replace />} />
          <Route index element={<Navigate to="tracks" replace />} />
        </Route>
        <Route path="mascot" element={<GameAdminLayout game={mascotAdmin} />}>
          <Route path="phrases" element={<PhraseList />} />
          <Route path="*" element={<Navigate to="phrases" replace />} />
          <Route index element={<Navigate to="phrases" replace />} />
        </Route>
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
    );
  }

  const signedIn = !('status' in session) && session.authenticated;
  return (
    <div className="flex min-h-full flex-col bg-chalk text-ink">
      <header className="bg-ultra text-chalk">
        <div className="mx-auto flex max-w-5xl items-center gap-4 px-5 py-3">
          <Link
            to="/admin"
            className="flex items-baseline gap-3 outline-none focus-visible:ring-4 focus-visible:ring-radish"
          >
            <Wordmark className="text-xl text-chalk" />
            <span className="font-display text-sm font-bold text-butter">админка</span>
          </Link>
          <span className="flex-1" />
          <Link to="/" className="text-sm text-chalk/80 underline-offset-4 hover:underline">
            На главную
          </Link>
          {signedIn && (
            <button
              type="button"
              className="rounded-full border-2 border-chalk/40 px-4 py-1 text-sm font-semibold hover:border-chalk"
              onClick={() => void signOut()}
            >
              Выйти
            </button>
          )}
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-8">{content}</main>
    </div>
  );
}

function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="max-w-lg">
      <h1 className="font-display text-2xl font-bold">{title}</h1>
      <div className="mt-3 text-ink/80">{children}</div>
    </section>
  );
}

function LoginForm({ onLogin }: { onLogin: (session: AdminSession) => void }) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onLogin(await login(password));
    } catch (failure) {
      setError(adminErrorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="relative mx-auto mt-6 max-w-sm">
      <Potato className="pointer-events-none absolute -top-16 -right-20 w-36 rotate-12" />
      <form
        className="relative flex flex-col gap-4 rounded-3xl border-4 border-ink bg-white p-7 shadow-[0_6px_0_var(--color-ink)]"
        onSubmit={(event) => void submit(event)}
      >
        <h1 className="font-display text-2xl font-bold">Вход в админку</h1>
        <label className="flex flex-col gap-2">
          <span className="font-semibold">Пароль</span>
          <input
            type="password"
            className={field}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            autoFocus
          />
        </label>
        {error && (
          <p role="alert" className="font-semibold text-radish">
            {error}
          </p>
        )}
        <button type="submit" className={primaryButton} disabled={busy || password === ''}>
          Войти
        </button>
      </form>
    </section>
  );
}
