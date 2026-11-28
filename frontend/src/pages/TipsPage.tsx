import React, { useEffect } from 'react';
import { TipsSection } from '../components/TipsSection';

const TipsPage: React.FC = () => {
  useEffect(() => {
    const prev = document.title;
    document.title = 'Precious Metal Investment Tips & Guides | MetalPrices.Online';
    return () => {
      document.title = prev;
    };
  }, []);

  return (
    <main className="dashboard-grid">
      <TipsSection />
    </main>
  );
};

export default TipsPage;
