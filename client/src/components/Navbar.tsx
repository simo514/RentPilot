import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Car, ClipboardList, LayoutDashboard, BarChart2, LogOut, Plus } from 'lucide-react';
import useAuthStore from '../store/authStore';

function Navbar() {
  const location = useLocation();
  const navigate = useNavigate();
  const { logout, user } = useAuthStore();

  const isActive = (path: string) =>
    location.pathname === path ||
    (path === '/rentals' && location.pathname.startsWith('/rental/'));

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const navItems = [
    { path: '/dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
    { path: '/rentals', label: 'Rentals', shortLabel: 'Rentals', icon: ClipboardList },
    { path: '/cars', label: 'Cars', shortLabel: 'Cars', icon: Car },
    { path: '/report', label: 'Report', shortLabel: 'Report', icon: BarChart2 },
  ];

  const initials = user?.username
    ? user.username.slice(0, 2).toUpperCase()
    : 'RP';

  const isNewRental = location.pathname === '/rentals/new';

  return (
    <>
      {/* Top bar */}
      <nav className="bg-white/90 backdrop-blur-md border-b border-gray-100 sticky top-0 z-40 pt-safe">
        <div className="max-w-7xl mx-auto px-4 md:px-6">
          <div className="flex items-center justify-between h-14 md:h-16">

            {/* Logo */}
            <Link to="/dashboard" className="flex items-center gap-2.5 shrink-0">
              <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-primary-500 shadow-sm">
                <Car className="h-4.5 w-4.5 text-white" strokeWidth={2.5} />
              </div>
              <span className="text-[17px] font-bold text-gray-900 tracking-tight">RentPilot</span>
            </Link>

            {/* Nav items (tablet / desktop) */}
            <div className="hidden md:flex items-center gap-1 h-full">
              {navItems.map(({ path, label, icon: Icon }) => (
                <Link
                  key={path}
                  to={path}
                  className={`relative flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium transition-all duration-150
                    ${isActive(path)
                      ? 'text-primary-700 bg-primary-50'
                      : 'text-gray-500 hover:text-gray-800 hover:bg-gray-50'
                    }`}
                >
                  <Icon className="h-4 w-4 shrink-0" strokeWidth={isActive(path) ? 2.5 : 2} />
                  {label}
                  {isActive(path) && (
                    <span className="absolute bottom-0 left-3 right-3 h-0.5 bg-primary-500 rounded-full" />
                  )}
                </Link>
              ))}
            </div>

            {/* User area */}
            <div className="flex items-center gap-2 md:gap-3">
              {user && (
                <div className="flex items-center gap-2.5">
                  <div className="flex items-center justify-center w-8 h-8 rounded-full bg-primary-100 text-primary-700 text-xs font-bold">
                    {initials}
                  </div>
                  <span className="text-sm font-medium text-gray-700 hidden sm:block">
                    {user.username}
                  </span>
                </div>
              )}
              <div className="w-px h-5 bg-gray-200" />
              <button
                onClick={handleLogout}
                title="Logout"
                aria-label="Logout"
                className="flex items-center gap-1.5 px-2.5 md:px-3 py-2 text-sm font-medium text-gray-500 hover:text-red-600 hover:bg-red-50 active:bg-red-50 rounded-lg transition-all duration-150"
              >
                <LogOut className="h-4 w-4" />
                <span className="hidden sm:block">Logout</span>
              </button>
            </div>

          </div>
        </div>
      </nav>

      {/* Bottom tab bar (phones) */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-gray-200 pb-safe pl-safe pr-safe"
        aria-label="Primary"
      >
        <div className="grid grid-cols-5 h-16">
          {navItems.slice(0, 2).map(({ path, shortLabel, icon: Icon }) => (
            <TabLink key={path} to={path} label={shortLabel} Icon={Icon} active={isActive(path)} />
          ))}

          {/* Center: New rental */}
          <Link
            to="/rentals/new"
            aria-label="New rental"
            className="flex flex-col items-center justify-center gap-0.5"
          >
            <span
              className={`flex items-center justify-center w-11 h-11 rounded-full shadow-md -mt-1 transition-transform active:scale-95
                ${isNewRental ? 'bg-primary-600' : 'bg-primary-500'}`}
            >
              <Plus className="h-6 w-6 text-white" strokeWidth={2.5} />
            </span>
          </Link>

          {navItems.slice(2).map(({ path, shortLabel, icon: Icon }) => (
            <TabLink key={path} to={path} label={shortLabel} Icon={Icon} active={isActive(path)} />
          ))}
        </div>
      </nav>
    </>
  );
}

function TabLink({
  to,
  label,
  Icon,
  active,
}: {
  to: string;
  label: string;
  Icon: typeof Car;
  active: boolean;
}) {
  return (
    <Link
      to={to}
      className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors
        ${active ? 'text-primary-600' : 'text-gray-400 active:text-gray-600'}`}
    >
      <Icon className="h-[22px] w-[22px]" strokeWidth={active ? 2.5 : 2} />
      {label}
    </Link>
  );
}

export default Navbar;
