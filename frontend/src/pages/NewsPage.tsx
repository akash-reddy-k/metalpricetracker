import React, { useEffect } from 'react';
import { WeeklyReports } from '../components/WeeklyReports';

const NewsPage: React.FC = () => {
  useEffect(() => {
    const prev = document.title;
    document.title = 'Weekly Precious Metals Market News | MetalPrices.Online';
    return () => {
      document.title = prev;
    };
  }, []);

  return (
    <main className="dashboard-grid">
      <WeeklyReports />
    </main>
  );
};

export default NewsPage;
