import { BrowserRouter } from 'react-router-dom'
import { ToastProvider } from '@/components/ui'
import { AuthProvider } from '@/hooks/useAuth'
import { AppRouter } from '@/routes'

export function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <AppRouter />
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}
