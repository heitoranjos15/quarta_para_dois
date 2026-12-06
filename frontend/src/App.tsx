import { Routes, Route } from 'react-router-dom';
import { CurrentWeekRedirect } from './pages/CurrentWeekRedirect';
import { ScoreboardPage } from './pages/ScoreboardPage';
import { GamePage } from './pages/GamePage';

function App() {
  return (
    <Routes>
      <Route path="/" element={<CurrentWeekRedirect />} />
      <Route path="/season/:season" element={<CurrentWeekRedirect />} />
      <Route path="/season/:season/week/:week" element={<ScoreboardPage />} />
      <Route path="/game/:gameId" element={<GamePage />} />
    </Routes>
  );
}

export default App;
