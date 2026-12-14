import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import Home from './pages/Home'
import Login from './pages/Login'
import './App.css'

const Watch = lazy(() => import('./pages/Watch'))
const Upload = lazy(() => import('./pages/Upload'))
const GoLive = lazy(() => import('./pages/GoLive'))
const Subscriptions = lazy(() => import('./pages/Subscriptions'))
const History = lazy(() => import('./pages/History'))
const WatchLater = lazy(() => import('./pages/WatchLater'))
const Channel = lazy(() => import('./pages/Channel'))

function RouteFallback() {
  return <div className="route-loading" aria-busy="true" />
}

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/watch/:id" element={<Watch />} />
            <Route path="/upload" element={<Upload />} />
            <Route path="/go-live" element={<GoLive />} />
            <Route path="/subscriptions" element={<Subscriptions />} />
            <Route path="/history" element={<History />} />
            <Route path="/watch-later" element={<WatchLater />} />
            <Route path="/channel/:userId" element={<Channel />} />
            <Route path="/login/:token" element={<Login />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App
