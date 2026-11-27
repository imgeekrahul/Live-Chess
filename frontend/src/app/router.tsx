import { createBrowserRouter } from 'react-router';
import { AdminRoute } from './AdminRoute.tsx';
import { Layout } from '../components/Layout.tsx';
import { AboutPage } from '../pages/AboutPage.tsx';
import { GamePage } from '../pages/GamePage.tsx';
import { MatchesPage } from '../pages/MatchesPage.tsx';
import { MatchPage } from '../pages/MatchPage.tsx';
import { NotFoundPage } from '../pages/NotFoundPage.tsx';
import { RoundPage } from '../pages/RoundPage.tsx';

export const router = createBrowserRouter([
  {
    path: '/admin/*',
    element: <AdminRoute />,
  },
  {
    element: <Layout />,
    children: [
      { path: '/', element: <MatchesPage /> },
      { path: '/match/:matchId', element: <MatchPage /> },
      { path: '/game/:gameId', element: <GamePage /> },
      { path: '/round/:roundId', element: <RoundPage /> },
      { path: '/about', element: <AboutPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
