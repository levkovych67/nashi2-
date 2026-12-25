import { Suspense } from 'react'
import { RouterProvider } from 'react-router-dom'
import { Providers } from './providers'
import { createRouter } from './router'
import { installSeoHandover } from './seoHandover'

const router = createRouter()
installSeoHandover(router)

export default function App() {
  return (
    <Providers>
      <Suspense fallback={null}>
        <RouterProvider router={router} />
      </Suspense>
    </Providers>
  )
}
