import { Suspense, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import Sidebar from './Sidebar'
import TopBar from './TopBar'

export default function AppLayout() {
  const [isCollapsed, setIsCollapsed] = useState(false)
  const [drawerLocation, setDrawerLocation] = useState(null)
  const location = useLocation()

  const isMobileOpen = drawerLocation === location
  if (drawerLocation && !isMobileOpen) setDrawerLocation(null)

  return (
    <div className={`app-shell ${isCollapsed ? 'collapsed' : ''}`}>
      {/* Mobile Backdrop Overlay */}
      {isMobileOpen && (
        <div 
          className="sidebar-backdrop"
          onClick={() => setDrawerLocation(null)}
        />
      )}

      <Sidebar 
        isCollapsed={isCollapsed} 
        toggleCollapse={() => setIsCollapsed(!isCollapsed)} 
        isMobileOpen={isMobileOpen}
        closeMobile={() => setDrawerLocation(null)}
      />

      <div className="app-content">
        <TopBar 
          toggleMobileSidebar={() => setDrawerLocation(isMobileOpen ? null : location)}
        />
        <main className="page-main fade-up">
          <Suspense fallback={<p role="status">Loading page?</p>}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  )
}

