import { useEffect, useState } from 'react'
import { MotionConfig } from 'framer-motion'
import {
  Activity,
  BookOpen,
  GitCompare,
  Layers,
  Menu,
  Network,
  ShieldAlert,
  X,
} from 'lucide-react'
import HomePage from './pages/HomePage.tsx'
import ExplorerPage from './pages/ExplorerPage.tsx'
import SimulatePage from './pages/SimulatePage.tsx'
import ScenariosPage from './pages/ScenariosPage.tsx'
import MethodologyPage from './pages/MethodologyPage.tsx'
import AboutPage from './pages/AboutPage.tsx'
import { useNexusStore } from './store/useNexusStore.ts'

type RouteId = 'overview' | 'explorer' | 'simulate' | 'scenarios' | 'methodology' | 'about'

interface RouteItem {
  id: RouteId
  path: string
  label: string
  icon: typeof Network
}

const ROUTES: RouteItem[] = [
  { id: 'overview', path: '/', label: 'Home', icon: Layers },
  { id: 'explorer', path: '/explorer', label: '3D Network', icon: Network },
  { id: 'simulate', path: '/simulate', label: 'Simulate', icon: Activity },
  { id: 'scenarios', path: '/scenarios', label: 'Scenarios', icon: GitCompare },
  { id: 'methodology', path: '/methodology', label: 'Methodology', icon: BookOpen },
  { id: 'about', path: '/about', label: 'About', icon: ShieldAlert },
]

function getRouteFromLocation(): RouteId {
  if (typeof window === 'undefined') return 'overview'
  const path = window.location.pathname.replace(/\/+$/, '') || '/'
  if (path === '/impact') return 'about'
  const match = ROUTES.find((r) => r.path === path)
  return match?.id ?? 'overview'
}

function App() {
  const [activeRoute, setActiveRoute] = useState<RouteId>(() => getRouteFromLocation())
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const hydrateFromBackend = useNexusStore((s) => s.hydrateFromBackend)

  const current = ROUTES.find((r) => r.id === activeRoute) ?? ROUTES[0]

  useEffect(() => {
    hydrateFromBackend()
  }, [hydrateFromBackend])

  useEffect(() => {
    document.title =
      activeRoute === 'overview'
        ? 'NEXUS-X — Mathematical Intelligence for Metro Risk Interdependencies'
        : `${current.label} — NEXUS-X`
  }, [activeRoute, current.label])

  useEffect(() => {
    const onPopState = () => setActiveRoute(getRouteFromLocation())
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  const handleNavigate = (id: RouteId) => {
    const target = ROUTES.find((r) => r.id === id) ?? ROUTES[0]
    setActiveRoute(id)
    setMobileMenuOpen(false)
    if (window.location.pathname !== target.path) {
      window.history.pushState({}, '', target.path)
    }
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="app-shell">
        <header className="top-nav">
          <button
            id="nav-brand"
            type="button"
            className="brand-link"
            onClick={() => handleNavigate('overview')}
            aria-label="Go to NEXUS-X Home"
          >
            <span className="brand-mark" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                <path
                  d="M5 18L12 5L19 18"
                  stroke="#2563EB"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path d="M5 18H19" stroke="#22D3EE" strokeWidth="1.8" strokeLinecap="round" />
                <circle cx="12" cy="5" r="2.6" fill="#22D3EE" />
                <circle cx="5" cy="18" r="2.2" fill="#60A5FA" />
                <circle cx="19" cy="18" r="2.2" fill="#60A5FA" />
              </svg>
            </span>
            <span>
              <span className="brand-wordmark">NEXUS-X</span>
              <span className="brand-subtitle">Team BUGBUFFET</span>
            </span>
          </button>

          <nav className="nav-links" aria-label="Primary navigation">
            {ROUTES.map((route) => {
              const Icon = route.icon
              return (
                <button
                  key={route.id}
                  id={`nav-tab-${route.id}`}
                  type="button"
                  className="nav-tab"
                  data-active={activeRoute === route.id}
                  aria-current={activeRoute === route.id ? 'page' : undefined}
                  onClick={() => handleNavigate(route.id)}
                >
                  <Icon size={15} aria-hidden="true" />
                  <span>{route.label}</span>
                </button>
              )
            })}
          </nav>

          <div className="nav-right">
            <span className="synthetic-badge" title="All data and probabilities are synthetic assumptions">
              <span>Synthetic</span>
              <span className="badge-extra">• Offline Model</span>
            </span>
            <button
              id="mobile-menu-toggle"
              type="button"
              className="mobile-menu-btn"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
            >
              {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </header>

        <div className="mobile-drawer" data-open={mobileMenuOpen} role="menu">
          {ROUTES.map((route) => {
            const Icon = route.icon
            return (
              <button
                key={route.id}
                id={`mobile-nav-${route.id}`}
                type="button"
                className="nav-tab"
                data-active={activeRoute === route.id}
                onClick={() => handleNavigate(route.id)}
              >
                <Icon size={16} aria-hidden="true" />
                <span>{route.label}</span>
              </button>
            )
          })}
        </div>

        {activeRoute === 'overview' && (
          <HomePage
            onNavigate={(route) =>
              handleNavigate(route === 'about' ? 'about' : route)
            }
          />
        )}
        {activeRoute === 'explorer' && <ExplorerPage />}
        {activeRoute === 'simulate' && <SimulatePage />}
        {activeRoute === 'scenarios' && (
          <ScenariosPage onNavigateExplorer={() => handleNavigate('explorer')} />
        )}
        {activeRoute === 'methodology' && <MethodologyPage />}
        {activeRoute === 'about' && <AboutPage />}

        <footer className="app-footer">
          <div className="footer-inner">
            <p className="footer-disclaimer">
              <strong>Research Prototype &amp; Integrity Note:</strong> NEXUS-X is a student research
              prototype prepared for Hackathon on Wheels — Ramanujan Edition (Applied Mathematics
              and Mathematical Modelling). All network nodes, dependency weights, probabilities, and
              scenario outputs are <strong>synthetic assumptions</strong>. This project does not
              claim access to internal UPMRC data, live operational systems, verified operator fault
              patterns, certified safety assurance, or accident prediction.
            </p>
            <div className="footer-meta">
              <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end', marginBottom: '0.35rem', flexWrap: 'wrap' }}>
                {ROUTES.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    style={{ background: 'none', border: 'none', color: 'var(--text-muted)', padding: 0, fontSize: '0.72rem' }}
                    onClick={() => handleNavigate(r.id)}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              <div>Team BUGBUFFET • Dr.VSICS</div>
              <div>Nikhil Rajpoot • Laiba Fatima • 22 Dec 2026</div>
            </div>
          </div>
        </footer>
      </div>
    </MotionConfig>
  )
}

export default App
