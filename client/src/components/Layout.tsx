import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Navbar from './Navbar';

function Layout() {
  const { pathname } = useLocation();

  // Start each page at the top (mobile browsers keep the previous scroll position)
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className="min-h-[100dvh] bg-gray-50/70 pl-safe pr-safe">
      <Navbar />
      <main
        className="max-w-7xl mx-auto px-4 pt-5 md:px-6 md:py-8 animate-fade-in
                   pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-8"
      >
        <Outlet />
      </main>
    </div>
  );
}

export default Layout;
