import { createBrowserRouter } from 'react-router';
import { Layout } from '../components/Layout.tsx';
import { AboutPage } from '../pages/AboutPage.tsx';
import { GamePage } from '../pages/GamePage.tsx';
import { HomePage } from '../pages/HomePage.tsx';
import { NotFoundPage } from '../pages/NotFoundPage.tsx';

export const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: '/', element: <HomePage /> },
      { path: '/game/:gameId', element: <GamePage /> },
      { path: '/about', element: <AboutPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
