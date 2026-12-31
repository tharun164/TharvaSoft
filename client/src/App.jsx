import React from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import BuilderPage from './pages/builder'
import HomePage from './pages/homepage'
import Previewpage from './pages/previewPage'
import { Toaster } from 'react-hot-toast'
import PublishPage from './pages/PublishPage';
const App = () => {
  return (
    <>
    <Toaster/>
    <Routes>
      <Route path='/' element={<HomePage />} />
      <Route path='/builder/:id' element={<BuilderPage />} />
      <Route path='/preview/:id' element={<Previewpage />} />

      {/* Public publishing route */}
      <Route path='/publish/:id' element={<PublishPage/>}/>

      <Route path='*' element={<Navigate to="/" replace />} />
    </Routes>
    </>
  )
}

export default App