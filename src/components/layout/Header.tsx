import { useMemo, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { 
  Search, Menu, User, LogOut, ChevronDown, Settings, Sun, Moon
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { LanguageSwitcher } from '../LanguageSwitcher';
import NotificationBell from '../NotificationBell';
import MoneyVisibilityToggle from './MoneyVisibilityToggle';
import { useTranslation } from 'react-i18next';
import { navigationItems, quickActions } from '../../lib/mobileMenuConfig';
import { useTheme } from '../../context/useTheme';
import { BranchSelector } from '../branches/BranchSelector';
import { ACADEMY_BRAND } from '../../branding/catalog';

export default function Header() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { resolved, toggle } = useTheme();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileAccountOpen, setMobileAccountOpen] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const roleLabel = (() => {
    if (!user?.role) return t('common.account');
    const key = `auth.${user.role}`;
    const translated = t(key);
    return translated === key ? user.role : translated;
  })();


  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const filteredNavigationItems = useMemo(
    () => navigationItems.filter(item => (user?.role ? item.roles.includes(user.role) : false)),
    [user?.role]
  );

  const filteredQuickActions = useMemo(
    () => quickActions.filter(item => (user?.role ? item.roles.includes(user.role) : false)),
    [user?.role]
  );



  return (
    <>
      {/* Mobile Header - Static Design */}
      {/* Mobile Header - Optimized Layout */}
      <header className="border-b border-gray-700 bg-gray-900 md:hidden">
        <div className="flex min-h-14 items-center justify-between gap-2 px-3 py-2">
        {/* Left: Menu Button */}
        <button
          onClick={() => {
            setMobileMenuOpen(!mobileMenuOpen);
            setMobileAccountOpen(false);
          }}
          className="p-2 text-gray-300 hover:text-white hover:bg-gray-800 rounded-lg transition-colors"
        >
          <Menu className="w-6 h-6" />
        </button>

        {/* Center: Logo and Title - Clickeable */}
        <button
          onClick={() => navigate('/dashboard')}
          className="min-w-0 flex-1 text-left transition-opacity hover:opacity-80"
        >
          <h1 className="truncate text-lg font-bold text-white">{ACADEMY_BRAND.name}</h1>
        </button>

        {/* Right: Theme toggle + User Avatar */}
        <div className="flex shrink-0 items-center gap-1">
          {/* Theme Toggle (mobile) — sits next to the avatar so the
              announcement coach-mark can anchor to it on small screens. */}
          <button
            type="button"
            data-theme-toggle="true"
            onClick={toggle}
            className="p-2 text-gray-300 hover:text-white hover:bg-gray-800 rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-red-500/50"
            aria-label={resolved === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={resolved === 'dark' ? 'Light theme' : 'Dark theme'}
          >
            {resolved === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>
          <div className="relative">
            <button
              onClick={() => {
                setMobileAccountOpen(!mobileAccountOpen);
                setMobileMenuOpen(false);
              }}
              className="w-8 h-8 rounded-full bg-gray-700 flex items-center justify-center overflow-hidden border border-gray-600"
              aria-label={t('common.account')}
            >
              {user?.avatar_url ? (
                <img src={user.avatar_url} alt={user?.name || 'User'} className="w-8 h-8 rounded-full object-cover" />
              ) : (
                <User className="w-4 h-4 text-gray-300" />
              )}
            </button>
          </div>
        </div>
        </div>
        {user?.role !== 'student' && (
          <div className="px-3 pb-2">
            <BranchSelector compact className="min-h-10 w-full" />
          </div>
        )}
      </header>

      {mobileAccountOpen && (
        <>
          <div
            className="fixed inset-0 z-[65] md:hidden"
            onClick={() => setMobileAccountOpen(false)}
          />
          <div className="fixed top-14 right-4 w-56 bg-gray-800 border border-gray-700 rounded-xl shadow-2xl z-[66] py-2 md:hidden">
            <div className="px-4 py-3 border-b border-gray-700 mb-2">
              <p className="text-sm text-white font-medium truncate">{user?.name || 'User'}</p>
              <p className="text-xs text-gray-400 truncate">{user?.email || ''}</p>
            </div>

            <button
              onClick={() => {
                navigate('/profile');
                setMobileAccountOpen(false);
              }}
              className="w-full px-4 py-2 text-left text-sm text-gray-300 hover:bg-gray-700 hover:text-white flex items-center gap-2 transition-colors"
            >
              <User className="w-4 h-4" />
              {t('nav.profile')}
            </button>

            <button
              onClick={() => {
                navigate('/settings');
                setMobileAccountOpen(false);
              }}
              className="w-full px-4 py-2 text-left text-sm text-gray-300 hover:bg-gray-700 hover:text-white flex items-center gap-2 transition-colors"
            >
              <Settings className="w-4 h-4" />
              {t('nav.settings')}
            </button>

            <MoneyVisibilityToggle variant="mobile" />

            <div className="border-t border-gray-700 my-2 pt-2">
              <button
                onClick={() => {
                  handleLogout();
                  setMobileAccountOpen(false);
                }}
                className="w-full px-4 py-2 text-left text-sm text-red-400 hover:bg-red-900/20 hover:text-red-300 flex items-center gap-2 transition-colors"
              >
                <LogOut className="w-4 h-4" />
                {t('auth.logout')}
              </button>
            </div>
          </div>
        </>
      )}

      {/* Mobile Slide Menu - Improved */}
      <div className={`fixed inset-0 z-[70] md:hidden transition-all duration-300 ${
        mobileMenuOpen ? 'pointer-events-auto' : 'pointer-events-none'
      }`}>
        {/* Backdrop */}
        <div 
          className={`absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity duration-300 ${
            mobileMenuOpen ? 'opacity-100' : 'opacity-0'
          }`}
          onClick={() => setMobileMenuOpen(false)}
        />
        
        {/* Menu Panel */}
        <div className={`absolute left-0 top-0 h-full w-80 bg-gray-900/95 backdrop-blur-xl shadow-2xl transition-transform duration-300 flex flex-col ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}>
          {/* User Profile Section - Enhanced */}
          <div className="p-6 bg-gradient-to-br from-primary/20 to-secondary/20 border-b border-base-300">
            <div className="flex items-center gap-4">
              <div className="avatar">
                <div className="w-16 h-16 rounded-2xl ring-2 ring-primary/30 ring-offset-2 ring-offset-base-100">
                  {user?.avatar_url ? (
                    <img src={user.avatar_url} alt={user.name} className="rounded-2xl" />
                  ) : (
                    <div className="bg-gradient-to-br from-primary to-secondary flex items-center justify-center rounded-2xl">
                      <User className="w-8 h-8 text-white" />
                    </div>
                  )}
                </div>
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="font-bold text-base-content text-lg truncate">{user?.name || 'User'}</h3>
                <div className="badge badge-primary badge-sm mt-1">{roleLabel}</div>
              </div>
            </div>
          </div>

          {/* Search Bar - Fixed Alignment */}
          <div className="p-4 border-b border-gray-700">
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Search className="h-5 w-5 text-gray-400" />
              </div>
              <input
                type="text"
                placeholder={t('common.searchPlaceholder')}
                className="w-full pl-10 pr-4 py-3 bg-gray-800 border border-gray-700 rounded-lg text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          </div>

          {/* Menu Items - Fixed Alignment */}
          <div className="flex-1 overflow-y-auto">
            <div className="p-4 space-y-6">
              {/* Navigation */}
              <div>
                <h3 className="text-sm font-semibold text-white mb-3">{t('common.navigation')}</h3>
                <div className="space-y-2">
                  {filteredNavigationItems.map((item) => {
                    const Icon = item.icon;
                    const targetHref = item.getHref ? item.getHref(user?.role) : item.href;
                    if (!targetHref) return null;
                    return (
                      <button
                        key={item.id}
                        onClick={() => {
                          navigate(targetHref);
                          setMobileMenuOpen(false);
                        }}
                        className="flex items-center w-full p-3 text-left text-gray-200 hover:bg-gray-800 rounded-lg transition-colors"
                      >
                        <Icon className={cn('w-5 h-5 mr-3 flex-shrink-0', item.color)} />
                        <span>{t(item.nameKey)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quick Actions */}
              <div>
                <h3 className="text-sm font-semibold text-white mb-3">{t('dashboard.quickActions.title')}</h3>
                <div className="space-y-2">
                  {filteredQuickActions.map((action) => {
                    const Icon = action.icon;
                    const targetHref = action.getHref ? action.getHref(user?.role) : action.href;
                    if (!targetHref) return null;
                    return (
                      <button
                        key={action.id}
                        onClick={() => {
                          navigate(targetHref);
                          setMobileMenuOpen(false);
                        }}
                        className="flex items-center w-full p-3 text-left text-gray-200 hover:bg-gray-800 rounded-lg transition-colors"
                      >
                        <Icon className={cn('w-5 h-5 mr-3 flex-shrink-0', action.color ?? 'text-blue-400')} />
                        <span>{t(action.labelKey)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              
              {/* Account */}
              <div>
                <h3 className="text-sm font-semibold text-white mb-3">{t('common.account')}</h3>
                <div className="space-y-2">
                  <button 
                    onClick={() => { navigate('/profile'); setMobileMenuOpen(false); }}
                    className="flex items-center w-full p-3 text-left text-gray-200 hover:bg-gray-800 rounded-lg transition-colors"
                  >
                    <User className="w-5 h-5 text-gray-400 mr-3 flex-shrink-0" />
                    <span>{t('nav.profile')}</span>
                  </button>
                  <button
                    onClick={() => { navigate('/settings'); setMobileMenuOpen(false); }}
                    className="flex items-center w-full p-3 text-left text-gray-200 hover:bg-gray-800 rounded-lg transition-colors"
                  >
                    <Settings className="w-5 h-5 text-gray-400 mr-3 flex-shrink-0" />
                    <span>{t('nav.settings')}</span>
                  </button>
                  <MoneyVisibilityToggle
                    variant="mobile"
                    className="flex items-center w-full p-3 text-left text-gray-200 hover:bg-gray-800 rounded-lg transition-colors gap-3"
                  />
                  <button 
                    onClick={() => { handleLogout(); setMobileMenuOpen(false); }}
                    className="flex items-center w-full p-3 text-left text-red-400 hover:bg-red-900/20 rounded-lg transition-colors"
                  >
                    <LogOut className="w-5 h-5 mr-3 flex-shrink-0" />
                    <span>{t('auth.logout')}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>


        </div>
      </div>


      {/* Desktop Header */}
      <header className="hidden md:flex h-16 bg-gray-800/95 backdrop-blur-lg border-b border-gray-700/50 items-center px-6 ml-64">
        <div className="flex-1 flex items-center gap-4">
          {user?.role !== 'student' && <BranchSelector className="max-w-64" />}
          {/* Unified search / command palette launcher */}
          <button
            type="button"
            onClick={() => {
              const evt = new KeyboardEvent('keydown', {
                key: 'k', ctrlKey: true, metaKey: true, bubbles: true,
              });
              window.dispatchEvent(evt);
            }}
            className="group w-full max-w-md inline-flex items-center gap-3 pl-3 pr-2 py-2 rounded-lg bg-gray-700/60 hover:bg-gray-700 border border-gray-600/60 hover:border-red-500/40 transition-all text-sm text-gray-300"
            aria-label={t('common.commandPalette', 'Command palette')}
            title={t('common.commandPalette', 'Command palette')}
          >
            <Search className="h-4 w-4 text-gray-400 group-hover:text-red-400 transition-colors" />
            <span className="flex-1 text-left text-gray-400 group-hover:text-gray-200 transition-colors">
              {t('common.searchPlaceholder')}
            </span>
            <span className="hidden lg:inline-flex items-center gap-0.5 ml-2">
              <kbd className="px-1 py-0.5 text-[10px] font-mono rounded bg-gray-800 border border-gray-600">⌘</kbd>
              <kbd className="px-1 py-0.5 text-[10px] font-mono rounded bg-gray-800 border border-gray-600">K</kbd>
            </span>
          </button>
        </div>

        <div className="flex items-center gap-3">
          {/* Theme Toggle */}
          <button
            type="button"
            data-theme-toggle="true"
            onClick={toggle}
            className="p-2 text-gray-300 hover:text-white hover:bg-gray-700/60 rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-red-500/50"
            aria-label={
              resolved === 'dark'
                ? t('common.switchToLightTheme', 'Switch to light theme')
                : t('common.switchToDarkTheme', 'Switch to dark theme')
            }
            title={
              resolved === 'dark'
                ? t('common.lightTheme', 'Light theme')
                : t('common.darkTheme', 'Dark theme')
            }
          >
            {resolved === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>

          {/* Money Visibility Toggle (admin/instructor) */}
          <MoneyVisibilityToggle />

          {/* Notification Bell */}
          <NotificationBell />
          
          {/* Language Switcher */}
          <LanguageSwitcher />
          
          {/* User Dropdown */}
          <div className="relative">
            <button 
              onClick={() => setDropdownOpen(!dropdownOpen)}
              className="flex items-center gap-3 hover:bg-gray-700/50 p-2 rounded-lg transition-colors focus:outline-none"
            >
              <div className="avatar">
                <div className="w-8 h-8 rounded-full ring-2 ring-gray-700 overflow-hidden">
                  {user?.avatar_url ? (
                    <img src={user.avatar_url} alt={user.name} className="w-full h-full object-cover" />
                  ) : (
                    <div className="bg-gray-600 flex items-center justify-center w-full h-full">
                      <User className="w-4 h-4 text-gray-300" />
                    </div>
                  )}
                </div>
              </div>
              <div className="hidden md:block text-left min-w-0 max-w-[12rem]">
                <p className="text-sm font-semibold text-gray-200 leading-none truncate">{user?.name || 'User'}</p>
                <p className="text-xs text-gray-400 capitalize mt-1 truncate">{user?.role || 'Member'}</p>
              </div>
              <ChevronDown className={`w-4 h-4 text-gray-400 transition-transform duration-200 ${dropdownOpen ? 'rotate-180' : ''}`} />
            </button>

            {/* Dropdown Menu */}
            {dropdownOpen && (
              <>
                <div 
                  className="fixed inset-0 z-40" 
                  onClick={() => setDropdownOpen(false)}
                />
                <div className="absolute right-0 mt-2 w-56 bg-gray-800 border border-gray-700 rounded-xl shadow-xl z-50 py-2 animate-in fade-in zoom-in-95 duration-200">
                  <div className="px-4 py-3 border-b border-gray-700 mb-2">
                    <p className="text-sm text-white font-medium truncate">{user?.name}</p>
                    <p className="text-xs text-gray-400 truncate">{user?.email}</p>
                  </div>
                  
                  <button
                    onClick={() => { navigate('/profile'); setDropdownOpen(false); }}
                    className="w-full px-4 py-2 text-left text-sm text-gray-300 hover:bg-gray-700 hover:text-white flex items-center gap-2 transition-colors"
                  >
                    <User className="w-4 h-4" />
                    {t('nav.profile')}
                  </button>

                  <button
                    onClick={() => { navigate('/settings'); setDropdownOpen(false); }}
                    className="w-full px-4 py-2 text-left text-sm text-gray-300 hover:bg-gray-700 hover:text-white flex items-center gap-2 transition-colors"
                  >
                    <Settings className="w-4 h-4" />
                    {t('nav.settings')}
                  </button>

                  <div className="border-t border-gray-700 my-2 pt-2">
                    <button
                      onClick={() => { handleLogout(); setDropdownOpen(false); }}
                      className="w-full px-4 py-2 text-left text-sm text-red-400 hover:bg-red-900/20 hover:text-red-300 flex items-center gap-2 transition-colors"
                    >
                      <LogOut className="w-4 h-4" />
                      {t('auth.logout')}
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </header>
    </>
  );
}
