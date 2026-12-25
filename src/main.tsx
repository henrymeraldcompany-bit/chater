import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import AppUpdateNotice from './components/AppUpdateNotice'
import './styles/index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
    <AppUpdateNotice />
  </React.StrictMode>
)